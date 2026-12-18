import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalTypeId,
  check,
  createMemoryModuleResolver,
  DEFAULT_LIMITS,
  inspect,
  isAssignable,
  isOptionType,
  isOutcomeType,
  plan,
  ResourceBudget,
  typeList,
  typeRecord,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeVariant,
  variantFamilyId,
} from "../src/core/index.js";
import { snapshotPlainValue, DataBoundaryError } from "../src/core/data.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { createSessionManager } from "../src/repl/index.js";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("Stage 1: ResourceBudget validates limits, charges before work, and stays sticky on exhaustion", () => {
  for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => new ResourceBudget("test", { work: bad }), RangeError);
  }
  const zero = new ResourceBudget("zero", { work: 0 });
  const zRes = zero.charge("work", 1);
  assert.equal(zRes.ok, false);
  assert.equal(zero.isExhausted, true);

  const b = new ResourceBudget("test", { work: 5, bytes: 100 });
  assert.equal(b.charge("work", 3).ok, true);
  assert.equal(b.charge("bytes", 60).ok, true);
  const over = b.charge("work", 3);
  assert.equal(over.ok, false);
  if (!over.ok) {
    assert.equal(over.category, "work");
    assert.equal(over.used, 6);
    assert.equal(over.limit, 5);
  }
  // Subsequent charges remain rejected once exhausted
  assert.equal(b.charge("bytes", 1).ok, false);
  assert.equal(b.snapshot().exhausted, true);
});

test("Stage 2: REPL maxHistory=0 and maxHistory=1 preserve committed revision and dependency identity", () => {
  const resolver = createMemoryModuleResolver([
    { moduleId: "math.helper", source: `module math.helper version "1"\nexport fn inc(x: num) -> num = x + 1` },
  ]);
  const mgr0 = createSessionManager({ limits: { maxHistory: 0 }, moduleResolver: resolver });
  const o0 = mgr0.handle({ requestId: "o0", operation: "open" });
  assert.equal(o0.status, "ok");

  const d0 = mgr0.handle({
    requestId: "d0",
    sessionId: o0.sessionId,
    expectedRevision: o0.revision,
    operation: "define",
    arguments: { source: `import math.helper as mh\nfn f(x: num) -> num = mh.inc(x)\non init() -> list<action> = [turtle.forward(f(5))]` },
  });
  assert.equal(d0.status, "ok");
  assert.equal(d0.canUndo, false);

  const exp0 = mgr0.handle({ requestId: "e0", sessionId: o0.sessionId, operation: "export" });
  assert.equal(exp0.status, "ok");
  assert.match(exp0.exportedSource ?? "", /import math\.helper/);

  const ev0 = mgr0.handle({
    requestId: "v0",
    sessionId: o0.sessionId,
    expectedRevision: d0.revision,
    operation: "eval",
    arguments: { expr: "f(9)" },
  });
  assert.equal(ev0.status, "ok");

  const u0 = mgr0.handle({
    requestId: "u0",
    sessionId: o0.sessionId,
    expectedRevision: d0.revision,
    operation: "undo",
  });
  assert.equal(u0.status, "validation_error");

  // maxHistory = 1 boundary
  const mgr1 = createSessionManager({ limits: { maxHistory: 1 } });
  const o1 = mgr1.handle({ requestId: "o1", operation: "open" });
  assert.equal(o1.status, "ok");
  const d1 = mgr1.handle({
    requestId: "d1",
    sessionId: o1.sessionId,
    expectedRevision: o1.revision,
    operation: "define",
    arguments: { source: "fn g() -> num = 42" },
  });
  assert.equal(d1.status, "ok");
  assert.equal(d1.canUndo, false);
  const e1 = mgr1.handle({ requestId: "e1", sessionId: o1.sessionId, operation: "export" });
  assert.equal(e1.status, "ok");
  assert.match(e1.exportedSource ?? "", /fn g\(\) -> num = 42/);
});

test("Stage 3: Canonical TypeId prevents same-named cross-module collisions and checks boundary typeId", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "mod.a",
      source: `module mod.a version "1"
export type Box = | Wrap { v: num }
export fn make_a(v: num) -> Box = Wrap { v: v }`,
    },
    {
      moduleId: "mod.b",
      source: `module mod.b version "1"
export type Box = | Wrap { v: num }
export fn read_b(b: Box) -> num = match b { Wrap { v } => v }`,
    },
  ]);
  const badCross = check(
    `import mod.a as a
import mod.b as b
on init() -> list<action> = [turtle.forward(b.read_b(a.make_a(5)))]`,
    { manifest: REFERENCE_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(badCross.status, "invalid");
  assert.ok(badCross.diagnostics.some((d) => d.code === "TYPE_MISMATCH"));

  // Structural TypeId checks
  const tA = typeVariant("mod.a", "Box", [{ tag: "Wrap", fields: [{ name: "v", type: TYPE_NUM }] }]);
  const tB = typeVariant("mod.b", "Box", [{ tag: "Wrap", fields: [{ name: "v", type: TYPE_NUM }] }]);
  assert.notEqual(canonicalTypeId(tA), canonicalTypeId(tB));
  assert.equal(isAssignable(tA, tB), false);

  const optNum = typeVariant("<builtin>", "Option", [{ tag: "Some", fields: [{ name: "value", type: TYPE_NUM }] }, { tag: "None", fields: [] }], [TYPE_NUM], "Option");
  const fakeOpt = typeVariant("user.mod", "Option", [{ tag: "Some", fields: [{ name: "value", type: TYPE_NUM }] }], [TYPE_NUM]);
  assert.equal(isOptionType(optNum), true);
  assert.equal(isOptionType(fakeOpt), false);
  assert.equal(isOutcomeType(optNum), false);
  assert.equal(canonicalTypeId(typeRecord({ b: TYPE_BOOL, a: typeList(TYPE_TEXT) })), "{a:list<text>,b:bool}");

  // Boundary rejects forged mismatched typeId
  const vType = tA as Extract<typeof tA, { kind: "variant" }>;
  assert.throws(
    () =>
      snapshotPlainValue(
        { __simon: "variant", type: "Box", typeId: variantFamilyId(tB as Extract<typeof tB, { kind: "variant" }>), tag: "Wrap", fields: { v: 1 } },
        vType,
        { bytes: 0, maxBytes: 4096, errorCode: "PAYLOAD_TOO_LARGE" },
        "input",
        { freeze: true, maxDepth: 16 }
      ),
    DataBoundaryError
  );
});

test("Stage 4 & 5: FunctionSummary & semanticDigest reflect purity, costs, failures, and dependency invalidation", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "lib.core",
      source: `module lib.core version "1"
export fn add1(x: num) -> num = x + 1
export fn safe_div(a: num, b: num) -> num = a / b`,
    },
  ]);
  const baseSrc = `import lib.core as lc
// comment does not change semanticDigest
fn total_abs(x: num) -> num = abs(x)
fn pure_fn(x: num) -> num = lc.add1(x)
fn list_fn(xs: list<num>) -> list<num> = map(xs, pure_fn)
fn div_fn(a: num, b: num) -> num = lc.safe_div(a, b)
fn act_fn(d: num) -> action = turtle.forward(d)
on init() -> list<action> = [act_fn(total_abs(pure_fn(1)))]`;

  const c1 = check(baseSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(c1.status, "valid");
  const s1 = c1.functionSummaries!;
  const tSum = s1.get("total_abs")!;
  assert.equal(tSum.pure, true);
  assert.equal(tSum.failureBehavior, "PROVEN_TOTAL");
  assert.equal(tSum.mayFail, false);
  assert.equal(tSum.costBound, "CONSERVATIVE");
  assert.equal(tSum.cacheEligible, true);
  assert.equal(tSum.parallelEligible, true);

  const pSum = s1.get("pure_fn")!;
  assert.equal(pSum.pure, true);
  assert.equal(pSum.constructsActions, false);
  assert.equal(pSum.failureBehavior, "MAY_FAIL");
  assert.equal(pSum.mayFail, true);
  assert.equal(pSum.costBound, "CONSERVATIVE");
  assert.equal(pSum.cacheEligible, false);
  assert.equal(pSum.parallelEligible, false);
  assert.deepEqual(pSum.directDependencies, ["lib.core:add1"]);

  const lSum = s1.get("list_fn")!;
  assert.equal(lSum.costBound, "UNKNOWN");

  const dSum = s1.get("div_fn")!;
  assert.equal(dSum.mayFail, true);
  assert.ok(dSum.failureReasons.includes("dependency_failure"));
  assert.equal(dSum.cacheEligible, false);

  const aSum = s1.get("act_fn")!;
  assert.equal(aSum.pure, false);
  assert.equal(aSum.constructsActions, true);
  assert.deepEqual(aSum.capabilities, ["turtle.forward"]);
  assert.equal(aSum.parallelEligible, false);

  // Comment-only change preserves semanticDigest
  const c2 = check(baseSrc.replace("comment does not change semanticDigest", "different comment"), {
    manifest: REFERENCE_MANIFEST,
    moduleResolver: resolver,
  });
  assert.equal(c2.functionSummaries!.get("pure_fn")!.semanticDigest, pSum.semanticDigest);

  // Upstream dependency semantic change invalidates downstream semanticDigest
  const resolver2 = createMemoryModuleResolver([
    {
      moduleId: "lib.core",
      source: `module lib.core version "1"
export fn add1(x: num) -> num = x + 2
export fn safe_div(a: num, b: num) -> num = a / b`,
    },
  ]);
  const c3 = check(baseSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver2 });
  assert.notEqual(c3.functionSummaries!.get("pure_fn")!.semanticDigest, pSum.semanticDigest);

  // inspect(summary) exposes functionSummaries
  const summaryView = inspect(c1, { kind: "summary" }) as { functionSummaries?: unknown[] };
  assert.ok(Array.isArray(summaryView.functionSummaries) && summaryView.functionSummaries.length === 5);
});

test("Stage 6: Seeded adversarial diamond graphs, provenance bounds, pattern budgets, and default capability restrictions", () => {
  for (let seed = 100; seed < 110; seed++) {
    const rng = mulberry32(seed);
    const k = 4 + Math.floor(rng() * 4);
    const mods: { moduleId: string; source: string }[] = [
      {
        moduleId: "d.leaf",
        source: `module d.leaf version "1"
export fn ping() -> action = turtle.forward(1)`,
      },
    ];
    const layerImports: string[] = [];
    for (let i = 0; i < k; i++) {
      const mName = `d.mid${i}`;
      mods.push({
        moduleId: mName,
        source: `module ${mName} version "1"
import d.leaf as leaf
export fn step_${i}() -> list<action> = [leaf.ping(), leaf.ping()]`,
      });
      layerImports.push(`import ${mName} as m${i}`);
    }
    const rootCalls = Array.from({ length: k }, (_, i) => `m${i}.step_${i}()`).join(", ");
    const rootSrc = `${layerImports.join("\n")}
on init() -> list<action> = flatten([${rootCalls}])`;
    const cp = check(rootSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: createMemoryModuleResolver(mods) });
    assert.equal(cp.status, "valid", `Seed ${seed} failed check`);
    const p = plan(cp, "init", {});
    assert.equal(p.ok, true, `Seed ${seed} failed plan`);
    if (p.ok) {
      assert.equal(p.actions.length, k * 2, `Seed ${seed} action count mismatch`);
    }
    // Provenance spans in leaf must remain deduplicated (1 distinct call site in d.leaf)
    const leafCapSpans = cp.linkedModules!.get("d.leaf")!.requiredCapabilities[0]!.spans.length;
    assert.equal(leafCapSpans, 1, `Seed ${seed} provenance amplification detected`);
  }

  // Transitive default capability restriction
  const badDefault = check(
    `fn helper() -> action = turtle.forward(1)
fn bad(a: action = helper()) -> action = a
on init() -> list<action> = [bad()]`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(badDefault.status, "invalid");
  assert.ok(badDefault.diagnostics.some((d) => d.code === "DEFAULT_VALUE_EFFECT_FORBIDDEN"));

  // Pattern analysis budget exhaustion
  const patEx = check(
    `type R = { a: bool, b: bool, c: bool, d: bool }
fn f(r: R) -> num = match r { { a: true, b: true } => 1, _ => 2 }
on init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST, limits: { ...DEFAULT_LIMITS, maxPatternWork: 1 } }
  );
  assert.equal(patEx.status, "invalid");
  assert.ok(patEx.diagnostics.some((d) => d.code === "MATCH_ANALYSIS_LIMIT"));
});
