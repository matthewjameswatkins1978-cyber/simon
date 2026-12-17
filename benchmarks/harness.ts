import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { build as esbuild } from "esbuild";
import { encode as encodeCl100k } from "gpt-tokenizer/encoding/cl100k_base";
import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";
import { check, describe, plan } from "../src/core/index.js";
import { formatCompact } from "../src/experiments/syntax_b.js";
import { createManifest, REFERENCE_MANIFEST, TURTLE_CAPABILITIES } from "../src/host/index.js";
import { JS_W1, JS_W2, JS_W3, JS_W4, JS_W5 } from "./js_baselines.js";
import { W1_STEPS, W2_INPUT, W3_EVENTS, W3_INITIAL_STATE, W4_EVENT, W4_INITIAL_STATE, W5_EVENT } from "./oracles.js";

export interface ModelAdapter {
  readonly name: string;
  generate(prompt: string): Promise<{ text: string; promptTokens: number; completionTokens: number }>;
}

export interface ModelBenchmarkReport {
  readonly status: "PENDING_MODEL_ACCESS" | "COMPLETED";
  readonly model: string;
  readonly tasksAttempted: number;
  readonly firstAttemptSyntacticPass: number;
  readonly firstAttemptSemanticPass: number;
  readonly firstAttemptTaskPass: number;
  readonly finalTaskPass: number;
  readonly totalRepairAttempts: number;
  readonly totalTokens: number;
}

export async function runModelBenchmark(adapter: ModelAdapter | null): Promise<ModelBenchmarkReport> {
  if (!adapter) {
    return {
      status: "PENDING_MODEL_ACCESS",
      model: "none (no live LLM endpoint configured)",
      tasksAttempted: 0,
      firstAttemptSyntacticPass: 0,
      firstAttemptSemanticPass: 0,
      firstAttemptTaskPass: 0,
      finalTaskPass: 0,
      totalRepairAttempts: 0,
      totalTokens: 0,
    };
  }
  // Bounded repair loop scaffold ready for frontier and local (Bertha) models
  const ref = describe({ manifest: REFERENCE_MANIFEST });
  const res = await adapter.generate(`${ref}\n\nWrite W1 draw handler.`);
  const checked = check(res.text, { manifest: REFERENCE_MANIFEST });
  return {
    status: "COMPLETED",
    model: adapter.name,
    tasksAttempted: 1,
    firstAttemptSyntacticPass: checked.ast ? 1 : 0,
    firstAttemptSemanticPass: checked.status === "valid" ? 1 : 0,
    firstAttemptTaskPass: 0,
    finalTaskPass: 0,
    totalRepairAttempts: 0,
    totalTokens: res.promptTokens + res.completionTokens,
  };
}

export function countMeaningfulLoc(filePath: string): { total: number; meaningful: number } {
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  let meaningful = 0;
  let inBlockComment = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (inBlockComment) {
      if (line.includes("*/")) inBlockComment = false;
      continue;
    }
    if (line.startsWith("/*")) {
      if (!line.includes("*/")) inBlockComment = true;
      continue;
    }
    if (line.startsWith("//")) continue;
    meaningful++;
  }
  return { total: lines.length, meaningful };
}

export function measureDirectoryLoc(dir: string) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts")).sort();
  const entries = files.map((f) => ({
    file: f,
    ...countMeaningfulLoc(path.join(dir, f)),
  }));
  const sumMeaningful = entries.reduce((a, b) => a + b.meaningful, 0);
  const sumTotal = entries.reduce((a, b) => a + b.total, 0);
  return { entries, sumMeaningful, sumTotal };
}

export async function measureBundleSize(entryPoint: string) {
  const res = await esbuild({
    entryPoints: [entryPoint],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const code = res.outputFiles[0]!.contents;
  const gz = zlib.gzipSync(code, { level: 9 });
  const br = zlib.brotliCompressSync(code);
  return {
    minifiedBytes: code.byteLength,
    gzipBytes: gz.byteLength,
    brotliBytes: br.byteLength,
  };
}

export function tokenCount(text: string) {
  return {
    chars: text.length,
    o200k: encodeO200k(text).length,
    cl100k: encodeCl100k(text).length,
  };
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

export async function collectAllBenchmarks() {
  const coreLoc = measureDirectoryLoc("src/core");
  const hostLoc = measureDirectoryLoc("src/host");
  const expLoc = measureDirectoryLoc("src/experiments");

  const coreBundle = await measureBundleSize("src/core/index.ts");
  const fullBundle = await measureBundleSize("src/index.ts");

  const fullDescribe = describe({ manifest: REFERENCE_MANIFEST });
  const turtleDescribe = describe({ manifest: createManifest(TURTLE_CAPABILITIES) });

  const workloads = [
    { id: "W1", file: "examples/w1_turtle_star.simon", js: JS_W1, event: "draw", payload: { steps: W1_STEPS }, state: null },
    { id: "W2", file: "examples/w2_music_pattern.simon", js: JS_W2, event: "render", payload: W2_INPUT, state: null },
    { id: "W3", file: "examples/w3_stateful_counter.simon", js: JS_W3, event: "click", payload: W3_EVENTS[0], state: W3_INITIAL_STATE },
    { id: "W4", file: "examples/w4_physics_oscillator.simon", js: JS_W4, event: "simulate", payload: W4_EVENT, state: W4_INITIAL_STATE },
    { id: "W5", file: "examples/w5_data_transform.simon", js: JS_W5, event: "summarize", payload: W5_EVENT, state: null },
  ];

  const workloadMetrics = workloads.map((w) => {
    const srcA = fs.readFileSync(w.file, "utf8");
    const checked = check(srcA, { manifest: REFERENCE_MANIFEST });
    const srcB = checked.ast ? formatCompact(checked.ast) : "";

    const samplesMs: number[] = [];
    let lastPlan = plan(checked, w.event, w.payload, w.state);
    for (let i = 0; i < 25; i++) {
      const t0 = performance.now();
      lastPlan = plan(checked, w.event, w.payload, w.state);
      samplesMs.push(performance.now() - t0);
    }

    return {
      id: w.id,
      simonA: tokenCount(srcA),
      simonB: tokenCount(srcB),
      js: tokenCount(w.js),
      medianEvalMs: Number(median(samplesMs).toFixed(4)),
      fuelUsed: lastPlan.metrics.fuelUsed,
      allocationsUsed: lastPlan.metrics.allocationsUsed,
      actionCount: lastPlan.metrics.actionCount,
    };
  });

  const brokenSample = `fn f(x: num) -> num { x + "oops" }`;
  const brokenChecked = check(brokenSample, { manifest: REFERENCE_MANIFEST });
  const diagnosticJson = JSON.stringify(brokenChecked.diagnostics);

  // Iteration comparison on W2: map_ctx vs explicit-context fold vs JS for-loop
  const w2MapCtxSrc = fs.readFileSync("examples/w2_music_pattern.simon", "utf8");
  const w2FoldSrc = `type NoteIn = { pitch: num, start: num, dur: num, vel: num }
type Acc = { axis: num, shift: num, actions: list<action> }

fn step_note(acc: Acc, n: NoteIn) -> Acc {
  let clamped = clamp(2 * acc.axis - n.pitch + acc.shift, 21, 108)
  { axis: acc.axis, shift: acc.shift, actions: concat(acc.actions, [music.note(clamped, n.start, n.dur, n.vel)]) }
}

on render(e: { bpm: num, axis: num, shift: num, notes: list<NoteIn> }) -> list<action> {
  let init = { axis: e.axis, shift: e.shift, actions: [music.tempo(e.bpm)] }
  fold(e.notes, init, step_note).actions
}
`;
  const pMapCtx = plan(check(w2MapCtxSrc, { manifest: REFERENCE_MANIFEST }), "render", W2_INPUT, null);
  const pFold = plan(check(w2FoldSrc, { manifest: REFERENCE_MANIFEST }), "render", W2_INPUT, null);
  const iterationComparison = {
    mapCtx: {
      tokens: tokenCount(w2MapCtxSrc),
      fuel: pMapCtx.metrics.fuelUsed,
      allocations: pMapCtx.metrics.allocationsUsed,
    },
    foldConcat: {
      tokens: tokenCount(w2FoldSrc),
      fuel: pFold.metrics.fuelUsed,
      allocations: pFold.metrics.allocationsUsed,
    },
    jsForLoop: {
      tokens: tokenCount(JS_W2),
    },
  };

  const modelReport = await runModelBenchmark(null);

  return {
    loc: { core: coreLoc, host: hostLoc, experiments: expLoc },
    bundles: { coreOnly: coreBundle, corePlusHost: fullBundle },
    describeTokens: {
      fullReference: tokenCount(fullDescribe),
      turtleOnly: tokenCount(turtleDescribe),
    },
    workloads: workloadMetrics,
    iterationComparison,
    diagnosticPayloadTokens: tokenCount(diagnosticJson),
    modelBenchmark: modelReport,
  };
}
