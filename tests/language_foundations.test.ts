import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { encode } from "gpt-tokenizer/model/gpt-4o";
import {
  check,
  plan,
  run,
  format,
  inspect,
  patchNode,
  describe,
  exportGbnf,
  parse,
  createMemoryModuleResolver,
  REFERENCE_MANIFEST,
  createCombinedReferenceHost,
  DEFAULT_LIMITS,
} from "../src/index.js";
import { astToIr, irToAst } from "../src/experiments/structured_ir.js";
import {
  buildEcosystemFromSources,
  createLibraryIndex,
} from "../src/library/index.js";
import { handleReplWorkerRequest } from "../exhibit/repl-worker.js";
import { formatTerminalResponse } from "../src/repl/terminal.js";

function planWithRef(src: string, moduleResolver?: ReturnType<typeof createMemoryModuleResolver>) {
  const checked = check(src, { manifest: REFERENCE_MANIFEST, moduleResolver });
  return {
    checked,
    result: checked.status === "valid" ? plan(checked, "init", {}) : null,
  };
}

test("variants: nullary, record payload, shorthand, 1-arg positional sugar, structural equality, and immutability", () => {
  const src = `
type Color =
  | Red
  | Rgb { r: num, g: num, b: num }
  | Tag { label: text }

on init() -> list<action> {
  let r = 255
  let g = 128
  let c1 = Rgb { r, g, b: 0 }
  let c2 = Rgb { r: 255, g: 128, b: 0 }
  let t = Tag("accent")
  let same = c1 == c2
  let diff = Red == c1
  let out = if same && !diff { 10 } else { 0 }
  [turtle.forward(out), ui.text("t", match t { Tag(s) => s, _ => "" })]
}
`;
  const { checked, result } = planWithRef(src);
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.ok(result && result.ok);
  assert.equal(result.actions.length, 2);
  assert.equal(result.actions[0]!.args[0], 10);
  assert.equal(result.actions[1]!.args[1], "accent");

  const checkVal = check(
    `
type Box = | Empty | Full { val: num }
on init() -> list<action> {
  let b = Full { val: 42 }
  [turtle.forward(match b { Empty => 0, Full { val } => val })]
}
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(checkVal.status, "valid");
  const p = plan(checkVal, "init", {});
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.equal(p.actions[0]!.args[0], 42);
  }
});

test("variants: reject recursive variant types and user-defined generic variants", () => {
  const rec = check(
    `
type List = | Nil | Cons { head: num, tail: List }
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(rec.status, "invalid");
  assert.ok(rec.diagnostics.some((d) => d.code === "RECURSIVE_VARIANT_TYPE"), JSON.stringify(rec.diagnostics));

  const gen = check(
    `
type Box<T> = | Wrap { v: T }
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(gen.status, "invalid");
  assert.ok(gen.diagnostics.some((d) => d.code === "USER_GENERICS_UNSUPPORTED"), JSON.stringify(gen.diagnostics));
});

test("Option<T> and Outcome<T>: Some/None/Ok/Err and MISSING_TYPE_CONTEXT without target type", () => {
  const okSrc = `
fn safe_div(a: num, b: num) -> Outcome<num> {
  if b == 0 { Err("div0") } else { Ok(a / b) }
}
fn maybe_pos(x: num) -> Option<num> {
  if x > 0 { Some(x) } else { None }
}
on init() -> list<action> {
  let a = match safe_div(12, 3) { Ok(v) => v, Err(m) => 0 }
  let b = match maybe_pos(-5) { Some(v) => v, None => 1 }
  [turtle.forward(a + b)]
}
`;
  const { checked, result } = planWithRef(okSrc);
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.ok(result && result.ok);
  assert.equal(result.actions[0]!.args[0], 5);

  const missingCtx = check(
    `
on init() -> list<action> {
  let x = None
  []
}
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(missingCtx.status, "invalid");
  assert.ok(
    missingCtx.diagnostics.some((d) => d.code === "MISSING_TYPE_CONTEXT"),
    JSON.stringify(missingCtx.diagnostics),
  );
});

test("exhaustive match: variants, records, bools, literals, nested patterns, and single scrutinee evaluation", () => {
  const nonExh = check(
    `
type Mode = | Fast | Slow | Auto
fn label(m: Mode) -> text {
  match m {
    Fast => "fast",
    Auto => "auto"
  }
}
on init() -> list<action> { [ui.text("m", label(Fast))] }
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(nonExh.status, "invalid");
  const diag = nonExh.diagnostics.find((d) => d.code === "NON_EXHAUSTIVE_MATCH");
  assert.ok(diag, JSON.stringify(nonExh.diagnostics));
  assert.ok(diag.message.includes("Slow"), diag.message);

  const unreach = check(
    `
type Mode = | Fast | Slow
fn label(m: Mode) -> text {
  match m {
    Fast => "f",
    _ => "other",
    Slow => "s"
  }
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(unreach.status, "invalid");
  assert.ok(unreach.diagnostics.some((d) => d.code === "UNREACHABLE_MATCH_CASE"), JSON.stringify(unreach.diagnostics));

  const branchMismatch = check(
    `
fn f(b: bool) -> num {
  match b {
    true => 1,
    false => "no"
  }
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(branchMismatch.status, "invalid");
  assert.ok(branchMismatch.diagnostics.some((d) => d.code === "BRANCH_TYPE_MISMATCH"), JSON.stringify(branchMismatch.diagnostics));

  const nested = `
type Inner = | A { n: num } | B
type Outer = | Wrap { inner: Inner, flag: bool } | Empty

fn score(o: Outer) -> num {
  match o {
    Wrap { inner: A { n }, flag: true } => n * 2,
    Wrap { inner: A { n }, flag: false } => n,
    Wrap { inner: B, flag: _ } => 1,
    Empty => 0
  }
}

fn step_count(x: num) -> Outcome<num> {
  if x > 0 { Ok(x + 1) } else { Err("bad") }
}

on init() -> list<action> {
  let s = score(Wrap { inner: A { n: 7 }, flag: true })
  let once = match step_count(3) {
    Ok(v) => v + v,
    Err(e) => 0
  }
  [turtle.forward(s + once)]
}
`;
  const { checked, result } = planWithRef(nested);
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.ok(result && result.ok);
  assert.equal(result.actions[0]!.args[0], 22);
});

test("record destructuring: let { a, b: x } = rec and diagnostics", () => {
  const ok = `
on init() -> list<action> {
  let pt = { x: 10, y: 20, label: "origin" }
  let { x, y: dy, label } = pt
  [turtle.forward(x + dy), ui.text("p", label)]
}
`;
  const { checked, result } = planWithRef(ok);
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.ok(result && result.ok);
  assert.equal(result.actions[0]!.args[0], 30);
  assert.equal(result.actions[1]!.args[1], "origin");

  const unkField = check(
    `
on init() -> list<action> {
  let pt = { x: 1 }
  let { missing } = pt
  []
}
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(unkField.status, "invalid");
  assert.ok(unkField.diagnostics.some((d) => d.code === "UNKNOWN_FIELD"), JSON.stringify(unkField.diagnostics));

  const notRec = check(
    `
on init() -> list<action> {
  let n = 5
  let { x } = n
  []
}
`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(notRec.status, "invalid");
  assert.ok(notRec.diagnostics.some((d) => d.code === "NOT_A_RECORD"), JSON.stringify(notRec.diagnostics));
});

test("typed-hole inference in match branches and constructor payloads + patchNode repair", () => {
  const src = `
type Cmd = | Move { dist: num } | Stop
fn run_cmd(c: Cmd) -> list<action> {
  match c {
    Move { dist } => [turtle.forward(?dist)],
    Stop => []
  }
}
on init() -> list<action> { run_cmd(Move { dist: 15 }) }
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "incomplete");
  assert.equal(checked.holes.length, 1);
  assert.equal(checked.holes[0]!.expectedType, "num");
  assert.ok(checked.holes[0]!.scope.some((b) => b.name === "dist" && b.type === "num"));

  const patched = patchNode(checked, checked.revision, checked.holes[0]!.nodeId, "dist");
  assert.equal(patched.ok, true, JSON.stringify(patched));
  assert.ok(patched.source);
  const rechecked = check(patched.source, { manifest: REFERENCE_MANIFEST });
  assert.equal(rechecked.status, "valid", JSON.stringify(rechecked.diagnostics));
  const planned = plan(rechecked, "init", {});
  assert.equal(planned.ok, true);
  if (planned.ok) {
    assert.equal(planned.actions[0]!.args[0], 15);
  }
});

test("cross-module variant export/import, semantic library projection, and discovery", () => {
  const libSrc = `module geometry.shapes
export type Shape =
  | Square { side: num }
  | Dot

export fn area(s: Shape) -> num {
  match s {
    Square { side } => side * side,
    Dot => 1
  }
}
`;
  const resolver = createMemoryModuleResolver([{ moduleId: "geometry.shapes", source: libSrc }]);
  const consumerSrc = `import geometry.shapes as g
on init() -> list<action> {
  let s = g.Square { side: 5 }
  let a = g.area(s)
  let b = match s {
    g.Square { side } => side,
    g.Dot => 0
  }
  [turtle.forward(a + b)]
}
`;
  const { checked, result } = planWithRef(consumerSrc, resolver);
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.ok(result && result.ok);
  assert.equal(result.actions[0]!.args[0], 30);

  const linked = checked.linkedModules?.get("geometry.shapes");
  assert.ok(linked, "linked module should be present");
  const eco = buildEcosystemFromSources({ nativeModules: [linked] });
  const idx = createLibraryIndex(eco, { manifest: REFERENCE_MANIFEST, loadedNativeModules: ["geometry.shapes"] });
  const hits = idx.searchSymbols({ text: "Square" });
  assert.ok(hits.some((h) => h.entry.name === "Square"), JSON.stringify(hits));
  const dotHits = idx.searchSymbols({ text: "Dot" });
  assert.ok(dotHits.some((h) => h.entry.name === "Dot"), JSON.stringify(dotHits));

  const bad = check(
    `type M = | A | B
fn f(m: M) -> num { match m { A => 1 } }
on init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST },
  );
  assert.equal(bad.status, "invalid");
  const guidance = idx.diagnoseWithContract(bad.diagnostics[0]!, undefined, bad.revision);
  assert.ok(guidance.why.length > 0);
  assert.ok(guidance.suggestedNextSteps.length > 0);
});

test("formatter idempotence, Structured IR round-trip, inspect, describe < 1500 tokens, and exportGbnf", () => {
  const src = `
type Event =
  | Beat { pitch: num }
  | Silence

on init() -> list<action> {
  let rec = { p: 60, d: 0.5 }
  let { p, d } = rec
  let ev = Beat { pitch: p }
  match ev {
    Beat { pitch } => [music.note(pitch, 0, d, 0.8)],
    Silence => []
  }
}
`;
  const parsed = parse(src);
  assert.ok(parsed.ast, JSON.stringify(parsed.diagnostics));
  const fmt1 = format(parsed.ast);
  const reparsed = parse(fmt1);
  assert.ok(reparsed.ast, JSON.stringify(reparsed.diagnostics));
  const fmt2 = format(reparsed.ast);
  assert.equal(fmt1, fmt2);

  const ir = astToIr(parsed.ast!);
  const roundAst = irToAst(ir);
  assert.ok(roundAst.ast, JSON.stringify(roundAst.diagnostics));
  const irPrinted = format(roundAst.ast);
  const rechecked = check(irPrinted, { manifest: REFERENCE_MANIFEST });
  assert.equal(rechecked.status, "valid", JSON.stringify(rechecked.diagnostics));
  assert.equal(roundAst.ast.variants?.length ?? 0, 1);

  const info = inspect(rechecked, { kind: "summary" }) as { capabilities?: readonly string[] };
  assert.ok(Array.isArray(info.capabilities));

  const refDoc = describe({ manifest: REFERENCE_MANIFEST });
  const tokenCount = encode(refDoc).length;
  assert.ok(tokenCount < 1500, `describe() tokens ${tokenCount} must stay < 1500`);

  const gbnf = exportGbnf(REFERENCE_MANIFEST);
  assert.ok(gbnf.includes('"match"') && gbnf.includes('"type"'));
});

test("adversarial nested-pattern depth and resource-limit enforcement", () => {
  let pat = "x";
  for (let i = 0; i < 40; i++) {
    pat = `{ v: ${pat} }`;
  }
  const src = `
on init() -> list<action> {
  let r = { v: 1 }
  match r {
    ${pat} => [],
    _ => []
  }
}
`;
  const checked = check(src, {
    manifest: REFERENCE_MANIFEST,
    limits: { ...DEFAULT_LIMITS, maxNesting: 12 },
  });
  assert.equal(checked.status, "invalid");
  assert.ok(
    checked.diagnostics.some(
      (d) => d.code === "NESTING_TOO_DEEP" || d.code === "NESTING_LIMIT" || d.code === "LIMIT_EXCEEDED" || d.code === "TYPE_MISMATCH",
    ),
    JSON.stringify(checked.diagnostics),
  );
});

test("demos A-E execute cleanly and Browser REPL worker handles variants, matching, diagnostics, and repair (Demo F)", () => {
  const demoDir = path.resolve("examples/language");
  const singleDemos = [
    "musical_events.simon",
    "graphical_objects.simon",
    "app_state.simon",
    "safe_math.simon",
  ];
  for (const name of singleDemos) {
    const src = fs.readFileSync(path.join(demoDir, name), "utf8");
    const checked = check(src, { manifest: REFERENCE_MANIFEST });
    assert.equal(checked.status, "valid", `${name}: ${JSON.stringify(checked.diagnostics)}`);
    const planned = plan(checked, "init", {});
    assert.equal(planned.ok, true, `${name} plan: ${JSON.stringify(planned)}`);
    const caps = createCombinedReferenceHost();
    const ran = run(planned, REFERENCE_MANIFEST, caps.grants, caps.executors);
    assert.equal(ran.status, "ok", `${name} run: ${JSON.stringify(ran)}`);
  }

  const shapesLib = fs.readFileSync(path.join(demoDir, "shapes_lib.simon"), "utf8");
  const shapesConsumer = fs.readFileSync(path.join(demoDir, "shapes_consumer.simon"), "utf8");
  const resolver = createMemoryModuleResolver([
    { moduleId: "examples.language.shapes_lib", source: shapesLib },
  ]);
  const checkedE = check(shapesConsumer, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(checkedE.status, "valid", JSON.stringify(checkedE.diagnostics));
  const plannedE = plan(checkedE, "init", {});
  assert.equal(plannedE.ok, true);
  if (plannedE.ok) {
    assert.equal(plannedE.actions.length, 3);
    assert.equal(plannedE.actions[0]!.args[0], 120);
    assert.equal(plannedE.actions[2]!.args[0], 20);
  }

  const openRes = handleReplWorkerRequest({
    requestId: "req-1",
    sessionId: "lang-demo-f",
    operation: "open",
  });
  assert.equal(openRes.status, "ok");

  const badRes = handleReplWorkerRequest({
    requestId: "req-2",
    sessionId: "lang-demo-f",
    expectedRevision: openRes.revision,
    operation: "define",
    arguments: {
      source: `type Cue = | Kick | Snare\nfn hit(c: Cue) -> num { match c { Kick => 36 } }`,
    },
  });
  assert.equal(badRes.status, "validation_error");
  const terminalMsg = formatTerminalResponse(badRes);
  assert.ok(terminalMsg.includes("Simon Says:"), terminalMsg);

  const fixedRes = handleReplWorkerRequest({
    requestId: "req-3",
    sessionId: "lang-demo-f",
    expectedRevision: openRes.revision,
    operation: "define",
    arguments: {
      source: `type Cue = | Kick | Snare\nfn hit(c: Cue) -> num { match c { Kick => 36, Snare => 38 } }`,
    },
  });
  assert.equal(fixedRes.status, "ok", JSON.stringify(fixedRes));

  const evalRes = handleReplWorkerRequest({
    requestId: "req-4",
    sessionId: "lang-demo-f",
    expectedRevision: fixedRes.revision,
    operation: "eval",
    arguments: { expr: `hit(Snare)` },
  });
  assert.equal(evalRes.status, "ok", JSON.stringify(evalRes));
  assert.equal(evalRes.value, 38);
});
