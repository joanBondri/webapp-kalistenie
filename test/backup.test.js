import test from 'node:test';
import assert from 'node:assert/strict';

import { buildExport, exportFileName, parseImport } from '../app/js/backup.js';
import { createEmptyDocument } from '../app/js/schema.js';
import { makeDocument, makeSession } from './helpers.js';

const NOW = new Date('2026-12-21T08:00:00.000Z');

test('export then import gives back the same document', () => {
  const doc = makeDocument([
    makeSession(),
    makeSession({ id: 's2', startedAt: '2026-12-22T10:00:00.000Z', endedAt: '2026-12-22T10:20:00.000Z', type: 'floor' }),
  ]);
  const result = parseImport(buildExport(doc, NOW));
  assert.equal(result.ok, true);
  assert.deepEqual(result.doc, doc);
  assert.deepEqual(result.summary, {
    sessionCount: 2,
    firstSessionAt: '2026-12-20T10:00:00.000Z',
    lastSessionAt: '2026-12-22T10:00:00.000Z',
    exportedAt: '2026-12-21T08:00:00.000Z',
  });
});

test('the export carries the schema version and the app marker', () => {
  const exported = JSON.parse(buildExport(createEmptyDocument(), NOW));
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.app, 'calisthenie');
  assert.equal(exported.exportedAt, '2026-12-21T08:00:00.000Z');
});

test('an empty backup imports with zero sessions', () => {
  const result = parseImport(buildExport(createEmptyDocument(), NOW));
  assert.equal(result.ok, true);
  assert.equal(result.summary.sessionCount, 0);
  assert.equal(result.summary.firstSessionAt, null);
});

test('files that are not a backup are refused', () => {
  for (const text of ['', 'pas du json', '[]', 'null', '42', '{"sessions": []}', '{"app": "autre", "schemaVersion": 1}']) {
    const result = parseImport(text);
    assert.equal(result.ok, false, `expected a refusal for ${JSON.stringify(text)}`);
    assert.equal(typeof result.message, 'string');
  }
});

test('an invalid backup is refused with details', () => {
  const doc = makeDocument();
  doc.sessions[0].sets[0].reps = -3;
  const result = parseImport(buildExport(doc, NOW));
  assert.equal(result.ok, false);
  assert.match(result.message, /invalide/);
  assert.deepEqual(result.errors, ['sessions[1].sets[1].reps : entier positif ou nul attendu']);
});

test('a backup from a newer version is refused with a specific message', () => {
  const text = JSON.stringify({ ...makeDocument(), schemaVersion: 2 });
  const result = parseImport(text);
  assert.equal(result.ok, false);
  assert.match(result.message, /plus récente/);
});

test('the file name uses the local date', () => {
  assert.equal(exportFileName(new Date(2026, 11, 5, 9, 30)), 'calisthenie-2026-12-05.json');
});
