import test from 'node:test';
import assert from 'node:assert/strict';

import { createSound, createWakeLock } from '../app/js/device.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

function makeTarget(props = {}) {
  const listeners = new Map();
  return Object.assign(props, {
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
    count(type) {
      return listeners.get(type)?.size ?? 0;
    },
  });
}

function makeSentinel() {
  const sentinel = makeTarget({ released: false, releaseCalls: 0 });
  sentinel.release = async () => {
    sentinel.releaseCalls++;
    if (sentinel.released) return;
    sentinel.released = true;
    sentinel.dispatch('release');
  };
  return sentinel;
}

// A wake lock whose requests resolve only when the test says so.
function makeWakeLockEnv({ visibilityState = 'visible' } = {}) {
  const doc = makeTarget({ visibilityState });
  const requests = [];
  const nav = {
    wakeLock: {
      request(type) {
        assert.equal(type, 'screen');
        let resolve;
        const promise = new Promise((r) => {
          resolve = r;
        });
        const sentinel = makeSentinel();
        requests.push({ sentinel, grant: () => resolve(sentinel) });
        return promise;
      },
    },
  };
  return { doc, nav, requests };
}

async function grantAll(requests) {
  for (const request of requests) request.grant();
  await flush();
}

test('enable requests the screen wake lock', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  assert.equal(requests.length, 1);
  assert.equal(lock.isActive(), false);
  await grantAll(requests);
  assert.equal(lock.isActive(), true);
});

test('enable twice does not stack requests or listeners', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  lock.enable();
  assert.equal(requests.length, 1);
  await grantAll(requests);
  lock.enable();
  assert.equal(requests.length, 1);
  assert.equal(doc.count('visibilitychange'), 1);
});

test('the lock is requested again on return to the foreground, not while hidden', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  await grantAll(requests);
  // iOS releases the lock when the page is hidden.
  doc.visibilityState = 'hidden';
  await requests[0].sentinel.release();
  doc.dispatch('visibilitychange');
  assert.equal(requests.length, 1);
  assert.equal(lock.isActive(), false);
  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  assert.equal(requests.length, 2);
  await grantAll(requests.slice(1));
  assert.equal(lock.isActive(), true);
});

test('enable while hidden waits for the page to be visible', () => {
  const { doc, nav, requests } = makeWakeLockEnv({ visibilityState: 'hidden' });
  createWakeLock({ nav, doc }).enable();
  assert.equal(requests.length, 0);
  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  assert.equal(requests.length, 1);
});

test('a release while visible requests the lock again', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  await grantAll(requests);
  await requests[0].sentinel.release();
  assert.equal(requests.length, 2);
});

test('disable releases the lock and stops asking for it', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  await grantAll(requests);
  lock.disable();
  await flush();
  assert.equal(requests[0].sentinel.releaseCalls, 1);
  assert.equal(lock.isActive(), false);
  assert.equal(doc.count('visibilitychange'), 0);
  doc.dispatch('visibilitychange');
  assert.equal(requests.length, 1);
  lock.disable();
});

test('a lock granted after disable is released at once', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  lock.disable();
  await grantAll(requests);
  assert.equal(requests[0].sentinel.releaseCalls, 1);
  assert.equal(lock.isActive(), false);
  assert.equal(requests.length, 1);
});

test('enable, disable, enable while pending keeps the late lock', async () => {
  const { doc, nav, requests } = makeWakeLockEnv();
  const lock = createWakeLock({ nav, doc });
  lock.enable();
  lock.disable();
  lock.enable();
  assert.equal(requests.length, 1);
  await grantAll(requests);
  assert.equal(lock.isActive(), true);
  assert.equal(requests[0].sentinel.releaseCalls, 0);
});

test('a missing or failing wake lock API is swallowed', async () => {
  const doc = makeTarget({ visibilityState: 'visible' });
  for (const nav of [undefined, {}, { wakeLock: {} }]) {
    const lock = createWakeLock({ nav, doc });
    lock.enable();
    assert.equal(lock.isActive(), false);
    lock.disable();
  }
  const rejecting = { wakeLock: { request: () => Promise.reject(new Error('NotAllowedError')) } };
  const lock = createWakeLock({ nav: rejecting, doc });
  lock.enable();
  await flush();
  assert.equal(lock.isActive(), false);
  const throwing = {
    wakeLock: {
      request() {
        throw new Error('TypeError');
      },
    },
  };
  createWakeLock({ nav: throwing, doc }).enable();
});

function makeAudio({ state = 'suspended', resumeWorks = true } = {}) {
  const contexts = [];
  class FakeAudioContext {
    constructor() {
      this.state = state;
      this.currentTime = 12;
      this.destination = {};
      this.oscillators = [];
      this.resumeCalls = 0;
      contexts.push(this);
    }
    resume() {
      this.resumeCalls++;
      if (!resumeWorks) return Promise.reject(new Error('NotAllowedError'));
      this.state = 'running';
      return Promise.resolve();
    }
    createOscillator() {
      const oscillator = {
        type: 'sine',
        frequency: { setValueAtTime(value) {
          oscillator.hz = value;
        } },
        connect() {},
        start(at) {
          oscillator.startAt = at;
        },
        stop(at) {
          oscillator.stopAt = at;
        },
      };
      this.oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      const param = { setValueAtTime() {}, linearRampToValueAtTime() {} };
      return { gain: param, connect() {} };
    }
  }
  return { win: { AudioContext: FakeAudioContext }, contexts };
}

test('sound never throws without an AudioContext', () => {
  for (const win of [undefined, {}]) {
    const sound = createSound({ win, nav: {} });
    sound.unlock();
    sound.beep('rest-end');
    assert.equal(sound.isUnlocked(), false);
  }
});

test('unlock creates the context once and resumes it when suspended', async () => {
  const { win, contexts } = makeAudio();
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].resumeCalls, 1);
  await flush();
  assert.equal(sound.isUnlocked(), true);
  sound.unlock();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].resumeCalls, 1);
});

test('unlock falls back to webkitAudioContext', () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  createSound({ win: { webkitAudioContext: win.AudioContext }, nav: {} }).unlock();
  assert.equal(contexts.length, 1);
});

test('unlock resumes an interrupted context', () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  contexts[0].state = 'interrupted';
  sound.unlock();
  assert.equal(contexts[0].resumeCalls, 1);
});

test('unlock sets the playback audio session before creating the context', () => {
  const { win, contexts } = makeAudio();
  let typeWhenCreated = null;
  const nav = { audioSession: { type: 'auto' } };
  const Base = win.AudioContext;
  win.AudioContext = class extends Base {
    constructor() {
      super();
      typeWhenCreated = nav.audioSession.type;
    }
  };
  createSound({ win, nav }).unlock();
  assert.equal(contexts.length, 1);
  assert.equal(typeWhenCreated, 'playback');
});

test('unlock works without the audio session API', () => {
  const { win, contexts } = makeAudio();
  createSound({ win, nav: {} }).unlock();
  createSound({ win, nav: undefined }).unlock();
  const throwing = {
    get audioSession() {
      throw new Error('SecurityError');
    },
  };
  createSound({ win, nav: throwing }).unlock();
  assert.equal(contexts.length, 3);
});

test('beep schedules oscillators on the context clock when running', () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  const sound = createSound({ win, nav: {} });
  sound.beep('rest-end');
  assert.equal(contexts.length, 0);
  sound.unlock();
  const context = contexts[0];
  sound.beep('rest-end');
  assert.equal(context.oscillators.length, 3);
  const [first, , last] = context.oscillators;
  assert.ok(first.startAt > context.currentTime);
  assert.ok(last.stopAt - first.startAt <= 1.1);
  assert.ok(first.hz < last.hz);
  for (const [kind, count] of [['go', 1], ['tick', 1], ['target', 2]]) {
    context.oscillators = [];
    sound.beep(kind);
    assert.equal(context.oscillators.length, count, kind);
  }
});

test('beep ignores unknown kinds', () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  sound.beep('fanfare');
  sound.beep('toString');
  assert.equal(contexts[0].oscillators.length, 0);
});

test('beep on a suspended context resumes it, then plays', async () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  const context = contexts[0];
  context.state = 'suspended';
  sound.beep('go');
  assert.equal(context.oscillators.length, 0);
  assert.equal(context.resumeCalls, 1);
  await flush();
  assert.equal(context.oscillators.length, 1);
});

test('beep stays silent when resume fails', async () => {
  const { win, contexts } = makeAudio({ resumeWorks: false });
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  await flush();
  sound.beep('rest-end');
  await flush();
  assert.equal(contexts[0].oscillators.length, 0);
  assert.equal(sound.isUnlocked(), false);
});

test('a tap resumes again even when an earlier resume never settles', async () => {
  const { win, contexts } = makeAudio();
  const Base = win.AudioContext;
  win.AudioContext = class extends Base {
    resume() {
      this.resumeCalls++;
      if (this.resumeCalls === 1) return new Promise(() => {});
      this.state = 'running';
      return Promise.resolve();
    }
  };
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  await flush();
  assert.equal(sound.isUnlocked(), false);
  sound.unlock();
  await flush();
  assert.equal(contexts[0].resumeCalls, 2);
  assert.equal(sound.isUnlocked(), true);
});

test('only the latest beep asked for while suspended is played', async () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  const sound = createSound({ win, nav: {} });
  sound.unlock();
  const context = contexts[0];
  context.state = 'suspended';
  sound.beep('rest-end');
  sound.beep('target');
  await flush();
  assert.equal(context.oscillators.length, 2);
});

test('a beep that could not be played in time is dropped, not played late', async () => {
  const { win, contexts } = makeAudio({ state: 'running' });
  const Base = win.AudioContext;
  let hang = true;
  win.AudioContext = class extends Base {
    resume() {
      this.resumeCalls++;
      if (hang) return new Promise(() => {});
      this.state = 'running';
      return Promise.resolve();
    }
  };
  let time = 1_000_000;
  const sound = createSound({ win, nav: {}, clock: () => time });
  sound.unlock();
  const context = contexts[0];

  // The rest ends while the context is interrupted and cannot be resumed without a tap.
  context.state = 'interrupted';
  sound.beep('rest-end');
  await flush();
  assert.equal(context.oscillators.length, 0);

  // The user taps ten seconds later: sound comes back, the stale signal does not.
  time += 10_000;
  hang = false;
  sound.unlock();
  await flush();
  assert.equal(sound.isUnlocked(), true);
  assert.equal(context.oscillators.length, 0);

  // A tap within the window still gets its beep.
  context.state = 'interrupted';
  hang = true;
  sound.beep('go');
  time += 800;
  hang = false;
  sound.unlock();
  await flush();
  assert.equal(context.oscillators.length, 1);
});
