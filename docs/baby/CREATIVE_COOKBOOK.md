# Simon Baby Collection — Creative Cookbook (AI & Human Guide)

**Frameworks:** `baby.maths` · `baby.sound` · `baby.graphics` · `baby.connect`  
**Workflow:** `discover -> compose -> connect -> inspect -> render -> save -> reopen -> modify -> replay`

Each Baby framework is standalone, browser + Node pure (zero `node:*`, `eval`, or runtime dependencies), and deterministic from explicit seeds and rational timebases.

---

## 1. Baby Maths (`src/baby/maths/`)
Generate bounded control signals, path traces, and offline spectral analysis:
- `lfoControl({ waveform: "triangle", freqHz, amp, dt, steps, phaseTurns })` -> frozen `baby.maths.control-signal.v1` in `[-1, 1]`.
- `adsrControl({ attackT, decayT, sustainT, releaseT, sustain, dt, level })` -> piecewise-linear envelope.
- `runOscillator({ omega0, gamma, dt, x0, v0 }, steps)` + `phasePlanePoints(traj)` -> damped harmonic spiral + phase-plane points.
- `traceControl({ path: "spiral", ... })` + `fieldAlongPath(field, trace)` -> planar path traces & 2-D field sampling.
- `analyzeSpectrum(samples, { sampleRateHz, windowSize, topK })` -> bounded Hann/boxcar FFT dominant carrier analysis.
- `fromMathsAnalysisReport(explainTrajectory(traj), numericMetrics)` -> lossless conversion to `AnalysisReport` / `TYPE_ANALYSIS_REPORT`.

## 2. Baby Sound (`src/baby/sound/` & `src/host/baby-sound-*.ts`)
Compose multi-bar arrangements, voice chords, manipulate 12-bit samples, and inspect with Artificial Ears:
- `buildVelvetFunk()` / `velvetFunkScore()` -> 9-bar jazz-funk arrangement at `98 BPM` with `house_push` 1/80 groove.
- `buildFourBarDemo()` + `buildScore(pattern, "12-edo", tempoBpm)` -> 4-bar demo score.
- `eventsForGraphicsFold(score.events, "velocity" | "accent")` -> rational beat-indexed event fold for Baby Graphics.
- `encodeMidi(score, ppq)` -> Standard MIDI bytes; `renderBabyScore(score, grants, { sampleRate, samplerBank })` -> host-granted WAV + PCM.
- `analyseScore(score)` & `analyseSamples(samples, sampleRate, clipped)` -> Artificial Ears score + audio reports.

## 3. Baby Graphics (`src/baby/graphics/` & `src/host/baby-graphics-preview.ts`)
Build editable ink/press/geometry plates, synchronised animations, and Artificial Eyes reports:
- `gfx.ink_hatch`, `gfx.press_woodcut`, `gfx.geometry_wallpaper`, `gfx.transform_scene` -> procedural vector scenes.
- `gfx.event_fold_value(fold, tempoBpm, fps, beatRat)` + `gfx.beat_keyframe_value(track, tempoBpm, fps, beatRat)` -> rational-time animation evaluation.
- `gfx.scene_svg(scene, width, height)` / `gfx.art_svg(art)` -> editable SVG output.
- `createBabyGraphicsPreviewHost().executors["gfx.render_art_preview_png"]([id, art, w, h])` -> raster PNG preview (up to `512x512`).
- `gfx.analyse_scene(scene, subjectId)` -> Artificial Eyes structural, symmetry, and obstruction metrics.

## 4. Baby Connect (`src/baby/connect/`)
Discover ports, repair mismatches, route modulation, enforce handle boundaries, and save/reopen portable cartridges:
- `describePatch(graph, registry)` -> AI-first discovery of nodes, port mismatches, and suggested adapters.
- `repairWires(graph, [{ wireId, adapterIds }], registry)` -> inserts explicit adapter nodes (e.g. `bipolar_to_norm`).
- `executePatch({ graph, registry, kernels, steps, dtMs, events, eventDelivery: "timestamp_gated" | "timestamp_gated_burst", mediaHandles })`:
  - Validates compatibility, cycles, capabilities, and `MediaHandleRegistry` handles across **all** routes before step 0 and before any host kernel runs.
  - `eventDelivery: "timestamp_gated"` delivers one queued event per step when `(time.n / time.d) <= (step * dtMs) / 1000`.
  - `eventDelivery: "timestamp_gated_burst"` drains all due events at `(time.n / time.d) <= (step * dtMs) / 1000` (bounded by queue capacity and `limits.maxEvents`), delivering a single `EventValue` or `EventValue[]` for simultaneous chord/drum bursts.
- `exportBabyProject({ graph, registry, title, render })` / `importBabyProject(cartridge, { registry })` / `runBabyProject(loaded, { registry, kernels })` -> portable `simon.cartridge.v1` save/reopen with component pin verification and transient handle refusal.

---

## 5. Runnable Integrated Demos

```bash
npm run build

# 1. Harmonic Engraving (120 BPM, 4 bars, 8.0 s)
node examples/baby/harmonic_engraving/generate.mjs
node examples/baby/harmonic_engraving/replay.mjs examples/baby/harmonic_engraving/out/harmonic_engraving.cartridge.json

# 2. Velvet Funk — Revision A (98 BPM, 9 bars, ~22.04 s, continuous synced MP4 + WAV + MIDI + SVG/PNG)
node examples/baby/velvet_funk/generate.mjs
node examples/baby/velvet_funk/replay.mjs examples/baby/velvet_funk/out/velvet_funk.cartridge.json

# 3. Velvet Funk — Revision B (98 BPM, 9 bars, ~22.04 s, attenuated C keys + final ensemble hit)
node examples/baby/velvet_funk_revb/generate.mjs
node examples/baby/velvet_funk_revb/replay.mjs examples/baby/velvet_funk_revb/out/velvet_funk_revb.cartridge.json

# 4. The Expressive Machine (108 BPM, 8 bars, ~17.78 s, MIDI 2.0 UMP/MCF + MIDI 1.0 + WAV + SVG/PNG)
node examples/baby/expressive_machine/generate.mjs
node examples/baby/expressive_machine/replay.mjs examples/baby/expressive_machine/out/expressive_machine.cartridge.json
```

---

## 6. Known Protocol & Transport Boundaries

- **MIDI 2.0 UMP & MCF vs Hardware Transport:** `simon-lang/baby/midi2` (`src/host/baby-sound-midi2.ts`) and `src/baby/sound/mcf.ts` provide verified offline UMP Channel Voice encode/decode and RIFF `RMID` MIDI Clip File support. Live OS/WebMIDI hardware transport, device enumeration, and MIDI-CI / UMP Endpoint Discovery & Protocol Negotiation remain unimplemented and unqualified.
