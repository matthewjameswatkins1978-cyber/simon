// SIMON-MUSIC-004 — compact four-track retro synth/tracker patterns.
// A finite tracker pattern is a row grid (exact rational rowDuration) with
// up to four named tracks; each track has an explicit instrument and explicit
// tuning context. Cells expand to exact rational performance events.
import {
  rat, rAdd, rMul, rDiv, rCmp, rIsMultipleOf, rToNumber, checkSafeInt, checkFinite,
  assertRat, assertPositiveRat, onsets, cloneValue,
  makeEvent, sortEvents, assertEventList, assertTuning,
} from './common.mjs';
import { resolveArticulation, validateEnvelope } from './articulation.mjs';

export const MAX_TRACKS = 4;
export const MAX_ROWS = 256;
export const MAX_INSTRUMENTS = 16;
export const DEFAULT_REF_HZ = 261.625565; // step 0 convention (C4), explicit override allowed

const WAVES = new Set(['sine', 'triangle', 'saw', 'square', 'pulse', 'noise']);

export function validateInstrument(raw) {
  if (!raw || typeof raw !== 'object') throw new TypeError('instrument must be an object');
  if (typeof raw.id !== 'string' || raw.id.trim() === '') throw new TypeError('instrument.id must be a non-empty string');
  if (!WAVES.has(raw.wave)) throw new RangeError(`instrument '${raw.id}' wave must be one of ${[...WAVES].join(', ')}`);
  const gain = raw.gain === undefined ? 0.5 : checkFinite(raw.gain, 'instrument.gain');
  if (gain < 0) throw new RangeError('instrument.gain must be non-negative');
  const duty = raw.duty === undefined ? 0.5 : checkFinite(raw.duty, 'instrument.duty');
  if (!(duty > 0 && duty < 1)) throw new RangeError('instrument.duty must lie in (0, 1)');
  const refHz = raw.refHz === undefined ? DEFAULT_REF_HZ : checkFinite(raw.refHz, 'instrument.refHz');
  if (!(refHz > 0)) throw new RangeError('instrument.refHz must be positive');
  const envelope = validateEnvelope(raw.envelope);
  return Object.freeze({ id: raw.id, wave: raw.wave, gain, duty, refHz, envelope });
}

function validateCell(cell, rowDuration, row, trackId, rows) {
  if (cell === null || cell === undefined) return null;
  if (typeof cell !== 'object') throw new TypeError(`track '${trackId}' row ${row}: cell must be an object or null`);
  const step = checkSafeInt(cell.step, `track '${trackId}' row ${row} step`);
  const duration = cell.duration === undefined ? rowDuration : assertPositiveRat(cell.duration, `track '${trackId}' row ${row} duration`);
  if (cell.gate !== undefined && cell.articulation !== undefined) {
    throw new RangeError(`track '${trackId}' row ${row}: give gate or articulation, not both`);
  }
  let gate = duration;
  let accent = 1;
  if (cell.articulation !== undefined) {
    const art = resolveArticulation(cell.articulation);
    gate = rMul(duration, art.gate);
    accent = art.accent;
  } else if (cell.gate !== undefined) {
    gate = assertPositiveRat(cell.gate, `track '${trackId}' row ${row} gate`);
    if (rCmp(gate, duration) > 0) throw new RangeError(`track '${trackId}' row ${row}: gate exceeds duration`);
  }
  const baseVelocity = cell.velocity === undefined ? 1 : checkFinite(cell.velocity, `track '${trackId}' row ${row} velocity`);
  if (baseVelocity < 0) throw new RangeError(`track '${trackId}' row ${row}: velocity must be non-negative`);
  const velocity = baseVelocity * accent;
  if (!Number.isFinite(velocity)) throw new RangeError('tracker cell velocity overflow');
  const onset = rMul(rowDuration, rat(row));
  const end = rAdd(onset, duration);
  const total = rMul(rowDuration, rat(rows));
  if (rCmp(end, total) > 0) {
    throw new RangeError(`track '${trackId}' row ${row}: cell extends beyond pattern duration ${rows} rows`);
  }
  return { step, velocity, duration, gate, onset };
}

export function createTrackerPattern(spec) {
  if (!spec || typeof spec !== 'object') throw new TypeError('tracker pattern spec must be an object');
  const rows = checkSafeInt(spec.rows, 'rows');
  if (rows < 1 || rows > MAX_ROWS) throw new RangeError(`tracker rows must be in [1, ${MAX_ROWS}], got ${rows}`);
  const rowDuration = assertPositiveRat(spec.rowDuration, 'rowDuration');
  if (!Array.isArray(spec.instruments) || spec.instruments.length === 0 || spec.instruments.length > MAX_INSTRUMENTS) {
    throw new RangeError(`tracker instruments must contain 1..${MAX_INSTRUMENTS} definitions`);
  }
  const instruments = spec.instruments.map(validateInstrument);
  const instMap = new Map();
  for (const inst of instruments) {
    if (instMap.has(inst.id)) throw new RangeError(`duplicate instrument id '${inst.id}'`);
    instMap.set(inst.id, inst);
  }
  if (!Array.isArray(spec.tracks) || spec.tracks.length < 1 || spec.tracks.length > MAX_TRACKS) {
    throw new RangeError(`tracker tracks must contain 1..${MAX_TRACKS} tracks (four-track format)`);
  }
  const seenTracks = new Set();
  const events = [];
  const tracks = [];
  for (let t = 0; t < spec.tracks.length; t++) {
    const tr = spec.tracks[t];
    if (!tr || typeof tr !== 'object') throw new TypeError(`tracks[${t}] must be an object`);
    if (typeof tr.id !== 'string' || tr.id.trim() === '') throw new TypeError(`tracks[${t}].id must be a non-empty string`);
    if (seenTracks.has(tr.id)) throw new RangeError(`duplicate track id '${tr.id}'`);
    seenTracks.add(tr.id);
    if (typeof tr.instrument !== 'string' || !instMap.has(tr.instrument)) {
      throw new RangeError(`track '${tr.id}' references unknown instrument '${tr.instrument}'`);
    }
    const tuning = assertTuning(tr.tuning, `track '${tr.id}' tuning`);
    if (!Array.isArray(tr.cells) || tr.cells.length !== rows) {
      throw new RangeError(`track '${tr.id}' cells length must equal rows (${rows})`);
    }
    const cells = [];
    for (let r = 0; r < rows; r++) {
      const c = validateCell(tr.cells[r], rowDuration, r, tr.id, rows);
      cells.push(c === null ? null : Object.freeze({
        step: c.step, velocity: c.velocity,
        duration: Object.freeze({ n: c.duration.n, d: c.duration.d }),
        gate: Object.freeze({ n: c.gate.n, d: c.gate.d }),
      }));
      if (c !== null) {
        events.push(makeEvent({
          track: tr.id,
          onset: c.onset,
          duration: c.duration,
          gate: c.gate,
          step: c.step,
          velocity: c.velocity,
          instrument: tr.instrument,
          tuning,
        }));
      }
    }
    tracks.push(Object.freeze({
      id: tr.id, instrument: tr.instrument, tuning, cells: Object.freeze(cells),
    }));
  }
  const duration = rMul(rowDuration, rat(rows));
  return Object.freeze({
    rows,
    rowDuration,
    duration,
    instruments: Object.freeze(instruments),
    tracks: Object.freeze(tracks),
    events: Object.freeze(sortEvents(events)),
  });
}

export function trackerEvents(pattern) {
  if (!pattern || typeof pattern !== 'object') throw new TypeError('tracker pattern required');
  return Object.freeze(assertEventList(pattern.events, 'tracker events', MAX_TRACKS * MAX_ROWS));
}

export function trackerToTimeline(pattern) {
  return Object.freeze({ duration: pattern.duration, events: trackerEvents(pattern) });
}

// Convert a finite Segment pattern into tracker cells aligned to rowDuration.
// Onsets must be exact integer multiples of rowDuration; rests leave null cells.
export function cellsFromSegments(pattern, options) {
  if (!Array.isArray(pattern)) throw new TypeError('pattern must be a list of Segment records');
  if (!options || typeof options !== 'object') throw new TypeError('cellsFromSegments options required');
  const rowDuration = assertPositiveRat(options.rowDuration, 'rowDuration');
  const pickup = options.pickup === undefined ? rat(0) : assertRat(options.pickup, 'pickup');
  if (pickup.n < 0) throw new RangeError('cellsFromSegments requires non-negative pickup');
  const art = resolveArticulation(options.articulation);
  const timed = onsets(pattern, pickup);
  let total = pickup;
  if (timed.length > 0) {
    const last = timed[timed.length - 1];
    total = rAdd(last.onset, last.duration);
  }
  let rows;
  if (options.rows === undefined) {
    const exact = rDiv(total, rowDuration);
    rows = Math.ceil(rToNumber(exact));
    if (!Number.isSafeInteger(rows) || rows < 1) throw new RangeError('cellsFromSegments computed invalid row count');
  } else {
    rows = checkSafeInt(options.rows, 'rows');
  }
  if (rows < 1 || rows > MAX_ROWS) throw new RangeError(`tracker rows must be in [1, ${MAX_ROWS}], got ${rows}`);
  const totalGrid = rMul(rowDuration, rat(rows));
  if (rCmp(total, totalGrid) > 0) throw new RangeError('pattern duration exceeds requested rows grid');
  const cells = Array(rows).fill(null);
  for (const ev of timed) {
    const dur = assertPositiveRat(ev.duration, 'segment duration');
    const val = cloneValue(ev.value);
    if (val.kind === 'rest') continue;
    if (rCmp(ev.onset, totalGrid) >= 0) throw new RangeError('segment onsets beyond tracker grid');
    if (!rIsMultipleOf(ev.onset, rowDuration)) {
      throw new RangeError(`onset ${ev.onset.n}/${ev.onset.d} is not on the exact row grid ${rowDuration.n}/${rowDuration.d}`);
    }
    const rowNum = rToNumber(rDiv(ev.onset, rowDuration));
    const row = Math.round(rowNum);
    if (!Number.isSafeInteger(row) || row < 0 || row >= rows || Math.abs(rowNum - row) > 0) {
      throw new RangeError('segment onset row index is not an exact integer within rows');
    }
    if (cells[row] !== null) throw new RangeError(`cellsFromSegments: two segments start at row ${row}`);
    const velocity = val.value * art.accent;
    if (!Number.isFinite(velocity)) throw new RangeError('velocity overflow');
    const gate = rMul(dur, art.gate);
    if (gate.n <= 0) throw new RangeError('gate must be positive');
    cells[row] = Object.freeze({
      step: val.step,
      velocity,
      duration: Object.freeze({ n: dur.n, d: dur.d }),
      gate: Object.freeze({ n: gate.n, d: gate.d }),
    });
  }
  return Object.freeze(cells);
}
