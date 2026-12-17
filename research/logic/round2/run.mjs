// SIMON-LOGIC-002 executable conformance harness.
// Runs independently-specified golden fixtures against the pinned SIMON-004 implementation
// extracted from cd7583..., checks proposal-only policy fixtures separately, and validates
// a compact repair corpus / held-out oracle without any model or paid API calls.
import { performance } from "node:perf_hooks";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeJson, loadPinned, PINNED_SHA, findRepoRoot } from "./lib/pinned.mjs";
import { evalNode, deepEqual, normProgram, classifyProposal, parseRationalLiteral, refRat } from "./lib/oracle.mjs";
import { allGeneratedFixtures } from "./lib/generator.mjs";
import { staticFixtures } from "./lib/fixtures.mjs";
import { PROPOSAL_FIXTURES, PROPOSAL_POLICY, PROPOSAL_PRECEDENCE } from "./lib/proposal.mjs";
import { buildRepairTasks, buildHeldoutTasks } from "./lib/corpus.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const getArg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const strict = args.includes("--strict");
const bundlePath = getArg("--bundle") ?? process.env.SIMON_PINNED_BUNDLE;
const outPath = getArg("--out") ?? join(here, "results.json");
const fixturesDir = join(here, "fixtures");

const started = performance.now();
const { mod: SUT, built, bundlePath: usedBundle, sha } = await loadPinned({ bundlePath, sha: getArg("--sha") ?? PINNED_SHA });
const ctx = { manifest: SUT.REFERENCE_MANIFEST };
const diagCodes = (c) => [...new Set((c.diagnostics ?? []).map((d) => d.code))];
const hasAll = (list, expected) => expected.every((x) => list.includes(x));

// ---------- fixture runners ----------
function runCheck(f) {
  const c = SUT.check(f.source, ctx);
  const codes = diagCodes(c);
  if (f.expected.status === "valid") {
    if (c.status !== "valid") return { ok: false, details: { stage: "check", expected: "valid", actual: c.status, codes } };
    return { ok: true, details: { status: c.status } };
  }
  if (c.status !== f.expected.status) return { ok: false, details: { stage: "check-status", expected: f.expected.status, actual: c.status, codes } };
  if (f.expected.codes && !hasAll(codes, f.expected.codes)) return { ok: false, details: { stage: "diagnostic", expected: f.expected.codes, actual: codes } };
  return { ok: true, details: { status: c.status, codes } };
}

function runPlan(f) {
  if (f.expected.status === "invalid") return runCheck(f);
  const c = SUT.check(f.source, ctx);
  if (c.status !== "valid") return { ok: false, details: { stage: "check", expected: "valid", actual: c.status, codes: diagCodes(c), diagnostics: c.diagnostics.slice(0, 3).map((d) => d.code) } };
  const p = SUT.plan(c, f.event ?? "go", f.payload ?? null, f.state ?? null);
  if (f.expected.planError) {
    if (p.ok) return { ok: false, details: { stage: "plan", expectedError: f.expected.planError, actual: "ok", state: p.state } };
    return p.error.code === f.expected.planError ? { ok: true, details: { error: p.error.code } } : { ok: false, details: { stage: "plan-error-code", expected: f.expected.planError, actual: p.error.code } };
  }
  if (!p.ok) return { ok: false, details: { stage: "plan", error: p.error.code, message: p.error.message } };
  if (!deepEqual(p.state, f.expected.value)) return { ok: false, details: { stage: "value", expected: f.expected.value, actual: p.state } };
  return { ok: true, details: { value: p.state } };
}

function runFormat(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status !== "valid") return { ok: false, details: { stage: "check-original", actual: c.status, codes: diagCodes(c) } };
  const p1 = SUT.plan(c, f.event ?? "go", f.payload ?? null, f.state ?? null);
  if (!p1.ok) return { ok: false, details: { stage: "plan-original", error: p1.error.code } };
  if (!deepEqual(p1.state, f.expected.value)) return { ok: false, details: { stage: "original-value", expected: f.expected.value, actual: p1.state } };
  const formatted = SUT.format(c.ast);
  const c2 = SUT.check(formatted, ctx);
  if (c2.status !== "valid") return { ok: false, details: { stage: "format-recheck", formatted: formatted.slice(0, 260), codes: diagCodes(c2) } };
  const normOrig = c.ast ? normProgram(c.ast) : null;
  const normFmt = c2.ast ? normProgram(c2.ast) : null;
  if (!deepEqual(normOrig, normFmt)) {
    const pAfter = SUT.plan(c2, f.event ?? "go", f.payload ?? null, f.state ?? null);
    return { ok: false, details: { stage: "format-ast-changed", formatted: formatted.slice(0, 260), valueBefore: p1.state, valueAfter: pAfter.ok ? pAfter.state : pAfter.error.code } };
  }
  const p2 = SUT.plan(c2, f.event ?? "go", f.payload ?? null, f.state ?? null);
  if (!p2.ok) return { ok: false, details: { stage: "plan-formatted", error: p2.error.code } };
  if (!deepEqual(p2.state, f.expected.value)) return { ok: false, details: { stage: "format-value-changed", expected: f.expected.value, actual: p2.state, formatted: formatted.slice(0, 260) } };
  const formatted2 = SUT.format(c2.ast);
  if (formatted2 !== formatted) return { ok: false, details: { stage: "format-idempotence", formatted: formatted.slice(0, 160), formatted2: formatted2.slice(0, 160) } };
  return { ok: true, details: { value: p2.state } };
}

function runAst(f) {
  const parsed = SUT.parse(f.source);
  if (!parsed.ast || parsed.diagnostics.length > 0) return { ok: false, details: { stage: "parse", diagnostics: parsed.diagnostics.map((d) => d.code) } };
  const norm = normProgram(parsed.ast);
  const fn = norm.functions.find((x) => x.name === f.functionName);
  if (!fn) return { ok: false, details: { stage: "lookup", functions: norm.functions.map((x) => x.name) } };
  if (fn.body.lets.length !== 0) return { ok: false, details: { stage: "unexpected-lets", lets: fn.body.lets } };
  if (!deepEqual(fn.body.result, f.expectedResult)) return { ok: false, details: { stage: "ast-result", expected: f.expectedResult, actual: fn.body.result } };
  return { ok: true, details: { ast: "matched" } };
}

function runHoles(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status !== f.expected.status) return { ok: false, details: { stage: "status", expected: f.expected.status, actual: c.status, codes: diagCodes(c) } };
  if (c.holes.length !== f.expected.holes.length) return { ok: false, details: { stage: "hole-count", expected: f.expected.holes.length, actual: c.holes.length, holes: c.holes } };
  for (let i = 0; i < f.expected.holes.length; i++) {
    const e = f.expected.holes[i], a = c.holes[i];
    if (a.name !== e.name) return { ok: false, details: { stage: "hole-name", index: i, expected: e.name, actual: a.name } };
    if (e.expectedType && a.expectedType !== e.expectedType) return { ok: false, details: { stage: "hole-expected-type", hole: a.name, expected: e.expectedType, actual: a.expectedType, scope: a.scope } };
    if (e.scopeExcludesPrefix && a.scope.some((s) => s.name.startsWith(e.scopeExcludesPrefix))) return { ok: false, details: { stage: "hole-scope-leak", hole: a.name, forbiddenPrefix: e.scopeExcludesPrefix, scope: a.scope } };
  }
  return { ok: true, details: { holes: c.holes.map((h) => ({ name: h.name, expectedType: h.expectedType })) } };
}

function runInspect(f) {
  const c = SUT.check(f.source, ctx);
  if (f.expected.status && c.status !== f.expected.status) return { ok: false, details: { stage: "status", expected: f.expected.status, actual: c.status, codes: diagCodes(c) } };
  const base = f.source.indexOf(f.findText);
  if (base < 0) return { ok: false, details: { stage: "harness-find-text" } };
  const offset = base + (f.offsetDelta ?? 0);
  const info = SUT.inspect(c, { kind: "at", offset });
  if (!info) return { ok: false, details: { stage: "inspect-null", offset } };
  const spanText = f.source.slice(info.span.start, info.span.end);
  if (f.expected.kind && info.kind !== f.expected.kind) return { ok: false, details: { stage: "kind", expected: f.expected.kind, actual: info.kind, spanText, scope: info.scope } };
  if (f.expected.type && info.type !== f.expected.type) return { ok: false, details: { stage: "type", expected: f.expected.type, actual: info.type, spanText, scope: info.scope } };
  if (f.expected.spanText && spanText !== f.expected.spanText) return { ok: false, details: { stage: "span-text", expected: f.expected.spanText, actual: spanText } };
  if (f.expected.scopeExcludesPrefix && info.scope.some((s) => s.name.startsWith(f.expected.scopeExcludesPrefix))) return { ok: false, details: { stage: "scope-excludes", prefix: f.expected.scopeExcludesPrefix, scope: info.scope } };
  if (f.expected.scopeIncludes) {
    for (const [name, type] of f.expected.scopeIncludes) {
      if (!info.scope.some((s) => s.name === name && s.type === type)) return { ok: false, details: { stage: "scope-includes", expected: [name, type], scope: info.scope } };
    }
  }
  return { ok: true, details: { kind: info.kind, type: info.type, spanText, scope: info.scope } };
}

function runFixture(f) {
  switch (f.kind ?? (f.expected?.status === "invalid" ? "check" : "plan")) {
    case "plan": return runPlan(f);
    case "check": return runCheck(f);
    case "format": return runFormat(f);
    case "ast": return runAst(f);
    case "holes": return runHoles(f);
    case "inspect": return runInspect(f);
    default: return { ok: false, details: { stage: "unknown-kind", kind: f.kind } };
  }
}

// ---------- stale revision / repair identity protocol ----------
function runPatchProtocol() {
  const checks = [];
  const add = (id, feature, ok, details, note) => checks.push({ id, feature, group: "patch-protocol", ok, details, note });
  try {
    // 1. stale wrong revision + correct patch + new revision
    const src = "fn f() -> action { turtle.turn(?angle) }";
    const c = SUT.check(src, ctx);
    if (c.status !== "incomplete" || c.holes.length !== 1) throw new Error("setup status " + c.status);
    const hole = c.holes[0];
    const wrong = SUT.patchNode(c, "sha256:deadbeef", hole.nodeId, "90");
    const ok = SUT.patchNode(c, c.revision, hole.nodeId, "90");
    const cPatched = ok.ok ? SUT.check(ok.source, ctx) : null;
    const pass = !wrong.ok && wrong.code === "STALE_REVISION" && ok.ok && ok.source === "fn f() -> action { turtle.turn(90) }" && cPatched?.status === "valid" && cPatched.revision !== c.revision;
    add("patch-stale-wrong-revision", "stale_revision", pass, { wrong, ok: ok.ok ? ok.source : ok, patchedStatus: cPatched?.status, revisionChanged: cPatched ? cPatched.revision !== c.revision : null }, "wrong revision refused; correct revision patches and yields new revision");
  } catch (e) { add("patch-stale-wrong-revision", "stale_revision", false, { error: e.message }, "patch protocol check"); }

  try {
    // 2. format changes source revision but preserves semantic value; old revision rejected
    const src = "on go() -> { state: num, actions: list<action> } { { state: 1 |> max(2), actions: [] } }\n";
    const c = SUT.check(src, ctx);
    const p1 = SUT.plan(c, "go", null, null);
    const fmt = SUT.format(c.ast);
    const c2 = SUT.check(fmt, ctx);
    const p2 = c2.status === "valid" ? SUT.plan(c2, "go", null, null) : null;
    const nodeId = c2.nodeMap ? [...c2.nodeMap.keys()][0] : null;
    const staleOnFormatted = nodeId === null ? { ok: false } : SUT.patchNode(c2, c.revision, nodeId, "0");
    const pass = c.status === "valid" && c2.status === "valid" && c.revision !== c2.revision && p1.ok && p2?.ok && p1.state === p2.state && SUT.format(c2.ast) === fmt && !staleOnFormatted.ok && staleOnFormatted.code === "STALE_REVISION";
    add("patch-vs-format-revision", "stale_revision", pass, { revChanged: c.revision !== c2.revision, state1: p1.state, state2: p2?.state, staleCode: staleOnFormatted.code }, "source revision identity vs semantic value across formatting");
  } catch (e) { add("patch-vs-format-revision", "stale_revision", false, { error: e.message }, "format/revision check"); }

  try {
    // 3. comment preservation around patched hole
    const src = "// keep this comment\nfn f() -> action { turtle.turn(?angle) }";
    const c = SUT.check(src, ctx);
    const hole = c.holes[0];
    const patched = SUT.patchNode(c, c.revision, hole.nodeId, "90");
    const expected = "// keep this comment\nfn f() -> action { turtle.turn(90) }";
    const c2 = patched.ok ? SUT.check(patched.source, ctx) : null;
    const pass = patched.ok && patched.source === expected && c2?.status === "valid";
    add("patch-comment-preservation", "repair_identity", pass, { patched: patched.ok ? patched.source : patched, recheck: c2?.status }, "hole patch preserves surrounding comment and source");
  } catch (e) { add("patch-comment-preservation", "repair_identity", false, { error: e.message }, "comment preservation check"); }

  try {
    // 4. source identity vs normalized AST vs semantic identity
    const src = "on go() -> { state: num, actions: list<action> } { { state: 1 |> max(2), actions: [] } }\n";
    const variant = "// variant\n" + src.replace("on go", "on  go");
    const c1 = SUT.check(src, ctx);
    const c2 = SUT.check(variant, ctx);
    const ast1 = SUT.parse(src).ast, ast2 = SUT.parse(variant).ast;
    const norm1 = ast1 ? normProgram(ast1) : null;
    const norm2 = ast2 ? normProgram(ast2) : null;
    const p1 = SUT.plan(c1, "go", null, null);
    const p2 = SUT.plan(c2, "go", null, null);
    const fmt1 = SUT.format(c1.ast), fmt2 = SUT.format(c2.ast);
    const pass = c1.status === "valid" && c2.status === "valid" && c1.revision !== c2.revision && deepEqual(norm1, norm2) && p1.ok && p2.ok && deepEqual(p1.state, p2.state) && fmt1 === fmt2;
    add("patch-level-separation", "repair_identity", pass, { revDifferent: c1.revision !== c2.revision, astEqual: deepEqual(norm1, norm2), state1: p1.state, state2: p2.state, formatEqual: fmt1 === fmt2 }, "source, AST and semantic identity tested separately");
  } catch (e) { add("patch-level-separation", "repair_identity", false, { error: e.message }, "identity separation check"); }

  return checks;
}

// ---------- proposal-only policy fixtures ----------
function runProposalChecks() {
  const byId = new Map(PROPOSAL_FIXTURES.map((f) => [f.id, f]));
  const pairOkById = new Map(PROPOSAL_FIXTURES.map((f) => [f.id, true]));
  const pairDetails = new Map();
  for (const f of PROPOSAL_FIXTURES) {
    if (!f.matchedWith) continue;
    const other = byId.get(f.matchedWith);
    const key = [f.id, f.matchedWith].sort().join("|");
    if (pairDetails.has(key)) continue;
    const ok = !!other && deepEqual(f.semantic, other.semantic);
    pairDetails.set(key, ok);
    if (!ok) { pairOkById.set(f.id, false); if (other) pairOkById.set(other.id, false); }
  }
  const results = [];
  const pinnedStatusCounts = {};
  const newSyntaxAccepted = [];
  for (const f of PROPOSAL_FIXTURES) {
    const cls = classifyProposal(f.source, f.expected);
    const policyOk = f.expected.category === "valid" ? cls.ok : (!cls.ok && cls.code === f.expected.code);
    let oracleOk = true, oracleDetail = null;
    if (f.semantic && typeof f.semantic.n === "number" && typeof f.semantic.d === "number") {
      const lit = /(\d+)\/(\d+)r\b/.exec(f.source);
      const rat = /rat\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/.exec(f.source);
      try {
        const val = lit ? parseRationalLiteral(lit[0]) : rat ? refRat(Number(rat[1]), Number(rat[2])) : null;
        oracleOk = !!val && val.n === f.semantic.n && val.d === f.semantic.d;
        oracleDetail = val;
      } catch (e) { oracleOk = false; oracleDetail = { error: e.code }; }
    }
    let pinnedStatus = "not_run", pinnedCodes = [];
    try {
      const c = SUT.check(f.source, ctx);
      pinnedStatus = c.status;
      pinnedCodes = diagCodes(c);
    } catch (e) { pinnedStatus = "exception"; pinnedCodes = [e.message]; }
    pinnedStatusCounts[pinnedStatus] = (pinnedStatusCounts[pinnedStatus] ?? 0) + 1;
    const newSyntax =
      cls.features.includes("expression_body") ||
      cls.features.includes("rational_literal") ||
      cls.features.includes("timed_at") ||
      (cls.features.includes("range") && !/\brange\s*\(/.test(f.source));
    if (newSyntax && pinnedStatus === "valid") newSyntaxAccepted.push(f.id);
    const ok = policyOk && oracleOk && pairOkById.get(f.id);
    results.push({
      id: f.id,
      feature: f.feature,
      group: f.group,
      ok,
      policyOk,
      classifier: cls.code ?? (cls.ok ? "valid" : "unclassified"),
      expected: f.expected.category === "valid" ? "valid" : f.expected.code,
      oracleOk,
      oracleDetail,
      pairOk: pairOkById.get(f.id),
      matchedWith: f.matchedWith,
      newSyntax,
      pinnedStatus,
      pinnedCodes,
      note: f.note,
    });
  }
  return { results, pinnedStatusCounts, newSyntaxAccepted, matchedPairsChecked: pairDetails.size, matchedPairsPassed: [...pairDetails.values()].filter(Boolean).length };
}

// ---------- corpus + held-out tasks ----------
function validateTasks(tasks, SUT, ctx) {
  const results = [];
  for (const task of tasks) {
    let ok = false, detail = {};
    try {
      if (task.kind === "proposal-policy") {
        const cls = classifyProposal(task.source, { category: "error", code: task.oracle.proposalCode });
        const clsRef = task.oracle.referenceCompletion ? classifyProposal(task.oracle.referenceCompletion, { category: "valid" }) : { ok: true };
        ok = !cls.ok && cls.code === task.oracle.proposalCode && clsRef.ok;
        detail = { classified: cls.code ?? "valid", referenceOk: clsRef.ok };
      } else {
        const srcCheck = SUT.check(task.source, ctx);
        let originalOk = true;
        if (task.oracle.expectedStatus === "invalid") {
          const codes = diagCodes(srcCheck);
          originalOk = srcCheck.status === "invalid" && hasAll(codes, task.oracle.expectedErrorCodes ?? []);
          detail.originalCodes = codes;
        } else if (task.oracle.expectedStatus === "incomplete") {
          const hole = srcCheck.holes.find((h) => h.name === task.oracle.hole?.name);
          originalOk = srcCheck.status === "incomplete" && !!hole && hole.expectedType === task.oracle.hole.expectedType;
          detail.originalHoleType = hole?.expectedType;
        } else if (task.oracle.expectedStatus === "valid") {
          originalOk = srcCheck.status === "valid";
          detail.originalStatus = srcCheck.status;
        }
        const repCheck = task.oracle.referenceCompletion ? SUT.check(task.oracle.referenceCompletion, ctx) : null;
        const repPlan = repCheck && repCheck.status === "valid" ? SUT.plan(repCheck, "go", null, null) : null;
        const repOk = repCheck ? repCheck.status === "valid" && repPlan?.ok && deepEqual(repPlan.state, task.oracle.expectedValue) : true;
        let oracleExprOk = true;
        if (task.oracle.oracleExpression) {
          try { oracleExprOk = deepEqual(evalNode(task.oracle.oracleExpression), task.oracle.expectedValue); } catch (e) { oracleExprOk = false; detail.oracleError = e.message; }
        }
        ok = originalOk && repOk && oracleExprOk;
        detail = { ...detail, originalOk, referenceCompletionOk: !!repOk, referenceState: repPlan?.ok ? repPlan.state : repPlan?.error?.code, oracleExprOk };
      }
    } catch (e) { ok = false; detail = { error: e.message }; }
    results.push({ id: task.id, split: task.split, kind: task.kind, feature: task.feature, ok, detail });
  }
  return results;
}

// ---------- execute ----------
const pinnedFixtures = [...staticFixtures(), ...allGeneratedFixtures()];
const fixtureResults = [];
const failures = [];
for (const f of pinnedFixtures) {
  let out;
  try { out = runFixture(f); } catch (e) { out = { ok: false, details: { stage: "exception", error: e.message } }; }
  fixtureResults.push({ id: f.id, feature: f.feature, kind: f.kind ?? "plan", group: f.group, ok: out.ok });
  if (!out.ok) failures.push({ id: f.id, feature: f.feature, kind: f.kind ?? "plan", group: f.group, note: f.note, details: out.details });
}

const patchChecks = runPatchProtocol();
const proposal = runProposalChecks();
const repairTasks = buildRepairTasks();
const heldoutTasks = buildHeldoutTasks();
const repairResults = validateTasks(repairTasks, SUT, ctx);
const heldoutResults = validateTasks(heldoutTasks, SUT, ctx);

// ---------- coverage and summaries ----------
const featureCoverage = {};
for (const r of fixtureResults) featureCoverage[r.feature] = (featureCoverage[r.feature] ?? 0) + 1;
for (const c of patchChecks) featureCoverage[c.feature] = (featureCoverage[c.feature] ?? 0) + 1;
const kindCoverage = {};
for (const r of fixtureResults) kindCoverage[r.kind] = (kindCoverage[r.kind] ?? 0) + 1;
const groupCoverage = {};
for (const r of fixtureResults) groupCoverage[r.group ?? "(none)"] = (groupCoverage[r.group ?? "(none)"] ?? 0) + 1;
const passed = fixtureResults.filter((r) => r.ok).length;
const proposalPolicyPassed = proposal.results.filter((r) => r.policyOk).length;
const proposalOraclePassed = proposal.results.filter((r) => r.oracleOk).length;
const proposalPassed = proposal.results.filter((r) => r.ok).length;
const corpusPassed = [...repairResults, ...heldoutResults].filter((r) => r.ok).length;
const harnessErrors = failures.filter((f) => f.details?.stage === "exception" || f.details?.stage === "harness-findings" || f.details?.stage === "harness-find-text").length;
const runtimeMs = Number((performance.now() - started).toFixed(1));

const output = {
  lane: "SIMON-LOGIC-002",
  pinnedSha: sha,
  pinnedBundle: { built, name: usedBundle.split(/[\\/]/).pop() },
  node: process.version,
  runtimeMs,
  summary: {
    pinnedFixtureTotal: fixtureResults.length,
    pinnedPassed: passed,
    pinnedFailed: failures.length,
    patchChecksTotal: patchChecks.length,
    patchChecksPassed: patchChecks.filter((c) => c.ok).length,
    proposalFixturesTotal: proposal.results.length,
    proposalPolicyPassed,
    proposalOraclePassed,
    proposalMatchedPairs: { checked: proposal.matchedPairsChecked, passed: proposal.matchedPairsPassed },
    proposalFixturesFullyPassed: proposalPassed,
    newSyntaxAcceptedAtPinned: proposal.newSyntaxAccepted,
    repairTasksTotal: repairResults.length,
    repairTasksPassed: repairResults.filter((r) => r.ok).length,
    heldoutTasksTotal: heldoutResults.length,
    heldoutTasksPassed: heldoutResults.filter((r) => r.ok).length,
    corpusTasksPassed: corpusPassed,
    modelAccuracy: "NOT_MEASURED (no live API/model calls permitted)",
    harnessErrors,
    strictMode: strict,
  },
  coverage: { features: featureCoverage, kinds: kindCoverage, groups: groupCoverage },
  pinned: {
    fixtureResults,
    failures,
    patchChecks,
  },
  proposal: {
    policy: PROPOSAL_POLICY,
    precedence: PROPOSAL_PRECEDENCE,
    pinnedStatusCounts: proposal.pinnedStatusCounts,
    newSyntaxAcceptedAtPinned: proposal.newSyntaxAccepted,
    results: proposal.results,
  },
  corpus: {
    repair: repairResults,
    heldout: heldoutResults,
    note: "Held-out tasks and oracle are prepared for future authorised model trials; no model accuracy is claimed.",
  },
};

writeJson(join(fixturesDir, "repair-tasks.json"), { lane: "SIMON-LOGIC-002", split: "repair", tasks: repairTasks });
writeJson(join(fixturesDir, "heldout-tasks.json"), { lane: "SIMON-LOGIC-002", split: "heldout", tasks: heldoutTasks });
writeJson(outPath, output);

console.log(JSON.stringify({
  resultsPath: outPath,
  pinnedSha: sha,
  runtimeMs,
  summary: output.summary,
  pinnedFailureSummary: failures.map((f) => ({ id: f.id, feature: f.feature, stage: f.details?.stage, expected: f.details?.expected, actual: f.details?.actual ?? f.details?.actualState, codes: f.details?.codes })),
}, null, 2));

if (strict) {
  const totalFailures = failures.length + patchChecks.filter((c) => !c.ok).length + (proposalPassed === proposal.results.length ? 0 : 1) + (corpusPassed === repairResults.length + heldoutResults.length ? 0 : 1);
  if (totalFailures > 0) process.exitCode = 1;
}
