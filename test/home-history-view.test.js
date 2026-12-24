import test from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSettings } from '../app/js/schema.js';
import { rebuildState } from '../app/js/engine.js';
import { activeProgress, formatRest, lastDoneSession, nextSessionRows, relativeDay, sessionShape } from '../app/js/home-view.js';
import { formatDuration, formatGap, maxRows, sessionSummary, setRows, sortNewestFirst } from '../app/js/history-view.js';
import { makeSession, makeSet } from './helpers.js';

const nb = (text) => text.replace(/ /g, '\u00a0');
const local = (day, hour = 10, minute = 0) => new Date(2026, 11, day, hour, minute);

test('relativeDay counts calendar days in local time', () => {
  const now = local(18, 0, 10);
  assert.equal(relativeDay(local(18, 0, 0).toISOString(), now), 'aujourd’hui');
  assert.equal(relativeDay(local(17, 23, 50).toISOString(), now), 'hier');
  assert.equal(relativeDay(local(15, 12).toISOString(), now), 'il y a 3\u00a0jours');
  assert.equal(relativeDay(local(19, 12).toISOString(), now), 'aujourd’hui');
  assert.equal(relativeDay(new Date(2026, 10, 18, 10).toISOString(), now), 'il y a 30\u00a0jours');
});

test('lastDoneSession picks the latest done session and skips the others', () => {
  const sessions = [
    makeSession({ id: 'a', startedAt: '2026-12-10T10:00:00.000Z' }),
    makeSession({ id: 'b', startedAt: '2026-12-14T10:00:00.000Z' }),
    makeSession({ id: 'c', startedAt: '2026-12-16T10:00:00.000Z', status: 'abandoned' }),
    makeSession({ id: 'd', startedAt: '2026-12-17T10:00:00.000Z', status: 'in_progress', endedAt: null }),
    makeSession({ id: 'e', startedAt: '2026-12-12T10:00:00.000Z' }),
  ];
  assert.equal(lastDoneSession(sessions).id, 'b');
  assert.equal(lastDoneSession([sessions[2]]), null);
  assert.equal(lastDoneSession([]), null);
});

test('formatRest and sessionShape describe the next session', () => {
  assert.equal(formatRest(90), nb('1 min 30'));
  assert.equal(formatRest(65), nb('1 min 05'));
  assert.equal(formatRest(120), nb('2 min'));
  assert.equal(formatRest(45), nb('45 s'));
  const settings = createDefaultSettings();
  assert.equal(sessionShape(settings), `3 tours, le dernier en série max · ${nb('repos 1 min 30')}`);
  assert.equal(sessionShape({ ...settings, setsPerExercise: 1, restSeconds: 60 }), `1 tour en série max · ${nb('repos 1 min')}`);
  assert.equal(sessionShape({ ...settings, restSeconds: 0 }), '3 tours, le dernier en série max · sans repos');
});

const testSession = (maxes, overrides = {}) =>
  makeSession({
    id: 'test1',
    type: 'test',
    startedAt: '2026-12-10T10:00:00.000Z',
    sets: Object.entries(maxes).map(([exercise, reps]) => makeSet({ exercise, kind: 'test', targetReps: null, reps })),
    ...overrides,
  });

test('nextSessionRows follows the session of the programme with targets and current maxes in their unit', () => {
  const settings = { ...createDefaultSettings(), program: { ...createDefaultSettings().program, B: ['lhang', 'pullup', 'dip', 'pushup', 'squat', 'row'] } };
  const sessions = [
    testSession({ pullup: 8, dip: 10, pushup: 20, squat: 30, lhang: 20 }),
    makeSession({
      id: 'n1',
      startedAt: '2026-12-12T10:00:00.000Z',
      sets: [makeSet({ exercise: 'pullup', kind: 'amrap', targetReps: null, reps: 11 })],
    }),
  ];
  const rows = nextSessionRows(rebuildState(sessions, settings), settings, 'B');
  assert.deepEqual(
    rows.map((row) => [row.exercise, row.name, row.target, row.max]),
    [
      ['lhang', 'Gainage à la barre', '12 s', '20 s'],
      ['pullup', 'Tractions', '5 reps', '11 reps'],
      ['dip', 'Dips', '6 reps', '10 reps'],
      ['pushup', 'Pompes', '12 reps', '20 reps'],
      ['squat', 'Squats', '18 reps', '30 reps'],
      ['row', 'Rowing barre basse', 'à fixer', '—'],
    ],
  );
});

test('activeProgress says where the active session stands', () => {
  assert.equal(activeProgress({ step: { kind: 'set' }, setNumber: 4, setCount: 15 }), 'Série 4 sur 15');
  assert.equal(activeProgress({ step: { kind: 'rest' }, setNumber: 4, setCount: 15 }), 'Repos avant la série 5 sur 15');
  assert.equal(activeProgress({ step: { kind: 'warmup' }, setNumber: 0, setCount: 5 }), 'Échauffement');
  assert.equal(activeProgress({ step: { kind: 'volume' }, setNumber: 5, setCount: 5 }), 'Tests finis, volume en option');
  assert.equal(activeProgress({ step: { kind: 'summary' }, setNumber: 15, setCount: 15 }), 'Bilan à enregistrer');
});

test('sortNewestFirst orders by start time, newest first, without mutating', () => {
  const sessions = [
    makeSession({ id: 'a', startedAt: '2026-12-10T10:00:00.000Z' }),
    makeSession({ id: 'b', startedAt: '2026-12-16T10:00:00.000Z' }),
    makeSession({ id: 'c', startedAt: '2026-12-12T10:00:00.000Z' }),
  ];
  assert.deepEqual(sortNewestFirst(sessions).map((s) => s.id), ['b', 'c', 'a']);
  assert.deepEqual(sessions.map((s) => s.id), ['a', 'b', 'c']);
});

test('sessionSummary lists reps per movement in the order first done, seconds for the hang', () => {
  const session = makeSession({
    sets: [
      makeSet({ exercise: 'pullup', reps: 5 }),
      makeSet({ exercise: 'lhang', reps: 12 }),
      makeSet({ exercise: 'pullup', reps: 5 }),
      makeSet({ exercise: 'lhang', reps: 12 }),
      makeSet({ exercise: 'pullup', kind: 'amrap', reps: 8 }),
    ],
  });
  assert.deepEqual(sessionSummary(session), ['Tractions 5 · 5 · 8', 'Gainage 12 · 12 s']);
  assert.deepEqual(sessionSummary(makeSession({ sets: [] })), []);
});

test('maxRows gives current max, first test and gap, a dash when never tested', () => {
  const sessions = [
    testSession({ pullup: 8, dip: 10, lhang: 20 }),
    testSession({ pullup: 9, dip: 7, lhang: 25 }, { id: 'test2', startedAt: '2026-12-14T10:00:00.000Z' }),
    makeSession({
      id: 'n1',
      startedAt: '2026-12-16T10:00:00.000Z',
      sets: [makeSet({ exercise: 'pullup', kind: 'amrap', targetReps: null, reps: 10 })],
    }),
  ];
  const rows = maxRows(rebuildState(sessions, createDefaultSettings()));
  assert.deepEqual(
    rows.map((row) => [row.exercise, row.current, row.first, row.gap]),
    [
      ['pullup', '10 reps', '8 reps', '+2'],
      ['dip', '7 reps', '10 reps', '−3'],
      ['pushup', '—', '—', '—'],
      ['squat', '—', '—', '—'],
      ['lhang', '25 s', '20 s', '+5 s'],
    ],
  );
  assert.equal(formatGap('pushup', 0), '0');
});

test('formatDuration', () => {
  assert.equal(formatDuration('2026-12-20T10:00:00.000Z', '2026-12-20T10:32:10.000Z'), '32 min');
  assert.equal(formatDuration('2026-12-20T10:00:00.000Z', '2026-12-20T11:05:00.000Z'), '1 h 05');
  assert.equal(formatDuration('2026-12-20T10:00:00.000Z', '2026-12-20T10:00:20.000Z'), 'moins d’1 min');
  assert.equal(formatDuration('2026-12-20T10:00:00.000Z', null), null);
});

test('setRows keeps the order done, targets when set, failNote of tests only', () => {
  const session = makeSession({
    sets: [
      makeSet({ exercise: 'pullup', kind: 'test', targetReps: null, reps: 8, failNote: 'menton' }),
      makeSet({ exercise: 'lhang', kind: 'work', targetReps: 10, reps: 10, failNote: 'ignored' }),
      makeSet({ exercise: 'dip', kind: 'amrap', targetReps: null, reps: 1 }),
    ],
  });
  assert.deepEqual(setRows(session), [
    { exercise: 'pullup', name: 'Tractions', kind: 'test', target: null, result: '8 reps', failNote: 'menton' },
    { exercise: 'lhang', name: 'Gainage à la barre', kind: 'work', target: '10 s', result: '10 s', failNote: null },
    { exercise: 'dip', name: 'Dips', kind: 'amrap', target: null, result: '1 rep', failNote: null },
  ]);
});
