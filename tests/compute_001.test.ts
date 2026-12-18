import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { encode as encodeO200k } from "gpt-tokenizer/model/gpt-4o";
import {
  check,
  createMemoryModuleResolver,
  DEFAULT_LIMITS,
  describe,
  patchNode,
  plan,
} from "../src/core/index.js";
import {
  createComputeMemoCache,
  planDeterministicWaves,
  planWithMemo,
  serializeCanonicalValueBounded,
  simulateShuffledWaveSchedule,
} from "../src/compute/index.js";
import { HostGrants, REFERENCE_MANIFEST } from "../src/host/index.js";
import { describeSlice } from "../src/library/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

const ctx = {
  manifest: REFERENCE_MANIFEST,
  libraries: ALL_STD_LIBRARIES,
  limits: DEFAULT_LIMITS,
};

// --- F01: Memoisation Resource Equivalence & Negative Controls ---

test("F01 regression: Lucy's compound list equality counterexample preserves exact serial fuel (48) and maxFuel=47 failure", () => {
  const src = `
fn make(n: num) -> list<num> = range(0, n)
on run(n: num) -> list<action> = [turtle.forward(if make(n) == make(n) { 1 } else { 0 })]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const makeSum = checked.functionSummaries!.get("make")!;
  assert.equal(makeSum.valueReuseEligible, false, "compound list return must not be valueReuseEligible");

  const cache = createComputeMemoCache({ policy: "always" });
  const serial = plan(checked, "run", 10, null);
  const cold = planWithMemo(checked, "run", 10, null, undefined, { cache });
  const warm = planWithMemo(checked, "run", 10, null, undefined, { cache });

  assert.equal(serial.ok, true);
  assert.equal(cold.ok, true);
  assert.equal(warm.ok, true);
  assert.equal(serial.metrics.fuelUsed, 48);
  assert.equal(cold.metrics.fuelUsed, 48);
  assert.equal(warm.metrics.fuelUsed, 48);
  assert.equal(cache.stats().hits, 0);
  assert.ok(cache.stats().skippedIneligible > 0);

  const serial47 = plan(checked, "run", 10, null, { maxFuel: 47 });
  const warm47 = planWithMemo(checked, "run", 10, null, { maxFuel: 47 }, { cache });
  assert.equal(serial47.ok, false);
  assert.equal(warm47.ok, false);
  assert.deepEqual(warm47, serial47);
  if (!warm47.ok) assert.equal(warm47.error.code, "FUEL_EXHAUSTED");
});

test("F01 negative controls: compound argument aliasing, record return/order, nested scalar-over-compound, and PureLibrary version invalidation", () => {
  // 1. Argument aliasing vs distinct equal lists
  const aliasSrc = `
fn eq_lists(a: list<num>, b: list<num>) -> num = if a == b { 1 } else { 0 }
fn run_aliased(n: num) -> num {
  let xs = range(0, n)
  eq_lists(xs, xs)
}
fn run_distinct(n: num) -> num = eq_lists(range(0, n), range(0, n))
on test_alias(n: num) -> list<action> = [turtle.forward(run_aliased(n) + run_distinct(n))]
`;
  const cAlias = check(aliasSrc, ctx);
  assert.equal(cAlias.status, "valid");
  assert.equal(cAlias.functionSummaries!.get("eq_lists")!.valueReuseEligible, false);

  const cache = createComputeMemoCache({ policy: "always" });
  const sAlias = plan(cAlias, "test_alias", 8, null);
  const wAlias1 = planWithMemo(cAlias, "test_alias", 8, null, undefined, { cache });
  const wAlias2 = planWithMemo(cAlias, "test_alias", 8, null, undefined, { cache });
  assert.deepEqual(wAlias1, sAlias);
  assert.deepEqual(wAlias2, sAlias);

  // 2. Record return and traversal order
  const recSrc = `
fn make_rec(x: num) -> { a: num, b: num } = { a: x, b: x + 1 }
fn use_rec(x: num) -> num {
  let r1 = make_rec(x)
  let r2 = { b: x + 1, a: x }
  if r1 == r2 { 1 } else { 0 }
}
on run(x: num) -> list<action> = [turtle.forward(use_rec(x))]
`;
  const cRec = check(recSrc, ctx);
  assert.equal(cRec.status, "valid");
  assert.equal(cRec.functionSummaries!.get("make_rec")!.valueReuseEligible, false);
  assert.equal(cRec.functionSummaries!.get("use_rec")!.valueReuseEligible, true);

  const recCache = createComputeMemoCache({ policy: "always" });
  const sRec = plan(cRec, "run", 5, null);
  const wRec1 = planWithMemo(cRec, "run", 5, null, undefined, { cache: recCache });
  const wRec2 = planWithMemo(cRec, "run", 5, null, undefined, { cache: recCache });
  assert.deepEqual(wRec1, sRec);
  assert.deepEqual(wRec2, sRec);

  // 3. Nested scalar caller invoking uncached compound helper preserves exact fuel & exhaustion
  const nestedSrc = `
fn make(n: num) -> list<num> = range(0, n)
fn check_eq(n: num) -> num = if make(n) == make(n) { 1 } else { 0 }
on run(n: num) -> list<action> = [turtle.forward(check_eq(n) + check_eq(n))]
`;
  const cNested = check(nestedSrc, ctx);
  assert.equal(cNested.status, "valid");
  assert.equal(cNested.functionSummaries!.get("make")!.valueReuseEligible, false);
  assert.equal(cNested.functionSummaries!.get("check_eq")!.valueReuseEligible, true);

  const nestedCache = createComputeMemoCache({ policy: "always" });
  const sNested = plan(cNested, "run", 10, null);
  const wNested1 = planWithMemo(cNested, "run", 10, null, undefined, { cache: nestedCache });
  const wNested2 = planWithMemo(cNested, "run", 10, null, undefined, { cache: nestedCache });
  assert.deepEqual(wNested1, sNested);
  assert.deepEqual(wNested2, sNested);
  assert.ok(nestedCache.stats().hits >= 2);
  if (sNested.ok) {
    const tightNested = planWithMemo(
      cNested,
      "run",
      10,
      null,
      { maxFuel: sNested.metrics.fuelUsed - 1 },
      { cache: nestedCache }
    );
    assert.deepEqual(tightNested, plan(cNested, "run", 10, null, { maxFuel: sNested.metrics.fuelUsed - 1 }));
  }

  // 4. Context / PureLibrary version change invalidates cached results
  const makeLib = (ver: string, mult: number) => ({
    id: "scale",
    version: ver,
    functions: [
      {
        name: "scale.mul",
        library: "scale",
        version: ver,
        summary: "scale",
        params: [{ name: "x", type: { kind: "num" as const } }],
        returnType: { kind: "num" as const },
        cost: { fuel: 2 },
        pure: true as const,
        impl: (args: readonly unknown[]) => (args[0] as number) * mult,
      },
    ],
  });
  const libProg = `fn f(x: num) -> num = scale.mul(x)\non run(x: num) -> list<action> = [turtle.forward(f(x))]`;
  const cLib1 = check(libProg, { ...ctx, libraries: [...ALL_STD_LIBRARIES, makeLib("1.0.0", 2)] });
  const cLib2 = check(libProg, { ...ctx, libraries: [...ALL_STD_LIBRARIES, makeLib("1.0.1", 3)] });
  const libCache = createComputeMemoCache({ policy: "always" });
  const rl1 = planWithMemo(cLib1, "run", 5, null, undefined, { cache: libCache });
  const rl2 = planWithMemo(cLib2, "run", 5, null, undefined, { cache: libCache });
  assert.deepEqual(rl1, plan(cLib1, "run", 5, null));
  assert.deepEqual(rl2, plan(cLib2, "run", 5, null));
  assert.notDeepEqual(rl1, rl2);
});

// --- F02: Contextual Declaration Completeness & Stronger Oracles ---

test("F02 regression: module alias imports, selective imports, callbacks, record updates, depth limits, and unknown targets", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "opt.helper",
      source: `module opt.helper version "1.0.0"
fn internal_step(x: num) -> num = x + 1
export fn keep_pos(x: num) -> num = internal_step(x)`,
    },
    {
      moduleId: "opt.rec",
      source: `module opt.rec version "1.0.0"
export fn update_base(x: num) -> { a: num, b: num } = { a: x, b: x + 2 }`,
    },
  ]);

  // 1. Lucy's exact module alias reproduction
  const aliasSrc = `import opt.helper as h
on run(x: num) -> list<action> = [turtle.forward(h.keep_pos(x))]`;
  const cAlias = check(aliasSrc, { ...ctx, moduleResolver: resolver });
  assert.equal(cAlias.status, "valid");

  const sAlias = describeSlice(cAlias, { targets: ["run"] });
  assert.equal(sAlias.completeness, "complete");
  assert.deepEqual(sAlias.unresolvedTargets, []);
  assert.equal(sAlias.truncated.depthTruncated, false);
  const aliasIds = sAlias.declarations.map((d) => d.id);
  assert.ok(aliasIds.includes("handler:run"));
  assert.ok(aliasIds.includes("opt.helper:keep_pos"));
  assert.ok(aliasIds.includes("opt.helper:internal_step"));

  // 2. Named module callback + RecordUpdateExpr + selective import
  const richSrc = `import opt.helper as h
import opt.rec { update_base }
fn apply_all(xs: list<num>, x: num) -> num {
  let mapped = map(xs, h.keep_pos)
  let base_rec = update_base(x)
  let rec = { ..base_rec, a: len(mapped) }
  rec.a + rec.b
}
on run(x: num) -> list<action> = [turtle.forward(apply_all([1, 2], x))]`;
  const cRich = check(richSrc, { ...ctx, moduleResolver: resolver });
  assert.equal(cRich.status, "valid");
  const sRich = describeSlice(cRich, { targets: ["run"] });
  const richIds = sRich.declarations.map((d) => d.id);
  assert.ok(richIds.includes("opt.helper:keep_pos"), "must include aliased named callback");
  assert.ok(richIds.includes("opt.rec:update_base"), "must include selective import & RecordUpdateExpr dependency");
  assert.ok(richIds.includes("opt.helper:internal_step"), "must include transitive imported helper");
  assert.ok(sRich.callableContracts.some((c) => c.name === "map"), "must include callable contracts");
  assert.ok(sRich.repairContext.patchContract.includes("patchNode(checked, revision, nodeId, replacementSource)"));

  // 3. Depth truncation must report depthTruncated + omittedDeclarations + completeness="truncated"
  const depthSrc = `fn helper(x: num) -> num = x + 1
on run(x: num) -> list<action> = [turtle.forward(helper(x))]`;
  const cDepth = check(depthSrc, ctx);
  const sDepth0 = describeSlice(cDepth, { targets: ["run"], maxDepth: 0 });
  assert.equal(sDepth0.completeness, "truncated");
  assert.equal(sDepth0.truncated.depthTruncated, true);
  assert.ok(sDepth0.truncated.omittedDeclarations >= 1);

  // 4. Unknown target must report unresolvedTargets + completeness="incomplete"
  const sUnknown = describeSlice(cDepth, { targets: ["nonexistent_fn"] });
  assert.equal(sUnknown.completeness, "incomplete");
  assert.deepEqual(sUnknown.unresolvedTargets, ["nonexistent_fn"]);
  assert.equal(sUnknown.declarations.length, 0);
});

test("describeSlice computes exact transitive declaration closure, capability authority, holes, and bounds", () => {
  const src = `
type Shape = Circle { r: num } | Rect { w: num, h: num }

fn helper(x: num) -> num = x * 2
fn area_proxy(s: Shape) -> num = match s {
  Circle { r } => helper(r),
  Rect { w, h } => w * h
}
fn unrelated_fn(z: num) -> num = z + 99

on draw(r: num) -> list<action> = [turtle.forward(area_proxy(Circle { r: r }))]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const restrictedGrants: HostGrants = {
    allowedCapabilities: new Set(["time"]),
    maxActions: 100,
    maxPayloadBytes: 65536,
  };

  const slice = describeSlice(checked, {
    targets: ["draw"],
    grants: restrictedGrants,
    maxDeclarations: 12,
    maxBytes: 4096,
  });

  const names = slice.declarations.map((d) => d.name);
  assert.deepEqual(names.sort(), ["area_proxy", "draw", "helper"]);
  assert.equal(slice.completeness, "complete");

  assert.ok(slice.types.some((t) => t.name === "Shape"), "should include referenced Shape variant");
  assert.equal(slice.capabilities.length, 1);
  assert.equal(slice.capabilities[0]!.capability, "turtle.forward");
  assert.equal(slice.capabilities[0]!.availability, "restricted");
  assert.equal(slice.repairContext.revision, checked.revision);
  assert.equal(slice.budget.compactTextBytes, slice.bytes);
  assert.equal(
    slice.budget.totalPromptBytes,
    slice.budget.compactTextBytes + slice.budget.coreReferenceBytes
  );
  assert.ok(slice.bytes <= 4096);
  assert.equal(slice.truncated.declarationsTruncated, false);
  assert.equal(slice.truncated.bytesTruncated, false);

  const tightDecl = describeSlice(checked, { targets: ["draw"], maxDeclarations: 1 });
  assert.equal(tightDecl.declarations.length, 1);
  assert.equal(tightDecl.completeness, "truncated");
  assert.equal(tightDecl.truncated.declarationsTruncated, true);
  assert.ok(tightDecl.truncated.omittedDeclarations >= 1);

  const tightBytes = describeSlice(checked, { targets: ["draw"], maxBytes: 80 });
  assert.ok(tightBytes.bytes <= 80);
  assert.equal(tightBytes.completeness, "truncated");
  assert.equal(tightBytes.truncated.bytesTruncated, true);
});

test("describeSlice supports typed holes, diagnostic guidance, and revision-bound patchNode", () => {
  const src = `
fn double(x: num) -> num = x + ?missing
on init() -> list<action> = [turtle.forward(double(5))]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "incomplete");

  const slice = describeSlice(checked, { targets: ["double"] });
  assert.equal(slice.holes.length, 1);
  assert.equal(slice.repairContext.holeCount, 1);
  assert.equal(slice.repairContext.revision, checked.revision);

  const holeId = slice.holes[0]!.nodeId;
  const patched = patchNode(checked, checked.revision, holeId, "x");
  assert.equal(patched.ok, true);
  const rechecked = check(patched.source, ctx);
  assert.equal(rechecked.status, "valid");
});

test("Logic R7 12-task declaration-closure oracles verify full required dependencies and positive token reduction", () => {
  const fullRef = describe({ manifest: REFERENCE_MANIFEST });
  const fullTokens = encodeO200k(fullRef).length;

  const r7Programs: ReadonlyArray<{
    id: string;
    target: string;
    requiredDecls: readonly string[];
    requiredCallables: readonly string[];
    src: string;
  }> = [
    {
      id: "T01",
      target: "clamp_step",
      requiredDecls: ["clamp_step"],
      requiredCallables: ["clamp"],
      src: `fn clamp_step(x: num, lo: num, hi: num) -> num = clamp(x, lo, hi)\nfn unused(a: num) -> num = a`,
    },
    {
      id: "T02",
      target: "scaled_even",
      requiredDecls: ["scaled_even", "is_even", "fn_scale"],
      requiredCallables: ["filter", "map"],
      src: `fn is_even(n: num) -> bool = n % 2 == 0\nfn fn_scale(n: num) -> num = n * 2\nfn scaled_even(xs: list<num>) -> list<num> = map(filter(xs, is_even), fn_scale)\nfn dead(n: num) -> num = n`,
    },
    {
      id: "T03",
      target: "sum_pos",
      requiredDecls: ["sum_pos", "pos", "add2"],
      requiredCallables: ["filter", "fold"],
      src: `fn pos(x: num) -> bool = x > 0\nfn add2(a: num, b: num) -> num = a + b\nfn sum_pos(xs: list<num>) -> num = fold(filter(xs, pos), 0, add2)\nfn dead(n: num) -> num = n`,
    },
    {
      id: "T04",
      target: "rect_area",
      requiredDecls: ["rect_area", "nn"],
      requiredCallables: [],
      src: `fn nn(x: num) -> num = if x < 0 { 0 } else { x }\nfn rect_area(w: num, h: num) -> num = nn(w) * nn(h)\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T05",
      target: "safe_head",
      requiredDecls: ["safe_head"],
      requiredCallables: ["len"],
      src: `fn safe_head(xs: list<num>) -> Option<num> = if len(xs) == 0 { None } else { Some(len(xs)) }\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T06",
      target: "run_poly",
      requiredDecls: ["run_poly", "step"],
      requiredCallables: [],
      src: `fn step(n: num) -> list<action> = [turtle.forward(n), turtle.turn(90)]\non run_poly(n: num) -> list<action> = step(n)`,
    },
    {
      id: "T07",
      target: "safe_div",
      requiredDecls: ["safe_div"],
      requiredCallables: [],
      src: `fn safe_div(a: num, b: num) -> Outcome<num> = if b == 0 { Err("div_zero") } else { Ok(a / b) }\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T08",
      target: "inc_counter",
      requiredDecls: ["inc_counter", "clamp_delta"],
      requiredCallables: ["clamp"],
      src: `fn clamp_delta(d: num) -> num = clamp(d, -10, 10)\nfn inc_counter(s: { count: num }, d: num) -> { count: num } = { count: s.count + clamp_delta(d) }\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T09",
      target: "total_notes",
      requiredDecls: ["total_notes"],
      requiredCallables: ["len"],
      src: `fn total_notes(xs: list<num>) -> num = len(xs)\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T10",
      target: "norm_csv",
      requiredDecls: ["norm_csv", "non_empty"],
      requiredCallables: ["filter", "str_len", "text.join", "text.split"],
      src: `fn non_empty(s: text) -> bool = str_len(s) > 0\nfn norm_csv(s: text) -> text = text.join(filter(text.split(s, ","), non_empty), " ")\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T11",
      target: "emit_pair",
      requiredDecls: ["emit_pair"],
      requiredCallables: [],
      src: `on emit_pair(id: text) -> list<action> = [music.note(60, 0, 1/2, 0.8), music.note(64, 1/2, 1/2, 0.8)]`,
    },
    {
      id: "T12",
      target: "total_rect_area",
      requiredDecls: ["total_rect_area", "one_area", "nn", "add2"],
      requiredCallables: ["fold", "map"],
      src: `fn nn(x: num) -> num = if x < 0 { 0 } else { x }\nfn one_area(r: { w: num, h: num }) -> num = nn(r.w) * nn(r.h)\nfn add2(a: num, b: num) -> num = a + b\nfn total_rect_area(rs: list<{ w: num, h: num }>) -> num = fold(map(rs, one_area), 0, add2)\nfn dead(x: num) -> num = x`,
    },
  ];

  for (const t of r7Programs) {
    const checked = check(t.src, ctx);
    assert.equal(checked.status, "valid", `${t.id} should check cleanly`);
    const slice = describeSlice(checked, {
      targets: [t.target],
      includeCoreReference: false,
    });
    assert.equal(slice.completeness, "complete", `${t.id} slice should be complete`);
    const names = slice.declarations.map((d) => d.name);
    for (const reqDecl of t.requiredDecls) {
      assert.ok(names.includes(reqDecl), `${t.id} slice must include ${reqDecl}`);
    }
    const callNames = slice.callableContracts.map((c) => c.name);
    for (const reqCall of t.requiredCallables) {
      assert.ok(callNames.includes(reqCall), `${t.id} slice must include callable contract ${reqCall}`);
    }
    assert.ok(!names.includes("dead") && !names.includes("unused"), `${t.id} slice must exclude dead/unused`);
    const sliceTokens = encodeO200k(slice.compactText).length;
    assert.ok(sliceTokens < fullTokens, `${t.id} slice tokens (${sliceTokens}) < full reference (${fullTokens})`);
  }
});

// --- 2. valueReuseEligible vs cacheEligible ---

test("valueReuseEligible separates scalar value reuse from PROVEN_TOTAL cacheEligible", () => {
  const src = `
fn double_may_fail(x: num) -> num = x * 2
fn constant_total() -> num = 42
fn emits_action(x: num) -> action = turtle.forward(x)

on init(x: num) -> list<action> = [emits_action(double_may_fail(x) + constant_total())]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const dSum = checked.functionSummaries!.get("double_may_fail")!;
  assert.equal(dSum.failureBehavior, "MAY_FAIL");
  assert.equal(dSum.mayFail, true);
  assert.equal(dSum.cacheEligible, false);
  assert.equal(dSum.valueReuseEligible, true);

  const cSum = checked.functionSummaries!.get("constant_total")!;
  assert.equal(cSum.failureBehavior, "PROVEN_TOTAL");
  assert.equal(cSum.cacheEligible, true);
  assert.equal(cSum.valueReuseEligible, true);

  const aSum = checked.functionSummaries!.get("emits_action")!;
  assert.equal(aSum.constructsActions, true);
  assert.equal(aSum.cacheEligible, false);
  assert.equal(aSum.valueReuseEligible, false);
});

// --- 3. Opt-in ComputeMemoCache & Serial Equivalence ---

test("opt-in ComputeMemoCache matches serial plan() across seeded inputs, fuel, allocations, and call depth", () => {
  const src = `
fn leaf(n: num) -> num {
  let a = n * 3 + 1
  let b = a * 2 - 5
  let c = b + n * n
  let d = c * 2 + 7
  d - n
}

fn outer(x: num) -> num = leaf(x) + leaf(x) + leaf(x + 1)

on calc(x: num) -> list<action> = [turtle.forward(outer(x))]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const cacheAlways = createComputeMemoCache({ policy: "always" });
  const cacheAuto = createComputeMemoCache({ policy: "auto", autoMinFuel: 10 });

  for (let i = 0; i < 12; i++) {
    const x = (i % 4) + 1;
    const serial = plan(checked, "calc", x, null);
    const memoAlways = planWithMemo(checked, "calc", x, null, undefined, { cache: cacheAlways });
    const memoAuto = planWithMemo(checked, "calc", x, null, undefined, { cache: cacheAuto });

    assert.deepEqual(memoAlways, serial, `always memo mismatch at i=${i}`);
    assert.deepEqual(memoAuto, serial, `auto memo mismatch at i=${i}`);
  }

  assert.ok(cacheAlways.stats().hits > 0, "always policy should record hits on repeated calls");
  assert.ok(cacheAuto.stats().hits > 0, "auto policy should record hits on non-trivial calls");
});

test("ComputeMemoCache handles ABA reverts, semantic failures, action exclusion, and native module updates", () => {
  const v1Src = `
fn work(x: num) -> num {
  let a = x + 1
  let b = a * 2
  let c = b + 3
  let d = c * 4
  d + 5
}
on run(x: num) -> list<action> = [turtle.forward(work(x))]
`;
  const v2Src = v1Src.replace("d + 5", "d + 10");

  const c1 = check(v1Src, ctx);
  const c2 = check(v2Src, ctx);
  const c1Again = check(v1Src, ctx);

  const cache = createComputeMemoCache({ policy: "always" });
  const r1 = planWithMemo(c1, "run", 3, null, undefined, { cache });
  const r2 = planWithMemo(c2, "run", 3, null, undefined, { cache });
  const hitsBeforeRevert = cache.stats().hits;
  const r1Revert = planWithMemo(c1Again, "run", 3, null, undefined, { cache });

  assert.deepEqual(r1, plan(c1, "run", 3, null));
  assert.deepEqual(r2, plan(c2, "run", 3, null));
  assert.deepEqual(r1Revert, r1);
  assert.equal(cache.stats().hits, hitsBeforeRevert + 1, "ABA revert should safely reuse v1 entry");

  // Semantic failures must never be cached
  const divSrc = `
fn safe_or_boom(x: num) -> num = 100 / x
on run(x: num) -> list<action> = [turtle.forward(safe_or_boom(x))]
`;
  const cDiv = check(divSrc, ctx);
  const failCache = createComputeMemoCache({ policy: "always" });
  const f1 = planWithMemo(cDiv, "run", 0, null, undefined, { cache: failCache });
  const f2 = planWithMemo(cDiv, "run", 0, null, undefined, { cache: failCache });
  assert.equal(f1.ok, false);
  assert.equal(f2.ok, false);
  if (!f1.ok && !f2.ok) {
    assert.equal(f1.error.code, "DIVISION_BY_ZERO");
    assert.equal(f2.error.code, "DIVISION_BY_ZERO");
  }
  assert.equal(failCache.stats().stores, 0, "failed calls must never store into cache");

  // Native module invalidation when imported module body changes
  const modV1 = `module math.helper version "1.0.0"\nexport fn calc(x: num) -> num = x * 3 + 7`;
  const modV2 = `module math.helper version "1.0.1"\nexport fn calc(x: num) -> num = x * 3 + 8`;
  const appSrc = `import math.helper as mh\non run(x: num) -> list<action> = [turtle.forward(mh.calc(x))]`;

  const cMod1 = check(appSrc, {
    ...ctx,
    moduleResolver: createMemoryModuleResolver([{ moduleId: "math.helper", source: modV1 }]),
  });
  const cMod2 = check(appSrc, {
    ...ctx,
    moduleResolver: createMemoryModuleResolver([{ moduleId: "math.helper", source: modV2 }]),
  });
  const modCache = createComputeMemoCache({ policy: "always" });
  const rm1 = planWithMemo(cMod1, "run", 4, null, undefined, { cache: modCache });
  const rm1Cached = planWithMemo(cMod1, "run", 4, null, undefined, { cache: modCache });
  const rm2 = planWithMemo(cMod2, "run", 4, null, undefined, { cache: modCache });

  assert.deepEqual(rm1, plan(cMod1, "run", 4, null));
  assert.deepEqual(rm1Cached, rm1);
  assert.deepEqual(rm2, plan(cMod2, "run", 4, null));
  assert.notDeepEqual(rm1, rm2);
});

test("ComputeMemoCache preserves exact resource guards (fuel, allocations, depth, list/string/nesting, AbortSignal)", () => {
  const src = `
fn deep_work(n: num) -> num {
  let xs = range(0, n)
  len(xs)
}
fn wrap(n: num) -> num = deep_work(n)
on run(n: num) -> list<action> = [turtle.forward(wrap(n))]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const cache = createComputeMemoCache({ policy: "always" });
  const warm = planWithMemo(checked, "run", 5, null, undefined, { cache });
  assert.equal(warm.ok, true);
  if (!warm.ok) return;
  assert.equal(cache.stats().stores, 2, "scalar wrap + deep_work should both be stored");

  const tightFuelLimits = { maxFuel: Math.max(1, warm.metrics.fuelUsed - 1) };
  const serialFuel = plan(checked, "run", 5, null, tightFuelLimits);
  const memoFuel = planWithMemo(checked, "run", 5, null, tightFuelLimits, { cache });
  assert.equal(memoFuel.ok, false);
  assert.deepEqual(memoFuel, serialFuel);

  const tightAllocLimits = { maxAllocations: Math.max(1, warm.metrics.allocationsUsed - 1) };
  const serialAlloc = plan(checked, "run", 5, null, tightAllocLimits);
  const memoAlloc = planWithMemo(checked, "run", 5, null, tightAllocLimits, { cache });
  assert.equal(memoAlloc.ok, false);
  assert.deepEqual(memoAlloc, serialAlloc);

  const tightDepthLimits = { maxCallDepth: 1 };
  const serialDepth = plan(checked, "run", 5, null, tightDepthLimits);
  const memoDepth = planWithMemo(checked, "run", 5, null, tightDepthLimits, { cache });
  assert.equal(memoDepth.ok, false);
  assert.deepEqual(memoDepth, serialDepth);

  const tightListLimits = { maxListLength: 2 };
  const serialList = plan(checked, "run", 5, null, tightListLimits);
  const memoList = planWithMemo(checked, "run", 5, null, tightListLimits, { cache });
  assert.equal(memoList.ok, false);
  assert.deepEqual(memoList, serialList);

  const ac = new AbortController();
  ac.abort();
  const cancelled = planWithMemo(checked, "run", 5, null, undefined, { cache, signal: ac.signal });
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) {
    assert.equal(cancelled.error.code, "CANCELLED");
  }
});

test("ComputeMemoCache bounds LRU entries/bytes, rejects oversized keys/values, and rejects forged programs", () => {
  const bigStr = "a".repeat(200);
  const serFail = serializeCanonicalValueBounded(bigStr, 50);
  assert.equal(serFail.ok, false);

  const src = `
fn f(x: num) -> num = x * x + x
on run(x: num) -> list<action> = [turtle.forward(f(x))]
`;
  const checked = check(src, ctx);
  const smallCache = createComputeMemoCache({ policy: "always", maxEntries: 2, maxRetainedBytes: 4096 });
  planWithMemo(checked, "run", 1, null, undefined, { cache: smallCache });
  planWithMemo(checked, "run", 2, null, undefined, { cache: smallCache });
  planWithMemo(checked, "run", 3, null, undefined, { cache: smallCache });
  assert.ok(smallCache.stats().entryCount <= 2);
  assert.ok(smallCache.stats().evictions >= 1);
  assert.equal(smallCache.stats().estimatedPayloadBytes, smallCache.stats().retainedBytes);

  const forged = { ...checked, revision: "forged-rev" };
  const res = planWithMemo(forged, "run", 1, null, undefined, { cache: smallCache });
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.error.code, "UNVERIFIED_PROGRAM");
});

// --- 4. Deterministic Wave Schedule Contract ---

test("planDeterministicWaves rejects invalid graphs, splits non-parallel tasks, and 50-seed shuffle preserves results and error precedence", () => {
  const dup = planDeterministicWaves([
    { id: "a", dependencies: [] },
    { id: "a", dependencies: [] },
  ]);
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.code, "DUPLICATE_TASK_ID");

  const missing = planDeterministicWaves([{ id: "a", dependencies: ["z"] }]);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "MISSING_DEPENDENCY");

  const cyc = planDeterministicWaves([
    { id: "a", dependencies: ["b"] },
    { id: "b", dependencies: ["a"] },
  ]);
  assert.equal(cyc.ok, false);
  if (!cyc.ok) assert.equal(cyc.code, "CYCLIC_DEPENDENCY");

  const diamond = [
    { id: "root", dependencies: [] as string[], payload: 2 },
    { id: "b_branch", dependencies: ["root"], payload: 3 },
    { id: "a_branch", dependencies: ["root"], payload: 5 },
    { id: "join", dependencies: ["a_branch", "b_branch"], payload: 10 },
  ];

  const baseline = simulateShuffledWaveSchedule<number, number>(
    diamond,
    (task, deps) => {
      const base = task.dependencies.reduce((acc, d) => acc + (deps.get(d) ?? 0), 0);
      return { ok: true, value: base + (task.payload ?? 0) };
    },
    1
  );
  assert.equal(baseline.ok, true);
  if (!baseline.ok) return;

  for (let seed = 1; seed <= 50; seed++) {
    const sim = simulateShuffledWaveSchedule<number, number>(
      diamond,
      (task, deps) => {
        const base = task.dependencies.reduce((acc, d) => acc + (deps.get(d) ?? 0), 0);
        return { ok: true, value: base + (task.payload ?? 0) };
      },
      seed
    );
    assert.equal(sim.ok, true);
    if (sim.ok) {
      assert.deepEqual([...sim.canonicalResults.entries()], [...baseline.canonicalResults.entries()]);
    }
  }

  for (let seed = 1; seed <= 20; seed++) {
    const simErr = simulateShuffledWaveSchedule<number, number>(
      diamond,
      (task) => {
        if (task.id === "a_branch") return { ok: false, code: "ERR_A", message: "a failed" };
        if (task.id === "b_branch") return { ok: false, code: "ERR_B", message: "b failed" };
        return { ok: true, value: 1 };
      },
      seed
    );
    assert.equal(simErr.ok, false);
    if (!simErr.ok) {
      assert.equal(simErr.failedTaskId, "a_branch");
      assert.equal(simErr.code, "ERR_A");
    }
  }
});

// --- 5. Embedded Isolation, Purity & Zero Runtime Dependencies ---

test("compute tooling and slice stay excluded from embedded/runtime, pure, and zero runtime deps", () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as {
    dependencies?: unknown;
  };
  assert.equal(pkg.dependencies, undefined);

  const embeddedSrc = fs.readFileSync(path.resolve("src/embedded.ts"), "utf8");
  const runtimeSrc = fs.readFileSync(path.resolve("src/runtime.ts"), "utf8");
  assert.ok(!embeddedSrc.includes("compute"), "embedded.ts must not import compute");
  assert.ok(!embeddedSrc.includes("slice"), "embedded.ts must not import slice");
  assert.ok(!runtimeSrc.includes("compute"), "runtime.ts must not import compute");

  for (const rel of ["src/compute/memo.ts", "src/compute/schedule.ts", "src/compute/index.ts", "src/library/slice.ts"]) {
    const content = fs.readFileSync(path.resolve(rel), "utf8");
    assert.ok(!content.includes("node:"), `${rel} must not import node:*`);
    assert.ok(!/\beval\s*\(/.test(content), `${rel} must not use eval()`);
    assert.ok(!/\bnew Function\b/.test(content), `${rel} must not use new Function`);
  }
});
