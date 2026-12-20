import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

import {
  ALL_BABY_CONTRIBUTIONS,
  createIntegratedBabyEcosystem,
} from "../src/baby/registry.js";
import {
  admitBabyWorkload,
  AnalysisReport,
  assertNoTransientHandles,
  createBabyComponentPin,
  fromMathsAnalysisReport,
  isValidSha256Digest,
  MediaHandleRegistry,
  toSimonAnalysisReport,
  TYPE_ANALYSIS_REPORT,
  TYPE_FIELD_EXPR_WIRE,
  TYPE_MEDIA_HANDLE_REF,
  verifyComponentPins,
} from "../src/baby/shared/index.js";
import {
  connectRegistry,
  executePatch,
  exportBabyProject,
  importBabyProject,
  type NodeKernel,
  type PatchGraph,
  runBabyProject,
  runConnectDemo,
} from "../src/baby/connect/index.js";
import {
  explainTrajectory,
  oscControlSignal,
  runOscillator,
} from "../src/baby/maths/index.js";
import {
  analyseScore,
  buildFourBarDemo,
  encodeMidi,
  eventsForGraphicsFold,
} from "../src/baby/sound/index.js";
import {
  analyseSamples,
  BABY_RENDER_CAPABILITY,
  renderBabyScore,
} from "../src/host/baby-sound-render.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";
import { EYES_FUNCTIONS } from "../src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../src/host/baby-graphics-preview.js";
import { sha256Hex } from "../src/core/hash.js";
import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { makeRat } from "../src/core/rational.js";
import { DEFAULT_LIMITS, type PureFnContext, type SimonValue, TYPE_NUM } from "../src/core/types.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { validateLibraryEcosystem } from "../src/library/validate.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("Integration: all four BabyFrameworkContributions register cleanly and pass doctor validation", () => {
  assert.equal(ALL_BABY_CONTRIBUTIONS.length, 4);
  const reg = createIntegratedBabyEcosystem();
  const report = validateLibraryEcosystem(reg.ecosystem, {
    pureLibraries: [...ALL_STD_LIBRARIES, ...reg.pureLibraries],
    manifests: reg.manifests,
    docs: reg.docs,
    executeExamples: true,
  });
  assert.equal(report.ok, true);
  assert.equal(report.issues.filter((i) => i.severity === "error").length, 0);
  assert.ok(report.modulesChecked >= 16);
  assert.ok(report.symbolsChecked >= 200);
  assert.ok(report.examplesChecked >= 5);
});

test("Integration: closed wire shapes, 64-hex SHA-256 validation, and MediaHandleRegistry caps/TTL", () => {
  // Closed SimonType record shapes
  assert.equal(TYPE_ANALYSIS_REPORT.kind, "record");
  if (TYPE_ANALYSIS_REPORT.kind === "record") {
    assert.ok("metrics" in TYPE_ANALYSIS_REPORT.fields);
  }
  assert.equal(TYPE_FIELD_EXPR_WIRE.kind, "record");
  assert.equal(TYPE_MEDIA_HANDLE_REF.kind, "record");

  const wireReport = toSimonAnalysisReport({
    subjectId: "test_subject",
    framework: "maths",
    kind: "numerical",
    metrics: {
      peak: { value: 0.95, unit: "norm", precision: "approximate" },
      converged: { value: true, unit: "none", precision: "exact" },
    },
    descriptors: ["spiral"],
    warnings: [],
    uncertainty: ["float64"],
  });
  assert.equal(wireReport.metrics.length, 1);
  assert.equal(wireReport.metrics[0]?.name, "peak");
  assert.ok(wireReport.descriptors.includes("converged=true"));

  // 64-hex SHA-256 enforcement
  assert.equal(isValidSha256Digest("sha256:abc123"), false);
  const goodDigest = `sha256:${sha256Hex("valid-impl")}`;
  assert.equal(isValidSha256Digest(goodDigest), true);

  const contract = {
    componentId: "baby.maths.test_pin",
    version: "1.0.0",
    implementationDigest: goodDigest,
    framework: "maths" as const,
    purpose: "pin test",
    status: "experimental" as const,
    inputs: [],
    outputs: [],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none" as const,
  };
  const pin = createBabyComponentPin(contract);
  const badPinCheck = verifyComponentPins(
    [{ ...pin, implementationDigest: "sha256:abc123" }],
    new Map([[contract.componentId, contract]])
  );
  assert.equal(badPinCheck.ok, false);
  if (!badPinCheck.ok) assert.equal(badPinCheck.code, "INVALID_COMPONENT_DIGEST");

  // MediaHandleRegistry aggregate count, memory caps, token IDs, and TTL expiry
  const hreg = new MediaHandleRegistry({ maxHandles: 2, maxTotalBytes: 2048, defaultTtlOps: 5 });
  const h1 = hreg.register("audio", "s1", 1024);
  assert.ok(!/^mh_audio_1$/.test(h1.id), "Handle ID must not be plain sequential");
  assert.throws(() => hreg.register("raster", "s1", 1025), /HANDLE_MEMORY_LIMIT/);
  const h2 = hreg.register("raster", "s1", 1024);
  assert.equal(hreg.verify(h2, "s1", "raster").ok, true);
  assert.throws(() => hreg.register("audio", "s1", 0), /HANDLE_COUNT_LIMIT/);

  hreg.advanceClock(5);
  const expired = hreg.verify(h1, "s1", "audio");
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, "HANDLE_EXPIRED");
});

test("Integration: 4-framework Harmonic Engraving pipeline, save/reopen replay, and negative refusals", () => {
  const traj = runOscillator({ omega0: 2.4, gamma: 0.06, dt: 1 / 24, x0: 1.0, v0: 0.0 }, 48);
  const sig = oscControlSignal(traj);
  const trajReport = explainTrajectory(traj);
  assert.equal(typeof trajReport.subject, "string");
  assert.equal(Array.isArray(toSimonAnalysisReport(trajReport as unknown as AnalysisReport).descriptors), true);

  const demo = buildFourBarDemo();
  const foldEvents = eventsForGraphicsFold(demo.score.events, "velocity");
  assert.ok(foldEvents.length > 0);
  assert.ok(encodeMidi(demo.score, 960).length > 20);
  assert.equal(analyseScore(demo.score).framework, "sound");

  // Unauthorized sound render refused before audio synthesis
  assert.throws(
    () =>
      renderBabyScore(
        demo.score,
        { allowedCapabilities: new Set(), maxActions: 1, maxPayloadBytes: 1024 },
        { sampleRate: 48000 }
      ),
    /requires grant|DENIED|UNAUTHORIZED/i
  );

  // Authorized sound render
  const rendered = renderBabyScore(
    demo.score,
    {
      allowedCapabilities: new Set([BABY_RENDER_CAPABILITY]),
      allowedEffects: new Set(["audio_render"]),
      maxActions: 8,
      maxPayloadBytes: 64 * 1024 * 1024,
    },
    { sampleRate: 48000 }
  );
  assert.ok(rendered.wav.length > 44);
  assert.equal(analyseSamples(rendered.samples, rendered.sampleRate, rendered.clippedSamples).framework, "sound");

  // Graphics SVG + bounded PNG + Artificial Eyes
  const pureCtx: PureFnContext = { burnFuel: () => {}, alloc: () => {}, limits: DEFAULT_LIMITS };
  const hatchFn = INK_FUNCTIONS.find((f) => f.name === "gfx.ink_hatch")!;
  const svgFn = SVG_FUNCTIONS.find((f) => f.name === "gfx.art_svg")!;
  const eyesFn = EYES_FUNCTIONS.find((f) => f.name === "gfx.analyse_scene")!;
  const hatch = hatchFn.impl([[{ x: 10, y: 10 }, { x: 110, y: 10 }, { x: 110, y: 110 }, { x: 10, y: 110 }], 0.35, 18, 10, 1, 42], pureCtx) as { elements: SimonValue[] };
  const scene: SimonValue = { kind: "scene", background: "#f6f1e7", elements: hatch.elements };
  const svg = svgFn.impl([{ kind: "art", width: 128, height: 128, background: "#f6f1e7", layers: [{ name: "ink", scene }] }], pureCtx) as string;
  assert.ok(svg.startsWith("<svg"));
  const eyes = eyesFn.impl([scene, "smoke"], pureCtx) as { framework: string };
  assert.equal(eyes.framework, "graphics");

  const gfxHost = createBabyGraphicsPreviewHost();
  gfxHost.executors["gfx.render_preview_png"]!(["smoke", scene, 128, 128]);
  assert.ok((gfxHost.artifacts.get("smoke")?.png.length ?? 0) > 8);

  // Connect 4-framework graph + save/reopen + negative paths
  const port = (spec: Record<string, unknown>) => ({
    simonType: TYPE_NUM,
    signalKind: "control" as const,
    rate: "control" as const,
    unit: "none" as const,
    cardinality: "single" as const,
    required: false,
    ...spec,
  });
  const comp = (framework: "maths" | "sound" | "graphics", componentId: string, inputs: unknown[], outputs: unknown[]) => ({
    componentId,
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(componentId)}`,
    framework,
    purpose: componentId,
    status: "experimental" as const,
    inputs: inputs as never,
    outputs: outputs as never,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none" as const,
  });
  const comps = [
    comp("maths", "baby.maths.osc", [], [port({ name: "x", direction: "out", unit: "bipolar", range: { min: -1, max: 1 } })]),
    comp("sound", "baby.sound.vox", [port({ name: "b", direction: "in", unit: "norm", range: { min: 0, max: 1, clamp: true }, modulatable: true })], [port({ name: "out", direction: "out", unit: "norm", range: { min: 0, max: 1 } })]),
  ];
  const reg = connectRegistry(comps);
  const graph: PatchGraph = {
    nodes: [
      { id: "m", componentId: "baby.maths.osc", kind: "processor", params: {} },
      { id: "s", componentId: "baby.sound.vox", kind: "processor", params: { b: 0.5 } },
    ],
    wires: [{ id: "w1", fromNode: "m", fromPort: "x", toNode: "s", toPort: "b" }],
    modulations: [],
    timebase: { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate: 48000, fps: 24 },
    seed: 42,
  };
  const kernels = new Map<string, NodeKernel>([
    ["baby.maths.osc", (_in, ctx) => new Map([["x", sig.samples[ctx.step % sig.samples.length] ?? 0]])],
    ["baby.sound.vox", (inputs) => new Map([["out", Number(inputs.get("b") ?? 0.5)]])],
  ]);

  const demoRun = runConnectDemo({
    title: "Integration Smoke",
    registry: reg,
    graph,
    kernels,
    repairs: [{ wireId: "w1", adapterIds: ["bipolar_to_norm"] }],
    window: { durationSec: makeRat(2, 1) },
  });
  assert.equal(demoRun.ok, true);
  if (demoRun.ok) {
    assert.equal(demoRun.reloadTraceMatches, true);
    assert.equal(demoRun.replayVerified, true);

    // Negative: drifted pin refused before execution
    const driftedReg = connectRegistry([
      { ...comps[0]!, version: "2.0.0" },
      comps[1]!,
    ]);
    const driftedImport = importBabyProject(demoRun.project.cartridge.initialState, { registry: driftedReg });
    assert.equal(driftedImport.ok, false);
    if (!driftedImport.ok) assert.equal(driftedImport.code, "COMPONENT_VERSION_MISMATCH");

    // Negative: transient handle in project state refused
    const exported = exportBabyProject({
      graph: demoRun.project.state as never,
      registry: reg,
      title: "Valid",
      render: { steps: 4 },
    });
    assert.equal(exported.ok, true);
    const badState = { ...demoRun.project.state, extra: { kind: "handle", id: "mh_1" } };
    assert.throws(() => assertNoTransientHandles(badState), /TRANSIENT_HANDLE_IN_CARTRIDGE/);

    // Negative: resource exhaustion & cancellation
    assert.equal(admitBabyWorkload({ events: 999_999 }).ok, false);
    const ac = new AbortController();
    ac.abort();
    const loaded = importBabyProject(demoRun.project.cartridge.initialState, { registry: reg });
    assert.equal(loaded.ok, true);
    if (loaded.ok) {
      const cancelled = runBabyProject(loaded, { registry: reg, kernels, signal: ac.signal });
      assert.equal(cancelled.ok, false);
    }
  }
});

test("Integration: selective framework bundling preserves independence and zero node:* imports", async () => {
  const entrypoints = [
    "src/baby/maths/index.ts",
    "src/baby/connect/index.ts",
    "src/baby/sound/index.ts",
    "src/baby/graphics/index.ts",
  ];
  for (const ep of entrypoints) {
    const res = await esbuild.build({
      entryPoints: [ep],
      bundle: true,
      format: "esm",
      platform: "browser",
      write: false,
      minify: true,
    });
    const code = res.outputFiles[0]?.text ?? "";
    assert.ok(code.length > 0, `Empty bundle for ${ep}`);
    assert.equal(/node:/.test(code), false, `node: import leaked into ${ep}`);
  }
});

test("I01: Harmonic Engraving is genuinely patch-driven, animated, causal, and replays identically", async () => {
  const pipelineUrl = pathToFileURL(path.resolve("examples/baby/harmonic_engraving/pipeline.mjs")).href;
  const { runHarmonicEngravingPipeline, renderHarmonicEngravingFromCartridge } = (await import(pipelineUrl)) as {
    runHarmonicEngravingPipeline: (opts?: { seed?: number; disableModulation?: boolean }) => {
      reloadMediaMatches: boolean;
      connectTraceHash: string;
      reopenedTraceHash: string;
      frames: number;
      cartridge: { initialState: Record<string, unknown> };
      media: {
        wavSha256: string;
        midiSha256: string;
        heroSvgSha256: string;
        pngSha256: string;
        samplingMode: string;
        storyboardFrames: readonly { frameIndex: number; sha256: string }[];
      };
    };
    renderHarmonicEngravingFromCartridge: (cartridge: unknown) => {
      ok: boolean;
      seed: number;
      traceHash: string;
      pins: readonly { componentId: string; version: string; implementationDigest: string }[];
      media: {
        wavSha256: string;
        midiSha256: string;
        heroSvgSha256: string;
        pngSha256: string;
        storyboardFrames: readonly { frameIndex: number; sha256: string }[];
      };
    };
  };
  const full = runHarmonicEngravingPipeline({ seed: 42 });
  assert.equal(full.reloadMediaMatches, true);
  assert.equal(full.connectTraceHash, full.reopenedTraceHash);
  assert.equal(full.frames, 192);
  assert.equal(full.media.samplingMode, "storyboard_1s_interval_8_of_192_frames");
  assert.equal(full.media.storyboardFrames.length, 8);
  assert.notEqual(full.media.storyboardFrames[0]?.sha256, full.media.storyboardFrames[3]?.sha256);

  // Causality: disabling routed modulation changes BOTH audio and visual outputs
  const unmodulated = runHarmonicEngravingPipeline({ seed: 42, disableModulation: true });
  assert.notEqual(full.media.wavSha256, unmodulated.media.wavSha256);
  assert.notEqual(full.media.heroSvgSha256, unmodulated.media.heroSvgSha256);
  assert.notEqual(full.media.pngSha256, unmodulated.media.pngSha256);

  // I01 residual: fresh-process portable replay from cartridge JSON matches all hashes
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "simon-he-replay-"));
  try {
    const cartPath = path.join(tmpDir, "he.cartridge.json");
    fs.writeFileSync(cartPath, JSON.stringify(full.cartridge), "utf8");
    const stdout = execFileSync(process.execPath, [
      path.resolve("examples/baby/harmonic_engraving/replay.mjs"),
      cartPath,
    ], { encoding: "utf8" });
    const replayed = JSON.parse(stdout) as {
      ok: boolean;
      traceHash: string;
      wavSha256: string;
      midiSha256: string;
      heroSvgSha256: string;
      pngSha256: string;
      storyboardFrames: readonly { frameIndex: number; sha256: string }[];
    };
    assert.equal(replayed.ok, true);
    assert.equal(replayed.traceHash, full.connectTraceHash);
    assert.equal(replayed.wavSha256, full.media.wavSha256);
    assert.equal(replayed.midiSha256, full.media.midiSha256);
    assert.equal(replayed.heroSvgSha256, full.media.heroSvgSha256);
    assert.equal(replayed.pngSha256, full.media.pngSha256);
    assert.deepEqual(
      replayed.storyboardFrames.map((f) => f.sha256),
      full.media.storyboardFrames.map((f) => f.sha256)
    );

    // Mutating saved seed inside cartridge changes output hashes while pins stay intact
    const mutatedSeedCart = JSON.parse(JSON.stringify(full.cartridge)) as {
      seed: number;
      initialState: { seed: number };
    };
    mutatedSeedCart.seed = 99;
    mutatedSeedCart.initialState.seed = 99;
    const mutatedSeedReplay = renderHarmonicEngravingFromCartridge(mutatedSeedCart);
    assert.equal(mutatedSeedReplay.seed, 99);
    assert.notEqual(mutatedSeedReplay.media.heroSvgSha256, full.media.heroSvgSha256);
    assert.equal(mutatedSeedReplay.pins.length, 4);

    // Mutating saved omega0 param inside cartridge changes traceHash and media
    const mutatedParamCart = JSON.parse(JSON.stringify(full.cartridge)) as {
      initialState: { nodes: Array<{ id: string; params: Record<string, number> }> };
    };
    const oscNode = mutatedParamCart.initialState.nodes.find((n) => n.id === "maths_osc");
    assert.ok(oscNode);
    oscNode.params.omega0 = 3.6;
    const mutatedParamReplay = renderHarmonicEngravingFromCartridge(mutatedParamCart);
    assert.notEqual(mutatedParamReplay.traceHash, full.connectTraceHash);
    assert.notEqual(mutatedParamReplay.media.wavSha256, full.media.wavSha256);

    // Tampering with a component pin digest is refused
    const tamperedPinCart = JSON.parse(JSON.stringify(full.cartridge)) as {
      initialState: { babyPins: Array<{ implementationDigest: string }> };
    };
    tamperedPinCart.initialState.babyPins[0]!.implementationDigest = "sha256:" + "0".repeat(64);
    assert.throws(() => renderHarmonicEngravingFromCartridge(tamperedPinCart), /COMPONENT_DIGEST_MISMATCH/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("I02: Lossless Maths AnalysisReport conversion and real Simon check/plan of closed wire shapes", () => {
  const traj = runOscillator({ omega0: 2.4, gamma: 0.06, dt: 1 / 24, x0: 1.0, v0: 0.0 }, 24);
  const raw = explainTrajectory(traj);
  const converted = fromMathsAnalysisReport(raw, {
    steps: { value: 24, unit: "step", precision: "exact" },
    finalX: { value: traj.xs[23] ?? 0, unit: "none", precision: "approximate" },
  });
  assert.equal(converted.subjectId, raw.subject);
  assert.equal(converted.framework, "maths");
  assert.equal(converted.kind, "numerical");
  assert.ok(converted.descriptors.length >= 2);
  assert.ok(converted.uncertainty.length >= 1);

  const wire = toSimonAnalysisReport(converted);
  assert.equal(wire.metrics.length, 2);

  // Verify populated closed Simon records pass real Simon type checking + planning
  const simonSrc = `
    type Metric = { name: text, value: num, unit: text, precision: text }
    type Report = {
      subjectId: text,
      framework: text,
      kind: text,
      metrics: list<Metric>,
      descriptors: list<text>,
      warnings: list<text>,
      uncertainty: list<text>
    }
    type FieldInstr = { op: text, a: num, b: num, c: num, k: num }
    type FieldWire = { sort: text, inputDim: num, ops: list<FieldInstr> }

    on go(s: num, e: { r: Report, f: FieldWire }) -> { state: num, actions: list<action> } {
      { state: s + len(e.r.metrics) + len(e.f.ops), actions: [] }
    }
  `;
  const checked = check(simonSrc, { manifest: REFERENCE_MANIFEST, libraries: [] });
  assert.equal(checked.status, "valid");
  const fieldWire = { sort: "S", inputDim: 2, ops: [{ op: "sd_circle", a: 0.5, b: 0.5, c: 0.3, k: 0 }] };
  const p = plan(checked, "go", { r: wire, f: fieldWire }, 0);
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.state, 3);
});

test("I03: Trusted MediaHandleRegistry hardening, executePatch canonicalization, and runBabyProject pin check", () => {
  // Invalid registry caps refused
  assert.throws(() => new MediaHandleRegistry({ maxHandles: Number.NaN }), /INVALID_HANDLE_REGISTRY_CONFIG/);
  assert.throws(() => new MediaHandleRegistry({ maxTotalBytes: 0 }), /INVALID_HANDLE_REGISTRY_CONFIG/);
  assert.throws(() => new MediaHandleRegistry({ defaultTtlOps: -1 }), /INVALID_HANDLE_REGISTRY_CONFIG/);

  // Distinct unpredictable secrets per default instance + TTL capacity retirement + clock overflow guard
  const r1 = new MediaHandleRegistry({ maxHandles: 1, maxTotalBytes: 1024, defaultTtlOps: 3 });
  const r2 = new MediaHandleRegistry({ maxHandles: 1, maxTotalBytes: 1024, defaultTtlOps: 3 });
  const h1 = r1.register("audio", "s1", 1024, { sampleRate: 48000 });
  const h2 = r2.register("audio", "s1", 1024, { sampleRate: 48000 });
  assert.notEqual(h1.id, h2.id);
  r1.advanceClock(3); // expires h1 and retires its capacity
  assert.equal(r1.totalBytes(), 0);
  const h3 = r1.register("audio", "s1", 512, { sampleRate: 48000 });
  assert.equal(r1.verify(h3, "s1", "audio").ok, true);
  assert.throws(() => r1.advanceClock(Number.MAX_SAFE_INTEGER), /CLOCK_OVERFLOW/);

  // Direct executePatch handle verification + canonical substitution
  const audioInPort = {
    name: "audio_in",
    direction: "in" as const,
    simonType: TYPE_NUM,
    signalKind: "audio_ref" as const,
    rate: "audio" as const,
    unit: "none" as const,
    cardinality: "single" as const,
    required: false,
  };
  const outPort = {
    name: "out",
    direction: "out" as const,
    simonType: TYPE_NUM,
    signalKind: "scalar" as const,
    rate: "static" as const,
    unit: "none" as const,
    cardinality: "single" as const,
    required: true,
  };
  const comp = {
    componentId: "baby.sound.handle_sink",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex("baby.sound.handle_sink")}`,
    framework: "sound" as const,
    purpose: "handle sink",
    status: "experimental" as const,
    inputs: [audioInPort],
    outputs: [outPort],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none" as const,
  };
  const reg = connectRegistry([comp]);
  const graph: PatchGraph = {
    nodes: [{ id: "sink", componentId: "baby.sound.handle_sink", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate: 48000, fps: 24 },
    seed: 1,
  };

  let kernelInvoked = 0;
  let observedHandleBytes = -1;
  const kernels = new Map<string, NodeKernel>([
    [
      "baby.sound.handle_sink",
      (inputs) => {
        kernelInvoked += 1;
        const h = inputs.get("audio_in") as { bytes?: number } | undefined;
        observedHandleBytes = h?.bytes ?? -1;
        return new Map([["out", observedHandleBytes]]);
      },
    ],
  ]);

  // Caller passes forged metadata (bytes: 999999) for h3 (real bytes: 512)
  const forgedMetaHandle = { ...h3, bytes: 999999 };
  // Missing mediaHandles context -> refused BEFORE kernel executes
  const noCtx = executePatch({
    graph,
    registry: reg,
    kernels,
    inputs: new Map([["sink.audio_in", [forgedMetaHandle as never]]]),
    steps: 1,
  });
  assert.equal(noCtx.ok, false);
  if (!noCtx.ok) assert.equal(noCtx.code, "HANDLE_REFUSED");
  assert.equal(kernelInvoked, 0);

  // Wrong domain (raster handle into audio_ref port) -> refused BEFORE kernel executes
  const r3 = new MediaHandleRegistry();
  const rasterH = r3.register("raster", "s1", 256);
  const wrongDom = executePatch({
    graph,
    registry: reg,
    kernels,
    inputs: new Map([["sink.audio_in", [rasterH as never]]]),
    mediaHandles: { registry: r3, sessionId: "s1" },
    steps: 1,
  });
  assert.equal(wrongDom.ok, false);
  if (!wrongDom.ok) assert.equal(wrongDom.code, "HANDLE_REFUSED");
  assert.equal(kernelInvoked, 0);

  // Valid trusted handle -> canonical registry handle (bytes: 512) substituted!
  const goodExec = executePatch({
    graph,
    registry: reg,
    kernels,
    inputs: new Map([["sink.audio_in", [forgedMetaHandle as never]]]),
    mediaHandles: { registry: r1, sessionId: "s1" },
    steps: 1,
  });
  assert.equal(goodExec.ok, true);
  assert.equal(kernelInvoked, 1);
  assert.equal(observedHandleBytes, 512);

  // runBabyProject refuses mutated/drifted pins at execution time before any kernel runs
  const exported = exportBabyProject({ graph, registry: reg, title: "Pin Check", render: { steps: 1 } });
  assert.equal(exported.ok, true);
  if (exported.ok) {
    const loaded = importBabyProject(exported.cartridge.initialState, { registry: reg });
    assert.equal(loaded.ok, true);
    if (loaded.ok) {
      const driftedReg = connectRegistry([{ ...comp, version: "9.9.9" }]);
      kernelInvoked = 0;
      const refused = runBabyProject(loaded, { registry: driftedReg, kernels });
      assert.equal(refused.ok, false);
      assert.equal(kernelInvoked, 0);
    }
  }
});

test("I03 residual: wired upstream handles validated before host kernel, malformed context, and entropy", () => {
  const audioInPort = {
    name: "audio_in",
    direction: "in" as const,
    simonType: TYPE_MEDIA_HANDLE_REF,
    signalKind: "audio_ref" as const,
    rate: "static" as const,
    unit: "none" as const,
    cardinality: "single" as const,
    required: true,
  };
  const audioOutPort = { ...audioInPort, name: "audio_out", direction: "out" as const };
  const numOutPort = {
    name: "out",
    direction: "out" as const,
    simonType: TYPE_NUM,
    signalKind: "control" as const,
    rate: "static" as const,
    unit: "none" as const,
    cardinality: "single" as const,
    required: true,
  };
  const srcComp = {
    componentId: "baby.sound.handle_src",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex("baby.sound.handle_src")}`,
    framework: "sound" as const,
    purpose: "handle src",
    status: "experimental" as const,
    inputs: [],
    outputs: [audioOutPort],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none" as const,
  };
  const hostSinkComp = {
    componentId: "baby.sound.host_handle_sink",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex("baby.sound.host_handle_sink")}`,
    framework: "sound" as const,
    purpose: "host handle sink",
    status: "experimental" as const,
    inputs: [audioInPort],
    outputs: [numOutPort],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none" as const,
    requiredCapability: "audio.host_sink",
  };
  const reg = connectRegistry([srcComp, hostSinkComp]);
  const graph: PatchGraph = {
    nodes: [
      { id: "src", componentId: "baby.sound.handle_src", kind: "processor", params: {} },
      { id: "sink", componentId: "baby.sound.host_handle_sink", kind: "processor", params: {} },
    ],
    wires: [{ id: "w1", fromNode: "src", fromPort: "audio_out", toNode: "sink", toPort: "audio_in" }],
    modulations: [],
    timebase: { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate: 48000, fps: 24 },
    seed: 1,
  };

  const trustedReg = new MediaHandleRegistry({ defaultTtlOps: 10 });
  const validAudio = trustedReg.register("audio", "s1", 1024);
  const wrongRaster = trustedReg.register("raster", "s1", 512);
  let upstreamPayload: unknown = { ...validAudio, bytes: 999999 };
  let hostInvoked = 0;

  const kernels = new Map<string, NodeKernel>([
    ["baby.sound.handle_src", () => new Map([["audio_out", upstreamPayload as never]])],
  ]);
  const hostKernels = new Map<string, NodeKernel>([
    [
      "baby.sound.host_handle_sink",
      (inputs) => {
        hostInvoked += 1;
        const h = inputs.get("audio_in") as { bytes?: number } | undefined;
        return new Map([["out", h?.bytes ?? -1]]);
      },
    ],
  ]);

  // 1. Wired valid handle with forged bytes -> canonicalized to registry bytes (1024)
  const goodWired = executePatch({
    graph,
    registry: reg,
    kernels,
    hostKernels,
    grants: ["audio.host_sink"],
    mediaHandles: { registry: trustedReg, sessionId: "s1" },
    steps: 1,
  });
  assert.equal(goodWired.ok, true);
  assert.equal(hostInvoked, 1);
  if (goodWired.ok) assert.equal(goodWired.outputs["sink.out"], 1024);

  // 2. Wired wrong-domain handle -> refused before host kernel runs
  hostInvoked = 0;
  upstreamPayload = wrongRaster;
  const wrongWired = executePatch({
    graph,
    registry: reg,
    kernels,
    hostKernels,
    grants: ["audio.host_sink"],
    mediaHandles: { registry: trustedReg, sessionId: "s1" },
    steps: 1,
  });
  assert.equal(wrongWired.ok, false);
  if (!wrongWired.ok) assert.equal(wrongWired.code, "HANDLE_REFUSED");
  assert.equal(hostInvoked, 0);

  // 3. Wired non-handle value on audio_ref port -> refused before host kernel runs
  hostInvoked = 0;
  upstreamPayload = 42;
  const rawWired = executePatch({
    graph,
    registry: reg,
    kernels,
    hostKernels,
    grants: ["audio.host_sink"],
    mediaHandles: { registry: trustedReg, sessionId: "s1" },
    steps: 1,
  });
  assert.equal(rawWired.ok, false);
  if (!rawWired.ok) assert.equal(rawWired.code, "HANDLE_REFUSED");
  assert.equal(hostInvoked, 0);

  // 4. Malformed mediaHandles context -> refused before step 0
  hostInvoked = 0;
  upstreamPayload = validAudio;
  const badCtx = executePatch({
    graph,
    registry: reg,
    kernels,
    hostKernels,
    grants: ["audio.host_sink"],
    mediaHandles: { registry: trustedReg, sessionId: "   " },
    steps: 1,
  });
  assert.equal(badCtx.ok, false);
  if (!badCtx.ok) assert.equal(badCtx.code, "HANDLE_REFUSED");
  assert.equal(hostInvoked, 0);

  // 5. Missing WebCrypto entropy refuses default constructor, while explicit secret succeeds
  const origCryptoDesc = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  try {
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
    assert.throws(() => new MediaHandleRegistry(), /HANDLE_ENTROPY_UNAVAILABLE/);
    const explicit = new MediaHandleRegistry({ sessionSecret: "trusted-host-secret" });
    assert.ok(explicit.register("audio", "s1", 64).id.startsWith("mh_audio_"));
  } finally {
    if (origCryptoDesc) Object.defineProperty(globalThis, "crypto", origCryptoDesc);
  }
});

test("INTEGRATE-004: timestamp_gated event delivery fires only at or after event timestamp", () => {
  const evtComp = {
    componentId: "baby.test.event_probe",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex("baby.test.event_probe")}`,
    framework: "connect" as const,
    purpose: "event timing probe",
    status: "experimental" as const,
    inputs: [
      {
        name: "ev_in",
        direction: "in" as const,
        simonType: TYPE_NUM,
        signalKind: "event" as const,
        rate: "event" as const,
        unit: "none" as const,
        cardinality: "single" as const,
        required: false,
      },
    ],
    outputs: [
      {
        name: "out",
        direction: "out" as const,
        simonType: TYPE_NUM,
        signalKind: "control" as const,
        rate: "control" as const,
        unit: "none" as const,
        cardinality: "single" as const,
        required: true,
      },
    ],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none" as const,
  };
  const reg = connectRegistry([evtComp]);
  const graph: PatchGraph = {
    nodes: [{ id: "probe", componentId: "baby.test.event_probe", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate: 48000, fps: 4 },
    seed: 1,
  };
  const seenByStep: Array<{ step: number; val: number | null }> = [];
  const kernels = new Map<string, NodeKernel>([
    [
      "baby.test.event_probe",
      (inputs, ctx) => {
        const raw = inputs.get("ev_in") as { value?: number } | undefined;
        const val = raw && typeof raw === "object" ? Number(raw.value) : null;
        seenByStep.push({ step: ctx.step, val });
        return new Map([["out", val ?? -1]]);
      },
    ],
  ]);

  // dtMs = 250ms => steps at t = 0.0, 0.25, 0.5, 0.75, 1.0
  // Events at t = 0.0s, 0.5s, 1.0s must fire ONLY on steps 0, 2, 4 (never early on step 1 or 3).
  const res = executePatch({
    graph,
    registry: reg,
    kernels,
    steps: 5,
    dtMs: 250,
    eventDelivery: "timestamp_gated",
    events: new Map([
      [
        "probe.ev_in",
        [
          { time: makeRat(0, 1), value: 10 },
          { time: makeRat(1, 2), value: 20 },
          { time: makeRat(1, 1), value: 30 },
        ],
      ],
    ]),
  });
  assert.equal(res.ok, true);
  assert.deepEqual(seenByStep, [
    { step: 0, val: 10 },
    { step: 1, val: null },
    { step: 2, val: 20 },
    { step: 3, val: null },
    { step: 4, val: 30 },
  ]);
});

test("INTEGRATE-004: Velvet Funk full workflow, measured A/V timing, and fresh-process replay", async () => {
  const pipelineUrl = pathToFileURL(path.resolve("examples/baby/velvet_funk/pipeline.mjs")).href;
  const { runVelvetFunkPipeline, renderVelvetFunkFromCartridge } = (await import(pipelineUrl)) as {
    runVelvetFunkPipeline: (opts?: { seed?: number; disableModulation?: boolean; renderPreviewFrames?: boolean }) => {
      seed: number;
      steps: number;
      discovery: { diagnostics: readonly unknown[] };
      connectTraceHash: string;
      reopenedTraceHash: string;
      reloadMediaMatches: boolean;
      cartridge: { initialState: Record<string, unknown> };
      media: {
        wavSha256: string;
        midiSha256: string;
        heroSvgSha256: string;
        pngSha256: string;
        measuredTiming: {
          audioDurationSec: number;
          videoDurationSec: number;
          avDeltaSec: number;
          previewFps: number;
        };
      };
    };
    renderVelvetFunkFromCartridge: (cartridge: unknown, opts?: { renderPreviewFrames?: boolean }) => {
      ok: boolean;
      seed: number;
      traceHash: string;
      pins: readonly { componentId: string }[];
      media: {
        wavSha256: string;
        midiSha256: string;
        heroSvgSha256: string;
        pngSha256: string;
      };
    };
  };

  const full = runVelvetFunkPipeline({ seed: 77, renderPreviewFrames: false });
  assert.equal(full.reloadMediaMatches, true);
  assert.equal(full.connectTraceHash, full.reopenedTraceHash);
  assert.ok(full.discovery.diagnostics.length >= 1, "describePatch should surface wire mismatch before repair");
  assert.ok(full.media.measuredTiming.audioDurationSec > 20);
  assert.ok(
    full.media.measuredTiming.avDeltaSec <= 1 / full.media.measuredTiming.previewFps,
    `A/V delta ${full.media.measuredTiming.avDeltaSec} exceeded 1 frame`
  );

  // Causality: disabling modulation changes outputs
  const unmodulated = runVelvetFunkPipeline({ seed: 77, disableModulation: true, renderPreviewFrames: false });
  assert.notEqual(full.media.wavSha256, unmodulated.media.wavSha256);
  assert.notEqual(full.media.heroSvgSha256, unmodulated.media.heroSvgSha256);

  // Fresh-process CLI replay
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "simon-vf-replay-"));
  try {
    const cartPath = path.join(tmpDir, "vf.cartridge.json");
    fs.writeFileSync(cartPath, JSON.stringify(full.cartridge), "utf8");
    const stdout = execFileSync(process.execPath, [
      path.resolve("examples/baby/velvet_funk/replay.mjs"),
      cartPath,
    ], { encoding: "utf8" });
    const replayed = JSON.parse(stdout) as {
      ok: boolean;
      traceHash: string;
      wavSha256: string;
      midiSha256: string;
      heroSvgSha256: string;
      pngSha256: string;
    };
    assert.equal(replayed.ok, true);
    assert.equal(replayed.traceHash, full.connectTraceHash);
    assert.equal(replayed.wavSha256, full.media.wavSha256);
    assert.equal(replayed.midiSha256, full.media.midiSha256);
    assert.equal(replayed.heroSvgSha256, full.media.heroSvgSha256);
    assert.equal(replayed.pngSha256, full.media.pngSha256);

    // Modifying saved param inside cartridge changes traceHash & outputs while pins stay intact
    const mutatedCart = JSON.parse(JSON.stringify(full.cartridge)) as {
      initialState: { nodes: Array<{ id: string; params: Record<string, number> }> };
    };
    const mathsNode = mutatedCart.initialState.nodes.find((n) => n.id === "maths_trace");
    assert.ok(mathsNode);
    mathsNode.params.lfoCycles = 6;
    const mutatedReplay = renderVelvetFunkFromCartridge(mutatedCart, { renderPreviewFrames: false });
    assert.notEqual(mutatedReplay.traceHash, full.connectTraceHash);
    assert.notEqual(mutatedReplay.media.wavSha256, full.media.wavSha256);
    assert.equal(mutatedReplay.pins.length, 4);

    // Tampered pin digest is refused
    const tamperedPinCart = JSON.parse(JSON.stringify(full.cartridge)) as {
      initialState: { babyPins: Array<{ implementationDigest: string }> };
    };
    tamperedPinCart.initialState.babyPins[0]!.implementationDigest = "sha256:" + "f".repeat(64);
    assert.throws(() => renderVelvetFunkFromCartridge(tamperedPinCart), /COMPONENT_DIGEST_MISMATCH/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
