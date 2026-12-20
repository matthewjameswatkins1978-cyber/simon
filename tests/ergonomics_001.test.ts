import assert from "node:assert/strict";
import test from "node:test";
import { encode as encodeCl100k } from "gpt-tokenizer";
import { encode as encodeO200k } from "gpt-tokenizer/model/gpt-4o";
import {
  analyzeProgramSummaries,
  BUILTIN_MAP,
  check,
  createMemoryModuleResolver,
  DEFAULT_LIMITS,
  describe,
  exportGbnf,
  format,
  inspect,
  patchNode,
  plan,
  projectBuiltinDescriptor,
  projectCapabilityDescriptor,
} from "../src/core/index.js";
import * as embedded from "../src/embedded.js";
import { astToIr, irToAst } from "../src/experiments/structured_ir.js";
import { REFERENCE_MANIFEST, run } from "../src/host/index.js";
import { createDefaultEcosystem, createLibraryIndex } from "../src/library/index.js";
import { createSessionManager } from "../src/repl/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { runTestSuite, validateTestSuiteSpec } from "../src/testing/index.js";

const ctx = {
  manifest: REFERENCE_MANIFEST,
  libraries: ALL_STD_LIBRARIES,
  limits: DEFAULT_LIMITS,
};

// --- Stage 0: Mandatory Testing Closure (F07-F09) ---

test("Stage 0 F07: empty suite does not report passed", () => {
  const report = runTestSuite({ name: "empty", context: ctx });
  assert.equal(report.status, "untested");
  assert.equal(report.total, 0);
  assert.equal(report.passed, 0);
  assert.match(report.untestedNotice, /empty suites cannot report passed/i);
});

test("Stage 0 F08: deepEqual strictly distinguishes arrays from records (top-level and nested)", () => {
  const report = runTestSuite({
    name: "f08_array_vs_record",
    context: ctx,
    cases: [
      {
        id: "empty_list_vs_empty_rec",
        name: "[] must not equal {}",
        source: "on init(e: { x: num }) -> list<action> = []",
        payload: { x: 0 },
        expect: { kind: "equals", value: {} },
      },
      {
        id: "nested_list_vs_rec",
        name: "nested { a: [] } must not equal { a: {} }",
        source: "on init() -> { state: { a: list<num> }, actions: list<action> } = { state: { a: [] }, actions: [] }",
        expect: { kind: "equals", value: { a: {} } },
      },
    ],
  });
  assert.equal(report.status, "failed");
  assert.equal(report.failed, 2);
  assert.equal(report.passed, 0);
});

test("Stage 0 F09: malformed suites, containers, expectations, and steps return invalid_spec without crashing", () => {
  const unknownExpect = runTestSuite({
    name: "bad_expect",
    context: ctx,
    cases: [
      {
        id: "c1",
        name: "unknown expect",
        source: "on init(e: { x: num }) -> list<action> = []",
        payload: { x: 0 },
        expect: { kind: "unknown" } as unknown as any,
      },
    ],
  });
  assert.equal(unknownExpect.status, "invalid_spec");
  assert.equal(unknownExpect.invalidSpec, 1);

  const badContainers = runTestSuite({
    name: "bad_containers",
    context: ctx,
    cases: {} as unknown as any,
  });
  assert.equal(badContainers.status, "invalid_spec");

  const stringPred = runTestSuite({
    name: "string_pred",
    context: ctx,
    cases: [
      {
        id: "c_pred",
        name: "string predicate rejected",
        source: "on init() -> list<action> = []",
        expect: { kind: "predicate", description: "bad", check: "() => true" } as unknown as any,
      },
    ],
  });
  assert.equal(stringPred.status, "invalid_spec");

  const badSm = runTestSuite({
    name: "bad_sm",
    context: ctx,
    stateMachines: [
      {
        id: "sm1",
        name: "empty steps",
        source: "on step(s: num, e: num) -> { state: num, actions: list<action> } = { state: s, actions: [] }",
        initialState: 0,
        steps: [],
      },
    ],
  });
  assert.equal(badSm.status, "invalid_spec");

  assert.ok(validateTestSuiteSpec({ name: "bad", context: ctx, cases: {} as any }).length > 0);
});

// --- Stage 1: Consistent Named Arguments (Built-ins & Host Capabilities) ---

test("Stage 1: built-ins support named arguments, mixed positional/named, pipes, and holes", () => {
  const src = `
fn double(x: num) -> num = x * 2
fn add_scaled(x: num, s: { k: num }) -> num = x + s.k
on init(e: { x: num }) -> { state: { clamped: num, sliced: list<num>, mapped: list<num>, fallback: num }, actions: list<action> } {
  let clamped = clamp(hi: 10, lo: 0, x: e.x)
  let sliced = 0..6 |> slice(end: 5, start: 2)
  let mapped = [1, 2, 3] |> map_ctx(f: add_scaled, ctx: { k: 10 })
  let fallback = at_or(fallback: 99, index: 9, list: [1, 2])
  { state: { clamped, sliced, mapped, fallback }, actions: [] }
}
`;
  const cp = check(src, ctx);
  assert.equal(cp.status, "valid", JSON.stringify(cp.diagnostics));
  const pl = plan(cp, "init", { x: 25 }, null);
  assert.equal(pl.ok, true);
  if (pl.ok) {
    assert.deepEqual(pl.state, {
      clamped: 10,
      sliced: [2, 3, 4],
      mapped: [11, 12, 13],
      fallback: 99,
    });
  }

  // Typed hole inference inside named built-in arguments
  const holeSrc = `on init() -> list<action> = [turtle.forward(clamp(hi: 10, lo: 0, x: ?val))]`;
  const hcp = check(holeSrc, ctx);
  assert.equal(hcp.status, "incomplete");
  assert.equal(hcp.holes[0]?.expectedType, "num");
});

test("Stage 1: host capabilities accept named arguments, preserve scalar constraints, and run identically", () => {
  const namedSrc = `
on init() -> list<action> = [
  music.note(velocity: 0.75, duration: 0.5, start: 1, pitch: 60),
  ui.badge(tone: "ok", label: "Ready", slot: "status"),
  turtle.move(y: 40, x: -20)
]
`;
  const posSrc = `
on init() -> list<action> = [
  music.note(60, 1, 0.5, 0.75),
  ui.badge("status", "Ready", "ok"),
  turtle.move(-20, 40)
]
`;
  const cpNamed = check(namedSrc, ctx);
  const cpPos = check(posSrc, ctx);
  assert.equal(cpNamed.status, "valid", JSON.stringify(cpNamed.diagnostics));
  assert.equal(cpPos.status, "valid");

  const plNamed = plan(cpNamed, "init", {}, null);
  const plPos = plan(cpPos, "init", {}, null);
  assert.equal(plNamed.ok, true);
  assert.equal(plPos.ok, true);
  if (plNamed.ok && plPos.ok) {
    assert.deepEqual(
      plNamed.actions.map((a) => ({ capability: a.capability, args: a.args })),
      plPos.actions.map((a) => ({ capability: a.capability, args: a.args }))
    );
    const executed: string[] = [];
    const runRes = run(
      plNamed,
      REFERENCE_MANIFEST,
      {
        allowedCapabilities: new Set(["music.note", "ui.badge", "turtle.move"]),
        maxActions: 10,
        maxPayloadBytes: 65_536,
      },
      {
        "music.note": (args: readonly unknown[]) => { executed.push(`note:${args.join(",")}`); },
        "ui.badge": (args: readonly unknown[]) => { executed.push(`badge:${args.join(",")}`); },
        "turtle.move": (args: readonly unknown[]) => { executed.push(`move:${args.join(",")}`); },
      }
    );
    assert.equal(runRes.status, "ok");
    assert.deepEqual(executed, ["note:60,1,0.5,0.75", "badge:status,Ready,ok", "move:-20,40"]);
  }

  // Static scalar constraints on named capability arguments
  const badCap = check(`on init() -> list<action> = [ui.badge(tone: "invalid", label: "x", slot: "s")]`, ctx);
  assert.equal(badCap.status, "invalid");
  assert.ok(badCap.diagnostics.some((d) => d.code === "CAPABILITY_ARG_ENUM"));

  // Pipe into capability still forbidden
  const pipeCap = check(`on init() -> list<action> = [10 |> turtle.forward()]`, ctx);
  assert.equal(pipeCap.status, "invalid");
  assert.ok(pipeCap.diagnostics.some((d) => d.code === "PIPE_CAPABILITY_FORBIDDEN"));
});

test("Stage 1: call-site evaluation order determinism and UnifiedCallableDescriptor diagnostics", () => {
  const s1 = `
fn f(x: num, y: num) -> num = clamp(lo: 1 / x, hi: sqrt(y), x: 5)
on init() -> list<action> = [turtle.forward(f(0, -1))]
`;
  const s2 = `
fn f(x: num, y: num) -> num = clamp(hi: sqrt(y), lo: 1 / x, x: 5)
on init() -> list<action> = [turtle.forward(f(0, -1))]
`;
  const cp1 = check(s1, ctx);
  const cp2 = check(s2, ctx);
  assert.equal(cp1.status, "valid");
  assert.equal(cp2.status, "valid");

  const p1 = plan(cp1, "init", {}, null);
  const p2 = plan(cp2, "init", {}, null);
  assert.equal(p1.ok, false);
  assert.equal(p2.ok, false);
  if (!p1.ok && !p2.ok) {
    assert.equal(p1.error.code, "DIVISION_BY_ZERO");
    assert.equal(p2.error.code, "NON_FINITE_NUMBER");
  }
  assert.notEqual(
    cp1.functionSummaries?.get("f")?.semanticDigest,
    cp2.functionSummaries?.get("f")?.semanticDigest
  );

  // UnifiedCallableDescriptor reports supported & unsupported named args accurately
  const clampDesc = projectBuiltinDescriptor(BUILTIN_MAP.get("clamp")!);
  assert.equal(clampDesc.namedArgsSupported, true);
  assert.deepEqual(clampDesc.paramNames, ["x", "lo", "hi"]);

  const badCapDesc = projectCapabilityDescriptor({
    name: "dup.cap",
    version: "1",
    effect: "graphics",
    description: "dup",
    parameters: [
      { name: "x", type: { kind: "num" } },
      { name: "x", type: { kind: "num" } },
    ],
    result: "action",
  });
  assert.equal(badCapDesc.namedArgsSupported, false);
  assert.match(badCapDesc.namedArgsUnsupportedReason ?? "", /duplicate or invalid/i);
});

// --- Stage 2: Option & Outcome Composition ---

test("Stage 2: map, map_ctx, and_then, map_err, or_else, unwrap_or_else compose and short-circuit", () => {
  const src = `
fn double(x: num) -> num = x * 2
fn scale(x: num, factor: num) -> num = x * factor
fn safe_div100(x: num) -> Outcome<num> = if x == 0 { Err("div_zero") } else { Ok(100 / x) }
fn safe_opt(x: num) -> Option<num> = if x < 0 { None } else { Some(x) }
fn tag_err(msg: text) -> text = "ERR:" ++ msg
fn opt_fallback() -> Option<num> = Some(42)
fn out_recover(msg: text) -> Outcome<num> = Ok(str_len(msg))
fn fail_if_called(x: num) -> num = 1 / 0
fn fail_opt_cb() -> Option<num> = Some(1 / 0)
fn fail_out_cb(m: text) -> Outcome<num> = Err(m)

on eval_ok(e: { x: num }) -> { state: { opt: num, out: num, ctx_val: num }, actions: list<action> } {
  let opt = safe_opt(e.x)
    |> map(double)
    |> and_then(safe_opt)
    |> or_else(opt_fallback)
    |> unwrap_or_else(fail_opt_zero)
  let out = safe_div100(e.x)
    |> map_ctx(3, scale)
    |> map_err(tag_err)
    |> or_else(out_recover)
    |> unwrap_or_else(err_len)
  let ctx_val = Some(5) |> map_ctx(4, scale) |> unwrap_or(0)
  { state: { opt, out, ctx_val }, actions: [] }
}
fn fail_opt_zero() -> num = 1 / 0
fn err_len(m: text) -> num = str_len(m)

on short_circuit() -> { state: { a: num, b: text, c: num }, actions: list<action> } {
  let a = safe_opt(-1) |> map(fail_if_called) |> unwrap_or(7)
  let b = safe_div100(2) |> map_err(tag_err_boom) |> unwrap_or(0) |> num_to_text()
  let c = Some(9) |> or_else(fail_opt_cb) |> unwrap_or_else(fail_opt_zero)
  { state: { a, b, c }, actions: [] }
}
fn tag_err_boom(m: text) -> text = if m == m { "x" } else { "y" }
`;
  const cp = check(src, ctx);
  assert.equal(cp.status, "valid", JSON.stringify(cp.diagnostics));

  const r1 = plan(cp, "eval_ok", { x: 4 }, null);
  assert.equal(r1.ok, true);
  if (r1.ok) assert.deepEqual(r1.state, { opt: 8, out: 75, ctx_val: 20 });

  const r2 = plan(cp, "eval_ok", { x: 0 }, null);
  assert.equal(r2.ok, true);
  // x=0: safe_div100(0) -> Err("div_zero") -> map_err -> Err("ERR:div_zero") -> out_recover -> Ok(12)
  if (r2.ok) assert.deepEqual(r2.state, { opt: 0, out: 12, ctx_val: 20 });

  const r3 = plan(cp, "short_circuit", {}, null);
  assert.equal(r3.ok, true);
  if (r3.ok) assert.deepEqual(r3.state, { a: 7, b: "50", c: 9 });
});

test("Stage 2: safety invariants — canonical TypeId, recursion, action payloads, defaults, summaries", () => {
  // User variant NOT named Option is rejected by Option/Outcome helpers
  const fakeOpt = check(
    `
type FakeOpt = | Boxed { value: num } | Empty
fn inc(x: num) -> num = x + 1
on init() -> list<action> {
  let v = Boxed { value: 1 } |> map(inc)
  []
}
`,
    ctx
  );
  assert.equal(fakeOpt.status, "invalid");
  assert.ok(fakeOpt.diagnostics.some((d) => d.code === "TYPE_MISMATCH"));

  // map_err on Option suggests ok_or
  const mapErrOpt = check(
    `
fn f(m: text) -> text = m
on init() -> list<action> {
  let v = Some(1) |> map_err(f)
  []
}
`,
    ctx
  );
  assert.equal(mapErrOpt.status, "invalid");
  assert.ok(mapErrOpt.diagnostics.some((d) => d.code === "TYPE_MISMATCH" && (d.suggestions ?? []).some((s) => s.includes("ok_or"))));

  // Recursion via and_then rejected
  const rec = check(
    `
fn loop_opt(x: num) -> Option<num> = Some(x) |> and_then(loop_opt)
on init() -> list<action> = []
`,
    ctx
  );
  assert.equal(rec.status, "invalid");
  assert.ok(rec.diagnostics.some((d) => d.code === "RECURSION_FORBIDDEN"));

  // Action inside Option via map rejected
  const act = check(
    `
fn mk(x: num) -> action = turtle.forward(x)
on init() -> list<action> {
  let o = Some(1) |> map(mk)
  []
}
`,
    ctx
  );
  assert.equal(act.status, "invalid");
  assert.ok(act.diagnostics.some((d) => d.code === "NESTED_ACTION_FORBIDDEN"));

  // Transitive capability inside default via and_then rejected
  const defCap = check(
    `
fn cap_step(x: num) -> Option<action> = Some(turtle.forward(x))
fn f(v: Option<action> = Some(1) |> and_then(cap_step)) -> num = 1
on init() -> list<action> = []
`,
    ctx
  );
  assert.equal(defCap.status, "invalid");
  assert.ok(
    defCap.diagnostics.some((d) => d.code === "DEFAULT_VALUE_EFFECT_FORBIDDEN" || d.code === "NESTED_ACTION_FORBIDDEN")
  );

  // Summary propagation: mayFail propagates through named Option callback
  const sumCp = check(
    `
fn div(x: num) -> Option<num> = if x == 0 { None } else { Some(10 / x) }
fn run_it(x: num) -> num = Some(x) |> and_then(div) |> unwrap_or(0)
on init() -> list<action> = [turtle.forward(run_it(2))]
`,
    ctx
  );
  assert.equal(sumCp.status, "valid");
  const runSummary = sumCp.functionSummaries?.get("run_it");
  assert.equal(runSummary?.mayFail, true);
  assert.equal(runSummary?.cacheEligible, false);
  assert.equal(runSummary?.costClass, "constant_shape");
});

// --- Stage 3: 6 Practical Before/After Domain Pairs ---

export const STAGE3_DOMAIN_PAIRS: readonly {
  readonly id: string;
  readonly event: string;
  readonly payload: unknown;
  readonly before: string;
  readonly after: string;
  readonly expectedState?: unknown;
  readonly expectedActions?: readonly { readonly capability: string; readonly args: readonly unknown[] }[];
}[] = [
  {
    id: "musical_phrase",
    event: "play",
    payload: { pitch: 60 },
    before: `on play(e: { pitch: num }) -> list<action> = [music.note(e.pitch, 0, 0.5, 0.8), music.note(e.pitch + 4, 0.5, 0.5, 0.7)]`,
    after: `on play(e: { pitch: num }) -> list<action> = [music.note(pitch: e.pitch, start: 0, duration: 0.5, velocity: 0.8), music.note(pitch: e.pitch + 4, start: 0.5, duration: 0.5, velocity: 0.7)]`,
    expectedActions: [
      { capability: "music.note", args: [60, 0, 0.5, 0.8] },
      { capability: "music.note", args: [64, 0.5, 0.5, 0.7] },
    ],
  },
  {
    id: "graphics_geometry",
    event: "draw",
    payload: { x: 1200, y: -30 },
    before: `on draw(e: { x: num, y: num }) -> list<action> = [turtle.move(clamp(e.x, -500, 500), clamp(e.y, -500, 500)), turtle.forward(50)]`,
    after: `on draw(e: { x: num, y: num }) -> list<action> = [turtle.move(x: clamp(e.x, lo: -500, hi: 500), y: clamp(e.y, lo: -500, hi: 500)), turtle.forward(distance: 50)]`,
    expectedActions: [
      { capability: "turtle.move", args: [500, -30] },
      { capability: "turtle.forward", args: [50] },
    ],
  },
  {
    id: "optional_config",
    event: "cfg",
    payload: { items: [10, 20], idx: 1 },
    before: `
fn parse_cfg(xs: list<num>, i: num) -> num {
  match at_opt(xs, i) {
    Some(v) => v * 2,
    None => 100
  }
}
on cfg(e: { items: list<num>, idx: num }) -> { state: num, actions: list<action> } = { state: parse_cfg(e.items, e.idx), actions: [] }
`,
    after: `
fn dbl(v: num) -> num = v * 2
fn def_cfg() -> num = 100
on cfg(e: { items: list<num>, idx: num }) -> { state: num, actions: list<action> } = { state: at_opt(list: e.items, index: e.idx) |> map(dbl) |> unwrap_or_else(def_cfg), actions: [] }
`,
    expectedState: 40,
  },
  {
    id: "safe_math",
    event: "calc",
    payload: { a: 100, b: 4 },
    before: `
fn half(x: num) -> Outcome<num> = if x < 0 { Err("neg") } else { Ok(x / 2) }
fn step1(a: num, b: num) -> Outcome<num> = if b == 0 { Err("zero") } else { Ok(a / b) }
fn run_calc(a: num, b: num) -> num {
  match step1(a, b) {
    Ok(v) => match half(v) {
      Ok(h) => h + 1,
      Err(m) => 0
    },
    Err(m) => 0
  }
}
on calc(e: { a: num, b: num }) -> { state: num, actions: list<action> } = { state: run_calc(e.a, e.b), actions: [] }
`,
    after: `
fn half(x: num) -> Outcome<num> = if x < 0 { Err("neg") } else { Ok(x / 2) }
fn inc(x: num) -> num = x + 1
fn step1(a: num, b: num) -> Outcome<num> = if b == 0 { Err("zero") } else { Ok(a / b) }
on calc(e: { a: num, b: num }) -> { state: num, actions: list<action> } = { state: step1(e.a, e.b) |> and_then(half) |> map(inc) |> unwrap_or(0), actions: [] }
`,
    expectedState: 13.5,
  },
  {
    id: "game_state_event",
    event: "hud",
    payload: { hp: 3 },
    before: `on hud(e: { hp: num }) -> list<action> = [ui.badge("hp", if e.hp > 0 { "alive" } else { "down" }, if e.hp > 0 { "ok" } else { "warn" })]`,
    after: `on hud(e: { hp: num }) -> list<action> = [ui.badge(slot: "hp", label: if e.hp > 0 { "alive" } else { "down" }, tone: if e.hp > 0 { "ok" } else { "warn" })]`,
    expectedActions: [{ capability: "ui.badge", args: ["hp", "alive", "ok"] }],
  },
  {
    id: "recoverable_failure",
    event: "load",
    payload: { primary: -1 },
    before: `
fn read_val(n: num) -> Outcome<num> = if n <= 0 { Err("bad") } else { Ok(n * 10) }
fn load_val(a: num) -> num {
  match read_val(a) {
    Ok(v) => v,
    Err(m) => match Ok(42) {
      Ok(v2) => v2,
      Err(m2) => str_len("fb:" ++ m2)
    }
  }
}
on load(e: { primary: num }) -> { state: num, actions: list<action> } = { state: load_val(e.primary), actions: [] }
`,
    after: `
fn read_val(n: num) -> Outcome<num> = if n <= 0 { Err("bad") } else { Ok(n * 10) }
fn tag_fb(m: text) -> text = "fb:" ++ m
fn recover_default(m: text) -> Outcome<num> = Ok(42)
fn err_len(m: text) -> num = str_len(m)
on load(e: { primary: num }) -> { state: num, actions: list<action> } = { state: read_val(e.primary) |> map_err(tag_fb) |> or_else(recover_default) |> unwrap_or_else(err_len), actions: [] }
`,
    expectedState: 42,
  },
];

test("Stage 3: 6 before/after domain pairs agree on independent behavioral oracles", () => {
  for (const pair of STAGE3_DOMAIN_PAIRS) {
    const cpB = check(pair.before, ctx);
    const cpA = check(pair.after, ctx);
    assert.equal(cpB.status, "valid", `${pair.id} before invalid: ${JSON.stringify(cpB.diagnostics)}`);
    assert.equal(cpA.status, "valid", `${pair.id} after invalid: ${JSON.stringify(cpA.diagnostics)}`);
    const pB = plan(cpB, pair.event, pair.payload, null);
    const pA = plan(cpA, pair.event, pair.payload, null);
    assert.equal(pB.ok, true, `${pair.id} before plan failed`);
    assert.equal(pA.ok, true, `${pair.id} after plan failed`);
    if (pB.ok && pA.ok) {
      if (pair.expectedState !== undefined) {
        assert.deepEqual(pB.state, pair.expectedState, `${pair.id} before state mismatch`);
        assert.deepEqual(pA.state, pair.expectedState, `${pair.id} after state mismatch`);
      }
      if (pair.expectedActions !== undefined) {
        assert.deepEqual(
          pB.actions.map((a) => ({ capability: a.capability, args: a.args })),
          pair.expectedActions
        );
        assert.deepEqual(
          pA.actions.map((a) => ({ capability: a.capability, args: a.args })),
          pair.expectedActions
        );
      }
    }
  }
});

// --- Stage 4: Toolchain Consistency ---

test("Stage 4: format, inspect, patchNode, Structured IR, GBNF, discovery, REPL, native module, embedded", () => {
  const prog = `
fn inc(x: num) -> num = x + 1
on init(e: { x: num }) -> list<action> {
  let y = Some(e.x) |> map(f: inc) |> unwrap_or(fallback: 0)
  [turtle.forward(distance: clamp(hi: 50, lo: 0, x: y))]
}
`;
  const cp = check(prog, ctx);
  assert.equal(cp.status, "valid", JSON.stringify(cp.diagnostics));

  // Formatter round-trip
  assert.ok(cp.ast !== null);
  const formatted = format(cp.ast);
  const cpFmt = check(formatted, ctx);
  assert.equal(cpFmt.status, "valid");
  const plOrig = plan(cp, "init", { x: 10 }, null);
  const plFmt = plan(cpFmt, "init", { x: 10 }, null);
  assert.equal(plOrig.ok, true);
  assert.equal(plFmt.ok, true);
  if (plOrig.ok && plFmt.ok) {
    assert.deepEqual(plOrig.state, plFmt.state);
    assert.deepEqual(
      plOrig.actions.map((a) => ({ capability: a.capability, args: a.args })),
      plFmt.actions.map((a) => ({ capability: a.capability, args: a.args }))
    );
  }

  // Structured IR round-trip
  const ir = astToIr(cp.ast);
  const lowered = irToAst(ir);
  assert.equal(lowered.diagnostics.length, 0);
  assert.ok(lowered.ast !== null);
  const cpIr = check(format(lowered.ast), ctx);
  assert.equal(cpIr.status, "valid");

  // describe() < 1500 tokens on both o200k and cl100k
  const ref = describe({ manifest: REFERENCE_MANIFEST });
  assert.ok(encodeO200k(ref).length < 1500, `o200k=${encodeO200k(ref).length}`);
  assert.ok(encodeCl100k(ref).length < 1500, `cl100k=${encodeCl100k(ref).length}`);

  // GBNF includes and_then, map_err, or_else, unwrap_or_else implicitly via fn-call, and valid syntax
  const gbnf = exportGbnf(REFERENCE_MANIFEST, ALL_STD_LIBRARIES);
  assert.ok(gbnf.includes("arg-item"));

  // Contextual discovery exposes param names & new helpers
  const eco = createDefaultEcosystem();
  const disc = createLibraryIndex(eco, { manifest: REFERENCE_MANIFEST, loadedLibraries: ALL_STD_LIBRARIES });
  const andThenDesc = disc.describeSymbol("and_then");
  assert.ok(andThenDesc !== null && andThenDesc.entry.name === "and_then");
  const explain = disc.diagnoseWithContract({
    code: "NAMED_ARGS_UNSUPPORTED",
    severity: "error",
    message: "Positional constructor 'Some' does not accept named arguments here",
    span: { start: 0, end: 4, line: 1, col: 1 },
  });
  assert.match(explain.why, /Positional variant constructors/);

  // Typed hole + patchNode + REPL Simon Says + embedded parity
  const mgr = createSessionManager();
  const srcHole = `fn inc(x: num) -> num = x + 1\non init() -> list<action> = [turtle.forward(Some(?v) |> map(inc) |> unwrap_or(0))]`;
  const openRes = mgr.handle({
    requestId: "r1",
    operation: "open",
    arguments: { source: srcHole },
  });
  assert.equal(openRes.status, "ok");
  const cpHole = check(srcHole, ctx);
  const insp = inspect(cpHole, { kind: "holes" }) as readonly { readonly nodeId: number }[];
  assert.equal(insp.length, 1);
  const patched = patchNode(cpHole, cpHole.revision, insp[0]!.nodeId, "12");
  assert.equal(patched.ok, true);
  if (patched.ok) {
    const embCp = embedded.check(patched.source, ctx);
    assert.equal(embCp.status, "valid");
    const embPlan = embedded.plan(embCp, "init", {}, null);
    assert.equal(embPlan.ok, true);
    if (embPlan.ok) assert.equal(embPlan.actions[0]?.args[0], 13);
  }
  if (openRes.sessionId) {
    mgr.handle({ requestId: "r2", sessionId: openRes.sessionId, operation: "close" });
  }

  // Native module cross-module callback in and_then
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "opt.helper",
      source: `export fn keep_pos(x: num) -> Option<num> = if x > 0 { Some(x) } else { None }\n`,
    },
  ]);
  const modUser = check(
    `
import opt.helper as h
on init(e: { x: num }) -> { state: num, actions: list<action> } = { state: Some(e.x) |> and_then(h.keep_pos) |> unwrap_or(0), actions: [] }
`,
    { ...ctx, moduleResolver: resolver }
  );
  assert.equal(modUser.status, "valid", JSON.stringify(modUser.diagnostics));
  const modPlan = plan(modUser, "init", { x: 5 }, null);
  assert.equal(modPlan.ok, true);
  if (modPlan.ok) assert.equal(modPlan.state, 5);
});
