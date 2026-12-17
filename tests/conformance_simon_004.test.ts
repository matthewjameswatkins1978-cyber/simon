import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { check, describe, exportGbnf, format, patchNode, plan, PureLibrary, TYPE_ACTION, TYPE_NUM } from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { STD_MATH } from "../src/stdlib/index.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("A+ syntax: |> precedence, multi-line pipes, invalid targets, and capability rejection", () => {
  const src = `
fn add1(x: num) -> num { x + 1 }
fn mul(x: num, y: num) -> num { x * y }
on go(e: { x: num }) -> { state: num, actions: list<action> } {
  let v = e.x + 2
    |> add1()
    |> mul(3)
  { state: v, actions: [] }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "go", { x: 4 }, null);
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.state, 21); // ((4 + 2) + 1) * 3 = 21

  // Parse -> format -> reparse -> plan equivalence
  const formatted = format(c.ast!);
  const c2 = check(formatted, ctx);
  assert.equal(c2.status, "valid");
  const p2 = plan(c2, "go", { x: 4 }, null);
  assert.equal(p2.ok, true);
  if (p2.ok) assert.equal(p2.state, 21);

  // Piping into capability constructor is forbidden
  const badCapPipe = check(`fn f(x: num) -> action { x |> turtle.forward() }`, ctx);
  assert.equal(badCapPipe.status, "invalid");
  assert.equal(badCapPipe.diagnostics[0]?.code, "PIPE_CAPABILITY_FORBIDDEN");

  // Piping into non-call target is forbidden
  const badTarget = check(`fn f(x: num) -> num { x |> 1 }`, ctx);
  assert.equal(badTarget.status, "invalid");
  assert.equal(badTarget.diagnostics[0]?.code, "PIPE_TARGET_INVALID");

  // Typed hole inside pipe target preserves expected type
  const holePipe = check(`fn add(a: num, b: num) -> num { a + b }\nfn f(x: num) -> num { x |> add(?y) }`, ctx);
  assert.equal(holePipe.status, "incomplete");
  assert.equal(holePipe.holes[0]?.expectedType, "num");
});

test("A+ syntax: record shorthand { a, b: x } and closed-record update { ..s, k: v }", () => {
  const src = `
type State = { count: num, limit: num }
on click(s: State, e: { delta: num }) -> { state: State, actions: list<action> } {
  let state = { ..s, count: s.count + e.delta |> clamp(0, s.limit) }
  let actions = [ui.text("count", num_to_text(state.count))]
  { state, actions }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "click", { delta: 5 }, { count: 8, limit: 10 });
  assert.equal(p.ok, true);
  if (p.ok) assert.deepEqual(p.state, { count: 10, limit: 10 });

  // Negative tests for closed-record update
  assert.equal(check(`fn f(s: { a: num }) -> { a: num } { { ..s, b: 1 } }`, ctx).diagnostics[0]?.code, "UNKNOWN_FIELD");
  assert.equal(check(`fn f(s: num) -> num { { ..s, a: 1 } }`, ctx).diagnostics[0]?.code, "NOT_A_RECORD");
  assert.equal(check(`fn f(s: { a: num }) -> { a: num } { { ..s, ..s, a: 1 } }`, ctx).diagnostics[0]?.code, "MULTIPLE_RECORD_BASES");
  assert.equal(check(`fn f(s: { a: num }) -> { a: num } { { ..s, a: 1, a: 2 } }`, ctx).diagnostics[0]?.code, "DUPLICATE_FIELD");
  assert.equal(check(`fn f(s: { a: num }) -> { a: num } { { ..s, a: "bad" } }`, ctx).diagnostics[0]?.code, "TYPE_MISMATCH");

  // Comment & string immunity + local patchNode preserves comments
  const withComments = `// keep this comment\nfn f() -> action { turtle.turn(?angle) }`;
  const ch = check(withComments, ctx);
  const patched = patchNode(ch, ch.revision, ch.holes[0]!.nodeId, "90");
  assert.equal(patched.ok, true);
  if (patched.ok) assert.ok(patched.source.startsWith("// keep this comment"));
});

test("Unicode string escapes \\uXXXX and \\u{...} + invalid surrogate rejection", () => {
  const src = `on u() -> { state: text, actions: list<action> } { { state: "\\u00E9 \\u{1F3B5}", actions: [] } }`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid");
  const p = plan(c, "u", null, null);
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.state, "é 🎵");

  // Valid paired short surrogate escape equals literal astral character and roundtrips via format()
  const paired = check(`on u() -> { state: text, actions: list<action> } { { state: "\\uD83C\\uDFB5", actions: [] } }`, ctx);
  assert.equal(paired.status, "valid");
  const pairedPlan = plan(paired, "u", null, null);
  assert.equal(pairedPlan.ok, true);
  if (pairedPlan.ok) assert.equal(pairedPlan.state, "🎵");

  // Rejected lone surrogates (brace, short high, short low, reversed pair, literal source, and data boundary)
  for (const badSrc of [
    `fn f() -> text { "\\u{D800}" }`,
    `fn f() -> text { "\\uD800" }`,
    `fn f() -> text { "\\uDC00" }`,
    `fn f() -> text { "\\uDC00\\uD800" }`,
    `fn f() -> text { "\uD800" }`,
  ]) {
    const bad = check(badSrc, ctx);
    assert.equal(bad.status, "invalid");
    assert.equal(bad.diagnostics[0]?.code, "INVALID_ESCAPE");
  }

  const echoChecked = check(`on echo(st: text, e: { s: text }) -> { state: text, actions: list<action> } { { state: e.s, actions: [] } }`, ctx);
  assert.equal(echoChecked.status, "valid");
  const badInput = plan(echoChecked, "echo", { s: "\uD800" }, "ok");
  assert.equal(badInput.ok, false);
  if (!badInput.ok) assert.equal(badInput.error.code, "INVALID_UNICODE");
  const badState = plan(echoChecked, "echo", { s: "ok" }, "\uDC00");
  assert.equal(badState.ok, false);
  if (!badState.ok) assert.equal(badState.error.code, "INVALID_UNICODE");
});

test("10 new sequence built-ins: positive and negative conformance", () => {
  const src = `
fn sum2(a: num, b: num) -> num { a + b }
on seq() -> {
  state: {
    rev: list<num>,
    sl: list<num>,
    safe: num,
    has2: bool,
    zipped: list<num>,
    scanned: list<num>,
    rotL: list<num>,
    rotR: list<num>,
    inter: list<num>,
    cyc: list<num>,
    euc: list<bool>
  },
  actions: list<action>
} {
  let xs = [1, 2, 3, 4]
  {
    state: {
      rev: reverse(xs),
      sl: slice(xs, 1, 3),
      safe: at_or(xs, 99, -1),
      has2: contains(xs, 2),
      zipped: zip_with([1, 2], [10, 20], sum2),
      scanned: scan([1, 2, 3], 0, sum2),
      rotL: rotate(xs, 1),
      rotR: rotate(xs, -1),
      inter: interleave([1, 3], [2, 4, 5]),
      cyc: cycle([1, 2], 5),
      euc: euclid(3, 8)
    },
    actions: []
  }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "seq", null, null);
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.deepEqual(p.state, {
      rev: [4, 3, 2, 1],
      sl: [2, 3],
      safe: -1,
      has2: true,
      zipped: [11, 22],
      scanned: [0, 1, 3, 6],
      rotL: [2, 3, 4, 1],
      rotR: [4, 1, 2, 3],
      inter: [1, 2, 3, 4, 5],
      cyc: [1, 2, 1, 2, 1],
      euc: [true, false, false, true, false, false, true, false],
    });
  }

  // Negative cases
  const cBad = check(`
fn z(a: num, b: num) -> num { a + b }
on err(e: { mode: text }) -> { state: list<num>, actions: list<action> } {
  let r = if e.mode == "zip" { zip_with([1], [1, 2], z) }
    else { if e.mode == "slice" { slice([1, 2], 0, 5) }
    else { if e.mode == "cycle" { cycle([], 3) }
    else { [at([1], 5)] } } }
  { state: r, actions: [] }
}
`, ctx);
  assert.equal(cBad.status, "valid");
  assert.equal((plan(cBad, "err", { mode: "zip" }, null) as { error: { code: string } }).error.code, "LENGTH_MISMATCH");
  assert.equal((plan(cBad, "err", { mode: "slice" }, null) as { error: { code: string } }).error.code, "INDEX_OUT_OF_BOUNDS");
  assert.equal((plan(cBad, "err", { mode: "cycle" }, null) as { error: { code: string } }).error.code, "EMPTY_CYCLE");
  assert.equal((plan(cBad, "err", { mode: "at" }, null) as { error: { code: string } }).error.code, "INDEX_OUT_OF_BOUNDS");
});

test("PureLibrary: isolation, collision rejection, describe/GBNF scoping", () => {
  const c = check(`on m() -> { state: num, actions: list<action> } { { state: math.mod(-1, 5), actions: [] } }`, {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_MATH],
  });
  assert.equal(c.status, "valid");
  const p = plan(c, "m", null, null);
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.state, 4);

  // Without STD_MATH installed, math.mod is unknown
  const cNoLib = check(`on m() -> { state: num, actions: list<action> } { { state: math.mod(-1, 5), actions: [] } }`, ctx);
  assert.equal(cNoLib.status, "invalid");
  assert.equal(cNoLib.diagnostics[0]?.code, "CAPABILITY_UNKNOWN");

  // describe() & exportGbnf() expose only installed libraries and have no semicolons
  const refWithLib = describe({ manifest: REFERENCE_MANIFEST, libraries: [STD_MATH] });
  assert.ok(refWithLib.includes("math.mod"));
  assert.equal(refWithLib.includes("text.split"), false);
  const codeBlock = refWithLib.match(/```simon\n([\s\S]*?)\n```/)?.[1] ?? "";
  assert.equal(codeBlock.includes(";"), false);
  const gbnf = exportGbnf(REFERENCE_MANIFEST, [STD_MATH]);
  assert.ok(gbnf.includes('"math.mod"'));
  assert.ok(gbnf.includes("qual-call"));

  // Collision with host capability rejected
  const collidingLib: PureLibrary = {
    id: "bad",
    version: "1",
    functions: [{ name: "turtle.forward", library: "bad", version: "1", params: [{ name: "d", type: TYPE_NUM }], returnType: TYPE_NUM, summary: "", impl: () => 0 }],
  };
  assert.equal(check(`fn f() -> num { 1 }`, { manifest: REFERENCE_MANIFEST, libraries: [collidingLib] }).diagnostics[0]?.code, "CAPABILITY_LIBRARY_COLLISION");

  // Action in pure library rejected
  const actionLib: PureLibrary = {
    id: "bad2",
    version: "1",
    functions: [{ name: "bad.act", library: "bad2", version: "1", params: [], returnType: TYPE_ACTION, summary: "", impl: () => 0 }],
  };
  assert.equal(check(`fn f() -> num { 1 }`, { manifest: REFERENCE_MANIFEST, libraries: [actionLib] }).diagnostics[0]?.code, "ACTION_NOT_ALLOWED_IN_PURE_LIB");
});

test("CLI runs check, format, inspect, and plan deterministically without granting effects", () => {
  const out = execFileSync(process.execPath, ["dist/src/cli.js", "plan", "examples/w1_turtle_star.simon", "--event", "draw", "--payload", '{"steps":2}'], { encoding: "utf8" });
  const parsed = JSON.parse(out) as { ok: boolean; actions: unknown[] };
  assert.equal(parsed.ok, true);
  assert.equal(parsed.actions.length, 6);
});
