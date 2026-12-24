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
  negpullup: { name: 'Descentes de traction', short: 'Descentes', criteria: ['Départ menton au-dessus de la barre', 'Descente de 5 secondes', 'Bras tendus en bas', 'Remonte en sautant'] },
  chinup: { name: 'Tractions paumes vers toi', short: 'Supination', criteria: ['Prise en supination, largeur des épaules', 'Départ bras tendus', 'Menton au-dessus de la barre', 'Sans élan'] },
  archerpullup: { name: 'Tractions archer', short: 'Tract. archer', criteria: ['Prise large', 'Monte vers une main, l’autre bras tendu', 'Compte les reps d’un seul côté, fais les deux'] },
  row: { name: 'Rowing barre basse', short: 'Rowing', criteria: ['Sous la barre, corps droit, talons au sol', 'Poitrine à la barre', 'Bras tendus en bas'] },
  elevatedrow: { name: 'Rowing pieds surélevés', short: 'Rowing suré.', criteria: ['Pieds à hauteur de la barre', 'Corps droit', 'Poitrine à la barre', 'Bras tendus en bas'] },
  slowdip: { name: 'Dips lents', short: 'Dips lents', criteria: ['Descente de 4 secondes', 'Épaule au niveau du coude en bas', 'Verrouillage en haut'] },
  declinepushup: { name: 'Pompes pieds surélevés', short: 'Pompes suré.', criteria: ['Pieds sur un banc', 'Corps gainé', 'Poitrine à un poing du sol', 'Bras tendus en haut'] },
  archerpushup: { name: 'Pompes archer', short: 'Pompes archer', criteria: ['Mains très écartées', 'Descends vers une main, l’autre bras tendu', 'Compte les reps d’un seul côté, fais les deux'] },
  pike: { name: 'Pompes épaules', short: 'Épaules', criteria: ['Hanches hautes, corps en V inversé', 'Tête vers le sol, devant les mains', 'Bras tendus en haut'] },
  elevatedpike: { name: 'Pompes épaules surélevées', short: 'Épaules suré.', criteria: ['Pieds sur un banc, hanches hautes', 'Tête vers le sol, devant les mains', 'Bras tendus en haut'] },
  bulgarian: { name: 'Fentes bulgares', short: 'Fentes bulg.', criteria: ['Pied arrière sur un banc', 'Cuisse avant à l’horizontale en bas', 'Compte les reps d’une seule jambe, fais les deux'] },
  pistol: { name: 'Squats sur une jambe', short: 'Pistol', criteria: ['Une jambe tendue devant', 'Descente complète, talon au sol', 'Compte les reps d’une seule jambe, fais les deux'] },
  bridge: { name: 'Pont fessier', short: 'Pont fessier', criteria: ['Dos au sol, talons loin des fesses', 'Monte jusqu’au corps aligné', 'Serre une seconde en haut'] },
  singlebridge: { name: 'Pont sur une jambe', short: 'Pont 1 jambe', criteria: ['Dos au sol, un seul pied d’appui', 'Hanches à niveau', 'Compte les reps d’une seule jambe, fais les deux'] },
  legraise: { name: 'Relevés de jambes', short: 'Relevés', criteria: ['Suspendu à la barre, bras tendus', 'Jambes tendues jusqu’à l’horizontale', 'Descente contrôlée, sans balancer'] },
  toestobar: { name: 'Pieds à la barre', short: 'Pieds barre', criteria: ['Suspendu à la barre, bras tendus', 'Pieds jusqu’à la barre', 'Descente contrôlée, sans balancer'] },
});

export const ZONE_LABELS = Object.freeze({
  pull: 'Tirage',
  push: 'Poussée',
  quads: 'Avant des jambes',
  posterior: 'Arrière des jambes',
  core: 'Abdos',
});

// "Séance B", "Séance plancher", "Test des max"; plain "Séance" for those done before the rotation.
export function sessionTitle(session) {
  return session.type === 'normal' && session.day ? `Séance ${session.day}` : SESSION_TYPE_LABELS[session.type];
}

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
