// What the session screens show and which signals they sound, computed without the DOM or the clock.
// Every function here is pure: the screen passes in the document parts and the current time.

import { applySession, currentMax, rebuildState } from './engine.js';
import { exerciseName, exerciseShortName, formatAmount, isTimed } from './labels.js';

// Length of the get-ready countdown before a timed hold.
export const READY_SECONDS = 10;

// --- Where we are ---

// "Série 4 sur 15", "Test 2 sur 5", or for the volume block of a test "Volume : série 3 sur 10".
export function positionLabel(steps, cursor, sessionType) {
  const step = steps[cursor];
  if (step?.kind !== 'set') return '';
  const sets = steps.map((candidate, index) => ({ candidate, index })).filter(({ candidate }) => candidate.kind === 'set');
  if (sessionType === 'test') {
    const isTest = step.setKind === 'test';
    const group = sets.filter(({ candidate }) => (candidate.setKind === 'test') === isTest);
    const number = group.findIndex(({ index }) => index === cursor) + 1;
    return isTest ? `Test ${number} sur ${group.length}` : `Volume : série ${number} sur ${group.length}`;
  }
  const number = sets.findIndex(({ index }) => index === cursor) + 1;
  return `Série ${number} sur ${sets.length}`;
}

// "Ensuite : Dips, cible 5 reps", "Ensuite : Pompes, série max", "Ensuite : test Squats".
export function nextSetLabel(nextSet) {
  if (!nextSet) return 'Ensuite : le bilan';
  const name = exerciseName(nextSet.exercise);
  if (nextSet.setKind === 'test') return `Ensuite : test ${name}`;
  if (nextSet.setKind === 'work' && nextSet.targetReps === null) return `Ensuite : ${name}`;
  if (nextSet.setKind === 'amrap') return `Ensuite : ${name}, ${isTimed(nextSet.exercise) ? 'tenue max' : 'série max'}`;
  return `Ensuite : ${name}, cible ${formatAmount(nextSet.exercise, nextSet.targetReps)}`;
}

// --- Prefilled values ---

// The number to beat on a max set: this session's target for the movement, else the current target.
export function amrapTarget(steps, exercise, state) {
  const work = steps.find((step) => step.kind === 'set' && step.setKind === 'work' && step.exercise === exercise && step.targetReps !== null);
  return work ? work.targetReps : state[exercise]?.currentTarget ?? 0;
}

// What a max set must reach for the target to go up, and that next target.
// `reachable` is false once a set of the day fell short: the target goes down whatever comes next.
export function amrapGoal(step, steps, state, session) {
  const target = amrapTarget(steps, step.exercise, state);
  const { step: change, raiseMargin } = session.engineSnapshot.progression[step.exercise];
  const missed = session.sets.some((set) => set.exercise === step.exercise && set.kind === 'work' && set.targetReps !== null && set.reps < set.targetReps);
  return { target, goal: target + raiseMargin, nextTarget: target + change, reachable: !missed };
}

// The latest finished session with this movement: { startedAt, line }, line like "4 · 4 · 7 max"; or null.
export function lastResult(sessions, exercise, currentId) {
  let last = null;
  for (const session of sessions) {
    if (session.id === currentId || !session.sets.some((set) => set.exercise === exercise)) continue;
    if (last === null || Date.parse(session.startedAt) >= Date.parse(last.startedAt)) last = session;
  }
  if (last === null) return null;
  const line = last.sets
    .filter((set) => set.exercise === exercise)
    .map((set) => `${set.reps}${isTimed(exercise) ? ' s' : ''}${set.kind === 'work' ? '' : ' max'}`)
    .join(' · ');
  return { startedAt: last.startedAt, line };
}

// The value a set's entry starts at: the target, the number to beat, or the last known max.
export function prefillFor(step, steps, state) {
  if (step.setKind === 'work') return step.targetReps ?? 0;
  if (step.setKind === 'amrap') return amrapTarget(steps, step.exercise, state);
  return state[step.exercise] ? currentMax(state[step.exercise]) : 0;
}

// --- Sound signals ---

// The signals of a timed phase, as { at, kind } with `at` in ms since the epoch: what the
// sound module needs to build the track of that phase.
export function restEvents(restEndsAt) {
  return [{ at: Date.parse(restEndsAt), kind: 'rest-end' }];
}

// --- Timed hold ---

// Phase of a timed hold started (get-ready countdown first) at readyStartedAt, in ms.
// The hold itself starts when the countdown reaches 0. A work set stops by itself at its target.
//   { phase: 'ready', countdown }               countdown: 10 … 1
//   { phase: 'hold', elapsed, targetReached }   elapsed: whole seconds since the start of the hold
//   { phase: 'done', seconds }                  work set: target reached, the chrono stopped
export function holdPhase({ readyStartedAt, now, setKind, targetSeconds }) {
  const holdStart = readyStartedAt + READY_SECONDS * 1000;
  if (now < holdStart) return { phase: 'ready', countdown: Math.ceil((holdStart - now) / 1000) };
  const elapsed = Math.floor((now - holdStart) / 1000);
  const hasTarget = setKind !== 'test' && targetSeconds > 0;
  if (setKind === 'work' && hasTarget && elapsed >= targetSeconds) return { phase: 'done', seconds: targetSeconds };
  return { phase: 'hold', elapsed, targetReached: hasTarget && elapsed >= targetSeconds };
}

// Seconds held when « Stop » is tapped.
export function heldSeconds(readyStartedAt, now) {
  return Math.max(0, Math.floor((now - readyStartedAt - READY_SECONDS * 1000) / 1000));
}

// Every signal of a hold: ticks at 3, 2 and 1, go at 0, and the target when the set has one.
export function holdEvents({ readyStartedAt, setKind, targetSeconds }) {
  const holdStart = readyStartedAt + READY_SECONDS * 1000;
  const events = [3, 2, 1].map((n) => ({ at: holdStart - n * 1000, kind: 'tick' }));
  events.push({ at: holdStart, kind: 'go' });
  if (setKind !== 'test' && targetSeconds > 0) events.push({ at: holdStart + targetSeconds * 1000, kind: 'target' });
  return events;
}

// --- Recap ---

function groupByExercise(entries) {
  const rows = [];
  for (const entry of entries) {
    let row = rows.find((candidate) => candidate.exercise === entry.exercise);
    if (!row) {
      row = { exercise: entry.exercise, entries: [] };
      rows.push(row);
    }
    row.entries.push(entry);
  }
  return rows;
}

// Sets grouped by movement, each keeping its index in session.sets.
// A test gives two groups: the test results, then the volume sets if any.
export function recapGroups(session) {
  const entries = session.sets.map((set, index) => ({ index, exercise: set.exercise, kind: set.kind, reps: set.reps }));
  if (session.type !== 'test') return [{ title: null, rows: groupByExercise(entries) }];
  const groups = [{ title: 'Tests', rows: groupByExercise(entries.filter((entry) => entry.kind === 'test')) }];
  const volume = entries.filter((entry) => entry.kind !== 'test');
  if (volume.length > 0) groups.push({ title: 'Volume', rows: groupByExercise(volume) });
  return groups;
}

// "Tractions : 5 · 5 · 8 max", "Gainage : 20 s · 22 s".
export function recapLine(row) {
  const values = row.entries.map((entry) => `${isTimed(row.exercise) ? `${entry.reps} s` : entry.reps}${entry.kind === 'amrap' ? ' max' : ''}`);
  return `${exerciseShortName(row.exercise)} : ${values.join(' · ')}`;
}

// --- Volume block ---

// "Tractions : 2 × 4 reps", "Gainage : 2 × 10 s", one line per movement.
export function volumePlanLines(plannedSets) {
  const lines = [];
  for (const exercise of [...new Set(plannedSets.map((set) => set.exercise))]) {
    const sets = plannedSets.filter((set) => set.exercise === exercise);
    lines.push(`${exerciseShortName(exercise)} : ${sets.length} × ${formatAmount(exercise, sets[0].targetReps)}`);
  }
  return lines;
}

// --- Next session ---

// The targets before and after the session in progress, whatever its type.
//   normal: the session is replayed as if done on top of the current state
//   test:   the state already counts it; "before" is the history without it
//   floor:  nothing changes
export function targetStates(sessions, settings, state, session) {
  if (session.type === 'normal') {
    return { before: state, after: applySession(state, session.engineSnapshot, { ...session, status: 'done' }) };
  }
  if (session.type === 'test') {
    const others = sessions.filter((candidate) => candidate.id !== session.id);
    return { before: rebuildState(others, settings), after: state };
  }
  return { before: state, after: state };
}

// The movements of a session, in the order first done.
export function sessionExercises(session) {
  return [...new Set(session.sets.map((set) => set.exercise))];
}

// "Tractions : 4 → 5 reps", "Dips : 6 reps, inchangé", "Gainage : 20 s" (first test).
export function targetPreview(before, after, order) {
  const ids = order.filter((id) => after[id]);
  return ids.map((exercise) => {
    const next = after[exercise].currentTarget;
    const previous = before[exercise]?.currentTarget ?? null;
    const name = exerciseShortName(exercise);
    let text;
    if (previous === null) text = `${name} : ${formatAmount(exercise, next)}`;
    else if (previous === next) text = `${name} : ${formatAmount(exercise, next)}, inchangé`;
    else text = `${name} : ${previous} → ${formatAmount(exercise, next)}`;
    return { exercise, before: previous, after: next, text };
  });
}
