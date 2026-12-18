import test from 'node:test';
import assert from 'node:assert/strict';

import { LEVELS, METHOD_INTRO, METHOD_LEVERS, METHOD_LIMITS, METHOD_SECTIONS, SOURCES, sourceUrl } from '../app/js/method-content.js';
import { createDefaultSettings } from '../app/js/schema.js';

test('every section has a title, a level, what the app does, an explanation and studies', () => {
  assert.ok(METHOD_SECTIONS.length >= 8);
  const ids = new Set();
  for (const section of METHOD_SECTIONS) {
    assert.ok(!ids.has(section.id), `duplicate id ${section.id}`);
    ids.add(section.id);
    assert.ok(section.title.length > 5, section.id);
    assert.ok(Object.hasOwn(LEVELS, section.level), `${section.id}: level ${section.level}`);
    assert.ok(section.does.length > 20, section.id);
    assert.ok(section.text.length >= 2 && section.text.every((paragraph) => paragraph.length > 40), section.id);
    assert.ok(section.sources.length >= 1, section.id);
  }
});

test('every study quoted exists, and every study listed is quoted', () => {
  const quoted = new Set(METHOD_SECTIONS.flatMap((section) => section.sources));
  for (const key of quoted) assert.ok(Object.hasOwn(SOURCES, key), `unknown study ${key}`);
  for (const key of Object.keys(SOURCES)) assert.ok(quoted.has(key), `study ${key} is never quoted`);
  for (const section of METHOD_SECTIONS) {
    assert.equal(new Set(section.sources).size, section.sources.length, `${section.id}: a study twice`);
  }
});

test('every study has its authors, year, journal, a description and a DOI link', () => {
  const dois = new Set();
  for (const [key, source] of Object.entries(SOURCES)) {
    assert.match(source.by, /^\p{L}/u, key);
    assert.ok(Number.isInteger(source.year) && source.year >= 2000 && source.year <= 2026, key);
    assert.ok(key.endsWith(String(source.year)), `${key}: key and year disagree`);
    assert.ok(source.in.length > 3 && source.what.length > 10, key);
    assert.match(source.doi, /^10\.\d{4,5}\/\S+$/, key);
    assert.ok(!dois.has(source.doi), `${key}: DOI used twice`);
    dois.add(source.doi);
    assert.equal(sourceUrl(source), `https://doi.org/${source.doi}`);
  }
});

test('the lines about the current settings follow the settings', () => {
  const settings = createDefaultSettings();
  const lines = Object.fromEntries(METHOD_SECTIONS.filter((section) => section.setting).map((section) => [section.id, section.setting(settings)]));
  assert.equal(lines.target, 'Ton réglage : 60 % (« Cible après un test »).');
  assert.equal(lines.progression, 'Ton réglage pour les tractions : +1 si la série max dépasse de 3 (« Progression »).');
  assert.equal(lines.circuit, 'Ton réglage : 90 s entre deux séries.');
  assert.equal(lines.volume, 'Ton réglage : 3 tours par séance.');
  assert.equal(lines.floor, 'Ton réglage : 1 tour en séance plancher.');
  assert.equal(lines.tests, 'Ton réglage : 300 s entre deux tests.');
  const changed = { ...settings, startFraction: 0.75, setsPerExercise: 1, floorSets: 2, restSeconds: 120 };
  assert.equal(METHOD_SECTIONS.find((section) => section.id === 'target').setting(changed), 'Ton réglage : 75 % (« Cible après un test »).');
  assert.equal(METHOD_SECTIONS.find((section) => section.id === 'volume').setting(changed), 'Ton réglage : 1 tour par séance.');
  assert.equal(METHOD_SECTIONS.find((section) => section.id === 'floor').setting(changed), 'Ton réglage : 2 tours en séance plancher.');
});

test('the text describes the defaults the app really starts with', () => {
  const settings = createDefaultSettings();
  const byId = Object.fromEntries(METHOD_SECTIONS.map((section) => [section.id, section]));
  assert.equal(settings.startFraction, 0.6);
  assert.ok(byId.target.does.includes('60 %'));
  assert.equal(settings.restSeconds, 90);
  assert.ok(byId.circuit.does.includes('90 s'));
  assert.equal(settings.setsPerExercise, 3);
  assert.equal(settings.testRestSeconds, 300);
  assert.ok(byId.tests.does.includes('5 minutes'));
  assert.deepEqual(settings.progression.pullup, { step: 1, raiseMargin: 3 });
  assert.ok(byId.progression.does.includes('au moins 3 reps') && byId.progression.does.includes('monte de 1'));
  assert.deepEqual(settings.progression.squat, { step: 2, raiseMargin: 10 });
  assert.deepEqual(settings.progression.lhang, { step: 2, raiseMargin: 8 });
  assert.ok(byId.progression.text.some((paragraph) => paragraph.includes('pas de 2, marge de 10 reps ou de 8 s')));
});

test('the introduction, the limits and the levers are filled in', () => {
  assert.ok(METHOD_INTRO.length >= 2 && METHOD_INTRO.every((paragraph) => paragraph.length > 40));
  assert.ok(METHOD_LIMITS.length >= 4 && METHOD_LIMITS.every(([lead, text]) => lead.endsWith('.') && text.length > 20));
  assert.ok(METHOD_LEVERS.items.length >= 2 && METHOD_LEVERS.intro.length > 10 && METHOD_LEVERS.outro.length > 10);
});
