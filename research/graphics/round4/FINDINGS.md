# FINDINGS — research/graphics/round4 (SIMON-GRAPHICS-004)

Lookahead AV synchronization: exact musical time, browser audio clocks, bounded
lookahead, latency/drift, cancellation, tempo changes, independent embeds.
Every finding is marked **[EXPERIMENT]** (measured in this lane) or
**[ANALYSIS]**. Scheduling evidence and audible audition are kept strictly
apart: nothing in this lane produced sound; audition remains human dogfood.

Method reference: Chris Wilson, "A tale of two clocks" (web.dev, 2013) — the
audio clock is the hardware clock and events must be scheduled ahead of time
in audio-clock coordinates; the W3C Web Audio 1.1 draft states the audio
timeline "may not be synchronized with other clocks in the system", and there
is no reliable DOM↔audio timestamp mapping (web-audio-api issue #340). This
lane measures that gap on this machine and closes it structurally with exact
rational musical time + a bounded lookahead cursor.

## F1. Exact musical time survives tempo changes — rationally, not approximately. [EXPERIMENT]

`tempo-map.js`: piecewise-linear beat↔map-seconds from anchor data
(`[{beat, secondsPerBeat}]`), exact safe-int rationals (round-2 reuse), loud
overflow refusal. 27/27 tests include hand-derived oracles: 120→60 bpm at
beat 4 gives beat 4 = 2 s (continuity), beat 8 = 6 s, beat 12 = 10 s;
round trips beat→seconds→beat are **exact** across three segments; thirds
are exact (180 bpm: 3 beats = 1 s). `evidence/tempo-oracle.json`: 0
differences across 6 hand-derived cases.

## F2. Bounded lookahead can schedule exactly-once against exact time. [EXPERIMENT]

`lookahead-scheduler.js`: half-open window cursor `[cursorBeat, beatAt(now +
lookahead))` — overlapping ticks can never double-schedule (test: repeat tick
at the same instant schedules 0). Window-dense and bad-note inputs are refused
**before anything is scheduled** (fail-closed; a partial window would be
double-scheduled on retry with the cursor unmoved — prevented by two-pass
validation). Everything is bounded: lookahead ∈ [20 ms, 1 s], 64 notes/tick,
4096 notes/session. Deterministic: identical tick sequences give byte-identical
schedule traces (`evidence/lookahead-trace.json`, `deterministicRestart: true`).
Register requirement "deterministic tick(hostMs) testability" is met: the
scheduler contains no timers at all; `tick(audioNow)` is the only driver.

## F3. rational→audio conversion error is zero at representable times, ≤1 ULP in general. [EXPERIMENT + ANALYSIS]

Onsets travel as exact rational beats; conversion happens once at the engine
boundary. In-browser measurement (both driver strategies): **max conversion
error 0 s** against an independent float oracle at the exercised values
(halves/whole beats — exactly representable). [ANALYSIS] worst-case float64
error at these magnitudes is ≤ ~1e-13 s — six orders below the 10 ms sync
target. The sync target is therefore NOT limited by arithmetic; it is limited
by F4/F5.

## F4. Two AudioContexts on one page drift apart — measurably. [EXPERIMENT]

**18.7 ms divergence over 8 s** (0→21.3 ms spread, 74 samples, Edge 160
headless, 48 kHz). Two contexts are two clocks; this is the measured
justification for the **one shared audio engine per document** contract that
the round-3 audio gate and the adapted `exhibit/lib/audio-gate.ts` already
assume. Independent embeds must share the engine (and thus the audio clock),
exactly as they share the shared clock.

## F5. Host↔audio drift is real and quantized; visual anchors must be refreshed. [EXPERIMENT]

Paired `performance.now()` / `currentTime` samples over 8 s: fitted rate
difference **≈ −945 ppm** with **83 ms max residual** and 243 ms offset (Edge
160 headless, null audio sink — audio clock advances in render quanta of
21.3 ms = 1024/48000 s, clearly visible in the residual). [ANALYSIS] On real
hardware the magnitude differs (audio clock is usually the steadier one), but
the structural fact stands: the clocks are independent, so visual frames must
be derived FROM the audio clock (`av-sync.js` maps audio-seconds → exact beats
→ finite frames) rather than run on a parallel host timer. `estimateDrift`
recovers synthetic +100 ppm exactly (test), giving hosts a cheap calibration
primitive for how often to re-anchor.

## F6. Driver choice affects lateness: rAF beat setInterval in this run. [EXPERIMENT]

Same workload (quarters 0..N, 120→60 bpm, 150 ms lookahead, 2.5 s each):
setInterval(25 ms) — 100 ticks, worst tick gap 32 ms, **1 late note** (min
schedule margin −32 ms: the note was scheduled after its onset); rAF — 151
ticks, worst gap 21.3 ms (one render quantum), **0 late notes**, min margin 0.
Duplicates: 0 in both. [ANALYSIS] One run per strategy on one machine —
directionally consistent with the "time your callbacks, don't trust their
cadence" guidance in Wilson's metronome; repeat on real hardware before
standardizing. Either driver keeps correctness (exactly-once); the driver only
affects how late scheduling can be.

## F7. Cancellation and tempo changes are transport data, with an audible seam. [EXPERIMENT]

pause/resume/seek/stop/setTempoMap all cancel scheduled-future sound
(`engine.stopAll()`) and re-anchor at the exact current musical position:
pause at 1 s = beat 2 exactly (120 bpm), resume 9 s later schedules beat 2 at
the new anchor, beat 3 at +0.5 s (hand oracle, test). `stop()` leaves **zero
active engine nodes** (register requirement). Tempo change preserves position
exactly (test: beat 4 → new map → beat 4 @ 0 s offset). [ANALYSIS] The seam is
that already-sounding notes are cut; graceful crossfades need per-node
cancellation (Web Audio `AudioParam.cancelScheduledValues` / `stop(when)`),
which belongs to the host engine adapter, not the scheduler.

## Independent embeds (requirement)

One shared scheduler/engine/audio clock + `av-sync.js` fan-out to N visual
subscribers with per-view error isolation and detach (test: two views receive
identical frames; disposed view receives nothing). Combined with round 3's
embed lifecycle (dispose independence, tested), the model is: **many embeds,
one time authority per medium**.

## Limitations (honest)

- **No audible audition happened** (no sound was played). All timing evidence
  is scheduling-side. End-to-end audible sync needs listening dogfood plus an
  output-latency-inclusive measurement (loopback or human tap test).
- **Headless measurement environment**: null audio sink, outputLatency = 0,
  render-quantum quantization; drift/latency numbers must be re-measured on
  real hardware before being quoted as product figures. The methodology and
  harness (`measurement/measure.html`) are the durable deliverable.
- **One run per driver strategy** (F6): directional, not statistically robust.
- **Engine granularity**: the prototype engine contract cancels with stopAll;
  per-node cancellation/crossfade is deliberately out of scope (documented seam).
- **Pre-origin (negative-beat) playback** refused; signed pickups are
  pattern-side (round-2 contract) and would need an explicit pre-roll policy.
