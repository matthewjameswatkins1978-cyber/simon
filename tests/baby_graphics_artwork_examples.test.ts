/*
 * Regression for the editable GRAPHICS-003 artwork and animation examples.
 * The scene builders are plain local ESM; the test reaches them dynamically so
 * TypeScript does not turn the example layer into a runtime dependency.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
const existsFileSync = (p: string): boolean => existsSync(p);
import { resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { importSoundAnimationFold } from "../src/baby/graphics/music.js";
import { sampleGraphicsNames } from "./sampleGraphicsNames.js";

interface SceneLike {
  kind: string;
  background: string;
  elements: Array<Record<string, unknown>>;
}

interface ArtworkLike {
  width: number;
  height: number;
  seed: number;
  poisson: { accepted: number; attempts: number; exhausted: boolean };
  layers: Array<{ name: string; scene: SceneLike }>;
  flat: SceneLike;
}

interface StudyLike {
  width: number;
  height: number;
  fps: number;
  frames: SceneLike[];
  a: { xs: number[]; settledStep: number | null };
  b: { xs: number[]; settledStep: number | null };
}

const moduleUrl = pathToFileURL(
  resolve("examples/baby/graphics/lib/programmable-art-scenes.mjs"),
).href;
const examples = await import(moduleUrl) as {
  buildArtwork(fold: ReturnType<typeof importSoundAnimationFold>): ArtworkLike;
  buildSpringStudy(): StudyLike;
};
const fold = importSoundAnimationFold(JSON.parse(
  readFileSync("examples/baby/graphics/data/sound-animation-fold-v1.json", "utf8"),
));

test("Grammar of Weather is deterministic editable layered SVG source", () => {
  const first = examples.buildArtwork(fold);
  const replay = examples.buildArtwork(fold);
  assert.equal(first.width, 1200);
  assert.equal(first.height, 1500);
  assert.equal(first.seed, 803);
  assert.deepEqual(first.layers.map((layer) => layer.name), [
    "blue-noise-field", "pressure-fronts", "melodic-staff", "registration",
  ]);
  assert.ok(first.flat.elements.length > 200);
  assert.equal(first.flat.elements.length,
    first.layers.reduce((sum, layer) => sum + layer.scene.elements.length, 0));
  assert.equal(first.poisson.accepted, 340);
  assert.equal(first.poisson.exhausted, true, "the explicit point cap is reported honestly");
  assert.ok(first.poisson.attempts <= 240000);
  assert.equal(JSON.stringify(replay), JSON.stringify(first));

  const circles = first.flat.elements.filter((element) => element.shape === "circle");
  assert.ok(circles.length > 100);
  assert.ok(circles.every((element) =>
    Number(element.cx) > 0 && Number(element.cy) > 0 && Number(element.r) > 0));
  assert.ok(circles.some((element) => Number(element.cx) > 800));
  const polygons = first.flat.elements.filter((element) => element.shape === "polygon");
  assert.equal(polygons.length, 3);
  assert.ok(polygons.every((element) => (element.points as unknown[]).length >= 32));
  assert.ok(first.flat.elements.some((element) => element.shape === "text"
    && String(element.content).includes("A GRAMMAR OF WEATHER")));
});

test("Soft Machines studies two deterministic spring responses as editable frames", () => {
  const first = examples.buildSpringStudy();
  const replay = examples.buildSpringStudy();
  assert.equal(first.width, 800);
  assert.equal(first.height, 1000);
  assert.equal(first.fps, 12);
  assert.equal(first.frames.length, 24);
  assert.equal(first.a.xs.length, 24);
  assert.equal(first.b.xs.length, 24);
  assert.equal(first.a.settledStep, null);
  assert.equal(first.b.settledStep, null);
  assert.ok(first.a.xs[23]! > 0.99);
  assert.ok(first.b.xs[23]! > 0.99);
  assert.notEqual(first.a.xs[12], first.b.xs[12], "response values produce different motion");
  assert.equal(JSON.stringify(replay), JSON.stringify(first));

  for (const frame of first.frames) {
    assert.equal(frame.kind, "scene");
    const circles = frame.elements.filter((element) => element.shape === "circle");
    assert.ok(circles.every((element) => Number(element.cx) > 0 && Number(element.cy) > 0));
  }
  const firstCircles = first.frames[0]!.elements.filter((element) => element.shape === "circle");
  const lastCircles = first.frames[23]!.elements.filter((element) => element.shape === "circle");
  const movingA0 = firstCircles[firstCircles.length - 2]!;
  const movingA1 = lastCircles[lastCircles.length - 2]!;
  assert.ok(Number(movingA1.cx) > Number(movingA0.cx));
  assert.ok(Number(movingA1.cy) < Number(movingA0.cy));
});

test("the collection review keeps eight artworks and programmable studies together", () => {
  const review = JSON.parse(readFileSync(
    "examples/baby/graphics/out/collection/collection-review.json", "utf8",
  )) as { pieces: Array<{ name: string; warnings: string[] }> };
  assert.equal(review.pieces.length, 8);
  assert.ok(review.pieces.some((piece) => piece.name.startsWith("A Grammar of Weather")));
  assert.ok(review.pieces.some((piece) => piece.name.startsWith("The Expressive Machine")));
  const grammar = review.pieces.find((piece) => piece.name.startsWith("A Grammar of Weather"));
  assert.ok(grammar);
  assert.ok(!grammar.warnings.some((warning) => warning.includes("WCAG")))
});

test("the AI-first walkthrough demonstrates discovery, edits, shared parameter and replay", () => {
  const report = JSON.parse(readFileSync(
    "examples/baby/graphics/out/ai-first-walkthrough-report.json", "utf8",
  )) as {
    steps: {
      A_discovery: { functionCount: number; entryCount: number; exampleEntry: { symbolId: string } };
      B_create: { motifElements: number; eyes: { textObstructions: number } };
      C_namedEdits: { selectedStipple: number; editsAsRecordTransformsOnly: boolean };
      DE_parameter: { humanValue: number; sampledPressure: number };
      F_previewCommitReplay: { deterministicReplay: boolean; committed: string[] };
      G_structuredError: { code: string; message: string };
    };
  };
  assert.equal(report.steps.A_discovery.functionCount, report.steps.A_discovery.entryCount);
  assert.ok(report.steps.A_discovery.exampleEntry.symbolId.endsWith("#gfx.edit_element"));
  assert.ok(report.steps.B_create.motifElements > 0);
  assert.equal(report.steps.B_create.eyes.textObstructions, 0);
  assert.ok(report.steps.C_namedEdits.selectedStipple > 100);
  assert.equal(report.steps.C_namedEdits.editsAsRecordTransformsOnly, true);
  assert.equal(report.steps.DE_parameter.humanValue, 0.4);
  assert.equal(report.steps.DE_parameter.sampledPressure, 0.4);
  assert.equal(report.steps.F_previewCommitReplay.deterministicReplay, true);
  assert.ok(report.steps.F_previewCommitReplay.committed.every((file) => existsFileSync(file)));
  assert.equal(report.steps.G_structuredError.code, "INVALID_ARGUMENT");
});

test("the AI-first capability reference exists and is complete over the live surface", () => {
  const reference = readFileSync("docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md", "utf8");
  assert.ok(reference.includes("AI-First Capability Reference"));
  assert.ok(reference.includes("measured"), "constraints must carry measured refusal evidence");
  assert.ok(!reference.includes("neutralValue"), "probe harness artefacts must not leak into the reference");
  // every library function has a heading in the reference
  const fnNames = sampleGraphicsNames();
  for (const name of fnNames) {
    assert.ok(reference.includes(`### ${name}`), `reference must document ${name}`);
  }
});