// SIMON-LOGIC-005 transactional session reference oracle + adversarial portable fixtures.
// Pins actual library baseline 3fd3898 for real check/plan/host-run/library probes, but
// runs session semantics on the explicitly labelled independent reference model because
// no SIMON-REPL production branch/API is available at 3fd3898.
import { performance } from "node:perf_hooks";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadPinned, writeJson, PINNED_SHA } from "./lib/pinned.mjs";
import { createBaselineHost, baselineProbes } from "./lib/baseline-host.mjs";
import {
  createSession,
  renderResultPresentation,
  hasUnsafePresentationChar,
} from "./lib/session-model.mjs";
import { buildSessionFixtures } from "./lib/fixtures.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const getArg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const strict = args.includes("--strict");
const outPath = getArg("--out") ?? join(here, "results.json");
const fixturesDir = join(here, "fixtures");
const requestedSha = getArg("--sha") ?? PINNED_SHA;
const adapterPath = getArg("--adapter");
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
function cloneJson(v) { return JSON.parse(JSON.stringify(v)); }

// ---------------- Baseline pinned library/SUT probes ----------------
const { mod: SUT, sha: testedSha } = await loadPinned({ sha: requestedSha });
const host = createBaselineHost(SUT);
const probes = baselineProbes(SUT);
const baselineChecks = [
  { id: "baseline-plan", ok: probes.plan.checkStatus === "valid" && probes.plan.planOk === true && probes.plan.actionCount === 2, detail: probes.plan },
  { id: "baseline-host-run-success", ok: probes.runOk.status === "ok" && probes.runOk.executedCount === 2 && probes.runOk.rolledBack === false, detail: probes.runOk },
  { id: "baseline-host-run-denied-no-effects", ok: probes.runDenied.status === "denied" && probes.runDenied.executedCount === 0 && probes.runDenied.rolledBack === false, detail: probes.runDenied },
  { id: "baseline-host-partial-failure-no-rollback", ok: probes.runPartial.status === "partial_failure" && probes.runPartial.executedCount === 1 && probes.runPartial.failedIndex === 1 && probes.runPartial.rolledBack === false, detail: probes.runPartial },
  { id: "baseline-library-discovery-no-escalation", ok: probes.library.grantsUnchanged === true && probes.library.validationOk === true && probes.library.restrictedSearch.some((h) => h.availability === "restricted"), detail: probes.library },
  { id: "baseline-no-repl-api", ok: probes.replApi.hasReplSymbols.length === 0, detail: probes.replApi },
];

// ---------------- Fixture runner (reference model and optional adapter) ----------------
function resolvePlaceholders(value, state, savedRevisions, savedExports, keyName = "") {
  if (typeof value === "string") {
    if (value === "$current") return state.revision;
    if (value.startsWith("$saved:")) {
      const name = value.slice("$saved:".length);
      if (!(name in savedRevisions)) throw new Error(`Unknown saved revision '${name}'`);
      return savedRevisions[name];
    }
    if (value.startsWith("$export:")) {
      const name = value.slice("$export:".length);
      if (!(name in savedExports)) throw new Error(`Unknown saved export '${name}'`);
      return cloneJson(savedExports[name]);
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((x) => resolvePlaceholders(x, state, savedRevisions, savedExports, keyName));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = resolvePlaceholders(v, state, savedRevisions, savedExports, k);
    return out;
  }
  return value;
}
function checkHistoryExpect(expectHistory, actual) {
  if (!expectHistory) return null;
  const diffs = [];
  for (const [k, v] of Object.entries(expectHistory)) {
    if (!deepEqual(actual[k], v)) diffs.push({ field: `history.${k}`, expected: v, actual: actual[k] });
  }
  return diffs.length ? diffs : null;
}
function runStepAssertions(expect, { result, before, after, session, savedExports, ledgerBefore, initialGrants }) {
  const diffs = [];
  const exp = expect ?? {};
  const check = (field, expected, actual) => { if (!deepEqual(actual, expected)) diffs.push({ field, expected, actual }); };
  if ("ok" in exp) check("ok", exp.ok, result.ok === true);
  if ("status" in exp) check("status", exp.status, result.status ?? null);
  if ("code" in exp) check("code", exp.code, result.code ?? null);
  if ("duplicate" in exp) check("duplicate", exp.duplicate, result.duplicate === true);
  if ("requestId" in exp) check("requestId", exp.requestId, result.requestId ?? null);
  if ("revisionChanged" in exp) check("revisionChanged", exp.revisionChanged, after.revision !== before.revision);
  if ("sourceChanged" in exp) check("sourceChanged", exp.sourceChanged, after.source !== before.source);
  if ("sourceEquals" in exp) check("sourceEquals", exp.sourceEquals, after.source);
  if ("sourceHashEquals" in exp) check("sourceHashEquals", exp.sourceHashEquals, after.sourceHash);
  if ("commitStatus" in exp) check("commitStatus", exp.commitStatus, result.commit?.status ?? null);
  if ("hostStatus" in exp) check("hostStatus", exp.hostStatus, result.host?.status ?? null);
  if ("executedCount" in exp) check("executedCount", exp.executedCount, result.host?.executedCount ?? null);
  if ("failedIndex" in exp) check("failedIndex", exp.failedIndex, result.host?.failedIndex ?? null);
  if ("unexecutedCount" in exp) check("unexecutedCount", exp.unexecutedCount, result.host?.unexecutedCount ?? null);
  if ("rolledBack" in exp) check("rolledBack", exp.rolledBack, result.host?.rolledBack ?? null);
  if ("effectsAdded" in exp) check("effectsAdded", exp.effectsAdded, result.effectsAdded ?? 0);
  if ("ledgerLength" in exp) check("ledgerLength", exp.ledgerLength, after.ledgerLength);
  if ("pendingCount" in exp) check("pendingCount", exp.pendingCount, after.pendingCount);
  if ("authorityUnchanged" in exp) check("authorityUnchanged", exp.authorityUnchanged, deepEqual(initialGrants, after.grants));
  if ("authorityHasCapability" in exp) check("authorityHasCapability", exp.authorityHasCapability, after.grants.allowedCapabilities.includes("turtle.turn"));
  if ("exportSourceEquals" in exp) check("exportSourceEquals", exp.exportSourceEquals, after.export.source);
  if ("exportKeys" in exp) check("exportKeys", exp.exportKeys, Object.keys(after.export).sort());
  if ("exportEqualsSaved" in exp) {
    const saved = savedExports[exp.exportEqualsSaved];
    check(`exportEqualsSaved:${exp.exportEqualsSaved}`, true, !!saved && deepEqual(after.export, saved));
  }
  if ("diagnosticContains" in exp) {
    const codes = (result.diagnostics ?? []).map((d) => d.code);
    for (const c of exp.diagnosticContains) if (!codes.includes(c)) diffs.push({ field: "diagnosticContains", expected: c, actual: codes });
  }
  if ("history" in exp) {
    const hd = checkHistoryExpect(exp.history, after.history);
    if (hd) diffs.push(...hd);
  }
  const presentation = renderResultPresentation(result);
  let parsed = null, presentationParses = false;
  try { parsed = JSON.parse(presentation); presentationParses = parsed?.kind === "simon.session.presentation.v1"; } catch { presentationParses = false; }
  const presentationSafe = !hasUnsafePresentationChar(presentation) && typeof presentation === "string" && !presentation.includes("\n") && !presentation.includes("\r");
  if ("presentationSafe" in exp) check("presentationSafe", exp.presentationSafe, presentationSafe);
  if ("presentationParses" in exp) check("presentationParses", exp.presentationParses, presentationParses);
  if ("presentationTrustedOk" in exp) check("presentationTrustedOk", exp.presentationTrustedOk, parsed?.trusted?.ok ?? null);
  if ("presentationTrustedStatus" in exp) check("presentationTrustedStatus", exp.presentationTrustedStatus, parsed?.trusted?.status ?? null);
  if ("presentationTrustedHostStatus" in exp) check("presentationTrustedHostStatus", exp.presentationTrustedHostStatus, parsed?.trusted?.hostStatus ?? null);
  // Always-on invariants
  if (!deepEqual(initialGrants, after.grants)) diffs.push({ field: "invariant.authorityUnchanged", expected: initialGrants, actual: after.grants });
  if (!after.history.withinLimits) diffs.push({ field: "invariant.historyWithinLimits", expected: true, actual: after.history });
  if (after.ledgerLength < ledgerBefore.length) diffs.push({ field: "invariant.ledgerMonotonic", expected: `>=${ledgerBefore.length}`, actual: after.ledgerLength });
  return { diffs, presentationSafe, presentationParses };
}
function runFixturesWithFactory(factory, label, frozenHost, fixtures) {
  const results = [];
  for (const f of fixtures) {
    const session = factory(cloneJson(f.config), frozenHost);
    const initialState = session.getState();
    const initialGrants = cloneJson(initialState.grants);
    const savedRevisions = { initial: initialState.revision };
    const savedExports = {};
    const stepResults = [];
    let fixtureOk = true;
    for (const step of f.steps) {
      const before = session.getState();
      const ledgerBefore = session.getLedger();
      let resolved;
      try {
        resolved = resolvePlaceholders(step.request, before, savedRevisions, savedExports);
      } catch (e) {
        fixtureOk = false;
        stepResults.push({ id: step.id, ok: false, error: `placeholder: ${e.message}` });
        continue;
      }
      let result;
      try {
        result = session.apply(resolved, { hostFault: step.hostFault ?? null });
      } catch (e) {
        fixtureOk = false;
        stepResults.push({ id: step.id, ok: false, error: `apply threw: ${e.message}` });
        continue;
      }
      const after = session.getState();
      if (step.captureRevision) savedRevisions[step.captureRevision] = after.revision;
      if (step.captureExport) savedExports[step.captureExport] = session.getExport();
      const { diffs } = runStepAssertions(step.expect, { result, before, after, session, savedExports, ledgerBefore, initialGrants });
      if (diffs.length > 0) fixtureOk = false;
      stepResults.push({
        id: step.id,
        ok: diffs.length === 0,
        requestId: result.requestId ?? null,
        resultSummary: {
          ok: result.ok === true, status: result.status ?? null, code: result.code ?? null,
          duplicate: result.duplicate === true, revision: result.revision ?? null,
          commitStatus: result.commit?.status ?? null, hostStatus: result.host?.status ?? null,
          executedCount: result.host?.executedCount ?? null, effectsAdded: result.effectsAdded ?? 0,
          ledgerLength: after.ledgerLength, history: after.history,
        },
        diffs,
      });
    }
    const finalState = session.getState();
    const ledger = session.getLedger();
    const finalDiffs = [];
    const fExp = f.finalExpect ?? {};
    if ("sourceEquals" in fExp && finalState.source !== fExp.sourceEquals) finalDiffs.push({ field: "final.sourceEquals", expected: fExp.sourceEquals, actual: finalState.source });
    if ("effectsTotal" in fExp && ledger.length !== fExp.effectsTotal) finalDiffs.push({ field: "final.effectsTotal", expected: fExp.effectsTotal, actual: ledger.length });
    if ("pendingCount" in fExp && finalState.pendingCount !== fExp.pendingCount) finalDiffs.push({ field: "final.pendingCount", expected: fExp.pendingCount, actual: finalState.pendingCount });
    if ("authorityUnchanged" in fExp && !deepEqual(initialGrants, finalState.grants)) finalDiffs.push({ field: "final.authorityUnchanged", expected: true, actual: false });
    if ("hostLedgerStatuses" in fExp) {
      const actual = ledger.map((e) => e.status);
      if (!deepEqual(actual, fExp.hostLedgerStatuses)) finalDiffs.push({ field: "final.hostLedgerStatuses", expected: fExp.hostLedgerStatuses, actual });
    }
    if (finalDiffs.length > 0) fixtureOk = false;
    results.push({
      id: f.id,
      feature: f.feature,
      description: f.description,
      ok: fixtureOk,
      steps: stepResults,
      finalDiffs,
      finalSummary: { sourceHash: finalState.sourceHash, revision: finalState.revision, ledgerLength: finalState.ledgerLength, history: finalState.history, pendingCount: finalState.pendingCount },
    });
  }
  return { label, results };
}

const fixtures = buildSessionFixtures();
const referenceRun = runFixturesWithFactory(createSession, "independent_reference_model", host, fixtures);
let adapterRun = null;
if (adapterPath) {
  const mod = await import(pathToFileURL(resolve(adapterPath)).href);
  if (typeof mod.createSession !== "function") throw new Error("--adapter module must export createSession(config, host)");
  adapterRun = runFixturesWithFactory(mod.createSession, "adapter", host, fixtures);
}
const referencePassed = referenceRun.results.filter((r) => r.ok).length;
const referenceFailed = referenceRun.results.filter((r) => !r.ok).length;
const adapterFailed = adapterRun ? adapterRun.results.filter((r) => !r.ok).length : 0;
const baselineFailed = baselineChecks.filter((b) => !b.ok).length;
const featureCounts = {};
for (const r of referenceRun.results) featureCounts[r.feature] = (featureCounts[r.feature] ?? 0) + 1;
const runtimeMs = Number((performance.now() - started).toFixed(1));

const output = {
  lane: "SIMON-LOGIC-005",
  baselineSutSha: testedSha,
  sessionImplementation: adapterRun
    ? "adapter_provided (plus independent reference model)"
    : "EXPLICITLY LABELLED INDEPENDENT REFERENCE MODEL (no SIMON-REPL SUT API at pinned 3fd3898; not claimed as SUT passes)",
  sutReplAvailable: probes.replApi.hasReplSymbols.length > 0,
  sutSessionPassClaim: null,
  node: process.version,
  runtimeMs,
  summary: {
    fixturesTotal: fixtures.length,
    fixturesPassed: referencePassed,
    fixturesFailed: referenceFailed,
    fixturesByFeature: featureCounts,
    baselineChecksTotal: baselineChecks.length,
    baselineChecksPassed: baselineChecks.filter((b) => b.ok).length,
    baselineChecksFailed: baselineFailed,
    adapterEnabled: !!adapterRun,
    adapterFixturesFailed: adapterFailed,
    harnessErrors: referenceRun.results.flatMap((r) => r.steps).filter((s) => s.error && /apply threw|placeholder/.test(s.error)).length,
    strictMode: strict,
    modelAccuracy: "NOT_MEASURED (no model calls)",
  },
  baselineProbes: probes,
  baselineChecks,
  fixtures: referenceRun.results,
  adapterRun: adapterRun ? { leftover: "see results", results: adapterRun.results } : null,
  portableFixtureSchema: "fixtures/session-fixtures.json + fixtures/ADAPTER-CONTRACT.md",
  limitations: [
    "No SIMON-REPL production branch or session API exists at pinned library baseline 3fd3898; session fixtures are executed only against the explicitly labelled independent reference model, not claimed as SUT passes.",
    "Reference state machine is a portable research model; host check/plan/run behavior is supplied by the pinned 3fd3898 adapter for realistic validation, authority denial and partial_failure semantics.",
    "Session model is synchronous/deterministic; pending/cancellation covers pre-commit prepare/cancel/resolve and post-commit non-cancellation, not wall-clock concurrent race interleavings or in-flight action interruption.",
    "Presentation hardening is a canonical trusted/untrusted JSON envelope with dangerous control/bidi escaping; no human UI rendering/browser test was performed.",
    "No live model trials or human usability trials; no paid calls/downloads/new dependencies.",
  ],
};
writeJson(join(fixturesDir, "session-fixtures.json"), {
  lane: "SIMON-LOGIC-005",
  schemaVersion: "simon.session.fixtures.v1",
  note: "Portable adversarial fixtures with symbolic $current/$saved:<name>/$export:<name> placeholders; execute with reference model or future SIMON-REPL adapter per ADAPTER-CONTRACT.md.",
  fixtures,
});
writeJson(outPath, output);
console.log(JSON.stringify({
  resultsPath: outPath,
  testedSha,
  runtimeMs,
  summary: output.summary,
  failedFixtures: referenceRun.results.filter((r) => !r.ok).map((r) => ({ id: r.id, feature: r.feature, failedSteps: r.steps.filter((s) => !s.ok), finalDiffs: r.finalDiffs })),
  baselineFailures: baselineChecks.filter((b) => !b.ok),
}, null, 2));
if (strict) {
  if (referenceFailed > 0 || baselineFailed > 0 || adapterFailed > 0) process.exitCode = 1;
}
