import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createDefaultSettings, EXERCISE_IDS, validateDocument } from '../app/js/schema.js';
import {
  allFields,
  documentWithSettings,
  fractionToPercent,
  GENERAL_SECTIONS,
  moveExercise,
  percentToFraction,
  progressionFields,
  shownValue,
  storedValue,
  withOrder,
  withShownValue,
} from '../app/js/settings-form.js';
import { makeDocument, makeSession } from './helpers.js';

const fieldById = (id) => allFields().find((f) => f.id === id);

test('percent conversion goes both ways', () => {
  assert.equal(fractionToPercent(0.6), 60);
  assert.equal(fractionToPercent(1), 100);
  assert.equal(fractionToPercent(0.05), 5);
  assert.equal(percentToFraction(60), 0.6);
  assert.equal(percentToFraction(100), 1);
  for (let p = 5; p <= 100; p += 1) assert.equal(fractionToPercent(percentToFraction(p)), p);
});

test('a fraction that is not a whole percent is shown rounded', () => {
  assert.equal(fractionToPercent(0.333), 33);
  assert.equal(fractionToPercent(0.625), 63);
  const settings = { ...createDefaultSettings(), startFraction: 0.333 };
  assert.equal(shownValue(settings, fieldById('startFraction')), 33);
});

test('field descriptions hold the asked bounds and steps', () => {
  const expected = {
    startFraction: [5, 100, 5],
    setsPerExercise: [1, 10, 1],
    floorSets: [1, 10, 1],
    restSeconds: [0, 3600, 15],
    testRestSeconds: [0, 3600, 30],
  };
  const general = GENERAL_SECTIONS.flatMap((section) => section.fields);
  assert.deepEqual(general.map((f) => f.id), ['startFraction', 'setsPerExercise', 'floorSets', 'restSeconds', 'testRestSeconds']);
  for (const f of general) assert.deepEqual([f.min, f.max, f.step], expected[f.id], f.id);
  for (const id of EXERCISE_IDS) {
    const [step, margin] = progressionFields(id);
    assert.deepEqual([step.path, step.min, step.max, step.step], [['progression', id, 'step'], 1, 30, 1]);
    assert.deepEqual([margin.path, margin.min, margin.max, margin.step], [['progression', id, 'raiseMargin'], 1, 120, 1]);
  }
  assert.equal(allFields().length, 5 + 2 * EXERCISE_IDS.length);
  assert.equal(new Set(allFields().map((f) => f.id)).size, allFields().length);
});

test('progression fields use the unit of their movement', () => {
  assert.equal(progressionFields('pullup')[0].suffix, 'reps');
  assert.equal(progressionFields('lhang')[0].suffix, 's');
  assert.equal(progressionFields('lhang')[1].suffix, 's');
  assert.match(progressionFields('lhang')[0].a11yLabel, /Gainage à la barre/);
});

test('defaults are shown as expected', () => {
  const settings = createDefaultSettings();
  const shown = Object.fromEntries(allFields().map((f) => [f.id, shownValue(settings, f)]));
  assert.equal(shown.startFraction, 60);
  assert.equal(shown.restSeconds, 90);
  assert.equal(shown['squat.step'], 2);
  assert.equal(shown['lhang.raiseMargin'], 8);
});

test('withShownValue changes that one value and never mutates its input', () => {
  for (const f of allFields()) {
    const settings = createDefaultSettings();
    const before = structuredClone(settings);
    const shown = shownValue(settings, f) === f.max ? f.min : f.max;
    const next = withShownValue(settings, f, shown);
    assert.deepEqual(settings, before, f.id);
    assert.equal(shownValue(next, f), shown, f.id);
    // Everything else is equal.
    const restored = withShownValue(next, f, shownValue(settings, f));
    assert.deepEqual(restored, settings, f.id);
    assert.notEqual(next.progression, settings.progression);
    assert.notEqual(next.exerciseOrder, settings.exerciseOrder);
  }
});

test('withShownValue stores the percent as a fraction', () => {
  const next = withShownValue(createDefaultSettings(), fieldById('startFraction'), 75);
  assert.equal(next.startFraction, 0.75);
  assert.equal(storedValue(next, fieldById('startFraction')), 0.75);
});

test('moveExercise moves up and down and stops at both ends', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  const frozen = Object.freeze([...order]);
  assert.deepEqual(moveExercise(frozen, 2, -1), ['a', 'c', 'b', 'd', 'e']);
  assert.deepEqual(moveExercise(frozen, 2, 1), ['a', 'b', 'd', 'c', 'e']);
  assert.deepEqual(moveExercise(frozen, 0, -1), order);
  assert.deepEqual(moveExercise(frozen, 4, 1), order);
  assert.deepEqual(moveExercise(frozen, 0, 1), ['b', 'a', 'c', 'd', 'e']);
  assert.deepEqual(moveExercise(frozen, 4, -1), ['a', 'b', 'c', 'e', 'd']);
  assert.notEqual(moveExercise(frozen, 0, -1), frozen);
  assert.deepEqual(frozen, order);
});

test('withOrder returns new settings and leaves the input alone', () => {
  const settings = createDefaultSettings();
  const before = structuredClone(settings);
  const order = moveExercise(settings.exerciseOrder, 4, -1);
  const next = withOrder(settings, order);
  assert.deepEqual(next.exerciseOrder, ['pullup', 'dip', 'pushup', 'lhang', 'squat']);
  assert.deepEqual(settings, before);
  assert.deepEqual({ ...next, exerciseOrder: before.exerciseOrder }, before);
});

test('every reachable value of every field passes validateDocument', () => {
  const doc = makeDocument([makeSession()]);
  for (const f of allFields()) {
    for (let shown = f.min; shown <= f.max; shown += 1) {
      const result = validateDocument({ ...doc, settings: withShownValue(doc.settings, f, shown) });
      assert.ok(result.ok, `${f.id} = ${shown}: ${result.ok ? '' : result.errors.join(', ')}`);
    }
  }
});

test('every reachable order passes validateDocument', () => {
  const doc = makeDocument();
  let order = [...doc.settings.exerciseOrder];
  // Walk through many orders by repeated moves.
  for (let i = 0; i < 200; i += 1) {
    order = moveExercise(order, (i * 7) % 5, i % 3 === 0 ? -1 : 1);
    assert.ok(validateDocument({ ...doc, settings: withOrder(doc.settings, order) }).ok, order.join(','));
    assert.deepEqual([...order].sort(), [...EXERCISE_IDS].sort());
  }
});

test('documentWithSettings changes the settings only', () => {
  const doc = makeDocument([makeSession()]);
  const settings = withShownValue(doc.settings, fieldById('setsPerExercise'), 5);
  const result = documentWithSettings(doc, settings);
  assert.ok(result.ok);
  assert.equal(result.doc.sessions, doc.sessions);
  assert.equal(result.doc.active, doc.active);
  assert.equal(result.doc.settings, settings);
  assert.equal(doc.settings.setsPerExercise, 3);
});

test('documentWithSettings refuses invalid settings', () => {
  const doc = makeDocument();
  const result = documentWithSettings(doc, { ...doc.settings, setsPerExercise: 0 });
  assert.equal(result.ok, false);
  assert.ok(result.errors.length > 0);
});
