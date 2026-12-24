// Random walks through whole sessions: whatever the person taps, the document stays valid,
// survives a reload, and the engine can replay it. Schema, session flow and engine meet here.

import test from 'node:test';
import assert from 'node:assert/strict';

import { needsTest, nextDay, planSession, planVolumeBlock, rebuildState } from '../app/js/engine.js';
import { DAYS, EXERCISE_IDS, createEmptyDocument, validateDocument } from '../app/js/schema.js';
import * as flow from '../app/js/session.js';

// Small seeded generator, so a failure can be replayed.
function makeRandom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (items) => items[int(0, items.length - 1)];
  const chance = (p) => next() < p;
  const shuffle = (items) => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { int, pick, chance, shuffle };
}

function randomSettings(random, base) {
  const progression = Object.fromEntries(
    EXERCISE_IDS.map((id) => [id, { step: random.int(1, 4), raiseMargin: random.int(1, 12) }]),
  );
  return {
    ...base,
    startFraction: random.pick([0.05, 0.35, 0.5, 0.6, 0.85, 1]),
    setsPerExercise: random.int(1, 4),
    floorSets: random.int(1, 3),
    restSeconds: random.pick([0, 30, 90]),
    testRestSeconds: random.pick([0, 120, 300]),
    program: Object.fromEntries(DAYS.map((day) => [day, random.shuffle(EXERCISE_IDS).slice(0, random.int(1, 6))])),
    progression,
  };
}

// Everything that must hold after any action.
function check(doc, trail) {
  const where = `after ${trail.slice(-6).join(' > ')}`;
  const result = validateDocument(doc);
  assert.equal(result.ok, true, `${where}: ${(result.errors ?? []).join(' | ')}`);
  const reloaded = validateDocument(JSON.parse(JSON.stringify(doc)));
  assert.equal(reloaded.ok, true, `${where}: reload`);
  assert.deepEqual(reloaded.doc, result.doc, `${where}: reload changes the document`);

  const state = rebuildState(doc.sessions, doc.settings);
  for (const entry of Object.values(state)) {
    assert.ok(Number.isInteger(entry.currentTarget) && entry.currentTarget >= 1, `${where}: target of ${entry.exercise}`);
  }
  const current = flow.getCurrent(doc);
  assert.equal(current === null, doc.active === null, where);
  if (current) {
    assert.equal(current.restEndsAt !== null, current.step.kind === 'rest', where);
    assert.ok(current.setNumber <= current.setCount, where);
  }
  return state;
}

// One random tap on the current step.
function act(doc, random, now) {
  const current = flow.getCurrent(doc);
  const { step, session } = current;
  if (current.canFinishEarly && random.chance(0.1)) return ['finishEarly', flow.finishEarly(doc, { now })];
  if (step.kind !== 'summary' && random.chance(0.04)) return ['abandon', flow.abandonSession(doc, { now })];

  // A set of the day always knows its target by the time it comes up.
  if (step.kind === 'set' && step.setKind === 'work') assert.ok(step.targetReps >= 1, 'work set without a target');
  if (flow.canUndoSet(doc) && random.chance(0.05)) return ['undo', flow.undoSet(doc, { now })];

  switch (step.kind) {
    case 'warmup':
      return ['warmup', flow.completeWarmup(doc, { now })];
    case 'set': {
      const reps = random.chance(0.6) && step.targetReps !== null ? step.targetReps : random.int(0, 40);
      const failNote = step.setKind === 'test' && random.chance(0.3) ? ' avant-bras ' : null;
      return [`set(${reps})`, flow.completeSet(doc, { reps, failNote, now })];
    }
    case 'rest':
      return random.chance(0.3)
        ? ['extendRest', flow.extendRest(doc, { seconds: 30, now })]
        : ['skipRest', flow.skipRest(doc, { now })];
    case 'feeling':
      if (session.sets.length > 0 && random.chance(0.3)) {
        return ['correct', flow.correctSet(doc, { index: random.int(0, session.sets.length - 1), reps: random.int(0, 40) })];
      }
      return ['feeling', flow.setFeeling(doc, { feeling: random.int(1, 10), now })];
    case 'volume':
      return random.chance(0.5)
        ? ['startVolume', flow.startVolume(doc, { plannedSets: planVolumeBlock(session.sets), now })]
        : ['skipVolume', flow.skipVolume(doc, { now })];
    case 'summary':
      if (session.status === 'in_progress' && session.sets.length > 0 && random.chance(0.3)) {
        return ['correct', flow.correctSet(doc, { index: random.int(0, session.sets.length - 1), reps: random.int(0, 40) })];
      }
      return [
        'finish',
        flow.finishSession(doc, {
          feeling: random.chance(0.7) ? random.int(1, 10) : null,
          note: random.chance(0.3) ? 'Vent froid' : null,
          now,
        }),
      ];
    default:
      throw new Error(`Unknown step kind: ${step.kind}`);
  }
}

test('random sessions always leave a valid, reloadable, replayable document', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    const random = makeRandom(seed);
    const trail = [`seed ${seed}`];
    let clock = Date.parse('2026-12-01T08:00:00.000Z');
    const tick = () => {
      clock += random.int(1, 400) * 1000;
      return new Date(clock);
    };

    let doc = createEmptyDocument();
    doc = { ...doc, settings: randomSettings(random, doc.settings) };
    let state = check(doc, trail);
    let nextId = 1;

    for (let round = 0; round < 12; round += 1) {
      if (random.chance(0.15)) {
        doc = { ...doc, settings: randomSettings(random, doc.settings) };
        trail.push('settings');
        seen.add('settings');
        state = check(doc, trail);
      }
      if (doc.sessions.length > 0 && random.chance(0.1)) {
        doc = flow.deleteSession(doc, random.pick(doc.sessions).id);
        trail.push('delete');
        seen.add('delete');
        state = check(doc, trail);
      }

      const type = needsTest(state) || random.chance(0.15) ? 'test' : random.pick(['normal', 'normal', 'floor']);
      const day = type === 'test' ? null : nextDay(doc.sessions);
      doc = flow.startSession(doc, {
        id: `s${nextId++}`,
        type,
        day,
        plannedSets: planSession(state, doc.settings, type, day ?? undefined),
        now: tick(),
      });
      trail.push(`start ${type}`);
      seen.add(`start ${type}`);
      state = check(doc, trail);

      for (let taps = 0; doc.active !== null; taps += 1) {
        assert.ok(taps < 500, `session never ends, ${trail.slice(-6).join(' > ')}`);
        const [label, next] = act(doc, random, tick());
        trail.push(label);
        seen.add(label.replace(/\(.*/, ''));
        doc = next;
        state = check(doc, trail);
      }
    }
  }

  // The walk is only worth something if it went everywhere.
  const expected = [
    'settings', 'delete', 'start test', 'start normal', 'start floor', 'warmup', 'set', 'skipRest', 'extendRest',
    'feeling', 'correct', 'startVolume', 'skipVolume', 'finishEarly', 'finish', 'abandon', 'undo',
  ];
  assert.deepEqual(expected.filter((label) => !seen.has(label)), []);
});

test('a session started with no rest between sets has no rest step and stays valid', () => {
  let doc = createEmptyDocument();
  doc = { ...doc, settings: { ...doc.settings, restSeconds: 0, testRestSeconds: 0 } };
  const now = new Date('2026-12-01T08:00:00.000Z');
  doc = flow.startSession(doc, { id: 'a', type: 'test', plannedSets: planSession({}, doc.settings, 'test'), now });
  assert.equal(doc.active.steps.some((step) => step.kind === 'rest'), false);
  assert.equal(validateDocument(doc).ok, true);
});
