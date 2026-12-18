import test from 'node:test';
import assert from 'node:assert/strict';

import { rebuildState } from '../app/js/engine.js';
import { createEmptyDocument } from '../app/js/schema.js';
import * as flow from '../app/js/session.js';
import { planSession } from '../app/js/engine.js';
import {
  READY_SECONDS,
  amrapTarget,
  dueBeeps,
  formatSince,
  heldSeconds,
  holdEvents,
  holdPhase,
  nextSetLabel,
  positionLabel,
  prefillFor,
  recapGroups,
  recapLine,
  restEvents,
  targetPreview,
  targetStates,
  volumePlanLines,
} from '../app/js/session-view.js';
import { makeSession, makeSet } from './helpers.js';

const T0 = Date.parse('2026-12-20T10:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000);

const set = (exercise, setKind, targetReps = null) => ({ kind: 'set', exercise, setKind, targetReps });
const rest = { kind: 'rest', seconds: 90 };

// Plays a test with the given maxes and returns the document.
function testedDoc(maxes) {
  let doc = createEmptyDocument();
  doc = flow.startSession(doc, { id: 't', type: 'test', plannedSets: planSession({}, doc.settings, 'test'), now: at(0) });
  let s = 1;
  for (;;) {
    const c = flow.getCurrent(doc);
    const kind = c.step.kind;
    if (kind === 'warmup') doc = flow.completeWarmup(doc, { now: at(s++) });
    else if (kind === 'rest') doc = flow.skipRest(doc, { now: at(s++) });
    else if (kind === 'set') doc = flow.completeSet(doc, { reps: maxes[c.step.exercise], now: at(s++) });
    else if (kind === 'feeling') doc = flow.setFeeling(doc, { feeling: 7, now: at(s++) });
    else if (kind === 'volume') doc = flow.skipVolume(doc, { now: at(s++) });
    else return flow.finishSession(doc, { now: at(s++) });
  }
}
const MAXES = { pullup: 8, dip: 10, pushup: 20, squat: 30, lhang: 20 };

test('positionLabel counts sets, tests and the volume block of a test apart', () => {
  const normal = [set('pullup', 'work', 5), rest, set('dip', 'work', 6), rest, set('pullup', 'amrap'), { kind: 'summary' }];
  assert.equal(positionLabel(normal, 0, 'normal'), 'Série 1 sur 3');
  assert.equal(positionLabel(normal, 4, 'normal'), 'Série 3 sur 3');
  assert.equal(positionLabel(normal, 1, 'normal'), '');
  const testSteps = [
    { kind: 'warmup' }, set('pullup', 'test'), rest, set('dip', 'test'), { kind: 'feeling' }, { kind: 'volume' },
    set('pullup', 'work', 4), rest, set('dip', 'work', 5), rest, set('pullup', 'work', 4), { kind: 'summary' },
  ];
  assert.equal(positionLabel(testSteps, 3, 'test'), 'Test 2 sur 2');
  assert.equal(positionLabel(testSteps, 6, 'test'), 'Volume : série 1 sur 3');
  assert.equal(positionLabel(testSteps, 10, 'test'), 'Volume : série 3 sur 3');
});

test('nextSetLabel announces the next set', () => {
  assert.equal(nextSetLabel(set('dip', 'work', 5)), 'Ensuite : Dips, cible 5 reps');
  assert.equal(nextSetLabel(set('dip', 'work', 1)), 'Ensuite : Dips, cible 1 rep');
  assert.equal(nextSetLabel(set('pushup', 'amrap')), 'Ensuite : Pompes, série max');
  assert.equal(nextSetLabel(set('lhang', 'amrap')), 'Ensuite : Gainage à la barre, tenue max');
  assert.equal(nextSetLabel(set('lhang', 'work', 12)), 'Ensuite : Gainage à la barre, cible 12 s');
  assert.equal(nextSetLabel(set('squat', 'test')), 'Ensuite : test Squats');
  assert.equal(nextSetLabel(null), 'Ensuite : le bilan');
});

test('prefillFor: target for work, number to beat for max sets, last max for tests', () => {
  const state = { pullup: { testMax: 8, bestAmrap: 10, currentTarget: 4 }, dip: { testMax: 10, bestAmrap: null, currentTarget: 6 } };
  const steps = [set('pullup', 'work', 5), rest, set('pullup', 'amrap'), rest, set('dip', 'amrap')];
  assert.equal(prefillFor(set('pullup', 'work', 5), steps, state), 5);
  assert.equal(prefillFor(set('pullup', 'amrap'), steps, state), 5, 'the work target of this session');
  assert.equal(prefillFor(set('dip', 'amrap'), steps, state), 6, 'no work set: current target');
  assert.equal(amrapTarget(steps, 'squat', state), 0);
  assert.equal(prefillFor(set('pullup', 'test'), steps, state), 10, 'best of test and max sets');
  assert.equal(prefillFor(set('dip', 'test'), steps, state), 10);
  assert.equal(prefillFor(set('squat', 'test'), steps, {}), 0, 'never tested');
});

test('formatSince switches to minutes when it gets long', () => {
  assert.equal(formatSince(0), '0 s');
  assert.equal(formatSince(59), '59 s');
  assert.equal(formatSince(65), '1 min 05 s');
  assert.equal(formatSince(599), '9 min 59 s');
  assert.equal(formatSince(725), '12 min');
});

test('dueBeeps plays a beep once, when its instant is seen, never late', () => {
  const events = restEvents(new Date(T0).toISOString());
  assert.deepEqual(dueBeeps(events, T0 - 250, T0 - 10, 2000), []);
  assert.deepEqual(dueBeeps(events, T0 - 10, T0 + 240, 2000), ['rest-end']);
  assert.deepEqual(dueBeeps(events, T0 + 240, T0 + 490, 2000), [], 'already played');
  assert.deepEqual(dueBeeps(events, T0 - 100, T0 + 1900, 2000), ['rest-end'], 'under 2 s old');
  assert.deepEqual(dueBeeps(events, T0 - 100, T0 + 60_000, 2000), [], 'page was asleep: no late beep');
  assert.deepEqual(dueBeeps(events, T0 + 5000, T0 + 5250, 2000), [], 'view opened after the end');
});

test('holdPhase: get-ready countdown, then the hold counted from timestamps', () => {
  const start = T0;
  const hold = start + READY_SECONDS * 1000;
  const work = { readyStartedAt: start, setKind: 'work', targetSeconds: 12 };
  assert.deepEqual(holdPhase({ ...work, now: start }), { phase: 'ready', countdown: 10 });
  assert.deepEqual(holdPhase({ ...work, now: hold - 3000 }), { phase: 'ready', countdown: 3 });
  assert.deepEqual(holdPhase({ ...work, now: hold - 1 }), { phase: 'ready', countdown: 1 });
  assert.deepEqual(holdPhase({ ...work, now: hold }), { phase: 'hold', elapsed: 0, targetReached: false });
  assert.deepEqual(holdPhase({ ...work, now: hold + 11_999 }), { phase: 'hold', elapsed: 11, targetReached: false });
  assert.deepEqual(holdPhase({ ...work, now: hold + 12_000 }), { phase: 'done', seconds: 12 });
  assert.deepEqual(holdPhase({ ...work, now: hold + 600_000 }), { phase: 'done', seconds: 12 }, 'after a suspension too');

  const amrap = { readyStartedAt: start, setKind: 'amrap', targetSeconds: 12 };
  assert.deepEqual(holdPhase({ ...amrap, now: hold + 12_500 }), { phase: 'hold', elapsed: 12, targetReached: true });
  const testKind = { readyStartedAt: start, setKind: 'test', targetSeconds: null };
  assert.deepEqual(holdPhase({ ...testKind, now: hold + 90_000 }), { phase: 'hold', elapsed: 90, targetReached: false });

  assert.equal(heldSeconds(start, hold + 3400), 3);
  assert.equal(heldSeconds(start, hold - 500), 0);
});

test('holdEvents: ticks at 3, 2, 1, go at 0, target only when there is one', () => {
  const hold = T0 + READY_SECONDS * 1000;
  assert.deepEqual(holdEvents({ readyStartedAt: T0, setKind: 'work', targetSeconds: 5 }), [
    { at: hold - 3000, kind: 'tick' },
    { at: hold - 2000, kind: 'tick' },
    { at: hold - 1000, kind: 'tick' },
    { at: hold, kind: 'go' },
    { at: hold + 5000, kind: 'target' },
  ]);
  assert.equal(holdEvents({ readyStartedAt: T0, setKind: 'test', targetSeconds: null }).length, 4);
  // A tick seen 3 s late (page suspended) is dropped with the hold's tolerance.
  const events = holdEvents({ readyStartedAt: T0, setKind: 'work', targetSeconds: 5 });
  assert.deepEqual(dueBeeps(events, hold - 3100, hold + 100, 1000), ['go']);
});

test('recapGroups groups sets by movement and keeps their index', () => {
  const session = makeSession({
    sets: [
      makeSet({ exercise: 'pullup', reps: 5 }),
      makeSet({ exercise: 'dip', reps: 6 }),
      makeSet({ exercise: 'pullup', reps: 5 }),
      makeSet({ exercise: 'pullup', kind: 'amrap', targetReps: null, reps: 8 }),
      makeSet({ exercise: 'lhang', kind: 'work', reps: 12 }),
    ],
  });
  const [group] = recapGroups(session);
  assert.equal(group.title, null);
  assert.deepEqual(group.rows.map((row) => row.exercise), ['pullup', 'dip', 'lhang']);
  assert.deepEqual(group.rows[0].entries.map((entry) => entry.index), [0, 2, 3]);
  assert.equal(recapLine(group.rows[0]), 'Tractions : 5 · 5 · 8 max');
  assert.equal(recapLine(group.rows[2]), 'Gainage : 12 s');

  const testSession = makeSession({
    type: 'test',
    sets: [makeSet({ kind: 'test', reps: 8 }), makeSet({ exercise: 'dip', kind: 'test', reps: 10 }), makeSet({ kind: 'work', reps: 4 })],
  });
  const groups = recapGroups(testSession);
  assert.deepEqual(groups.map((g) => g.title), ['Tests', 'Volume']);
  assert.deepEqual(groups[1].rows[0].entries, [{ index: 2, exercise: 'pullup', kind: 'work', reps: 4 }]);
  assert.deepEqual(recapGroups({ ...testSession, sets: testSession.sets.slice(0, 2) }).map((g) => g.title), ['Tests']);
});

test('volumePlanLines gives one line per movement', () => {
  const planned = [
    { exercise: 'pullup', kind: 'work', targetReps: 4 },
    { exercise: 'lhang', kind: 'work', targetReps: 10 },
    { exercise: 'pullup', kind: 'work', targetReps: 4 },
    { exercise: 'lhang', kind: 'work', targetReps: 10 },
  ];
  assert.deepEqual(volumePlanLines(planned), ['Tractions : 2 × 4 reps', 'Gainage : 2 × 10 s']);
});

test('targetPreview of a normal session follows the results', () => {
  let doc = testedDoc(MAXES);
  const state = rebuildState(doc.sessions, doc.settings);
  doc = flow.startSession(doc, { id: 'n', type: 'normal', plannedSets: planSession(state, doc.settings, 'normal'), now: at(1000) });
  let s = 1001;
  for (let c = flow.getCurrent(doc); c.step.kind !== 'summary'; c = flow.getCurrent(doc)) {
    if (c.step.kind === 'rest') doc = flow.skipRest(doc, { now: at(s++) });
    else {
      const amrap = c.step.exercise === 'pullup' ? 12 : prefillFor(c.step, doc.active.steps, state);
      doc = flow.completeSet(doc, { reps: c.step.setKind === 'work' ? c.step.targetReps : amrap, now: at(s++) });
    }
  }
  const session = flow.getCurrent(doc).session;
  let { before, after } = targetStates(doc.sessions, doc.settings, state, session);
  let rows = targetPreview(before, after, session.engineSnapshot.exerciseOrder);
  assert.deepEqual(rows.map((row) => row.text), [
    'Tractions : 4 → 5 reps',
    'Dips : 6 reps, inchangé',
    'Pompes : 12 reps, inchangé',
    'Squats : 18 reps, inchangé',
    'Gainage : 12 s, inchangé',
  ]);
  // A correction below the target lowers it.
  const index = session.sets.findIndex((set) => set.exercise === 'dip');
  doc = flow.correctSet(doc, { index, reps: 2 });
  ({ before, after } = targetStates(doc.sessions, doc.settings, state, flow.getCurrent(doc).session));
  rows = targetPreview(before, after, session.engineSnapshot.exerciseOrder);
  assert.equal(rows[1].text, 'Dips : 6 → 5 reps');
  // What the preview shows is what the history gives once saved.
  doc = flow.finishSession(doc, { now: at(5000) });
  const replayed = rebuildState(doc.sessions, doc.settings);
  for (const row of rows) assert.equal(replayed[row.exercise].currentTarget, row.after);
});

test('targetPreview of a test compares with the history before it; floor changes nothing', () => {
  const first = testStatesFor(createEmptyDocument());
  assert.deepEqual(first.map((row) => row.text).slice(0, 2), ['Tractions : 4 reps', 'Dips : 6 reps']);

  const doc = testedDoc(MAXES);
  const retest = testStatesFor(doc, { ...MAXES, pullup: 12, dip: 10, lhang: 10 });
  assert.equal(retest[0].text, 'Tractions : 4 → 7 reps');
  assert.equal(retest[1].text, 'Dips : 6 reps, inchangé');
  assert.equal(retest[4].text, 'Gainage : 12 → 6 s');

  const state = rebuildState(doc.sessions, doc.settings);
  const floor = makeSession({ id: 'f', type: 'floor', status: 'in_progress' });
  const { before, after } = targetStates(doc.sessions, doc.settings, state, floor);
  assert.ok(targetPreview(before, after, doc.settings.exerciseOrder).every((row) => row.text.endsWith('inchangé')));
});

// Plays a test up to its summary and returns the preview rows.
function testStatesFor(doc, maxes = MAXES) {
  const state0 = rebuildState(doc.sessions, doc.settings);
  let next = flow.startSession(doc, { id: `t${doc.sessions.length}`, type: 'test', plannedSets: planSession(state0, doc.settings, 'test'), now: at(9000) });
  let s = 9001;
  for (let c = flow.getCurrent(next); c.step.kind !== 'summary'; c = flow.getCurrent(next)) {
    const kind = c.step.kind;
    if (kind === 'warmup') next = flow.completeWarmup(next, { now: at(s++) });
    else if (kind === 'rest') next = flow.skipRest(next, { now: at(s++) });
    else if (kind === 'set') next = flow.completeSet(next, { reps: maxes[c.step.exercise], now: at(s++) });
    else if (kind === 'feeling') next = flow.setFeeling(next, { feeling: 7, now: at(s++) });
    else next = flow.skipVolume(next, { now: at(s++) });
  }
  const current = flow.getCurrent(next);
  const state = rebuildState(next.sessions, next.settings);
  const { before, after } = targetStates(next.sessions, next.settings, state, current.session);
  return targetPreview(before, after, current.session.engineSnapshot.exerciseOrder);
}
