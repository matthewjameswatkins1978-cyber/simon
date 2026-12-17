# RECOMMENDATIONS — research/graphics/round2 (SIMON-GRAPHICS-002)

Advice for Antigravity's F04/F05 repair (SIMON-004), plus the proposed contracts.
This lane holds no implementation ownership; everything below is a handoff.
Research prototype only — **no claim about the current repaired/unrepaired
implementation state**.

## 1. F04 repair — one transformed pattern, really driving everything

The defect: `rotate_k`/`reverse_pat` only changed geometry while music/animation
were byte-identical; animation was never rendered; a second hardcoded source
variant existed.

**Contract to adopt:**

1. **Single authoritative source.** One `.simon` program string in one module,
   consumed by `check()`/`plan()` and bundled into the demo. Delete the second
   hand-maintained variant. (Verified in this lane: demos + tests + artifact
   generator all consume `fixtures/timeline-fixture.js` — one source, zero drift.)
2. **Transforms act on pattern data only.** `rotate_k`/`reverse_pat` must be
   applied to the finite segment list *before* derivation of geometry, tones and
   keyframes. Renderer signatures take `(pattern, seed, t)` and nothing else —
   make a separate visual transform impossible by API shape.
   *Independent oracle pattern (from this lane's test suite):* with `rotate_k = 2`
   changed **alone**, assert (a) the value sequence downstream is exactly the
   rotated sequence, (b) onset set changes as the exact prefix sums predict,
   (c) total duration is invariant, (d) the (value,duration) multiset is
   invariant. With `reverse_pat` alone: retrograde values and onsets, `reverse∘
   reverse = identity`. Then assert music/animation/geometry each follow — one
   parameter at a time, never the confounded four-way change the old test made.
3. **Zero hits is a valid pattern.** `hits = 0` must yield zero segments and
   zero tones (silence + empty/identity animation), not 8 residual tones. Test
   the empty-pattern policy explicitly.
4. **Real bounded animation.** Render keyframes on a playback clock as this
   lane's demo 01 does: finite pre-synthesised frame plan, `tick(hostTime)`
   indexing only, visible playhead/state. Do not synthesise frames unboundedly.
5. **Session lifecycle.** Single active playback; opening a new one cancels the
   previous (report the cancelled id); `cancel` is terminal; `restart` is
   deterministic; audio contexts (when the Music lane adds them) follow the same
   open-cancels-previous rule with explicit cleanup. Repeated clicks must not
   leak contexts/sessions. (This lane's `openPlayback` + tests are a working
   reference for the state machine.)
6. **Exact time shared across media.** Keep the existing rational timestamps;
   derive all onsets by exact prefix sum from `{value, duration}` segments and
   consume the *same* derived trace in every medium. The fixture in
   `round2/fixtures/timeline-fixture.js` (thirds/sixths/quarters, onsets up to
   denominator 12, hand-derived expected values) is offered as the exact
   timeline fixture for cross-lane use.

## 2. F05 repair — strict schema, never raw markup

The defect: unvalidated colour text interpolated into SVG attributes
(`a" b="c` → unauthorised attribute); `innerHTML` of unvalidated markup.

**Contract to adopt (implemented verbatim in `round2/prototypes/lib/timed.js`):**

1. **Strict colour representation.** Validate colours as `#rrggbb` (plus the
   literal `none`) at the capability boundary AND again at render time. Host
   policy must not depend solely on trusted library output — belt and braces.
   Reject anything else (including `a" b="c`, `red`, `url(...)`, `#rgb`).
2. **Serialiser-owned markup.** Never interpolate strings into markup. Build
   elements from validated scene records: per-element attribute allowlist
   (unknown key ⇒ refuse — `onclick`, `d`, `href` are not attributes a scene can
   set), numbers finite + per-attribute bounds, text entity-escaped and
   length-capped, path data produced only from numeric point lists by the
   serialiser.
3. **Fail-closed + preflight caps.** On any violation return a refusal record
   carrying **no output** ("zero untrusted effects before complete admission").
   Preflight caps: element count, point count, text length, output bytes.
4. **Negative tests** (from this lane's suite, all reproduced): hostile colour
   probe; `<script>`/quote payloads in text; `onclick` smuggle; raw `d`
   injection; NaN/negative/out-of-bounds numbers; 501 elements; 65-char text;
   300-point polyline. Assert refusal codes and that refusals carry zero bytes.
   Assert every accepted emission is well-formed XML (the suite includes a tiny
   stack-based checker).
5. **Keep `innerHTML` only behind the serialiser** (or switch to `createElement`
   + `setAttribute` with the same allowlists). Either is safe once no raw string
   from source/plan ever reaches markup.

## 3. Cross-lane coordination (Music / Mathematics)

- **Fixture shape (agreed direction):** finite typed segments
  `{ value, duration: {n, d} }`, onsets = exact prefix sums, half-open windows
  `[onset, onset+duration)`. Graphics value = visual params (e.g. `{length,
  tilt}`); Music value = step/rest + tuning context. Same algebra, different
  value schemas.
- **Transforms:** rotate/reverse carry duration with value (this lane's
  invariants: total preserved, (value,duration) multiset preserved,
  reverse∘reverse = identity). Math lane: please confirm the conservative
  overflow policy matches your oracle (safe-int cross-cancellation; refusal not
  silent wraparound).
- **Track/envelope shape:** `{ property, keys: [{t, value}] }` with exact key
  times and host-side interpolation — proposed shared animation/ADSR record.

## 4. What this lane deliberately deferred

- SDF, OKLCH effects and richer visuals (per packet: "unless free after
  essentials") — Round 1's mechanisms remain ready to layer on the same data.
- Easing beyond linear/ease-in-out; audio; multi-session scheduling; negative
  pickup times (Math lane's policy feeds in once published).

## 5. Round 3 candidates (this lane)

1. `.simon` ports of the pattern/track vocabulary with fuel measurement.
2. Consume the Math lane's exact time oracle as an independent second
   implementation (differential testing against this lane's rationals).
3. Cross-media exhibit: same fixture driving Music's phrase and this motif in
   one page, alignment asserted from the shared trace.
