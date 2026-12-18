import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCHEMA_VERSION,
  createDefaultSettings,
  createEmptyDocument,
  migrate,
  readDocument,
  validateDocument,
} from '../app/js/schema.js';
import { makeDocument, makeSession, makeSet } from './helpers.js';

test('the empty document is valid and uses the brief defaults', () => {
  const result = validateDocument(createEmptyDocument());
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc.settings, {
    startFraction: 0.6,
    setsPerExercise: 3,
    raiseMargin: 3,
    step: 1,
    restSeconds: 90,
    testRestSeconds: 300,
    exerciseOrder: ['pullup', 'dip', 'pushup'],
    floorSets: 1,
  });
  assert.deepEqual(result.doc.sessions, []);
});

test('default settings are fresh copies', () => {
  const a = createDefaultSettings();
  a.exerciseOrder.reverse();
  a.step = 5;
  assert.deepEqual(createDefaultSettings().exerciseOrder, ['pullup', 'dip', 'pushup']);
  assert.equal(createDefaultSettings().step, 1);
});

test('a full session round-trips unchanged', () => {
  const doc = makeDocument([
    makeSession({
      type: 'test',
      sets: [makeSet({ kind: 'test', targetReps: null, reps: 8, failNote: 'grip' })],
    }),
    makeSession({ id: 's2', status: 'in_progress', endedAt: null, feeling: null }),
  ]);
  const result = validateDocument(doc);
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc, doc);
});

test('optional set fields get their defaults', () => {
  const set = { exercise: 'dip', kind: 'amrap', reps: 9, doneAt: '2026-12-20T10:05:00.000Z' };
  const result = validateDocument(makeDocument([makeSession({ sets: [set] })]));
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc.sessions[0].sets[0], {
    exercise: 'dip',
    variant: 'standard',
    addedLoadKg: null,
    kind: 'amrap',
    targetReps: null,
    reps: 9,
    failNote: null,
    doneAt: '2026-12-20T10:05:00.000Z',
  });
});

test('unknown fields are dropped', () => {
  const doc = makeDocument([makeSession({ extra: 1 })]);
  doc.junk = true;
  doc.settings.junk = true;
  const result = validateDocument(doc);
  assert.equal(result.ok, true);
  assert.equal('junk' in result.doc, false);
  assert.equal('junk' in result.doc.settings, false);
  assert.equal('extra' in result.doc.sessions[0], false);
});

test('each invalid value is reported with its location', () => {
  const cases = [
    [(d) => (d.settings.startFraction = 0), 'settings.startFraction'],
    [(d) => (d.settings.startFraction = 1.2), 'settings.startFraction'],
    [(d) => (d.settings.setsPerExercise = 2.5), 'settings.setsPerExercise'],
    [(d) => (d.settings.step = 0), 'settings.step'],
    [(d) => (d.settings.restSeconds = '90'), 'settings.restSeconds'],
    [(d) => (d.settings.exerciseOrder = ['pullup', 'dip']), 'settings.exerciseOrder'],
    [(d) => (d.settings.exerciseOrder = ['pullup', 'dip', 'dip']), 'settings.exerciseOrder'],
    [(d) => delete d.settings.floorSets, 'settings.floorSets'],
    [(d) => (d.sessions = {}), 'sessions'],
    [(d) => (d.sessions[0].id = ''), 'sessions[1].id'],
    [(d) => (d.sessions[0].startedAt = 'hier'), 'sessions[1].startedAt'],
    [(d) => (d.sessions[0].type = 'warmup'), 'sessions[1].type'],
    [(d) => (d.sessions[0].status = 'paused'), 'sessions[1].status'],
    [(d) => (d.sessions[0].feeling = 11), 'sessions[1].feeling'],
    [(d) => (d.sessions[0].engineSnapshot = null), 'sessions[1].engineSnapshot'],
    [(d) => (d.sessions[0].sets[0].exercise = 'squat'), 'sessions[1].sets[1].exercise'],
    [(d) => (d.sessions[0].sets[0].kind = 'max'), 'sessions[1].sets[1].kind'],
    [(d) => (d.sessions[0].sets[0].reps = -1), 'sessions[1].sets[1].reps'],
    [(d) => (d.sessions[0].sets[0].reps = 3.5), 'sessions[1].sets[1].reps'],
    [(d) => (d.sessions[0].sets[0].targetReps = 0), 'sessions[1].sets[1].targetReps'],
    [(d) => (d.sessions[0].sets[0].doneAt = 12), 'sessions[1].sets[1].doneAt'],
  ];
  for (const [breakIt, where] of cases) {
    const doc = makeDocument();
    breakIt(doc);
    const result = validateDocument(doc);
    assert.equal(result.ok, false, `expected a failure for ${where}`);
    assert.ok(
      result.errors.some((error) => error.startsWith(`${where} `)),
      `expected an error at ${where}, got ${JSON.stringify(result.errors)}`,
    );
  }
});

test('duplicate session ids are rejected', () => {
  const result = validateDocument(makeDocument([makeSession(), makeSession()]));
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /identifiant en double/);
});

test('migrate leaves a current document untouched', () => {
  const doc = makeDocument();
  assert.equal(migrate(doc), doc);
});

test('readDocument refuses a missing, older-unknown or newer version', () => {
  assert.equal(readDocument(null).ok, false);
  assert.equal(readDocument([]).ok, false);
  assert.equal(readDocument({ settings: {}, sessions: [] }).code, 'invalid');
  assert.equal(readDocument({ ...makeDocument(), schemaVersion: 0 }).code, 'invalid');
  assert.equal(readDocument({ ...makeDocument(), schemaVersion: SCHEMA_VERSION + 1 }).code, 'newer');
});

test('readDocument accepts a current document without migrating', () => {
  const result = readDocument(makeDocument());
  assert.equal(result.ok, true);
  assert.equal(result.migrated, false);
});
