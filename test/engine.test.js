import test from 'node:test';
import assert from 'node:assert/strict';

import { EXERCISE_IDS, createDefaultSettings } from '../app/js/schema.js';
import { applySession, currentMax, needsTest, planSession, planVolumeBlock, rebuildState } from '../app/js/engine.js';
import { makeSession, makeSet } from './helpers.js';

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const settings = (overrides = {}) => deepFreeze({ ...createDefaultSettings(), ...overrides });

const entry = (exercise, overrides = {}) => ({
  exercise,
  testMax: 8,
  testDate: '2026-12-01T10:00:00.000Z',
  firstTestMax: 8,
  currentTarget: 4,
  bestAmrap: null,
  ...overrides,
});

// A state where every movement has been tested.
const fullState = (overrides = {}) =>
  deepFreeze(Object.fromEntries(EXERCISE_IDS.map((id) => [id, entry(id, overrides[id])])));

const work = (exercise, targetReps, reps) => makeSet({ exercise, kind: 'work', targetReps, reps });
const amrap = (exercise, reps) => makeSet({ exercise, kind: 'amrap', targetReps: null, reps });
const testSet = (exercise, reps, doneAt = '2026-12-01T10:00:00.000Z') =>
  makeSet({ exercise, kind: 'test', targetReps: null, reps, doneAt });

const session = (sets, overrides = {}) => deepFreeze(makeSession({ sets, ...overrides }));
const testSession = (results, overrides = {}) =>
  session(
    Object.entries(results).map(([id, reps]) => testSet(id, reps, overrides.startedAt)),
    { type: 'test', ...overrides },
  );

// A normal pull-up session: the given work sets at target T, then the max set.
const pullupSession = (T, workReps, maxReps, overrides = {}) =>
  session([...workReps.map((reps) => work('pullup', T, reps)), ...(maxReps === null ? [] : [amrap('pullup', maxReps)])], overrides);

const targetAfter = (state, s, cfg = settings()) => applySession(state, cfg, s).pullup.currentTarget;

// --- Worked example from the product brief ---

test('worked example: test at 8 gives T = 4, then the three outcomes of a 4, 4, max session', () => {
  const state = applySession({}, settings(), testSession({ pullup: 8 }));
  assert.equal(state.pullup.currentTarget, 4);
  deepFreeze(state);

  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 7)), 5);
  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 5)), 4);
  assert.equal(targetAfter(state, pullupSession(4, [4, 3], 6)), 3);
});

// --- Adjustment rule ---

test('raise when the max set reaches T + margin, keep below it, lower when the max set is under T', () => {
  const state = fullState();
  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 7)), 5);
  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 6)), 4);
  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 4)), 4);
  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 3)), 3);
});

test('a failed work set lowers the target even with a huge max set', () => {
  assert.equal(targetAfter(fullState(), pullupSession(4, [4, 2], 40)), 3);
});

test('work sets beyond target do not raise without a max set', () => {
  assert.equal(targetAfter(fullState(), pullupSession(4, [9, 9], null)), 4);
  assert.equal(targetAfter(fullState(), pullupSession(4, [9, 3], null)), 3);
});

test('the target never goes below 1', () => {
  const state = fullState({ pullup: { currentTarget: 1 } });
  assert.equal(targetAfter(state, pullupSession(1, [0], 0)), 1);
  const squat = fullState({ squat: { currentTarget: 1 } });
  const s = session([work('squat', 1, 0), amrap('squat', 0)]);
  assert.equal(applySession(squat, settings(), s).squat.currentTarget, 1);
});

test('the session own targets are used, not the state target', () => {
  const state = fullState({ pullup: { currentTarget: 10 } });
  assert.equal(targetAfter(state, pullupSession(4, [4, 4], 7)), 5);
});

test('with only a max set, T falls back to the state target', () => {
  const state = fullState({ pullup: { currentTarget: 6 } });
  assert.equal(targetAfter(state, session([amrap('pullup', 9)])), 7);
  assert.equal(targetAfter(state, session([amrap('pullup', 5)])), 5);
});

test('per-movement step and margin: squats step 2 / margin 10, hang hold in seconds', () => {
  const state = fullState({ squat: { currentTarget: 20 }, lhang: { currentTarget: 15 } });
  const cfg = settings();
  const squat = (maxReps, workReps = 20) => session([work('squat', 20, workReps), amrap('squat', maxReps)]);
  assert.equal(applySession(state, cfg, squat(30)).squat.currentTarget, 22);
  assert.equal(applySession(state, cfg, squat(29)).squat.currentTarget, 20);
  assert.equal(applySession(state, cfg, squat(30, 19)).squat.currentTarget, 18);

  const hang = (maxSeconds) => session([work('lhang', 15, 15), amrap('lhang', maxSeconds)]);
  assert.equal(applySession(state, cfg, hang(23)).lhang.currentTarget, 17);
  assert.equal(applySession(state, cfg, hang(22)).lhang.currentTarget, 15);
  assert.equal(applySession(state, cfg, hang(14)).lhang.currentTarget, 13);

  const custom = settings({ progression: { ...createDefaultSettings().progression, pullup: { step: 3, raiseMargin: 1 } } });
  assert.equal(targetAfter(fullState(), pullupSession(4, [4], 5), custom), 7);
});

test('a normal session updates each movement independently and leaves untouched ones alone', () => {
  const state = fullState();
  const s = session([work('pullup', 4, 4), work('dip', 4, 2), amrap('pullup', 8), amrap('dip', 9)]);
  const next = applySession(state, settings(), s);
  assert.equal(next.pullup.currentTarget, 5);
  assert.equal(next.dip.currentTarget, 3);
  assert.equal(next.pushup, state.pushup);
  assert.equal(next.squat, state.squat);
});

test('a normal session ignores movements without a state', () => {
  const state = deepFreeze({ pullup: entry('pullup') });
  const next = applySession(state, settings(), session([work('dip', 4, 4), amrap('dip', 20), amrap('pullup', 7)]));
  assert.deepEqual(Object.keys(next), ['pullup']);
  assert.equal(next.pullup.currentTarget, 5);
});

// --- Tests ---

test('first test: base is floor(max * startFraction), never below 1', () => {
  const state = applySession({}, settings(), testSession({ pullup: 8, dip: 9, pushup: 1, squat: 0, lhang: 30 }));
  assert.deepEqual(state.pullup, {
    exercise: 'pullup',
    testMax: 8,
    testDate: '2026-12-01T10:00:00.000Z',
    firstTestMax: 8,
    currentTarget: 4,
    bestAmrap: null,
  });
  assert.equal(state.dip.currentTarget, 5);
  assert.equal(state.pushup.currentTarget, 1);
  assert.equal(state.squat.currentTarget, 1);
  assert.equal(state.lhang.currentTarget, 18);
  assert.equal(needsTest(state), false);
});

test('the base is the exact floor for every percentage, despite binary floats', () => {
  // 180 x 0.35 is 62.99999999999999 in floating point: the base must still be 63.
  const at = (max, startFraction) =>
    applySession({}, settings({ startFraction }), testSession({ pullup: max })).pullup.currentTarget;
  assert.equal(at(180, 0.35), 63);
  assert.equal(at(100, 0.29), 29);
  assert.equal(at(9, 0.6), 5);
  for (let percent = 1; percent <= 100; percent += 1) {
    for (let max = 1; max <= 600; max += 1) {
      const expected = Math.max(1, Math.floor((max * percent) / 100));
      assert.equal(at(max, percent / 100), expected, `${percent} % of ${max}`);
    }
  }
});

test('first test records the test set date and a partial test only creates the tested movements', () => {
  const s = session([testSet('dip', 10, '2026-11-02T09:00:00.000Z')], { type: 'test' });
  const state = applySession({}, settings(), s);
  assert.deepEqual(Object.keys(state), ['dip']);
  assert.equal(state.dip.testDate, '2026-11-02T09:00:00.000Z');
  assert.equal(needsTest(state), true);
});

test('the last test set of a movement wins', () => {
  const s = session([testSet('pullup', 20), testSet('pullup', 10)], { type: 'test' });
  assert.equal(applySession({}, settings(), s).pullup.testMax, 10);
});

test('re-test with a higher or equal max keeps a target above the new base', () => {
  const state = fullState({ pullup: { testMax: 8, currentTarget: 7, bestAmrap: 12 } });
  const higher = applySession(state, settings(), testSession({ pullup: 10 }));
  assert.equal(higher.pullup.currentTarget, 7);
  assert.equal(higher.pullup.testMax, 10);
  assert.equal(higher.pullup.firstTestMax, 8);
  assert.equal(higher.pullup.bestAmrap, null);

  const equal = applySession(state, settings(), testSession({ pullup: 8 }));
  assert.equal(equal.pullup.currentTarget, 7);

  const much = applySession(state, settings(), testSession({ pullup: 20 }));
  assert.equal(much.pullup.currentTarget, 12);
});

test('re-test with a lower max resets the target to the new base', () => {
  const state = fullState({ pullup: { testMax: 10, firstTestMax: 6, currentTarget: 7, bestAmrap: 11 } });
  const next = applySession(state, settings(), testSession({ pullup: 9 }, { startedAt: '2027-01-05T10:00:00.000Z' }));
  assert.deepEqual(next.pullup, {
    exercise: 'pullup',
    testMax: 9,
    testDate: '2027-01-05T10:00:00.000Z',
    firstTestMax: 6,
    currentTarget: 5,
    bestAmrap: null,
  });
  assert.equal(next.dip, state.dip);
});

test('the volume block of a test session changes nothing', () => {
  const state = fullState();
  const s = session([testSet('pullup', 8), work('pullup', 4, 0), work('dip', 4, 0)], { type: 'test' });
  const next = applySession(state, settings(), s);
  assert.equal(next.pullup.currentTarget, 4);
  assert.equal(next.dip, state.dip);
});

// --- Status and type ---

test('a floor session changes nothing', () => {
  const state = fullState();
  const next = applySession(state, settings(), session([work('pullup', 4, 1)], { type: 'floor' }));
  assert.deepEqual(next, state);
});

test('an abandoned session adjusts nothing but still counts its max sets', () => {
  const state = fullState({ pullup: { bestAmrap: 6 }, dip: { bestAmrap: 10 } });
  const s = session([work('pullup', 4, 1), amrap('pullup', 9), amrap('dip', 7), work('squat', 4, 0)], { status: 'abandoned' });
  const next = applySession(state, settings(), s);
  assert.equal(next.pullup.currentTarget, 4);
  assert.equal(next.pullup.bestAmrap, 9);
  assert.equal(next.dip.bestAmrap, 10);
  assert.equal(next.squat, state.squat);

  const test = applySession(state, settings(), testSession({ pullup: 20 }, { status: 'abandoned' }));
  assert.deepEqual(test, state);
});

test('a done normal session updates the best max set since the test', () => {
  const state = fullState();
  const first = applySession(state, settings(), pullupSession(4, [4, 4], 6));
  assert.equal(first.pullup.bestAmrap, 6);
  const second = applySession(deepFreeze(first), settings(), pullupSession(4, [4, 4], 5));
  assert.equal(second.pullup.bestAmrap, 6);
});

test('an in-progress session is ignored', () => {
  const state = fullState();
  const s = session([work('pullup', 4, 0), amrap('pullup', 20)], { status: 'in_progress' });
  assert.equal(applySession(state, settings(), s), state);
  assert.deepEqual(applySession({}, settings(), testSession({ pullup: 8 }, { status: 'in_progress' })), {});
});

// --- Planning ---

test('planSession normal: work rounds at the current target, then a max round', () => {
  const state = fullState({ dip: { currentTarget: 6 }, squat: { currentTarget: 20 }, lhang: { currentTarget: 15 } });
  const plan = planSession(state, settings(), 'normal');
  assert.equal(plan.length, 15);
  const workRound = [
    { exercise: 'pullup', kind: 'work', targetReps: 4 },
    { exercise: 'dip', kind: 'work', targetReps: 6 },
    { exercise: 'pushup', kind: 'work', targetReps: 4 },
    { exercise: 'squat', kind: 'work', targetReps: 20 },
    { exercise: 'lhang', kind: 'work', targetReps: 15 },
  ];
  assert.deepEqual(plan.slice(0, 5), workRound);
  assert.deepEqual(plan.slice(5, 10), workRound);
  assert.deepEqual(
    plan.slice(10),
    EXERCISE_IDS.map((exercise) => ({ exercise, kind: 'amrap', targetReps: null })),
  );
});

test('planSession normal with one set per exercise is only the max round, in the custom order', () => {
  const order = ['lhang', 'squat', 'dip', 'pullup', 'pushup'];
  const plan = planSession(fullState(), settings({ setsPerExercise: 1, exerciseOrder: order }), 'normal');
  assert.deepEqual(
    plan,
    order.map((exercise) => ({ exercise, kind: 'amrap', targetReps: null })),
  );
});

test('planSession normal follows the custom order in every round', () => {
  const order = ['squat', 'pullup', 'lhang', 'pushup', 'dip'];
  const plan = planSession(fullState(), settings({ setsPerExercise: 2, exerciseOrder: order }), 'normal');
  assert.deepEqual(plan.map((s) => s.exercise), [...order, ...order]);
  assert.deepEqual(plan.map((s) => s.kind), [...Array(5).fill('work'), ...Array(5).fill('amrap')]);
});

test('planSession floor: floorSets rounds of work sets, no max set', () => {
  const order = ['dip', 'pullup', 'pushup', 'lhang', 'squat'];
  const plan = planSession(fullState({ dip: { currentTarget: 2 } }), settings({ floorSets: 2, exerciseOrder: order }), 'floor');
  assert.equal(plan.length, 10);
  assert.deepEqual(plan.map((s) => s.exercise), [...order, ...order]);
  assert.ok(plan.every((s) => s.kind === 'work'));
  assert.deepEqual(plan[0], { exercise: 'dip', kind: 'work', targetReps: 2 });
  assert.deepEqual(plan[1], { exercise: 'pullup', kind: 'work', targetReps: 4 });
});

test('planSession test: one test set per movement in the canonical order, even with an empty state', () => {
  const expected = EXERCISE_IDS.map((exercise) => ({ exercise, kind: 'test', targetReps: null }));
  const reversed = settings({ exerciseOrder: [...EXERCISE_IDS].reverse() });
  assert.deepEqual(planSession(deepFreeze({}), reversed, 'test'), expected);
  assert.deepEqual(planSession(fullState(), reversed, 'test'), expected);
});

test('planSession throws for an untested movement and for an unknown type', () => {
  const partial = deepFreeze({ pullup: entry('pullup') });
  assert.throws(() => planSession(partial, settings(), 'normal'), Error);
  assert.throws(() => planSession(partial, settings(), 'floor'), Error);
  assert.throws(() => planSession({}, settings(), 'normal'), Error);
  assert.throws(() => planSession(fullState(), settings(), 'warmup'), Error);
});

test('planVolumeBlock: two rounds at half the test result, floored, at least 1, untested skipped', () => {
  const order = ['lhang', 'pushup', 'squat', 'dip', 'pullup'];
  const sets = deepFreeze([testSet('pullup', 9), testSet('dip', 1), testSet('pushup', 0), testSet('lhang', 40), testSet('pullup', 8)]);
  const plan = planVolumeBlock(sets, settings({ exerciseOrder: order }));
  const round = [
    { exercise: 'lhang', kind: 'work', targetReps: 20 },
    { exercise: 'pushup', kind: 'work', targetReps: 1 },
    { exercise: 'dip', kind: 'work', targetReps: 1 },
    { exercise: 'pullup', kind: 'work', targetReps: 4 },
  ];
  assert.deepEqual(plan, [...round, ...round]);
  assert.deepEqual(planVolumeBlock([], settings()), []);
});

test('planVolumeBlock ignores sets that are not test sets', () => {
  const plan = planVolumeBlock(deepFreeze([testSet('dip', 7), work('pullup', 4, 4)]), settings());
  assert.deepEqual(plan, [
    { exercise: 'dip', kind: 'work', targetReps: 3 },
    { exercise: 'dip', kind: 'work', targetReps: 3 },
  ]);
});

// --- Replay ---

const at = (day) => ({ startedAt: `2026-12-${day}T10:00:00.000Z` });

test('rebuildState replays sessions by start date whatever the array order', () => {
  const test = testSession({ pullup: 8 }, { id: 't', ...at('01') });
  const up = pullupSession(4, [4, 4], 7, { id: 'a', ...at('03') });
  const down = pullupSession(5, [5, 3], 6, { id: 'b', ...at('05') });
  const sessions = deepFreeze([down, test, up]);
  const state = rebuildState(sessions, settings());
  assert.equal(state.pullup.currentTarget, 4);
  assert.equal(state.pullup.bestAmrap, 7);
  assert.deepEqual(sessions.map((s) => s.id), ['b', 't', 'a']);
  assert.deepEqual(rebuildState([], settings()), {});
});

test('rebuildState keeps array order for sessions starting at the same time', () => {
  const first = testSession({ pullup: 8 }, { id: 't1', ...at('01') });
  const second = testSession({ pullup: 20 }, { id: 't2', ...at('01') });
  assert.equal(rebuildState(deepFreeze([first, second]), settings()).pullup.testMax, 20);
  assert.equal(rebuildState(deepFreeze([second, first]), settings()).pullup.testMax, 8);
});

test('rebuildState uses each session snapshot over the settings argument', () => {
  const half = settings({ startFraction: 0.5 });
  const test = testSession({ pullup: 10 }, { id: 't', ...at('01'), engineSnapshot: half });
  assert.equal(rebuildState(deepFreeze([test]), settings({ startFraction: 1 })).pullup.currentTarget, 5);

  const bigStep = settings({ progression: { ...createDefaultSettings().progression, pullup: { step: 3, raiseMargin: 3 } } });
  const up = pullupSession(5, [5], 8, { id: 'a', ...at('02'), engineSnapshot: bigStep });
  assert.equal(rebuildState(deepFreeze([test, up]), settings()).pullup.currentTarget, 8);
});

test('rebuildState falls back to the settings argument when a session has no snapshot', () => {
  const test = testSession({ pullup: 10 }, { id: 't', ...at('01'), engineSnapshot: undefined });
  assert.equal(rebuildState(deepFreeze([test]), settings({ startFraction: 0.3 })).pullup.currentTarget, 3);
  const nullSnapshot = testSession({ pullup: 10 }, { id: 't', ...at('01'), engineSnapshot: null });
  assert.equal(rebuildState(deepFreeze([nullSnapshot]), settings({ startFraction: 0.3 })).pullup.currentTarget, 3);
});

test('deleting a middle session still applies the rule to the last session own targets', () => {
  const test = testSession({ pullup: 8 }, { id: 't', ...at('01') });
  const middle = pullupSession(4, [4, 4], 7, { id: 'm', ...at('03') });
  const last = pullupSession(5, [5, 5], 8, { id: 'l', ...at('05') });
  assert.equal(rebuildState(deepFreeze([test, middle, last]), settings()).pullup.currentTarget, 6);
  assert.equal(rebuildState(deepFreeze([test, last]), settings()).pullup.currentTarget, 6);
});

test('rebuildState ignores in-progress and floor sessions and counts abandoned max sets', () => {
  const sessions = deepFreeze([
    testSession({ pullup: 8 }, { id: 't', ...at('01') }),
    session([work('pullup', 4, 0)], { id: 'f', type: 'floor', ...at('02') }),
    pullupSession(4, [4], 9, { id: 'x', status: 'abandoned', ...at('03') }),
    pullupSession(4, [0], 0, { id: 'p', status: 'in_progress', ...at('04') }),
  ]);
  const state = rebuildState(sessions, settings());
  assert.equal(state.pullup.currentTarget, 4);
  assert.equal(state.pullup.bestAmrap, 9);
  assert.equal(currentMax(state.pullup), 9);
});

// --- Helpers ---

test('currentMax is the best of the test and the max sets since', () => {
  assert.equal(currentMax(entry('pullup', { testMax: 8, bestAmrap: null })), 8);
  assert.equal(currentMax(entry('pullup', { testMax: 8, bestAmrap: 6 })), 8);
  assert.equal(currentMax(entry('pullup', { testMax: 8, bestAmrap: 11 })), 11);
});

test('needsTest is true while any movement has never been tested', () => {
  assert.equal(needsTest({}), true);
  assert.equal(needsTest(deepFreeze({ pullup: entry('pullup') })), true);
  assert.equal(needsTest(fullState()), false);
});
