// The three sessions in rotation, movements measured on their first day, variants and balance.

import test from 'node:test';
import assert from 'node:assert/strict';

import { nextDay, planSession, rebuildState, replaceInProgram, variantSuggestions, weeklyBalance } from '../app/js/engine.js';
import { backupReminder } from '../app/js/home-view.js';
import { EXERCISES, EXERCISE_IDS, SCHEMA_VERSION, createDefaultSettings, createEmptyDocument, readDocument } from '../app/js/schema.js';
import { EXERCISE_LABELS } from '../app/js/labels.js';
import { amrapGoal, lastResult } from '../app/js/session-view.js';
import * as flow from '../app/js/session.js';
import { STORAGE_KEY, createStorage } from '../app/js/storage.js';
import { makeActive, makeBackend, makeSession, makeSet } from './helpers.js';

const T0 = Date.parse('2026-12-20T10:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000);
// The maxes of the person this app is made for.
const MAXES = { pullup: 6, dip: 14, pushup: 25, squat: 25, lhang: 40 };
const testSession = makeSession({
  id: 'test',
  type: 'test',
  startedAt: '2026-12-10T10:00:00.000Z',
  sets: Object.entries(MAXES).map(([exercise, reps]) => makeSet({ exercise, kind: 'test', targetReps: null, reps, doneAt: '2026-12-10T10:00:00.000Z' })),
});
const testedDoc = () => ({ ...createEmptyDocument(), sessions: [testSession] });

function start(doc, day, id = 'n') {
  const plannedSets = planSession(rebuildState(doc.sessions, doc.settings), doc.settings, 'normal', day);
  return flow.startSession(doc, { id, type: 'normal', day, plannedSets, now: at(0) });
}

test('every movement has a label, a zone, and a next variant of the same zone', () => {
  for (const id of EXERCISE_IDS) {
    assert.ok(EXERCISE_LABELS[id]?.criteria.length > 0, id);
    const { next, nextAt, zone } = EXERCISES[id];
    if (next) {
      assert.equal(EXERCISES[next].zone, zone, id);
      assert.ok(nextAt > 0, id);
    }
  }
});

test('the default programme pulls twice as much as it pushes and trains every zone', () => {
  const goals = Object.fromEntries(weeklyBalance([], createDefaultSettings(), at(0)).map(({ zone, goal }) => [zone, goal]));
  assert.deepEqual(goals, { pull: 18, push: 9, quads: 6, posterior: 6, core: 6 });
});

test('nextDay rotates on finished normal sessions only', () => {
  const done = (day, n, extra = {}) => makeSession({ id: `s${n}`, day, startedAt: `2026-12-${10 + n}T10:00:00.000Z`, ...extra });
  assert.equal(nextDay([]), 'A');
  assert.equal(nextDay([done(null, 1)]), 'A', 'done before the rotation existed');
  assert.equal(nextDay([done('A', 1)]), 'B');
  assert.equal(nextDay([done('B', 2), done('A', 1)]), 'C', 'by date, not by order');
  assert.equal(nextDay([done('C', 3)]), 'A');
  assert.equal(nextDay([done('A', 1), done('B', 2, { status: 'abandoned' })]), 'B');
  assert.equal(nextDay([done('A', 1), done('B', 2, { type: 'floor' })]), 'B');
});

test('a new movement starts with a max set that fixes the target of its other sets', () => {
  let doc = start(testedDoc(), 'A');
  const sets = (id) => doc.active.steps.filter((step) => step.kind === 'set' && step.exercise === id).map((step) => [step.setKind, step.targetReps]);
  assert.deepEqual(sets('pullup'), [['work', 3], ['work', 3], ['amrap', null]]);
  assert.deepEqual(sets('row'), [['test', null], ['work', null]], 'one set fewer at first');
  while (flow.getCurrent(doc).step.exercise !== 'row') {
    const { step } = flow.getCurrent(doc);
    doc = step.kind === 'rest' ? flow.skipRest(doc, { now: at(1) }) : flow.completeSet(doc, { reps: step.targetReps, now: at(1) });
  }
  const asked = doc;
  doc = flow.completeSet(doc, { reps: 10, now: at(2) });
  assert.deepEqual(sets('row'), [['test', null], ['work', 6]]);
  assert.equal(rebuildState(doc.sessions, doc.settings).row, undefined, 'nothing counts before the end');

  // A mistake is undone, and the target follows the new value.
  doc = flow.undoSet(doc, { now: at(3) });
  assert.equal(doc.active.cursor, asked.active.cursor);
  assert.deepEqual(doc.sessions, asked.sessions);
  doc = flow.completeSet(doc, { reps: 15, now: at(4) });
  assert.deepEqual(sets('row'), [['test', null], ['work', 9]]);

  // Even abandoned, the session leaves the max measured.
  const state = rebuildState(flow.abandonSession(doc, { now: at(5) }).sessions, doc.settings);
  assert.equal(state.row.testMax, 15);
  assert.equal(state.row.currentTarget, 9);
});

test('a movement with a ramp gets its full number of sets after six sessions', () => {
  const settings = createDefaultSettings();
  const state = { row: { currentTarget: 6, sessionCount: 5 } };
  const kinds = (entry) => planSession({ row: entry }, { ...settings, program: { A: ['row'] } }, 'normal', 'A').map((set) => set.kind);
  assert.deepEqual(kinds(state.row), ['work', 'amrap']);
  assert.deepEqual(kinds({ ...state.row, sessionCount: 6 }), ['work', 'work', 'amrap']);
});

test('undo: nothing before the first set, nor once the results of a test are in', () => {
  const doc = start(testedDoc(), 'A');
  assert.equal(flow.canUndoSet(doc), false);
  assert.throws(() => flow.undoSet(doc, { now: at(1) }));
  assert.equal(flow.canUndoSet(testedDoc()), false);
});

test('variants: suggested at the threshold, not again until the max has grown', () => {
  const { sessions, settings } = testedDoc();
  const state = rebuildState(sessions, settings);
  const names = (snoozed) => variantSuggestions(state, settings, snoozed).map(({ from, to }) => `${from}>${to}`);
  assert.deepEqual(names().sort(), ['lhang>legraise', 'pushup>declinepushup', 'squat>bulgarian']);
  assert.deepEqual(names({ squat: 25, lhang: 40 }), ['pushup>declinepushup']);
  assert.deepEqual(names({ squat: 20, lhang: 40, pushup: 25 }), ['squat>bulgarian']);
  const program = replaceInProgram(settings.program, 'squat', 'bulgarian');
  assert.deepEqual(program.A, ['pullup', 'dip', 'row', 'bulgarian', 'lhang']);
  assert.deepEqual(program.B.at(-1), 'bulgarian');
  assert.equal(settings.program.A[3], 'squat');
});

test('weeklyBalance counts the sets of the last seven days by zone', () => {
  const session = makeSession({
    sets: [
      makeSet({ exercise: 'pullup', doneAt: at(0).toISOString() }),
      makeSet({ exercise: 'row', doneAt: at(0).toISOString() }),
      makeSet({ exercise: 'dip', doneAt: at(-8 * 86400).toISOString() }),
    ],
  });
  const done = Object.fromEntries(weeklyBalance([session], createDefaultSettings(), at(10)).map((row) => [row.zone, row.done]));
  assert.deepEqual(done, { pull: 2, push: 0, quads: 0, posterior: 0, core: 0 });
});

test('amrapGoal says what raises the target, unless a set of the day was missed', () => {
  const steps = [{ kind: 'set', exercise: 'pullup', setKind: 'work', targetReps: 4 }];
  const step = { kind: 'set', exercise: 'pullup', setKind: 'amrap', targetReps: null };
  assert.deepEqual(amrapGoal(step, steps, {}, makeSession()), { target: 4, goal: 7, nextTarget: 5, reachable: true });
  assert.equal(amrapGoal(step, steps, {}, makeSession({ sets: [makeSet({ reps: 3 })] })).reachable, false);
});

test('lastResult gives the latest other session with the movement', () => {
  const sessions = [testSession, makeSession({ id: 'a', sets: [makeSet({ reps: 4 }), makeSet({ kind: 'amrap', targetReps: null, reps: 7 })] }), makeSession({ id: 'now', startedAt: at(99).toISOString() })];
  assert.equal(lastResult(sessions, 'pullup', 'now').line, '4 · 7 max');
  assert.equal(lastResult(sessions, 'lhang', 'now').line, '40 s max');
  assert.equal(lastResult(sessions, 'row', 'now'), null);
});

test('backupReminder: after three sessions without export, then after 30 days', () => {
  const doc = testedDoc();
  assert.equal(backupReminder(doc, at(0)), null);
  assert.ok(backupReminder({ ...doc, sessions: [testSession, testSession, testSession] }, at(0)));
  const exported = { ...doc, lastExportAt: at(0).toISOString() };
  assert.equal(backupReminder(exported, at(30 * 86400)), null);
  assert.match(backupReminder(exported, at(31 * 86400)), /31/);
});

// What the phone holds today, written by the version before this one.
test('version 2 data keeps its sessions, targets and resume state, and the old text is set aside', () => {
  const EX = ['pullup', 'dip', 'pushup', 'squat', 'lhang'];
  const all = createDefaultSettings().progression;
  const settings = () => ({
    startFraction: 0.6, setsPerExercise: 3, restSeconds: 120, testRestSeconds: 300, floorSets: 1,
    exerciseOrder: ['dip', 'pullup', 'pushup', 'squat', 'lhang'],
    progression: { ...Object.fromEntries(EX.map((id) => [id, all[id]])), dip: { step: 2, raiseMargin: 5 } },
  });
  const old = (session) => {
    const { day, ...rest } = session;
    return { ...rest, engineSnapshot: settings() };
  };
  const v2 = {
    app: 'calisthenie', schemaVersion: 2, settings: settings(), soundOn: false,
    sessions: [
      old(testSession),
      old(makeSession({ id: 'a', sets: [makeSet({ targetReps: 3, reps: 3 }), makeSet({ kind: 'amrap', targetReps: null, reps: 6 })] })),
      old(makeSession({ id: 's1', startedAt: '2026-12-22T10:00:00.000Z', status: 'in_progress', endedAt: null, feeling: null })),
    ],
    active: makeActive('s1'),
  };
  const raw = JSON.stringify(v2);
  const result = readDocument(JSON.parse(raw));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const { doc } = result;
  assert.equal(doc.schemaVersion, SCHEMA_VERSION);
  assert.equal(doc.soundOn, false);
  assert.equal(doc.settings.restSeconds, 120);
  assert.deepEqual(doc.settings.progression.dip, { step: 2, raiseMargin: 5 });
  assert.deepEqual(doc.sessions.map((s) => s.sets), v2.sessions.map((s) => s.sets));
  assert.deepEqual(doc.active, v2.active);
  const state = rebuildState(doc.sessions, doc.settings);
  assert.equal(state.pullup.currentTarget, 4);
  assert.equal(state.lhang.currentTarget, 24);

  const backend = makeBackend({ [STORAGE_KEY]: raw });
  assert.equal(createStorage(backend).load().ok, true);
  assert.equal(backend.data.get(`${STORAGE_KEY}.v2`), raw);
});
