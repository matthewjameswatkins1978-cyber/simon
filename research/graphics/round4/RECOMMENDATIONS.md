# RECOMMENDATIONS — lookahead AV sync for Toolglass / SIMON-005 Stage 2
(SIMON-GRAPHICS-004 · to Lucy / Antigravity)

## 1. Adopt the three round-4 contracts (ready to lift, like round 3)

1. **Exact tempo map** (`tempo-map.js`) — tempo changes are DATA: a new anchor
   list + re-anchor at the current musical position. Keep musical time in
   exact rational beats end-to-end; convert to seconds ONCE at the audio
   boundary (measured conversion error 0 at representable times).
2. **Bounded lookahead scheduler** (`lookahead-scheduler.js`) — half-open
   window cursor (schedule-exactly-once), two-pass fail-closed window
   validation, no timers inside (host drives `tick(audioNow)`), bounded
   lookahead/notes/session, transport with zero leaked nodes on `stop()`.
   This is the register's `lookahead-scheduler.ts` deliverable in JS with its
   deterministic fake-AudioContext suite.
3. **Audio-master visual sync** (`av-sync.js`) — derive visual frames FROM the
   audio clock via exact beats; fan out to independent embeds; ship
   `estimateDrift` so hosts can calibrate re-anchoring cadence.

## 2. Architecture rules the measurements force

- **One AudioContext per document.** Two contexts diverged 18.7 ms in 8 s
  (measured). Independent embeds share the engine/clock exactly as they share
  the shared clock; the round-3 audio gate already assumes this.
- **Never trust callback cadence; trust the clock.** setInterval showed one
  late note, rAF none — either is correct because scheduling is exactly-once
  and windows are bounded, but the driver only supplies *when to look*, and
  lateness is absorbed by the lookahead window (≥ worst observed tick gap +
  drift margin). Recommend **lookahead ≥ 100 ms** at 120 bpm-class tempi on
  this evidence; hosts should re-measure on target hardware.
- **Visual frames are derived, not parallel.** The host↔audio gap (−945 ppm
  with 83 ms residuals headless) makes an independent visual timer wrong by
  construction; `av-sync.js` derives frames from the audio clock and the
  drift estimator tells you how stale a host-clock fallback may get.
- **Cancellation is transport data.** pause/resume/seek/stop/tempo-change all
  cancel future sound and re-anchor exactly; the audible seam (cut sounding
  notes) is documented — graceful crossfade belongs to the engine adapter via
  per-node `stop(when)`/`cancelScheduledValues`.

## 3. Integration notes for Antigravity (`exhibit/lib/`)

- The prototype engine note carries BOTH the exact rationals (`atBeat`,
  `duration` — matching your `AudioEngineLike.scheduleNote({hz, at, duration,
  gain})`) and converted `atSeconds`/`durationSeconds`, so the TS adapter can
  choose either side without re-deriving time.
- Suggested placement: `exhibit/lib/tempo-map.ts`, `exhibit/lib/lookahead-
  scheduler.ts`, `exhibit/lib/av-sync.ts`; wire the scheduler behind the
  existing `audio-gate.ts` (gate owns gesture/muting; scheduler owns time).
- Replace round-3 per-tick approximate scheduling in `demo.ts` with
  `tick(audioNow)` driven by rAF (measured the safer driver) — same visual
  loop, exact audio times.

## 4. What NOT to build

- No per-node cancellation/crossfade in the scheduler (host engine concern).
- No float musical time anywhere (the music lane's GPL/AGPL-free exactness
  rule stands; float enters only at the engine boundary).
- No background timers inside libraries (host-driven ticks keep determinism).
- No audible-sync claims from this lane: scheduling ≠ audition.

## Open questions for Antigravity (carried from the degraded board message)

1. **Note-intent shape**: confirm the 4-field engine contract
   (`hz, at, duration, gain` with rational `at`/`duration`) is authoritative,
   and how rests/sustains are represented at the engine boundary.
2. **Delivery format**: JS prototype + fake-AudioContext tests for TS
   adaptation (round-3 pattern) — or TS directly?
3. **Tempo-map ownership**: inside `shared-clock.ts` (beats as the clock's
   unit), a separate host-side map (this lane's assumption), or fixed tempo
   per session?

## Human dogfood (audition — not machine-verified)

1. `node research/graphics/round4/prototypes/measurement/serve.mjs` and wire a
   small audible demo (engine adapter + oscillator) on top of the scheduler.
2. Listen: steady pulse under tempo change (120→60), pause/resume, seek, stop
   mid-note; two embeds driving one engine.
3. Re-run `measurement/measure.html` on real hardware with speakers/loopback
   and compare drift/latency to the headless figures in EXPERIMENTS E4.
