// The only module that touches on-device storage.
// Everything is kept as one JSON document in localStorage: writes are synchronous,
// so a validated set is on disk before iOS can suspend the app.

import { createEmptyDocument, readDocument } from './schema.js';

export const STORAGE_KEY = 'calisthenie.data';

function defaultBackend() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createStorage(backend = defaultBackend()) {
  // Returns { ok: true, doc, isNew } or { ok: false, code, errors, raw }.
  // On failure nothing is overwritten: the raw text stays in place until the user decides.
  function load() {
    let raw;
    try {
      if (!backend) throw new Error('no storage backend');
      raw = backend.getItem(STORAGE_KEY);
    } catch (error) {
      return { ok: false, code: 'unavailable', errors: [String(error.message ?? error)], raw: null };
    }
    if (raw === null || raw === undefined) {
      return { ok: true, doc: createEmptyDocument(), isNew: true };
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, code: 'corrupt', errors: ['JSON illisible'], raw };
    }
    const result = readDocument(parsed);
    if (!result.ok) return { ok: false, code: result.code, errors: result.errors, raw };
    if (result.migrated) {
      try {
        // A way back should the new version turn out wrong. Losing this copy is not worth stopping for.
        backend.setItem(`${STORAGE_KEY}.v${parsed.schemaVersion}`, raw);
      } catch {
        // No room for it.
      }
      const saved = save(result.doc);
      if (!saved.ok) return { ok: false, code: saved.code, errors: saved.errors, raw };
    }
    return { ok: true, doc: result.doc, isNew: false };
  }

  function save(doc) {
    try {
      if (!backend) throw new Error('no storage backend');
      backend.setItem(STORAGE_KEY, JSON.stringify(doc));
      return { ok: true };
    } catch (error) {
      return { ok: false, code: 'write_failed', errors: [String(error.message ?? error)] };
    }
  }

  function clear() {
    try {
      if (!backend) throw new Error('no storage backend');
      backend.removeItem(STORAGE_KEY);
      return { ok: true };
    } catch (error) {
      return { ok: false, code: 'write_failed', errors: [String(error.message ?? error)] };
    }
  }

  return { load, save, clear };
}

// Asks the browser not to evict our data. Called after the first saved session.
export async function requestPersistence() {
  try {
    if (!globalThis.navigator?.storage?.persist) return false;
    return await globalThis.navigator.storage.persist();
  } catch {
    return false;
  }
}
