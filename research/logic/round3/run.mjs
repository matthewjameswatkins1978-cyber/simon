// SIMON-LOGIC-003 executable independent Simon-P acceptance oracle.
// Tests actual pinned SUT revisions, preserves Round 2 proposal expected answers,
// classifies unimplemented Simon-P features as NOT_IMPLEMENTED (not failure), and
// validates model-free held-out tasks. No network, paid compute or new dependencies.
import { performance } from "node:perf_hooks";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPinned, writeJson, PINNED_SHA, findRepoRoot } from "./lib/pinned.mjs";
import {
  deepEqual,
  genericNormAst,
  holeTypeMatches,
  extractTypeAliases,
  round2Provenance,
  classifyProposal,
} from "./lib/oracle.mjs";
import {
  PROPOSAL_FIXTURES,
  PROPOSAL_REQUIREMENTS,
  PROPOSAL_RUNTIME,
  runtimeSource,
  fixExpectation,
  fixSatisfied,
} from "./lib/proposal-actual.mjs";
import { FEATURE_PROBES, round3Fixtures } from "./lib/fixtures.mjs";
import { buildHeldoutTasks, validateHeldoutTasks } from "./lib/corpus.mjs";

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
const requestedSha = getArg("--sha") ?? PINNED_SHA;

const started = performance.now();
const { mod: SUT, built, bundlePath: usedBundle, sha } = await loadPinned({ bundlePath, sha: requestedSha });
const ctx = {
  manifest: SUT.REFERENCE_MANIFEST,
  libraries: SUT.ALL_STD_LIBRARIES ?? [],
};
const diagCodes = (c) => [...new Set((c.diagnostics ?? []).map((d) => d.code))];
const hasAll = (list, expected) => expected.every((x) => list.includes(x));
const hasAny = (list, expected) => expected.some((x) => list.includes(x));
const safeCheck = (source) => {
  try {
    const c = SUT.check(source, ctx);
    return { status: c.status, codes: diagCodes(c), messages: (c.diagnostics ?? []).slice(0, 3).map((d) => d.message) };
  } catch (e) {
    return { status: "exception", codes: [e.message], messages: [e.message] };
  }
};

// ---------- feature implementation probes ----------
const featureProbes = {};
for (const [name, probe] of Object.entries(FEATURE_PROBES)) {
  const obs = safeCheck(probe.source);
  featureProbes[name] = {
    implemented: obs.status === "valid",
    observedStatus: obs.status,
    observedCodes: obs.codes,
    note: probe.note,
  };
}
const missingFeatures = (required) => (required ?? []).filter((f) => !featureProbes[f]?.implemented);

// ---------- fixture runners ----------
function runCheck(f) {
  const c = SUT.check(f.source, ctx);
  const codes = diagCodes(c);
  if (f.expected.status === "valid") {
    if (c.status !== "valid") return { ok: false, details: { stage: "check", expected: "valid", actual: c.status, codes, messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
    return { ok: true, details: { status: c.status } };
  }
  if (c.status !== "invalid") return { ok: false, details: { stage: "check-status", expected: "invalid", actual: c.status, codes } };
  if (f.expected.codes && !hasAll(codes, f.expected.codes)) return { ok: false, details: { stage: "diagnostic", expected: f.expected.codes, actual: codes, messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
  if (f.expected.anyCodes && !hasAny(codes, f.expected.anyCodes)) return { ok: false, details: { stage: "diagnostic", expectedAny: f.expected.anyCodes, actual: codes, messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
  if (!f.expected.codes && !f.expected.anyCodes && !f.expected.anyError && c.diagnostics.length === 0) return { ok: false, details: { stage: "diagnostic", expected: "some error" } };
  return { ok: true, details: { status: c.status, codes, messages: c.diagnostics.slice(0, 2).map((d) => d.message) } };
}

function runPlan(f) {
  if (f.expected.status === "invalid") return runCheck(f);
  const c = SUT.check(f.source, ctx);
  if (c.status !== "valid") return { ok: false, details: { stage: "check", expected: "valid", actual: c.status, codes: diagCodes(c), messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
  const p = SUT.plan(c, f.event ?? "go", f.payload ?? null, f.state ?? null, f.limits);
  if (f.expected.planError) {
    if (p.ok) return { ok: false, details: { stage: "plan", expectedError: f.expected.planError, actual: "ok", state: p.state } };
    return p.error.code === f.expected.planError
      ? { ok: true, details: { error: p.error.code, metrics: p.metrics } }
      : { ok: false, details: { stage: "plan-error-code", expected: f.expected.planError, actual: p.error.code, message: p.error.message } };
  }
  if (f.expected.planErrorAny) {
    if (p.ok) return { ok: false, details: { stage: "plan", expected: "error", actual: "ok" } };
    return { ok: true, details: { error: p.error.code } };
  }
  if (!p.ok) return { ok: false, details: { stage: "plan", error: p.error.code, message: p.error.message } };
  if (!deepEqual(p.state, f.expected.value)) return { ok: false, details: { stage: "value", expected: f.expected.value, actual: p.state } };
  return { ok: true, details: { value: p.state, metrics: p.metrics } };
}

function runFormat(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status !== "valid") return { ok: false, details: { stage: "check-original", actual: c.status, codes: diagCodes(c), messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
  const p1 = SUT.plan(c, f.event ?? "go", f.payload ?? null, f.state ?? null);
  if (!p1.ok) return { ok: false, details: { stage: "plan-original", error: p1.error.code, message: p1.error.message } };
  if (!deepEqual(p1.state, f.expected.value)) return { ok: false, details: { stage: "original-value", expected: f.expected.value, actual: p1.state } };
  const formatted = SUT.format(c.ast);
  const c2 = SUT.check(formatted, ctx);
  if (c2.status !== "valid") return { ok: false, details: { stage: "format-recheck", formatted: formatted.slice(0, 300), codes: diagCodes(c2), messages: c2.diagnostics.slice(0, 3).map((d) => d.message) } };
  const normOrig = genericNormAst(c.ast);
  const normFmt = genericNormAst(c2.ast);
  if (!deepEqual(normOrig, normFmt)) {
    const pAfter = SUT.plan(c2, f.event ?? "go", f.payload ?? null, f.state ?? null);
    return { ok: false, details: { stage: "format-ast-changed", formatted: formatted.slice(0, 300), valueBefore: p1.state, valueAfter: pAfter.ok ? pAfter.state : pAfter.error.code } };
  }
  const p2 = SUT.plan(c2, f.event ?? "go", f.payload ?? null, f.state ?? null);
  if (!p2.ok) return { ok: false, details: { stage: "plan-formatted", error: p2.error.code, message: p2.error.message } };
  if (!deepEqual(p2.state, f.expected.value)) return { ok: false, details: { stage: "format-value-changed", expected: f.expected.value, actual: p2.state, formatted: formatted.slice(0, 300) } };
  const formatted2 = SUT.format(c2.ast);
  if (formatted2 !== formatted) return { ok: false, details: { stage: "format-idempotence", formatted: formatted.slice(0, 180), formatted2: formatted2.slice(0, 180) } };
  return { ok: true, details: { value: p2.state, formattedBytes: formatted.length } };
}

function runHoles(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status !== f.expected.status) return { ok: false, details: { stage: "status", expected: f.expected.status, actual: c.status, codes: diagCodes(c), messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
  if (c.holes.length !== f.expected.holes.length) return { ok: false, details: { stage: "hole-count", expected: f.expected.holes.length, actual: c.holes.length, holes: c.holes } };
  for (let i = 0; i < f.expected.holes.length; i++) {
    const e = f.expected.holes[i], a = c.holes[i];
    if (a.name !== e.name) return { ok: false, details: { stage: "hole-name", index: i, expected: e.name, actual: a.name } };
    if (e.expectedType && !holeTypeMatches(a.expectedType, e.expectedType)) {
      return { ok: false, details: { stage: "hole-expected-type", hole: a.name, expected: e.expectedType, actual: a.expectedType, scope: a.scope } };
    }
    if (e.scopeExcludesPrefix && a.scope.some((s) => s.name.startsWith(e.scopeExcludesPrefix))) {
      return { ok: false, details: { stage: "hole-scope-leak", hole: a.name, forbiddenPrefix: e.scopeExcludesPrefix, scope: a.scope } };
    }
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
  if (f.expected.kind && info.kind !== f.expected.kind) return { ok: false, details: { stage: "kind", expected: f.expected.kind, actual: info.kind, spanText } };
  if (f.expected.type && info.type !== f.expected.type) return { ok: false, details: { stage: "type", expected: f.expected.type, actual: info.type, spanText } };
  if (f.expected.spanText && spanText !== f.expected.spanText) return { ok: false, details: { stage: "span-text", expected: f.expected.spanText, actual: spanText } };
  return { ok: true, details: { kind: info.kind, type: info.type, spanText } };
}

function runPatch(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status !== "incomplete") return { ok: false, details: { stage: "setup-status", expected: "incomplete", actual: c.status, codes: diagCodes(c) } };
  const hole = c.holes.find((h) => h.name === f.holeName);
  if (!hole) return { ok: false, details: { stage: "setup-hole", expected: f.holeName, holes: c.holes.map((h) => h.name) } };
  const wrong = SUT.patchNode(c, "sha256:deadbeef", hole.nodeId, f.replacement);
  if (wrong.ok || wrong.code !== "STALE_REVISION") return { ok: false, details: { stage: "stale-revision", wrong } };
  const patched = SUT.patchNode(c, c.revision, hole.nodeId, f.replacement);
  if (!patched.ok) return { ok: false, details: { stage: "patch", patched } };
  if (f.expectedPatchedSource && patched.source !== f.expectedPatchedSource) {
    return { ok: false, details: { stage: "patched-source", expected: f.expectedPatchedSource, actual: patched.source } };
  }
  const c2 = SUT.check(patched.source, ctx);
  if (f.expectedRecheckStatus && c2.status !== f.expectedRecheckStatus) {
    return { ok: false, details: { stage: "recheck-status", expected: f.expectedRecheckStatus, actual: c2.status, codes: diagCodes(c2), messages: c2.diagnostics.slice(0, 3).map((d) => d.message) } };
  }
  if (f.expectedValue !== undefined) {
    if (c2.status !== "valid") return { ok: false, details: { stage: "plan-recheck-check", actual: c2.status, codes: diagCodes(c2) } };
    const p = SUT.plan(c2, f.event ?? "go", null, null);
    if (!p.ok) return { ok: false, details: { stage: "plan-recheck", error: p.error.code, message: p.error.message } };
    if (!deepEqual(p.state, f.expectedValue)) return { ok: false, details: { stage: "recheck-value", expected: f.expectedValue, actual: p.state } };
  }
  return { ok: true, details: { revisionChanged: c.revision !== SUT.check(patched.source, ctx).revision, patchedSource: patched.source } };
}

function runShadow(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status === "invalid") {
    const codes = diagCodes(c);
    if (codes.length === 0) return { ok: false, details: { stage: "shadow-reject-no-diagnostic" } };
    return { ok: true, details: { outcome: "rejected", codes, messages: c.diagnostics.slice(0, 2).map((d) => d.message) } };
  }
  if (c.status !== "valid") return { ok: false, details: { stage: "check-status", expected: "valid or rejected", actual: c.status, codes: diagCodes(c) } };
  const p = SUT.plan(c, "go", null, null);
  if (!p.ok) return { ok: false, details: { stage: "plan", error: p.error.code, message: p.error.message } };
  if (!deepEqual(p.state, f.expectedValue)) return { ok: false, details: { stage: "shadowed-value", expected: f.expectedValue, actual: p.state } };
  return { ok: true, details: { outcome: "authoritative_value", value: p.state } };
}

function runForbidden(f) {
  const c = SUT.check(f.source, ctx);
  if (c.status === "invalid") return { ok: true, details: { outcome: "rejected_check", codes: diagCodes(c), messages: c.diagnostics.slice(0, 2).map((d) => d.message) } };
  if (c.status !== "valid") return { ok: false, details: { stage: "check-status", expected: "valid or invalid", actual: c.status } };
  const p = SUT.plan(c, "go", null, null);
  if (!p.ok) return { ok: true, details: { outcome: "rejected_plan", error: p.error.code, message: p.error.message } };
  return { ok: false, details: { stage: "forbidden-allowed", state: p.state } };
}

function runFixture(f) {
  const missing = missingFeatures(f.requiredFeatures);
  if (missing.length > 0) {
    return {
      status: "NOT_IMPLEMENTED",
      ok: null,
      details: { missingFeatures: missing, observed: safeCheck(f.source), note: "required Simon-P feature probe not implemented at pinned SUT; not counted as failure" },
    };
  }
  let out;
  try {
    switch (f.kind) {
      case "plan": out = runPlan(f); break;
      case "check": out = runCheck(f); break;
      case "format": out = runFormat(f); break;
      case "holes": out = runHoles(f); break;
      case "inspect": out = runInspect(f); break;
      case "patch": out = runPatch(f); break;
      case "shadow": out = runShadow(f); break;
      case "forbidden": out = runForbidden(f); break;
      default: out = { ok: false, details: { stage: "unknown-kind", kind: f.kind } };
    }
  } catch (e) {
    out = { ok: false, details: { stage: "exception", error: e.message } };
  }
  return { status: out.ok ? "PASS" : "FAIL", ok: out.ok, details: out.details };
}

// ---------- baseline patch/revision protocol ----------
function runPatchProtocol() {
  const checks = [];
  const add = (id, feature, ok, details, note) => checks.push({ id, feature, group: "patch-protocol", status: ok ? "PASS" : "FAIL", ok, details, note });
  try {
    const src = "on go() -> { state: num, actions: list<action> } { { state: 1 |> max(2), actions: [] } }\n";
    const c = SUT.check(src, ctx);
    const p1 = SUT.plan(c, "go", null, null);
    const fmt = SUT.format(c.ast);
    const c2 = SUT.check(fmt, ctx);
    const p2 = c2.status === "valid" ? SUT.plan(c2, "go", null, null) : null;
    const nodeId = c2.nodeMap ? [...c2.nodeMap.keys()][0] : null;
    const staleOnFormatted = nodeId === null ? { ok: false } : SUT.patchNode(c2, c.revision, nodeId, "0");
    const pass = c.status === "valid" && c2.status === "valid" && c.revision !== c2.revision && p1.ok && p2?.ok && deepEqual(p1.state, p2.state) && SUT.format(c2.ast) === fmt && !staleOnFormatted.ok && staleOnFormatted.code === "STALE_REVISION";
    add("patch3-format-revision", "stale_patches", pass, { revChanged: c.revision !== c2.revision, state1: p1.state, state2: p2?.state, staleCode: staleOnFormatted.code }, "source revision changes after formatting; old revision rejected; plan value preserved");
  } catch (e) { add("patch3-format-revision", "stale_patches", false, { error: e.message }, "format/revision check"); }
  try {
    const src = "on go() -> { state: num, actions: list<action> } { { state: 1 |> max(2), actions: [] } }\n";
    const variant = "// variant\n" + src.replace("on go", "on  go");
    const c1 = SUT.check(src, ctx), c2 = SUT.check(variant, ctx);
    const ast1 = SUT.parse(src).ast, ast2 = SUT.parse(variant).ast;
    const p1 = SUT.plan(c1, "go", null, null), p2 = SUT.plan(c2, "go", null, null);
    const fmt1 = SUT.format(c1.ast), fmt2 = SUT.format(c2.ast);
    const pass = c1.status === "valid" && c2.status === "valid" && c1.revision !== c2.revision && deepEqual(genericNormAst(ast1), genericNormAst(ast2)) && p1.ok && p2.ok && deepEqual(p1.state, p2.state) && fmt1 === fmt2;
    add("patch3-level-separation", "stale_patches", pass, { revDifferent: c1.revision !== c2.revision, astEqual: deepEqual(genericNormAst(ast1), genericNormAst(ast2)), state1: p1.state, state2: p2.state, formatEqual: fmt1 === fmt2 }, "source, AST and semantic identity separation");
  } catch (e) { add("patch3-level-separation", "stale_patches", false, { error: e.message }, "identity separation check"); }
  return checks;
}

// ---------- actual-SUT adaptation of the 55 Round 2 proposal cases ----------
function runProposalChecks() {
  const byId = new Map(PROPOSAL_FIXTURES.map((f) => [f.id, f]));
  const descriptorPairs = [];
  for (const f of PROPOSAL_FIXTURES) {
    if (!f.matchedWith) continue;
    const other = byId.get(f.matchedWith);
    const key = [f.id, f.matchedWith].sort().join("|");
    if (descriptorPairs.some((p) => p.key === key)) continue;
    descriptorPairs.push({ key, ids: [f.id, f.matchedWith], equal: !!other && deepEqual(f.semantic, other.semantic) });
  }
  const results = [];
  const actualValues = new Map();
  for (const f of PROPOSAL_FIXTURES) {
    const req = PROPOSAL_REQUIREMENTS[f.id];
    if (!req) throw new Error(`missing Round 3 requirement mapping for proposal fixture ${f.id}`);
    const missing = missingFeatures(req.requiredFeatures);
    const base = {
      id: f.id,
      feature: f.feature,
      group: f.group,
      round2Expected: f.expected,
      round2Semantic: f.semantic,
      matchedWith: f.matchedWith ?? null,
      note: f.note,
      requiredFeatures: req.requiredFeatures,
    };
    if (missing.length > 0) {
      const obs = safeCheck(f.source);
      results.push({
        ...base,
        status: "NOT_IMPLEMENTED",
        ok: null,
        missingFeatures: missing,
        observedStatus: obs.status,
        observedCodes: obs.codes,
        detail: "Round 2 expected answer preserved; actual SUT lacks required feature probe(s).",
      });
      continue;
    }
    let out = { status: "PASS", ok: true, details: {} };
    try {
      const c = SUT.check(f.source, ctx);
      const codes = diagCodes(c);
      if (f.expected.category === "valid") {
        if (c.status !== "valid") {
          out = { status: "FAIL", ok: false, details: { stage: "check", expected: "valid", actual: c.status, codes, messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
        } else {
          const fmt = SUT.format(c.ast);
          const c2 = SUT.check(fmt, ctx);
          if (c2.status !== "valid") {
            out = { status: "FAIL", ok: false, details: { stage: "format-recheck", formatted: fmt.slice(0, 220), codes: diagCodes(c2) } };
          } else if (!deepEqual(genericNormAst(c.ast), genericNormAst(c2.ast))) {
            out = { status: "FAIL", ok: false, details: { stage: "format-ast-changed", formatted: fmt.slice(0, 220) } };
          } else if (SUT.format(c2.ast) !== fmt) {
            out = { status: "FAIL", ok: false, details: { stage: "format-idempotence" } };
          } else {
            const spec = PROPOSAL_RUNTIME[f.id];
            if (!spec) {
              out = { status: "FAIL", ok: false, details: { stage: "harness-missing-runtime-adapter" } };
            } else {
              const wrapped = runtimeSource(f, spec);
              const cw = SUT.check(wrapped, ctx);
              if (cw.status !== "valid") {
                out = { status: "FAIL", ok: false, details: { stage: "runtime-wrap-check", codes: diagCodes(cw), messages: cw.diagnostics.slice(0, 3).map((d) => d.message) } };
              } else {
                const p = SUT.plan(cw, "go", null, null);
                if (!p.ok) out = { status: "FAIL", ok: false, details: { stage: "runtime-plan", error: p.error.code, message: p.error.message } };
                else if (!deepEqual(p.state, spec.expected)) out = { status: "FAIL", ok: false, details: { stage: "runtime-value", expected: spec.expected, actual: p.state } };
                else {
                  actualValues.set(f.id, p.state);
                  out = { status: "PASS", ok: true, details: { value: p.state, formatted: fmt.slice(0, 160) } };
                }
              }
            }
          }
        }
      } else {
        if (c.status !== "invalid") {
          out = { status: "FAIL", ok: false, details: { stage: "check-status", expected: "invalid", actual: c.status, codes } };
        } else if (!codes.includes(f.expected.code)) {
          out = { status: "FAIL", ok: false, details: { stage: "diagnostic", expected: f.expected.code, actual: codes, messages: c.diagnostics.slice(0, 3).map((d) => d.message) } };
        } else {
          const fix = fixExpectation(f.expected);
          const diag = c.diagnostics.find((d) => d.code === f.expected.code);
          if (!fixSatisfied(diag?.message, fix)) {
            out = { status: "FAIL", ok: false, details: { stage: "fix-suggestion", code: f.expected.code, message: diag?.message, expectedSuggestion: fix?.description } };
          } else {
            out = { status: "PASS", ok: true, details: { codes, message: diag?.message } };
          }
        }
      }
    } catch (e) {
      out = { status: "FAIL", ok: false, details: { stage: "exception", error: e.message } };
    }
    results.push({ ...base, ...out });
  }
  const actualPairs = descriptorPairs.map((p) => {
    const a = results.find((r) => r.id === p.ids[0]);
    const b = results.find((r) => r.id === p.ids[1]);
    const compared = a?.status === "PASS" && b?.status === "PASS" && actualValues.has(a.id) && actualValues.has(b.id);
    const actualEqual = compared ? deepEqual(actualValues.get(a.id), actualValues.get(b.id)) : null;
    return { ...p, descriptorPreserved: p.equal, actualCompared: compared, actualEqual };
  });
  const counts = {};
  for (const r of results) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return { results, statusCounts: counts, descriptorPairs: actualPairs };
}

// ---------- held-out task validation (model-free + SUT when implemented) ----------
function validateHeldoutWithSut(tasks) {
  const results = [];
  for (const task of tasks) {
    const missing = missingFeatures(task.requiredFeatures);
    if (missing.length > 0) {
      results.push({ id: task.id, status: "NOT_IMPLEMENTED", ok: null, missingFeatures: missing, detail: "independent oracle validated; SUT feature not implemented" });
      continue;
    }
    let ok = false, detail = {};
    try {
      const o = task.oracle;
      if (o.expectedStatus === "incomplete") {
        const c = SUT.check(task.source, ctx);
        const hole = c.holes.find((h) => h.name === o.hole.name);
        const aliases = extractTypeAliases(task.source);
        const origOk = c.status === "incomplete" && !!hole && holeTypeMatches(hole.expectedType, o.hole.expectedType, aliases);
        const ref = SUT.check(o.referenceCompletion, ctx);
        let refOk = ref.status === "valid" && !diagCodes(ref).length;
        let planOk = true, planState = null;
        if (refOk && o.referenceCompletion.includes("on go")) {
          const p = SUT.plan(ref, "go", null, null);
          planOk = p.ok && deepEqual(p.state, o.expectedValue);
          planState = p.ok ? p.state : p.error?.code;
        }
        ok = origOk && refOk && planOk;
        detail = { origOk, holeType: hole?.expectedType, refStatus: ref.status, planOk, planState };
      } else if (o.expectedStatus === "proposal") {
        const c = SUT.check(task.source, ctx);
        const codes = diagCodes(c);
        const ref = SUT.check(o.referenceCompletion, ctx);
        ok = c.status === "invalid" && codes.includes(o.proposalCode) && ref.status === "valid";
        detail = { actualCodes: codes, refStatus: ref.status };
      } else {
        const ref = SUT.check(o.referenceCompletion, ctx);
        let planOk = true, planState = null;
        let refOk = ref.status === "valid";
        if (refOk && o.referenceCompletion.includes("on go") && o.expectedValue !== undefined) {
          const p = SUT.plan(ref, "go", null, null);
          planOk = p.ok && deepEqual(p.state, o.expectedValue);
          planState = p.ok ? p.state : p.error?.code;
        }
        ok = refOk && planOk;
        detail = { refStatus: ref.status, planOk, planState };
      }
    } catch (e) { ok = false; detail = { error: e.message }; }
    results.push({ id: task.id, status: ok ? "PASS" : "FAIL", ok, details: detail });
  }
  return results;
}

// ---------- execute ----------
const fixtures = round3Fixtures();
const fixtureResults = [];
const failures = [];
const notImplemented = [];
for (const f of fixtures) {
  const out = runFixture(f);
  const r = {
    id: f.id,
    feature: f.feature,
    category: f.category,
    kind: f.kind,
    requiredFeatures: f.requiredFeatures ?? [],
    status: out.status,
    ok: out.ok,
    details: out.details,
    note: f.note,
  };
  fixtureResults.push(r);
  if (out.status === "FAIL") failures.push({ id: f.id, feature: f.feature, kind: f.kind, note: f.note, details: out.details });
  if (out.status === "NOT_IMPLEMENTED") notImplemented.push({ id: f.id, feature: f.feature, missingFeatures: out.details.missingFeatures });
}
const patchChecks = runPatchProtocol();
for (const c of patchChecks) {
  if (!c.ok) failures.push({ id: c.id, feature: c.feature, kind: "patch-protocol", details: c.details });
}
const proposal = runProposalChecks();
for (const p of proposal.results) {
  if (p.status === "FAIL") failures.push({ id: p.id, feature: p.feature, kind: "proposal-actual", note: p.note, details: p.details });
}
const heldoutTasks = buildHeldoutTasks();
const heldoutIndependent = validateHeldoutTasks(heldoutTasks);
const heldoutSut = validateHeldoutWithSut(heldoutTasks);

// ---------- coverage and summaries ----------
const featureCoverage = {};
const categorySummary = {};
for (const r of fixtureResults) {
  featureCoverage[r.feature] ??= { total: 0, pass: 0, fail: 0, notImplemented: 0 };
  featureCoverage[r.feature].total++;
  if (r.status === "PASS") featureCoverage[r.feature].pass++;
  else if (r.status === "FAIL") featureCoverage[r.feature].fail++;
  else featureCoverage[r.feature].notImplemented++;
  categorySummary[r.category] ??= { total: 0, pass: 0, fail: 0, notImplemented: 0 };
  categorySummary[r.category].total++;
  if (r.status === "PASS") categorySummary[r.category].pass++;
  else if (r.status === "FAIL") categorySummary[r.category].fail++;
  else categorySummary[r.category].notImplemented++;
}
for (const c of patchChecks) {
  featureCoverage[c.feature] ??= { total: 0, pass: 0, fail: 0, notImplemented: 0 };
  featureCoverage[c.feature].total++;
  if (c.status === "PASS") featureCoverage[c.feature].pass++;
  else featureCoverage[c.feature].fail++;
}
const passCount = fixtureResults.filter((r) => r.status === "PASS").length;
const failCount = fixtureResults.filter((r) => r.status === "FAIL").length;
const notImplCount = fixtureResults.filter((r) => r.status === "NOT_IMPLEMENTED").length;
const proposalCounts = proposal.statusCounts;
const harnessErrors = fixtureResults.filter((r) => r.status === "FAIL" && (r.details?.stage === "exception" || r.details?.stage === "harness-find-text")).length;
const runtimeMs = Number((performance.now() - started).toFixed(1));

const output = {
  lane: "SIMON-LOGIC-003",
  testedSha: sha,
  requestedSha,
  contractProvenance: {
    packetCommit: "d6f92137cc1a67c7ed0158e208ed611c2508c0e4",
    syntaxDeltaBase: "9a8b2b691576fe2292d0befe44b431bda87f0a1c",
    round2ResearchCommit: "f9cd9dd2ec5c5951fe3499e62be32b1b8be365fb",
  },
  pinnedBundle: { built, name: usedBundle.split(/[\\/]/).pop() },
  node: process.version,
  runtimeMs,
  round2Provenance: round2Provenance(),
  featureProbes,
  summary: {
    fixturesTotal: fixtureResults.length,
    fixturesPassed: passCount,
    fixturesFailed: failCount,
    fixturesNotImplemented: notImplCount,
    patchProtocolTotal: patchChecks.length,
    patchProtocolPassed: patchChecks.filter((c) => c.ok).length,
    proposalFixturesTotal: proposal.results.length,
    proposalActualPassed: proposalCounts.PASS ?? 0,
    proposalActualFailed: proposalCounts.FAIL ?? 0,
    proposalNotImplemented: proposalCounts.NOT_IMPLEMENTED ?? 0,
    proposalMatchedPairsDescriptorsPreserved: proposal.descriptorPairs.filter((p) => p.descriptorPreserved).length,
    proposalMatchedPairsTotal: proposal.descriptorPairs.length,
    proposalMatchedPairsActualCompared: proposal.descriptorPairs.filter((p) => p.actualCompared).length,
    proposalMatchedPairsActualEqual: proposal.descriptorPairs.filter((p) => p.actualCompared && p.actualEqual).length,
    heldoutTasksTotal: heldoutTasks.length,
    heldoutIndependentValidated: heldoutIndependent.filter((r) => r.ok).length,
    heldoutSutPassed: heldoutSut.filter((r) => r.status === "PASS").length,
    heldoutSutFailed: heldoutSut.filter((r) => r.status === "FAIL").length,
    heldoutSutNotImplemented: heldoutSut.filter((r) => r.status === "NOT_IMPLEMENTED").length,
    modelAccuracy: "NOT_MEASURED (no live API/model calls permitted)",
    harnessErrors,
    strictMode: strict,
  },
  coverage: { features: featureCoverage, categories: categorySummary },
  fixtures: fixtureResults,
  failures,
  notImplemented,
  patchChecks,
  proposal: {
    note: "Round 2 expected/semantic answers are preserved verbatim from round2/lib/proposal.mjs and adapted to actual SUT check/format/plan checks.",
    statusCounts: proposalCounts,
    results: proposal.results,
    matchedPairs: proposal.descriptorPairs,
  },
  heldout: {
    tasks: heldoutTasks,
    independentValidation: heldoutIndependent,
    sutValidation: heldoutSut,
    note: "Held-out tasks are prepared for future authorised model trials; no model calls were made and no model accuracy is claimed.",
  },
};

writeJson(join(fixturesDir, "heldout-tasks.json"), { lane: "SIMON-LOGIC-003", split: "heldout", tasks: heldoutTasks });
writeJson(outPath, output);

console.log(JSON.stringify({
  resultsPath: outPath,
  testedSha: sha,
  runtimeMs,
  featureProbes: Object.fromEntries(Object.entries(featureProbes).map(([k, v]) => [k, { implemented: v.implemented, status: v.observedStatus, codes: v.observedCodes.slice(0, 3) }])),
  summary: output.summary,
  failureSummary: failures.map((f) => ({ id: f.id, feature: f.feature, stage: f.details?.stage, expected: f.details?.expected, actual: f.details?.actual ?? f.details?.actualState, codes: f.details?.codes, actualCodes: f.details?.actualCodes })),
}, null, 2));

if (strict) {
  const totalFailures =
    failures.length +
    heldoutIndependent.filter((r) => !r.ok).length +
    heldoutSut.filter((r) => r.status === "FAIL").length +
    (proposal.descriptorPairs.every((p) => p.descriptorPreserved) ? 0 : 1);
  if (totalFailures > 0) process.exitCode = 1;
}
