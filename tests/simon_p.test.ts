import { test } from "node:test";
import assert from "node:assert/strict";
import { check, format, inspect, patchNode, plan } from "../src/core/index.js";
import { addRat, cmpRat, makeRat, mulRat, ratToTicks, subRat } from "../src/core/rational.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";

const ctx = { manifest: REFERENCE_MANIFEST };

function evalFnViaHandler(src: string, callExpr: string): unknown {
  const full = `${src}\non go() -> { state: unknown_placeholder, actions: list<action> } { { state: ${callExpr}, actions: [] } }`;
  void full;
  return undefined;
}

void evalFnViaHandler;

function runExpr(prelude: string, retType: string, exprSrc: string): unknown {
  const src = `${prelude}\non go() -> { state: ${retType}, actions: list<action> } { { state: ${exprSrc}, actions: [] } }`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", `Expected valid for:\n${src}\nDiagnostics: ${JSON.stringify(c.diagnostics)}`);
  const p = plan(c, "go", null, null);
  assert.equal(p.ok, true, `Plan failed: ${JSON.stringify(p)}`);
  return p.ok ? p.state : undefined;
}

test("Simon-P Stage 1: all 55 logic proposal fixtures as live SUT conformance", () => {
  // 1-7: Expression bodies & continuations
  assert.equal(runExpr("fn square(x: num) -> num { x * x }", "num", "square(3)"), 9);
  assert.equal(runExpr("fn square(x: num) -> num = x * x", "num", "square(3)"), 9);
  assert.equal(runExpr("fn f() -> num =\n  1 + 2", "num", "f()"), 3);
  assert.equal(runExpr("fn f() -> num = 1 +\n  2", "num", "f()"), 3);
  assert.equal(runExpr("fn add1(x: num) -> num { x + 1 }\nfn f() -> num = 1\n  |> add1()", "num", "f()"), 2);

  const emptyExprBody = check("fn f() -> num =", ctx);
  assert.equal(emptyExprBody.status, "invalid");
  assert.equal(emptyExprBody.diagnostics[0]?.code, "EXPR_BODY_EMPTY");

  const beforeOp = check("fn f() -> num = 1\n  + 2", ctx);
  assert.equal(beforeOp.status, "invalid");
  assert.equal(beforeOp.diagnostics[0]?.code, "EXPR_BODY_CONTINUATION_BEFORE_OPERATOR");

  // 8-18: Half-open range
  assert.deepEqual(runExpr("fn f() -> list<num> { range(0, 8) }", "list<num>", "f()"), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(runExpr("fn f() -> list<num> { 0..8 }", "list<num>", "f()"), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(runExpr("fn f() -> list<num> { range(8, 0) }", "list<num>", "f()"), []);
  assert.deepEqual(runExpr("fn f() -> list<num> { 8..0 }", "list<num>", "f()"), []);
  assert.deepEqual(runExpr("fn f() -> list<num> { range(0, 0) }", "list<num>", "f()"), []);
  assert.deepEqual(runExpr("fn f() -> list<num> { 0..0 }", "list<num>", "f()"), []);
  assert.deepEqual(runExpr("fn f() -> list<num> { 0 .. 8 }", "list<num>", "f()"), [0, 1, 2, 3, 4, 5, 6, 7]);

  for (const [src, code] of [
    ["fn f() -> list<num> { 0..8..16 }", "CHAINED_RANGE"],
    ["fn f() -> list<num> { 999999999999999999999..8 }", "UNSAFE_RANGE_BOUND"],
    ["fn f() -> list<num> { 0...8 }", "MALFORMED_RANGE"],
    ["fn f() -> list<num> { 0.. }", "MALFORMED_RANGE"],
  ] as const) {
    const res = check(src, ctx);
    assert.equal(res.status, "invalid", `Expected invalid for ${src}`);
    assert.equal(res.diagnostics[0]?.code, code, `Expected ${code} for ${src}, got ${JSON.stringify(res.diagnostics)}`);
  }

  // 19-37: Rational literals & explicit rat(n, d)
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { rat(1, 4) }", "{ n: num, d: num }", "f()"), { n: 1, d: 4 });
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { 1/4r }", "{ n: num, d: num }", "f()"), { n: 1, d: 4 });
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { rat(2, 8) }", "{ n: num, d: num }", "f()"), { n: 1, d: 4 });
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { 2/8r }", "{ n: num, d: num }", "f()"), { n: 1, d: 4 });
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { 0/4r }", "{ n: num, d: num }", "f()"), { n: 0, d: 1 });
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { rat(0, 4) }", "{ n: num, d: num }", "f()"), { n: 0, d: 1 });
  assert.deepEqual(runExpr("fn f() -> { n: num, d: num } { rat(1, -4) }", "{ n: num, d: num }", "f()"), { n: -1, d: 4 });
  assert.equal(runExpr("fn f() -> num { 1/4 }", "num", "f()"), 0.25);
  assert.equal(runExpr("fn f() -> num { 1 / 4 }", "num", "f()"), 0.25);
  assert.equal(runExpr("fn f() -> num { 0.25 }", "num", "f()"), 0.25);

  const negRat = check("fn f() -> { n: num, d: num } { -1/4r }", ctx);
  assert.equal(negRat.status, "invalid");
  assert.equal(negRat.diagnostics[0]?.code, "UNARY_RATIONAL_UNSUPPORTED");
  assert.ok(negRat.diagnostics[0]?.suggestions?.some((s) => s.includes("rat(-1,4)")));

  for (const [src, code] of [
    ["fn f() -> { n: num, d: num } { 1/0r }", "INVALID_RATIONAL"],
    ["fn f() -> { n: num, d: num } { rat(1, 0) }", "INVALID_RATIONAL"],
    ["fn f() -> num { 0.25r }", "MALFORMED_RATIONAL"],
    ["fn f() -> num { 1/4.5r }", "MALFORMED_RATIONAL"],
    ["fn f() -> num { 1/4rr }", "MALFORMED_RATIONAL"],
    ["fn f() -> num { 1 / 4r }", "MALFORMED_RATIONAL"],
    ["fn f() -> { n: num, d: num } { 999999999999999999999/1r }", "SAFE_INTEGER_OVERFLOW"],
    ["fn f() -> { n: num, d: num } { rat(999999999999999999999, 1) }", "SAFE_INTEGER_OVERFLOW"],
  ] as const) {
    const res = check(src, ctx);
    assert.equal(res.status, "invalid", `Expected invalid for ${src}`);
    assert.equal(res.diagnostics[0]?.code, code, `Expected ${code} for ${src}, got ${JSON.stringify(res.diagnostics)}`);
  }

  // 38-55: Timed values / @ / hold / precedence / representative motif
  const segType = "{ value: num, duration: { n: num, d: num } }";
  assert.deepEqual(runExpr(`fn f(x: num) -> ${segType} { hold(x, rat(1, 4)) }`, segType, "f(7)"), { value: 7, duration: { n: 1, d: 4 } });
  assert.deepEqual(runExpr(`fn f(x: num) -> ${segType} { x @ 1/4r }`, segType, "f(7)"), { value: 7, duration: { n: 1, d: 4 } });
  assert.deepEqual(runExpr(`fn f(x: num) -> ${segType} { x @ rat(1, 4) }`, segType, "f(7)"), { value: 7, duration: { n: 1, d: 4 } });
  assert.deepEqual(runExpr(`fn f(a: num, b: num) -> ${segType} { a + b @ 1/4r }`, segType, "f(2, 3)"), { value: 5, duration: { n: 1, d: 4 } });
  assert.deepEqual(runExpr(`fn f() -> ${segType} { -1 @ 1/4r }`, segType, "f()"), { value: -1, duration: { n: 1, d: 4 } });
  assert.equal(
    runExpr(`fn consume(v: ${segType}) -> num { v.value }\nfn f(x: num) -> num { x @ 1/4r |> consume() }`, "num", "f(9)"),
    9
  );
  assert.deepEqual(
    runExpr("fn inc(x: num) -> num { x + 1 }\nfn f() -> list<num> { 0..8 |> map(inc) }", "list<num>", "f()"),
    [1, 2, 3, 4, 5, 6, 7, 8]
  );
  assert.deepEqual(
    runExpr("fn f(a: num, b: num) -> { value: bool, duration: { n: num, d: num } } { (a > b) @ 1/4r }", "{ value: bool, duration: { n: num, d: num } }", "f(5, 2)"),
    { value: true, duration: { n: 1, d: 4 } }
  );

  for (const [src, code] of [
    ["fn f(a: num, b: num) -> { value: bool, duration: { n: num, d: num } } { a > b @ 1/4r }", "TIMED_BOOLEAN_REQUIRES_PARENS"],
    [`fn f(x: num) -> ${segType} { x @ 0.25 }`, "NUM_DURATION"],
    [`fn f(x: num) -> ${segType} { x @ 1/4 }`, "NUM_DURATION"],
    [`fn f(x: num) -> ${segType} { x @ 0/4r }`, "NON_POSITIVE_DURATION"],
    [`fn f(x: num) -> ${segType} { x @ rat(0, 1) }`, "NON_POSITIVE_DURATION"],
    [`fn f(x: num) -> ${segType} { x @ rat(1, -4) }`, "NON_POSITIVE_DURATION"],
    [`fn f(x: num) -> ${segType} { x @ 1/0r }`, "INVALID_RATIONAL"],
    [`fn f() -> ${segType} { 1 @ 1/4r @ 1/4r }`, "CHAINED_TIMING"],
    [`fn f(x: num) -> ${segType} { x @ }`, "MALFORMED_TIMED"],
  ] as const) {
    const res = check(src, ctx);
    assert.equal(res.status, "invalid", `Expected invalid for ${src}`);
    assert.equal(res.diagnostics[0]?.code, code, `Expected ${code} for ${src}, got ${JSON.stringify(res.diagnostics)}`);
  }

  // 55: Representative SIMON-P candidate motif() and variation()
  const motifSrc = [
    "type Rat = { n: num, d: num }",
    "type Segment = { value: num, duration: Rat }",
    "fn motif() -> list<Segment> = [",
    "  0 @ 1/4r,",
    "  4 @ 1/4r,",
    "  7 @ 1/2r",
    "]",
    "fn variation() -> list<Segment> =",
    "  motif() |> reverse() |> rotate(1)",
  ].join("\n");
  assert.deepEqual(runExpr(motifSrc, "list<Segment>", "variation()"), [
    { value: 4, duration: { n: 1, d: 4 } },
    { value: 0, duration: { n: 1, d: 4 } },
    { value: 7, duration: { n: 1, d: 2 } },
  ]);
});

test("Simon-P: formatter idempotence, inspect/patchNode spans, shadowing & nested action rejection", () => {
  const src = [
    "type Rat = { n: num, d: num }",
    "type Segment = { value: num, duration: Rat }",
    "fn motif() -> list<Segment> = [0 @ 1/4r, 4 @ 1/4r, 7 @ 1/2r]",
    "on go() -> { state: list<Segment>, actions: list<action> } = {",
    "  state: motif() |> reverse() |> rotate(1),",
    "  actions: []",
    "}",
  ].join("\n");
  const c1 = check(src, ctx);
  assert.equal(c1.status, "valid");
  const fmt1 = format(c1.ast!);
  const c2 = check(fmt1, ctx);
  assert.equal(c2.status, "valid");
  const fmt2 = format(c2.ast!);
  assert.equal(fmt1, fmt2, "Formatter must be idempotent on Simon-P");
  const p1 = plan(c1, "go", null, null);
  const p2 = plan(c2, "go", null, null);
  assert.deepEqual(p1.ok && p1.state, p2.ok && p2.state);

  // Typed hole inspection & repair with Simon-P
  const holeSrc = "fn f() -> list<{ value: num, duration: { n: num, d: num } }> = [?pitch @ 1/4r]";
  const ch = check(holeSrc, ctx);
  assert.equal(ch.status, "incomplete");
  assert.equal(ch.holes.length, 1);
  const info = inspect(ch, { kind: "at", offset: holeSrc.indexOf("?pitch") }) as { kind?: string };
  assert.equal(info.kind, "HoleExpr");
  assert.equal(ch.holes[0]?.name, "pitch");
  const repaired = patchNode(ch, ch.revision, ch.holes[0]!.nodeId, "7");
  assert.equal(repaired.ok, true);
  if (repaired.ok) {
    assert.equal(check(repaired.source, ctx).status, "valid");
  }

  // User cannot shadow rat or hold
  for (const shadow of [
    "fn rat(a: num, b: num) -> num = a + b",
    "fn hold(a: num, b: num) -> num = a + b",
  ]) {
    const cs = check(shadow, ctx);
    assert.equal(cs.status, "invalid");
  }

  // Nested action in @ or hold rejected
  const nestedAct = check("fn f() -> { value: action, duration: { n: num, d: num } } = turtle.forward(10) @ 1/4r", ctx);
  assert.equal(nestedAct.status, "invalid");
  assert.equal(nestedAct.diagnostics[0]?.code, "NESTED_ACTION_FORBIDDEN");
});

test("Simon-P: BigInt independent rational oracle over 500 seeded pairs & overflow rejection", () => {
  function bigGcd(a: bigint, b: bigint): bigint {
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    while (y !== 0n) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x === 0n ? 1n : x;
  }
  function bigNorm(n: bigint, d: bigint): [bigint, bigint] {
    const s = d < 0n ? -1n : 1n;
    const nn = n * s;
    const dd = d < 0n ? -d : d;
    if (nn === 0n) return [0n, 1n];
    const g = bigGcd(nn, dd);
    return [nn / g, dd / g];
  }

  let seed = 1337;
  const nextInt = (max: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed % (2 * max + 1)) - max;
  };

  for (let i = 0; i < 500; i++) {
    const an = nextInt(5000);
    const ad = nextInt(5000) || 1;
    const bn = nextInt(5000);
    const bd = nextInt(5000) || 1;

    const ra = makeRat(an, ad);
    const rb = makeRat(bn, bd);
    const [ban, bad] = bigNorm(BigInt(an), BigInt(ad));
    const [bbn, bbd] = bigNorm(BigInt(bn), BigInt(bd));
    assert.equal(BigInt(ra.n), ban);
    assert.equal(BigInt(ra.d), bad);

    const sum = addRat(ra, rb);
    const [bsn, bsd] = bigNorm(ban * bbd + bbn * bad, bad * bbd);
    assert.equal(BigInt(sum.n), bsn);
    assert.equal(BigInt(sum.d), bsd);

    const diff = subRat(ra, rb);
    const [bdn, bdd] = bigNorm(ban * bbd - bbn * bad, bad * bbd);
    assert.equal(BigInt(diff.n), bdn);
    assert.equal(BigInt(diff.d), bdd);

    const prod = mulRat(ra, rb);
    const [bpn, bpd] = bigNorm(ban * bbn, bad * bbd);
    assert.equal(BigInt(prod.n), bpn);
    assert.equal(BigInt(prod.d), bpd);

    const cmp = cmpRat(ra, rb);
    const bcmp = ban * bbd < bbn * bad ? -1 : ban * bbd > bbn * bad ? 1 : 0;
    assert.equal(cmp, bcmp);
  }

  // Exact tick conversion and conservative overflow rejection
  assert.equal(ratToTicks(makeRat(2, 3), 480), 320);
  assert.throws(() => ratToTicks(makeRat(1, 3), 10), { code: "INEXACT_TICK_CONVERSION" });
  assert.throws(() => addRat(makeRat(Number.MAX_SAFE_INTEGER, 1), makeRat(1, 1)), { code: "SAFE_INTEGER_OVERFLOW" });
});

test("Simon-P Round 3 regression: typed holes in @/hold and timed-record equality", () => {
  const ctx = { manifest: REFERENCE_MANIFEST };

  // Typed holes propagate value expected type through @, hold(), and |> hold()
  for (const src of [
    "fn f() -> { value: num, duration: { n: num, d: num } } = ?v @ 1/4r",
    "fn f() -> { value: num, duration: { n: num, d: num } } = hold(?v, 1/4r)",
    "fn f() -> { value: num, duration: { n: num, d: num } } = ?v |> hold(1/4r)",
  ]) {
    const c = check(src, ctx);
    assert.equal(c.status, "incomplete", src);
    assert.equal(c.holes[0]?.name, "v");
    assert.equal(c.holes[0]?.expectedType, "num", `Expected 'num' for ${src}`);
  }

  // Legal timed-record equality with and without parentheses
  for (const expr of [
    "1 @ 1/4r == 1 @ 1/4r",
    "(1 @ 1/4r) == (1 @ 1/4r)",
    "(2 > 1) @ 1/4r == (2 > 1) @ 1/4r",
  ]) {
    const src = `on go() -> { state: bool, actions: list<action> } = { state: ${expr}, actions: [] }`;
    const c = check(src, ctx);
    assert.equal(c.status, "valid", `${expr}: ${JSON.stringify(c.diagnostics)}`);
    const fmt = format(c.ast!);
    assert.equal(format(check(fmt, ctx).ast!), fmt, "formatter idempotence");
    const p = plan(c, "go", null, null);
    assert.equal(p.ok, true);
    if (p.ok) assert.equal(p.state, true);
  }

  // Unparenthesised mistyped boolean/comparison with @ still emits TIMED_BOOLEAN_REQUIRES_PARENS
  for (const bad of [
    "fn f(a: num, b: num) -> bool = a > b @ 1/4r",
    "fn f(a: bool, b: bool) -> bool = a && b @ 1/4r",
    "fn f(a: num, b: num) -> bool = a == b @ 1/4r",
  ]) {
    const c = check(bad, ctx);
    assert.equal(c.status, "invalid", bad);
    assert.equal(c.diagnostics[0]?.code, "TIMED_BOOLEAN_REQUIRES_PARENS", bad);
  }
});
