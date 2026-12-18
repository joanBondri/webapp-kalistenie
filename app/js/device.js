// Device features for a session: keep the screen on, and the end-of-rest sound.
// Every browser API is optional here: when one is missing or fails, the app carries on without it.

// Screen Wake Lock works in home-screen web apps since iOS 18.4 (WebKit bug 254545).
// The system releases the lock whenever the page is hidden, so it is requested again on return.
export function createWakeLock({ nav = globalThis.navigator, doc = globalThis.document } = {}) {
  let wanted = false;
  let pending = false;
  let sentinel = null;

  const isVisible = () => doc?.visibilityState !== 'hidden';

  function request() {
    if (!wanted || pending || sentinel || !isVisible()) return;
    if (typeof nav?.wakeLock?.request !== 'function') return;
    pending = true;
    let promise;
    try {
      promise = Promise.resolve(nav.wakeLock.request('screen'));
    } catch {
      pending = false;
      return;
    }
    promise.then(
      (lock) => {
        pending = false;
        if (!lock) return;
        // disable() was called while the request was pending.
        if (!wanted) {
          release(lock);
          return;
        }
        sentinel = lock;
        try {
          lock.addEventListener('release', () => {
            if (sentinel !== lock) return;
            sentinel = null;
            request();
          });
        } catch {
          // Without the event the lock is still requested again on the next return to the foreground.
        }
      },
      () => {
        pending = false;
      },
    );
  }

  const onVisibilityChange = () => {
    if (doc.visibilityState === 'visible') request();
  };

  function enable() {
    if (!wanted) {
      wanted = true;
      try {
        doc?.addEventListener('visibilitychange', onVisibilityChange);
      } catch {
        // No foreground event: the first lock still holds until the page is hidden.
      }
    }
    request();
  }

  function disable() {
    if (!wanted) return;
    wanted = false;
    try {
      doc?.removeEventListener('visibilitychange', onVisibilityChange);
    } catch {
      // Nothing to undo.
    }
    const lock = sentinel;
    sentinel = null;
    if (lock) release(lock);
  }

  function isActive() {
    return sentinel !== null && sentinel.released !== true;
  }

  return { enable, disable, isActive };
}

function release(lock) {
  try {
    Promise.resolve(lock.release()).catch(() => {});
  } catch {
    // Already released.
  }
}

// [start offset s, frequency Hz, duration s]. Phone speakers render 1-2 kHz best, so tones stay there.
const PATTERNS = {
  'rest-end': [
    [0, 880, 0.22],
    [0.32, 1175, 0.22],
    [0.64, 1568, 0.36],
  ],
  go: [[0, 1046, 0.4]],
  tick: [[0, 880, 0.08]],
  target: [
    [0, 1318, 0.12],
    [0.18, 1318, 0.12],
  ],
};

const PEAK_GAIN = 0.5;
const ATTACK = 0.005;
const RELEASE = 0.02;
const START_DELAY = 0.02;

// A beep asked for while the context is not running is played only if the context comes back
// quickly: an end-of-rest signal that sounds long after the rest ended would be misleading.
const QUEUE_WINDOW_MS = 1500;

export function createSound({ win = globalThis.window, nav = globalThis.navigator, clock = Date.now } = {}) {
  let context = null;
  let queued = null;

  // Web Audio follows the silent switch by default (session type "ambient"). WebKit's fix is the
  // "playback" session type (WebKit bug 237322; navigator.audioSession since Safari 16.4).
  // Set before the context is created or resumed, and checked again on every tap.
  // "playback" is exclusive: it would pause music from another app, which this user does not play.
  function applySessionType() {
    try {
      const session = nav?.audioSession;
      if (session && session.type !== 'playback') session.type = 'playback';
    } catch {
      // Older iOS: the sound obeys the silent switch, the visual signal remains.
    }
  }

  function playQueued() {
    if (!queued || context.state !== 'running') return;
    const { kind, at } = queued;
    queued = null;
    if (clock() - at <= QUEUE_WINDOW_MS) play(kind);
  }

  // After the phone is locked or the app is backgrounded, iOS leaves the context "suspended"
  // or "interrupted" (non-standard state); resume() from a tap is what brings it back.
  // A resume() can also stay pending forever (WebKit bugs 281566 and 291892), so every call
  // starts a new attempt instead of waiting on an earlier one.
  function resume() {
    try {
      Promise.resolve(context.resume()).then(playQueued, () => {});
    } catch {
      // The next tap tries again.
    }
  }

  function unlock() {
    try {
      applySessionType();
      if (!context || context.state === 'closed') {
        const AudioContextClass = win?.AudioContext ?? win?.webkitAudioContext;
        if (!AudioContextClass) return;
        context = new AudioContextClass();
      }
      if (context.state !== 'running') resume();
    } catch {
      // No sound on this device: the visual signal remains.
    }
  }

  function play(kind) {
    const pattern = PATTERNS[kind];
    try {
      const base = context.currentTime + START_DELAY;
      for (const [offset, frequency, duration] of pattern) {
        tone(context, base + offset, frequency, duration);
      }
    } catch {
      // A failed beep must never break the session screen.
    }
  }

  function beep(kind) {
    if (!context || !Object.hasOwn(PATTERNS, kind)) return;
    if (context.state === 'running') {
      queued = null;
      play(kind);
      return;
    }
    queued = { kind, at: clock() };
    resume();
  }

  function isUnlocked() {
    return context !== null && context.state === 'running';
  }

  return { unlock, beep, isUnlocked };
}

function tone(context, start, frequency, duration) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'square';
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(PEAK_GAIN, start + ATTACK);
  gain.gain.setValueAtTime(PEAK_GAIN, start + duration - RELEASE);
  gain.gain.linearRampToValueAtTime(0, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.01);
}
