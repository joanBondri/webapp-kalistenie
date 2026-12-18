// What the settings form shows and how a shown value maps to the stored settings.
// Pure functions only: no storage, no DOM. Arguments are never mutated.

import { EXERCISE_IDS, copySettings, validateDocument } from './schema.js';
import { exerciseName, unitLabel } from './labels.js';

export const PERCENT_MIN = 5;
export const PERCENT_MAX = 100;

// 0.6 -> 60. A fraction that is not a whole percent (from an imported file) is shown rounded.
export function fractionToPercent(fraction) {
  return Math.round(fraction * 100);
}

// 60 -> 0.6
export function percentToFraction(percent) {
  return percent / 100;
}

const identity = (value) => value;

// A field edits one number of the settings, found at `path`.
// `toShown` turns the stored number into the one on screen, `toStored` does the reverse.
function field({ id, path, label, help = null, min, max, step, suffix = '', toShown = identity, toStored = identity }) {
  return Object.freeze({ id, path: Object.freeze(path), label, help, min, max, step, suffix, toShown, toStored });
}

// The fields at the top of the form, in display order, grouped under a title.
export const GENERAL_SECTIONS = Object.freeze([
  Object.freeze({
    title: 'Séances',
    fields: Object.freeze([
      field({
        id: 'startFraction',
        path: ['startFraction'],
        label: 'Cible après un test',
        help: 'En pourcentage de ton max : à 60 %, un max de 10 donne une cible de 6.',
        min: PERCENT_MIN,
        max: PERCENT_MAX,
        step: 5,
        suffix: '%',
        toShown: fractionToPercent,
        toStored: percentToFraction,
      }),
      field({
        id: 'setsPerExercise',
        path: ['setsPerExercise'],
        label: 'Tours par séance',
        help: 'Le dernier tour est une série max.',
        min: 1,
        max: 10,
        step: 1,
        suffix: 'tours',
      }),
      field({
        id: 'floorSets',
        path: ['floorSets'],
        label: 'Tours en séance plancher',
        help: 'La séance courte, sans série max.',
        min: 1,
        max: 10,
        step: 1,
        suffix: 'tours',
      }),
    ]),
  }),
  Object.freeze({
    title: 'Repos',
    fields: Object.freeze([
      field({
        id: 'restSeconds',
        path: ['restSeconds'],
        label: 'Entre deux séries',
        help: 'En secondes.',
        min: 0,
        max: 3600,
        step: 15,
        suffix: 's',
      }),
      field({
        id: 'testRestSeconds',
        path: ['testRestSeconds'],
        label: 'Entre deux tests',
        help: 'En secondes.',
        min: 0,
        max: 3600,
        step: 30,
        suffix: 's',
      }),
    ]),
  }),
]);

// The two progression fields of one movement, in reps or in seconds according to the movement.
export function progressionFields(exercise) {
  const name = exerciseName(exercise);
  const suffix = unitLabel(exercise);
  return [
    field({
      id: `${exercise}.step`,
      path: ['progression', exercise, 'step'],
      label: 'Changement de cible',
      min: 1,
      max: 30,
      step: 1,
      suffix,
    }),
    field({
      id: `${exercise}.raiseMargin`,
      path: ['progression', exercise, 'raiseMargin'],
      label: 'Marge pour monter',
      min: 1,
      max: 120,
      step: 1,
      suffix,
    }),
  ].map((f) => Object.freeze({ ...f, a11yLabel: `${name} : ${f.label.toLowerCase()}` }));
}

// Every field of the form, general ones first.
export function allFields() {
  return [...GENERAL_SECTIONS.flatMap((section) => section.fields), ...EXERCISE_IDS.flatMap(progressionFields)];
}

export function storedValue(settings, f) {
  return f.path.reduce((node, key) => node[key], settings);
}

export function shownValue(settings, f) {
  return f.toShown(storedValue(settings, f));
}

// Returns new settings where the field holds the shown value. The input is left untouched.
export function withShownValue(settings, f, shown) {
  const next = copySettings(settings);
  const parentPath = f.path.slice(0, -1);
  const parent = parentPath.reduce((node, key) => node[key], next);
  parent[f.path[f.path.length - 1]] = f.toStored(shown);
  return next;
}

// Returns a new order with the movement at `index` moved by `delta` places (-1 up, +1 down).
// A move past either end returns an unchanged copy.
export function moveExercise(order, index, delta) {
  const next = [...order];
  const target = index + delta;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function withOrder(settings, order) {
  return { ...copySettings(settings), exerciseOrder: [...order] };
}

// The document to store when only the settings change: sessions and resume state stay as they are.
// Returns { ok, doc } or { ok: false, errors }.
export function documentWithSettings(doc, settings) {
  const next = { ...doc, settings };
  const result = validateDocument(next);
  return result.ok ? { ok: true, doc: next } : { ok: false, errors: result.errors };
}
