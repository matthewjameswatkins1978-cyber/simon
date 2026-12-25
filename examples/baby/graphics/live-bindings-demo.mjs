/* SIMON-02-GRAPHICS-FINAL evidence: continuous per-frame typed named parameter
 * binding from Connect-shaped live envelope events, with visual freeze,
 * blackout, deterministic replay and baseline restore. Silent, deterministic,
 * bounded; uses only baby.graphics pure functions and structural Connect
 * envelopes (no Connect import, no clock, no model).
 *
 * Run after `npm run build`:
 *   node examples/baby/graphics/live-bindings-demo.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, "..", "..", "..");
const outDir = path.join(here, "out", "live");
fs.mkdirSync(outDir, { recursive: true });

const dist = (rel) => import(pathToFileURL(path.join(repoRoot, "dist", rel)).href);
const { liveBindings, liveParamSnapshot, liveEnvelopeValues, liveFrame } = await dist("src/baby/graphics/live.js");
const { mkEl, mkScene } = await dist("src/baby/graphics/element.js");
const { SVG_FUNCTIONS } = await dist("src/baby/graphics/svg.js");

const sha = (text) => `sha256:${createHash("sha256").update(text).digest("hex")}`;
const controls = (visualFrozen, blackoutLevel) => JSON.stringify({
  visualFrozen, blackoutLevel, stopAllMediaIssued: 0, holding: false,
});

const base = mkScene("#f3eddf", [
  mkEl({ shape: "circle", cx: 200, cy: 300, r: 40, fill: "#244d68", opacity: 0.9 }),
  mkEl({ shape: "rect", x: 100, y: 500, width: 220, height: 80, fill: "#a9432d", opacity: 0.6 }),
  mkEl({ shape: "text", x: 60, y: 120, content: "LIVE BINDING", size: 42, fill: "#182b3a", opacity: 1 }),
]);

const envelope = (seq, target, value, overrides = {}) => ({
  schema: "simon.connect.live-envelope.v1",
  seq,
  onsetSample: seq * 480,
  kind: "parameter",
  channel: 0,
  target,
  value,
  sourceId: "connect-demo",
  priority: 1,
  ...overrides,
});

const envelopeFrameA = JSON.stringify([
  envelope(1, "graphics.element.0.opacity", 0.2),
  envelope(2, "graphics.element.0.radius", 0.1),
  envelope(3, "graphics.element.0.opacity", 0.5),
  envelope(4, "graphics.element.2.opacity", 0.75),
]);
const envelopeFrameB = JSON.stringify([
  envelope(5, "graphics.element.0.opacity", 0.2),
  envelope(6, "graphics.element.0.radius", 0.45),
]);

const valuesA = liveEnvelopeValues(envelopeFrameA);
const valuesB = liveEnvelopeValues(envelopeFrameB);
const frameA = liveFrame(base, valuesA, 800, 600, "", controls(false, 0));
const frameFrozen = liveFrame(base, valuesB, 800, 600, frameA.heldSvg, controls(true, 0.5));
const frameUnfrozen = liveFrame(base, valuesB, 800, 600, frameFrozen.heldSvg, controls(false, 0));
const frameReplayA = liveFrame(base, valuesA, 800, 600, "", controls(false, 0));
const frameRestored = liveFrame(base, [], 800, 600, "", controls(false, 0));
const baselineSvg = SVG_FUNCTIONS.find((fn) => fn.name === "gfx.scene_svg").impl([base, 800, 600], {});
const frozenLiveScene = frameFrozen.liveScene;

fs.writeFileSync(path.join(outDir, "frame-a.svg"), frameA.svg, "utf8");
fs.writeFileSync(path.join(outDir, "frame-frozen.svg"), frameFrozen.svg, "utf8");
fs.writeFileSync(path.join(outDir, "frame-unfrozen.svg"), frameUnfrozen.svg, "utf8");
fs.writeFileSync(path.join(outDir, "frame-restored.svg"), frameRestored.svg, "utf8");

const report = {
  contract: "baby.graphics.live_bindings_evidence.v1",
  silent: true,
  bindings: liveBindings(base),
  registry: liveParamSnapshot(base),
  envelopeValuesA: valuesA,
  envelopeValuesB: valuesB,
  frameA: {
    applied: frameA.applied,
    svgSha: sha(frameA.svg),
    circleRadius: frameA.liveScene.elements[0].r,
    circleOpacity: frameA.liveScene.elements[0].opacity,
    textOpacity: frameA.liveScene.elements[2].opacity,
  },
  frameFrozen: {
    frozen: frameFrozen.frozen,
    blackoutLevel: frameFrozen.blackoutLevel,
    heldSvgSha: sha(frameFrozen.heldSvg),
    displayedSvgSha: sha(frameFrozen.svg),
    liveSceneCircleRadius: frozenLiveScene.elements[0].r,
    heldFrameUnchanged: frameFrozen.heldSvg === frameA.heldSvg,
    displayMatchesHeldWithBlackout: frameFrozen.svg.includes("data-visual-blackout=\"0.5\""),
  },
  frameUnfrozen: {
    svgSha: sha(frameUnfrozen.svg),
    liveSceneCircleRadius: frameUnfrozen.liveScene.elements[0].r,
    liveSceneCircleOpacity: frameUnfrozen.liveScene.elements[0].opacity,
  },
  deterministicReplay: {
    frameASvgIdentical: frameReplayA.svg === frameA.svg,
    frameAHeldIdentical: frameReplayA.heldSvg === frameA.heldSvg,
    appliedIdentical: JSON.stringify(frameReplayA.applied) === JSON.stringify(frameA.applied),
  },
  restore: {
    liveSceneBaselineSvgIdentical: sha(SVG_FUNCTIONS.find((fn) => fn.name === "gfx.scene_svg").impl([frameRestored.liveScene, 800, 600], {})) === sha(baselineSvg),
    restoredSvgSha: sha(frameRestored.svg),
    baselineSvgSha: sha(baselineSvg),
  },
  limits: [
    "no live clock in Graphics: frames are caller-driven and stateless",
    "bindings cover element opacity and circle radius only (pose remains on the existing pose.* surface)",
    "Connect envelopes are validated structurally (no Connect runtime import); no hardware/browser frame timing is claimed",
  ],
};
fs.writeFileSync(path.join(outDir, "live-bindings-evidence.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify({
  bindings: report.bindings.length,
  registryParams: report.registry.params.length,
  deterministicReplay: report.deterministicReplay,
  restoreBaseline: report.restore.liveSceneBaselineSvgIdentical,
  frozenHeldUnchanged: report.frameFrozen.heldFrameUnchanged,
  wrote: "examples/baby/graphics/out/live/*",
}, null, 2));
