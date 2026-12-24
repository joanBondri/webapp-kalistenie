import test from 'node:test';
import assert from 'node:assert/strict';

import { GUIDES, STRICT_RULES } from '../app/js/guide-content.js';
import { EXERCISE_IDS } from '../app/js/schema.js';

test('every movement has a complete guide', () => {
  assert.deepEqual(Object.keys(GUIDES).sort(), [...EXERCISE_IDS].sort());
  for (const [id, guide] of Object.entries(GUIDES)) {
    for (const part of ['setup', 'move', 'faults']) assert.ok(guide[part].length >= 2 && guide[part].every((line) => line.length > 0), `${id}.${part}`);
    assert.ok(guide.cue.length > 0, id);
  }
  assert.ok(STRICT_RULES.length > 0);
});
