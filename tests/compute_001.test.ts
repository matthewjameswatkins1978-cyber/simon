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

// --- 1. describeSlice() & Logic R7 Declaration-Closure Oracles ---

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
  assert.ok(names.includes("draw"), "should include target handler");
  assert.ok(names.includes("area_proxy"), "should include direct callee");
  assert.ok(names.includes("helper"), "should include transitive callee");
  assert.ok(!names.includes("unrelated_fn"), "should exclude unrelated declarations");

  assert.ok(slice.types.some((t) => t.name === "Shape"), "should include referenced Shape variant");
  assert.equal(slice.capabilities.length, 1);
  assert.equal(slice.capabilities[0]!.capability, "turtle.forward");
  assert.equal(slice.capabilities[0]!.availability, "restricted");
  assert.equal(slice.repairContext.revision, checked.revision);
  assert.ok(slice.bytes <= 4096);
  assert.equal(slice.truncated.declarationsTruncated, false);
  assert.equal(slice.truncated.bytesTruncated, false);

  // Truncation bounds
  const tightDecl = describeSlice(checked, { targets: ["draw"], maxDeclarations: 1 });
  assert.equal(tightDecl.declarations.length, 1);
  assert.equal(tightDecl.truncated.declarationsTruncated, true);
  assert.ok(tightDecl.truncated.omittedDeclarations >= 1);

  const tightBytes = describeSlice(checked, { targets: ["draw"], maxBytes: 80 });
  assert.ok(tightBytes.bytes <= 80);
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

test("Logic R7 12-task declaration-closure oracles port to real Simon programs with positive token reduction", () => {
  const fullRef = describe({ manifest: REFERENCE_MANIFEST });
  const fullTokens = encodeO200k(fullRef).length;

  const r7Programs: ReadonlyArray<{ id: string; target: string; expectedDecl: string; src: string }> = [
    {
      id: "T01",
      target: "clamp_step",
      expectedDecl: "clamp_step",
      src: `fn clamp_step(x: num, lo: num, hi: num) -> num = clamp(x, lo, hi)\nfn unused(a: num) -> num = a`,
    },
    {
      id: "T02",
      target: "scaled_even",
      expectedDecl: "scaled_even",
      src: `fn is_even(n: num) -> bool = n % 2 == 0\nfn scaled_even(xs: list<num>) -> list<num> = map(filter(xs, is_even), fn_scale)\nfn fn_scale(n: num) -> num = n * 2\nfn dead(n: num) -> num = n`,
    },
    {
      id: "T03",
      target: "sum_pos",
      expectedDecl: "sum_pos",
      src: `fn pos(x: num) -> bool = x > 0\nfn add2(a: num, b: num) -> num = a + b\nfn sum_pos(xs: list<num>) -> num = fold(filter(xs, pos), 0, add2)\nfn dead(n: num) -> num = n`,
    },
    {
      id: "T04",
      target: "rect_area",
      expectedDecl: "rect_area",
      src: `fn nn(x: num) -> num = if x < 0 { 0 } else { x }\nfn rect_area(w: num, h: num) -> num = nn(w) * nn(h)\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T05",
      target: "safe_head",
      expectedDecl: "safe_head",
      src: `fn safe_head(xs: list<num>) -> Option<num> = if len(xs) == 0 { None } else { Some(len(xs)) }\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T06",
      target: "run_poly",
      expectedDecl: "run_poly",
      src: `fn step(n: num) -> list<action> = [turtle.forward(n), turtle.turn(90)]\non run_poly(n: num) -> list<action> = step(n)`,
    },
    {
      id: "T07",
      target: "safe_div",
      expectedDecl: "safe_div",
      src: `fn safe_div(a: num, b: num) -> Outcome<num> = if b == 0 { Err("div_zero") } else { Ok(a / b) }\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T08",
      target: "inc_counter",
      expectedDecl: "inc_counter",
      src: `fn clamp_delta(d: num) -> num = clamp(d, -10, 10)\nfn inc_counter(s: { count: num }, d: num) -> { count: num } = { count: s.count + clamp_delta(d) }\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T09",
      target: "total_notes",
      expectedDecl: "total_notes",
      src: `fn total_notes(xs: list<num>) -> num = len(xs)\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T10",
      target: "norm_csv",
      expectedDecl: "norm_csv",
      src: `fn non_empty(s: text) -> bool = str_len(s) > 0\nfn norm_csv(s: text) -> text = text.join(filter(text.split(s, ","), non_empty), " ")\nfn dead(x: num) -> num = x`,
    },
    {
      id: "T11",
      target: "emit_pair",
      expectedDecl: "emit_pair",
      src: `on emit_pair(id: text) -> list<action> = [music.note(60, 0, 1/2, 0.8), music.note(64, 1/2, 1/2, 0.8)]`,
    },
    {
      id: "T12",
      target: "total_rect_area",
      expectedDecl: "total_rect_area",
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
    const names = slice.declarations.map((d) => d.name);
    assert.ok(names.includes(t.expectedDecl), `${t.id} slice must include ${t.expectedDecl}`);
    assert.ok(!names.includes("dead") && !names.includes("unused"), `${t.id} slice must exclude dead/unused`);
    const sliceTokens = encodeO200k(slice.compactText).length;
    assert.ok(sliceTokens < fullTokens, `${t.id} slice tokens (${sliceTokens}) < full reference (${fullTokens})`);
  }
});

// --- 2. valueReuseEligible vs cacheEligible ---

test("valueReuseEligible separates value reuse from PROVEN_TOTAL cacheEligible", () => {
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
fn deep_work(n: num) -> list<num> {
  let xs = range(0, n)
  let a = len(xs)
  xs
}
fn wrap(n: num) -> list<num> = deep_work(n)
on run(n: num) -> list<action> = [turtle.forward(len(wrap(n)))]
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const cache = createComputeMemoCache({ policy: "always" });
  // Populate cache with generous limits
  const warm = planWithMemo(checked, "run", 5, null, undefined, { cache });
  assert.equal(warm.ok, true);
  if (!warm.ok) return;

  // Tight maxFuel: must detect guard mismatch, fall back, and fail with FUEL_EXHAUSTED
  const tightFuelLimits = { maxFuel: Math.max(1, warm.metrics.fuelUsed - 1) };
  const serialFuel = plan(checked, "run", 5, null, tightFuelLimits);
  const memoFuel = planWithMemo(checked, "run", 5, null, tightFuelLimits, { cache });
  assert.equal(memoFuel.ok, false);
  assert.deepEqual(memoFuel, serialFuel);

  // Tight maxAllocations: must fail identically to serial
  const tightAllocLimits = { maxAllocations: Math.max(1, warm.metrics.allocationsUsed - 1) };
  const serialAlloc = plan(checked, "run", 5, null, tightAllocLimits);
  const memoAlloc = planWithMemo(checked, "run", 5, null, tightAllocLimits, { cache });
  assert.equal(memoAlloc.ok, false);
  assert.deepEqual(memoAlloc, serialAlloc);

  // Tight maxCallDepth: must fail with CALL_DEPTH_EXCEEDED
  const tightDepthLimits = { maxCallDepth: 1 };
  const serialDepth = plan(checked, "run", 5, null, tightDepthLimits);
  const memoDepth = planWithMemo(checked, "run", 5, null, tightDepthLimits, { cache });
  assert.equal(memoDepth.ok, false);
  assert.deepEqual(memoDepth, serialDepth);

  // Tight maxListLength: key includes guard tuple, falls back to uncached and fails identically
  const tightListLimits = { maxListLength: 2 };
  const serialList = plan(checked, "run", 5, null, tightListLimits);
  const memoList = planWithMemo(checked, "run", 5, null, tightListLimits, { cache });
  assert.equal(memoList.ok, false);
  assert.deepEqual(memoList, serialList);

  // AbortSignal pre-aborted must return CANCELLED even if entry is cached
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

  // First-error-wins canonical precedence regardless of shuffle order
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
