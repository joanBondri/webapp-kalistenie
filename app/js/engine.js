// Progression engine: plans sessions and derives the training state from history.
// Pure functions only: no storage, no DOM, no clock. Arguments are never mutated.
// The engine never looks at units: a hang hold's seconds follow the same rule as reps.

import { EXERCISE_IDS } from './schema.js';

const lastOf = (items) => (items.length > 0 ? items[items.length - 1] : undefined);

function requireStates(state, order, type) {
  for (const id of order) {
    if (!state[id]) throw new Error(`Cannot plan a ${type} session: ${id} has never been tested`);
  }
}

function rounds(count, order, kind, targetOf) {
  const sets = [];
  for (let round = 0; round < count; round += 1) {
    for (const exercise of order) sets.push({ exercise, kind, targetReps: targetOf(exercise) });
  }
  return sets;
}

// Returns the planned sets of a session: { exercise, kind, targetReps }[].
export function planSession(state, settings, type) {
  if (type === 'test') {
    return EXERCISE_IDS.map((exercise) => ({ exercise, kind: 'test', targetReps: null }));
  }
  if (type === 'normal') {
    const order = settings.exerciseOrder;
    requireStates(state, order, type);
    return [
      ...rounds(settings.setsPerExercise - 1, order, 'work', (id) => state[id].currentTarget),
      ...rounds(1, order, 'amrap', () => null),
    ];
  }
  if (type === 'floor') {
    const order = settings.exerciseOrder;
    requireStates(state, order, type);
    return rounds(settings.floorSets, order, 'work', (id) => state[id].currentTarget);
  }
  throw new Error(`Unknown session type: ${type}`);
}

// The optional volume block after a test: 2 rounds at half the test result.
export function planVolumeBlock(testSets, settings) {
  const targets = new Map();
  for (const set of testSets) {
    if (set.kind === 'test') targets.set(set.exercise, Math.max(1, Math.floor(set.reps / 2)));
  }
  const order = settings.exerciseOrder.filter((id) => targets.has(id));
  return rounds(2, order, 'work', (id) => targets.get(id));
}

// Floor of max x fraction. Binary floats make 180 x 0.35 land just under 63: the tiny offset
// puts such products back on the integer they stand for, and is far too small to move any other.
function startTarget(max, startFraction) {
  return Math.max(1, Math.floor(max * startFraction + 1e-9));
}

function applyTest(previous, set, startFraction) {
  const max = set.reps;
  const base = startTarget(max, startFraction);
  if (!previous) {
    return { exercise: set.exercise, testMax: max, testDate: set.doneAt, firstTestMax: max, currentTarget: base, bestAmrap: null };
  }
  const currentTarget = max >= previous.testMax ? Math.max(previous.currentTarget, base) : base;
  return { ...previous, testMax: max, testDate: set.doneAt, currentTarget, bestAmrap: null };
}

function adjustTarget(previous, sets, progression) {
  const work = sets.filter((set) => set.kind === 'work');
  const amrap = lastOf(sets.filter((set) => set.kind === 'amrap'));
  const T = lastOf(work.filter((set) => set.targetReps !== null))?.targetReps ?? previous.currentTarget;
  const { step, raiseMargin } = progression;

  const failed = work.some((set) => set.targetReps !== null && set.reps < set.targetReps) || (amrap && amrap.reps < T);
  let newT = T;
  if (failed) newT = Math.max(1, T - step);
  else if (amrap && amrap.reps >= T + raiseMargin) newT = T + step;
  return { ...previous, currentTarget: newT };
}

// Returns the new state after a session. Movements the session does not touch keep their entry.
export function applySession(state, settings, session) {
  if (session.status === 'in_progress') return state;
  const next = { ...state };
  const setsOf = (id) => session.sets.filter((set) => set.exercise === id);

  if (session.status === 'done' && session.type === 'test') {
    for (const id of EXERCISE_IDS) {
      const test = lastOf(setsOf(id).filter((set) => set.kind === 'test'));
      if (test) next[id] = applyTest(next[id], test, settings.startFraction);
    }
  }

  if (session.status === 'done' && session.type === 'normal') {
    for (const id of EXERCISE_IDS) {
      const sets = setsOf(id).filter((set) => set.kind === 'work' || set.kind === 'amrap');
      if (next[id] && sets.length > 0) next[id] = adjustTarget(next[id], sets, settings.progression[id]);
    }
  }

  // Max-effort sets count towards the best since the last test, even in an abandoned session.
  for (const set of session.sets) {
    if (set.kind !== 'amrap' || !next[set.exercise]) continue;
    const entry = next[set.exercise];
    if (entry.bestAmrap === null || set.reps > entry.bestAmrap) next[set.exercise] = { ...entry, bestAmrap: set.reps };
  }
  return next;
}

// Replays the whole history from an empty state, oldest session first.
// Each session uses its own engine snapshot, so changing a setting never rewrites the past.
export function rebuildState(sessions, settings) {
  // Array.prototype.sort is stable: sessions starting at the same time keep their array order.
  const ordered = [...sessions].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return ordered.reduce((state, session) => applySession(state, session.engineSnapshot ?? settings, session), {});
}

export function currentMax(exerciseState) {
  return Math.max(exerciseState.testMax, exerciseState.bestAmrap ?? 0);
}

export function needsTest(state) {
  return EXERCISE_IDS.some((id) => !state[id]);
}
