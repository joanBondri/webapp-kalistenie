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
    status: 'done',
    sets: [makeSet()],
    feeling: 7,
    note: null,
    bodyweightKg: null,
    engineSnapshot: createDefaultSettings(),
    ...overrides,
  };
}

export function makeDocument(sessions = [makeSession()]) {
  return { ...createEmptyDocument(), sessions };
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
