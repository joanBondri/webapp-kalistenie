// Data schema: version, defaults, migration and validation.
// Pure functions only: no storage, no DOM.

export const APP_ID = 'calisthenie';
export const SCHEMA_VERSION = 2;

// Every movement the app knows, in the order the tests are taken.
// `unit` says what a set's `reps` and `targetReps` count for that movement:
// repetitions, or seconds held for a timed hold.
export const EXERCISES = Object.freeze({
  pullup: Object.freeze({ unit: 'reps' }),
  dip: Object.freeze({ unit: 'reps' }),
  pushup: Object.freeze({ unit: 'reps' }),
  squat: Object.freeze({ unit: 'reps' }),
  lhang: Object.freeze({ unit: 'seconds' }),
});
export const EXERCISE_IDS = Object.freeze(Object.keys(EXERCISES));

export const SESSION_TYPES = Object.freeze(['test', 'normal', 'floor']);
export const SESSION_STATUSES = Object.freeze(['in_progress', 'done', 'abandoned']);
export const SET_KINDS = Object.freeze(['test', 'work', 'amrap']);
export const STEP_KINDS = Object.freeze(['warmup', 'set', 'rest', 'feeling', 'volume', 'summary']);

export function createDefaultSettings() {
  return {
    startFraction: 0.6,
    setsPerExercise: 3,
    restSeconds: 90,
    testRestSeconds: 300,
    floorSets: 1,
    exerciseOrder: [...EXERCISE_IDS],
    progression: {
      pullup: { step: 1, raiseMargin: 3 },
      dip: { step: 1, raiseMargin: 3 },
      pushup: { step: 1, raiseMargin: 3 },
      squat: { step: 2, raiseMargin: 10 },
      lhang: { step: 2, raiseMargin: 8 },
    },
  };
}

// Deep copy of a valid settings object, e.g. for a session's engine snapshot.
export function copySettings(settings) {
  return {
    ...settings,
    exerciseOrder: [...settings.exerciseOrder],
    progression: Object.fromEntries(Object.entries(settings.progression).map(([id, entry]) => [id, { ...entry }])),
  };
}

export function createEmptyDocument() {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    settings: createDefaultSettings(),
    soundOn: true,
    sessions: [],
    active: null,
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v);
const isIsoDate = (v) => typeof v === 'string' && v.length >= 10 && !Number.isNaN(Date.parse(v));
const intBetween = (min, max) => (v) => isInt(v) && v >= min && v <= max;

// --- Migrations ---
// Each step works on data that has not been validated yet, and spells out its own
// values instead of using the current defaults, so it keeps meaning the same thing.

function settingsV1toV2(settings) {
  const s = isObject(settings) ? settings : {};
  const order = Array.isArray(s.exerciseOrder) ? s.exerciseOrder : [];
  const legacy = { step: s.step, raiseMargin: s.raiseMargin };
  return {
    startFraction: s.startFraction,
    setsPerExercise: s.setsPerExercise,
    restSeconds: s.restSeconds,
    testRestSeconds: s.testRestSeconds,
    floorSets: s.floorSets,
    exerciseOrder: [...order, ...['squat', 'lhang'].filter((id) => !order.includes(id))],
    progression: {
      pullup: { ...legacy },
      dip: { ...legacy },
      pushup: { ...legacy },
      squat: { step: 2, raiseMargin: 10 },
      lhang: { step: 2, raiseMargin: 8 },
    },
  };
}

function sessionV1toV2(session) {
  if (!isObject(session)) return session;
  // v1 kept no resume state, so an unfinished session cannot be picked up again.
  const unfinished = session.status === 'in_progress';
  return {
    ...session,
    status: unfinished ? 'abandoned' : session.status,
    endedAt: unfinished ? session.endedAt ?? session.startedAt : session.endedAt,
    engineSnapshot: settingsV1toV2(session.engineSnapshot),
  };
}

// One entry per schema version: MIGRATIONS[n] upgrades a document from n to n + 1.
const MIGRATIONS = {
  // v2 adds squats and the timed hang hold, a step and margin per movement, and the resume state.
  1: (doc) => ({
    ...doc,
    settings: settingsV1toV2(doc.settings),
    sessions: Array.isArray(doc.sessions) ? doc.sessions.map(sessionV1toV2) : doc.sessions,
    active: null,
  }),
};

export function migrate(doc) {
  let current = doc;
  while (current.schemaVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[current.schemaVersion];
    if (!step) throw new Error(`No migration from schema version ${current.schemaVersion}`);
    current = { ...step(current), schemaVersion: current.schemaVersion + 1 };
  }
  return current;
}

// --- Validation ---

function numberAt(source, key, where, errors, ok, hint) {
  const v = source[key];
  if (typeof v !== 'number' || !Number.isFinite(v) || !ok(v)) errors.push(`${where}.${key} : ${hint}`);
  return v;
}

function checkProgression(value, where, errors) {
  if (!isObject(value)) {
    errors.push(`${where} : objet attendu`);
    return null;
  }
  const out = {};
  for (const id of EXERCISE_IDS) {
    const entry = value[id];
    if (!isObject(entry)) {
      errors.push(`${where}.${id} : objet attendu`);
      continue;
    }
    out[id] = {
      step: numberAt(entry, 'step', `${where}.${id}`, errors, intBetween(1, 30), 'entier de 1 à 30 attendu'),
      raiseMargin: numberAt(entry, 'raiseMargin', `${where}.${id}`, errors, intBetween(1, 120), 'entier de 1 à 120 attendu'),
    };
  }
  return out;
}

function checkSettings(value, where, errors) {
  if (!isObject(value)) {
    errors.push(`${where} : objet attendu`);
    return null;
  }
  const out = {
    startFraction: numberAt(value, 'startFraction', where, errors, (v) => v > 0 && v <= 1, 'nombre entre 0 et 1 attendu'),
    setsPerExercise: numberAt(value, 'setsPerExercise', where, errors, intBetween(1, 10), 'entier de 1 à 10 attendu'),
    restSeconds: numberAt(value, 'restSeconds', where, errors, intBetween(0, 3600), 'entier de 0 à 3600 attendu'),
    testRestSeconds: numberAt(value, 'testRestSeconds', where, errors, intBetween(0, 3600), 'entier de 0 à 3600 attendu'),
    floorSets: numberAt(value, 'floorSets', where, errors, intBetween(1, 10), 'entier de 1 à 10 attendu'),
  };

  const order = value.exerciseOrder;
  const isPermutation =
    Array.isArray(order) && order.length === EXERCISE_IDS.length && EXERCISE_IDS.every((id) => order.includes(id));
  if (!isPermutation) {
    errors.push(`${where}.exerciseOrder : les ${EXERCISE_IDS.length} mouvements, une fois chacun`);
  }
  out.exerciseOrder = Array.isArray(order) ? [...order] : order;
  out.progression = checkProgression(value.progression, `${where}.progression`, errors);
  return out;
}

function checkTargetReps(value, where, errors) {
  const targetReps = value ?? null;
  if (targetReps !== null && (!isInt(targetReps) || targetReps < 1)) {
    errors.push(`${where}.targetReps : entier positif ou vide attendu`);
  }
  return targetReps;
}

function checkSet(value, where, errors) {
  if (!isObject(value)) {
    errors.push(`${where} : objet attendu`);
    return null;
  }
  const variant = value.variant ?? 'standard';
  const addedLoadKg = value.addedLoadKg ?? null;
  const failNote = value.failNote ?? null;

  if (!EXERCISE_IDS.includes(value.exercise)) errors.push(`${where}.exercise : mouvement inconnu`);
  if (typeof variant !== 'string' || variant === '') errors.push(`${where}.variant : texte attendu`);
  if (addedLoadKg !== null && (typeof addedLoadKg !== 'number' || !Number.isFinite(addedLoadKg))) {
    errors.push(`${where}.addedLoadKg : nombre ou vide attendu`);
  }
  if (!SET_KINDS.includes(value.kind)) errors.push(`${where}.kind : type de série inconnu`);
  const targetReps = checkTargetReps(value.targetReps, where, errors);
  if (!isInt(value.reps) || value.reps < 0) errors.push(`${where}.reps : entier positif ou nul attendu`);
  if (failNote !== null && typeof failNote !== 'string') errors.push(`${where}.failNote : texte ou vide attendu`);
  if (!isIsoDate(value.doneAt)) errors.push(`${where}.doneAt : date attendue`);

  return {
    exercise: value.exercise,
    variant,
    addedLoadKg,
    kind: value.kind,
    targetReps,
    reps: value.reps,
    failNote,
    doneAt: value.doneAt,
  };
}

function checkSession(value, where, errors) {
  if (!isObject(value)) {
    errors.push(`${where} : objet attendu`);
    return null;
  }
  const endedAt = value.endedAt ?? null;
  const feeling = value.feeling ?? null;
  const note = value.note ?? null;
  const bodyweightKg = value.bodyweightKg ?? null;

  if (typeof value.id !== 'string' || value.id === '') errors.push(`${where}.id : identifiant attendu`);
  if (!isIsoDate(value.startedAt)) errors.push(`${where}.startedAt : date attendue`);
  if (endedAt !== null && !isIsoDate(endedAt)) errors.push(`${where}.endedAt : date ou vide attendu`);
  if (!SESSION_TYPES.includes(value.type)) errors.push(`${where}.type : type de séance inconnu`);
  if (!SESSION_STATUSES.includes(value.status)) errors.push(`${where}.status : statut inconnu`);
  if (feeling !== null && (!isInt(feeling) || feeling < 1 || feeling > 10)) {
    errors.push(`${where}.feeling : entier de 1 à 10 ou vide attendu`);
  }
  if (note !== null && typeof note !== 'string') errors.push(`${where}.note : texte ou vide attendu`);
  if (bodyweightKg !== null && (typeof bodyweightKg !== 'number' || !Number.isFinite(bodyweightKg))) {
    errors.push(`${where}.bodyweightKg : nombre ou vide attendu`);
  }

  let sets = [];
  if (!Array.isArray(value.sets)) {
    errors.push(`${where}.sets : liste attendue`);
  } else {
    sets = value.sets.map((set, index) => checkSet(set, `${where}.sets[${index + 1}]`, errors));
  }
  const engineSnapshot = checkSettings(value.engineSnapshot, `${where}.engineSnapshot`, errors);

  return {
    id: value.id,
    startedAt: value.startedAt,
    endedAt,
    type: value.type,
    status: value.status,
    sets,
    feeling,
    note,
    bodyweightKg,
    engineSnapshot,
  };
}

function checkStep(value, where, errors) {
  if (!isObject(value) || !STEP_KINDS.includes(value.kind)) {
    errors.push(`${where} : étape inconnue`);
    return null;
  }
  if (value.kind === 'set') {
    if (!EXERCISE_IDS.includes(value.exercise)) errors.push(`${where}.exercise : mouvement inconnu`);
    if (!SET_KINDS.includes(value.setKind)) errors.push(`${where}.setKind : type de série inconnu`);
    const targetReps = checkTargetReps(value.targetReps, where, errors);
    return { kind: 'set', exercise: value.exercise, setKind: value.setKind, targetReps };
  }
  if (value.kind === 'rest') {
    if (!intBetween(0, 3600)(value.seconds)) errors.push(`${where}.seconds : entier de 0 à 3600 attendu`);
    return { kind: 'rest', seconds: value.seconds };
  }
  return { kind: value.kind };
}

// The resume state of the session being done: its remaining flow and where the user is in it.
function checkActive(value, sessions, errors) {
  if (value === null || value === undefined) return null;
  if (!isObject(value)) {
    errors.push('active : objet ou vide attendu');
    return null;
  }
  // A test session counts as done from the feeling step on, while its optional volume block may still run.
  const session = sessions.find((candidate) => candidate && candidate.id === value.sessionId);
  const resumable =
    session && (session.status === 'in_progress' || (session.type === 'test' && session.status === 'done'));
  if (!resumable) errors.push('active.sessionId : aucune séance à reprendre avec cet identifiant');

  let steps = [];
  if (!Array.isArray(value.steps) || value.steps.length === 0) {
    errors.push('active.steps : liste non vide attendue');
  } else {
    steps = value.steps.map((step, index) => checkStep(step, `active.steps[${index + 1}]`, errors));
  }
  const current = isInt(value.cursor) ? steps[value.cursor] ?? null : null;
  if (!current) errors.push('active.cursor : position hors de la séance');

  const restEndsAt = value.restEndsAt ?? null;
  if (restEndsAt !== null && !isIsoDate(restEndsAt)) {
    errors.push('active.restEndsAt : date ou vide attendu');
  } else if (current && (current.kind === 'rest') !== (restEndsAt !== null)) {
    errors.push('active.restEndsAt : présent pendant un repos, vide sinon');
  }
  return { sessionId: value.sessionId, steps, cursor: value.cursor, restEndsAt };
}

// Validates a document that is already at the current schema version.
// Returns a clean copy holding known fields only, or the list of problems.
export function validateDocument(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['objet attendu'] };
  if (value.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, errors: [`schemaVersion : ${SCHEMA_VERSION} attendu`] };
  }

  const settings = checkSettings(value.settings, 'settings', errors);
  // Kept out of `settings`, which every session copies: it has no part in the engine.
  // Documents written before this choice existed have the sound on.
  const soundOn = value.soundOn ?? true;
  if (typeof soundOn !== 'boolean') errors.push('soundOn : vrai ou faux attendu');
  let sessions = [];
  if (!Array.isArray(value.sessions)) {
    errors.push('sessions : liste attendue');
  } else {
    sessions = value.sessions.map((session, index) => checkSession(session, `sessions[${index + 1}]`, errors));
    const seen = new Set();
    for (const session of sessions) {
      if (!session || typeof session.id !== 'string') continue;
      if (seen.has(session.id)) errors.push(`sessions : identifiant en double (${session.id})`);
      seen.add(session.id);
    }
  }
  const active = checkActive(value.active, sessions, errors);
  for (const session of sessions) {
    if (session && session.status === 'in_progress' && session.id !== active?.sessionId) {
      errors.push(`sessions : séance en cours sans reprise possible (${session.id})`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, doc: { app: APP_ID, schemaVersion: SCHEMA_VERSION, settings, soundOn, sessions, active } };
}

// Entry point for anything read from outside the running app (storage, import file):
// checks the version, migrates if needed, then validates.
export function readDocument(value) {
  if (!isObject(value)) return { ok: false, code: 'invalid', errors: ['objet attendu'] };
  const version = value.schemaVersion;
  if (!isInt(version) || version < 1) {
    return { ok: false, code: 'invalid', errors: ['schemaVersion : version du schéma absente'] };
  }
  if (version > SCHEMA_VERSION) {
    return { ok: false, code: 'newer', errors: [`version ${version}, plus récente que cette appli (${SCHEMA_VERSION})`] };
  }
  let migrated;
  try {
    migrated = migrate(value);
  } catch (error) {
    return { ok: false, code: 'invalid', errors: [String(error.message ?? error)] };
  }
  const result = validateDocument(migrated);
  if (!result.ok) return { ok: false, code: 'invalid', errors: result.errors };
  return { ok: true, doc: result.doc, migrated: version !== SCHEMA_VERSION };
}
