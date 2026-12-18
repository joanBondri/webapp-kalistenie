import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createTicker,
  elapsedSeconds,
  formatClock,
  isOver,
  overtimeSeconds,
  remainingSeconds,
} from '../app/js/timer.js';

const START = Date.parse('2026-12-20T10:00:00.000Z');
const END = START + 90_000;

function makeTarget(props = {}) {
  const listeners = new Map();
  return {
    ...props,
    listeners,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type) {
      for (const fn of listeners.get(type) ?? []) fn({ type });
    },
    count() {
      let total = 0;
      for (const set of listeners.values()) total += set.size;
      return total;
    },
  };
}

test('remainingSeconds rounds up and never goes below 0', () => {
  assert.equal(remainingSeconds(END, START), 90);
  assert.equal(remainingSeconds(END, START + 200), 90);
  assert.equal(remainingSeconds(END, END - 400), 1);
  assert.equal(remainingSeconds(END, END - 1000), 1);
  assert.equal(remainingSeconds(END, END - 1001), 2);
  assert.equal(remainingSeconds(END, END), 0);
  assert.equal(remainingSeconds(END, END + 5000), 0);
});

test('remainingSeconds accepts ISO strings, milliseconds and Dates', () => {
  const iso = new Date(END).toISOString();
  assert.equal(remainingSeconds(iso, new Date(START).toISOString()), 90);
  assert.equal(remainingSeconds(new Date(END), new Date(START)), 90);
  assert.equal(remainingSeconds(iso, START + 30_000), 60);
});

test('overtimeSeconds rounds down and is 0 before the end', () => {
  assert.equal(overtimeSeconds(END, START), 0);
  assert.equal(overtimeSeconds(END, END), 0);
  assert.equal(overtimeSeconds(END, END + 999), 0);
  assert.equal(overtimeSeconds(END, END + 1000), 1);
  assert.equal(overtimeSeconds(new Date(END).toISOString(), new Date(END + 61_500)), 61);
});

test('isOver is true from the end time on', () => {
  assert.equal(isOver(END, END - 1), false);
  assert.equal(isOver(END, END), true);
  assert.equal(isOver(new Date(END).toISOString(), new Date(END + 1)), true);
});

test('elapsedSeconds rounds down and never goes below 0', () => {
  assert.equal(elapsedSeconds(START, START), 0);
  assert.equal(elapsedSeconds(START, START + 999), 0);
  assert.equal(elapsedSeconds(START, START + 1000), 1);
  assert.equal(elapsedSeconds(new Date(START).toISOString(), new Date(START + 32_700)), 32);
  assert.equal(elapsedSeconds(START, START - 5000), 0);
});

test('formatClock writes m:ss', () => {
  assert.equal(formatClock(90), '1:30');
  assert.equal(formatClock(5), '0:05');
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(600), '10:00');
  assert.equal(formatClock(3725), '62:05');
});

test('the ticker calls onTick at once, then on every interval', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const doc = makeTarget({ visibilityState: 'visible' });
  const win = makeTarget();
  let calls = 0;
  const ticker = createTicker(() => calls++, { intervalMs: 250, doc, win });
  assert.equal(calls, 1);
  t.mock.timers.tick(250);
  assert.equal(calls, 2);
  t.mock.timers.tick(500);
  assert.equal(calls, 4);
  ticker.stop();
});

test('the ticker calls onTick on return to the foreground and on pageshow only', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const doc = makeTarget({ visibilityState: 'hidden' });
  const win = makeTarget();
  let calls = 0;
  const ticker = createTicker(() => calls++, { doc, win });
  doc.dispatch('visibilitychange');
  assert.equal(calls, 1);
  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  assert.equal(calls, 2);
  win.dispatch('pageshow');
  assert.equal(calls, 3);
  ticker.stop();
});

test('stop removes the interval and the listeners, and can be called twice', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const doc = makeTarget({ visibilityState: 'visible' });
  const win = makeTarget();
  let calls = 0;
  const ticker = createTicker(() => calls++, { doc, win });
  assert.equal(doc.count() + win.count(), 2);
  ticker.stop();
  ticker.stop();
  assert.equal(doc.count() + win.count(), 0);
  t.mock.timers.tick(5000);
  doc.dispatch('visibilitychange');
  win.dispatch('pageshow');
  assert.equal(calls, 1);
});
