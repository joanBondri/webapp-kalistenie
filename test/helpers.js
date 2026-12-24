import { createDefaultSettings, createEmptyDocument } from '../app/js/schema.js';

export function makeSet(overrides = {}) {
  return {
    exercise: 'pullup',
    variant: 'standard',
    addedLoadKg: null,
    kind: 'work',
    targetReps: 4,
    reps: 4,
    failNote: null,
    doneAt: '2026-12-20T10:05:00.000Z',
    ...overrides,
  };
}

export function makeSession(overrides = {}) {
  return {
    id: 's1',
    startedAt: '2026-12-20T10:00:00.000Z',
    endedAt: '2026-12-20T10:30:00.000Z',
    type: 'normal',
    day: null,
    status: 'done',
    sets: [makeSet()],
    feeling: 7,
    note: null,
    bodyweightKg: null,
    engineSnapshot: createDefaultSettings(),
    ...overrides,
  };
}

export function makeDocument(sessions = [makeSession()], active = null) {
  return { ...createEmptyDocument(), sessions, active };
}

// The settings object as schema version 1 stored it.
export function makeV1Settings(overrides = {}) {
  return {
    startFraction: 0.6,
    setsPerExercise: 3,
    raiseMargin: 3,
    step: 1,
    restSeconds: 90,
    testRestSeconds: 300,
    exerciseOrder: ['pullup', 'dip', 'pushup'],
    floorSets: 1,
    ...overrides,
  };
}

// A resume state pointing at the given in-progress session, standing on its first set.
export function makeActive(sessionId = 's1', overrides = {}) {
  return {
    sessionId,
    steps: [
      { kind: 'set', exercise: 'pullup', setKind: 'work', targetReps: 4 },
      { kind: 'rest', seconds: 90 },
      { kind: 'set', exercise: 'dip', setKind: 'amrap', targetReps: null },
      { kind: 'summary' },
    ],
    cursor: 0,
    restEndsAt: null,
    ...overrides,
  };
}

// Minimal stand-in for localStorage.
export function makeBackend(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}
