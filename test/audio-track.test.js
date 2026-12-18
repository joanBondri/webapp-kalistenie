import test from 'node:test';
import assert from 'node:assert/strict';

import { PATTERNS, SAMPLE_RATE, patternSeconds, renderWav, trackSeconds, wavInfo } from '../app/js/audio-track.js';

const text = (bytes, from, length) => String.fromCharCode(...bytes.subarray(from, from + length));

function samplesOf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { sampleCount } = wavInfo(bytes);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) samples[i] = view.getInt16(44 + i * 2, true);
  return samples;
}

// Loudest sample between two instants, in seconds.
function peakBetween(samples, from, to) {
  let peak = 0;
  for (let i = Math.round(from * SAMPLE_RATE); i < Math.round(to * SAMPLE_RATE) && i < samples.length; i += 1) {
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  return peak;
}

test('the file is a mono 16-bit PCM WAV whose sizes match its content', () => {
  const bytes = renderWav([{ offsetMs: 2000, kind: 'tick' }]);
  const view = new DataView(bytes.buffer);
  assert.equal(text(bytes, 0, 4), 'RIFF');
  assert.equal(text(bytes, 8, 8), 'WAVEfmt ');
  assert.equal(text(bytes, 36, 4), 'data');
  assert.equal(view.getUint32(4, true), bytes.length - 8, 'RIFF size');
  assert.equal(view.getUint32(16, true), 16, 'format block size');
  assert.equal(view.getUint16(20, true), 1, 'PCM');
  assert.equal(view.getUint16(22, true), 1, 'mono');
  assert.equal(view.getUint32(24, true), SAMPLE_RATE);
  assert.equal(view.getUint32(28, true), SAMPLE_RATE * 2, 'bytes per second');
  assert.equal(view.getUint16(32, true), 2, 'bytes per sample');
  assert.equal(view.getUint16(34, true), 16, 'bits per sample');
  assert.equal(view.getUint32(40, true), bytes.length - 44, 'data size');
});

test('a rest track is silent until the end of the rest, then gives the signal', () => {
  const bytes = renderWav([{ offsetMs: 90_000, kind: 'rest-end' }]);
  const samples = samplesOf(bytes);
  assert.equal(peakBetween(samples, 0, 90), 0, 'silence during the rest');
  assert.ok(peakBetween(samples, 90, 90.2) > 20_000, 'first note right at the end of the rest');
  assert.ok(peakBetween(samples, 90.64, 91) > 20_000, 'last note');
  assert.equal(peakBetween(samples, 91.01, 92), 0, 'silence after the signal');
  const { seconds } = wavInfo(bytes);
  assert.ok(seconds > 91 && seconds < 91.5, `about 91 s, got ${seconds}`);
  assert.equal(seconds, Math.ceil(trackSeconds([{ offsetMs: 90_000, kind: 'rest-end' }]) * SAMPLE_RATE) / SAMPLE_RATE);
});

test('notes are loud but never clip, and have the pitch asked for', () => {
  for (const kind of Object.keys(PATTERNS)) {
    const samples = samplesOf(renderWav([{ offsetMs: 0, kind }]));
    const peak = peakBetween(samples, 0, patternSeconds(kind));
    assert.ok(peak > 0.85 * 32767 && peak <= 0.9 * 32767 + 1, `${kind}: peak ${peak}`);
  }
  // 880 Hz for 0.08 s: about 70 periods, two zero crossings each.
  const tick = samplesOf(renderWav([{ offsetMs: 0, kind: 'tick' }]));
  let crossings = 0;
  for (let i = 1; i < 0.08 * SAMPLE_RATE; i += 1) {
    if ((tick[i - 1] < 0 && tick[i] >= 0) || (tick[i - 1] >= 0 && tick[i] < 0)) crossings += 1;
  }
  assert.ok(Math.abs(crossings - 2 * 880 * 0.08) <= 4, `${crossings} crossings`);
});

test('a note starts and ends at zero, without a click', () => {
  const samples = samplesOf(renderWav([{ offsetMs: 500, kind: 'go' }]));
  const first = Math.round(0.5 * SAMPLE_RATE);
  const last = first + Math.round(0.4 * SAMPLE_RATE) - 1;
  assert.ok(Math.abs(samples[first]) < 500, `start ${samples[first]}`);
  assert.ok(Math.abs(samples[last]) < 500, `end ${samples[last]}`);
});

test('a hold track places the ticks, the go and the target', () => {
  const cues = [
    { offsetMs: 7000, kind: 'tick' },
    { offsetMs: 8000, kind: 'tick' },
    { offsetMs: 9000, kind: 'tick' },
    { offsetMs: 10_000, kind: 'go' },
    { offsetMs: 22_000, kind: 'target' },
  ];
  const samples = samplesOf(renderWav(cues));
  assert.equal(peakBetween(samples, 0, 6.99), 0);
  for (const at of [7, 8, 9, 10, 22]) assert.ok(peakBetween(samples, at, at + 0.08) > 20_000, `signal at ${at} s`);
  assert.equal(peakBetween(samples, 7.1, 7.99), 0, 'silence between two ticks');
  assert.equal(peakBetween(samples, 10.45, 21.99), 0, 'silence during the hold');
});

test('cues before the start of the track and unknown signals are left out', () => {
  const bytes = renderWav([
    { offsetMs: -500, kind: 'rest-end' },
    { offsetMs: 1000, kind: 'nope' },
    { offsetMs: 1000, kind: 'tick' },
  ]);
  const samples = samplesOf(bytes);
  assert.equal(peakBetween(samples, 0, 0.99), 0);
  assert.ok(peakBetween(samples, 1, 1.08) > 20_000);
  assert.ok(wavInfo(bytes).seconds < 1.5);
});

test('with no cue the track is a short silence', () => {
  const bytes = renderWav([]);
  assert.equal(peakBetween(samplesOf(bytes), 0, 10), 0);
  assert.ok(wavInfo(bytes).seconds > 0.2 && wavInfo(bytes).seconds < 0.5);
});
