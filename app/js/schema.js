// Data schema: version, defaults, migration and validation.
// Pure functions only: no storage, no DOM.

export const APP_ID = 'calisthenie';
export const SCHEMA_VERSION = 1;

export const EXERCISES = ['pullup', 'dip', 'pushup'];
export const SESSION_TYPES = ['test', 'normal', 'floor'];
export const SESSION_STATUSES = ['in_progress', 'done', 'abandoned'];
export const SET_KINDS = ['test', 'work', 'amrap'];

export const DEFAULT_SETTINGS = Object.freeze({
  startFraction: 0.6,
  setsPerExercise: 3,
  raiseMargin: 3,
  step: 1,
  restSeconds: 90,
  testRestSeconds: 300,
  exerciseOrder: Object.freeze([...EXERCISES]),
  floorSets: 1,
});

export function createDefaultSettings() {
  return { ...DEFAULT_SETTINGS, exerciseOrder: [...DEFAULT_SETTINGS.exerciseOrder] };
}

export function createEmptyDocument() {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    settings: createDefaultSettings(),
    sessions: [],
  };
}

// One entry per schema version: MIGRATIONS[n] upgrades a document from n to n + 1.
const MIGRATIONS = {};

export function migrate(doc) {
  let current = doc;
  while (current.schemaVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[current.schemaVersion];
    if (!step) throw new Error(`No migration from schema version ${current.schemaVersion}`);
    current = { ...step(current), schemaVersion: current.schemaVersion + 1 };
  }
  return current;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v);
const isIsoDate = (v) => typeof v === 'string' && v.length >= 10 && !Number.isNaN(Date.parse(v));

function checkSettings(value, where, errors) {
  if (!isObject(value)) {
    errors.push(`${where} : objet attendu`);
    return null;
  }
  const out = {};
  const number = (key, ok, hint) => {
    const v = value[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || !ok(v)) {
      errors.push(`${where}.${key} : ${hint}`);
    }
    out[key] = v;
  };
  number('startFraction', (v) => v > 0 && v <= 1, 'nombre entre 0 et 1 attendu');
  number('setsPerExercise', (v) => isInt(v) && v >= 1 && v <= 10, 'entier de 1 à 10 attendu');
  number('raiseMargin', (v) => isInt(v) && v >= 1 && v <= 50, 'entier de 1 à 50 attendu');
  number('step', (v) => isInt(v) && v >= 1 && v <= 20, 'entier de 1 à 20 attendu');
  number('restSeconds', (v) => isInt(v) && v >= 0 && v <= 3600, 'entier de 0 à 3600 attendu');
  number('testRestSeconds', (v) => isInt(v) && v >= 0 && v <= 3600, 'entier de 0 à 3600 attendu');
  number('floorSets', (v) => isInt(v) && v >= 1 && v <= 10, 'entier de 1 à 10 attendu');

  const order = value.exerciseOrder;
  const isPermutation =
    Array.isArray(order) &&
    order.length === EXERCISES.length &&
    EXERCISES.every((exercise) => order.includes(exercise));
  if (!isPermutation) {
    errors.push(`${where}.exerciseOrder : les ${EXERCISES.length} mouvements, une fois chacun`);
  }
  out.exerciseOrder = Array.isArray(order) ? [...order] : order;
  return out;
}

function checkSet(value, where, errors) {
  if (!isObject(value)) {
    errors.push(`${where} : objet attendu`);
    return null;
  }
  const variant = value.variant ?? 'standard';
  const addedLoadKg = value.addedLoadKg ?? null;
  const targetReps = value.targetReps ?? null;
  const failNote = value.failNote ?? null;

  if (!EXERCISES.includes(value.exercise)) errors.push(`${where}.exercise : mouvement inconnu`);
  if (typeof variant !== 'string' || variant === '') errors.push(`${where}.variant : texte attendu`);
  if (addedLoadKg !== null && (typeof addedLoadKg !== 'number' || !Number.isFinite(addedLoadKg))) {
    errors.push(`${where}.addedLoadKg : nombre ou vide attendu`);
  }
  if (!SET_KINDS.includes(value.kind)) errors.push(`${where}.kind : type de série inconnu`);
  if (targetReps !== null && (!isInt(targetReps) || targetReps < 1)) {
    errors.push(`${where}.targetReps : entier positif ou vide attendu`);
  }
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

// Validates a document that is already at the current schema version.
// Returns a clean copy holding known fields only, or the list of problems.
export function validateDocument(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['objet attendu'] };
  if (value.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, errors: [`schemaVersion : ${SCHEMA_VERSION} attendu`] };
  }

  const settings = checkSettings(value.settings, 'settings', errors);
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

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, doc: { app: APP_ID, schemaVersion: SCHEMA_VERSION, settings, sessions } };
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
