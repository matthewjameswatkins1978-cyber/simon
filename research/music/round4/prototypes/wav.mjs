// SIMON-MUSIC-004 — deterministic offline retro-synth renderer (WAV bytes).
// Zero node imports: returns Uint8Array bytes + measured stats; demo scripts
// write them to disk. Tuning is explicit per event; envelope times are exact
// rational units converted to seconds only at this render boundary.
import {
  C, rToNumber, checkFinite, assertEventList,
} from './common.mjs';
import { envelopeValueSeconds } from './articulation.mjs';
import { validateInstrument } from './tracker.mjs';

const TWO_PI = Math.PI * 2;
const MAX_SECONDS = 30;

function hash32(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i++) view[offset + i] = text.charCodeAt(i);
}

function noiseAt(seed, i) {
  let x = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  return (x / 4294967295) * 2 - 1;
}

function waveSample(wave, cycle, duty) {
  switch (wave) {
    case 'sine': return Math.sin(TWO_PI * cycle);
    case 'triangle': return 4 * Math.abs(cycle - 0.5) - 1;
    case 'saw': return 2 * cycle - 1;
    case 'square': return cycle < duty ? 1 : -1;
    case 'pulse': return cycle < duty ? 1 : -1;
    default: return 0;
  }
}

export function renderEventsWav(eventsRaw, options) {
  if (!options || typeof options !== 'object') throw new TypeError('render options with instruments and secondsPerUnit required');
  const sampleRate = options.sampleRate === undefined ? 22050 : checkFinite(options.sampleRate, 'sampleRate');
  if (!Number.isSafeInteger(sampleRate) || sampleRate < 1000 || sampleRate > 192000) {
    throw new RangeError('sampleRate must be an integer in [1000, 192000]');
  }
  const secondsPerUnit = checkFinite(options.secondsPerUnit, 'secondsPerUnit');
  if (!(secondsPerUnit > 0)) throw new RangeError('secondsPerUnit must be positive');
  if (!Array.isArray(options.instruments) || options.instruments.length === 0) {
    throw new RangeError('render instruments list required');
  }
  const instruments = new Map();
  for (const raw of options.instruments) {
    const inst = validateInstrument(raw);
    if (instruments.has(inst.id)) throw new RangeError(`duplicate render instrument '${inst.id}'`);
    instruments.set(inst.id, inst);
  }
  const events = assertEventList(eventsRaw, 'events', 4096);
  let maxEndSeconds = 0;
  const scheduled = [];
  for (const e of events) {
    if (e.instrument === null) throw new RangeError(`event on track '${e.track}' has no instrument for rendering`);
    if (e.tuning === null) throw new RangeError(`event on track '${e.track}' has no explicit tuning for rendering`);
    const inst = instruments.get(e.instrument);
    if (!inst) throw new RangeError(`event references unknown instrument '${e.instrument}'`);
    const onsetSec = rToNumber(e.onset) * secondsPerUnit;
    const gateSec = rToNumber(e.gate) * secondsPerUnit;
    const releaseSec = rToNumber(inst.envelope.release) * secondsPerUnit;
    const endSec = onsetSec + gateSec + releaseSec;
    if (endSec > MAX_SECONDS) throw new RangeError(`render exceeds ${MAX_SECONDS}s bound (${endSec.toFixed(3)}s)`);
    maxEndSeconds = Math.max(maxEndSeconds, endSec);
    scheduled.push({ e, inst, onsetSec, gateSec, endSec });
  }
  const samples = Math.max(1, Math.ceil(maxEndSeconds * sampleRate));
  const mix = new Float64Array(samples);
  for (const { e, inst, onsetSec, gateSec } of scheduled) {
    const start = Math.max(0, Math.floor(onsetSec * sampleRate));
    const end = Math.min(samples, Math.ceil((onsetSec + gateSec + rToNumber(inst.envelope.release) * secondsPerUnit) * sampleRate));
    const cents = C.centsOf(e.step, e.tuning);
    const freq = inst.refHz * Math.pow(2, cents / 1200);
    const seed = hash32(`${e.track}|${e.onset.n}/${e.onset.d}|${e.step}|${e.instrument}`);
    for (let k = start; k < end; k++) {
      const tSec = k / sampleRate - onsetSec;
      if (tSec < 0) continue;
      const env = envelopeValueSeconds(inst.envelope, tSec, gateSec, secondsPerUnit);
      if (env <= 0) continue;
      let w;
      if (inst.wave === 'noise') {
        w = noiseAt(seed, k);
      } else {
        const cycle = (freq * tSec) - Math.floor(freq * tSec);
        w = waveSample(inst.wave, cycle, inst.duty);
      }
      mix[k] += inst.gain * e.velocity * env * w;
    }
  }
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples; i++) {
    const s = mix[i];
    peak = Math.max(peak, Math.abs(s));
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples);
  const dataBytes = samples * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  writeAscii(bytes, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(bytes, 8, 'WAVE');
  writeAscii(bytes, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(bytes, 36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples; i++) {
    const s = Math.max(-1, Math.min(1, mix[i]));
    view.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return Object.freeze({
    bytes,
    stats: Object.freeze({
      sampleRate,
      samples,
      durationSeconds: maxEndSeconds,
      peak,
      rms,
      eventCount: events.length,
      bytes: bytes.length,
    }),
  });
}
