// Device features for a session: keep the screen on, and the sound signals.
// Every browser API is optional here: when one is missing or fails, the app carries on without it.

import { renderWav, wavInfo } from './audio-track.js';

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

// --- Sound ---
//
// The signals of a rest or of a hold are played by one <audio> element, from a track built on
// the spot (audio-track.js): silence, with every signal at its instant. Why, on iPhone:
//  - a media element is not muted by the Ring/Silent switch, whereas Web Audio is (WebKit bug
//    252746), and Web Audio can stay silent once a home-screen app has been in the background
//    (WebKit bug 291892);
//  - a track that is already playing goes on when the phone is locked or another app is opened,
//    and the system shows it on the lock screen with its remaining time. Starting a sound from
//    the background is unreliable, so no sound is ever started by a timer: the whole track
//    starts in the tap that starts the rest or the hold;
//  - iOS lifts its "tap required" rule for an element once it has loaded a source during a
//    tap, so the same element is kept for the whole life of the page.
// Everything is optional: when a piece is missing or fails, the app carries on without sound.

// A signal whose instant passed longer ago than this is not played at all.
const LATE_CUE_MS = 250;
// How far the track may be from the clock before it is put back in step.
const DRIFT_SECONDS = 0.25;
// Pause between two attempts to restart a track that the system refuses to play.
const RETRY_MS = 1000;
const ARTWORK = [
  { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

export function createSound({ win = globalThis.window, nav = globalThis.navigator, clock = Date.now } = {}) {
  let element = null;
  // What should be heard: { key, cues: [{ at, kind }], title, subtitle }, `at` in ms since the epoch.
  let wanted = null;
  // What the element holds: { url, startedAt, seconds }.
  let track = null;
  let lastAttemptAt = -Infinity;
  let enabled = true;

  // "playback" is the session type of music players: audible with the switch on silent, and
  // allowed to go on in the background. A media element gets it by default; asking for it
  // explicitly costs nothing. It pauses music from another app: with the sound off (setEnabled)
  // no track is ever loaded and the page goes back to "auto", so that music plays on.
  function applySessionType(type) {
    try {
      const session = nav?.audioSession;
      if (session && session.type !== type) session.type = type;
    } catch {
      // Older iOS: the default of a media element already is what we want.
    }
  }

  function getElement() {
    if (element) return element;
    if (typeof win?.Audio !== 'function' || typeof win?.Blob !== 'function' || typeof win?.URL?.createObjectURL !== 'function') return null;
    element = new win.Audio();
    element.preload = 'auto';
    // Nothing left to hear: free the track, which also takes it off the lock screen.
    element.addEventListener('ended', () => {
      if (element.ended) stop();
    });
    return element;
  }

  function revoke(url) {
    try {
      win.URL.revokeObjectURL(url);
    } catch {
      // The page keeps a few megabytes until it is closed.
    }
  }

  // Resolves to null once the track plays, or to the name of the error that refused it.
  // After a refusal sync() tries again.
  function attemptPlay(now) {
    lastAttemptAt = now;
    const refusal = (error) => error?.name ?? 'Error';
    try {
      return Promise.resolve(element.play()).then(() => null, refusal);
    } catch (error) {
      return Promise.resolve(refusal(error));
    }
  }

  // Title and subtitle of the lock-screen card.
  function describe() {
    try {
      if (!nav?.mediaSession || typeof win?.MediaMetadata !== 'function') return;
      nav.mediaSession.metadata = new win.MediaMetadata({ title: wanted.title, artist: wanted.subtitle, album: 'Calisthénie', artwork: ARTWORK });
    } catch {
      // The card shows the page title instead.
    }
  }

  function unload() {
    if (!track) return;
    const { url } = track;
    track = null;
    try {
      element.pause();
      element.removeAttribute('src');
      element.load();
    } catch {
      // The element keeps a finished or paused track: nothing is heard.
    }
    revoke(url);
    try {
      if (nav?.mediaSession) nav.mediaSession.metadata = null;
    } catch {
      // Nothing to clear.
    }
  }

  // Builds the track of `wanted` from now to its last signal, and starts it.
  function start(now) {
    const cues = wanted.cues.filter(({ at }) => now - at <= LATE_CUE_MS).map(({ at, kind }) => ({ offsetMs: Math.max(0, at - now), kind }));
    if (cues.length === 0) {
      unload();
      return Promise.resolve(null);
    }
    const bytes = renderWav(cues);
    const url = win.URL.createObjectURL(new win.Blob([bytes], { type: 'audio/wav' }));
    const previous = track?.url ?? null;
    element.src = url;
    track = { url, startedAt: now, seconds: wavInfo(bytes).seconds };
    if (previous) revoke(previous);
    describe();
    return attemptPlay(now);
  }

  // Plays the signals of `spec` at their instants. Call it during a tap. Asking again for what is
  // already playing (same key) changes nothing, so a view can call it every time it is drawn.
  // Never throws. The promise it returns says what happened, for the sound test of the settings:
  // null when the track plays, otherwise what refused it ('unsupported', or an error name such
  // as NotAllowedError; 'disabled' when the user turned the sound off). Without sound the visual
  // signal remains.
  function play(spec) {
    if (!enabled) return Promise.resolve('disabled');
    try {
      if (wanted?.key === spec.key) {
        sync();
        return Promise.resolve(null);
      }
      wanted = { key: spec.key, cues: spec.cues.map(({ at, kind }) => ({ at, kind })), title: spec.title ?? '', subtitle: spec.subtitle ?? '' };
      applySessionType('playback');
      return getElement() ? start(clock()) : Promise.resolve('unsupported');
    } catch (error) {
      return Promise.resolve(error?.name ?? 'Error');
    }
  }

  // Keeps the track in step with the clock, which is the reference: restarts a track that was
  // paused (a call, the lock-screen button) and corrects a late start. Timed views call it on
  // every refresh. Past the end of the track there is nothing to do: no signal ever comes late.
  function sync() {
    try {
      if (!wanted || !track) return;
      const now = clock();
      const position = (now - track.startedAt) / 1000;
      if (position >= track.seconds) return;
      if (element.paused) {
        if (now - lastAttemptAt < RETRY_MS) return;
        element.currentTime = position;
        attemptPlay(now);
      } else if (!element.seeking && element.readyState >= 2 && Math.abs(element.currentTime - position) > DRIFT_SECONDS) {
        element.currentTime = position;
      }
    } catch {
      // The next refresh tries again.
    }
  }

  function stop() {
    wanted = null;
    try {
      unload();
    } catch {
      // Nothing is playing.
    }
  }

  // The user's choice. Turning the sound off stops what is playing at once.
  function setEnabled(on) {
    if (on === enabled) return;
    enabled = on;
    if (on) return;
    stop();
    applySessionType('auto');
  }

  return { play, sync, stop, setEnabled };
}
