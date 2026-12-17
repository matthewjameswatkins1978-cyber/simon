import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { build as esbuild } from "esbuild";
import { encode as encodeCl100k } from "gpt-tokenizer/encoding/cl100k_base";
import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";
import { check, describe, plan } from "../src/core/index.js";
import { desugarLispSpike, LISP_SPIKE_W1, LISP_SPIKE_W2, LISP_SPIKE_W3, LISP_SPIKE_W4, LISP_SPIKE_W5, runCrossMediaPatternDemo } from "../src/experiments/lisp_spike.js";
import { formatCompact } from "../src/experiments/syntax_b.js";
import { formatSexp } from "../src/experiments/syntax_c_sexp.js";
import { createManifest, REFERENCE_MANIFEST, TURTLE_CAPABILITIES } from "../src/host/index.js";
import { SIMON_003_TASKS, VALIDATED_JS_W1, VALIDATED_JS_W2, VALIDATED_JS_W3, VALIDATED_JS_W4, VALIDATED_JS_W5, verifyGenerationTask } from "./eval_tasks.js";
import { JS_W1, JS_W2, JS_W3, JS_W4, JS_W5 } from "./js_baselines.js";
import { W1_STEPS, W2_INPUT, W3_EVENTS, W3_INITIAL_STATE, W4_EVENT, W4_INITIAL_STATE, W5_EVENT } from "./oracles.js";

export interface ModelAdapter {
  readonly name: string;
  generate(prompt: string): Promise<{ text: string; promptTokens: number; completionTokens: number }>;
}

export interface EvalSuiteOptions {
  readonly maxRepairAttempts?: number;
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
  readonly syntaxErrorCount: number;
  readonly semanticErrorCount: number;
  readonly runtimeErrorCount: number;
  readonly referenceTokens: number;
  readonly generationTokens: number;
  readonly repairTokens: number;
  readonly totalTokens: number;
  readonly tokensPerSolvedTask: number | null;
}

export function createOpenAICompatibleAdapter(config: {
  endpoint: string;
  model: string;
  apiKey?: string;
}): ModelAdapter {
  return {
    name: config.model,
    async generate(prompt: string) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
      const res = await fetch(`${config.endpoint.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`Model HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices: { message: { content: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = data.choices[0]?.message.content ?? "";
      return {
        text,
        promptTokens: data.usage?.prompt_tokens ?? encodeO200k(prompt).length,
        completionTokens: data.usage?.completion_tokens ?? encodeO200k(text).length,
      };
    },
  };
}

export async function runEvalSuite(
  adapter: ModelAdapter | null,
  options: EvalSuiteOptions = {}
): Promise<ModelBenchmarkReport> {
  const ref = describe({ manifest: REFERENCE_MANIFEST });
  const refTokens = encodeO200k(ref).length;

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
      syntaxErrorCount: 0,
      semanticErrorCount: 0,
      runtimeErrorCount: 0,
      referenceTokens: refTokens,
      generationTokens: 0,
      repairTokens: 0,
      totalTokens: 0,
      tokensPerSolvedTask: null,
    };
  }

  const maxRepairs = options.maxRepairAttempts ?? 3;
  let firstAttemptSyntacticPass = 0;
  let firstAttemptSemanticPass = 0;
  let firstAttemptTaskPass = 0;
  let finalTaskPass = 0;
  let totalRepairAttempts = 0;
  let syntaxErrorCount = 0;
  let semanticErrorCount = 0;
  let runtimeErrorCount = 0;
  let generationTokens = 0;
  let repairTokens = 0;

  for (const task of SIMON_003_TASKS) {
    const prompt = task.kind === "generation" ? `${ref}\n\n${task.prompt}` : task.prompt;
    let res = await adapter.generate(prompt);
    generationTokens += res.promptTokens + res.completionTokens;

    if (task.verifyText) {
      const ok = task.verifyText(res.text);
      firstAttemptSyntacticPass++;
      firstAttemptSemanticPass++;
      if (ok) {
        firstAttemptTaskPass++;
        finalTaskPass++;
      }
      continue;
    }

    let checked = check(res.text, { manifest: REFERENCE_MANIFEST });
    if (checked.ast) firstAttemptSyntacticPass++;
    else syntaxErrorCount++;

    if (checked.status === "valid") firstAttemptSemanticPass++;
    else if (checked.ast) semanticErrorCount++;

    let verdict = verifyGenerationTask(task.id, checked, plan);
    if (verdict.ok) {
      firstAttemptTaskPass++;
      finalTaskPass++;
      continue;
    }

    for (let attempt = 0; attempt < maxRepairs; attempt++) {
      totalRepairAttempts++;
      const diagSummary = checked.diagnostics.length > 0
        ? JSON.stringify(checked.diagnostics)
        : `Runtime/task mismatch: ${verdict.reason ?? "failed"}`;
      res = await adapter.generate(`${prompt}\n\nPrevious code failed:\n${diagSummary}\n\nFix and return Simon code only.`);
      repairTokens += res.promptTokens + res.completionTokens;
      checked = check(res.text, { manifest: REFERENCE_MANIFEST });
      if (!checked.ast) syntaxErrorCount++;
      else if (checked.status !== "valid") semanticErrorCount++;
      verdict = verifyGenerationTask(task.id, checked, plan);
      if (!verdict.ok && checked.status === "valid") runtimeErrorCount++;
      if (verdict.ok) {
        finalTaskPass++;
        break;
      }
    }
  }

  const totalTokens = generationTokens + repairTokens;
  return {
    status: "COMPLETED",
    model: adapter.name,
    tasksAttempted: SIMON_003_TASKS.length,
    firstAttemptSyntacticPass,
    firstAttemptSemanticPass,
    firstAttemptTaskPass,
    finalTaskPass,
    totalRepairAttempts,
    syntaxErrorCount,
    semanticErrorCount,
    runtimeErrorCount,
    referenceTokens: refTokens,
    generationTokens,
    repairTokens,
    totalTokens,
    tokensPerSolvedTask: finalTaskPass > 0 ? Math.round(totalTokens / finalTaskPass) : null,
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

export async function measureRuntimeOnlyBundle() {
  const res = await esbuild({
    stdin: {
      contents: `export { check, checkAst, plan } from "./src/core/index.js";`,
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

function splitTypeContractTokens(srcA: string): { typeTokens: number; bodyTokens: number } {
  const lines = srcA.split(/\r?\n/).filter((l) => !l.trim().startsWith("//"));
  const typeLines = lines.filter((l) => l.trim().startsWith("type "));
  const bodyLines = lines.filter((l) => !l.trim().startsWith("type "));
  return {
    typeTokens: encodeO200k(typeLines.join("\n")).length,
    bodyTokens: encodeO200k(bodyLines.join("\n")).length,
  };
}

export async function collectAllBenchmarks() {
  const coreLoc = measureDirectoryLoc("src/core");
  const hostLoc = measureDirectoryLoc("src/host");
  const expLoc = measureDirectoryLoc("src/experiments");

  const runtimeOnlyBundle = await measureRuntimeOnlyBundle();
  const coreBundle = await measureBundleSize("src/core/index.ts");
  const fullBundle = await measureBundleSize("src/index.ts");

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
    // Verify lisp spike desugars & checks cleanly too
    const desugared = desugarLispSpike(w.lisp, { s: ["count", "min", "max"] });
    void check(desugared, { manifest: REFERENCE_MANIFEST });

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
      simonASplit: splitTypeContractTokens(srcA),
      simonB: tokenCount(srcB),
      simonC: tokenCount(srcC),
      lispSpike: tokenCount(w.lisp),
      js: tokenCount(w.js),
      validatedJs: tokenCount(w.valJs),
      medianEvalMs: Number(median(samplesMs).toFixed(4)),
      fuelUsed: lastPlan.metrics.fuelUsed,
      allocationsUsed: lastPlan.metrics.allocationsUsed,
      actionCount: lastPlan.metrics.actionCount,
    };
  });

  const crossMediaDemo = runCrossMediaPatternDemo([0, 2, 1, 3], 8);
  const modelReport = await runEvalSuite(null);

  return {
    loc: { core: coreLoc, host: hostLoc, experiments: expLoc },
    bundles: { runtimeOnly: runtimeOnlyBundle, coreOnly: coreBundle, corePlusHost: fullBundle },
    describeTokens: {
      fullReference: tokenCount(fullDescribe),
      turtleOnly: tokenCount(turtleDescribe),
    },
    workloads: workloadMetrics,
    crossMediaDemoCounts: {
      turtleActions: crossMediaDemo.turtleActions.length,
      musicActions: crossMediaDemo.musicActions.length,
      animationKeyframes: crossMediaDemo.animationKeyframes.length,
    },
    modelBenchmark: modelReport,
  };
}
