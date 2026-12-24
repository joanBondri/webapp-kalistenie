// Session flow: moves a training session forward step by step inside the document.
// Pure functions only: no storage, no DOM, no clock. Every function returns a new
// document and leaves its input untouched; the caller writes the result to storage.

import { startTarget } from './engine.js';
import { EXERCISE_IDS, SESSION_TYPES, SET_KINDS, copySettings } from './schema.js';

const isInt = (v) => Number.isInteger(v);

function checkNow(now) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error('now : date valide attendue');
}

function checkReps(reps) {
  if (!isInt(reps) || reps < 0) throw new Error('reps : entier positif ou nul attendu');
}

function checkFeeling(feeling, allowNull) {
  if (feeling === null && allowNull) return;
  if (!isInt(feeling) || feeling < 1 || feeling > 10) throw new Error('feeling : entier de 1 à 10 attendu');
}

function cleanText(value, name) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error(`${name} : texte ou vide attendu`);
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function checkPlannedSets(plannedSets) {
  if (!Array.isArray(plannedSets)) throw new Error('plannedSets : liste attendue');
  for (const planned of plannedSets) {
    const targetReps = planned?.targetReps ?? null;
    if (
      !EXERCISE_IDS.includes(planned?.exercise) ||
      !SET_KINDS.includes(planned?.kind) ||
      (targetReps !== null && (!isInt(targetReps) || targetReps < 1))
    ) {
      throw new Error('plannedSets : série prévue invalide');
    }
  }
}

// Set steps for the planned sets, with a rest between two consecutive sets (none if 0 s).
function setSteps(plannedSets, restSeconds) {
  const steps = [];
  plannedSets.forEach((planned, index) => {
    if (index > 0 && restSeconds > 0) steps.push({ kind: 'rest', seconds: restSeconds });
    steps.push({ kind: 'set', exercise: planned.exercise, setKind: planned.kind, targetReps: planned.targetReps ?? null });
  });
  return steps;
}

function restEndFor(step, now) {
  return step.kind === 'rest' ? new Date(now.getTime() + step.seconds * 1000).toISOString() : null;
}

function activeSession(doc) {
  if (!doc.active) throw new Error('Aucune séance en cours');
  const session = doc.sessions.find((candidate) => candidate.id === doc.active.sessionId);
  if (!session) throw new Error('La séance en cours est introuvable');
  return session;
}

function expectStep(doc, kind, action) {
  const session = activeSession(doc);
  const step = doc.active.steps[doc.active.cursor];
  if (step.kind !== kind) throw new Error(`${action} : étape « ${kind} » attendue, étape actuelle « ${step.kind} »`);
  return { session, step };
}

function replaceSession(doc, session) {
  return doc.sessions.map((candidate) => (candidate.id === session.id ? session : candidate));
}

// Puts the cursor on the given step, with the rest timer it needs.
function moveTo(doc, { cursor, steps = doc.active.steps, sessions = doc.sessions, now }) {
  return {
    ...doc,
    sessions,
    active: { ...doc.active, steps: [...steps], cursor, restEndsAt: restEndFor(steps[cursor], now) },
  };
}

function advance(doc, now, sessions = doc.sessions) {
  return moveTo(doc, { cursor: doc.active.cursor + 1, sessions, now });
}

export function startSession(doc, { id, type, day = null, plannedSets, now }) {
  checkNow(now);
  if (doc.active !== null) throw new Error('Une séance est déjà en cours');
  if (typeof id !== 'string' || id === '') throw new Error('id : identifiant attendu');
  if (doc.sessions.some((session) => session.id === id)) throw new Error(`id : identifiant déjà utilisé (${id})`);
  if (!SESSION_TYPES.includes(type)) throw new Error(`type : type de séance inconnu (${type})`);
  checkPlannedSets(plannedSets);
  if (plannedSets.length === 0) throw new Error('plannedSets : au moins une série attendue');

  const steps =
    type === 'test'
      ? [
          { kind: 'warmup' },
          ...setSteps(plannedSets, doc.settings.testRestSeconds),
          { kind: 'feeling' },
          { kind: 'volume' },
          { kind: 'summary' },
        ]
      : [...setSteps(plannedSets, doc.settings.restSeconds), { kind: 'summary' }];

  const session = {
    id,
    startedAt: now.toISOString(),
    endedAt: null,
    type,
    day,
    status: 'in_progress',
    sets: [],
    feeling: null,
    note: null,
    bodyweightKg: null,
    engineSnapshot: copySettings(doc.settings),
  };
  return {
    ...doc,
    sessions: [...doc.sessions, session],
    active: { sessionId: id, steps, cursor: 0, restEndsAt: restEndFor(steps[0], now) },
  };
}

export function getCurrent(doc) {
  if (!doc.active) return null;
  const session = activeSession(doc);
  const { steps, cursor, restEndsAt } = doc.active;
  const step = steps[cursor];
  const setCount = steps.filter((candidate) => candidate.kind === 'set').length;
  const setsBefore = steps.slice(0, cursor).filter((candidate) => candidate.kind === 'set').length;
  return {
    session,
    step,
    index: cursor,
    total: steps.length,
    restEndsAt,
    setNumber: step.kind === 'set' ? setsBefore + 1 : setsBefore,
    setCount,
    nextSet: steps.slice(cursor + 1).find((candidate) => candidate.kind === 'set') ?? null,
    canFinishEarly: session.type === 'test' && session.status === 'done' && step.kind !== 'summary',
  };
}

export function completeWarmup(doc, { now }) {
  checkNow(now);
  expectStep(doc, 'warmup', 'completeWarmup');
  return advance(doc, now);
}

export function completeSet(doc, { reps, failNote = null, now }) {
  checkNow(now);
  const { session, step } = expectStep(doc, 'set', 'completeSet');
  checkReps(reps);
  const set = {
    exercise: step.exercise,
    variant: 'standard',
    addedLoadKg: null,
    kind: step.setKind,
    targetReps: step.targetReps,
    reps,
    failNote: cleanText(failNote, 'failNote'),
    doneAt: now.toISOString(),
  };
  const updated = { ...session, sets: [...session.sets, set] };
  if (session.status === 'done') updated.endedAt = now.toISOString();
  let { steps } = doc.active;
  // The first max set of a new movement gives the target of its other sets of the day.
  if (step.setKind === 'test' && session.type !== 'test') {
    const targetReps = startTarget(reps, session.engineSnapshot.startFraction);
    steps = steps.map((later, index) =>
      index > doc.active.cursor && later.kind === 'set' && later.setKind === 'work' && later.exercise === step.exercise ? { ...later, targetReps } : later,
    );
  }
  return moveTo(doc, { cursor: doc.active.cursor + 1, steps, sessions: replaceSession(doc, updated), now });
}

// Index of the set that « Annuler la dernière série » goes back to, or -1. Only a rest may stand
// between it and the current step: past the results of a test there is no way back.
function undoableIndex(doc) {
  const { steps, cursor } = doc.active;
  if (steps[cursor].kind !== 'set' && steps[cursor].kind !== 'rest') return -1;
  let index = cursor - 1;
  while (index >= 0 && steps[index].kind === 'rest') index -= 1;
  return index >= 0 && steps[index].kind === 'set' ? index : -1;
}

export function canUndoSet(doc) {
  return doc.active !== null && undoableIndex(doc) >= 0;
}

export function undoSet(doc, { now }) {
  checkNow(now);
  const session = activeSession(doc);
  const index = undoableIndex(doc);
  if (index < 0) throw new Error('undoSet : aucune série à annuler');
  return moveTo(doc, { cursor: index, sessions: replaceSession(doc, { ...session, sets: session.sets.slice(0, -1) }), now });
}

export function skipRest(doc, { now }) {
  checkNow(now);
  expectStep(doc, 'rest', 'skipRest');
  return advance(doc, now);
}

export function extendRest(doc, { seconds, now }) {
  checkNow(now);
  expectStep(doc, 'rest', 'extendRest');
  if (!isInt(seconds) || seconds < 1) throw new Error('seconds : entier strictement positif attendu');
  const from = Math.max(Date.parse(doc.active.restEndsAt), now.getTime());
  return {
    ...doc,
    active: { ...doc.active, restEndsAt: new Date(from + seconds * 1000).toISOString() },
  };
}

export function setFeeling(doc, { feeling, now }) {
  checkNow(now);
  const { session } = expectStep(doc, 'feeling', 'setFeeling');
  checkFeeling(feeling, false);
  const updated = { ...session, feeling, status: 'done', endedAt: now.toISOString() };
  return advance(doc, now, replaceSession(doc, updated));
}

export function startVolume(doc, { plannedSets, now }) {
  checkNow(now);
  const { session } = expectStep(doc, 'volume', 'startVolume');
  checkPlannedSets(plannedSets);
  if (plannedSets.length === 0) return advance(doc, now);
  const { steps, cursor } = doc.active;
  const inserted = setSteps(plannedSets, session.engineSnapshot.restSeconds);
  const newSteps = [...steps.slice(0, cursor + 1), ...inserted, ...steps.slice(cursor + 1)];
  return moveTo(doc, { cursor: cursor + 1, steps: newSteps, now });
}

export function skipVolume(doc, { now }) {
  checkNow(now);
  expectStep(doc, 'volume', 'skipVolume');
  return advance(doc, now);
}

export function finishEarly(doc, { now }) {
  checkNow(now);
  const current = getCurrent(doc);
  if (!current) throw new Error('Aucune séance en cours');
  if (!current.canFinishEarly) throw new Error('finishEarly : possible seulement pendant le volume d’un test terminé');
  const summary = doc.active.steps.findIndex((step, index) => index > doc.active.cursor && step.kind === 'summary');
  if (summary < 0) throw new Error('finishEarly : étape de bilan introuvable');
  return moveTo(doc, { cursor: summary, now });
}

export function correctSet(doc, { index, reps }) {
  const session = activeSession(doc);
  const step = doc.active.steps[doc.active.cursor];
  const allowed = step.kind === 'feeling' || (step.kind === 'summary' && session.status === 'in_progress');
  if (!allowed) throw new Error(`correctSet : impossible à l’étape « ${step.kind} » (statut ${session.status})`);
  checkReps(reps);
  if (!isInt(index) || index < 0 || index >= session.sets.length) throw new Error(`correctSet : série ${index} inconnue`);
  const sets = session.sets.map((set, i) => (i === index ? { ...set, reps } : set));
  return { ...doc, sessions: replaceSession(doc, { ...session, sets }) };
}

export function finishSession(doc, { feeling = null, note = null, now }) {
  checkNow(now);
  const { session } = expectStep(doc, 'summary', 'finishSession');
  checkFeeling(feeling, true);
  const cleanNote = cleanText(note, 'note');
  const updated =
    session.type === 'test'
      ? { ...session, note: cleanNote, feeling: feeling ?? session.feeling, endedAt: now.toISOString() }
      : { ...session, feeling, note: cleanNote, status: 'done', endedAt: now.toISOString() };
  return { ...doc, sessions: replaceSession(doc, updated), active: null };
}

export function abandonSession(doc, { now }) {
  checkNow(now);
  const session = activeSession(doc);
  if (session.status === 'done') return { ...doc, active: null };
  if (session.sets.length === 0) {
    return { ...doc, sessions: doc.sessions.filter((candidate) => candidate.id !== session.id), active: null };
  }
  const updated = { ...session, status: 'abandoned', endedAt: now.toISOString() };
  return { ...doc, sessions: replaceSession(doc, updated), active: null };
}

export function deleteSession(doc, id) {
  if (!doc.sessions.some((session) => session.id === id)) return doc;
  return {
    ...doc,
    sessions: doc.sessions.filter((session) => session.id !== id),
    active: doc.active?.sessionId === id ? null : doc.active,
  };
}
