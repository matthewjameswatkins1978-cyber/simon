// SIMON-LOGIC-006 acceptance oracle: variants, exhaustive match, Option/Outcome,
// typed-hole conformance, native module interfaces/linking, resources, formatting.
// Pins latest production receipt 641045c for baseline probes; new features are prototype/oracle
// only and explicitly not claimed as production SUT passes.
import { performance } from "node:perf_hooks";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadPinned, writeJson, PINNED_SHA } from "./lib/pinned.mjs";
import { checkModule, linkModules, sha256Text, typeToString } from "./lib/checker.mjs";
import { evaluateProgram, patchHole, DEFAULT_EVAL_LIMITS } from "./lib/eval.mjs";
import { parseModule, formatModule, exportGbnfPrototype, describeFeaturePrototype, countAstNodes } from "./lib/syntax.mjs";
import { buildVariantFixtures } from "./lib/fixtures.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const getArg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const strict = args.includes("--strict");
const outPath = getArg("--out") ?? join(here, "results.json");
const fixturesDir = join(here, "fixtures");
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
const diagCodes = (r) => [...new Set((r.diagnostics ?? []).map((d) => d.code))];

// ---------------- 1. Fixture suite ----------------
function runFixture(f) {
  const singleSource = !f.modules;
  const options = f.options ?? {};
  let sourceForModule = f.source;
  let moduleId = "main";
  if (singleSource) {
    const parsed = parseModule(f.source);
    moduleId = parsed.ast?.id ?? "main";
    sourceForModule = { [moduleId]: f.source };
  } else {
    moduleId = f.entry ?? null;
  }
  const doCheck = (sources, overrideOptions = options, entry = f.entry ?? null) => singleSource ? checkModule(sources[moduleId], overrideOptions) : linkModules(sources, entry, overrideOptions);
  let checked = singleSource ? doCheck(sourceForModule) : linkModules(f.modules, f.entry, options);
  const report = checked.report ?? checked;
  const codes = diagCodes(report);
  const exp = f.expect ?? {};
  const diffs = [];
  const check = (field, expected, actual) => { if (!deepEqual(expected, actual)) diffs.push({ field, expected, actual }); };
  if (exp.status) check("status", exp.status, report.status);
  if (exp.codes) for (const c of exp.codes) if (!codes.includes(c)) diffs.push({ field: "codes", expected: c, actual: codes });
  if (exp.anyCodes && !exp.anyCodes.some((c) => codes.includes(c))) diffs.push({ field: "anyCodes", expected: exp.anyCodes, actual: codes });
  if (exp.witnessContains) {
    const ds = (report.diagnostics ?? []).filter((d) => d.code === "NON_EXHAUSTIVE_MATCH");
    const ok = ds.some((d) => String(d.witness ?? d.message).includes(exp.witnessContains));
    if (!ok) diffs.push({ field: "witnessContains", expected: exp.witnessContains, actual: ds.map((d) => d.witness ?? d.message) });
  }
  if (exp.holes) {
    if ((report.holes ?? []).length !== exp.holes.length) diffs.push({ field: "hooks.count", expected: exp.holes.length, actual: report.holes.length });
    for (let i = 0; i < exp.holes.length; i++) {
      const e = exp.holes[i], a = report.holes?.[i];
      if (!a) continue;
      if (e.name !== undefined && a.name !== e.name) diffs.push({ field: `hole[${i}].name`, expected: e.name, actual: a.name });
      if (e.expectedType !== undefined && a.expectedType !== e.expectedType) diffs.push({ field: `hole[${i}].expectedType`, expected: e.expectedType, actual: a.expectedType });
      const src = singleSource ? sourceForModule[moduleId] : f.modules?.[a.moduleId];
      if (src && a.span && src.slice(a.span.start, a.span.end) !== `?${a.name}`) diffs.push({ field: `hole[${i}].spanText`, expected: `?${a.name}`, actual: src.slice(a.span.start, a.span.end) });
    }
  }
  if (f.expectExtra) {
    try { if (!f.expectExtra(report)) diffs.push({ field: "expectExtra", expected: true, actual: false }); }
    catch (e) { diffs.push({ field: "expectExtra.threw", actual: e.message }); }
  }
  const evalResults = [];
  if (f.eval) {
    const ev = f.eval;
    if (report.status !== "valid") {
      if (ev.expectedError && ev.expectedError === "PROGRAM_INVALID") evalResults.push({ ok: true, skippedBecauseInvalid: true });
      else diffs.push({ field: "eval.precondition", expected: "valid", actual: report.status, codes });
    } else {
      const r = evaluateProgram(report, ev.fn, ev.args ?? [], { moduleId: ev.moduleId ?? (singleSource ? moduleId : f.entry), limits: ev.limits ?? {} });
      if (ev.expectedError) {
        const ok = !r.ok && r.error.code === ev.expectedError;
        if (!ok) diffs.push({ field: "eval.error", expected: ev.expectedError, actual: r.ok ? r.value : r.error.code });
        evalResults.push({ ok, error: r.ok ? null : r.error.code, metrics: r.metrics });
      } else {
        const ok = r.ok && deepEqual(r.plain ?? r.value, ev.expectedValue);
        if (!ok) diffs.push({ field: "eval.value", expected: ev.expectedValue, actual: r.ok ? (r.plain ?? r.value) : r.error.code });
        evalResults.push({ ok, value: r.ok ? (r.plain ?? r.value) : r.error.code, metrics: r.metrics });
      }
    }
  }
  let patchResult = null;
  if (f.patch) {
    const p = f.patch;
    const targetMod = singleSource ? moduleId : p.moduleId;
    const sources = singleSource ? { [moduleId]: f.source } : { ...f.modules };
    const hole = (report.holes ?? []).find((h) => h.name === p.holeName && (singleSource || h.moduleId === targetMod));
    if (!hole) diffs.push({ field: "patch.hole", expected: p.holeName, actual: (report.holes ?? []).map((h) => h.name) });
    else {
      const patched = patchHole(sources[targetMod], hole, p.replacement);
      if (!patched.ok) diffs.push({ field: "patch.error", expected: true, actual: patched.code });
      else {
        sources[targetMod] = patched.source;
        const after = singleSource ? checkModule(sources[targetMod], options) : linkModules(sources, f.entry, options);
        const afterReport = after.report ?? after;
        if (p.expectStatus && afterReport.status !== p.expectStatus) diffs.push({ field: "patch.recheck", expected: p.expectStatus, actual: afterReport.status, codes: diagCodes(afterReport) });
        let evalOut = null;
        if (p.evalFn && afterReport.status === "valid") {
          const er = evaluateProgram(afterReport, p.evalFn, p.evalArgs ?? [], { moduleId: p.evalModuleId ?? (singleSource ? moduleId : f.entry) });
          evalOut = er.ok ? er.plain : er.error.code;
          if (!er.ok || !deepEqual(er.plain, p.evalExpected)) diffs.push({ field: "patch.eval", expected: p.evalExpected, actual: evalOut });
        }
        patchResult = { ok: true, recheckStatus: afterReport.status, eval: evalOut };
      }
    }
  }
  return { id: f.id, feature: f.feature, ok: diffs.length === 0, note: f.note, diffs, codes, status: report.status, holes: report.holes ?? [], diagnostics: (report.diagnostics ?? []).slice(0, 6).map((d) => ({ code: d.code, message: d.message, moduleId: d.moduleId ?? null })), evalResults, patchResult };
}

const fixtures = buildVariantFixtures();
const fixtureResults = fixtures.map(runFixture);
const fixtureFailures = fixtureResults.filter((r) => !r.ok);

// ---------------- 2. Property-based exhaustion oracle (independent finite enumeration) ----------------
function mulberry32(a) { return function () { let t = a += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function independentMatch(pat, shape) {
  if (pat.tag === "_") return true;
  if (pat.tag !== shape.tag) return false;
  for (const [k, sub] of Object.entries(pat.fields ?? {})) if (!independentMatch(sub, shape.fields[k])) return false;
  return true;
}
function independentExhaustive(patterns, shapes) {
  return shapes.every((s) => patterns.some((p) => independentMatch(p, s)));
}
function patToSource(p) {
  if (p.tag === "_") return "_";
  if (p.fields && Object.keys(p.fields).length) return `${p.tag} { ${Object.entries(p.fields).map(([k, v]) => `${k}: ${patToSource(v)}`).join(", ")} }`;
  return p.tag;
}
const propertyResults = [];
{
  const rng = mulberry32(0x5EED2026);
  const outerShapes = [
    { tag: "P", fields: { inner: { tag: "X", fields: { n: "num" } } } },
    { tag: "P", fields: { inner: { tag: "Y", fields: {} } } },
    { tag: "Q", fields: {} },
  ];
  const templates = [
    { tag: "_" },
    { tag: "P", fields: {} },
    { tag: "P", fields: { inner: { tag: "X", fields: {} } } },
    { tag: "P", fields: { inner: { tag: "Y", fields: {} } } },
    { tag: "P", fields: { inner: { tag: "_" } } },
    { tag: "Q", fields: {} },
  ];
  const sourceFor = (pats) => `module main\ntype Inner = X { n: num } | Y\ntype Outer = P { inner: Inner } | Q\nexport fn f(o: Outer) -> num = match o { ${pats.map((p, i) => `${patToSource(p)} => ${i}`).join(", ")} }\n`;
  for (let t = 0; t < 240; t++) {
    const count = 1 + Math.floor(rng() * Math.min(4, templates.length));
    const pool = templates.slice();
    const chosen = [];
    for (let i = 0; i < count; i++) chosen.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const r = checkModule(sourceFor(chosen));
    const oracleExhaustive = independentExhaustive(chosen, outerShapes);
    const hasNonExhaustive = diagCodes(r).includes("NON_EXHAUSTIVE_MATCH");
    const ok = hasNonExhaustive === !oracleExhaustive;
    propertyResults.push({ suite: "nested_outer", index: t, patterns: chosen.map(patToSource), oracleExhaustive, prototypeNonExhaustive: hasNonExhaustive, status: r.status, ok });
  }
  const optShapes = [
    { tag: "_None" },
    { tag: "_Some", fields: { value: { tag: "_None" } } },
    { tag: "_Some", fields: { value: { tag: "_Some", fields: { value: "num" } } } },
  ];
  // Use actual tags None/Some for both matcher and source; shapes use None/Some directly.
  const shapes2 = [
    { tag: "None", fields: {} },
    { tag: "Some", fields: { value: { tag: "None", fields: {} } } },
    { tag: "Some", fields: { value: { tag: "Some", fields: { value: "num" } } } },
  ];
  const optTemplates = [
    { tag: "_" },
    { tag: "None", fields: {} },
    { tag: "Some", fields: {} },
    { tag: "Some", fields: { value: { tag: "None", fields: {} } } },
    { tag: "Some", fields: { value: { tag: "Some", fields: { value: "num" } } } },
  ];
  const optSourceFor = (pats) => `module main\nexport fn f(x: Option<Option<num>>) -> num = match x { ${pats.map((p, i) => `${patToSource(p)} => ${i}`).join(", ")} }\n`;
  for (let t = 0; t < 160; t++) {
    const count = 1 + Math.floor(rng() * Math.min(4, optTemplates.length));
    const pool = optTemplates.slice();
    const chosen = [];
    for (let i = 0; i < count; i++) chosen.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const r = checkModule(optSourceFor(chosen));
    const oracleExhaustive = independentExhaustive(chosen, shapes2);
    const hasNonExhaustive = diagCodes(r).includes("NON_EXHAUSTIVE_MATCH");
    propertyResults.push({ suite: "option_nested", index: t, patterns: chosen.map(patToSource), oracleExhaustive, prototypeNonExhaustive: hasNonExhaustive, status: r.status, ok: hasNonExhaustive === !oracleExhaustive });
  }
}
const propertyFailures = propertyResults.filter((r) => !r.ok);

// ---------------- 3. Formatter roundtrip/idempotence & GBNF/describe metrics ----------------
const formatChecks = [];
for (const f of fixtures) {
  if ((f.expect?.status ?? "valid") !== "valid") continue;
  if ((f.modules && Object.values(f.modules).some((s) => typeof s === "string" && s.includes('@ "'))) || (typeof f.source === "string" && f.source.includes('@ "'))) continue;
  const sources = f.modules ? { ...f.modules } : { [parseModule(f.source).ast?.id ?? "main"]: f.source };
  const formatted = {};
  let ok = true, detail = {};
  try {
    for (const [id, src] of Object.entries(sources)) {
      const p = parseModule(src);
      if (!p.ast) { ok = false; detail[id] = { parseFailed: true }; continue; }
      const fmt1 = formatModule(p.ast);
      const p2 = parseModule(fmt1);
      if (!p2.ast) { ok = false; detail[id] = { reparseFailed: true, fmt1 }; continue; }
      const fmt2 = formatModule(p2.ast);
      if (fmt1 !== fmt2) { ok = false; detail[id] = { idempotenceFailed: true }; }
      formatted[id] = fmt1;
    }
    if (ok) {
      const after = f.modules ? linkModules(formatted, f.entry, f.options ?? {}) : checkModule(formatted[Object.keys(formatted)[0]], f.options ?? {});
      const rep = after.report ?? after;
      if (rep.status !== "valid") { ok = false; detail.recheck = { status: rep.status, codes: diagCodes(rep) }; }
      else if (f.eval) {
        const ev = f.eval;
        if (!ev.expectedError) {
          const r = evaluateProgram(rep, ev.fn, ev.args ?? [], { moduleId: ev.moduleId ?? (f.modules ? f.entry : Object.keys(formatted)[0]), limits: ev.limits ?? {} });
          if (!r.ok || !deepEqual(r.plain, ev.expectedValue)) { ok = false; detail.eval = r.ok ? r.plain : r.error.code; }
        }
      }
    }
  } catch (e) { ok = false; detail.error = e.message; }
  formatChecks.push({ id: f.id, ok, detail });
}
const formatFailed = formatChecks.filter((c) => !c.ok);
const gbnf = exportGbnfPrototype();
const describeFeature = describeFeaturePrototype();
let tokenizerMethod = "lexical-fallback";
async function tokenCounts(text) {
  const repoRoot = join(here, "..", "..", "..");
  const tokRoot = join(repoRoot, "..", "simon", "node_modules", "gpt-tokenizer", "esm", "encoding");
  const o = join(tokRoot, "o200k_base.js"), c = join(tokRoot, "cl100k_base.js");
  if (!existsSync(o) || !existsSync(c)) return null;
  try {
    const [om, cm] = await Promise.all([import(pathToFileURL(o).href), import(pathToFileURL(c).href)]);
    return { o200k: om.encode(text).length, cl100k: cm.encode(text).length };
  } catch { return null; }
}
const featureTokens = await tokenCounts(describeFeature);
if (featureTokens) tokenizerMethod = "gpt-tokenizer 4.1.2 o200k_base/cl100k_base (existing local package, no install)";
const featureDocs = { method: tokenizerMethod, chars: describeFeature.length, lines: describeFeature.split("\n").length, tokens: featureTokens, gbnfLines: gbnf.split("\n").length, gbnfChars: gbnf.length };

// ---------------- 4. Pinned baseline probes (641045c) ----------------
const { mod: SUT, sha: testedSha } = await loadPinned({ sha: PINNED_SHA });
const ctx = { manifest: SUT.REFERENCE_MANIFEST, libraries: SUT.ALL_STD_LIBRARIES ?? [] };
const baselineChecks = [];
function baselineCheck(id, source, predicate, note) {
  let c;
  try { c = SUT.check(source, ctx); } catch (e) { baselineChecks.push({ id, ok: false, error: e.message, note }); return; }
  const codes = (c.diagnostics ?? []).map((d) => d.code);
  baselineChecks.push({ id, ok: predicate(c, codes), note, observed: { status: c.status, codes: codes.slice(0, 6), holes: (c.holes ?? []).map((h) => ({ name: h.name, expectedType: h.expectedType })) } });
}
baselineCheck("baseline-typed-hole-return", "fn f() -> num { ?h }", (c) => c.status === "incomplete" && c.holes?.[0]?.expectedType === "num", "existing typed hole expected return type works at baseline");
baselineCheck("baseline-typed-hole-record-field", "fn f() -> { a: num, b: text } { { a: ?n, b: ?t } }", (c) => c.status === "incomplete" && c.holes?.some((h) => h.name === "n" && h.expectedType === "num") && c.holes?.some((h) => h.name === "t" && h.expectedType === "text"), "existing record field hole propagation works at baseline");
baselineCheck("baseline-variant-not-implemented", "type Shape = Circle { radius: num } | Rect { width: num, height: num }\nfn f(s: Shape) -> num { 1 }", (c) => c.status === "invalid", "variant declaration syntax not implemented at baseline 641045c (expected invalid)");
baselineCheck("baseline-match-not-implemented", "fn f(x: num) -> num { match x { _ => 1 } }", (c) => c.status === "invalid", "match syntax not implemented at baseline");
baselineCheck("baseline-module-not-implemented", "module main\nimport geo as g { Shape }\nexport fn f() -> num = 1", (c) => c.status === "invalid", "module/import/export syntax not implemented at baseline");
baselineCheck("baseline-option-not-implemented", "fn f(x: Option<num>) -> num { 1 }", (c) => c.status === "invalid", "Option<T> built-in variant type not implemented at baseline");
let baselinePatchOk = false;
try {
  const c = SUT.check("fn f() -> action { turtle.turn(?angle) }", ctx);
  const p = SUT.patchNode(c, c.revision, c.holes[0].nodeId, "90");
  baselinePatchOk = p.ok && p.source === "fn f() -> action { turtle.turn(90) }";
} catch { baselinePatchOk = false; }
baselineChecks.push({ id: "baseline-patch-hole", ok: baselinePatchOk, note: "existing patchNode typed-hole repair works at baseline" });
let baselineFormatOk = false;
try {
  const src = "on go() -> list<action> { [ui.text(\"slot\", \"hi\")] }";
  const c = SUT.check(src, ctx);
  const fmt = c.status === "valid" ? SUT.format(c.ast) : null;
  const c2 = fmt ? SUT.check(fmt, ctx) : null;
  baselineFormatOk = !!fmt && c2?.status === "valid" && SUT.format(c2.ast) === fmt;
} catch { baselineFormatOk = false; }
baselineChecks.push({ id: "baseline-format", ok: baselineFormatOk, note: "existing canonical formatter works at baseline" });
const baselineDescribeTokens = await tokenCounts(SUT.describe({ manifest: SUT.REFERENCE_MANIFEST }));
const baselineDescribe = { chars: SUT.describe({ manifest: SUT.REFERENCE_MANIFEST }).length, tokens: baselineDescribeTokens };
const baselineFailed = baselineChecks.filter((b) => !b.ok);
const newFeatureProbeObserved = Object.fromEntries(baselineChecks.slice(2, 6).map((b) => [b.id, b.observed]));

// ---------------- 5. Summary / output ----------------
const fixturePassed = fixtureResults.filter((r) => r.ok).length;
const propertyPassed = propertyResults.filter((r) => r.ok).length;
const runtimeMs = Number((performance.now() - started).toFixed(1));
const featureCounts = {};
for (const r of fixtureResults) featureCounts[r.feature] = (featureCounts[r.feature] ?? 0) + 1;
const output = {
  lane: "SIMON-LOGIC-006",
  baselineSutSha: testedSha,
  productionFeatureStatus: "NOT_IMPLEMENTED_AT_PINNED_BASELINE",
  sutPassClaim: null,
  implementationLabel: "EXPLICITLY LABELLED INDEPENDENT PROTOTYPE/ORACLE (variants/modules/typed-hole conformance not present at baseline 641045c)",
  node: process.version,
  runtimeMs,
  summary: {
    fixturesTotal: fixtureResults.length,
    fixturesPassed: fixturePassed,
    fixturesFailed: fixtureFailures.length,
    fixturesByFeature: featureCounts,
    propertyTestsTotal: propertyResults.length,
    propertyTestsPassed: propertyPassed,
    propertyTestsFailed: propertyFailures.length,
    formatChecksTotal: formatChecks.length,
    formatChecksPassed: formatChecks.length - formatFailed.length,
    formatChecksFailed: formatFailed.length,
    baselineChecksTotal: baselineChecks.length,
    baselineChecksPassed: baselineChecks.length - baselineFailed.length,
    baselineChecksFailed: baselineFailed.length,
    harnessErrors: fixtureResults.filter((r) => r.detail?.error).length,
    strictMode: strict,
    modelAccuracy: "NOT_MEASURED (no model calls)",
  },
  fixtures: fixtureResults,
  propertyOracle: {
    method: "independent finite-shape enumeration vs prototype NON_EXHAUSTIVE_MATCH diagnostic",
    cases: propertyResults.length,
    failures: propertyFailures.slice(0, 20),
  },
  formatterAndDocs: { formatChecks, formatFailures: formatFailed, featureDocs, gbnfExcerpt: gbnf.split("\n").slice(0, 12), describePrototype: describeFeature },
  baselineProbes: {
    note: "Pinned 641045c actual baseline probes; new variant/match/module/Option features observed NOT IMPLEMENTED and not counted as failures.",
    checks: baselineChecks,
    newFeatureProbeObserved,
    baselineDescribe,
  },
  limitations: [
    "Pinned 641045c does not implement variants, match, native modules/imports, Option/Outcome, or cross-module typed-hole propagation; all new-feature results are prototype/oracle only, not production SUT passes.",
    "Prototype syntax/design is provisional research input for LIBRARY-002/LANGUAGE-001, not a frozen grammar or production implementation.",
    "No user-defined generics; only built-in Option<T>/Outcome<T> single-parameter variants are prototyped (generic user types rejected USER_GENERICS_UNSUPPORTED).",
    "Recursive variant types and general recursion remain forbidden; pattern subset is constructors/destructuring/wildcard only (no literal patterns, guards, or or-patterns).",
    "Module resolver is an offline in-memory table; no filesystem/URL imports, registry, semver solver, or incremental linking; prototype evaluator does not execute host effects (accounts required capabilities only).",
    "GBNF export is a prototype text grammar, not validated against an external GBNF engine; formatter covers prototype subset only.",
    "No live model/human usability trials; resources measured in prototype evaluator, not production SUT.",
  ],
};
writeJson(join(fixturesDir, "variant-module-fixtures.json"), {
  lane: "SIMON-LOGIC-006",
  note: "Portable source-level fixtures for variants/match/Option/Outcome/typed holes/modules; expectExtra callbacks omitted.",
  fixtures: fixtures.map((f) => ({ id: f.id, feature: f.feature, note: f.note, source: f.source, modules: f.modules, entry: f.entry, options: f.options, expect: f.expect, eval: f.eval, patch: f.patch })),
});
writeJson(outPath, output);
console.log(JSON.stringify({
  resultsPath: outPath,
  testedSha,
  runtimeMs,
  summary: output.summary,
  failedFixtures: fixtureFailures.map((f) => ({ id: f.id, diffs: f.diffs.slice(0, 4), codes: f.codes, diagnostics: f.diagnostics.slice(0, 3) })),
  propertyFailures: propertyFailures.slice(0, 5),
  formatFailures: formatFailed.slice(0, 5),
  baselineFailures: baselineFailed,
}, null, 2));
if (strict && (fixtureFailures.length > 0 || propertyFailures.length > 0 || formatFailed.length > 0 || baselineFailed.length > 0)) process.exitCode = 1;
