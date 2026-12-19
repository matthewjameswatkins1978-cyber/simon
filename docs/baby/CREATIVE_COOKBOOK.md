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
- `executePatch({ graph, registry, kernels, steps, dtMs, events, eventDelivery: "timestamp_gated", mediaHandles })`:
  - Validates compatibility, cycles, capabilities, and `MediaHandleRegistry` handles across **all** routes before step 0 and before any host kernel runs.
  - `eventDelivery: "timestamp_gated"` delivers each queued event only when `(time.n / time.d) <= (step * dtMs) / 1000`.
- `exportBabyProject({ graph, registry, title, render })` / `importBabyProject(cartridge, { registry })` / `runBabyProject(loaded, { registry, kernels })` -> portable `simon.cartridge.v1` save/reopen with component pin verification and transient handle refusal.

---

## 5. Runnable Integrated Demos

```bash
npm run build

# 1. Harmonic Engraving (120 BPM, 4 bars, 8.0 s)
node examples/baby/harmonic_engraving/generate.mjs
node examples/baby/harmonic_engraving/replay.mjs examples/baby/harmonic_engraving/out/harmonic_engraving.cartridge.json

# 2. Velvet Funk (98 BPM, 9 bars, ~22.04 s, continuous synced MP4 + WAV + MIDI + SVG/PNG)
node examples/baby/velvet_funk/generate.mjs
node examples/baby/velvet_funk/replay.mjs examples/baby/velvet_funk/out/velvet_funk.cartridge.json
```
