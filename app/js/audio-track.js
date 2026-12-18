// The sound of a timed phase (a rest, a hold) as one audio track: silence, with each signal
// placed at its instant. A media element playing that track keeps time by itself, so the
// signals come on time whatever the page's timers do, and the system can show the track's
// remaining time on the lock screen. Pure functions: no DOM, no clock.

// 11.025 kHz mono, 16 bits: 22 kB per second (2 MB for a 90 s rest), and room for the third
// harmonic of every note, which is what makes a beep carry outdoors.
export const SAMPLE_RATE = 11025;
const BYTES_PER_SAMPLE = 2;
const HEADER_BYTES = 44;

// [start offset s, frequency Hz, duration s]. Phone speakers render 1-2 kHz best, so tones stay there.
export const PATTERNS = {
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

const PEAK = 0.9;
const ATTACK_SECONDS = 0.005;
const RELEASE_SECONDS = 0.02;
// Silence kept after the last signal, so that the end of the track never clips it.
const TAIL_SECONDS = 0.3;

export function patternSeconds(kind) {
  return Math.max(...PATTERNS[kind].map(([offset, , duration]) => offset + duration));
}

// Length of the track that holds these cues ({ offsetMs, kind }, offsets from the start of the track).
export function trackSeconds(cues) {
  const end = Math.max(0, ...cues.map(({ offsetMs, kind }) => offsetMs / 1000 + patternSeconds(kind)));
  return end + TAIL_SECONDS;
}

// One note as 16-bit samples: a square wave limited to the harmonics the sample rate can carry
// (a plain square would alias into a harsh buzz), faded in and out to avoid clicks.
function noteSamples(sampleRate, frequency, duration) {
  const count = Math.round(duration * sampleRate);
  const harmonics = [];
  for (let k = 1; k * frequency < sampleRate * 0.45; k += 2) harmonics.push(k);
  const wave = new Float64Array(count);
  let peak = 0;
  for (let i = 0; i < count; i += 1) {
    const phase = (2 * Math.PI * frequency * i) / sampleRate;
    let value = 0;
    for (const k of harmonics) value += Math.sin(k * phase) / k;
    wave[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  const samples = new Int16Array(count);
  if (peak === 0) return samples;
  const attack = Math.max(1, Math.round(ATTACK_SECONDS * sampleRate));
  const release = Math.max(1, Math.round(RELEASE_SECONDS * sampleRate));
  for (let i = 0; i < count; i += 1) {
    const envelope = Math.min(1, i / attack, (count - 1 - i) / release);
    samples[i] = Math.round((wave[i] / peak) * envelope * PEAK * 32767);
  }
  return samples;
}

// A complete WAV file (PCM 16 bits, mono) as bytes. Cues that start before the track are left out.
export function renderWav(cues, { sampleRate = SAMPLE_RATE } = {}) {
  const kept = cues.filter(({ offsetMs, kind }) => offsetMs >= 0 && Object.hasOwn(PATTERNS, kind));
  const sampleCount = Math.ceil(trackSeconds(kept) * sampleRate);
  const dataBytes = sampleCount * BYTES_PER_SAMPLE;
  const bytes = new Uint8Array(HEADER_BYTES + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true); // size of the format block
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * BYTES_PER_SAMPLE, true);
  view.setUint16(32, BYTES_PER_SAMPLE, true);
  view.setUint16(34, 8 * BYTES_PER_SAMPLE, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);

  // The rest of the data stays at zero (silence); samples are little-endian, as WAV requires.
  for (const { offsetMs, kind } of kept) {
    for (const [offset, frequency, duration] of PATTERNS[kind]) {
      const note = noteSamples(sampleRate, frequency, duration);
      const first = Math.round((offsetMs / 1000 + offset) * sampleRate);
      for (let i = 0; i < note.length && first + i < sampleCount; i += 1) {
        view.setInt16(HEADER_BYTES + (first + i) * BYTES_PER_SAMPLE, note[i], true);
      }
    }
  }
  return bytes;
}

// Reads back what renderWav wrote; used by the tests and to know a track's length.
export function wavInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = view.getUint32(24, true);
  const dataBytes = view.getUint32(40, true);
  return { sampleRate, sampleCount: dataBytes / BYTES_PER_SAMPLE, seconds: dataBytes / BYTES_PER_SAMPLE / sampleRate };
}
