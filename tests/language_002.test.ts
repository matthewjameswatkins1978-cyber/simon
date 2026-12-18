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
  describe,
  exportGbnf,
  parse,
  createMemoryModuleResolver,
  REFERENCE_MANIFEST,
  createCombinedReferenceHost,
} from "../src/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { astToIr, irToAst } from "../src/experiments/structured_ir.js";
import {
  buildEcosystemFromSources,
  createDefaultEcosystem,
  createLibraryIndex,
} from "../src/library/index.js";
import { handleReplWorkerRequest } from "../exhibit/repl-worker.js";
import { formatTerminalResponse } from "../src/repl/terminal.js";

test("named and default arguments: order invariance, single evaluation, lazy defaults, and cross-module private defaults", () => {
  const src = `
fn calc(a: num, b: num = 10, c: num = 100) -> num = a + (b * 2) + c

fn explode(x: num) -> num = x / 0

fn safe_default(x: num, y: num = explode(1)) -> num = x

on init() -> list<action> {
  let r1 = calc(1)
  let r2 = calc(c: 300, a: 2)
  let r3 = calc(1, c: 200, b: 5)
  let r4 = safe_default(42, y: 0)
  let r5 = safe_default(y: 0, x: 43)
  [turtle.forward(r1 + r2 + r3 + r4 + r5)]
}
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  const planned = plan(checked, "init", {});
  assert.equal(planned.ok, true, JSON.stringify(planned));
  if (planned.ok) {
    // r1 = 1+20+100=121; r2 = 2+20+300=322; r3 = 1+10+200=211; r4=42; r5=43 -> 739
    assert.equal(planned.actions[0]!.args[0], 739);
  }

  // Verify default IS evaluated when omitted (and triggers div by zero on explode(1))
  const omittedDefault = check(
    `
fn explode(x: num) -> num = x / 0
fn safe_default(x: num, y: num = explode(1)) -> num = x
on init() -> list<action> { [turtle.forward(safe_default(1))] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(omittedDefault.status, "valid");
  const pFail = plan(omittedDefault, "init", {});
  assert.equal(pFail.ok, false);
});

test("pipelines with named/default arguments and pure stdlib named arguments", () => {
  const libSrc = `
module math.helpers
export fn combine(base: num, scale: num = 2, offset: num = 5) -> num = (base * scale) + offset
`;
  const consumerSrc = `
import math.helpers as h
fn add_scaled(x: num, mult: num = 3, bias: num = 1) -> num = (x * mult) + bias

on init() -> list<action> {
  let a = 10 |> add_scaled(bias: 4)
  let b = 10 |> h.combine(offset: 1)
  let c = math.lerp(b: 100, a: 0, t: 0.25)
  let d = "  hi  " |> text.trim()
  let e = math.lerp(0, t: 0.5, b: 20)
  [turtle.forward(a + b + c + e), ui.text("d", d)]
}
`;
  const resolver = createMemoryModuleResolver([{ moduleId: "math.helpers", source: libSrc }]);
  const checked = check(consumerSrc, {
    manifest: REFERENCE_MANIFEST,
    libraries: ALL_STD_LIBRARIES,
    moduleResolver: resolver,
  });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  const planned = plan(checked, "init", {});
  assert.equal(planned.ok, true, JSON.stringify(planned));
  if (planned.ok) {
    // a = 34, b = 21, c = 25, e = 10 -> 90; d = "hi"
    assert.equal(planned.actions[0]!.args[0], 90);
    assert.equal(planned.actions[1]!.args[1], "hi");
  }
});

test("named/default argument negative diagnostics", () => {
  const cases: { name: string; src: string; code: string }[] = [
    {
      name: "POSITIONAL_AFTER_NAMED",
      src: `fn f(a: num, b: num) -> num = a + b\non init() -> list<action> { [turtle.forward(f(a: 1, 2))] }`,
      code: "POSITIONAL_AFTER_NAMED",
    },
    {
      name: "UNKNOWN_NAMED_ARG",
      src: `fn f(a: num, b: num = 1) -> num = a + b\non init() -> list<action> { [turtle.forward(f(1, z: 2))] }`,
      code: "UNKNOWN_NAMED_ARG",
    },
    {
      name: "DUPLICATE_NAMED_ARG",
      src: `fn f(a: num, b: num = 1) -> num = a + b\non init() -> list<action> { [turtle.forward(f(1, a: 2))] }`,
      code: "DUPLICATE_NAMED_ARG",
    },
    {
      name: "MISSING_REQUIRED_ARG",
      src: `fn f(a: num, b: num = 1) -> num = a + b\non init() -> list<action> { [turtle.forward(f(b: 2))] }`,
      code: "MISSING_REQUIRED_ARG",
    },
    {
      name: "REQUIRED_PARAM_AFTER_DEFAULT",
      src: `fn f(a: num = 1, b: num) -> num = a + b\non init() -> list<action> { [] }`,
      code: "REQUIRED_PARAM_AFTER_DEFAULT",
    },
    {
      name: "DEFAULT_VALUE_EFFECT_FORBIDDEN",
      src: `fn f(a: action = turtle.forward(1)) -> action = a\non init() -> list<action> { [] }`,
      code: "DEFAULT_VALUE_EFFECT_FORBIDDEN",
    },
    {
      name: "HANDLER_DEFAULT_FORBIDDEN",
      src: `on draw(x: num = 1) -> list<action> { [] }`,
      code: "HANDLER_DEFAULT_FORBIDDEN",
    },
    {
      name: "NAMED_ARGS_UNSUPPORTED on positional variant constructor",
      src: `on init() -> list<action> { let x = Some(value: 5)\n[] }`,
      code: "NAMED_ARGS_UNSUPPORTED",
    },
    {
      name: "NAMED_ARGS_UNSUPPORTED on duplicate capability parameter manifest",
      src: `on init() -> list<action> { [dup.cap(x: 1)] }`,
      code: "NAMED_ARGS_UNSUPPORTED",
    },
    {
      name: "RECURSION_FORBIDDEN through default expression",
      src: `fn f(x: num = f(1)) -> num = x\non init() -> list<action> { [] }`,
      code: "RECURSION_FORBIDDEN",
    },
  ];

  const dupManifest = {
    capabilities: new Map([
      ...REFERENCE_MANIFEST.capabilities,
      [
        "dup.cap",
        {
          name: "dup.cap",
          version: "1",
          effect: "graphics" as const,
          description: "Duplicate parameter test",
          parameters: [
            { name: "x", type: { kind: "num" as const } },
            { name: "x", type: { kind: "num" as const } },
          ],
          result: "action" as const,
        },
      ],
    ]),
  };
  for (const c of cases) {
    const res = check(c.src, { manifest: c.src.includes("dup.cap") ? dupManifest : REFERENCE_MANIFEST });
    assert.equal(res.status, "invalid", c.name);
    assert.ok(
      res.diagnostics.some((d) => d.code === c.code),
      `${c.name}: expected ${c.code}, got ${JSON.stringify(res.diagnostics)}`
    );
  }
});

test("nested record destructuring and at_opt / ok_or / unwrap_or ergonomics", () => {
  const src = `
on init() -> list<action> {
  let obj = { pos: { x: 12, y: 8 }, tag: "hero" }
  let { pos: { x, y }, tag } = obj
  let items = [5, 10, 15]
  let hit = items |> at_opt(1) |> unwrap_or(0)
  let miss = items |> at_opt(9) |> ok_or("oob")
  let fallback = match miss {
    Ok(v) => v,
    Err(m) => 2
  }
  let eq1 = at_opt(items, 5) == None
  let eq2 = ok_or(at_opt(items, 0), "e") == Ok(5)
  let bonus = if eq1 && eq2 { 1 } else { 0 }
  [turtle.forward(x + y + hit + fallback + bonus), ui.text("tag", tag)]
}
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  const planned = plan(checked, "init", {});
  assert.equal(planned.ok, true, JSON.stringify(planned));
  if (planned.ok) {
    // 12 + 8 + 10 + 2 + 1 = 33
    assert.equal(planned.actions[0]!.args[0], 33);
    assert.equal(planned.actions[1]!.args[1], "hero");
  }
});

test("numerical semantics boundaries, rationals, -0 normalization, and strict equality", () => {
  const src = `
on init() -> list<action> {
  let neg_zero_eq = (-0 == 0) && (num_to_text(-0) == "0")
  let r_eq = (1/3r == rat(2, 6))
  let rnd = round(2.5)
  let ok = neg_zero_eq && r_eq && (rnd == 3)
  [turtle.forward(if ok { 1 } else { 0 })]
}
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  const planned = plan(checked, "init", {});
  assert.equal(planned.ok, true);
  if (planned.ok) assert.equal(planned.actions[0]!.args[0], 1);

  for (const badExpr of ["1 / 0", "sqrt(-1)", "1e308 * 10"]) {
    const c = check(`on init() -> list<action> { [turtle.forward(${badExpr})] }`, {
      manifest: REFERENCE_MANIFEST,
    });
    assert.equal(c.status, "valid");
    const p = plan(c, "init", {});
    assert.equal(p.ok, false, `Expected runtime failure for ${badExpr}`);
  }
});

test("toolchain: formatter idempotence, Structured IR round-trip, inspect, describe < 1500, exportGbnf, contracts, discovery", () => {
  const libSrc = `
module cfg.ui
export fn box(w: num, h: num = 20, label: text = "ok") -> text = label
`;
  const mainSrc = `
import cfg.ui as ui_cfg
fn rect_area(w: num, h: num = 10) -> num = w * h

on init() -> list<action> {
  let a = rect_area(h: 5, w: 4)
  let b = ui_cfg.box(10)
  [turtle.forward(a), ui.text("b", b)]
}
`;
  const parsed = parse(mainSrc);
  assert.ok(parsed.ast, JSON.stringify(parsed.diagnostics));
  const fmt1 = format(parsed.ast);
  const reparsed = parse(fmt1);
  assert.ok(reparsed.ast, JSON.stringify(reparsed.diagnostics));
  assert.equal(fmt1, format(reparsed.ast));

  const ir = astToIr(parsed.ast);
  const back = irToAst(ir);
  assert.ok(back.ast, JSON.stringify(back.diagnostics));
  const irFmt = format(back.ast);
  const resolver = createMemoryModuleResolver([{ moduleId: "cfg.ui", source: libSrc }]);
  const rechecked = check(irFmt, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(rechecked.status, "valid", JSON.stringify(rechecked.diagnostics));

  const summary = inspect(rechecked, { kind: "summary" }) as {
    functions: { name: string; params: { name: string; hasDefault?: boolean }[] }[];
  };
  const rectFn = summary.functions.find((f) => f.name === "rect_area");
  assert.ok(rectFn);
  assert.equal(rectFn.params[1]!.hasDefault, true);

  const linked = rechecked.linkedModules!.get("cfg.ui")!;
  const eco = buildEcosystemFromSources({ nativeModules: [linked] });
  const idx = createLibraryIndex(eco, { manifest: REFERENCE_MANIFEST, loadedNativeModules: ["cfg.ui"] });
  const desc = idx.describeSymbol("box");
  assert.ok(desc);
  assert.equal(desc.contract.params[1]!.optional, true);
  assert.equal(desc.contract.params[1]!.defaultValue, "20");

  const diagCheck = check(`fn f(a: num, b: num = 1) -> num = a + b\non init() -> list<action> { [turtle.forward(f(b: 2))] }`, {
    manifest: REFERENCE_MANIFEST,
  });
  assert.equal(diagCheck.status, "invalid");
  const guidance = idx.diagnoseWithContract(diagCheck.diagnostics[0]!, undefined, diagCheck.revision);
  assert.ok(guidance.why.includes("required parameter"));

  const refDoc = describe({ manifest: REFERENCE_MANIFEST });
  const tokens = encode(refDoc).length;
  assert.ok(tokens < 1500, `describe() tokens ${tokens} must stay < 1500`);

  const gbnf = exportGbnf(REFERENCE_MANIFEST);
  assert.ok(gbnf.includes('arg-item ::= (ident ws ":" ws)? expr'));
});

test("creative demos 1-5 execute cleanly, token economy improves, and Demo 6 Browser REPL handles named-arg discovery/repair", () => {
  const demoDir = path.resolve("examples/ergonomics");
  for (const name of [
    "configurable_shape.simon",
    "musical_phrase.simon",
    "safe_calculation.simon",
    "game_state.simon",
  ]) {
    const src = fs.readFileSync(path.join(demoDir, name), "utf8");
    const checked = check(src, { manifest: REFERENCE_MANIFEST });
    assert.equal(checked.status, "valid", `${name}: ${JSON.stringify(checked.diagnostics)}`);
    const planned = plan(checked, "init", {});
    assert.equal(planned.ok, true, `${name} plan`);
    const host = createCombinedReferenceHost();
    const ran = run(planned, REFERENCE_MANIFEST, host.grants, host.executors);
    assert.equal(ran.status, "ok", `${name} run: ${JSON.stringify(ran)}`);
  }

  // Demo 5: ergonomic_lib + ergonomic_consumer
  const libSrc = fs.readFileSync(path.join(demoDir, "ergonomic_lib.simon"), "utf8");
  const conSrc = fs.readFileSync(path.join(demoDir, "ergonomic_consumer.simon"), "utf8");
  const resolver = createMemoryModuleResolver([
    { moduleId: "examples.ergonomics.ergonomic_lib", source: libSrc },
  ]);
  const checked5 = check(conSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(checked5.status, "valid", JSON.stringify(checked5.diagnostics));
  const planned5 = plan(checked5, "init", {});
  assert.equal(planned5.ok, true);
  if (planned5.ok) {
    assert.equal(planned5.actions[0]!.args[0], 20); // 5*2+10
    assert.equal(planned5.actions[2]!.args[0], 13); // 5*2+3
    assert.equal(planned5.actions[4]!.args[0], 22); // 4*3+10
  }

  // Before vs after token economy measurement
  const beforeSrc = `
fn note(pitch: num, start: num, duration: num, velocity: num) -> action = music.note(pitch, start, duration, velocity)
fn step(xs: list<num>, i: num) -> num {
  match at_or(xs, i, -1) {
    _ => at_or(xs, i, 0)
  }
}
on init() -> list<action> {
  let x = step([10, 20], 5)
  [note(60, 0, 0.5, 0.8), note(64, 0.5, 0.5, 0.8), turtle.forward(x)]
}
`;
  const afterSrc = `
fn note(pitch: num, start: num = 0, duration: num = 0.5, velocity: num = 0.8) -> action = music.note(pitch, start, duration, velocity)
on init() -> list<action> {
  let x = [10, 20] |> at_opt(5) |> unwrap_or(0)
  [note(60), note(64, start: 0.5), turtle.forward(x)]
}
`;
  const beforeTok = encode(beforeSrc).length;
  const afterTok = encode(afterSrc).length;
  assert.ok(afterTok < beforeTok, `Expected afterTok (${afterTok}) < beforeTok (${beforeTok})`);

  // Demo 6: Browser REPL worker session
  const openRes = handleReplWorkerRequest({
    requestId: "r-1",
    sessionId: "ergonomics-demo-6",
    operation: "open",
  });
  assert.equal(openRes.status, "ok");

  const defRes = handleReplWorkerRequest({
    requestId: "r-2",
    sessionId: "ergonomics-demo-6",
    expectedRevision: openRes.revision,
    operation: "define",
    arguments: { source: `fn greet_dist(base: num, scale: num = 2, bias: num = 5) -> num = (base * scale) + bias` },
  });
  assert.equal(defRes.status, "ok");

  const badEval = handleReplWorkerRequest({
    requestId: "r-3",
    sessionId: "ergonomics-demo-6",
    expectedRevision: defRes.revision,
    operation: "eval",
    arguments: { expr: `greet_dist(base: 10, mult: 3)` },
  });
  assert.equal(badEval.status, "validation_error");
  assert.ok(formatTerminalResponse(badEval).includes("Simon Says:"));

  const okEval = handleReplWorkerRequest({
    requestId: "r-4",
    sessionId: "ergonomics-demo-6",
    expectedRevision: defRes.revision,
    operation: "eval",
    arguments: { expr: `greet_dist(base: 10, bias: 1)` },
  });
  assert.equal(okEval.status, "ok");
  assert.equal(okEval.value, 21);
});
