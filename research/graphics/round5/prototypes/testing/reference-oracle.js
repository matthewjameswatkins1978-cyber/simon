/*
 * reference-oracle.js — TEST SUPPORT: the INDEPENDENT reference oracle for
 * live-set.js (not a prototype mechanism).
 *
 * Different algorithm, hand-derived input: given the range decomposition a
 * test derived BY HAND from the scenario (which generation is live over which
 * beat range, minus pauses/seek cuts), the oracle recomputes the expected
 * scheduled event multiset by plain full iteration over the streams — no
 * windowing, no cursors, no incremental state. Differential tests then assert
 * the incremental scheduler produced exactly this multiset (and nothing else).
 *
 * The oracle also checks its own input decomposition: ranges must be
 * non-overlapping and in beat order (a bad oracle input is a test bug).
 */

/* naiveExpected(ranges) -> { ok, events } | { ok:false, error }
 * range = { session, gen, fromBeat, toBeat, stream }
 * events = sorted [{ session, gen, beat: {n,d}, hz }] for every stream note
 * whose beat lies in [fromBeat, toBeat).
 */
export function naiveExpected(ranges) {
  if (!Array.isArray(ranges) || ranges.length === 0) return { ok: false, error: { code: 'ORACLE_RANGES' } };
  const num = (r) => r.n / r.d;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (!r || typeof r.stream !== 'function' || num(r.fromBeat) > num(r.toBeat)) {
      return { ok: false, error: { code: 'ORACLE_RANGE_SHAPE' } };
    }
    if (i > 0) {
      const prev = ranges[i - 1];
      if (prev.session === r.session && num(prev.toBeat) > num(r.fromBeat)) {
        return { ok: false, error: { code: 'ORACLE_RANGE_OVERLAP' } };
      }
    }
  }
  const events = [];
  for (const r of ranges) {
    const notes = r.stream(r.fromBeat, r.toBeat) || [];
    for (const note of notes) {
      const b = num(note.beat);
      if (b >= num(r.fromBeat) && b < num(r.toBeat)) {
        events.push({ session: r.session, gen: r.gen, beat: note.beat, hz: note.hz });
      }
    }
  }
  events.sort((a, b) => a.session.localeCompare(b.session) || num(a.beat) - num(b.beat));
  return { ok: true, events };
}

/* multisetKey(events): canonical string key for set comparison. */
export function multisetKey(events) {
  return events
    .map((e) => e.session + '#' + e.gen + '#' + e.beat.n + '/' + e.beat.d + '#' + e.hz)
    .sort()
    .join('|');
}

/* engineEventKey(nodes): the same key shape from session-engine nodes. */
export function engineEventKey(nodes) {
  return nodes
    .filter((n) => n.endKind !== 'cancelled') // cancelled = intentionally absent
    .map((n) => n.session + '#' + n.gen + '#' + n.atBeat.n + '/' + n.atBeat.d + '#' + n.hz)
    .sort()
    .join('|');
}
