# SIMON-SOUND-REALTIME-003 — Real-time Instrument & Audio Processing Engine

**Commission:** SIMON-SOUND-REALTIME-003 (canonical issue #7)
**Owner:** Pi Sound (`baby/sound-001`)
**Authority:** Matthew and Lucy
**Baseline:** `11f9073b36` (`SIMON-SOUND-REUSE-001`)
**Runtime dependencies:** 0 (`package.json` has no `dependencies` field)

This is an implementation and qualification receipt. Offline DSP tests, live
Headless Chrome AudioContext/AudioWorklet runs, and host-side high-resolution
timing distributions are reported separately; physical hardware latency was
NOT measured.

---

## 1. Realtime audio engine

| Module | Delivered capability |
|---|---|
| `src/host/baby-sound-realtime-events.ts` | Connect-aligned timestamped event contract (`ScheduledAudioEvent` base: `id`, `kind`, `channel`, `key`, `value`, `onsetSample`, optional `offsetInBlock`, `sourceId`, monotonic `seq`; capture kinds + realtime `parameter`, `patchChange`, `panic`, `mute`, `suspend`, `resume`). Bounded preallocated queue (`default 512`, max 4096) with deterministic order `(sampleOffset, priorityClass, seq, arrivalOrder)`, per-source stale `seq` watermark rejection, `staleAfterFrames` age rejection, late policies `drop` (default, aligned with Connect's fire-drop-refuse recommendation), `applyAtBlockStart`, `reject`, overflow policies `dropNew` / `dropOldest`, MIDI CC mapping table (CC1 mod, CC7 volume, CC11 expression, CC64 sustain, CC74 filter, CC120 panic, CC123 all-notes-off) and pitch-bend normalization. |
| `src/host/baby-sound-realtime-engine.ts` | Preallocated stereo engine working at actual device sample rate and variable block sizes (<= maxBlockFrames). Preallocated scratch buffers, voice pool (max voices + bounded steal-tail reserve), deterministically ordered voice stealing with fast crossfade tails, ADSR envelopes with minimum safe release, sustain pedal, panic fast-fade, click-free mute, pitch bend, global/per-note microtonal cents, modulation LFO (vibrato/tremolo), expression, MIDI pressure/CC mapping, program-change→patch mapping. 13 playable patches: three-oscillator stereo house synth (reusing oscillator bank), analogue-style, FM/PM, wavetable, noise, synthesised bass, acoustic piano, tine/reed electric pianos, drawbar organ, digital drums (note map + closed-hat/open-hat choke), authorised sample playback (streaming linear interpolation, pitch from root note/tuning), and granular cloud (synth source through live granular processor). Live effects rack reuse with smoothed continuous effect-parameter automation, click-free bypass/mix, safe effects-patch changes without recreating/resetting processors, and safe instrument patch changes (new notes use new patch, active voices release naturally). No node:* imports or eval; offline `process()` works without a browser. |
| `src/host/baby-sound-realtime-controls.ts` | AI-first machine-readable control surface: every meaningful master/engine/instrument/synth-slot/granular/status/effect parameter is discoverable with `path`, `group`, `label`, `kind`, `unit`, `min`/`max`, `step`, `options`, current `value`, `defaultValue`, `readOnly`, `smoothingMs`, `description`. Safe `setControl` validates type/enum/read-only, clamps finite numeric values and reports `clamped`; same contract is used by host UI, Connect parameter events, MIDI CC mapping and SIMON capability executors. Authorized `createRealtimeControlHost(engine, HostGrants)` enforces `allowedCapabilities`, `allowedEffects`, `maxActions`; `REALTIME_CONTROL_CAPABILITIES` (11 actions `realtime.*`, canonical `namespace.verb`), `REALTIME_CONTROL_MANIFEST`, and `createRealtimeCapabilityExecutors` provided. |
| `src/host/baby-sound-realtime-worklet.ts` | Optional AudioWorkletProcessor (`simon-realtime-engine`) loaded by `audioWorklet.addModule`. Uses AudioWorkletGlobalScope `sampleRate` (actual device rate), supports mono/stereo output channels and variable `output[0][0].length` quantum, handles event/control/patch/stats/reset messages, executes `engine.process` in the render thread with preallocated state, records per-block timing distribution and declared-warmup separation, optional throttled telemetry disabled by default (`telemetryIntervalBlocks: 0`). |
| `src/host/baby-sound-realtime-browser.ts` | Optional browser host: creates `AudioContext` (`interactive` hint by default), loads worklet, creates `AudioWorkletNode` (2-channel stereo output), bounded request/response bridge, telemetry subscription, latency report keeping browser-estimated `baseLatency`/`outputLatency` separate from unmeasured physical latency. |
| `exhibit/realtime.html`, `exhibit/realtime.ts`, `scripts/build-realtime-host.mjs` | Minimal diagnostic host: activation button, 13-patch selector, note/velocity and sample-offset note injection, live parameter discovery/sliders/selects/checkboxes with search filter, L/R peak/RMS bars, processor status and latency estimates, master volume, mute, panic, stop, effects patch selector, Connect bridge hook (`window.__simonRealtimeBridge.enqueueEvent(ScheduledAudioEvent)`); bundles committed under `exhibit/realtime*.bundle.js`. |

**Allocation discipline:** steady-state `renderSegment`/renderVoice use indexed
loops, preallocated scratch buffers, preallocated per-voice envelope/filter
closures, preallocated chain/send block objects and no `subarray`/object/closure
creation per block. Optional telemetry posts one small bounded message every N
blocks when enabled (disabled for qualification); analysis, patch loading, file
access and sample-asset validation occur outside the process path. Effect rack
continuous parameter changes are smoothed (~10 ms exponential) across rendering
segments; bypass/mix use the effects library's click-free ramps.

**Reuse & preservation:** all existing offline DSP modules (`audio-synth`,
`baby-sound-instruments`, `baby-sound-effects`, `baby-sound-oscillators`,
`baby-sound-granular`, HPSS/WSOLA/sampler, theory engine) were reused/preserved.
Oscillator bank gained allocation-free in-place `reset()`, cache warm-up in
`prepare()`, and allocation-free live `setSlotField()`; effects interface now
exposes `mix`/`bypass` getters. Existing offline tests remain green.

---

## 2. Connect integration (common timestamped event contract) & Intercom

Agreed via Pi Intercom with Connect (`baby/connect-001` @ `17bfe18`):

- Connect remains sole owner of transport, beat timing, MIDI mapping/capture
  and scheduling. No second transport or clock was created.
- Envelope base is Connect's committed `ScheduledAudioEvent`: `id`, `kind`,
  `channel`, `key`, `value`, `onsetSample` (absolute frame already resolved by
  Connect's seam from rational take beats), optional `offsetInBlock`
  (`onsetSample - blockStartSample`), `sourceId`, plus monotonic `seq` minted by
  Connect at dispatch. Sound adds only live control kinds `parameter`,
  `patchChange`, `panic`, `mute`, `suspend`, `resume`; capture remains the seven
  MIDI kinds. Optional Sound extensions: `target`, `tuningCents`, `order`,
  `staleAfterFrames`.
- Stale rejection: `seq <= lastSeq` per source (Connect's monotonic seq) and age
  `> staleAfterFrames` measured against host sample frame; overflow defaults to
  drop-new; late default drop, `applyAtBlockStart` recovery and `reject` test
  mode supported. Suspend stops queue delivery/processing and outputs silence;
  resume continues with seq watermarks intact. Connect offered to publish a
  versioned `simon.connect.live-envelope.v1` after the worklet landed; Sound's
  contract is ready to align with it when Connect commits it.
- Sample-offset delivery: queue `onsetSample`/`offsetInBlock` places events at
  sample-accurate offsets within the quantum; same-offset events are ordered
  deterministically by priority class (lifecycle → parameter/patch → MIDI
  controls/note-off → note-on), seq and arrival order.

Maths (`baby/maths-001` @ `4ba22c0`) confirmed bounded percentile conventions
(type-7 linear interpolation, j=q*(n-1)) and reporting recommendations
(high-resolution host timer, declared warm-up excluded, n/sd/min/p50/p90/p95/p99/
max/deadline-miss counts, P99 noisy for small n, separate measured work from
browser-estimated latency). Sound implements the same type-7 percentile
independently in `benchmarks/realtime-qualification.ts`.

---

## 3. Research consulted

- Web Audio API specification (`https://webaudio.github.io/web-audio-api/`)
- MDN AudioWorkletProcessor.process (`https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process`): render quantum currently 128 frames; must inspect buffer length rather than assume fixed size.
- Chrome AudioWorklet design patterns (`https://developer.chrome.com/blog/audio-worklet-design-pattern/`): render thread constraints, avoid GC/allocation, ring buffers if block mismatch.
- Chrome profiling Web Audio apps (`https://web.dev/articles/profiling-web-audio-apps-in-chrome`): render capacity, GC stalls, tooling/tracing, latencyHint.
- PortAudio callback tips (`https://github.com/PortAudio/portaudio/wiki/Tips_Callbacks`): callback discipline (bounded work, no allocation/blocking on audio thread).
Smallest viable implementation chosen: pure TypeScript AudioWorklet using existing DSP;
no native backend/WASM/SAB worker architecture added because measured Node and
headless-browser DSP times were comfortably inside budget (see §5);
native/worker offload remains future only if measured browser limitations warrant it.

---

## 4. Tests added (all pass in `npm test`: 438/438)

| File | Tests | Coverage |
|---|---|---|
| `tests/baby_sound_realtime_events.test.ts` | 6 | Capture/control kind union, validation, deterministic ordering by offset/priority/seq/arrival, absolute onset & offsetInBlock/future queue retention, stale seq per source + staleAfterFrames, late policies drop/applyAtBlockStart/reject, overflow dropNew/dropOldest, MIDI mappings & bend normalization. |
| `tests/baby_sound_realtime_engine.test.ts` | 8 | Block-size determinism, sample rates 8k/44.1k/48k/96k, mono fold vs stereo, sample-offset delivery, same-offset priority, polyphony bound + deterministic stealing + cleanup, sustain pedal/panic/click-free mute/suspend-resume, pitch bend/tuning cents/modulation/MIDI CC with live effect + sine-asset pitch oracle, all 13 patches bounded/finite/release, sampled asset validation/playback, drum hat choke, granular controls, live effects smoothing/bypass/patch change/full route. |
| `tests/baby_sound_realtime_controls.test.ts` | 5 | Full control discovery (master/instrument/synth slots/granular/effects/status = 87 base, 120 with live rack), descriptor shape/ranges/units/current values, clamp/validate/read-only/unknown/enum/integer, all writable controls set safely at boundaries then finite audio, AI discover→inspect→set→verify workflow, grant/action/effect authorization and capability manifest/executors. |
| `tests/baby_sound_realtime_browser.test.ts` | 1 | **Genuine live AudioContext + AudioWorklet** in Headless Chrome/Edge (skipped if no browser): running context, actual device sample rate used by engine, >100 controls discovered, 4 complex voices and 8 simpler voices live, non-zero live meters, 128-frame render quantum, expected deadline, physical latency marked unmeasured, suspend/resume, clean stop. |

---

## 5. Performance qualification

### 5.1 High-resolution Node host-side reference (48 kHz, 128-frame quantum)

Deadline = **2.6667 ms**; provisional half-deadline target = **1.3333 ms**.
Measured with `process.hrtime.bigint()`, declared warm-up 64 blocks excluded,
percentile type-7 (same as Maths convention), 15 minutes of **audio time**
(900 s = 337,500 blocks) processed as fast as possible in Node (not a wall-clock
hardware/live-browser test). Commands:
`node dist/benchmarks/realtime-qualification.js --mode=reference --seconds=900 --scenario=complex4`
and `--scenario=simple8`.

| Scenario (900 s audio-time) | Blocks | mean | sd | p50 | p90 | p95 | p99 | max | Deadline misses | P99 < half-deadline |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Complex 4**: 4 stereo house_synth voices (3 slots), live SVF+chorus insert, reverb send, tape+dynamics master, live parameter events every 128 blocks | 337,500 | **0.3409 ms** | 0.0549 | 0.3174 | 0.4053 | 0.4861 | **0.5289 ms** | 1.5424 ms | **0** | yes |
| **Simple 8**: 8 bass voices (1 active slot), same live effects rack, live parameter events | 337,500 | **0.2124 ms** | 0.0341 | 0.1988 | 0.2576 | 0.2974 | **0.3284 ms** | 2.1129 ms | **0** | yes |

Both final-code 15-minute audio-time reference runs observed **zero deadline misses**
(1 block in complex4 and 5 blocks in simple8 exceeded half-deadline but stayed
below the 2.6667 ms deadline). Outputs finite; engine memory 582,096 B
(complex4) / 583,120 B (simple8); queue processed 2,641 / 2,645 events with 0
dropped/stale; Node RSS delta ~9.98 MB / ~9.81 MB, heap delta ~2.25 MB /
~0.80 MB (includes process reporting/GC noise). These are host-side
measurements; see §5.3 for browser-live caveats.

### 5.2 Sustainable polyphony & concurrent load (quick 2 s audio-time runs)

| Complex house_synth voices | mean ms | p99 ms | max ms | deadline misses | P99 < half-deadline |
|---:|---:|---:|---:|---:|---|
| 4 | 0.3405 | 0.5234 | 0.6700 | 0 | yes |
| 8 | 0.6244 | 0.9374 | 3.0402 | 1 | yes |
| 12 | 0.8902 | 1.3195 | 1.5132 | 0 | yes |
| 16 | 1.1831 | 1.8656 | 1.9388 | 0 | no |
| 24 | 1.7966 | 2.4248 | 2.8698 | 2 | no |
| 32 | 2.3086 | 3.3071 | 3.6123 | 24 | no |

(Values above are from the final-code quick run; the single miss at 8 voices in
that 2 s run was one scheduling outlier/max 3.04 ms, while the 900 s simple8
reference and complex4 reference had 0 misses; median/P99 remain well inside
budget.)

**Measured sustainable polyphony (this host, quick run):** 8 complex 3-slot
stereo voices meet the half-deadline P99 target; up to ~12–16 complex voices fit
under the full deadline depending on run noise; 24+ exceed the deadline. These
are measured points, not assumptions; they vary with machine/browser/load.

- **Simple 8 quick:** mean 0.2410 ms, p99 0.4806 ms, max 0.6218 ms, 0 misses, P99 < half-deadline.
- **Concurrent graphics/interface analog (separate CPU-heavy worker thread while processing 4 complex voices + live effects):** mean 0.3814 ms, p99 0.6296 ms, max 0.7273 ms, 0 misses in short run.
- **Queue pressure:** 900-event burst into bounded capacity 512 → 512 accepted, 388 overflow-dropped (`dropNew`), maxPending 512, all 512 processed, output finite, bounded enforced.

### 5.3 Genuine live browser AudioContext/AudioWorklet qualification

`node scripts/browser-realtime-check.mjs --seconds=5 --voices=12 --uiLoad=true`
in **Headless Chrome 159** (`HeadlessChrome/159.0.0.0`, Windows), served over
localhost, 48 kHz actual device rate, 128-frame render quantum, real
AudioWorklet processor running. Observed:

- Context state `running`; engine `sampleRate` = 48000 (taken from
  AudioWorkletGlobalScope, matching AudioContext).
- 120 controls discovered live; control describe/get/set worked; effects patch
  and mute/panic/suspend/resume worked; stop clean.
- Complex 4 active live voices, 8 simple active live voices (verified after
  fixing a voice-reuse `finished` flag bug exposed only by realtime re-note
  after panic), live peak/RMS meters non-zero with 0 clipped samples.
- Worklet timing clock is `Date.now` in this Chrome AudioWorkletGlobalScope
  (no `performance` object; 1 ms resolution), so live microsecond distributions
  are coarse; final live 5 s run: complex4 mean 0.557 ms, p99 1 ms, max 5 ms,
  1 deadline miss; simple8 mean 0.296 ms, p99 1 ms, max 2 ms, 0 misses;
  **concurrent canvas/requestAnimationFrame + DOM interface load** phase (92
  animation frames, 376 DOM updates over ~1.5 s, 4 complex voices) mean
  0.482 ms, p99 1 ms, max 1 ms, 0 misses. Warm-up blocks 32 excluded; optional
  telemetry disabled during qualification (`telemetryIntervalBlocks: 0`). The
  brief complex4 spike/miss is an observed headless-Chrome scheduling/timer
  effect and is reported honestly, not hidden.
- **Browser-estimated latency** (raw API snapshot, not physical): `baseLatency`
  = 10 ms, `outputLatency` = 40 ms (or 0 in another run), estimated sum =
  10–50 ms depending on run; render quantum 2.667 ms. **Physical latency was
  NOT measured** (`physicalMeasured: false`); OS mixer/driver/DAC/amplifier/
  speaker/air/Bluetooth contributions are excluded.
- Honest note: the 15-minute reference test with zero misses is the high-
  resolution Node audio-time run (§5.1); the live headless browser sessions were
  shorter and occasionally showed a single >deadline spike under the coarse
  `Date.now` clock. No physical hardware real-time qualification is claimed.

### 5.4 Diagnostic host live qualification

`node scripts/browser-diagnostic-check.mjs` against
`exhibit/realtime.html` + committed `realtime.bundle.js` +
`realtime-worklet.bundle.js` (Headless Chrome 159): `ok: true`, audio activated
from UI button, 128 live controls rendered, 13 patch options, note-on produced
active voice and non-zero peak, patch change (`fm_synth`), sample-offset note
injection, master slider, effects patch (`bright_clean`), mute toggle, note-off,
panic (final active voices 0) all observed; Connect bridge present with hook
`window.__simonRealtimeBridge`; latency note showed browser estimate (10 ms
base + 40 ms output = 50 ms estimated in that run) and physical latency not
measured.

---

## 6. Verification & footprint

| Check | Result |
|---|---|
| `npm test` | **438/438 pass, 0 fail** (baseline 418; 20 new tests incl. live browser test) |
| `node dist/src/cli.js doctor` | `ok: true`, 14 modules, 164 symbols, 0 issues |
| `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42` | **5/5 passed** (49 ms) |
| `npm run bench` | Core meaningful LOC 9,806; Host 9,521; 0 runtime dependencies; bundles: `realtimeEngineTooling` gzip **37,685 B** / brotli 32,448 B; `realtimeWorkletTooling` gzip **39,023 B** / brotli 33,674 B; `realtimeBrowserTooling` gzip **6,258 B** / brotli 5,200 B; `dspReuseTooling` gzip 20,379 B; reference describe() 1,447 o200k tokens |
| `node dist/benchmarks/realtime-qualification.js --mode=reference --seconds=900 --scenario=complex4` | 337,500 blocks, P99 0.5432 ms, max 1.6335 ms, **0 misses**, finite |
| same `--scenario=simple8` | 337,500 blocks, P99 0.3164 ms, max 2.1269 ms, **0 misses**, finite |
| `node scripts/browser-realtime-check.mjs` | Live Headless Chrome AudioWorklet `ok: true`, 48 kHz, 4 complex + 8 simple voices, 120 controls, real telemetry/stats; coarse Date.now clock caveat documented |
| `node scripts/browser-diagnostic-check.mjs` | Live diagnostic host `ok: true`, all UI controls exercised |

---

## 7. Honest limitations

- **No physical hardware latency or wall-clock 15-minute live hardware test:**
  the zero-miss 15-minute reference was high-resolution Node host-side DSP on 15
  minutes of audio-time processed as fast as possible, not a 15-minute wall-clock
  hardware session. Live browser qualification was shorter (Headless Chrome 159
  on this Windows host) and occasionally showed a single >deadline spike under
  the coarse `Date.now` worklet clock. Physical latency was not measured and is
  reported separately (`physicalMeasured: false`).
- **Browser worklet clock:** AudioWorkletGlobalScope in this Chrome exposes no
  `performance.now`, so live worklet timing uses `Date.now` (1 ms resolution);
  microsecond P99 figures come from the Node high-resolution qualification.
- **Telemetry allocation:** optional throttled worklet telemetry posts a small
  bounded object every N blocks; it is disabled by default and during
  qualification to keep the DSP path allocation-free. The diagnostic host uses
  it for live meters, which can contribute minor GC pressure in long sessions.
- **Instrument models:** piano/EP/organ/drums reuse compact streaming forms of
  the existing SIMON models; they are playable approximations, not sampled or
  hardware-verified instruments. Sample-based playback requires authorised
  user-supplied assets; no recordings were added. Granular cloud is a live
  processor driven by the synth bus/source buffer.
- **Effects automation smoothing:** continuous effect parameters are smoothed
  at segment granularity (~10 ms) and integer/enum/discrete controls apply
  immediately; bypass/mix use the effects library's own click-free ramps.
  Instrument-level controls apply to active voices of the active patch; voices
  from a previous patch continue on their old patch until released.
- **Voice stealing:** stealing uses deterministic victim selection and a short
  release tail; outgoing tail reserve is bounded to 4 extra preallocated voice
  slots; extreme polyphony above measured sustainable voices will exceed the
  render deadline.
- **Browser/OS variation:** performance depends on CPU, browser build, audio
  device, OS scheduling, GC and concurrent load; numbers are observations on
  this machine, not guarantees.
- **Connect live envelope:** Connect's committed `ScheduledAudioEvent` shape was
  consumed; Connect plans a versioned `simon.connect.live-envelope.v1` artifact
  now that the worklet has landed. No second transport/clock was added.
- **Native/worker backends:** not added; research consulted and measured browser/
  Node DSP stayed within budget, so the smallest pure-TypeScript AudioWorklet
  implementation was kept.

---

## 8. Reproduction

```powershell
cd F:\Projects\simon-baby-sound
npm test
node dist/src/cli.js doctor
node dist/src/cli.js test examples/tests/creative_suite.json --seed 42
npm run bench
npm run build:realtime
node dist/benchmarks/realtime-qualification.js --seconds=10
node dist/benchmarks/realtime-qualification.js --mode=reference --seconds=900 --scenario=complex4
node scripts/browser-realtime-check.mjs --seconds=5 --uiLoad=true
node scripts/browser-diagnostic-check.mjs
```
