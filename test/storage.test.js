import test from 'node:test';
import assert from 'node:assert/strict';

import { SCHEMA_VERSION, createEmptyDocument } from '../app/js/schema.js';
import { STORAGE_KEY, createStorage } from '../app/js/storage.js';
import { makeBackend, makeDocument, makeV1Settings } from './helpers.js';

test('first load returns an empty document and writes nothing', () => {
  const backend = makeBackend();
  const result = createStorage(backend).load();
  assert.equal(result.ok, true);
  assert.equal(result.isNew, true);
  assert.deepEqual(result.doc, createEmptyDocument());
  assert.equal(backend.data.size, 0);
});

test('save then load returns the same document', () => {
  const backend = makeBackend();
  const storage = createStorage(backend);
  const doc = makeDocument();
  assert.deepEqual(storage.save(doc), { ok: true });
  const result = storage.load();
  assert.equal(result.ok, true);
  assert.equal(result.isNew, false);
  assert.deepEqual(result.doc, doc);
});

test('unreadable JSON is reported and left in place', () => {
  const backend = makeBackend({ [STORAGE_KEY]: '{"sessions": [' });
  const result = createStorage(backend).load();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'corrupt');
  assert.equal(result.raw, '{"sessions": [');
  assert.equal(backend.data.get(STORAGE_KEY), '{"sessions": [');
});

test('an invalid document is reported and left in place', () => {
  const broken = makeDocument();
  broken.sessions[0].sets[0].reps = 'beaucoup';
  const raw = JSON.stringify(broken);
  const backend = makeBackend({ [STORAGE_KEY]: raw });
  const result = createStorage(backend).load();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'invalid');
  assert.equal(backend.data.get(STORAGE_KEY), raw);
});

test('a document from a newer app version is reported and left in place', () => {
  const raw = JSON.stringify({ ...makeDocument(), schemaVersion: 99 });
  const backend = makeBackend({ [STORAGE_KEY]: raw });
  const result = createStorage(backend).load();
  assert.equal(result.code, 'newer');
  assert.equal(backend.data.get(STORAGE_KEY), raw);
});

test('a document from an older schema version is migrated and saved back', () => {
  const v1 = { app: 'calisthenie', schemaVersion: 1, settings: makeV1Settings({ restSeconds: 60 }), sessions: [] };
  const backend = makeBackend({ [STORAGE_KEY]: JSON.stringify(v1) });
  const result = createStorage(backend).load();
  assert.equal(result.ok, true);
  assert.equal(result.isNew, false);
  assert.equal(result.doc.schemaVersion, SCHEMA_VERSION);
  assert.equal(result.doc.settings.restSeconds, 60);
  assert.deepEqual(JSON.parse(backend.data.get(STORAGE_KEY)), result.doc);
});

test('a migrated document that cannot be saved back is reported, with the old data left in place', () => {
  const raw = JSON.stringify({ app: 'calisthenie', schemaVersion: 1, settings: makeV1Settings(), sessions: [] });
  const backend = {
    getItem: () => raw,
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {},
  };
  const result = createStorage(backend).load();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'write_failed');
  assert.equal(result.raw, raw);
});

test('a failing backend never throws', () => {
  const failing = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  const storage = createStorage(failing);
  assert.equal(storage.load().code, 'unavailable');
  assert.equal(storage.save(makeDocument()).ok, false);
  assert.equal(storage.clear().ok, false);
});

test('a missing backend never throws', () => {
  const storage = createStorage(null);
  assert.equal(storage.load().code, 'unavailable');
  assert.equal(storage.save(makeDocument()).ok, false);
  assert.equal(storage.clear().ok, false);
});

test('clear removes the document', () => {
  const backend = makeBackend();
  const storage = createStorage(backend);
  storage.save(makeDocument());
  assert.deepEqual(storage.clear(), { ok: true });
  assert.equal(storage.load().isNew, true);
});
