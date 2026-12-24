# SIMON-SOUND-REUSE-001 — Implementation Receipt

**Commission:** SIMON-SOUND-REUSE-001 (canonical issue #7)
**Owner:** Pi Sound (`baby/sound-001`)
**Authority:** Matthew Watkins · **Coordinator:** Lucy
**Baseline:** `5b06b559df` (`SIMON-SOUND-THEORY-INSTRUMENTS-002`)
**Source depot:** `F:\Projects\SIMON-Sound-Reuse-001` (source-only rescue kit, 24 December 2026)
**Runtime dependencies:** 0 (`package.json` has no `dependencies` field)

No legacy plugin wrappers, proprietary SDKs, external frameworks, sample
recordings, original musical demos or paid services were imported. All
processing is offline and bounded; no real-time claim is made.

---

## 1. What was implemented

| Module | Delivered capability |
|---|---|
| `src/host/baby-sound-effects.ts` | Typed mono/stereo block contract: `prepare(sampleRate, maxBlockFrames)`, `process(left, right|null, frames)`, `reset()`, `setParameter`/`getParameter`, `setMix`, `setBypass`, `getState()` with latency/tail/memory budgets and deterministic descriptors. Preallocated dry buffers; linear click-free bypass and dry/wet ramps; finite parameters clamped to declared ranges, non-finite rejected. Kernels: **SVF** (DaisySP double-sampled state-variable filter, low/high/band/notch/peak), **dcblock**, **delay** (<=2 s fractional circular delay + feedback low-pass), **chorus** (DaisySP two-engine triangle-LFO chorus), **phaser** (DaisySP 1–8 pole all-pass phaser, per-channel state), **reverb** (Dattorro FDN adapted from el-visio), **dynamics** (mda compressor/expander/limiter/gate), **leslie** (mda two-way rotary speaker), **tape** (Airwindows FromTape IIR/midroller/bridge-rectifier colour). |
| `src/host/baby-sound-effects.ts` (rack section) | `createEffectsRack(config)`: separate per-channel **inserts**, **pre**, **post**, **sends** (distinct wet bus, return mix), **parallel** branches with dry mix, and **master** chain; `processFull` documents insert→pre→post→master order; bounded effect count (32); preallocated stage scratch buffers; aggregate state memory/latency/tail/effect count. |
| `src/host/baby-sound-oscillators.ts` | `createOscillatorBank`: up to **3 configurable slots** (`analog`, `fm`, `wavetable`, `noise`), each with enabled/level/pan/phase offsets (left + optional right)/detune/path (`main`/`aux`/`both`)/timbre/morph/harmonics/fm controls; **dual stereo main/aux paths**. Analogue slot: PolyBLEP-band-limited variable saw/pulse with Plaits-inspired detuned auxiliary voice and variable pulse width. FM/PM slot: 2× oversampled 2-op FM with feedback, sub oscillator and high-frequency index taming. Wavetable slot: generated non-recording built-in tables (sine/triangle/saw/square/organ) and harmonic-formula bank morph, 9 band-limited mip levels, user-authored table upload (validated, resampled, FFT band-limited mips). Noise slot: deterministic seeded white→coloured noise. |
| `src/host/baby-sound-granular.ts` | `createGranularProcessor`: Clouds-inspired circular capture buffer, `loadSource` for authorised user buffers, live input capture, `setFrozen` freeze semantics, deterministic seeded grain scheduling with bounded max grains (<=64), triangle/Hann window blend, position/spread/pitch/density/size/stereo-spread/mix controls, overlap-add stereo output, bounded memory/tail. |
| `src/host/baby-sound-dsp.ts` | Unified re-export surface for the three modules. |
| `THIRD_PARTY_NOTICES.md` | Attribution manifest: exact imported source paths, Git blob SHA-1 + SHA-256 pins, licence evidence, full copyright/permission texts, adaptations, exclusions, and notes on removed wrappers/SDKs/dither. |
| `benchmarks/dsp-reuse.ts` | Reproducible CPU/memory/typed-array and browser ESM gzip/brotli budget measurements. |
| `scripts/browser-dsp-check.mjs` | Actual headless Chrome/Edge browser-host smoke execution of effects, rack, oscillator bank and granular processor. |

Existing core keyboards, drums, sampler, theory engine and FRONTIER-001 HPSS/WSOLA
remain unchanged. No sampled guitar/bass requirement was added.

---

## 2. Kernel selection and fidelity evidence

- **Chosen reverb:** Dattorro (compact MIT feedback delay network, fixed magic
  delay lengths normalized to sample rate) over Airwindows MatrixVerb
  (VST-derived, larger state). MatrixVerb source was inspected only and not
  imported.
- **First-priority kernels all implemented:** DaisySP chorus, phaser, SVF,
  delay/dcblock; Dattorro reverb; mda dynamics and rotary Leslie; Airwindows
  from-tape colour. All were genuine gaps (Baby Sound's prior host DSP had
  FFT/transient/sampler/OLA/WSOLA/HPSS, no effects rack/filter/chorus/phaser/
  reverb/dynamics/Leslie/tape).
- **Upstream numeric baselines (48 kHz, 0.5 impulse, 48k samples):**
  - SVF low-pass sum: implementation **0.98074362** vs `checks/RESULTS.txt` **0.980743809**.
  - Chorus sum: **0.28252297** vs **0.282522541**.
  - Phaser sum: **0.71914892** vs **0.719148925**.
  - Dattorro raw stereo sums: left **~166.8**, right **~164.2** vs **166.474754** / **165.508703** (within 2%; difference from upstream fixed-buffer/delay normalization documented in notices).
- **Sample-rate handling:** Daisy delay buffers and Dattorro delay lengths scale
  from their 48 kHz references and were exercised at 8, 16, 24, 44.1, 48 and
  96 kHz; all effects produce finite non-zero responses.

---

## 3. Tests added (all passing in full suite)

Full suite: **418/418 pass, 0 fail** (baseline 398/398; **20 new tests** across effects, oscillators and granular).

| File | Tests | Coverage |
|---|---|---|
| `tests/baby_sound_effects.test.ts` | 11 | Contract/validation/parameter bounds; bit-exact dry at mix=0 and reset bypass; reset determinism; DaisySP baseline impulse sums; Dattorro baseline sums/decorrelation/sr scaling; independent DFT tone-oracle SVF frequency/mode response; delay timing/feedback and DC blocker; compression/limiter + Leslie/tape stability; finite extreme parameters; click-free bypass + block-partition invariance (varied block sizes); mono fold vs stereo fold; rack stage separation, sends/parallel/master, full-route equivalence, rack limits. |
| `tests/baby_sound_oscillators.test.ts` | 5 | 3-slot config/validation/dual main-aux routing/pan/stereo phase offsets/reset; block-partition invariance and determinism; PolyBLEP alias suppression vs fundamental; FM index effects, wavetable built-in/user tables and validation; deterministic seeded noise + colour morph darkening + clamping. |
| `tests/baby_sound_granular.test.ts` | 4 | Config/source validation and recent-window retention; frozen-source deterministic grains/seed/reset; mix=0 dry, block-partition invariance, stereo spread; live capture, freeze semantics, extreme-parameter boundedness. |

Numeric stimuli are synthetic sine/impulse/noise and generated non-recording
wavetables only; no original musical demo or protected audio was used.

---

## 4. Actual measurements (local host, 48 kHz, 256-frame blocks, 1 s stereo)

From `node dist/benchmarks/dsp-reuse.js` (single-run local timings; offline
quality only, not a real-time qualification):

| Processor | CPU ms per 1 s audio | State memory bytes |
|---|---:|---:|
| SVF | 4.06 | 3,072 |
| DC block | 1.60 | 3,072 |
| Delay (2 s capacity) | 2.39 | 1,051,648 |
| Chorus | 8.29 | 35,840 |
| Phaser (4 poles stereo) | 9.46 | 265,216 |
| Dattorro reverb | 23.33 | 343,040 |
| Dynamics | 3.03 | 3,072 |
| Leslie | 3.79 | 3,876 |
| Tape | 10.25 | 3,536 |
| Rack (7 effects: insert SVF+chorus, pre tape, post phaser, send reverb, parallel dynamics, master dynamics) | 46.47 | 656,848 |
| Oscillator bank (3 slots + aux) | 107.30 | 23,040 |
| Granular (frozen 1 s buffer, 30 grains/s, 70 ms) | 18.77 | 193,536 |

All measured outputs were finite and within bounded peaks.

**Browser ESM bundle budgets** (esbuild, browser platform, minified):

| Entry | gzip | brotli |
|---|---:|---:|
| `src/host/baby-sound-effects.ts` | 14,631 B | 12,657 B |
| `src/host/baby-sound-oscillators.ts` | 8,837 B | 7,511 B |
| `src/host/baby-sound-granular.ts` | 6,468 B | 5,401 B |
| `src/host/baby-sound-dsp.ts` (combined re-export) | 20,037 B | 17,387 B |

`npm run bench` now also reports `dspReuseTooling` gzip/brotli in the standard
packaging table.

**Actual browser host behavior:** `node scripts/browser-dsp-check.mjs` bundled
`src/host/baby-sound-dsp.ts` and executed it in Headless Chrome 159
(`HeadlessChrome/159.0.0.0`, Windows). Observed: all tested effects (SVF,
chorus, phaser, reverb, dynamics, Leslie, tape), rack (`processFull` +
`processSend`), 3-slot oscillator bank with aux path, and granular processor
returned finite non-zero/expected output with memory state reported (e.g.
effects 6–116 KB state at 16 kHz; rack peak 0.3474 with 396,288 B state;
oscillator bank peak 0.9741 with 23,040 B; granular peak 0.3019 with 17,536 B;
`finite: true`). No browser-only executable path is required.

---

## 5. Coordination via Pi Intercom

- **Connect (`baby/connect-001` @ `17bfe18`):** confirmed frozen capture event
  format, rational quarter-beats, `SharedClock.schedule` ownership and the
  versioned `simon.connect.param-registry.v1` snapshot envelope for persisting
  parameters. SIMON keeps scheduling/transport out of DSP; rack/effect
  parameters and bypass/mix are plain deterministic values and state is exposed
  through `getState()` for snapshot persistence. No competing clock added.
- **Maths (`baby/maths-001` @ `8934024`):** supplied oracle map (FFT/spectrum
  conventions, one-pole/biquad analytic responses, stats) and confirmed no
  analytic oracle exists for SVF/phaser/chorus/reverb/tape/dynamics, so tests
  use independent direct-DFT tone magnitude plus impulse/stability/partition
  checks and the upstream numeric smoke baselines. No Sound DSP was duplicated
  in Maths and no cross-worktree runtime imports were added.

---

## 6. Honest limitations

- Offline block processing only; no AudioWorklet/real-time callback qualification
  or measured live-device latency. CPU figures are single-run local desktop
  Node measurements, not representative of embedded hardware.
- Model approximations/adaptations are documented in `THIRD_PARTY_NOTICES.md`
  (e.g. FromTape dither omitted; Dattorro output trim/sample-rate normalization;
  mda Leslie mono-send average and block-invariant LFO accumulation; Daisy
  chorus/phaser stereo state duplication). They are not bit-for-bit VST ports.
- Dattorro wet output is intentionally trimmed (default `output` 0.6 with 0.1
  internal tap scale) to keep headroom; raw upstream sum comparison is documented.
- Numeric smoke baselines are impulse-energy checks, not sound-quality or
  perceptual acceptance. Matthew will play and judge instruments/presets.
- No polyphonic pitch tracking/neural DSP was added; purely deterministic
  synthesis/effects. No sample libraries or firmware were imported.
- Upstream commit hashes were not present in the supplied manifest; provenance is
  pinned by the manifest's verified Git blob SHA-1 + SHA-256 per source file.
- Signed GNU/other rejected or held-back sources (Soundpipe, sndkit, Freeverb,
  Faust, STK, Signalsmith, Surge XT, ChowTape, ZynAddSubFX) were not imported.
- Review request: implementation is ready for Lucy/Matthew review at this
  branch revision; no main merge performed.

---

## 7. Reproduction

```powershell
cd F:\Projects\simon-baby-sound
npm test
npm run bench
node dist/benchmarks/dsp-reuse.js
node scripts/browser-dsp-check.mjs
```
