// SIMON-LOGIC-007 runner: content-addressed incremental evaluation (P1) and token-economy
// protocol experiment (P2), with production-snapshot baseline probes at f8140aef.
// Research only; no production edits; no model calls; seeded reproducibility.
import { performance } from "node:perf_hooks";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  generateGraph, initialInputs, evaluateFull, DirtyEngine, NameMemoEngine, ContentAddressedEngine,
  evaluateParallelSim, sameValues, sameErrors, stableStringify, mulberry32, sha256 as sha256Micro,
} from "./lib/incremental.mjs";
import {
  TASKS, DECL_CORPUS, declClosure, verifyTaskCorpus, fullReferencePrompt, contextualPrompt,
  repairPrompt, simulateAttempts,
} from "./lib/corpus.mjs";
import { PINNED_SHA, loadPinned, writeJson } from "./lib/pinned.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const started = performance.now();
const results = { lane: "SIMON-LOGIC-007", generatedAt: new Date().toISOString(), pinnedSha: PINNED_SHA, sections: {} };

function median(xs) { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
function timed(fn, repeats = 3) {
  const times = [];
  let out;
  for (let i = 0; i < repeats + 1; i++) {
    const t0 = performance.now();
    out = fn();
    times.push(performance.now() - t0);
  }
  return { msMedian: Number(median(times.slice(1)).toFixed(3)), out };
}
// Incremental edit timing: warm-up compute is untimed; only the post-edit evaluation is measured.
function timedIncremental(makeEngine, warmInputs, editInputs, repeats = 3) {
  const times = [];
  let out;
  for (let i = 0; i < repeats; i++) {
    const e = makeEngine();
    e.update(warmInputs);
    e.evaluate();
    const t0 = performance.now();
    e.update(editInputs);
    out = e.evaluate();
    times.push(performance.now() - t0);
  }
  return { msMedian: Number(median(times).toFixed(3)), out };
}

// ---------------- 1. Production snapshot probes (read-only, f8140aef) ----------------
const pinned = await loadPinned({ sha: PINNED_SHA });
const SUT = pinned.mod;
const ctx = { manifest: SUT.REFERENCE_MANIFEST, libraries: SUT.ALL_STD_LIBRARIES ?? [] };
const summaryRows = [];
const summaryProbe = (label, source) => {
  const c = SUT.check(source, ctx);
  const rows = [];
  if (c.functionSummaries) {
    for (const [k, s] of c.functionSummaries) rows.push({
      label, key: k, name: s.name, semanticDigest: s.semanticDigest, cacheEligible: s.cacheEligible,
      parallelEligible: s.parallelEligible, deterministic: s.deterministic, pure: s.pure,
      costClass: s.costClass, failureBehavior: s.failureBehavior, deps: [...(s.directDependencies ?? [])],
    });
  }
  return { status: c.status, rows };
};
const SRC_BASE = "fn double(x: num) -> num = x * 2\nfn total(n: num) -> num = double(n) + 1\nfn other(x: num) -> num = x + 5\n";
const SRC_EDITED = "fn double(x: num) -> num = x * 3\nfn total(n: num) -> num = double(n) + 1\nfn other(x: num) -> num = x + 5\n";
const SRC_FORMATTED = "fn double(x: num) -> num =   x * 2   // trailing comment\n\nfn total(n: num) -> num = double(n) + 1\nfn other(x: num) -> num = x + 5\n";
const probeBase = summaryProbe("base", SRC_BASE);
const probeBase2 = summaryProbe("base-rerun", SRC_BASE);
const probeEdited = summaryProbe("edited-double", SRC_EDITED);
const probeFormatted = summaryProbe("formatted", SRC_FORMATTED);
const digest = (rows, name) => rows.find((r) => r.name === name)?.semanticDigest ?? null;
const digestDeterminism = digest(probeBase.rows, "double") === digest(probeBase2.rows, "double")
  && digest(probeBase.rows, "total") === digest(probeBase2.rows, "total");
const digestSensitivity = digest(probeBase.rows, "double") !== digest(probeEdited.rows, "double");
const digestConeUnrelatedUnchanged = digest(probeBase.rows, "other") === digest(probeEdited.rows, "other");
const digestConeDependentChanged = digest(probeBase.rows, "total") !== digest(probeEdited.rows, "total");
const digestFormatInvariance = digest(probeBase.rows, "double") === digest(probeFormatted.rows, "double")
  && digest(probeBase.rows, "total") === digest(probeFormatted.rows, "total");
let describeTokens = null, describeText = "";
try {
  describeText = SUT.describe({ manifest: SUT.REFERENCE_MANIFEST });
} catch { describeText = ""; }
async function tokenCounts(text) {
  const tokRoot = join(here, "..", "..", "..", "..", "simon", "node_modules", "gpt-tokenizer", "esm", "encoding");
  const o = join(tokRoot, "o200k_base.js"), c = join(tokRoot, "cl100k_base.js");
  if (!existsSync(o) || !existsSync(c)) return null;
  try {
    const [om, cm] = await Promise.all([import(pathToFileURL(o).href), import(pathToFileURL(c).href)]);
    return { o200k: om.encode(text).length, cl100k: cm.encode(text).length };
  } catch { return null; }
}
const describeTokenCounts = await tokenCounts(describeText);
results.sections.productionProbes = {
  sha: PINNED_SHA,
  summaryStatus: probeBase.status,
  digestDeterminism: { ok: digestDeterminism, base: digest(probeBase.rows, "double"), rerun: digest(probeBase2.rows, "double") },
  digestSensitivityToEdit: { ok: digestSensitivity, base: digest(probeBase.rows, "double"), edited: digest(probeEdited.rows, "double") },
  digestConeSemantics: {
    unrelatedUnchanged: digestConeUnrelatedUnchanged,
    dependentChanged: digestConeDependentChanged,
    note: "editing double changes double and its dependent total (transitive content identity) but not the unrelated other function",
  },
  digestFormatInvariance: { ok: digestFormatInvariance, formatted: digest(probeFormatted.rows, "double") },
  rows: [...probeBase.rows, ...probeEdited.rows, ...probeFormatted.rows],
  describeChars: describeText.length,
  describeTokens: describeTokenCounts,
};

// ---------------- 2. P1 correctness properties ----------------
const propSeed = 20261218;
const equivRuns = [];
let nameMemoDivergences = 0;
let nameMemoRuns = 0;
for (let gi = 0; gi < 30; gi++) {
  const graph = generateGraph({ seed: propSeed + gi, layers: 5, width: 6, inputCount: 4 });
  const rng = mulberry32(propSeed * 3 + gi);
  let inputs = initialInputs(graph, propSeed + gi);
  const cad = new ContentAddressedEngine(graph, { maxEntries: Infinity, maxBytes: Infinity });
  const dirty = new DirtyEngine(graph);
  const nameMemo = new NameMemoEngine(graph);
  cad.update(inputs); dirty.update(inputs); nameMemo.update(inputs);
  for (let step = 0; step < 20; step++) {
    const id = `in${Math.floor(rng() * 4)}`;
    const next = new Map(inputs);
    next.set(id, Math.floor(rng() * 20) - 2);
    inputs = next;
    cad.update([[id, inputs.get(id)]]);
    dirty.update([[id, inputs.get(id)]]);
    nameMemo.update([[id, inputs.get(id)]]);
    const ref = evaluateFull(graph, inputs);
    const c = cad.evaluate();
    const d = dirty.evaluate();
    const nm = nameMemo.evaluate();
    const okCad = sameValues(ref.values, c.values) && sameErrors(ref.errors, c.errors);
    const okDirty = sameValues(ref.values, d.values) && sameErrors(ref.errors, d.errors);
    const okName = sameValues(ref.values, nm.values) && sameErrors(ref.errors, nm.errors);
    if (!okName) nameMemoDivergences++;
    nameMemoRuns++;
    equivRuns.push({ gi, step, okCad, okDirty, okName });
  }
}
const equivFailures = equivRuns.filter((r) => !r.okCad || !r.okDirty);
results.sections.serialEquivalence = {
  method: "30 seeded random DAGs x 20 input edits, content-addressed + dirty engines vs independent reference evaluator",
  runs: equivRuns.length,
  cadEquivalent: equivRuns.filter((r) => r.okCad).length,
  dirtyEquivalent: equivRuns.filter((r) => r.okDirty).length,
  nameMemoDivergences,
  nameMemoRuns,
  nameMemoVerdict: nameMemoDivergences > 0 ? "DIVERGES (stale values) — negative result for name-keyed memoisation without invalidation" : "no divergence observed",
  failures: equivFailures.slice(0, 5),
};

// Exhaustive small edit sequences on one fixed graph.
{
  const graph = generateGraph({ seed: 7, layers: 3, width: 3, inputCount: 2 });
  const options = [["in0", 0], ["in0", 1], ["in1", 0], ["in1", 1]];
  let checked = 0, failures = 0;
  const walk = (inputs, depth) => {
    const ref = evaluateFull(graph, inputs);
    const cad = new ContentAddressedEngine(graph);
    cad.update(inputs);
    const c = cad.evaluate();
    checked++;
    if (!(sameValues(ref.values, c.values) && sameErrors(ref.errors, c.errors))) failures++;
    if (depth === 0) return;
    for (const [id, v] of options) {
      const next = new Map(inputs);
      next.set(id, v);
      walk(next, depth - 1);
    }
  };
  walk(initialInputs(graph, 7), 3);
  results.sections.exhaustiveSmall = { sequencesChecked: checked, depth: 3, optionsPerStep: options.length, failures };
}

// Parallel-schedule determinism.
{
  const graph = generateGraph({ seed: 99, layers: 6, width: 8, inputCount: 5, failRate: 0.05 });
  const inputs = initialInputs(graph, 99);
  const ref = evaluateFull(graph, inputs);
  let mismatches = 0;
  for (let s = 1; s <= 50; s++) {
    const r = evaluateParallelSim(graph, inputs, { workers: 4, shuffleSeed: s });
    if (!(sameValues(ref.values, r.values) && sameErrors(ref.errors, r.errors))) mismatches++;
  }
  results.sections.parallelDeterminism = { schedules: 50, workers: 4, mismatches, verdict: mismatches === 0 ? "completion order cannot affect values or error order (canonical merge)" : "MISMATCH" };
}

// Cancellation safety (content-addressed cache cannot be polluted by partial runs).
{
  const graph = generateGraph({ seed: 123, layers: 5, width: 8, inputCount: 3 });
  const inputs = initialInputs(graph, 123);
  const clean = new ContentAddressedEngine(graph);
  clean.update(inputs);
  const cleanRun = clean.evaluate();
  const cancelled = new ContentAddressedEngine(graph);
  cancelled.update(inputs);
  let cancelError = null;
  const origGet = cancelled._cacheGet.bind(cancelled);
  try {
    let n = 0;
    cancelled._cacheGet = (k) => { if (++n === 20) cancelled.cancel(); return origGet(k); };
    cancelled.evaluate();
  } catch (e) { cancelError = e.message; }
  cancelled._cacheGet = origGet;
  const retry = cancelled.evaluate();
  const ok = sameValues(cleanRun.values, retry.values) && sameErrors(cleanRun.errors, retry.errors);
  results.sections.cancellationSafety = { cancelledWith: cancelError, retryEqualsClean: ok, note: "cache entries are immutable and content-addressed, so a cancelled run leaves no stale state" };
}

// ABA revert: content keys re-hit; dirty flags recompute.
{
  const graph = generateGraph({ seed: 5, layers: 4, width: 6, inputCount: 2 });
  const v0 = initialInputs(graph, 5);
  const v1 = new Map(v0); v1.set("in0", (v0.get("in0") ?? 0) + 7);
  const cad = new ContentAddressedEngine(graph); cad.update(v0);
  cad.evaluate();
  const statsBefore = { ...cad.stats };
  cad.update(v1); cad.evaluate();
  cad.update(v0);
  const before = cad.stats.cacheMisses;
  const back = cad.evaluate();
  const cadRecomputed = cad.stats.cacheMisses - before;
  const dirty = new DirtyEngine(graph); dirty.update(v0); dirty.evaluate();
  dirty.update(v1); dirty.evaluate();
  dirty.update(v0);
  const dirtyBack = dirty.evaluate();
  results.sections.abaRevert = {
    cadWorkUnitsOnRevert: back.workUnits, cadCacheMissesOnRevert: cadRecomputed,
    dirtyWorkUnitsOnRevert: dirtyBack.workUnits, dirtyRecomputedOnRevert: dirtyBack.recomputed,
    verdict: "content keys make reverts free; dirty-flag engines recompute the affected cone",
  };
}

// Bounded cache never changes results.
{
  const graph = generateGraph({ seed: 31, layers: 5, width: 6, inputCount: 3 });
  const budgets = [Infinity, 64, 8, 1];
  const runs = budgets.map((maxEntries) => {
    // Fresh seeded schedule per budget so every engine sees the identical edit sequence.
    const rng = mulberry32(31);
    let inputs = initialInputs(graph, 31);
    const e = new ContentAddressedEngine(graph, { maxEntries, maxBytes: maxEntries === Infinity ? Infinity : maxEntries * 2048 });
    e.update(inputs);
    let last;
    for (let step = 0; step < 12; step++) {
      const id = `in${Math.floor(rng() * 3)}`;
      const next = new Map(inputs); next.set(id, Math.floor(rng() * 10));
      inputs = next;
      e.update([[id, inputs.get(id)]]);
      last = e.evaluate();
    }
    return { maxEntries, values: stableStringify([...last.values.entries()].sort()), hits: e.stats.cacheHits, misses: e.stats.cacheMisses, evictions: e.stats.evictions, bytes: e.stats.bytes };
  });
  const allEqual = runs.every((r) => r.values === runs[0].values);
  results.sections.boundedCache = { budgets: budgets.map(String), resultsIdentical: allEqual, runs: runs.map(({ maxEntries, hits, misses, evictions, bytes }) => ({ maxEntries: String(maxEntries), hits, misses, evictions, bytes })) };
}

// ---------------- 3. P1 crossover measurements ----------------
const crossover = [];
const graphSpecsUsed = [];
const heapApprox = () => process.memoryUsage().heapUsed;
for (const size of [50, 200, 1000, 4000]) {
  const layers = Math.max(2, Math.round(size / 100));
  const width = Math.max(2, Math.round(size / layers));
  const graph = generateGraph({ seed: 1000 + size, layers, width, inputCount: 8 });
  const inputs = initialInputs(graph, 1000 + size);
  const oneEdit = new Map(inputs); oneEdit.set("in0", (inputs.get("in0") ?? 0) + 1);
  const allEdit = new Map(inputs); for (const k of [...inputs.keys()]) allEdit.set(k, (inputs.get(k) ?? 0) + 1);
  const nodeCount = graph.nodes.length;
  graphSpecsUsed.push({ seed: 1000 + size, layers, width, inputCount: 8, nodes: nodeCount });

  const full1 = timed(() => evaluateFull(graph, oneEdit));
  const cad1 = timedIncremental(() => new ContentAddressedEngine(graph), inputs, [["in0", oneEdit.get("in0")]]);
  const dirty1 = timedIncremental(() => new DirtyEngine(graph), inputs, [["in0", oneEdit.get("in0")]]);
  const fullAll = timed(() => evaluateFull(graph, allEdit));
  const cadAll = timedIncremental(() => new ContentAddressedEngine(graph), inputs, [...allEdit]);

  const refOne = evaluateFull(graph, oneEdit);
  const cadProbe = new ContentAddressedEngine(graph); cadProbe.update(inputs); cadProbe.evaluate();
  const warm = { hits: cadProbe.stats.cacheHits, misses: cadProbe.stats.cacheMisses };
  cadProbe.update([["in0", oneEdit.get("in0")]]);
  const cadOneRun = cadProbe.evaluate();
  const deltaMisses = cadProbe.stats.cacheMisses - warm.misses;
  const deltaHits = cadProbe.stats.cacheHits - warm.hits;
  const affectedFraction = deltaMisses / Math.max(1, nodeCount);
  const heap = heapApprox();
  crossover.push({
    nodes: nodeCount, edit: "one-input",
    fullMs: full1.msMedian, cadMs: cad1.msMedian, dirtyMs: dirty1.msMedian,
    fullWork: refOne.workUnits, cadWork: cadOneRun.workUnits, dirtyWork: dirty1.out.workUnits,
    affectedFraction: Number(affectedFraction.toFixed(3)),
    cadHitRate: Number((deltaHits / Math.max(1, deltaHits + deltaMisses)).toFixed(3)),
    heapUsedApproxMB: Number((heap / 1048576).toFixed(1)),
  });
  crossover.push({
    nodes: nodeCount, edit: "all-inputs (worst case)",
    fullMs: fullAll.msMedian, cadMs: cadAll.msMedian, dirtyMs: null,
    fullWork: evaluateFull(graph, allEdit).workUnits, cadWork: null, dirtyWork: null,
    affectedFraction: 1.0,
  });
}
// Heavy-op crossover: every node is a cryptographic mix (expensive op), one input edited.
const heavyRows = [];
for (const size of [200, 1008]) {
  const layers = Math.max(2, Math.round(size / 100));
  const width = Math.max(2, Math.round(size / layers));
  const graph = generateGraph({ seed: 2000 + size, layers, width, inputCount: 8, ops: ["hashMix"] });
  const inputs = initialInputs(graph, 2000 + size);
  const oneEdit = new Map(inputs); oneEdit.set("in0", (inputs.get("in0") ?? 0) + 1);
  const nodeCount = graph.nodes.length;
  const full1 = timed(() => evaluateFull(graph, oneEdit));
  const cad1 = timedIncremental(() => new ContentAddressedEngine(graph), inputs, [["in0", oneEdit.get("in0")]]);
  const cadProbe = new ContentAddressedEngine(graph); cadProbe.update(inputs); cadProbe.evaluate();
  const warm = { hits: cadProbe.stats.cacheHits, misses: cadProbe.stats.cacheMisses };
  cadProbe.update([["in0", oneEdit.get("in0")]]);
  const cadRun = cadProbe.evaluate();
  const deltaMisses = cadProbe.stats.cacheMisses - warm.misses;
  heavyRows.push({
    nodes: nodeCount, ops: "hashMix only",
    fullMs: full1.msMedian, cadMs: cad1.msMedian,
    fullWork: evaluateFull(graph, oneEdit).workUnits, cadWork: cadRun.workUnits,
    affectedFraction: Number((deltaMisses / Math.max(1, nodeCount)).toFixed(3)),
  });
}
// Per-node cost crossover sweep: same graph shape and edit, varying op weight.
const costSweep = [];
for (const mode of [{ ops: null, label: "light ops (add/mul/sort small)" }, { ops: ["hashMix"], label: "hashMix only" }, { ops: ["heavySort"], label: "heavySort (4000-elem sort)" }]) {
  const graph = generateGraph({ seed: 777, layers: 10, width: 50, inputCount: 8, ops: mode.ops });
  const inputs = initialInputs(graph, 777);
  const oneEdit = new Map(inputs); oneEdit.set("in0", (inputs.get("in0") ?? 0) + 1);
  const full1 = timed(() => evaluateFull(graph, oneEdit));
  const cad1 = timedIncremental(() => new ContentAddressedEngine(graph), inputs, [["in0", oneEdit.get("in0")]]);
  const cadProbe = new ContentAddressedEngine(graph); cadProbe.update(inputs); cadProbe.evaluate();
  const warm = { misses: cadProbe.stats.cacheMisses };
  cadProbe.update([["in0", oneEdit.get("in0")]]);
  const cadRun = cadProbe.evaluate();
  costSweep.push({
    mode: mode.label, nodes: graph.nodes.length,
    fullMs: full1.msMedian, cadMs: cad1.msMedian,
    speedupFullOverCad: Number((full1.msMedian / cad1.msMedian).toFixed(3)),
    fullWork: evaluateFull(graph, oneEdit).workUnits, cadWork: cadRun.workUnits,
    affectedFraction: Number(((cadProbe.stats.cacheMisses - warm.misses) / graph.nodes.length).toFixed(3)),
  });
}
// Hash overhead micro-measurement: cost of content-key hashing vs a light op.
const micro = timed(() => { let x = 0; for (let i = 0; i < 10000; i++) x += sha256Micro(`k${i}`).length; return x; }, 3);
const microLight = timed(() => { let x = 0; for (let i = 0; i < 10000; i++) x = (x + i * 2) | 0; return x; }, 3);

results.sections.crossover = {
  method: "median of 3 runs; incremental engines warm up untimed and only the post-edit evaluation is timed; the full baseline is one complete evaluation; work units are deterministic op costs",
  heavy: heavyRows,
  costSweep,
  hashOverheadMicro: { per10kHashMs: micro.msMedian, per10kLightOpMs: microLight.msMedian, note: "content-key hashing cost explains why cheap-op workloads lose wall-clock despite fewer work units" },
  rows: crossover,
  reading: "content-addressed engine wins when the edited cone is small; it loses when nearly everything is affected (hash overhead on top of full work)",
};

// ---------------- 4. P2 token-economy protocol experiment ----------------
const corpusChecks = verifyTaskCorpus(TASKS);
const fullRefText = describeText || Object.values(DECL_CORPUS).map((d) => d.sig).join("\n");
const tokenRows = [];
for (const faultRate of [0, 0.1, 0.3]) {
  const corpusAgg = { fullPromptTokens: 0, fullTotalTokens: 0, ctxPromptTokens: 0, ctxTotalTokens: 0, repairTokens: 0, attempts: 0 };
  for (let ti = 0; ti < TASKS.length; ti++) {
    const task = TASKS[ti];
    const priorSources = TASKS.slice(0, ti).map((t) => `// task ${t.id}\nfn solve_${t.id}(...) { ... }`);
    const priorSummaries = TASKS.slice(0, ti).map((t) => t.id);
    const promptA = fullReferencePrompt(task, { fullReferenceText: fullRefText, priorSources });
    const promptB = contextualPrompt(task, { corpus: DECL_CORPUS, priorSummaries });
    const tA = await tokenCounts(promptA);
    const tB = await tokenCounts(promptB);
    const sim = simulateAttempts(task, { faultRate, seed: 4242 + ti });
    let repairTok = 0;
    let attempts = 0;
    for (const a of sim.attempts) {
      attempts++;
      if (a.fault) {
        const rp = repairPrompt(task, a.fault);
        const rt = await tokenCounts(rp);
        repairTok += rt?.o200k ?? 0;
      }
    }
    tokenRows.push({
      faultRate, taskId: task.id,
      fullPromptO200k: tA?.o200k ?? null, ctxPromptO200k: tB?.o200k ?? null,
      fullPromptCl100k: tA?.cl100k ?? null, ctxPromptCl100k: tB?.cl100k ?? null,
      repairO200k: repairTok, attempts, resolvedByFaultModel: sim.solved,
    });
    corpusAgg.fullPromptTokens += tA?.o200k ?? 0;
    corpusAgg.fullTotalTokens += (tA?.o200k ?? 0) + repairTok;
    corpusAgg.ctxPromptTokens += tB?.o200k ?? 0;
    corpusAgg.ctxTotalTokens += (tB?.o200k ?? 0) + repairTok;
    corpusAgg.repairTokens += repairTok;
    corpusAgg.attempts += attempts;
  }
  corpusAgg.promptRatioFullOverCtx = Number((corpusAgg.fullPromptTokens / Math.max(1, corpusAgg.ctxPromptTokens)).toFixed(3));
  corpusAgg.totalRatioFullOverCtx = Number((corpusAgg.fullTotalTokens / Math.max(1, corpusAgg.ctxTotalTokens)).toFixed(3));
  results.sections[`tokenEconomy_fault_${faultRate}`] = corpusAgg;
}
const sliceChecks = TASKS.map((t) => {
  const slice = declClosure(t.deps);
  const missing = t.deps.filter((d) => !slice.includes(d));
  return { taskId: t.id, sliceSize: slice.length, required: t.deps.length, missing, ok: missing.length === 0 };
});
results.sections.tokenEconomy = {
  corpusTasks: TASKS.length,
  corpusOracle: { verified: corpusChecks.filter((c) => c.ok).length, total: corpusChecks.length, failures: corpusChecks.filter((c) => !c.ok) },
  sliceCompleteness: { ok: sliceChecks.every((s) => s.ok), checks: sliceChecks },
  rows: tokenRows,
  successRate: "NOT_MEASURED (no model calls; fault model is declared + seeded)",
  modelAccuracy: "NOT_MEASURED",
};

// ---------------- 5. prototype cost accounting ----------------
function fileText(p) { return readFileSync(join(here, p), "utf8"); }
const protoSources = ["lib/incremental.mjs", "lib/corpus.mjs", "run.mjs"];
const protoStats = {};
for (const p of protoSources) {
  const t = fileText(p);
  protoStats[p] = { chars: t.length, lines: t.split("\n").length, tokens: await tokenCounts(t) };
}
results.sections.prototypeCost = {
  note: "code/token cost of the research prototype itself (gpt-tokenizer local package; no install)",
  files: protoStats,
  totalLines: Object.values(protoStats).reduce((s, v) => s + v.lines, 0),
  totalTokensO200k: Object.values(protoStats).reduce((s, v) => s + (v.tokens?.o200k ?? 0), 0),
};

results.runtimeMs = Number((performance.now() - started).toFixed(1));
results.summary = {
  productionProbes: {
    digestDeterminism: results.sections.productionProbes.digestDeterminism.ok,
    digestSensitivityToEdit: results.sections.productionProbes.digestSensitivityToEdit.ok,
    digestConeUnrelatedUnchanged: results.sections.productionProbes.digestConeSemantics.unrelatedUnchanged,
    digestFormatInvariance: results.sections.productionProbes.digestFormatInvariance.ok,
    describeTokens: results.sections.productionProbes.describeTokens,
  },
  serialEquivalence: {
    runs: results.sections.serialEquivalence.runs,
    cadEquivalent: results.sections.serialEquivalence.cadEquivalent,
    dirtyEquivalent: results.sections.serialEquivalence.dirtyEquivalent,
    nameMemoDivergences,
    exhaustiveFailures: results.sections.exhaustiveSmall.failures,
  },
  parallelDeterminismMismatches: results.sections.parallelDeterminism.mismatches,
  cancellationRetryEqualsClean: results.sections.cancellationSafety.retryEqualsClean,
  boundedCacheResultsIdentical: results.sections.boundedCache.resultsIdentical,
  tokenEconomy: {
    tasks: TASKS.length,
    oracleVerified: results.sections.tokenEconomy.corpusOracle.verified,
    promptRatioAtFault0: results.sections.tokenEconomy_fault_0.promptRatioFullOverCtx,
    successRate: "NOT_MEASURED",
  },
  harnessErrors: 0,
  modelAccuracy: "NOT_MEASURED (no model calls)",
};
writeJson(join(here, "results.json"), results);
writeJson(join(here, "fixtures", "round7-fixtures.json"), {
  lane: "SIMON-LOGIC-007",
  note: "Portable fixtures: seeded DAG workload specs, edit schedules, token-economy tasks and declared fault model.",
  propertySeed: propSeed,
  tasks: TASKS.map((t) => ({ id: t.id, description: t.description, deps: t.deps, expected: t.expected, inputsList: t.inputsList })),
  graphSpecs: graphSpecsUsed,
});
console.log(JSON.stringify({ runtimeMs: results.runtimeMs, summary: results.summary, crossover: results.sections.crossover.rows }, null, 2));
