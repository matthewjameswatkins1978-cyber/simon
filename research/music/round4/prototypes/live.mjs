// SIMON-MUSIC-004 — live finite-window pattern replacement.
// Pure event-window replacement plus a transactional revision session aligned
// with the observed SIMON-REPL-001 direction (stale base revisions rejected,
// failed edits atomic, bounded history, undo/redo branching, deterministic
// replay without effects). All window/event times are exact rationals.
import {
  rat, rAdd, rSub, rCmp, rShow, checkSafeInt,
  assertRat, assertPositiveRat, cloneEvent, makeEvent, sortEvents,
  assertEventList, eventsDigest,
} from './common.mjs';

export const MAX_WINDOW_EVENTS = 1024;

function validateTracks(tracks) {
  if (tracks === undefined || tracks === null) return null;
  if (!Array.isArray(tracks) || tracks.length === 0) throw new RangeError('tracks filter must be a non-empty list of track ids or omitted');
  const set = new Set();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    if (typeof t !== 'string' || t.trim() === '') throw new TypeError(`tracks[${i}] must be a non-empty string`);
    if (set.has(t)) throw new RangeError(`duplicate track filter '${t}'`);
    set.add(t);
  }
  return set;
}

function cloneEditForLog(edit) {
  return Object.freeze({
    baseRevision: edit.baseRevision,
    start: Object.freeze({ n: edit.start.n, d: edit.start.d }),
    end: Object.freeze({ n: edit.end.n, d: edit.end.d }),
    tracks: edit.tracks === undefined || edit.tracks === null ? null : Object.freeze([...edit.tracks]),
    replacement: Object.freeze(edit.replacement.map(cloneEvent)),
  });
}

// Replace the half-open exact rational window [start,end) on selected tracks
// (or all tracks when omitted). Policy:
//   - events starting before start and overlapping start are clipped to end at
//     start (gate clipped to new duration);
//   - events whose attack lies inside [start,end) are removed entirely (even
//     if they extend past end) — no attack-less late fragments;
//   - events starting at/after end (or ending at/before start) are untouched;
//   - replacement events are relative-onset patterns shifted by start and
//     clipped to window end (duration and gate clipped together).
export function replaceEventWindow(eventsRaw, edit) {
  const events = assertEventList(eventsRaw, 'events', MAX_WINDOW_EVENTS);
  if (!edit || typeof edit !== 'object') throw new TypeError('window edit must be an object');
  const start = assertRat(edit.start, 'window.start');
  const end = assertRat(edit.end, 'window.end');
  if (start.n < 0) throw new RangeError('window.start must be non-negative');
  if (rCmp(start, end) >= 0) throw new RangeError('window.start must be < window.end');
  const trackSet = validateTracks(edit.tracks);
  if (!Array.isArray(edit.replacement)) throw new TypeError('window.replacement must be a list of relative events');
  const replacement = assertEventList(edit.replacement, 'replacement', MAX_WINDOW_EVENTS);
  if (trackSet !== null) {
    for (const re of replacement) {
      if (!trackSet.has(re.track)) throw new RangeError(`replacement event track '${re.track}' is outside selected window tracks`);
    }
  }
  const out = [];
  for (const e of events) {
    const selected = trackSet === null || trackSet.has(e.track);
    if (!selected) { out.push(cloneEvent(e)); continue; }
    const eStart = e.onset;
    const eEnd = rAdd(e.onset, e.duration);
    if (rCmp(eEnd, start) <= 0 || rCmp(eStart, end) >= 0) {
      out.push(cloneEvent(e));
      continue;
    }
    // Overlaps window. Keep only a pre-window attack clipped at start.
    if (rCmp(eStart, start) < 0) {
      const newDuration = rSub(start, eStart);
      if (newDuration.n > 0) {
        const newGate = rCmp(e.gate, newDuration) <= 0 ? e.gate : newDuration;
        out.push(makeEvent({
          track: e.track, onset: eStart, duration: newDuration, gate: newGate,
          step: e.step, velocity: e.velocity, instrument: e.instrument, tuning: e.tuning,
        }));
      }
    }
    // Attack inside [start,end): dropped entirely.
  }
  for (const re of replacement) {
    const absOnset = rAdd(start, re.onset);
    if (rCmp(absOnset, end) >= 0) continue;
    const remaining = rSub(end, absOnset);
    const newDuration = rCmp(re.duration, remaining) <= 0 ? re.duration : remaining;
    if (newDuration.n <= 0) continue;
    const newGate = rCmp(re.gate, newDuration) <= 0 ? re.gate : newDuration;
    if (newGate.n <= 0) continue;
    out.push(makeEvent({
      track: re.track, onset: absOnset, duration: newDuration, gate: newGate,
      step: re.step, velocity: re.velocity, instrument: re.instrument, tuning: re.tuning,
    }));
  }
  return Object.freeze(sortEvents(out));
}

export function createPatternSession(initialEventsRaw, options) {
  if (!options || typeof options !== 'object') throw new TypeError('pattern session options with explicit duration required');
  const duration = assertPositiveRat(options.duration, 'session duration');
  const maxHistory = options.maxHistory === undefined ? 32 : checkSafeInt(options.maxHistory, 'maxHistory');
  const maxEvents = options.maxEvents === undefined ? 512 : checkSafeInt(options.maxEvents, 'maxEvents');
  if (maxHistory < 1 || maxHistory > 256) throw new RangeError('maxHistory must be in [1, 256]');
  if (maxEvents < 1 || maxEvents > 4096) throw new RangeError('maxEvents must be in [1, 4096]');
  const initial = assertEventList(initialEventsRaw, 'initial events', maxEvents);
  for (const e of initial) {
    const end = rAdd(e.onset, e.duration);
    if (rCmp(end, duration) > 0) throw new RangeError(`initial event '${e.track}' ends after timeline duration ${rShow(duration)}`);
  }
  let revision = 1;
  let snapshots = [Object.freeze(initial)];
  let index = 0;
  const log = [];

  function cloneLog() {
    return log.map((entry) => {
      if (entry.op === 'replace') return Object.freeze({ op: 'replace', revision: entry.revision, edit: cloneEditForLog(entry.edit) });
      return Object.freeze({ op: entry.op, revision: entry.revision });
    });
  }
  function makeHead() {
    const events = snapshots[index];
    return Object.freeze({
      revision,
      duration,
      events,
      digest: eventsDigest(events),
      eventCount: events.length,
      canUndo: index > 0,
      canRedo: index < snapshots.length - 1,
      historySize: snapshots.length,
      historyIndex: index,
    });
  }
  function head() { return makeHead(); }
  function staleCheck(edit) {
    if (!edit || typeof edit !== 'object') return { ok: false, code: 'INVALID_REQUEST', revision, message: 'edit must be an object' };
    if (!Number.isSafeInteger(edit.baseRevision)) return { ok: false, code: 'INVALID_REQUEST', revision, message: 'edit.baseRevision must be an integer' };
    if (edit.baseRevision !== revision) {
      return { ok: false, code: 'STALE_REVISION', revision, message: `baseRevision ${edit.baseRevision} != live revision ${revision}` };
    }
    return null;
  }
  function preview(edit) {
    const stale = staleCheck(edit);
    if (stale) return stale;
    let candidate;
    try {
      candidate = replaceEventWindow(snapshots[index], edit);
    } catch (err) {
      return Object.freeze({ ok: false, code: 'INVALID_EDIT', revision, message: err.message });
    }
    if (candidate.length > maxEvents) {
      return Object.freeze({ ok: false, code: 'EVENT_LIMIT', revision, message: `candidate ${candidate.length} events exceeds maxEvents ${maxEvents}` });
    }
    return Object.freeze({
      ok: true, revision, candidateRevision: revision + 1,
      candidateEvents: candidate, eventCount: candidate.length, digest: eventsDigest(candidate),
    });
  }
  function submit(edit) {
    const stale = staleCheck(edit);
    if (stale) return stale;
    let candidate;
    try {
      candidate = replaceEventWindow(snapshots[index], edit);
    } catch (err) {
      return Object.freeze({ ok: false, code: 'INVALID_EDIT', revision, message: err.message });
    }
    if (candidate.length > maxEvents) {
      return Object.freeze({ ok: false, code: 'EVENT_LIMIT', revision, message: `candidate ${candidate.length} events exceeds maxEvents ${maxEvents}` });
    }
    const nextIndex = index + 1;
    const nextSnapshots = snapshots.slice(0, nextIndex);
    nextSnapshots.push(candidate);
    if (nextSnapshots.length > maxHistory + 1) nextSnapshots.shift();
    snapshots = nextSnapshots;
    index = snapshots.length - 1;
    revision += 1;
    log.push(Object.freeze({ op: 'replace', revision, edit: cloneEditForLog(edit) }));
    return Object.freeze({
      ok: true, revision, digest: eventsDigest(candidate), eventCount: candidate.length,
      historySize: snapshots.length, historyIndex: index,
    });
  }
  function undo() {
    if (index <= 0) return Object.freeze({ ok: false, code: 'NO_UNDO', revision });
    index -= 1;
    revision += 1;
    log.push(Object.freeze({ op: 'undo', revision }));
    const h = makeHead();
    return Object.freeze({ ok: true, revision, digest: h.digest, eventCount: h.eventCount, historyIndex: h.historyIndex, historySize: h.historySize });
  }
  function redo() {
    if (index >= snapshots.length - 1) return Object.freeze({ ok: false, code: 'NO_REDO', revision });
    index += 1;
    revision += 1;
    log.push(Object.freeze({ op: 'redo', revision }));
    const h = makeHead();
    return Object.freeze({ ok: true, revision, digest: h.digest, eventCount: h.eventCount, historyIndex: h.historyIndex, historySize: h.historySize });
  }
  function operations() { return Object.freeze(cloneLog()); }
  return Object.freeze({ head, preview, submit, undo, redo, operations });
}

export function replayPatternSession(initialEvents, options, operationsLog) {
  if (!Array.isArray(operationsLog)) throw new TypeError('operationsLog must be a list');
  const session = createPatternSession(initialEvents, options);
  for (let i = 0; i < operationsLog.length; i++) {
    const entry = operationsLog[i];
    if (!entry || typeof entry !== 'object') throw new TypeError(`operationsLog[${i}] must be an object`);
    let res;
    if (entry.op === 'replace') res = session.submit(entry.edit);
    else if (entry.op === 'undo') res = session.undo();
    else if (entry.op === 'redo') res = session.redo();
    else throw new RangeError(`operationsLog[${i}]: unknown operation '${entry.op}'`);
    if (!res.ok) throw new RangeError(`replay diverged at operation ${i} (${entry.op}): ${res.code}`);
  }
  return session.head();
}
