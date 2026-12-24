import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_DIR, computeCacheVersion, listPrecacheUrls, readServiceWorker } from '../tools/cache-version.js';

const HINT = 'Run `npm run cache-version` and commit app/sw.js.';

test('the service worker precaches every file of app/', () => {
  assert.deepEqual(readServiceWorker().urls, listPrecacheUrls(), HINT);
});

test('the cache version matches the content of app/', () => {
  assert.equal(readServiceWorker().version, computeCacheVersion(), HINT);
});

// Links the user may tap, to read a study or add a session to Google Calendar. They are link
// targets: the app itself never loads them.
const OUTBOUND_LINKS = {
  'js/method-content.js': ['https://doi.org/'],
  'js/calendar.js': ['https://calendar.google.com/'],
};

test('the app shell loads no external resource', () => {
  const external = /(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/i;
  for (const url of listPrecacheUrls().filter((name) => /\.(html|css|js|webmanifest)$/.test(name))) {
    let text = readFileSync(join(APP_DIR, url), 'utf8');
    for (const link of OUTBOUND_LINKS[url] ?? []) text = text.replaceAll(link, '');
    assert.equal(external.test(text), false, `${url} references an external URL`);
  }
});

test('the app shell uses relative paths only', () => {
  const html = readFileSync(join(APP_DIR, 'index.html'), 'utf8');
  const manifest = JSON.parse(readFileSync(join(APP_DIR, 'manifest.webmanifest'), 'utf8'));
  const references = [
    ...[...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]),
    manifest.start_url,
    manifest.scope,
    ...manifest.icons.map((icon) => icon.src),
    ...readServiceWorker().urls,
  ];
  for (const reference of references) {
    assert.equal(reference.startsWith('/'), false, `${reference} is an absolute path`);
  }
});

test('every file referenced by the shell exists', () => {
  const html = readFileSync(join(APP_DIR, 'index.html'), 'utf8');
  const manifest = JSON.parse(readFileSync(join(APP_DIR, 'manifest.webmanifest'), 'utf8'));
  const files = new Set(listPrecacheUrls());
  const references = [
    ...[...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]),
    ...manifest.icons.map((icon) => icon.src),
  ];
  for (const reference of references) {
    assert.ok(files.has(reference), `${reference} is missing from app/`);
  }
});
