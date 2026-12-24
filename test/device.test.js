import test from 'node:test';
import assert from 'node:assert/strict';

import { wavInfo } from '../app/js/audio-track.js';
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

// --- Sound ---

const NOW = 1_800_000_000_000;

// A page with a media element, blobs and a clock the test moves by hand.
function makeSoundEnv() {
  const elements = [];
  const blobs = new Map();
  const revoked = [];
  let counter = 0;
  let now = NOW;

  class FakeAudio {
    constructor() {
      this.listeners = new Map();
      this.paused = true;
      this.ended = false;
      this.seeking = false;
      this.readyState = 0;
      this.currentTime = 0;
      this.src = '';
      this.calls = [];
      this.playMode = 'ok';
      elements.push(this);
    }
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    }
    play() {
      this.calls.push('play');
      if (this.playMode === 'throw') throw Object.assign(new Error('no decoder'), { name: 'NotSupportedError' });
      if (this.playMode === 'reject') return Promise.reject(Object.assign(new Error('no tap'), { name: 'NotAllowedError' }));
      this.paused = false;
      this.ended = false;
      this.readyState = 4;
      return Promise.resolve();
    }
    pause() {
      this.calls.push('pause');
      this.paused = true;
    }
    load() {
      this.calls.push('load');
    }
    removeAttribute(name) {
      if (name === 'src') this.src = '';
    }
    // The track reached its end, as the browser reports it.
    finish() {
      this.paused = true;
      this.ended = true;
      this.listeners.get('ended')?.();
    }
    count(call) {
      return this.calls.filter((entry) => entry === call).length;
    }
  }

  const win = {
    Audio: FakeAudio,
    Blob: class {
      constructor(parts, options) {
        this.bytes = parts[0];
        this.type = options?.type;
      }
    },
    URL: {
      createObjectURL(blob) {
        counter += 1;
        const url = `blob:test/${counter}`;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL(url) {
        revoked.push(url);
        blobs.delete(url);
      },
    },
    MediaMetadata: class {
      constructor(init) {
        Object.assign(this, init);
      }
    },
  };
  const nav = { audioSession: { type: 'auto' }, mediaSession: { metadata: null } };
  return {
    win,
    nav,
    elements,
    blobs,
    revoked,
    clock: () => now,
    advance(ms) {
      now += ms;
    },
    // Seconds into the loaded track at which the first signal starts, and the track length.
    loaded() {
      const element = elements[0];
      const blob = blobs.get(element.src);
      if (!blob) return null;
      const view = new DataView(blob.bytes.buffer);
      const { sampleRate, sampleCount, seconds } = wavInfo(blob.bytes);
      let first = -1;
      for (let i = 0; i < sampleCount && first < 0; i += 1) if (view.getInt16(44 + i * 2, true) !== 0) first = i;
      return { type: blob.type, seconds, firstSignalAt: first < 0 ? null : first / sampleRate };
    },
  };
}

const restSpec = (seconds, key = 'rest:1') => ({
  key,
  cues: [{ at: NOW + seconds * 1000, kind: 'rest-end' }],
  title: 'Repos',
  subtitle: 'Ensuite : Dips, cible 5 reps',
});

test('sound never throws when the page has no media element, no blobs or nothing at all', () => {
  const spec = restSpec(90);
  for (const env of [{}, { win: {}, nav: {} }, { win: { Audio: class {} }, nav: undefined }, { win: null, nav: null }]) {
    const sound = createSound(env);
    sound.play(spec);
    sound.sync();
    sound.stop();
  }
});

test('play loads one track for the whole rest, with the signal at its end, and starts it', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  assert.equal(env.elements.length, 1);
  const [element] = env.elements;
  assert.deepEqual(element.calls, ['play']);
  const track = env.loaded();
  assert.equal(track.type, 'audio/wav');
  assert.ok(Math.abs(track.firstSignalAt - 90) < 0.001, `signal at ${track.firstSignalAt} s`);
  assert.ok(track.seconds > 91 && track.seconds < 91.5, `${track.seconds} s`);
});

test('the track starts from now: a rest resumed half way has half the silence', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  env.advance(60_000);
  sound.play(restSpec(90));
  assert.ok(Math.abs(env.loaded().firstSignalAt - 30) < 0.001);
});

test('asking again for the same key neither reloads nor restarts the track', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const url = env.elements[0].src;
  env.advance(2000);
  env.elements[0].currentTime = 2;
  sound.play(restSpec(90));
  assert.equal(env.elements[0].src, url);
  assert.deepEqual(env.elements[0].calls, ['play']);
});

test('a new key replaces the track on the same element and frees the old one', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const first = env.elements[0].src;
  env.advance(80_000);
  sound.play(restSpec(120, 'rest:2'));
  assert.equal(env.elements.length, 1, 'the element is kept: iOS lifts its tap rule per element');
  assert.notEqual(env.elements[0].src, first);
  assert.deepEqual(env.revoked, [first]);
  assert.ok(Math.abs(env.loaded().firstSignalAt - 40) < 0.001, 'the end moved 30 s later');
  assert.equal(env.elements[0].count('play'), 2);
});

test('the lock-screen card gets the title and the next set, and loses them on stop', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const { metadata } = env.nav.mediaSession;
  assert.equal(metadata.title, 'Repos');
  assert.equal(metadata.artist, 'Ensuite : Dips, cible 5 reps');
  assert.equal(metadata.album, 'Calisthénie');
  assert.ok(metadata.artwork.every((image) => /^icons\/icon-\d+\.png$/.test(image.src)), 'relative paths');
  sound.stop();
  assert.equal(env.nav.mediaSession.metadata, null);
});

test('the audio session is set to playback, the type that ignores the silent switch', () => {
  const env = makeSoundEnv();
  createSound(env).play(restSpec(90));
  assert.equal(env.nav.audioSession.type, 'playback');
  // A read-only or missing audio session changes nothing else.
  const frozen = makeSoundEnv();
  frozen.nav.audioSession = Object.freeze({ type: 'auto' });
  createSound(frozen).play(restSpec(90));
  assert.equal(frozen.elements[0].count('play'), 1);
  const without = makeSoundEnv();
  delete without.nav.audioSession;
  createSound(without).play(restSpec(90));
  assert.equal(without.elements[0].count('play'), 1);
});

test('stop pauses, unloads and frees the track', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const url = env.elements[0].src;
  sound.stop();
  assert.deepEqual(env.elements[0].calls, ['play', 'pause', 'load']);
  assert.equal(env.elements[0].src, '');
  assert.deepEqual(env.revoked, [url]);
  sound.stop();
  sound.sync();
  assert.deepEqual(env.elements[0].calls, ['play', 'pause', 'load'], 'nothing more once stopped');
});

test('after a stop the same key can be played again', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  sound.stop();
  env.advance(10_000);
  sound.play(restSpec(90));
  assert.equal(env.elements[0].count('play'), 2);
  assert.ok(Math.abs(env.loaded().firstSignalAt - 80) < 0.001);
});

test('sync restarts a paused track at the position the clock gives', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const [element] = env.elements;
  env.advance(40_000);
  element.paused = true; // paused from the lock screen, or by a call
  element.currentTime = 12;
  sound.sync();
  assert.equal(element.currentTime, 40);
  assert.equal(element.count('play'), 2);
});

test('sync puts a drifting track back in step, and leaves a track in step alone', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const [element] = env.elements;
  env.advance(20_000);
  element.currentTime = 19.9;
  sound.sync();
  assert.equal(element.currentTime, 19.9, 'within tolerance');
  element.currentTime = 19.2; // the audio started late
  sound.sync();
  assert.equal(element.currentTime, 20);
  element.currentTime = 5;
  element.seeking = true;
  sound.sync();
  assert.equal(element.currentTime, 5, 'never while a seek is under way');
  element.seeking = false;
  element.readyState = 1;
  sound.sync();
  assert.equal(element.currentTime, 5, 'nor before the track can play');
  assert.equal(element.count('play'), 1);
});

test('a refused start is tried again, at most once a second', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(1)); // creates the element
  sound.stop();
  const [element] = env.elements;
  element.calls.length = 0;
  element.playMode = 'reject';
  sound.play(restSpec(90, 'rest:2'));
  assert.equal(element.count('play'), 1);
  for (let i = 0; i < 3; i += 1) {
    env.advance(250);
    sound.sync();
  }
  assert.equal(element.count('play'), 1, 'not on every refresh');
  env.advance(250);
  element.playMode = 'ok';
  sound.sync();
  assert.equal(element.count('play'), 2);
  assert.equal(element.currentTime, 1);
  assert.equal(element.paused, false);
});

test('a play() that throws is swallowed and tried again later', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(1));
  sound.stop();
  const [element] = env.elements;
  element.playMode = 'throw';
  sound.play(restSpec(90, 'rest:2'));
  env.advance(1000);
  element.playMode = 'ok';
  sound.sync();
  assert.equal(element.paused, false);
});

test('play says what happened: null when the track plays, otherwise what refused it', async () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  assert.equal(await sound.play(restSpec(90)), null);
  assert.equal(await sound.play(restSpec(90)), null, 'already playing');
  const [element] = env.elements;
  element.playMode = 'reject';
  assert.equal(await sound.play(restSpec(90, 'rest:2')), 'NotAllowedError');
  element.playMode = 'throw';
  assert.equal(await sound.play(restSpec(90, 'rest:3')), 'NotSupportedError');
  element.playMode = 'ok';
  assert.equal(await sound.play({ key: 'rest:4', cues: [], title: '', subtitle: '' }), null, 'nothing to play is not a refusal');
  assert.equal(await createSound({ win: {}, nav: {}, clock: env.clock }).play(restSpec(90)), 'unsupported');
  assert.equal(await createSound({ win: undefined, nav: undefined }).play(restSpec(90)), 'unsupported');
  const broken = { ...env.win, Blob: class { constructor() { throw new TypeError('no blobs'); } } };
  assert.equal(await createSound({ win: broken, nav: env.nav, clock: env.clock }).play(restSpec(90)), 'TypeError');
});

test('no signal ever comes late: past the end of the track nothing is restarted', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const [element] = env.elements;
  element.paused = true; // the app was suspended, the audio with it
  env.advance(200_000);
  sound.sync();
  assert.equal(element.count('play'), 1);
});

test('a signal whose instant has passed is left out; with none left nothing is loaded', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  const hold = { key: 'hold:1', title: 'Gainage à la barre', cues: [
    { at: NOW - 5000, kind: 'tick' },
    { at: NOW - 100, kind: 'go' },
    { at: NOW + 12_000, kind: 'target' },
  ] };
  sound.play(hold);
  const track = env.loaded();
  assert.ok(track.firstSignalAt < 0.01, 'the go, 100 ms late, is played at once');
  assert.ok(track.seconds > 12 && track.seconds < 13);

  const late = makeSoundEnv();
  const lateSound = createSound(late);
  lateSound.play({ key: 'hold:2', cues: [{ at: NOW - 2000, kind: 'go' }] });
  assert.equal(late.elements[0].calls.length, 0);
  assert.equal(late.loaded(), null);
});

test('with every signal in the past, what was playing is stopped', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  sound.play({ key: 'hold:1', cues: [{ at: NOW - 2000, kind: 'go' }] });
  assert.deepEqual(env.elements[0].calls, ['play', 'pause', 'load']);
});

test('when the track ends it is unloaded, which takes it off the lock screen', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  const [element] = env.elements;
  const url = element.src;
  env.advance(91_400);
  element.finish();
  assert.equal(element.src, '');
  assert.deepEqual(env.revoked, [url]);
  assert.equal(env.nav.mediaSession.metadata, null);
  // The view may ask again for the finished phase: nothing is left to play.
  sound.play(restSpec(90));
  assert.equal(element.count('play'), 1);
});

test('an end event of the track that was just replaced is ignored', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  sound.play(restSpec(120, 'rest:2'));
  const [element] = env.elements;
  const url = element.src;
  element.listeners.get('ended')(); // late event; element.ended is false for the new track
  assert.equal(element.src, url);
  assert.equal(element.paused, false);
});

test('the specification given to play is not kept by reference', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  const spec = restSpec(90);
  sound.play(spec);
  spec.cues[0].at = NOW; // the caller reuses its object
  spec.key = 'other';
  sound.stop();
  sound.play(restSpec(90));
  assert.ok(Math.abs(env.loaded().firstSignalAt - 90) < 0.001);
});

test('with the sound off nothing is loaded, so the music of another app plays on', async () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.setEnabled(false);
  assert.equal(await sound.play(restSpec(90)), 'disabled');
  sound.sync();
  assert.equal(env.elements.length, 0);
  assert.equal(env.nav.audioSession.type, 'auto');
  assert.equal(env.nav.mediaSession.metadata, null);
});

test('turning the sound off mid-rest stops the track, and back on it resumes in step', () => {
  const env = makeSoundEnv();
  const sound = createSound(env);
  sound.play(restSpec(90));
  sound.setEnabled(false);
  assert.deepEqual(env.elements[0].calls, ['play', 'pause', 'load']);
  assert.equal(env.nav.audioSession.type, 'auto');
  env.advance(30_000);
  sound.sync();
  assert.equal(env.elements[0].count('play'), 1, 'nothing restarts it');
  sound.setEnabled(true);
  sound.play(restSpec(90));
  assert.equal(env.elements[0].count('play'), 2);
  assert.equal(env.nav.audioSession.type, 'playback');
  assert.ok(Math.abs(env.loaded().firstSignalAt - 60) < 0.001);
});
