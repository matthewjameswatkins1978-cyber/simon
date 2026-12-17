// SIMON-LOGIC-004 executable research harness:
// 1) 24+ accepted/rejected checked structural recursion + totality fixtures in an
//    isolated prototype (no production recursion, no production edits);
// 2) apples-to-apples recursion vs bounded fold/scan cost comparison in the prototype;
// 3) actual pinned SIMON-005 (00b07a5) execution of fold/scan equivalents;
// 4) AI-usability metrics (source/AST/tokens, diagnostics, describe() budget).
import { performance } from "node:perf_hooks";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { check, evaluate, tokenize, DEFAULT_LIMITS, typeToString } from "./lib/recursion.mjs";
import { RECURSION_FIXTURES, FOLD_SCAN_SOURCES } from "./lib/fixtures.mjs";
import { loadPinned, writeJson } from "../round3/lib/pinned.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const getArg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const strict = args.includes("--strict");
const outPath = getArg("--out") ?? join(here, "results.json");
const SUT_SHA = "00b07a5251da0d899c933e354dc53fec038ade62";
const started = performance.now();

function deepEqual(a, b) {
  if (typeof a === "number" && typeof b === "number") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a), bk = Object.keys(b);
    return ak.length === bk.length && ak.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return a === b;
}
function countAstNodes(node) {
  if (Array.isArray(node)) return node.reduce((s, x) => s + countAstNodes(x), 0);
  if (node && typeof node === "object") {
    let n = 1;
    for (const [k, v] of Object.entries(node)) {
      if (k === "span" || k === "lastTok") continue;
      n += countAstNodes(v);
    }
    return n;
  }
  return 0;
}
function tokenMetrics(source) {
  const lex = tokenize(source);
  const toks = lex.tokens.filter((t) => t.kind !== "NEWLINE" && t.kind !== "EOF");
  return { chars: source.length, lines: source.split(/\r?\n/).length, lexicalTokens: toks.length, lexDiagnostics: lex.diagnostics.length };
}
const diagCodes = (c) => [...new Set((c.diagnostics ?? []).map((d) => d.code))];
const hasAll = (list, expected) => expected.every((x) => list.includes(x));
const hasAny = (list, expected) => expected.some((x) => list.includes(x));

// ---------------- 1. Fixture execution ----------------
const fixtureResults = [];
const failures = [];
for (const f of RECURSION_FIXTURES) {
  const c = check(f.source);
  const codes = diagCodes(c);
  let ok = true;
  const details = { status: c.status, codes, diagnostics: c.diagnostics.map((d) => ({ code: d.code, message: d.message })) };
  if (f.expect === "valid") {
    if (c.status !== "valid") { ok = false; details.stage = "check"; }
    else {
      const recursiveProofs = Object.entries(c.proofs).filter(([, p]) => p.recursive);
      if (recursiveProofs.length === 0) { ok = false; details.stage = "proof-missing"; }
      else if (recursiveProofs.some(([, p]) => p.termination !== "proven" || p.totality !== "proven_modulo_resource_caps")) {
        ok = false; details.stage = "proof-not-accepted";
      }
      details.proofs = Object.fromEntries(Object.entries(c.proofs).map(([n, p]) => [n, p]));
      const evals = [];
      for (const ev of f.evals ?? []) {
        const r = evaluate(c, ev.fn, ev.args, ev.limits ?? {});
        let pass;
        if (ev.expectedError) pass = !r.ok && r.error.code === ev.expectedError;
        else pass = r.ok && deepEqual(r.value, ev.expected);
        if (!pass) ok = false;
        evals.push({
          fn: ev.fn,
          argsSummary: ev.args.map((a) => (Array.isArray(a) ? `list(${a.length})` : a)),
          expected: ev.expectedError ?? ev.expected,
          pass,
          actual: r.ok ? r.value : r.error.code,
          metrics: r.metrics,
          limits: ev.limits ?? null,
          note: ev.note ?? null,
        });
      }
      details.evals = evals;
    }
  } else {
    if (c.status !== "invalid") { ok = false; details.stage = "expected-invalid"; }
    else if (f.anyCodes ? !hasAny(codes, f.expectedCodes) : !hasAll(codes, f.expectedCodes)) {
      ok = false; details.stage = "diagnostic"; details.expectedCodes = f.expectedCodes;
    }
  }
  const row = { id: f.id, feature: f.feature, expect: f.expect, ok, details, note: f.note };
  fixtureResults.push(row);
  if (!ok) failures.push({ id: f.id, feature: f.feature, expect: f.expect, details });
}

// ---------------- 2. Prototype recursion vs bounded fold/scan (same evaluator) ----------------
const list20 = Array.from({ length: 20 }, (_, i) => i + 1);
const list10 = Array.from({ length: 10 }, (_, i) => i + 1);
const byId = new Map(RECURSION_FIXTURES.map((f) => [f.id, f]));
const foldChecks = [];
function runPrototypeTask(label, foldKey, foldFn, args, recFixtureId, recFn, recArgs, expected, limits = {}) {
  const foldCheck = check(FOLD_SCAN_SOURCES[foldKey]);
  const recCheck = check(byId.get(recFixtureId).source);
  const foldEval = foldCheck.status === "valid" ? evaluate(foldCheck, foldFn, args, limits) : { ok: false, error: { code: "CHECK_INVALID" }, metrics: null };
  const recEval = recCheck.status === "valid" ? evaluate(recCheck, recFn, recArgs, limits) : { ok: false, error: { code: "CHECK_INVALID" }, metrics: null };
  const ok = foldCheck.status === "valid" && recCheck.status === "valid" && foldEval.ok && recEval.ok && deepEqual(foldEval.value, expected) && deepEqual(recEval.value, expected);
  foldChecks.push({
    label,
    expected,
    fold: { fn: foldFn, value: foldEval.ok ? foldEval.value : foldEval.error.code, metrics: foldEval.metrics, proof: foldCheck.proofs[foldFn], source: tokenMetrics(FOLD_SCAN_SOURCES[foldKey]) },
    recursion: { fn: recFn, value: recEval.ok ? recEval.value : recEval.error.code, metrics: recEval.metrics, proof: recCheck.proofs[recFn], source: tokenMetrics(byId.get(recFixtureId).source) },
    sameEvaluatorValueEqual: foldEval.ok && recEval.ok ? deepEqual(foldEval.value, recEval.value) : false,
    ok,
  });
}
runPrototypeTask("list20 sum", "sum_fold", "sum_fold", [list20], "rec-pos-list-sum-guarded-at", "lsum", [list20], 210);
runPrototypeTask("list20 length", "len_fold", "len_fold", [list20], "rec-pos-list-length", "llen", [list20], 20);
runPrototypeTask("list20 reverse", "rev_fold", "rev_fold", [list20], "rec-pos-list-reverse", "lrev", [list20, []], [...list20].reverse());
runPrototypeTask("factorial5", "fact_fold", "fact_fold", [5], "rec-pos-factorial", "fac", [5], 120);
runPrototypeTask("fib18", "fib_fold", "fib_fold", [18], "rec-pos-fib-termination-vs-fuel", "fib", [18], 2584, { maxFuel: 5_000_000 });
// prefix scan has no minimal single-measure recursion equivalent; run and record it.
{
  const c = check(FOLD_SCAN_SOURCES.prefix_scan);
  const r = c.status === "valid" ? evaluate(c, "prefix_scan", [list10]) : null;
  const expected = [0];
  let acc = 0;
  for (const x of list10) { acc += x; expected.push(acc); }
  const ok = c.status === "valid" && r?.ok && deepEqual(r.value, expected);
  foldChecks.push({
    label: "list10 prefix_sum_scan",
    expected,
    fold: { fn: "prefix_scan", value: r?.ok ? r.value : r?.error?.code, metrics: r?.metrics ?? null, proof: c.proofs.prefix_scan, source: tokenMetrics(FOLD_SCAN_SOURCES.prefix_scan) },
    recursion: { note: "no equivalent single-measure recursion fixture; cumulative output requires list-building across map/ctx helpers" },
    sameEvaluatorValueEqual: ok,
    ok,
  });
}

// ---------------- 3. Actual pinned SIMON-005 fold/scan execution ----------------
const { mod: SUT, sha: usedSha } = await loadPinned({ sha: SUT_SHA });
const ctx = { manifest: SUT.REFERENCE_MANIFEST, libraries: SUT.ALL_STD_LIBRARIES ?? [] };
const simonHandler = (stateType, expr, fns) =>
  `${fns}\n\non go() -> { state: ${stateType}, actions: list<action> } {\n  { state: ${expr}, actions: [] }\n}\n`;
const listLit = (xs) => `[${xs.join(", ")}]`;
const actualComparative = [
  { key: "sum_fold", fn: "sum_fold", argExpr: listLit(list20), stateType: "num", expected: 210 },
  { key: "len_fold", fn: "len_fold", argExpr: listLit(list20), stateType: "num", expected: 20 },
  { key: "rev_fold", fn: "rev_fold", argExpr: listLit(list20), stateType: "list<num>", expected: [...list20].reverse() },
  { key: "prefix_scan", fn: "prefix_scan", argExpr: listLit(list10), stateType: "list<num>", expected: foldChecks.find((x) => x.label === "list10 prefix_sum_scan").expected },
  { key: "fact_fold", fn: "fact_fold", argExpr: "5", stateType: "num", expected: 120 },
  { key: "fib_fold", fn: "fib_fold", argExpr: "18", stateType: "num", expected: 2584 },
];
const actualSutResults = [];
for (const t of actualComparative) {
  const src = simonHandler(t.stateType, `${t.fn}(${t.argExpr})`, FOLD_SCAN_SOURCES[t.key]);
  let result = { key: t.key, fn: t.fn, ok: false };
  try {
    const c = SUT.check(src, ctx);
    const codes = diagCodes(c);
    let plan = null;
    if (c.status === "valid") plan = SUT.plan(c, "go", null, null);
    const value = plan?.ok ? plan.state : plan?.error?.code ?? null;
    const ok = c.status === "valid" && plan?.ok && deepEqual(plan.state, t.expected);
    result = {
      key: t.key, fn: t.fn, ok, expected: t.expected, value,
      status: c.status, codes, metrics: plan?.ok ? plan.metrics : plan?.metrics ?? null,
      astNodes: c.ast?.nodeCount ?? null,
      source: { chars: src.length, lexicalTokens: tokenMetrics(src).lexicalTokens },
      testFold: !FOLD_SCAN_SOURCES[t.key].includes("decreasing"), // ordinary A+/Simon-P, no recursion annotation
    };
  } catch (e) { result.error = e.message; }
  actualSutResults.push(result);
}
// Actual SUT list length 40 fold succeeds where recursion prototype hits default maxCallDepth 32.
{
  const src = simonHandler("num", `len_fold(${listLit(Array.from({ length: 40 }, (_, i) => i + 1))})`, FOLD_SCAN_SOURCES.len_fold);
  const c = SUT.check(src, ctx);
  const plan = c.status === "valid" ? SUT.plan(c, "go", null, null) : null;
  actualSutResults.push({
    key: "len_fold_40_depth_contrast",
    fn: "len_fold",
    ok: c.status === "valid" && plan?.ok && plan.state === 40,
    expected: 40,
    value: plan?.ok ? plan.state : plan?.error?.code,
    status: c.status,
    metrics: plan?.ok ? plan.metrics : plan?.metrics ?? null,
    comparison: "fold succeeds with depth ~2 while recursion prototype at default maxCallDepth=32 returns CALL_DEPTH_EXCEEDED",
  });
}

// ---------------- 4. describe() budget and AI-usability measurements ----------------
const describeBaseCtx = { manifest: SUT.REFERENCE_MANIFEST };
const describeBaseText = SUT.describe(describeBaseCtx);
const describeAllText = SUT.describe(ctx);
const proposedRules = [
  "- Experimental recursion (research proposal): `fn f(...) -> T decreasing <measure> { ... }` is accepted only when every self-call strictly decreases a safe-integer-guarded `num` measure, `len(xs)` via guarded `slice(xs,k,len(xs))` (`k>=1`), or a lexicographic tuple; mutual recursion and combinator callback recursion remain forbidden.",
  "- Totality: guarded branch facts must discharge partial `at`/`slice`/division/modulo; fuel, callDepth, allocation and listLength caps remain mandatory and independent of termination.",
].join("\n");
const proposedBaseText = describeBaseText + "\n" + proposedRules + "\n";
const proposedAllText = describeAllText + "\n" + proposedRules + "\n";
let tokenizerMethod = "lexical-fallback";
async function countTokensIfAvailable(text) {
  const repoRoot = join(here, "..", "..", "..");
  const tokRoot = join(repoRoot, "..", "simon", "node_modules", "gpt-tokenizer", "esm", "encoding");
  const o200kPath = join(tokRoot, "o200k_base.js");
  const cl100kPath = join(tokRoot, "cl100k_base.js");
  if (!existsSync(o200kPath) || !existsSync(cl100kPath)) return null;
  try {
    const [o, c] = await Promise.all([import(pathToFileURL(o200kPath).href), import(pathToFileURL(cl100kPath).href)]);
    return { o200k: o.encode(text).length, cl100k: c.encode(text).length };
  } catch { return null; }
}
const baseActualBpe = await countTokensIfAvailable(describeBaseText);
const baseProposedBpe = await countTokensIfAvailable(proposedBaseText);
const allActualBpe = await countTokensIfAvailable(describeAllText);
const allProposedBpe = await countTokensIfAvailable(proposedAllText);
if (baseActualBpe && baseProposedBpe) tokenizerMethod = "gpt-tokenizer 4.1.2 o200k_base/cl100k_base (existing local package, no install)";
function measureDesc(text, bpe) {
  return {
    chars: text.length,
    lines: text.split(/\r?\n/).length,
    lexicalTokens: tokenMetrics(text).lexicalTokens,
    ...(bpe ? { tokens: bpe } : {}),
  };
}
function budgetUnder1500(bpe) {
  return bpe ? bpe.o200k < 1500 && bpe.cl100k < 1500 : null;
}
const describeBudget = {
  method: tokenizerMethod,
  contexts: {
    referenceManifestOnly: {
      actual: measureDesc(describeBaseText, baseActualBpe),
      withProposedRecursionRules: measureDesc(proposedBaseText, baseProposedBpe),
      tokenDelta: baseActualBpe && baseProposedBpe ? { o200k: baseProposedBpe.o200k - baseActualBpe.o200k, cl100k: baseProposedBpe.cl100k - baseActualBpe.cl100k } : null,
      budgetUnder1500: budgetUnder1500(baseProposedBpe),
    },
    allStdLibraries: {
      actual: measureDesc(describeAllText, allActualBpe),
      withProposedRecursionRules: measureDesc(proposedAllText, allProposedBpe),
      tokenDelta: allActualBpe && allProposedBpe ? { o200k: allProposedBpe.o200k - allActualBpe.o200k, cl100k: allProposedBpe.cl100k - allActualBpe.cl100k } : null,
      budgetUnder1500: budgetUnder1500(allProposedBpe),
    },
  },
  note: "Two contexts measured: minimal reference context and all standard libraries active. Production describe() was not modified; projected addition only. No BPE claim when tokenizer unavailable.",
};
// ---------------- Summary ----------------
const fixturePassed = fixtureResults.filter((r) => r.ok).length;
const fixtureFailed = fixtureResults.filter((r) => !r.ok).length;
const actualSutFailed = actualSutResults.filter((r) => !r.ok).length;
const foldFailed = foldChecks.filter((c) => !c.ok).length;
const harnessErrors = fixtureResults.filter((r) => r.details?.stage === "exception").length;
const runtimeMs = Number((performance.now() - started).toFixed(1));
const output = {
  lane: "SIMON-LOGIC-004",
  prototype: "research/logic/round4/lib/recursion.mjs (isolated; no production recursion)",
  referenceSutSha: usedSha,
  round3CorrectionCommit: "bba9380638b43b3dbc8609a5148ecc3c69ef1ff3",
  node: process.version,
  runtimeMs,
  summary: {
    fixturesTotal: fixtureResults.length,
    fixturesPassed: fixturePassed,
    fixturesFailed: fixtureFailed,
    fixtureFeatures: [...new Set(fixtureResults.map((r) => r.feature))],
    recursiveVsFoldTasks: foldChecks.length,
    prototypeFoldChecksPassed: foldChecks.filter((c) => c.ok).length,
    prototypeFoldChecksFailed: foldFailed,
    actualSutFoldScanChecks: actualSutResults.length,
    actualSutFoldScanPassed: actualSutResults.filter((r) => r.ok).length,
    actualSutFoldScanFailed: actualSutFailed,
    harnessErrors,
    strictMode: strict,
    modelAccuracy: "NOT_MEASURED (no model calls)",
  },
  fixtures: fixtureResults,
  failures,
  foldScanComparison: {
    prototypeSameEvaluator: foldChecks,
    actualPinnedSimon005: actualSutResults,
    note: "Prototype comparison uses one evaluator/cost model for recursion and fold/scan; actual SIMON-005 confirms fold/scan semantics and metrics on the real implementation.",
  },
  describeBudget,
  limitations: [
    "Prototype language subset only (num/bool/list/record, if/let, selected builtins); not a production parser or checker.",
    "Numeric recursion requires safe-integer branch guard because finite IEEE-754 n-1 can equal n above 2^53; list recursion requires structural slice/decrease and guards.",
    "Termination proof is logical; runtime fuel/maxCallDepth/maxAllocations/maxListLength caps remain mandatory and may reject terminating runs (fib(18), list length 40).",
    "Static totality is modulo configured resource caps; concat/list outputs can still exhaust maxListLength at runtime.",
    "No live model or human readability trials; AI-usability metrics are static (source, AST, lexical tokens, diagnostics, projected describe delta).",
  ],
};
writeJson(outPath, output);
console.log(JSON.stringify({
  resultsPath: outPath,
  referenceSutSha: usedSha,
  runtimeMs,
  summary: output.summary,
  failures,
  describeBudget,
  actualSutFoldScanFailures: actualSutResults.filter((r) => !r.ok),
  prototypeFoldFailures: foldChecks.filter((c) => !c.ok).map((c) => ({ label: c.label, expected: c.expected, fold: c.fold.value, recursion: c.recursion.value })),
}, null, 2));

if (strict) {
  if (fixtureFailed > 0 || foldFailed > 0 || actualSutFailed > 0 || harnessErrors > 0) process.exitCode = 1;
}
