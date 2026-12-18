// Time helpers for rests and holds.
// iOS suspends JavaScript in the background, so no duration is ever counted by a timer:
// it is always recomputed from stored timestamps and the current clock.

// Accepts an ISO string, a millisecond number or a Date.
function toMs(time) {
  if (time instanceof Date) return time.getTime();
  if (typeof time === 'number') return time;
  return Date.parse(time);
}

export function remainingSeconds(endsAt, now = Date.now()) {
  const ms = toMs(endsAt) - toMs(now);
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}

export function overtimeSeconds(endsAt, now = Date.now()) {
  const ms = toMs(now) - toMs(endsAt);
  return ms > 0 ? Math.floor(ms / 1000) : 0;
}

export function isOver(endsAt, now = Date.now()) {
  return toMs(now) >= toMs(endsAt);
}

export function elapsedSeconds(startedAt, now = Date.now()) {
  const ms = toMs(now) - toMs(startedAt);
  return ms > 0 ? Math.floor(ms / 1000) : 0;
}

export function formatClock(totalSeconds) {
  const total = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// Calls onTick now, on an interval, and whenever the page comes back to the foreground.
// The interval only triggers redraws: iOS pauses it in the background.
export function createTicker(onTick, { intervalMs = 250, doc = globalThis.document, win = globalThis.window } = {}) {
  const onVisibility = () => {
    if (doc.visibilityState === 'visible') onTick();
  };
  const onPageShow = () => onTick();

  let intervalId = setInterval(onTick, intervalMs);
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pageshow', onPageShow);
  onTick();

  function stop() {
    if (intervalId === null) return;
    clearInterval(intervalId);
    intervalId = null;
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pageshow', onPageShow);
  }

  return { stop };
}
