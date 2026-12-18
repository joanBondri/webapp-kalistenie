// French labels and formatters for movements and sessions. Display text only, no logic.

import { EXERCISES } from './schema.js';

// `criteria` is what makes a rep (or a hold) count as clean; shown during the tests.
export const EXERCISE_LABELS = Object.freeze({
  pullup: {
    name: 'Tractions',
    short: 'Tractions',
    criteria: ['Prise en pronation', 'Départ bras tendus', 'Menton au-dessus de la barre', 'Sans élan'],
  },
  dip: {
    name: 'Dips',
    short: 'Dips',
    criteria: ['Départ en appui bras tendus', 'Épaule au niveau du coude en bas', 'Verrouillage en haut'],
  },
  pushup: {
    name: 'Pompes',
    short: 'Pompes',
    criteria: ['Corps gainé', 'Poitrine à un poing du sol', 'Bras tendus en haut', 'Sans pause'],
  },
  squat: {
    name: 'Squats',
    short: 'Squats',
    criteria: ['Pieds à plat, largeur des épaules', 'Hanches au niveau des genoux en bas', 'Jambes tendues en haut', 'Sans pause'],
  },
  lhang: {
    name: 'Gainage à la barre',
    short: 'Gainage',
    criteria: [
      'Suspendu à la barre, bras tendus',
      'Jambes tendues, relevées à l’horizontale',
      'Sans balancer',
      'Le chrono s’arrête dès que les jambes redescendent',
    ],
  },
});

export const SESSION_TYPE_LABELS = Object.freeze({
  test: 'Test des max',
  normal: 'Séance',
  floor: 'Séance plancher',
});

export const SESSION_STATUS_LABELS = Object.freeze({
  in_progress: 'En cours',
  done: 'Terminée',
  abandoned: 'Abandonnée',
});

export const SET_KIND_LABELS = Object.freeze({
  test: 'Test',
  work: 'Série à la cible',
  amrap: 'Série max',
});

export const WARMUP_STEPS = Object.freeze([
  'Rotations des épaules, des poignets et des hanches, 1 minute',
  'Suspension à la barre, 20 secondes',
  '3 tractions faciles',
  '5 pompes lentes',
  '10 squats lents',
]);

export function exerciseName(exercise) {
  return EXERCISE_LABELS[exercise]?.name ?? exercise;
}

export function exerciseShortName(exercise) {
  return EXERCISE_LABELS[exercise]?.short ?? exercise;
}

export function isTimed(exercise) {
  return EXERCISES[exercise]?.unit === 'seconds';
}

// Unit shown next to a bare number: "s" for a timed hold, "reps" otherwise.
export function unitLabel(exercise) {
  return isTimed(exercise) ? 's' : 'reps';
}

// "8 reps", "1 rep", "25 s".
export function formatAmount(exercise, amount) {
  if (isTimed(exercise)) return `${amount} s`;
  return `${amount} ${amount > 1 ? 'reps' : 'rep'}`;
}
