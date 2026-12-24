// Progression engine: plans sessions and derives the training state from history.
// Pure functions only: no storage, no DOM, no clock. Arguments are never mutated.
// The engine never looks at units: a hang hold's seconds follow the same rule as reps.

import { DAYS, EXERCISES, EXERCISE_IDS, TEST_IDS, ZONES } from './schema.js';

const lastOf = (items) => (items.length > 0 ? items[items.length - 1] : undefined);

function rounds(count, order, kind, targetOf) {
  const sets = [];
  for (let round = 0; round < count; round += 1) {
    for (const exercise of order) sets.push({ exercise, kind, targetReps: targetOf(exercise) });
  }
  return sets;
}

// Number of sets of a movement in a normal session. A movement with a ramp starts one set lower.
function setCount(entry, id, settings) {
  const easing = (entry?.sessionCount ?? 0) < (EXERCISES[id].ramp ?? 0);
  return easing ? Math.max(1, settings.setsPerExercise - 1) : settings.setsPerExercise;
}

// The session to do next: the one after the last normal session carried through. Days of the
// week play no part, so a missed day never skips a session. A floor session does not count.
export function nextDay(sessions) {
  let last = null;
  for (const session of sessions) {
    if (session.type !== 'normal' || session.status !== 'done' || !session.day) continue;
    if (last === null || Date.parse(session.startedAt) >= Date.parse(last.startedAt)) last = session;
  }
  return last === null ? DAYS[0] : DAYS[(DAYS.indexOf(last.day) + 1) % DAYS.length];
}

// Returns the planned sets of a session: { exercise, kind, targetReps }[].
// A movement without a max yet starts with a max set (kind 'test'). The target of its other sets
// is only known after that one: it stays null here, and the session flow fills it in.
export function planSession(state, settings, type, day = DAYS[0]) {
  if (type === 'test') {
    return TEST_IDS.map((exercise) => ({ exercise, kind: 'test', targetReps: null }));
  }
  const order = settings.program[day];
  if (type === 'normal') {
    const counts = new Map(order.map((id) => [id, setCount(state[id], id, settings)]));
    const sets = [];
    // A movement with fewer sets joins later, so that every max set stays in the last round.
    for (let left = settings.setsPerExercise; left >= 1; left -= 1) {
      for (const id of order) {
        if (left > counts.get(id)) continue;
        if (!state[id]) sets.push({ exercise: id, kind: left === counts.get(id) ? 'test' : 'work', targetReps: null });
        else if (left === 1) sets.push({ exercise: id, kind: 'amrap', targetReps: null });
        else sets.push({ exercise: id, kind: 'work', targetReps: state[id].currentTarget });
      }
    }
    return sets;
  }
  if (type === 'floor') {
    return rounds(settings.floorSets, order, 'work', (id) => state[id]?.currentTarget ?? null).map((set, index) =>
      state[set.exercise] || index >= order.length ? set : { ...set, kind: 'test' },
    );
  }
  throw new Error(`Unknown session type: ${type}`);
}

// The optional volume block after a test: 2 rounds at half the test result.
export function planVolumeBlock(testSets) {
  const targets = new Map();
  for (const set of testSets) {
    if (set.kind === 'test') targets.set(set.exercise, Math.max(1, Math.floor(set.reps / 2)));
  }
  return rounds(2, [...targets.keys()], 'work', (id) => targets.get(id));
}

// Floor of max x fraction. Binary floats make 180 x 0.35 land just under 63: the tiny offset
// puts such products back on the integer they stand for, and is far too small to move any other.
export function startTarget(max, startFraction) {
  return Math.max(1, Math.floor(max * startFraction + 1e-9));
}

function applyTest(previous, set, startFraction) {
  const max = set.reps;
  const base = startTarget(max, startFraction);
  if (!previous) {
    return { exercise: set.exercise, testMax: max, testDate: set.doneAt, firstTestMax: max, currentTarget: base, bestAmrap: null, sessionCount: 0 };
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

  // The max set that measures a new movement counts whatever becomes of the session.
  if (session.type !== 'test') {
    for (const set of session.sets) {
      if (set.kind === 'test') next[set.exercise] = applyTest(next[set.exercise], set, settings.startFraction);
    }
  }

  if (session.status === 'done' && session.type === 'normal') {
    for (const id of EXERCISE_IDS) {
      if (next[id] && setsOf(id).length > 0) next[id] = { ...next[id], sessionCount: next[id].sessionCount + 1 };
      // Just measured: its target comes from that max.
      if (setsOf(id).some((set) => set.kind === 'test')) continue;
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
  return TEST_IDS.some((id) => !state[id]);
}

// A harder variant is suggested again once the max has grown by this much since it was turned down.
const SNOOZE_GAIN = 5;

// Movements of the programme whose max calls for the next variant: { from, to, max }[].
export function variantSuggestions(state, settings, snoozed = {}) {
  const days = Object.values(settings.program);
  return [...new Set(days.flat())].flatMap((from) => {
    const { next: to, nextAt } = EXERCISES[from];
    if (!to || !state[from]) return [];
    const max = currentMax(state[from]);
    if (max < nextAt || (from in snoozed && max < snoozed[from] + SNOOZE_GAIN)) return [];
    // Never twice the same movement in one session.
    if (days.some((ids) => ids.includes(from) && ids.includes(to))) return [];
    return [{ from, to, max }];
  });
}

// The programme with one movement replaced by another, in every session that has it.
export function replaceInProgram(program, from, to) {
  return Object.fromEntries(Object.entries(program).map(([day, ids]) => [day, ids.map((id) => (id === from ? to : id))]));
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Sets per zone over the last seven days, next to what one full rotation plans: { zone, done, goal }[].
export function weeklyBalance(sessions, settings, now) {
  const count = (ids) => Object.fromEntries(ZONES.map((zone) => [zone, ids.filter((id) => EXERCISES[id].zone === zone).length]));
  const recent = sessions
    .flatMap((session) => session.sets)
    .filter((set) => now.getTime() - Date.parse(set.doneAt) < WEEK_MS)
    .map((set) => set.exercise);
  const done = count(recent);
  const planned = count(Object.values(settings.program).flat());
  return ZONES.map((zone) => ({ zone, done: done[zone], goal: planned[zone] * settings.setsPerExercise }));
}
