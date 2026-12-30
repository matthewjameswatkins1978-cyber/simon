import assert from "node:assert/strict";
import test from "node:test";
import { check } from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { isBalancedInput, runTerminalCommands } from "../src/repl/terminal.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("spelling hints rank swaps as one edit and ignore very long names", () => {
  const typo = check("fn f(beat: num, best: num) -> num = baet", ctx);
  assert.equal(typo.diagnostics[0]?.suggestions?.[0], "beat");
  const long = "x".repeat(12000);
  const bad = check(`fn f(${long}: num) -> num = ${long}y`, ctx);
  assert.equal(bad.diagnostics[0]?.code, "UNDEFINED_IDENTIFIER");
  assert.deepEqual(bad.diagnostics[0]?.suggestions, []);
});

test("named suggestions exclude positional and later named bindings", () => {
  const src = "fn mix(rate: num, late: num, gate: num) -> num = rate + late + gate\n" +
    "fn play() -> num = mix(1, date: 2, gate: 3)";
  const d = check(src, ctx).diagnostics.find(x => x.code === "UNKNOWN_NAMED_ARG");
  assert.deepEqual(d?.suggestions, ["Did you mean 'late:'?", "Valid parameters: rate, late, gate"]);
  assert.equal(check(src.replace("date:", "late:"), ctx).status, "valid");
});

test("a mismatched delimiter suggests the expected closer", () => {
  const d = check("fn f() -> list<num> { [1, 2 }", ctx).diagnostics[0];
  assert.equal(d?.code, "UNEXPECTED_TOKEN");
  assert.ok(d.suggestions?.[0]?.includes("']'"));
});

test("comments, strings and action expressions respect lexer boundaries", () => {
  assert.ok(isBalancedInput('1 // " ( ['));
  assert.ok(isBalancedInput('"// {"'));
  assert.ok(!isBalancedInput("([)]"));
  const out = runTerminalCommands(["(1 + // )", "2)", "turtle.forward(10) // ("]);
  assert.equal(out[0]?.response.value, 3);
  assert.equal(out[1]?.response.status, "ok");
  assert.equal(out[1]?.response.actions?.length, 1);
});

test("bad input and cancellation leave definitions usable and allow quitting", () => {
  const out = runTerminalCommands(["fn twice(x: num) -> num = x * 2",
    "([)", '"unfinished', "fn twice(x: num) -> num {", ":cancel",
    "twice(4)", "(", ":quit", "99"]);
  assert.deepEqual(out.map(o => o.response.status), ["ok", "validation_error", "validation_error", "ok", "ok"]);
  assert.equal(out[3]?.response.value, 8);
  assert.equal(out[3]?.response.revision, out[0]?.response.revision);
});

test("expression checks and evaluations use input coordinates with definitions present", () => {
  const expr = "beat(\n  sped: 2)";
  const out = runTerminalCommands(["fn beat(speed: num) -> num = speed", expr, ":type " + expr]);
  assert.equal(out.length, 3);
  for (const o of out.slice(1)) {
    const d = o.response.diagnostics?.[0];
    assert.equal(d?.code, "UNKNOWN_NAMED_ARG");
    assert.equal(d.span.start, expr.indexOf("sped"));
    assert.equal(d.span.line, 2);
    assert.equal(d.span.col, 3);
    assert.match(o.text, /Did you mean 'speed:'/);
  }
});

test(":type checks without evaluating, computing actions or changing the session", () => {
  const out = runTerminalCommands([":type 1 / 0", ":type turtle.forward(10)", "1 / 0"]);
  assert.equal(out[0]?.text, "num");
  assert.equal(out[1]?.text, "action");
  for (const o of out.slice(0, 2)) {
    assert.equal(o.response.operation, "check");
    assert.equal(o.response.committed, false);
    assert.equal(o.response.value, undefined);
    assert.equal(o.response.actions, undefined);
    assert.equal(o.response.metrics, undefined);
  }
  assert.notEqual(out[2]?.response.status, "ok");
});

test("comments are silent and an unfinished sum points to the input boundary", () => {
  const out = runTerminalCommands(["// (", "1 +", "1 + 2"]);
  assert.equal(out.length, 2);
  const d = out[0]?.response.diagnostics?.[0];
  assert.equal(d?.code, "EXPECTED_EXPR");
  assert.deepEqual(d.span, { start: 3, end: 3, line: 1, col: 4 });
  assert.equal(out[1]?.response.value, 3);
});
