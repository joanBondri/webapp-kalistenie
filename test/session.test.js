import test from 'node:test';
import assert from 'node:assert/strict';

import { createEmptyDocument, validateDocument } from '../app/js/schema.js';
import {
  abandonSession,
  completeSet,
  completeWarmup,
  correctSet,
  deleteSession,
  extendRest,
  finishEarly,
  finishSession,
  getCurrent,
  setFeeling,
  skipRest,
  skipVolume,
  startSession,
  startVolume,
} from '../app/js/session.js';
import { makeDocument, makeSession } from './helpers.js';

const T0 = Date.parse('2026-12-20T10:00:00.000Z');
const at = (seconds) => new Date(T0 + seconds * 1000);
const iso = (seconds) => at(seconds).toISOString();

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

// Applies one transition: the input is deep-frozen and must come out unchanged,
// and the result must be a valid document.
function step(doc, fn, args) {
  const before = structuredClone(doc);
  deepFreeze(doc);
  const next = fn(doc, args);
  assert.deepEqual(doc, before, `${fn.name} mutated its input`);
  const result = validateDocument(next);
  assert.equal(result.ok, true, `${fn.name} returned an invalid document: ${result.errors?.join(', ')}`);
  return next;
}

// Compact view of the flow: 'set:pullup/work/4', 'rest:90', 'summary', ...
function flow(doc) {
  return doc.active.steps.map((s) => {
    if (s.kind === 'set') return `set:${s.exercise}/${s.setKind}/${s.targetReps}`;
    if (s.kind === 'rest') return `rest:${s.seconds}`;
    return s.kind;
  });
}

const kindAt = (doc) => doc.active.steps[doc.active.cursor].kind;
const sessionOf = (doc, id = 's1') => doc.sessions.find((s) => s.id === id);

const NORMAL_PLAN = [
  { exercise: 'pullup', kind: 'work', targetReps: 5 },
  { exercise: 'pullup', kind: 'work', targetReps: 5 },
  { exercise: 'dip', kind: 'amrap', targetReps: null },
];
const TEST_PLAN = [
  { exercise: 'pullup', kind: 'test', targetReps: null },
  { exercise: 'dip', kind: 'test', targetReps: null },
  { exercise: 'lhang', kind: 'test', targetReps: null },
];
const VOLUME_PLAN = [
  { exercise: 'pushup', kind: 'work', targetReps: 10 },
  { exercise: 'squat', kind: 'work', targetReps: 20 },
];

function docWith(settings = {}, sessions = []) {
  const doc = createEmptyDocument();
  return { ...doc, settings: { ...doc.settings, ...settings }, sessions };
}

function startTest(doc = docWith(), plannedSets = TEST_PLAN) {
  return step(doc, startSession, { id: 's1', type: 'test', plannedSets, now: at(0) });
}

// A test session standing on its feeling step, with results 8, 12, 30.
function testAtFeeling() {
  let doc = startTest();
  doc = step(doc, completeWarmup, { now: at(60) });
  doc = step(doc, completeSet, { reps: 8, now: at(100) });
  doc = step(doc, skipRest, { now: at(200) });
  doc = step(doc, completeSet, { reps: 12, now: at(400) });
  doc = step(doc, skipRest, { now: at(500) });
  doc = step(doc, completeSet, { reps: 30, now: at(600) });
  assert.equal(kindAt(doc), 'feeling');
  return doc;
}

// The same test after the feeling, standing on the first volume set.
function testInVolume() {
  let doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  return step(doc, startVolume, { plannedSets: VOLUME_PLAN, now: at(710) });
}

test('a normal session end to end: rests between sets, none after the last', () => {
  let doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  assert.deepEqual(flow(doc), ['set:pullup/work/5', 'rest:90', 'set:pullup/work/5', 'rest:90', 'set:dip/amrap/null', 'summary']);
  assert.deepEqual(sessionOf(doc), {
    id: 's1',
    startedAt: iso(0),
    endedAt: null,
    type: 'normal',
    status: 'in_progress',
    sets: [],
    feeling: null,
    note: null,
    bodyweightKg: null,
    engineSnapshot: doc.settings,
  });
  assert.deepEqual(doc.active, { sessionId: 's1', steps: doc.active.steps, cursor: 0, restEndsAt: null });

  doc = step(doc, completeSet, { reps: 5, now: at(30) });
  assert.equal(doc.active.cursor, 1);
  assert.equal(doc.active.restEndsAt, iso(120));
  doc = step(doc, skipRest, { now: at(100) });
  assert.equal(doc.active.restEndsAt, null);
  doc = step(doc, completeSet, { reps: 4, failNote: '  grip  ', now: at(130) });
  assert.equal(doc.active.restEndsAt, iso(220));
  doc = step(doc, skipRest, { now: at(240) });
  doc = step(doc, completeSet, { reps: 9, failNote: '   ', now: at(270) });
  assert.equal(kindAt(doc), 'summary');
  assert.equal(doc.active.restEndsAt, null);

  assert.deepEqual(sessionOf(doc).sets, [
    { exercise: 'pullup', variant: 'standard', addedLoadKg: null, kind: 'work', targetReps: 5, reps: 5, failNote: null, doneAt: iso(30) },
    { exercise: 'pullup', variant: 'standard', addedLoadKg: null, kind: 'work', targetReps: 5, reps: 4, failNote: 'grip', doneAt: iso(130) },
    { exercise: 'dip', variant: 'standard', addedLoadKg: null, kind: 'amrap', targetReps: null, reps: 9, failNote: null, doneAt: iso(270) },
  ]);
  assert.equal(sessionOf(doc).endedAt, null);

  doc = step(doc, finishSession, { feeling: 7, note: '  good  ', now: at(300) });
  assert.equal(doc.active, null);
  const s = sessionOf(doc);
  assert.equal(s.status, 'done');
  assert.equal(s.feeling, 7);
  assert.equal(s.note, 'good');
  assert.equal(s.endedAt, iso(300));
});

test('a normal session can finish without feeling or note', () => {
  let doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN.slice(0, 1), now: at(0) });
  assert.deepEqual(flow(doc), ['set:pullup/work/5', 'summary']);
  doc = step(doc, completeSet, { reps: 5, now: at(10) });
  doc = step(doc, finishSession, { note: '  ', now: at(20) });
  assert.equal(sessionOf(doc).feeling, null);
  assert.equal(sessionOf(doc).note, null);
  assert.equal(sessionOf(doc).status, 'done');
});

test('a floor session follows the normal flow with the normal rest', () => {
  const plan = [
    { exercise: 'pushup', kind: 'amrap', targetReps: null },
    { exercise: 'squat', kind: 'amrap', targetReps: null },
  ];
  let doc = step(docWith({ restSeconds: 60 }), startSession, { id: 's1', type: 'floor', plannedSets: plan, now: at(0) });
  assert.deepEqual(flow(doc), ['set:pushup/amrap/null', 'rest:60', 'set:squat/amrap/null', 'summary']);
  doc = step(doc, completeSet, { reps: 25, now: at(10) });
  assert.equal(doc.active.restEndsAt, iso(70));
  doc = step(doc, skipRest, { now: at(80) });
  doc = step(doc, completeSet, { reps: 40, now: at(120) });
  doc = step(doc, finishSession, { feeling: 5, now: at(130) });
  assert.equal(sessionOf(doc).type, 'floor');
  assert.equal(sessionOf(doc).status, 'done');
  assert.deepEqual(sessionOf(doc).sets.map((s) => s.reps), [25, 40]);
});

test('a test session end to end without the volume block', () => {
  let doc = startTest();
  assert.deepEqual(flow(doc), [
    'warmup',
    'set:pullup/test/null',
    'rest:300',
    'set:dip/test/null',
    'rest:300',
    'set:lhang/test/null',
    'feeling',
    'volume',
    'summary',
  ]);
  doc = step(doc, completeWarmup, { now: at(60) });
  assert.equal(kindAt(doc), 'set');
  doc = step(doc, completeSet, { reps: 8, now: at(100) });
  assert.equal(doc.active.restEndsAt, iso(400));
  doc = step(doc, skipRest, { now: at(400) });
  doc = step(doc, completeSet, { reps: 12, now: at(450) });
  doc = step(doc, skipRest, { now: at(750) });
  doc = step(doc, completeSet, { reps: 30, now: at(800) });
  assert.equal(kindAt(doc), 'feeling');
  assert.equal(doc.active.restEndsAt, null);
  assert.equal(sessionOf(doc).status, 'in_progress');

  doc = step(doc, setFeeling, { feeling: 8, now: at(820) });
  assert.equal(kindAt(doc), 'volume');
  let s = sessionOf(doc);
  assert.equal(s.status, 'done');
  assert.equal(s.feeling, 8);
  assert.equal(s.endedAt, iso(820));

  doc = step(doc, skipVolume, { now: at(830) });
  assert.equal(kindAt(doc), 'summary');
  doc = step(doc, finishSession, { note: 'tired', now: at(840) });
  s = sessionOf(doc);
  assert.equal(doc.active, null);
  assert.equal(s.status, 'done');
  assert.equal(s.feeling, 8);
  assert.equal(s.note, 'tired');
  assert.equal(s.endedAt, iso(840));
  assert.deepEqual(
    s.sets.map((x) => [x.exercise, x.kind, x.targetReps, x.reps]),
    [
      ['pullup', 'test', null, 8],
      ['dip', 'test', null, 12],
      ['lhang', 'test', null, 30],
    ],
  );
});

test('finishing a test with a new feeling replaces the one from the feeling step', () => {
  let doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  doc = step(doc, skipVolume, { now: at(710) });
  doc = step(doc, finishSession, { feeling: 9, now: at(720) });
  assert.equal(sessionOf(doc).feeling, 9);
});

test('a test session with the volume block', () => {
  let doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  doc = step(doc, startVolume, { plannedSets: VOLUME_PLAN, now: at(710) });
  assert.deepEqual(flow(doc), [
    'warmup',
    'set:pullup/test/null',
    'rest:300',
    'set:dip/test/null',
    'rest:300',
    'set:lhang/test/null',
    'feeling',
    'volume',
    'set:pushup/work/10',
    'rest:90',
    'set:squat/work/20',
    'summary',
  ]);
  assert.equal(doc.active.cursor, 8);
  assert.equal(doc.active.restEndsAt, null);

  doc = step(doc, completeSet, { reps: 10, now: at(750) });
  assert.equal(sessionOf(doc).endedAt, iso(750));
  assert.equal(doc.active.restEndsAt, iso(840));
  doc = step(doc, skipRest, { now: at(840) });
  doc = step(doc, completeSet, { reps: 18, failNote: 'legs', now: at(900) });
  assert.equal(kindAt(doc), 'summary');
  assert.equal(sessionOf(doc).endedAt, iso(900));
  assert.equal(sessionOf(doc).status, 'done');
  assert.deepEqual(sessionOf(doc).sets.slice(3), [
    { exercise: 'pushup', variant: 'standard', addedLoadKg: null, kind: 'work', targetReps: 10, reps: 10, failNote: null, doneAt: iso(750) },
    { exercise: 'squat', variant: 'standard', addedLoadKg: null, kind: 'work', targetReps: 20, reps: 18, failNote: 'legs', doneAt: iso(900) },
  ]);

  doc = step(doc, finishSession, { now: at(910) });
  assert.equal(doc.active, null);
  assert.equal(sessionOf(doc).feeling, 6);
  assert.equal(sessionOf(doc).endedAt, iso(910));
});

test('the volume rest uses the session snapshot, not the current settings', () => {
  let doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  doc = { ...doc, settings: { ...doc.settings, restSeconds: 10 } };
  doc = step(doc, startVolume, { plannedSets: VOLUME_PLAN, now: at(710) });
  assert.deepEqual(flow(doc).slice(8), ['set:pushup/work/10', 'rest:90', 'set:squat/work/20', 'summary']);
});

test('starting the volume block with no planned set skips it', () => {
  let doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  doc = step(doc, startVolume, { plannedSets: [], now: at(710) });
  assert.equal(kindAt(doc), 'summary');
  assert.equal(doc.active.steps.length, 9);
});

test('finishEarly in the volume block, on a set and on a rest', () => {
  // On a set.
  let doc = testInVolume();
  assert.equal(getCurrent(doc).canFinishEarly, true);
  doc = step(doc, finishEarly, { now: at(720) });
  assert.equal(kindAt(doc), 'summary');
  assert.equal(doc.active.restEndsAt, null);
  assert.equal(sessionOf(doc).sets.length, 3);
  doc = step(doc, finishSession, { now: at(730) });
  assert.equal(sessionOf(doc).status, 'done');

  // On a rest.
  doc = step(testInVolume(), completeSet, { reps: 10, now: at(750) });
  assert.equal(kindAt(doc), 'rest');
  assert.equal(getCurrent(doc).canFinishEarly, true);
  doc = step(doc, finishEarly, { now: at(760) });
  assert.equal(kindAt(doc), 'summary');
  assert.equal(doc.active.restEndsAt, null);
  assert.equal(sessionOf(doc).sets.length, 4);

  // On the volume step itself.
  doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  doc = step(doc, finishEarly, { now: at(705) });
  assert.equal(kindAt(doc), 'summary');
});

test('finishEarly is refused before the feeling, in a normal session and on the summary', () => {
  assert.throws(() => finishEarly(testAtFeeling(), { now: at(1) }), /finishEarly/);
  let normal = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  assert.throws(() => finishEarly(normal, { now: at(1) }), /finishEarly/);
  let doc = step(testInVolume(), finishEarly, { now: at(720) });
  assert.throws(() => finishEarly(doc, { now: at(721) }), /finishEarly/);
  assert.throws(() => finishEarly(createEmptyDocument(), { now: at(1) }), /Aucune séance/);
});

test('quitting a test before the feeling with no set removes the session', () => {
  const other = makeSession({ id: 's0' });
  let doc = startTest(docWith({}, [other]));
  doc = step(doc, abandonSession, { now: at(10) });
  assert.equal(doc.active, null);
  assert.deepEqual(doc.sessions, [other]);

  doc = step(startTest(), completeWarmup, { now: at(10) });
  doc = step(doc, abandonSession, { now: at(20) });
  assert.deepEqual(doc.sessions, []);
});

test('quitting a test before the feeling with sets abandons it without a feeling', () => {
  let doc = step(startTest(), completeWarmup, { now: at(60) });
  doc = step(doc, completeSet, { reps: 8, now: at(100) });
  doc = step(doc, abandonSession, { now: at(150) });
  const s = sessionOf(doc);
  assert.equal(doc.active, null);
  assert.equal(s.status, 'abandoned');
  assert.equal(s.feeling, null);
  assert.equal(s.endedAt, iso(150));
  assert.deepEqual(s.sets.map((x) => x.reps), [8]);

  // On the feeling step too.
  doc = step(testAtFeeling(), abandonSession, { now: at(650) });
  assert.equal(sessionOf(doc).status, 'abandoned');
  assert.equal(sessionOf(doc).feeling, null);
  assert.equal(sessionOf(doc).sets.length, 3);
});

test('abandoning a done test during the volume block keeps it done', () => {
  let doc = step(testInVolume(), completeSet, { reps: 10, now: at(750) });
  const before = sessionOf(doc);
  doc = step(doc, abandonSession, { now: at(800) });
  assert.equal(doc.active, null);
  assert.deepEqual(sessionOf(doc), before);
  assert.equal(sessionOf(doc).status, 'done');
  assert.equal(sessionOf(doc).feeling, 6);
});

test('abandoning a normal session with sets, and without an active session', () => {
  let doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  doc = step(doc, completeSet, { reps: 5, now: at(30) });
  doc = step(doc, abandonSession, { now: at(40) });
  assert.equal(sessionOf(doc).status, 'abandoned');
  assert.throws(() => abandonSession(doc, { now: at(50) }), /Aucune séance/);
});

test('extendRest before and after the end of the rest', () => {
  let doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  doc = step(doc, completeSet, { reps: 5, now: at(0) });
  assert.equal(doc.active.restEndsAt, iso(90));
  // Before the end: added to the planned end.
  doc = step(doc, extendRest, { seconds: 30, now: at(60) });
  assert.equal(doc.active.restEndsAt, iso(120));
  // After the end: counted from now.
  doc = step(doc, extendRest, { seconds: 30, now: at(180) });
  assert.equal(doc.active.restEndsAt, iso(210));
  assert.equal(kindAt(doc), 'rest');
  assert.throws(() => extendRest(doc, { seconds: 0, now: at(200) }), /seconds/);
  assert.throws(() => extendRest(doc, { seconds: 1.5, now: at(200) }), /seconds/);
});

test('correctSet is allowed on the feeling step and on the summary of an unfinished session', () => {
  let doc = testAtFeeling();
  doc = step(doc, correctSet, { index: 1, reps: 11 });
  assert.deepEqual(sessionOf(doc).sets.map((s) => s.reps), [8, 11, 30]);
  assert.equal(kindAt(doc), 'feeling');

  let normal = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN.slice(0, 1), now: at(0) });
  normal = step(normal, completeSet, { reps: 5, now: at(10) });
  normal = step(normal, correctSet, { index: 0, reps: 0 });
  assert.equal(sessionOf(normal).sets[0].reps, 0);
});

test('correctSet is refused elsewhere and with bad input', () => {
  // On a set, a rest, the warmup.
  let doc = startTest();
  assert.throws(() => correctSet(doc, { index: 0, reps: 1 }), /correctSet/);
  doc = step(doc, completeWarmup, { now: at(60) });
  doc = step(doc, completeSet, { reps: 8, now: at(100) });
  assert.equal(kindAt(doc), 'rest');
  assert.throws(() => correctSet(doc, { index: 0, reps: 1 }), /correctSet/);
  doc = step(doc, skipRest, { now: at(200) });
  assert.throws(() => correctSet(doc, { index: 0, reps: 1 }), /correctSet/);

  // Once the test is done: volume step, volume set, summary.
  doc = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  assert.throws(() => correctSet(doc, { index: 0, reps: 1 }), /correctSet/);
  const vol = step(doc, startVolume, { plannedSets: VOLUME_PLAN, now: at(710) });
  assert.throws(() => correctSet(vol, { index: 0, reps: 1 }), /correctSet/);
  doc = step(doc, skipVolume, { now: at(720) });
  assert.throws(() => correctSet(doc, { index: 0, reps: 1 }), /correctSet/);

  // Bad input on an allowed step.
  const feeling = testAtFeeling();
  assert.throws(() => correctSet(feeling, { index: 3, reps: 1 }), /correctSet/);
  assert.throws(() => correctSet(feeling, { index: -1, reps: 1 }), /correctSet/);
  assert.throws(() => correctSet(feeling, { index: 0, reps: -1 }), /reps/);
  assert.throws(() => correctSet(feeling, { index: 0, reps: 2.5 }), /reps/);

  // No active session.
  assert.throws(() => correctSet(createEmptyDocument(), { index: 0, reps: 1 }), /Aucune séance/);
});

test('a rest duration of 0 leaves no rest step', () => {
  let doc = step(docWith({ restSeconds: 0 }), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  assert.deepEqual(flow(doc), ['set:pullup/work/5', 'set:pullup/work/5', 'set:dip/amrap/null', 'summary']);
  doc = step(doc, completeSet, { reps: 5, now: at(10) });
  assert.equal(kindAt(doc), 'set');
  assert.equal(doc.active.restEndsAt, null);

  let t = step(docWith({ testRestSeconds: 0, restSeconds: 0 }), startSession, {
    id: 's1',
    type: 'test',
    plannedSets: TEST_PLAN,
    now: at(0),
  });
  assert.deepEqual(flow(t), ['warmup', 'set:pullup/test/null', 'set:dip/test/null', 'set:lhang/test/null', 'feeling', 'volume', 'summary']);
  t = step(t, completeWarmup, { now: at(1) });
  t = step(t, completeSet, { reps: 1, now: at(2) });
  t = step(t, completeSet, { reps: 1, now: at(3) });
  t = step(t, completeSet, { reps: 1, now: at(4) });
  t = step(t, setFeeling, { feeling: 5, now: at(5) });
  t = step(t, startVolume, { plannedSets: VOLUME_PLAN, now: at(6) });
  assert.deepEqual(flow(t).slice(5), ['volume', 'set:pushup/work/10', 'set:squat/work/20', 'summary']);
});

test('getCurrent fields at each kind of step', () => {
  assert.equal(getCurrent(createEmptyDocument()), null);

  let doc = startTest();
  let c = getCurrent(doc);
  assert.equal(c.session, sessionOf(doc));
  assert.deepEqual(c.step, { kind: 'warmup' });
  assert.equal(c.index, 0);
  assert.equal(c.total, 9);
  assert.equal(c.restEndsAt, null);
  assert.equal(c.setNumber, 0);
  assert.equal(c.setCount, 3);
  assert.deepEqual(c.nextSet, { kind: 'set', exercise: 'pullup', setKind: 'test', targetReps: null });
  assert.equal(c.canFinishEarly, false);

  doc = step(doc, completeWarmup, { now: at(60) });
  c = getCurrent(doc);
  assert.equal(c.step.kind, 'set');
  assert.equal(c.index, 1);
  assert.equal(c.setNumber, 1);
  assert.deepEqual(c.nextSet, { kind: 'set', exercise: 'dip', setKind: 'test', targetReps: null });

  doc = step(doc, completeSet, { reps: 8, now: at(100) });
  c = getCurrent(doc);
  assert.deepEqual(c.step, { kind: 'rest', seconds: 300 });
  assert.equal(c.restEndsAt, iso(400));
  assert.equal(c.setNumber, 1);
  assert.equal(c.nextSet.exercise, 'dip');
  assert.equal(c.canFinishEarly, false);

  doc = step(doc, skipRest, { now: at(200) });
  assert.equal(getCurrent(doc).setNumber, 2);

  doc = testAtFeeling();
  c = getCurrent(doc);
  assert.equal(c.step.kind, 'feeling');
  assert.equal(c.setNumber, 3);
  assert.equal(c.nextSet, null);
  assert.equal(c.canFinishEarly, false);

  doc = step(doc, setFeeling, { feeling: 6, now: at(700) });
  c = getCurrent(doc);
  assert.equal(c.step.kind, 'volume');
  assert.equal(c.setNumber, 3);
  assert.equal(c.setCount, 3);
  assert.equal(c.nextSet, null);
  assert.equal(c.canFinishEarly, true);

  doc = step(doc, startVolume, { plannedSets: VOLUME_PLAN, now: at(710) });
  c = getCurrent(doc);
  assert.equal(c.step.kind, 'set');
  assert.equal(c.total, 12);
  assert.equal(c.setNumber, 4);
  assert.equal(c.setCount, 5);
  assert.deepEqual(c.nextSet, { kind: 'set', exercise: 'squat', setKind: 'work', targetReps: 20 });
  assert.equal(c.canFinishEarly, true);

  doc = step(doc, finishEarly, { now: at(720) });
  c = getCurrent(doc);
  assert.equal(c.step.kind, 'summary');
  assert.equal(c.index, 11);
  assert.equal(c.setNumber, 5);
  assert.equal(c.nextSet, null);
  assert.equal(c.canFinishEarly, false);
});

test('the engine snapshot is a deep copy of the settings', () => {
  const doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  const snapshot = structuredClone(sessionOf(doc).engineSnapshot);
  assert.deepEqual(snapshot, doc.settings);
  assert.notEqual(sessionOf(doc).engineSnapshot, doc.settings);
  assert.notEqual(sessionOf(doc).engineSnapshot.exerciseOrder, doc.settings.exerciseOrder);
  assert.notEqual(sessionOf(doc).engineSnapshot.progression.pullup, doc.settings.progression.pullup);

  // Replacing the settings later leaves the snapshot alone.
  const changed = { ...doc, settings: { ...doc.settings, restSeconds: 10, exerciseOrder: ['lhang', 'squat', 'pushup', 'dip', 'pullup'] } };
  assert.deepEqual(sessionOf(changed).engineSnapshot, snapshot);

  // Mutating the original settings object after the start does not reach the snapshot.
  const source = docWith();
  const started = startSession(source, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  source.settings.exerciseOrder.reverse();
  source.settings.progression.dip.step = 7;
  assert.deepEqual(sessionOf(started).engineSnapshot.exerciseOrder, ['pullup', 'dip', 'pushup', 'squat', 'lhang']);
  assert.equal(sessionOf(started).engineSnapshot.progression.dip.step, 1);
});

test('deleteSession with and without active', () => {
  const doc = makeDocument([makeSession({ id: 's0' })]);
  const started = step(doc, startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });

  const withoutOther = step(started, deleteSession, 's0');
  assert.deepEqual(withoutOther.sessions.map((s) => s.id), ['s1']);
  assert.deepEqual(withoutOther.active, started.active);

  const withoutActive = step(started, deleteSession, 's1');
  assert.deepEqual(withoutActive.sessions.map((s) => s.id), ['s0']);
  assert.equal(withoutActive.active, null);

  // A done test still in its volume block.
  const vol = step(testInVolume(), deleteSession, 's1');
  assert.deepEqual(vol.sessions, []);
  assert.equal(vol.active, null);

  assert.equal(step(started, deleteSession, 'nope'), started);
});

test('every call on the wrong step throws', () => {
  const normalStart = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  const normalRest = step(normalStart, completeSet, { reps: 5, now: at(10) });
  let normalSummary = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN.slice(0, 1), now: at(0) });
  normalSummary = step(normalSummary, completeSet, { reps: 5, now: at(10) });
  const testWarmup = startTest();
  const testFeeling = testAtFeeling();
  const testVolume = step(testAtFeeling(), setFeeling, { feeling: 6, now: at(700) });
  const states = { normalStart, normalRest, normalSummary, testWarmup, testFeeling, testVolume };

  const now = at(1000);
  const calls = {
    warmup: (d) => completeWarmup(d, { now }),
    set: (d) => completeSet(d, { reps: 1, now }),
    rest: (d) => skipRest(d, { now }),
    extendRest: (d) => extendRest(d, { seconds: 30, now }),
    feeling: (d) => setFeeling(d, { feeling: 5, now }),
    startVolume: (d) => startVolume(d, { plannedSets: VOLUME_PLAN, now }),
    volume: (d) => skipVolume(d, { now }),
    summary: (d) => finishSession(d, { now }),
  };
  const allowedOn = {
    warmup: ['testWarmup'],
    set: ['normalStart'],
    rest: ['normalRest'],
    extendRest: ['normalRest'],
    feeling: ['testFeeling'],
    startVolume: ['testVolume'],
    volume: ['testVolume'],
    summary: ['normalSummary'],
  };
  for (const [name, call] of Object.entries(calls)) {
    for (const [stateName, state] of Object.entries(states)) {
      if (allowedOn[name].includes(stateName)) {
        assert.doesNotThrow(() => call(state), `${name} on ${stateName}`);
      } else {
        assert.throws(() => call(state), Error, `${name} on ${stateName}`);
      }
    }
  }

  // And without any active session.
  const empty = createEmptyDocument();
  for (const call of Object.values(calls)) assert.throws(() => call(empty), /Aucune séance/);
});

test('bad inputs throw', () => {
  const doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  assert.throws(() => startSession(doc, { id: 's2', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) }), /déjà en cours/);
  const empty = docWith();
  assert.throws(() => startSession(empty, { id: 's1', type: 'normal', plannedSets: [], now: at(0) }), /plannedSets/);
  assert.throws(() => startSession(empty, { id: 's1', type: 'hiit', plannedSets: NORMAL_PLAN, now: at(0) }), /type/);
  assert.throws(
    () => startSession(empty, { id: 's1', type: 'normal', plannedSets: [{ exercise: 'curl', kind: 'work', targetReps: 3 }], now: at(0) }),
    /plannedSets/,
  );
  assert.throws(() => startSession(empty, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: 'today' }), /now/);
  const taken = makeDocument([makeSession({ id: 's1' })]);
  assert.throws(() => startSession(taken, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) }), /déjà utilisé/);

  assert.throws(() => completeSet(doc, { reps: -1, now: at(1) }), /reps/);
  assert.throws(() => completeSet(doc, { reps: 1.5, now: at(1) }), /reps/);
  assert.throws(() => completeSet(doc, { reps: '3', now: at(1) }), /reps/);

  const feeling = testAtFeeling();
  for (const bad of [0, 11, 5.5, null, '7']) {
    assert.throws(() => setFeeling(feeling, { feeling: bad, now: at(1) }), /feeling/);
  }
  let summary = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN.slice(0, 1), now: at(0) });
  summary = step(summary, completeSet, { reps: 5, now: at(10) });
  assert.throws(() => finishSession(summary, { feeling: 0, now: at(20) }), /feeling/);
  assert.throws(() => finishSession(summary, { note: 42, now: at(20) }), /note/);
});

test('a resumed document (round-tripped through JSON) continues the same way', () => {
  let doc = step(docWith(), startSession, { id: 's1', type: 'normal', plannedSets: NORMAL_PLAN, now: at(0) });
  doc = step(doc, completeSet, { reps: 5, now: at(30) });
  const reloaded = validateDocument(JSON.parse(JSON.stringify(doc))).doc;
  assert.deepEqual(reloaded, doc);
  const c = getCurrent(reloaded);
  assert.equal(c.step.kind, 'rest');
  assert.equal(c.restEndsAt, iso(120));
  const next = step(reloaded, skipRest, { now: at(120) });
  assert.equal(getCurrent(next).setNumber, 2);
});
