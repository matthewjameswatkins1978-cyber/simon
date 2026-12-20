import assert from "node:assert/strict";
import test from "node:test";
import {
  check,
  createMemoryModuleResolver,
  DEFAULT_LIMITS,
  plan,
  PureLibrary,
  TYPE_NUM,
} from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";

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

test("F01 regression: arithmetic overflow is MAY_FAIL, not cacheEligible, and never unproven EXACT", () => {
  const src = `fn f(x: num) -> num = x * x
on init() -> list<action> = [turtle.forward(f(1e200))]`;
  const cp = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(cp.status, "valid");
  const sum = cp.functionSummaries!.get("f")!;
  assert.equal(sum.analysisStatus, "complete");
  assert.equal(sum.failureBehavior, "MAY_FAIL");
  assert.equal(sum.mayFail, true);
  assert.ok(sum.failureReasons.includes("numeric_overflow"));
  assert.equal(sum.cacheEligible, false);
  assert.equal(sum.parallelEligible, false);
  assert.notEqual(sum.costBound, "EXACT");

  const p = plan(cp, "init", {});
  assert.equal(p.ok, false);
  if (!p.ok) assert.equal(p.error.code, "NON_FINITE_NUMBER");
});

test("F02 regression: record destructuring patterns produce distinct semanticDigests", () => {
  const srcA = `fn f(r: { a: num, b: num }) -> num {
  let { a: x } = r
  x
}
on init() -> list<action> = [turtle.forward(f({ a: 1, b: 2 }))]`;
  const srcB = `fn f(r: { a: num, b: num }) -> num {
  let { b: x } = r
  x
}
on init() -> list<action> = [turtle.forward(f({ a: 1, b: 2 }))]`;

  const ca = check(srcA, { manifest: REFERENCE_MANIFEST });
  const cb = check(srcB, { manifest: REFERENCE_MANIFEST });
  assert.equal(ca.status, "valid");
  assert.equal(cb.status, "valid");

  const pa = plan(ca, "init", {});
  const pb = plan(cb, "init", {});
  assert.equal(pa.ok, true);
  assert.equal(pb.ok, true);
  if (pa.ok && pb.ok) {
    assert.equal(pa.actions[0]!.args[0], 1);
    assert.equal(pb.actions[0]!.args[0], 2);
  }
  assert.notEqual(
    ca.functionSummaries!.get("f")!.semanticDigest,
    cb.functionSummaries!.get("f")!.semanticDigest
  );
});

test("Stage 5 (1-3): numeric safety, direct vs piped equivalence, ranges, timed segments, sequence alloc", () => {
  const src = `fn sq(x: num) -> num = sqrt(x)
fn sq_pipe(x: num) -> num = x |> sqrt()
fn rng(n: num) -> list<num> = 0..n
fn rng_pipe(n: num) -> list<num> = 0 |> range(n)
fn seg(x: num) -> { value: num, duration: { n: num, d: num } } = x @ 1/4r
fn seg_call(x: num) -> { value: num, duration: { n: num, d: num } } = hold(x, 1/4r)
fn rep(n: num, v: num) -> list<num> = repeat(n, v)
fn join_txt(a: text, b: text) -> text = a ++ b
fn total_id(x: num) -> num = abs(x)
on init() -> list<action> { [] }`;

  const cp = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(cp.status, "valid");
  const s = cp.functionSummaries!;

  // Direct vs piped builtin equivalence
  assert.equal(s.get("sq")!.failureBehavior, "MAY_FAIL");
  assert.equal(s.get("sq_pipe")!.failureBehavior, "MAY_FAIL");
  assert.ok(s.get("sq")!.failureReasons.includes("domain_arithmetic"));
  assert.ok(s.get("sq_pipe")!.failureReasons.includes("domain_arithmetic"));

  // Ranges, timed segments, and sequence allocation report UNKNOWN cost & MAY_FAIL
  for (const fnName of ["rng", "rng_pipe", "seg", "seg_call", "rep", "join_txt"]) {
    const sum = s.get(fnName)!;
    assert.equal(sum.costBound, "UNKNOWN", `${fnName} must have UNKNOWN costBound`);
    assert.equal(sum.hasTrustworthyCostInfo, false);
    assert.equal(sum.mayFail, true, `${fnName} must be MAY_FAIL`);
  }

  // Proven total constant-work builtin
  const tid = s.get("total_id")!;
  assert.equal(tid.failureBehavior, "PROVEN_TOTAL");
  assert.equal(tid.costBound, "CONSERVATIVE");
  assert.equal(tid.cacheEligible, true);
  assert.equal(tid.parallelEligible, true);
});

test("Stage 5 (4-9): nested destructuring, match patterns, variant types, pure libs, transitive deps, comments", () => {
  // 4. Nested destructuring
  const n1 = check(`fn f(r: { p: { x: num, y: num } }) -> num { let { p: { x: v } } = r\nv }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const n2 = check(`fn f(r: { p: { x: num, y: num } }) -> num { let { p: { y: v } } = r\nv }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.notEqual(n1.functionSummaries!.get("f")!.semanticDigest, n2.functionSummaries!.get("f")!.semanticDigest);

  // 5. Match pattern changes
  const m1 = check(`type K = | A { v: num } | B { v: num }\nfn f(k: K) -> num = match k { A { v } => 1, B { v } => 2 }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const m2 = check(`type K = | A { v: num } | B { v: num }\nfn f(k: K) -> num = match k { A { v } => 2, B { v } => 1 }\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.notEqual(m1.functionSummaries!.get("f")!.semanticDigest, m2.functionSummaries!.get("f")!.semanticDigest);

  // 6. Variant type-definition changes affect semanticDigest
  const t1 = check(`type S = | On { x: num } | Off\nfn f(s: S) -> S = s\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const t2 = check(`type S = | On { x: num, y: bool } | Off\nfn f(s: S) -> S = s\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.notEqual(t1.functionSummaries!.get("f")!.semanticDigest, t2.functionSummaries!.get("f")!.semanticDigest);

  // 7. Pure-library version changes & untrusted identity
  const mkLib = (version: string): PureLibrary => ({
    id: "ext.math",
    version,
    functions: [
      {
        name: "ext.bump",
        library: "ext.math",
        version,
        params: [{ name: "x", type: TYPE_NUM }],
        returnType: TYPE_NUM,
        summary: "Add 1",
        impl: ([x]) => (x as number) + 1,
      },
    ],
  });
  const pl1 = check(`fn f(x: num) -> num = ext.bump(x)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST, libraries: [mkLib("1.0.0")] });
  const pl2 = check(`fn f(x: num) -> num = ext.bump(x)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST, libraries: [mkLib("1.0.1")] });
  const ps1 = pl1.functionSummaries!.get("f")!;
  const ps2 = pl2.functionSummaries!.get("f")!;
  assert.equal(ps1.failureBehavior, "UNKNOWN");
  assert.equal(ps1.costBound, "UNKNOWN");
  assert.equal(ps1.hasTrustworthyDependencyIdentity, false);
  assert.equal(ps1.cacheEligible, false);
  assert.notEqual(ps1.semanticDigest, ps2.semanticDigest);

  // 8 & 9. Transitive dependency changes vs comment/whitespace invariance
  const rA = createMemoryModuleResolver([{ moduleId: "m.a", source: `module m.a version "1"\nexport fn g(x: num) -> num = abs(x)` }]);
  const rB = createMemoryModuleResolver([{ moduleId: "m.a", source: `module m.a version "1"\nexport fn g(x: num) -> num = x + 1` }]);
  const cA = check(`import m.a as a\n// c1\nfn h(x: num) -> num = a.g(x)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST, moduleResolver: rA });
  const cA_ws = check(`import m.a as a\n// c2\n   fn h(x: num) -> num =   a.g(x)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST, moduleResolver: rA });
  const cB = check(`import m.a as a\nfn h(x: num) -> num = a.g(x)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST, moduleResolver: rB });
  assert.equal(cA.functionSummaries!.get("h")!.semanticDigest, cA_ws.functionSummaries!.get("h")!.semanticDigest);
  assert.notEqual(cA.functionSummaries!.get("h")!.semanticDigest, cB.functionSummaries!.get("h")!.semanticDigest);
});

test("Stage 5 (10-12): budget exhaustion, action-producing dep exclusion, invalid program non-authority", () => {
  // 10. Analysis resource exhaustion (work and bytes)
  const exWork = check(`fn f(x: num) -> num = abs(x)\non init() -> list<action> { [] }`, {
    manifest: REFERENCE_MANIFEST,
    limits: { ...DEFAULT_LIMITS, maxSummaryWork: 2 },
  });
  const sw = exWork.functionSummaries!.get("f")!;
  assert.equal(sw.analysisStatus, "budget_exhausted");
  assert.equal(sw.failureBehavior, "UNKNOWN");
  assert.equal(sw.costBound, "UNKNOWN");
  assert.equal(sw.cacheEligible, false);
  assert.equal(sw.parallelEligible, false);
  assert.equal(sw.semanticDigest, null);

  const exBytes = check(`fn f(x: num) -> num = abs(x)\non init() -> list<action> { [] }`, {
    manifest: REFERENCE_MANIFEST,
    limits: { ...DEFAULT_LIMITS, maxSummaryBytes: 10 },
  });
  const sb = exBytes.functionSummaries!.get("f")!;
  assert.equal(sb.analysisStatus, "budget_exhausted");
  assert.equal(sb.cacheEligible, false);
  assert.equal(sb.semanticDigest, null);

  // 11. Action-producing dependency exclusion
  const actDep = check(
    `fn step(x: num) -> action = turtle.forward(x)
fn wrap(x: num) -> action = step(x)
on init() -> list<action> = [wrap(10)]`,
    { manifest: REFERENCE_MANIFEST }
  );
  const ws = actDep.functionSummaries!.get("wrap")!;
  assert.equal(ws.pure, false);
  assert.equal(ws.constructsActions, true);
  assert.equal(ws.cacheEligible, false);
  assert.equal(ws.parallelEligible, false);
  assert.deepEqual(ws.capabilities, ["turtle.forward"]);

  // 12. Invalid or incomplete program never produces optimization-authoritative summary
  const inv = check(`fn f(x: num) -> num = abs(?h)\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  assert.equal(inv.status, "incomplete");
  const isum = inv.functionSummaries!.get("f")!;
  assert.equal(isum.analysisStatus, "invalid_program");
  assert.equal(isum.cacheEligible, false);
  assert.equal(isum.parallelEligible, false);
  assert.equal(isum.semanticDigest, null);
});

test("Stage 5 seeded differential oracle: differing outputs always produce distinct semanticDigests", () => {
  const fields = ["a", "b", "c", "d"];
  for (let seed = 1; seed <= 25; seed++) {
    const rng = mulberry32(seed);
    const f1 = fields[Math.floor(rng() * fields.length)]!;
    const f2 = fields[Math.floor(rng() * fields.length)]!;
    const c1 = 1 + Math.floor(rng() * 5);
    const c2 = 1 + Math.floor(rng() * 5);
    const mk = (fld: string, k: number) =>
      `fn f(r: { a: num, b: num, c: num, d: num }) -> num {\n  let { ${fld}: v } = r\n  v + ${k}\n}\non init() -> list<action> = [turtle.forward(f({ a: 10, b: 20, c: 30, d: 40 }))]`;

    const p1 = check(mk(f1, c1), { manifest: REFERENCE_MANIFEST });
    const p2 = check(mk(f2, c2), { manifest: REFERENCE_MANIFEST });
    const r1 = plan(p1, "init", {});
    const r2 = plan(p2, "init", {});
    assert.equal(r1.ok && r2.ok, true, `Seed ${seed} plan failed`);
    if (r1.ok && r2.ok) {
      const out1 = r1.actions[0]!.args[0];
      const out2 = r2.actions[0]!.args[0];
      const d1 = p1.functionSummaries!.get("f")!.semanticDigest;
      const d2 = p2.functionSummaries!.get("f")!.semanticDigest;
      if (out1 !== out2) {
        assert.notEqual(d1, d2, `Seed ${seed} produced different outputs (${out1} vs ${out2}) with identical semanticDigest!`);
      }
    }
  }
});
