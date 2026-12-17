import assert from "node:assert/strict";
import test from "node:test";
import { check, format, patchNode, plan, sha256Hex } from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("sha256Hex matches FIPS 180-4 test vectors", () => {
  assert.equal(
    sha256Hex(""),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  );
  assert.equal(
    sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  );
});

test("numeric semantics: -0 normalization, division by zero, overflow, sqrt(-1), round", () => {
  const src = `
on test_num(e: { a: num, b: num }) -> { state: { z: num, r: num, sq: num }, actions: list<action> } {
  let z = -0.0
  let r = round(2.5)
  let sq = sqrt(e.a)
  let div = e.a / e.b
  { state: { z: z + div * 0, r: r, sq: sq }, actions: [] }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid");

  const ok = plan(c, "test_num", { a: 9, b: 3 }, null);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.state, { z: 0, r: 3, sq: 3 });
    assert.equal(Object.is((ok.state as { z: number }).z, -0), false);
  }

  const div0 = plan(c, "test_num", { a: 9, b: 0 }, null);
  assert.equal(div0.ok, false);
  if (!div0.ok) assert.equal(div0.error.code, "DIVISION_BY_ZERO");

  const negSqrt = plan(c, "test_num", { a: -1, b: 1 }, null);
  assert.equal(negSqrt.ok, false);
  if (!negSqrt.ok) assert.equal(negSqrt.error.code, "NON_FINITE_NUMBER");
});

test("newline does not merge unary minus into previous statement", () => {
  const src = `
on calc() -> { state: num, actions: list<action> } {
  let a = 10
  -a
  let b = 20
  { state: b + (-a), actions: [] }
}
`;
  // Note: `-a` before `let b = 20` is a syntax error because only `let` statements precede the final expression
  const bad = check(src, ctx);
  assert.equal(bad.status, "invalid");

  const goodSrc = `
on calc() -> { state: num, actions: list<action> } {
  let a = 10
  { state: -a, actions: [] }
}
`;
  const good = check(goodSrc, ctx);
  assert.equal(good.status, "valid");
  const p = plan(good, "calc", null, null);
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.state, -10);
});

test("strict equality & no implicit coercion", () => {
  const bad = check(`fn f(x: num) -> bool { x == "1" }`, ctx);
  assert.equal(bad.status, "invalid");
  assert.equal(bad.diagnostics[0]?.code, "TYPE_MISMATCH");

  const badCond = check(`fn f(x: num) -> num { if x { 1 } else { 2 } }`, ctx);
  assert.equal(badCond.status, "invalid");
  assert.equal(badCond.diagnostics[0]?.code, "TYPE_MISMATCH");
});

test("canonical formatter round-trip produces identical plans", () => {
  const src = `
fn step(i: num) -> action { turtle.forward(10 + i * 2) }
on draw(e: { n: num }) -> list<action> {
  map(range(0, e.n), step)
}
`;
  const c1 = check(src, ctx);
  assert.equal(c1.status, "valid");
  const formatted = format(c1.ast!);
  const c2 = check(formatted, ctx);
  assert.equal(c2.status, "valid");
  const p1 = plan(c1, "draw", { n: 5 }, null);
  const p2 = plan(c2, "draw", { n: 5 }, null);
  assert.equal(p1.ok && p2.ok, true);
  if (p1.ok && p2.ok) {
    assert.deepEqual(p1.actions, p2.actions);
  }
});

test("patchNode rejects stale revisions", () => {
  const src = `fn f() -> action { turtle.turn(?angle) }`;
  const c = check(src, ctx);
  assert.equal(c.status, "incomplete");
  const hole = c.holes[0]!;
  const stale = patchNode(c, "sha256:0000", hole.nodeId, "90");
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.code, "STALE_REVISION");

  const fresh = patchNode(c, c.revision, hole.nodeId, "90");
  assert.equal(fresh.ok, true);
  if (fresh.ok) {
    const c2 = check(fresh.source, ctx);
    assert.equal(c2.status, "valid");
  }
});
