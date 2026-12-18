// Keeps the service worker's precache list and cache version in step with the files in app/.
// The cache version is a hash of every precached file, so sw.js changes whenever the app does,
// which is what makes browsers pick up a new version.
//
//   node tools/cache-version.js           prints the expected values
//   node tools/cache-version.js --write   rewrites the generated block in app/sw.js

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'app');
export const SW_PATH = join(APP_DIR, 'sw.js');

const VERSION_PATTERN = /^const CACHE_VERSION = (".*");$/m;
const LIST_PATTERN = /^const PRECACHE_URLS = (\[[^\]]*\]);$/m;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.name.startsWith('.') ? [] : [path];
  });
}

// Every file of app/ except the service worker itself, as URLs relative to it.
export function listPrecacheUrls() {
  return walk(APP_DIR)
    .filter((path) => path !== SW_PATH)
    .map((path) => relative(APP_DIR, path).split(sep).join('/'))
    .sort();
}

export function computeCacheVersion(urls = listPrecacheUrls()) {
  const hash = createHash('sha256');
  for (const url of urls) {
    hash.update(url);
    hash.update('\0');
    hash.update(readFileSync(join(APP_DIR, url)));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 10);
}

export function readServiceWorker() {
  const source = readFileSync(SW_PATH, 'utf8');
  const version = source.match(VERSION_PATTERN);
  const list = source.match(LIST_PATTERN);
  if (!version || !list) throw new Error('Generated block not found in app/sw.js');
  return { source, version: JSON.parse(version[1]), urls: JSON.parse(list[1]) };
}

export function writeServiceWorker() {
  const urls = listPrecacheUrls();
  const version = computeCacheVersion(urls);
  const { source } = readServiceWorker();
  const list = urls.length === 0 ? '[]' : `[\n${urls.map((url) => `  ${JSON.stringify(url)}`).join(',\n')}\n]`;
  const next = source
    .replace(VERSION_PATTERN, `const CACHE_VERSION = ${JSON.stringify(version)};`)
    .replace(LIST_PATTERN, `const PRECACHE_URLS = ${list};`);
  if (next !== source) writeFileSync(SW_PATH, next);
  return { version, urls, changed: next !== source };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv.includes('--write')) {
    const { version, urls, changed } = writeServiceWorker();
    console.log(`${changed ? 'Updated' : 'Already up to date'}: cache version ${version}, ${urls.length} files`);
  } else {
    console.log(`Expected cache version: ${computeCacheVersion()}`);
    console.log(listPrecacheUrls().join('\n'));
  }
}
