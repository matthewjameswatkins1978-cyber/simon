/* SIMON-GRAPHICS-PREFREEZE-001 evidence: three distinct silent liquid-light
 * material states + persistent trails/feedback composition + checkpoint
 * roundtrip + actual timing/memory observations at stated grid sizes.
 * Deterministic, bounded, silent; no music, no model, no host clock claim.
 *
 * Run after `npm run build`:
 *   node examples/baby/graphics/material-liquid-light.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, "..", "..", "..");
const outDir = path.join(here, "out", "material");
fs.mkdirSync(outDir, { recursive: true });

const dist = (rel) => import(pathToFileURL(path.join(repoRoot, "dist", rel)).href);
const {
  materialControls, materialFieldCreate, materialStep, materialLiquidLight,
  materialTrailsCreate, materialTrailsStep, materialTrailsReset, materialHistoryCreate, materialHistoryPush,
  materialTrailsScene, materialCheckpointCreate, materialCheckpointExport, materialCheckpointImport,
  MAX_MATERIAL_CELLS, MAX_MATERIAL_HISTORY_FRAMES,
} = await dist("src/baby/graphics/material.js");
const { SVG_FUNCTIONS } = await dist("src/baby/graphics/svg.js");
const { COMPOSITION_FUNCTIONS } = await dist("src/baby/graphics/composition.js");

const svg = (fnName, args) => SVG_FUNCTIONS.find((f) => f.name === fnName).impl(args, {});
const composite = (args) => COMPOSITION_FUNCTIONS.find((f) => f.name === "gfx.svg_composite").impl(args, {});
const sha = (text) => `sha256:${createHash("sha256").update(text).digest("hex")}`;
const bytes = (value) => Buffer.byteLength(JSON.stringify(value), "utf8");

const baseControls = { heat: 0.35, viscosity: 0.45, diffusion: 0.45, agitation: 0.25, flow: 0.25 };
const states = [
  { name: "laminar", style: "laminar", seed: 101, heat: 0.4, controls: baseControls,
    gesture: { x: 0.35, y: 0.55, radius: 0.24, ink: 0.7, heat: 0.3, force: 0.25 }, steps: 12 },
  { name: "plume", style: "plume", seed: 202, heat: 0.9, controls: { heat: 0.9, viscosity: 0.35, diffusion: 0.35, agitation: 0.45, flow: 0.15 },
    gesture: { x: 0.5, y: 0.7, radius: 0.22, ink: 0.8, heat: 0.8, force: 0.35 }, steps: 14 },
  { name: "caustic", style: "caustic", seed: 303, heat: 0.7, controls: { heat: 0.25, viscosity: 0.2, diffusion: 0.6, agitation: 0.85, flow: 0.55 },
    gesture: { x: 0.7, y: 0.4, radius: 0.2, ink: 0.9, heat: 0.4, force: 0.75 }, steps: 16 },
];

const stateReports = [];
const rendered = {};
for (const state of states) {
  let field = materialFieldCreate(16, 12, state.seed, state.heat);
  for (let i = 0; i < state.steps; i++) field = materialStep(field, state.controls, [state.gesture]);
  const scene = materialLiquidLight(field, state.style, 640, 480);
  const svgText = svg("gfx.scene_svg", [scene, 640, 480]);
  const filename = `state-${state.name}.svg`;
  fs.writeFileSync(path.join(outDir, filename), svgText, "utf8");
  rendered[state.name] = { field, scene, svg: svgText };
  stateReports.push({
    name: state.name,
    style: state.style,
    seed: state.seed,
    steps: state.steps,
    controls: state.controls,
    gesture: state.gesture,
    elements: scene.elements.length,
    background: scene.background,
    svgBytes: svgText.length,
    svgSha256: sha(svgText),
    stateJsonBytes: bytes(field),
    contract: field.contract,
  });
}

/* Persistent feedback/trails + history + checkpoint composition demo. */
let feedbackField = materialFieldCreate(16, 12, 909, 0.7);
let trails = materialTrailsCreate(feedbackField);
let history = materialHistoryCreate(feedbackField, MAX_MATERIAL_HISTORY_FRAMES);
const feedbackControls = { heat: 0.55, viscosity: 0.35, diffusion: 0.45, agitation: 0.55, flow: 0.35 };
const feedbackGesture = { x: 0.5, y: 0.6, radius: 0.22, ink: 0.65, heat: 0.5, force: 0.55 };
const trailCounts = [];
for (let i = 0; i < 15; i++) {
  const phase = i / 14;
  const gesture = { ...feedbackGesture, x: 0.2 + phase * 0.6, y: 0.65 - Math.sin(phase * Math.PI) * 0.25 };
  feedbackField = materialStep(feedbackField, feedbackControls, [gesture]);
  trails = materialTrailsStep(trails, feedbackField, 0.82);
  history = materialHistoryPush(history, feedbackField);
  trailCounts.push({ step: feedbackField.step, nonZeroTrailCells: trails.values.filter((v) => v > 0.01).length });
}
const liquidScene = materialLiquidLight(feedbackField, "caustic", 640, 480);
const trailScene = materialTrailsScene(trails, feedbackField, "caustic", 640, 480);
const feedbackSvg = composite([
  640, 480, "#051a2d",
  [
    { name: "trails", scene: trailScene, opacity: 0.8, matrix: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } },
    { name: "liquid", scene: liquidScene, opacity: 0.92, matrix: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } },
  ],
]);
fs.writeFileSync(path.join(outDir, "feedback.svg"), feedbackSvg, "utf8");
const checkpoint = materialCheckpointCreate(feedbackField, trails, history);
const checkpointText = materialCheckpointExport(checkpoint);
const restored = materialCheckpointImport(checkpointText);
const restoredSvg = svg("gfx.scene_svg", [materialLiquidLight(restored.field, "caustic", 640, 480), 640, 480]);
const resetTrails = materialTrailsReset(restored.trails);
const resetTrailsZero = resetTrails.values.every((v) => v === 0);
fs.writeFileSync(path.join(outDir, "material-checkpoint.json"), checkpointText, "utf8");

/* Actual timing/memory observations at stated grid sizes (24x16 and 32x32). */
function measure(gridW, gridH, steps = 20) {
  const field0 = materialFieldCreate(gridW, gridH, 4242, 0.6);
  const controls = { heat: 0.5, viscosity: 0.4, diffusion: 0.45, agitation: 0.4, flow: 0.3 };
  const gesture = { x: 0.45, y: 0.55, radius: 0.22, ink: 0.6, heat: 0.4, force: 0.5 };
  const heapBefore = process.memoryUsage().heapUsed;
  let field = field0;
  const t0 = performance.now();
  for (let i = 0; i < steps; i++) field = materialStep(field, controls, [gesture]);
  const stepMs = performance.now() - t0;
  const t1 = performance.now();
  const scene = materialLiquidLight(field, "plume", 640, 480);
  const renderedSvg = svg("gfx.scene_svg", [scene, 640, 480]);
  const renderMs = performance.now() - t1;
  const heapAfter = process.memoryUsage().heapUsed;
  return {
    grid: `${gridW}x${gridH}`,
    cells: gridW * gridH,
    steps,
    stepMsTotal: Number(stepMs.toFixed(3)),
    stepMsMean: Number((stepMs / steps).toFixed(4)),
    renderMs: Number(renderMs.toFixed(3)),
    renderSvgBytes: renderedSvg.length,
    renderElements: scene.elements.length,
    stateJsonBytes: bytes(field),
    stateNumericPayloadBytes: gridW * gridH * 4 * 8,
    observedHeapDeltaBytes: heapAfter - heapBefore,
    note: "single-run observation on this Windows machine; not a real-time fps or hardware qualification claim",
  };
}
const measurements = [measure(24, 16), measure(32, 32)];

const report = {
  contract: "baby.graphics.material_liquid_light_evidence.v1",
  silent: true,
  node: process.version,
  platform: process.platform,
  controls: materialControls(),
  limits: {
    maxCells: MAX_MATERIAL_CELLS,
    maxHistoryFrames: MAX_MATERIAL_HISTORY_FRAMES,
    maxGestures: 32,
    renderElementCap: 400,
  },
  states: stateReports,
  distinctStateSvgHashes: new Set(stateReports.map((s) => s.svgSha256)).size,
  feedback: {
    steps: feedbackField.step,
    historyCount: history.count,
    historyFrames: history.frames.length,
    trailNonZeroSeries: trailCounts,
    liquidElements: liquidScene.elements.length,
    trailElements: trailScene.elements.length,
    compositeBytes: feedbackSvg.length,
    compositeSha256: sha(feedbackSvg),
    checkpointChars: checkpointText.length,
    checkpointRoundtripIdentical: materialCheckpointExport(restored) === checkpointText,
    restoredRenderIdentical: restoredSvg === svg("gfx.scene_svg", [materialLiquidLight(feedbackField, "caustic", 640, 480), 640, 480]),
    resetTrailsZero,
  },
  measurements,
  limitations: [
    "Economical artistic advection/diffusion approximation, not a physically accurate fluid solver; not real-time fps or hardware-qualified.",
    "Host owns clocks, frame scheduling, display brightness/flash safety and physical installation safety; no strobe defaults.",
    "Reaction-diffusion (Gray-Scott/Pearson) deferred: not required for this bounded slice; local bounded Laplacian/bilinear helpers flagged to Maths for post-freeze consolidation.",
  ],
};

fs.writeFileSync(path.join(outDir, "material-evidence.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify({
  states: stateReports.length,
  distinctStates: report.distinctStateSvgHashes,
  feedbackTrailSteps: feedbackField.step,
  historyFrames: history.frames.length,
  checkpointRoundtripIdentical: report.feedback.checkpointRoundtripIdentical,
  restoredRenderIdentical: report.feedback.restoredRenderIdentical,
  measurements,
  wrote: "examples/baby/graphics/out/material/*",
}, null, 2));
