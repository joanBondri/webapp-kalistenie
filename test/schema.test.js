import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EXERCISES,
  EXERCISE_IDS,
  SCHEMA_VERSION,
  copySettings,
  createDefaultSettings,
  createEmptyDocument,
  migrate,
  readDocument,
  validateDocument,
} from '../app/js/schema.js';
import { makeActive, makeDocument, makeSession, makeSet, makeV1Settings } from './helpers.js';

test('the five movements, with the hang hold counted in seconds', () => {
  assert.deepEqual(EXERCISE_IDS, ['pullup', 'dip', 'pushup', 'squat', 'lhang']);
  assert.deepEqual(
    EXERCISE_IDS.map((id) => EXERCISES[id].unit),
    ['reps', 'reps', 'reps', 'reps', 'seconds'],
  );
});

test('the empty document is valid and uses the default settings', () => {
  const result = validateDocument(createEmptyDocument());
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc.settings, {
    startFraction: 0.6,
    setsPerExercise: 3,
    restSeconds: 90,
    testRestSeconds: 300,
    floorSets: 1,
    exerciseOrder: ['pullup', 'dip', 'pushup', 'squat', 'lhang'],
    progression: {
      pullup: { step: 1, raiseMargin: 3 },
      dip: { step: 1, raiseMargin: 3 },
      pushup: { step: 1, raiseMargin: 3 },
      squat: { step: 2, raiseMargin: 10 },
      lhang: { step: 2, raiseMargin: 8 },
    },
  });
  assert.deepEqual(result.doc.sessions, []);
  assert.equal(result.doc.active, null);
});

test('default settings and settings copies share nothing', () => {
  const a = createDefaultSettings();
  a.exerciseOrder.reverse();
  a.progression.pullup.step = 5;
  assert.deepEqual(createDefaultSettings().exerciseOrder, ['pullup', 'dip', 'pushup', 'squat', 'lhang']);
  assert.equal(createDefaultSettings().progression.pullup.step, 1);

  const original = createDefaultSettings();
  const copy = copySettings(original);
  assert.deepEqual(copy, original);
  copy.exerciseOrder.reverse();
  copy.progression.squat.step = 9;
  assert.deepEqual(original, createDefaultSettings());
});

test('a document with a finished and an in-progress session round-trips unchanged', () => {
  const doc = makeDocument(
    [
      makeSession({
        id: 's0',
        type: 'test',
        sets: [
          makeSet({ kind: 'test', targetReps: null, reps: 8, failNote: 'grip' }),
          makeSet({ exercise: 'lhang', kind: 'test', targetReps: null, reps: 25 }),
        ],
      }),
      makeSession({ id: 's1', status: 'in_progress', endedAt: null, feeling: null }),
    ],
    makeActive('s1', { cursor: 1, restEndsAt: '2026-12-20T10:06:30.000Z' }),
  );
  const result = validateDocument(doc);
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc, doc);
});

test('optional set fields get their defaults', () => {
  const set = { exercise: 'squat', kind: 'amrap', reps: 31, doneAt: '2026-12-20T10:05:00.000Z' };
  const result = validateDocument(makeDocument([makeSession({ sets: [set] })]));
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc.sessions[0].sets[0], {
    exercise: 'squat',
    variant: 'standard',
    addedLoadKg: null,
    kind: 'amrap',
    targetReps: null,
    reps: 31,
    failNote: null,
    doneAt: '2026-12-20T10:05:00.000Z',
  });
});

test('unknown fields are dropped', () => {
  const doc = makeDocument([makeSession({ id: 's1', status: 'in_progress', endedAt: null, extra: 1 })], makeActive('s1'));
  doc.junk = true;
  doc.settings.junk = true;
  doc.settings.progression.plank = { step: 1, raiseMargin: 1 };
  doc.settings.progression.dip.junk = true;
  doc.active.junk = true;
  doc.active.steps[0].junk = true;
  doc.active.steps[1].exercise = 'dip';
  const result = validateDocument(doc);
  assert.equal(result.ok, true);
  assert.equal('junk' in result.doc, false);
  assert.equal('junk' in result.doc.settings, false);
  assert.equal('plank' in result.doc.settings.progression, false);
  assert.equal('junk' in result.doc.settings.progression.dip, false);
  assert.equal('extra' in result.doc.sessions[0], false);
  assert.equal('junk' in result.doc.active, false);
  assert.deepEqual(result.doc.active.steps[0], { kind: 'set', exercise: 'pullup', setKind: 'work', targetReps: 4 });
  assert.deepEqual(result.doc.active.steps[1], { kind: 'rest', seconds: 90 });
});

test('each invalid value is reported with its location', () => {
  const cases = [
    [(d) => (d.settings.startFraction = 0), 'settings.startFraction'],
    [(d) => (d.settings.startFraction = 1.2), 'settings.startFraction'],
    [(d) => (d.settings.setsPerExercise = 2.5), 'settings.setsPerExercise'],
    [(d) => (d.settings.restSeconds = '90'), 'settings.restSeconds'],
    [(d) => (d.settings.testRestSeconds = -1), 'settings.testRestSeconds'],
    [(d) => delete d.settings.floorSets, 'settings.floorSets'],
    [(d) => (d.settings.exerciseOrder = ['pullup', 'dip', 'pushup']), 'settings.exerciseOrder'],
    [(d) => (d.settings.exerciseOrder = ['pullup', 'dip', 'dip', 'squat', 'lhang']), 'settings.exerciseOrder'],
    [(d) => (d.settings.progression = null), 'settings.progression'],
    [(d) => delete d.settings.progression.lhang, 'settings.progression.lhang'],
    [(d) => (d.settings.progression.pullup.step = 0), 'settings.progression.pullup.step'],
    [(d) => (d.settings.progression.squat.raiseMargin = 1.5), 'settings.progression.squat.raiseMargin'],
    [(d) => (d.sessions = {}), 'sessions'],
    [(d) => (d.sessions[0].id = ''), 'sessions[1].id'],
    [(d) => (d.sessions[0].startedAt = 'hier'), 'sessions[1].startedAt'],
    [(d) => (d.sessions[0].type = 'warmup'), 'sessions[1].type'],
    [(d) => (d.sessions[0].status = 'paused'), 'sessions[1].status'],
    [(d) => (d.sessions[0].feeling = 11), 'sessions[1].feeling'],
    [(d) => (d.sessions[0].engineSnapshot = null), 'sessions[1].engineSnapshot'],
    [(d) => delete d.sessions[0].engineSnapshot.progression, 'sessions[1].engineSnapshot.progression'],
    [(d) => (d.sessions[0].sets[0].exercise = 'plank'), 'sessions[1].sets[1].exercise'],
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

test('the resume state must point at a session that can be resumed', () => {
  const inProgress = () => makeSession({ id: 's1', status: 'in_progress', endedAt: null, feeling: null });

  assert.equal(validateDocument(makeDocument([inProgress()], makeActive('s1'))).ok, true);

  // A test session is done from the feeling step on, while its volume block may still be running.
  const doneTest = makeSession({ id: 's1', type: 'test' });
  assert.equal(validateDocument(makeDocument([doneTest], makeActive('s1'))).ok, true);

  const cases = [
    [makeDocument([inProgress()], makeActive('other')), 'active.sessionId'],
    [makeDocument([makeSession({ id: 's1' })], makeActive('s1')), 'active.sessionId'],
    [makeDocument([makeSession({ id: 's1', status: 'abandoned' })], makeActive('s1')), 'active.sessionId'],
    [makeDocument([inProgress()], null), 'sessions : séance en cours sans reprise possible'],
    [
      makeDocument([inProgress(), makeSession({ id: 's2', status: 'in_progress', endedAt: null })], makeActive('s1')),
      'sessions : séance en cours sans reprise possible (s2)',
    ],
    [makeDocument([inProgress()], 'oui'), 'active '],
    [makeDocument([inProgress()], makeActive('s1', { steps: [] })), 'active.steps'],
    [makeDocument([inProgress()], makeActive('s1', { steps: [{ kind: 'nap' }] })), 'active.steps[1]'],
    [
      makeDocument([inProgress()], makeActive('s1', { steps: [{ kind: 'set', exercise: 'plank', setKind: 'work', targetReps: 4 }] })),
      'active.steps[1].exercise',
    ],
    [
      makeDocument([inProgress()], makeActive('s1', { steps: [{ kind: 'set', exercise: 'dip', setKind: 'warmup', targetReps: 4 }] })),
      'active.steps[1].setKind',
    ],
    [
      makeDocument([inProgress()], makeActive('s1', { steps: [{ kind: 'rest', seconds: -5 }], restEndsAt: '2026-12-20T10:06:30.000Z' })),
      'active.steps[1].seconds',
    ],
    [makeDocument([inProgress()], makeActive('s1', { cursor: 4 })), 'active.cursor'],
    [makeDocument([inProgress()], makeActive('s1', { cursor: -1 })), 'active.cursor'],
    [makeDocument([inProgress()], makeActive('s1', { cursor: 1.5 })), 'active.cursor'],
    [makeDocument([inProgress()], makeActive('s1', { restEndsAt: 'bientôt' })), 'active.restEndsAt'],
    // Standing on a set with a rest timer running, or on a rest without one.
    [makeDocument([inProgress()], makeActive('s1', { cursor: 0, restEndsAt: '2026-12-20T10:06:30.000Z' })), 'active.restEndsAt'],
    [makeDocument([inProgress()], makeActive('s1', { cursor: 1, restEndsAt: null })), 'active.restEndsAt'],
  ];
  for (const [doc, expected] of cases) {
    const result = validateDocument(doc);
    assert.equal(result.ok, false, `expected a failure for ${expected}`);
    assert.ok(
      result.errors.some((error) => error.startsWith(expected)),
      `expected an error starting with "${expected}", got ${JSON.stringify(result.errors)}`,
    );
  }
});

test('migrate leaves a current document untouched', () => {
  const doc = makeDocument();
  assert.equal(migrate(doc), doc);
});

test('a version 1 document is migrated to the current shape', () => {
  const v1 = {
    app: 'calisthenie',
    schemaVersion: 1,
    settings: makeV1Settings({ step: 2, raiseMargin: 4, restSeconds: 75, exerciseOrder: ['dip', 'pullup', 'pushup'] }),
    sessions: [
      makeSession({ id: 'a', engineSnapshot: makeV1Settings() }),
      makeSession({ id: 'b', status: 'in_progress', endedAt: null, feeling: null, engineSnapshot: makeV1Settings() }),
    ],
  };
  const result = readDocument(v1);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.migrated, true);
  assert.equal(result.doc.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(result.doc.settings, {
    startFraction: 0.6,
    setsPerExercise: 3,
    restSeconds: 75,
    testRestSeconds: 300,
    floorSets: 1,
    exerciseOrder: ['dip', 'pullup', 'pushup', 'squat', 'lhang'],
    progression: {
      pullup: { step: 2, raiseMargin: 4 },
      dip: { step: 2, raiseMargin: 4 },
      pushup: { step: 2, raiseMargin: 4 },
      squat: { step: 2, raiseMargin: 10 },
      lhang: { step: 2, raiseMargin: 8 },
    },
  });
  assert.deepEqual(result.doc.sessions[0].engineSnapshot.progression.pullup, { step: 1, raiseMargin: 3 });
  assert.deepEqual(result.doc.sessions[0].sets, v1.sessions[0].sets);
  // Version 1 kept no resume state: an unfinished session becomes an abandoned one.
  assert.equal(result.doc.sessions[1].status, 'abandoned');
  assert.equal(result.doc.sessions[1].endedAt, result.doc.sessions[1].startedAt);
  assert.equal(result.doc.active, null);
});

test('a broken version 1 document is refused, not half-migrated', () => {
  for (const broken of [
    { schemaVersion: 1 },
    { schemaVersion: 1, settings: null, sessions: [] },
    { schemaVersion: 1, settings: makeV1Settings(), sessions: 'aucune' },
    { schemaVersion: 1, settings: makeV1Settings({ step: 0 }), sessions: [] },
    { schemaVersion: 1, settings: makeV1Settings(), sessions: [null] },
    { schemaVersion: 1, settings: makeV1Settings(), sessions: [makeSession({ engineSnapshot: 'x' })] },
  ]) {
    const result = readDocument(broken);
    assert.equal(result.ok, false, `expected a refusal for ${JSON.stringify(broken).slice(0, 80)}`);
    assert.equal(result.code, 'invalid');
  }
});

test('readDocument refuses a missing or newer version', () => {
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

test('the sound choice is kept, is on when absent, and must be a boolean', () => {
  const doc = createEmptyDocument();
  assert.equal(validateDocument({ ...doc, soundOn: false }).doc.soundOn, false);
  const { soundOn, ...older } = doc;
  assert.equal(soundOn, true);
  assert.equal(readDocument(older).doc.soundOn, true);
  assert.equal(validateDocument({ ...doc, soundOn: 'non' }).ok, false);
});
