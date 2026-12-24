// What the history screen shows, as plain data and text. No DOM.

import { currentMax } from './engine.js';
import { EXERCISE_IDS, TEST_IDS } from './schema.js';
import { exerciseName, exerciseShortName, formatAmount, isTimed } from './labels.js';

// Newest first by start time. Sessions starting at the same time keep the reverse of their stored order.
export function sortNewestFirst(sessions) {
  return sessions
    .map((session, index) => ({ session, index }))
    .sort((a, b) => Date.parse(b.session.startedAt) - Date.parse(a.session.startedAt) || b.index - a.index)
    .map(({ session }) => session);
}

// Results per movement, movements in the order they were first done:
// ["Tractions 5 · 5 · 8", "Gainage 12 · 12 · 15 s"].
export function sessionSummary(session) {
  const byExercise = new Map();
  for (const set of session.sets) {
    if (!byExercise.has(set.exercise)) byExercise.set(set.exercise, []);
    byExercise.get(set.exercise).push(set.reps);
  }
  return [...byExercise].map(([id, reps]) => `${exerciseShortName(id)} ${reps.join(' · ')}${isTimed(id) ? ' s' : ''}`);
}

// "+2", "0", "−1" (typographic minus); "+5 s" for a timed hold.
export function formatGap(exercise, gap) {
  const sign = gap > 0 ? '+' : gap < 0 ? '−' : '';
  return `${sign}${Math.abs(gap)}${isTimed(exercise) ? ' s' : ''}`;
}

const DASH = '—';

// One row per movement of the test or done since, fixed order: current max, first test max and the gap between them.
export function maxRows(state) {
  return EXERCISE_IDS.filter((id) => state[id] || TEST_IDS.includes(id)).map((id) => {
    const entry = state[id];
    if (!entry) return { exercise: id, name: exerciseShortName(id), current: DASH, first: DASH, gap: DASH };
    const current = currentMax(entry);
    return {
      exercise: id,
      name: exerciseShortName(id),
      current: formatAmount(id, current),
      first: formatAmount(id, entry.firstTestMax),
      gap: formatGap(id, current - entry.firstTestMax),
    };
  });
}

// "32 min", "1 h 05", "moins d’1 min"; null without an end.
export function formatDuration(startedAt, endedAt) {
  if (!endedAt) return null;
  const minutes = Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60000);
  if (minutes < 1) return 'moins d’1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

// One line per set of a session, in the order done.
export function setRows(session) {
  return session.sets.map((set) => ({
    exercise: set.exercise,
    name: exerciseName(set.exercise),
    kind: set.kind,
    target: set.targetReps === null || set.targetReps === undefined ? null : formatAmount(set.exercise, set.targetReps),
    result: formatAmount(set.exercise, set.reps),
    failNote: set.kind === 'test' && set.failNote ? set.failNote : null,
  }));
}
