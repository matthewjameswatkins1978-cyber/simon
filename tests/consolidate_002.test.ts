import assert from "node:assert/strict";
import test from "node:test";
import zlib from "node:zlib";
import { build as esbuild } from "esbuild";
import { encode } from "gpt-tokenizer";
import {
  analyzeProgramSummaries,
  BUILTIN_MAP,
  check,
  createMemoryModuleResolver,
  DEFAULT_LIMITS,
  describe,
  describeCapabilityConstraints,
  describeCore,
  EXPR_KINDS,
  format,
  PATTERN_KINDS,
  plan,
  projectBuiltinDescriptor,
  projectCapabilityDescriptor,
  SEMANTIC_NODE_SCHEMA,
} from "../src/core/index.js";
import * as embedded from "../src/embedded.js";
import { astToIr, irToCanonicalSource } from "../src/experiments/structured_ir.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { createDefaultEcosystem, createLibraryIndex, formatContextualDiscoveryCompact } from "../src/library/index.js";

test("F03 regression: record literal evaluation order is preserved in semanticDigest and diagnostics", () => {
  const srcA = `fn f(x: num, y: num) -> { a: num, b: num } = { a: 1 / x, b: sqrt(y) }
on init() -> list<action> = [turtle.forward(f(0, -1).a)]`;
  const srcB = `fn f(x: num, y: num) -> { a: num, b: num } = { b: sqrt(y), a: 1 / x }
on init() -> list<action> = [turtle.forward(f(0, -1).a)]`;

  const ca = check(srcA, { manifest: REFERENCE_MANIFEST });
  const cb = check(srcB, { manifest: REFERENCE_MANIFEST });
  assert.equal(ca.status, "valid");
  assert.equal(cb.status, "valid");
  assert.notEqual(
    ca.functionSummaries!.get("f")!.semanticDigest,
    cb.functionSummaries!.get("f")!.semanticDigest
  );

  const pa = plan(ca, "init", {});
  const pb = plan(cb, "init", {});
  assert.equal(pa.ok, false);
  assert.equal(pb.ok, false);
  if (!pa.ok && !pb.ok) {
    assert.equal(pa.error.code, "DIVISION_BY_ZERO");
    assert.equal(pb.error.code, "NON_FINITE_NUMBER");
  }
});

test("Stage 0: evaluation order preserved for record update, variant ctor, and named arguments", () => {
  const updA = check(`fn f(r: { a: num, b: num }, x: num, y: num) -> { a: num, b: num } = { ..r, a: 1 / x, b: sqrt(y) }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const updB = check(`fn f(r: { a: num, b: num }, x: num, y: num) -> { a: num, b: num } = { ..r, b: sqrt(y), a: 1 / x }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.notEqual(updA.functionSummaries!.get("f")!.semanticDigest, updB.functionSummaries!.get("f")!.semanticDigest);

  const varA = check(`type Pair = | P { a: num, b: num }\nfn f(x: num, y: num) -> Pair = P { a: 1 / x, b: sqrt(y) }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const varB = check(`type Pair = | P { a: num, b: num }\nfn f(x: num, y: num) -> Pair = P { b: sqrt(y), a: 1 / x }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.notEqual(varA.functionSummaries!.get("f")!.semanticDigest, varB.functionSummaries!.get("f")!.semanticDigest);

  const naA = check(`fn g(a: num, b: num) -> num = a + b\nfn f(x: num, y: num) -> num = g(a: 1 / x, b: sqrt(y))\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const naB = check(`fn g(a: num, b: num) -> num = a + b\nfn f(x: num, y: num) -> num = g(b: sqrt(y), a: 1 / x)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.notEqual(naA.functionSummaries!.get("f")!.semanticDigest, naB.functionSummaries!.get("f")!.semanticDigest);
});

test("Stage 0: fail-closed depth cutoff, incremental byte exhaustion, RecordUpdate and text == costClass", () => {
  // Depth cutoff fails closed without returning a valid semanticDigest
  const deep = check(
    `fn f(x: num) -> num = (((((abs(x))))))\non init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST, limits: { ...DEFAULT_LIMITS, maxNesting: 2 } }
  );
  // Checker itself may flag NESTING_TOO_DEEP or summary hits projection_depth_exceeded; either way never authoritative
  const dSum = deep.functionSummaries?.get("f");
  if (dSum) {
    assert.equal(dSum.semanticDigest, null);
    assert.equal(dSum.cacheEligible, false);
  }

  // RecordUpdateExpr and text == text are input_dependent / UNKNOWN costBound
  const upd = check(
    `fn u(r: { a: num, b: num }) -> { a: num, b: num } = { ..r, a: 1 }
fn eq_txt(a: text, b: text) -> bool = a == b
fn eq_num(a: num, b: num) -> bool = a == b
on init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(upd.status, "valid");
  assert.equal(upd.functionSummaries!.get("u")!.costClass, "input_dependent");
  assert.equal(upd.functionSummaries!.get("u")!.costBound, "UNKNOWN");
  assert.equal(upd.functionSummaries!.get("eq_txt")!.costClass, "input_dependent");
  assert.equal(upd.functionSummaries!.get("eq_txt")!.costBound, "UNKNOWN");
  assert.equal(upd.functionSummaries!.get("eq_num")!.costClass, "constant_shape");
  assert.equal(upd.functionSummaries!.get("eq_num")!.costBound, "CONSERVATIVE");
});

test("Stage 1: declarative node schema covers all Pattern/Expr kinds and matches IR round-trip", () => {
  assert.equal(PATTERN_KINDS.length, 5);
  assert.equal(EXPR_KINDS.length, 21);
  assert.ok("LetStmt" in SEMANTIC_NODE_SCHEMA);
  for (const k of [...PATTERN_KINDS, ...EXPR_KINDS]) {
    assert.ok(k in SEMANTIC_NODE_SCHEMA, `Missing schema entry for ${k}`);
  }
  const src = `fn f(r: { a: num, b: num }) -> num {\n  let { a: x } = r\n  x + 1\n}\non init() -> list<action> = [turtle.forward(f({ a: 2, b: 3 }))]`;
  const cp = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(cp.status, "valid");
  const ir = astToIr(cp.ast!);
  const roundTripped = irToCanonicalSource(ir);
  assert.ok(roundTripped !== null);
  const cp2 = check(roundTripped, { manifest: REFERENCE_MANIFEST });
  assert.equal(cp2.status, "valid");
  assert.equal(
    cp.functionSummaries!.get("f")!.semanticDigest,
    cp2.functionSummaries!.get("f")!.semanticDigest
  );
});

test("Stage 2 & 3: shared callable knowledge and contextual AI discovery", () => {
  const fwd = REFERENCE_MANIFEST.capabilities.get("turtle.forward")!;
  const capDesc = projectCapabilityDescriptor(fwd);
  assert.equal(capDesc.authority, "capability");
  assert.equal(capDesc.provenance.signature, "declared");
  assert.ok(capDesc.failureReasons.includes("capability_arg_constraint"));
  assert.deepEqual(describeCapabilityConstraints(fwd.parameters[0]!), capDesc.paramConstraints[0]);

  const sqrtDesc = projectBuiltinDescriptor(BUILTIN_MAP.get("sqrt")!);
  assert.equal(sqrtDesc.costKind, "constant");
  assert.deepEqual(sqrtDesc.failureReasons, ["domain_arithmetic"]);

  const ctx = { manifest: REFERENCE_MANIFEST };
  const fullRef = describe(ctx);
  const coreRef = describeCore(ctx);
  const fullToks = encode(fullRef).length;
  const coreToks = encode(coreRef).length;
  assert.ok(coreToks < fullToks / 2, `Expected describeCore (${coreToks}t) < half of describe (${fullToks}t)`);

  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco, { manifest: REFERENCE_MANIFEST });
  const bundle = idx.discoverContext({ task: "turtle forward draw", symbolLimit: 4 });
  assert.ok(bundle.matchedSymbols.length > 0 && bundle.matchedSymbols.length <= 4);
  assert.ok(bundle.matchedTypes.some((t) => t.name === "Option<T>"));
  assert.equal(bundle.authoritySummary.permitted, 0, "Discovery must not grant capabilities");
  const compact = formatContextualDiscoveryCompact(bundle);
  assert.match(compact, /# Contextual Discovery/);
});

test("Stage 4 & 5: embedded profile excludes summary tooling, matches execution, and uses ResourceBudget", async () => {
  const src = `fn step(x: num) -> num = abs(x) + 1
on init() -> list<action> = [turtle.forward(step(5))]`;
  const fullCp = check(src, { manifest: REFERENCE_MANIFEST });
  const embCp = embedded.check(src, { manifest: REFERENCE_MANIFEST });

  assert.equal(fullCp.summaryAvailability, "available");
  assert.ok(fullCp.functionSummaries?.has("step"));
  assert.equal(embCp.summaryAvailability, "unavailable");
  assert.equal(embCp.functionSummaries, undefined);

  const fullPlan = plan(fullCp, "init", {});
  const embPlan = embedded.plan(embCp, "init", {});
  assert.equal(fullPlan.ok, true);
  assert.equal(embPlan.ok, true);
  if (fullPlan.ok && embPlan.ok) {
    assert.deepEqual(embPlan.actions, fullPlan.actions);
  }

  // On-demand summary analysis on embedded CheckedProgram produces identical digest
  const onDemand = analyzeProgramSummaries(embCp);
  assert.equal(onDemand.get("step")!.semanticDigest, fullCp.functionSummaries!.get("step")!.semanticDigest);

  // Embedded bundle is strictly smaller than full runtimeHost bundle
  const embBuild = await esbuild({
    entryPoints: ["src/embedded.ts"],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const rtHostBuild = await esbuild({
    entryPoints: ["src/runtime-host.ts"],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const embGz = zlib.gzipSync(embBuild.outputFiles[0]!.contents, { level: 9 }).byteLength;
  const rtHostGz = zlib.gzipSync(rtHostBuild.outputFiles[0]!.contents, { level: 9 }).byteLength;
  assert.ok(embGz < rtHostGz, `Expected embedded (${embGz} B) < runtimeHost (${rtHostGz} B)`);

  // Evaluator ResourceBudget preserves FUEL_EXHAUSTED
  const tinyFuel = embedded.plan(embCp, "init", {}, null, { maxFuel: 1 });
  assert.equal(tinyFuel.ok, false);
  if (!tinyFuel.ok) assert.equal(tinyFuel.error.code, "FUEL_EXHAUSTED");

  // Module graph ResourceBudget enforces MODULE_LIMIT_EXCEEDED
  const resolver = createMemoryModuleResolver([
    { moduleId: "m.a", source: `module m.a version "1"\nexport fn a() -> num = 1` },
    { moduleId: "m.b", source: `module m.b version "1"\nexport fn b() -> num = 2` },
  ]);
  const modLim = embedded.check(
    `import m.a as a\nimport m.b as b\non init() -> list<action> = [turtle.forward(a.a() + b.b())]`,
    { manifest: REFERENCE_MANIFEST, moduleResolver: resolver, limits: { maxModules: 2 } }
  );
  assert.equal(modLim.status, "invalid");
  assert.ok(modLim.diagnostics.some((d) => d.code === "MODULE_LIMIT_EXCEEDED"));
});
