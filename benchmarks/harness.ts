import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { build as esbuild } from "esbuild";
import { encode as encodeCl100k } from "gpt-tokenizer/encoding/cl100k_base";
import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";
import { check, describe, plan } from "../src/core/index.js";
import { LISP_SPIKE_W1, LISP_SPIKE_W2, LISP_SPIKE_W3, LISP_SPIKE_W4, LISP_SPIKE_W5, runCrossMediaPatternDemo } from "../src/experiments/lisp_spike.js";
import { runSemanticWorkflowDemo } from "../src/experiments/semantic_ops.js";
import { astToIr, checkIr } from "../src/experiments/structured_ir.js";
import { formatCompact } from "../src/experiments/syntax_b.js";
import { formatSexp } from "../src/experiments/syntax_c_sexp.js";
import { createManifest, REFERENCE_MANIFEST, TURTLE_CAPABILITIES } from "../src/host/index.js";
import { discoverModelAccess, ModelAccessDiscovery, ModelAdapter } from "./adapters.js";
import {
  EvalRepresentation,
  shuffleSeeded,
  SIMON_003_TASKS,
  VALIDATED_JS_W1,
  VALIDATED_JS_W2,
  VALIDATED_JS_W3,
  VALIDATED_JS_W4,
  VALIDATED_JS_W5,
  verifyTaskForRepresentation,
  wilsonInterval,
} from "./eval_tasks.js";
import { JS_W1, JS_W2, JS_W3, JS_W4, JS_W5 } from "./js_baselines.js";
import { W1_STEPS, W2_INPUT, W3_EVENTS, W3_INITIAL_STATE, W4_EVENT, W4_INITIAL_STATE, W5_EVENT } from "./oracles.js";

export type { ModelAdapter } from "./adapters.js";

export interface EvalSuiteOptions {
  readonly representations?: readonly EvalRepresentation[];
  readonly trials?: number;
  readonly seed?: number;
  readonly maxRepairAttempts?: number;
}

export interface RepresentationMetrics {
  readonly representation: EvalRepresentation;
  readonly sampleSize: number;
  readonly attemptedEvaluations: number;
  readonly unavailableEvaluations: number;
  readonly firstAttemptCorrect: number;
  readonly eventualCorrect: number;
  readonly failedAttempts: number;
  readonly wilson95Eventual: { readonly low: number; readonly high: number };
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly referenceOverheadTokens: number;
  readonly repairTokens: number;
  readonly totalTokens: number;
  readonly reasoningTokens: number | null;
  readonly reasoningTokensAvailable: boolean;
  readonly repairAttempts: number;
  readonly diagnosticUsefulnessRate: number | null;
  readonly syntaxErrors: number;
  readonly semanticErrors: number;
  readonly executionFailures: number;
  readonly semanticMisunderstandings: number;
  readonly modificationAccuracy: number | null;
  readonly elapsedMs: number;
  readonly estimatedCostUsd: number | null;
  readonly tokensPerSolvedTask: number | null;
}

export interface ModelBenchmarkReport {
  readonly status: "PENDING_MODEL_ACCESS" | "COMPLETED";
  readonly model: string;
  readonly provider: string;
  readonly accessDiscovery: ModelAccessDiscovery;
  readonly byRepresentation: readonly RepresentationMetrics[];
}

export async function runEvalSuite(
  adapter: ModelAdapter | null,
  options: EvalSuiteOptions = {}
): Promise<ModelBenchmarkReport> {
  const accessDiscovery = discoverModelAccess();
  const representations = options.representations ?? ["simon-a", "simon-b", "simon-c", "simon-lisp", "simon-ir", "js-untyped", "js-validated"];
  const trials = options.trials ?? 1;
  const seed = options.seed ?? 42;
  const maxRepairs = options.maxRepairAttempts ?? 3;

  if (!adapter) {
    return {
      status: "PENDING_MODEL_ACCESS",
      model: "none (no authorized model trial executed)",
      provider: "none",
      accessDiscovery,
      byRepresentation: [],
    };
  }

  const ref = describe({ manifest: REFERENCE_MANIFEST });
  const refTokens = encodeO200k(ref).length;
  const byRepresentation: RepresentationMetrics[] = [];

  for (const repr of representations) {
    let firstAttemptCorrect = 0;
    let eventualCorrect = 0;
    let failedAttempts = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let repairTokens = 0;
    let reasoningTotal = 0;
    let reasoningCount = 0;
    let repairAttempts = 0;
    let repairedFromDiag = 0;
    let repairEligible = 0;
    let syntaxErrors = 0;
    let semanticErrors = 0;
    let executionFailures = 0;
    let semanticMisunderstandings = 0;
    let modSolved = 0;
    let modTotal = 0;
    let elapsedMs = 0;
    let sampleSize = 0;
    let attemptedEvaluations = 0;
    let unavailableEvaluations = 0;

    for (let trial = 0; trial < trials; trial++) {
      const ordered = shuffleSeeded(SIMON_003_TASKS, seed + trial * 101);
      for (const task of ordered) {
        sampleSize++;
        if (task.kind === "modification") modTotal++;
        const needsRef = task.kind === "generation" && !repr.startsWith("js-");
        const prompt = needsRef ? `${ref}\n\nTarget representation: ${repr}\n${task.prompt}` : `Target representation: ${repr}\n${task.prompt}`;

        let res = await adapter.generate(prompt);
        inputTokens += res.promptTokens;
        outputTokens += res.completionTokens;
        elapsedMs += res.elapsedMs;
        if (res.reasoningTokens !== null) {
          reasoningTotal += res.reasoningTokens;
          reasoningCount++;
        }

        if (task.verifyText) {
          attemptedEvaluations++;
          const ok = task.verifyText(res.text);
          if (ok) {
            firstAttemptCorrect++;
            eventualCorrect++;
          } else {
            failedAttempts++;
            semanticMisunderstandings++;
          }
          continue;
        }

        let verdict = verifyTaskForRepresentation(task.id, repr, res.text);
        if (verdict.kind === "isolation_unavailable") {
          unavailableEvaluations++;
          continue;
        }
        attemptedEvaluations++;
        if (verdict.ok) {
          firstAttemptCorrect++;
          eventualCorrect++;
          if (task.kind === "modification") modSolved++;
          continue;
        }

        if (verdict.kind === "syntax") syntaxErrors++;
        else if (verdict.kind === "semantic") semanticErrors++;
        else executionFailures++;

        repairEligible++;
        let solvedInRepair = false;
        for (let a = 0; a < maxRepairs; a++) {
          repairAttempts++;
          const feedback = verdict.diagnostics ? JSON.stringify(verdict.diagnostics) : verdict.reason ?? "failed";
          res = await adapter.generate(`${prompt}\n\nPrevious attempt failed:\n${feedback}\n\nReturn corrected ${repr} code only.`);
          inputTokens += res.promptTokens;
          outputTokens += res.completionTokens;
          repairTokens += res.promptTokens + res.completionTokens;
          elapsedMs += res.elapsedMs;
          if (res.reasoningTokens !== null) {
            reasoningTotal += res.reasoningTokens;
            reasoningCount++;
          }
          verdict = verifyTaskForRepresentation(task.id, repr, res.text);
          if (verdict.ok) {
            eventualCorrect++;
            repairedFromDiag++;
            if (task.kind === "modification") modSolved++;
            solvedInRepair = true;
            break;
          }
          if (verdict.kind === "syntax") syntaxErrors++;
          else if (verdict.kind === "semantic") semanticErrors++;
          else executionFailures++;
        }
        if (!solvedInRepair) failedAttempts++;
      }
    }

    const totalTokens = inputTokens + outputTokens;
    byRepresentation.push({
      representation: repr,
      sampleSize,
      attemptedEvaluations,
      unavailableEvaluations,
      firstAttemptCorrect,
      eventualCorrect,
      failedAttempts,
      wilson95Eventual: wilsonInterval(eventualCorrect, attemptedEvaluations),
      inputTokens,
      outputTokens,
      referenceOverheadTokens: refTokens,
      repairTokens,
      totalTokens,
      reasoningTokens: reasoningCount > 0 ? reasoningTotal : null,
      reasoningTokensAvailable: reasoningCount > 0,
      repairAttempts,
      diagnosticUsefulnessRate: repairEligible > 0 ? Number((repairedFromDiag / repairEligible).toFixed(4)) : null,
      syntaxErrors,
      semanticErrors,
      executionFailures,
      semanticMisunderstandings,
      modificationAccuracy: modTotal > 0 ? Number((modSolved / modTotal).toFixed(4)) : null,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      estimatedCostUsd: null,
      tokensPerSolvedTask: eventualCorrect > 0 ? Math.round(totalTokens / eventualCorrect) : null,
    });
  }

  return {
    status: "COMPLETED",
    model: adapter.name,
    provider: adapter.provider,
    accessDiscovery,
    byRepresentation,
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
  const [rawRes, minRes] = await Promise.all([
    esbuild({ entryPoints: [entryPoint], bundle: true, minify: false, format: "esm", platform: "browser", write: false }),
    esbuild({ entryPoints: [entryPoint], bundle: true, minify: true, format: "esm", platform: "browser", write: false }),
  ]);
  const rawBytes = rawRes.outputFiles[0]!.contents.byteLength;
  const code = minRes.outputFiles[0]!.contents;
  return {
    rawBytes,
    minifiedBytes: code.byteLength,
    gzipBytes: zlib.gzipSync(code, { level: 9 }).byteLength,
    brotliBytes: zlib.brotliCompressSync(code).byteLength,
  };
}

export async function measureTreeShakeBundle() {
  const res = await esbuild({
    stdin: {
      contents: `export { check, plan, run } from "./src/index.js";`,
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const code = res.outputFiles[0]!.contents;
  return {
    minifiedBytes: code.byteLength,
    gzipBytes: zlib.gzipSync(code, { level: 9 }).byteLength,
    brotliBytes: zlib.brotliCompressSync(code).byteLength,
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

  const bundles = {
    embedded: await measureBundleSize("src/embedded.ts"),
    runtime: await measureBundleSize("src/runtime.ts"),
    runtimeHost: await measureBundleSize("src/runtime-host.ts"),
    summaryTooling: await measureBundleSize("src/core/summary.ts"),
    computeTooling: await measureBundleSize("src/compute/index.ts"),
    testingTooling: await measureBundleSize("src/testing/index.ts"),
    core: await measureBundleSize("src/core/index.ts"),
    coreHost: await measureBundleSize("src/core-host.ts"),
    capabilities: await measureBundleSize("src/host/reference-capabilities.ts"),
    edtAtlasTooling: await measureBundleSize("src/host/edt-atlas.ts"),
    audioRenderTooling: await measureBundleSize("src/host/audio-capabilities.ts"),
    dspReuseTooling: await measureBundleSize("src/host/baby-sound-dsp.ts"),
    realtimeEngineTooling: await measureBundleSize("src/host/baby-sound-realtime-engine.ts"),
    realtimeWorkletTooling: await measureBundleSize("src/host/baby-sound-realtime-worklet.ts"),
    realtimeBrowserTooling: await measureBundleSize("src/host/baby-sound-realtime-browser.ts"),
    musicVoicingTooling: await measureBundleSize("src/stdlib/music-voicing.ts"),
    cartridgeTooling: await measureBundleSize("src/cartridge/index.ts"),
    stdlibAll: await measureBundleSize("src/stdlib/index.ts"),
    batteriesIncluded: await measureBundleSize("src/index.ts"),
    treeShakenCheckPlanRun: await measureTreeShakeBundle(),
  };

  const fullDescribe = describe({ manifest: REFERENCE_MANIFEST });
  const turtleDescribe = describe({ manifest: createManifest(TURTLE_CAPABILITIES) });

  const workloads = [
    { id: "W1", file: "examples/w1_turtle_star.simon", lisp: LISP_SPIKE_W1, js: JS_W1, valJs: VALIDATED_JS_W1, event: "draw", payload: { steps: W1_STEPS }, state: null },
    { id: "W2", file: "examples/w2_music_pattern.simon", lisp: LISP_SPIKE_W2, js: JS_W2, valJs: VALIDATED_JS_W2, event: "render", payload: W2_INPUT, state: null },
    { id: "W3", file: "examples/w3_stateful_counter.simon", lisp: LISP_SPIKE_W3, js: JS_W3, valJs: VALIDATED_JS_W3, event: "click", payload: W3_EVENTS[0], state: W3_INITIAL_STATE },
    { id: "W4", file: "examples/w4_physics_oscillator.simon", lisp: LISP_SPIKE_W4, js: JS_W4, valJs: VALIDATED_JS_W4, event: "simulate", payload: W4_EVENT, state: W4_INITIAL_STATE },
    { id: "W5", file: "examples/w5_data_transform.simon", lisp: LISP_SPIKE_W5, js: JS_W5, valJs: VALIDATED_JS_W5, event: "summarize", payload: W5_EVENT, state: null },
  ];

  const workloadMetrics = workloads.map((w) => {
    const srcA = fs.readFileSync(w.file, "utf8");
    const checked = check(srcA, { manifest: REFERENCE_MANIFEST });
    const srcB = checked.ast ? formatCompact(checked.ast) : "";
    const srcC = checked.ast ? formatSexp(checked.ast) : "";
    const irJson = checked.ast ? JSON.stringify(astToIr(checked.ast)) : "";
    void checkIr(JSON.parse(irJson), { manifest: REFERENCE_MANIFEST });
    // Native A+ check (W1, W2, W4, W5 use pipes/shorthand; W3 uses { ..s, count } + shorthand)
    const aPlusCheck = check(w.lisp, { manifest: REFERENCE_MANIFEST });
    if (aPlusCheck.status !== "valid") {
      throw new Error(`Native A+ failed on ${w.id}: ${JSON.stringify(aPlusCheck.diagnostics)}`);
    }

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
      simonC: tokenCount(srcC),
      lispSpike: tokenCount(w.lisp),
      simonIr: tokenCount(irJson),
      js: tokenCount(w.js),
      validatedJs: tokenCount(w.valJs),
      medianEvalMs: Number(median(samplesMs).toFixed(4)),
      fuelUsed: lastPlan.metrics.fuelUsed,
    };
  });

  const semanticWorkflow = runSemanticWorkflowDemo();
  const crossMediaDemo = runCrossMediaPatternDemo([0, 2, 1, 3], 8);
  const modelReport = await runEvalSuite(null);

  return {
    loc: { core: coreLoc, host: hostLoc, experiments: expLoc },
    bundles,
    describeTokens: {
      fullReference: tokenCount(fullDescribe),
      turtleOnly: tokenCount(turtleDescribe),
    },
    workloads: workloadMetrics,
    semanticWorkflow,
    crossMediaDemoCounts: {
      turtleActions: crossMediaDemo.turtleActions.length,
      musicActions: crossMediaDemo.musicActions.length,
      animationKeyframes: crossMediaDemo.animationKeyframes.length,
    },
    modelBenchmark: modelReport,
  };
}
