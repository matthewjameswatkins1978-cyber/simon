// Deterministic fixture generator for SIMON-LOGIC-002.
// Every expectation is computed by lib/oracle.mjs, never by round-tripping the pinned implementation.
import { evalNode, deepEqual, toSource, preludeSource, ORACLE_USER_FUNCS, ORACLE_BUILTINS } from "./oracle.mjs";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

const N = (v) => ({ t: "num", v });
const B = (v) => ({ t: "bool", v });
const V = (name) => ({ t: "var", name });
const bin = (op, l, r) => ({ t: "bin", op, l, r });
const un = (op, x) => ({ t: "un", op, x });
const call = (name, args) => ({ t: "call", name, args });
const field = (target, f) => ({ t: "field", target, field: f });
const record = (fields) => ({ t: "record", fields });
const list = (items) => ({ t: "list", items });
const pipe = (left, name, args = []) => ({ t: "pipe", left, target: { name, args } });

export const BOX_PRELUDE = "fn box(x: num) -> { v: num } { { v: x } }";

export function wrapHandler(exprSource, stateType, lets = []) {
  const letLines = lets.map((l) => `  let ${l.name} = ${l.valueSource}`).join("\n");
  return `${preludeSource()}\n${BOX_PRELUDE}\non go() -> { state: ${stateType}, actions: list<action> } {\n${letLines}${letLines ? "\n" : ""}  { state: ${exprSource}, actions: [] }\n}\n`;
}

function evalWithLets(expr, lets = []) {
  const env = Object.create(null);
  for (const l of lets) env[l.name] = evalNode(l.node, env);
  return evalNode(expr, env);
}

function letFieldRecord(valueA = 3, valueB = 4) {
  const node = record({ a: N(valueA), b: N(valueB) });
  return { name: "r", node, valueSource: toSource(node) };
}
function letX1(value = 3) {
  return { name: "x1", node: N(value), valueSource: String(value) };
}

// ---------- 1. Precedence / associativity generator (seeded + operator pairs) ----------
function randomNumNode(rng, depth) {
  if (depth <= 0) return N(Math.floor(rng() * 9) - 2);
  const r = rng();
  if (r < 0.35) {
    const op = pick(rng, ["+", "-", "*"]);
    return bin(op, randomNumNode(rng, depth - 1), randomNumNode(rng, depth - 1));
  }
  if (r < 0.45) return un("-", randomNumNode(rng, depth - 1));
  if (r < 0.55) return call("add1", [randomNumNode(rng, depth - 1)]);
  if (r < 0.62) return call("sq", [randomNumNode(rng, depth - 1)]);
  if (r < 0.70) return call("abs", [randomNumNode(rng, depth - 1)]);
  if (r < 0.76) return call("max", [randomNumNode(rng, depth - 1), N(Math.floor(rng() * 5))]);
  if (r < 0.82) return call("sum2", [randomNumNode(rng, depth - 1), N(Math.floor(rng() * 5))]);
  if (r < 0.85) return bin("/", randomNumNode(rng, depth - 1), N(pick(rng, [2, 4, 5])));
  return N(Math.floor(rng() * 9) - 2);
}
function randomBoolNode(rng, depth) {
  if (depth <= 0) return B(rng() < 0.5);
  const r = rng();
  if (r < 0.25) return bin(pick(rng, ["&&", "||"]), randomBoolNode(rng, depth - 1), randomBoolNode(rng, depth - 1));
  if (r < 0.35) return un("!", randomBoolNode(rng, depth - 1));
  const op = pick(rng, ["<", "<=", ">", ">=", "==", "!="]);
  return bin(op, randomNumNode(rng, depth - 1), randomNumNode(rng, depth - 1));
}

export function precedenceFixtures() {
  const fixtures = [];
  const rng = mulberry32(20261217);
  let n = 0;
  const add = (node, type, note) => {
    let expected;
    try { expected = evalWithLets(node); } catch { return; }
    const id = `gen-prec-${String(n++).padStart(3, "0")}`;
    const stateType = type;
    for (const mode of ["minimal", "fully"]) {
      fixtures.push({
        id: `${id}-${mode}`,
        feature: "precedence",
        group: "operator-precedence",
        source: wrapHandler(toSource(node, mode), stateType),
        event: "go",
        expected: { status: "valid", value: expected },
        note: note ?? `${type} expression (${mode} parentheses)`,
      });
    }
  };
  for (let i = 0; i < 30; i++) {
    const node = randomNumNode(rng, 2 + Math.floor(rng() * 2));
    add(node, "num", "seeded numeric expression");
  }
  for (let i = 0; i < 14; i++) {
    const node = randomBoolNode(rng, 2 + Math.floor(rng() * 2));
    add(node, "bool", "seeded boolean expression");
  }
  // Exhaustive small binary operator pairs (type-correct combinations).
  const numPairs = [
    ["+", "*", 1, 2, 3], ["+", "-", 5, 2, 1], ["*", "/", 8, 2, 2], ["-", "/", 9, 3, 2],
    ["*", "-", 2, 3, 4], ["-", "-", 10, 3, 2], ["/", "/", 20, 5, 2], ["+", "%", 7, 3, 2],
  ];
  for (const [op1, op2, a, b, c] of numPairs) {
    add(bin(op1, N(a), bin(op2, N(b), N(c))), "num", `explicit ${op1} vs ${op2} tree`);
  }
  add(bin("&&", bin("||", B(true), B(false)), B(false)), "bool", "boolean mixing");
  add(bin("||", B(false), bin("&&", B(true), B(false))), "bool", "boolean mixing");
  add(bin("+", bin("+", N(1), N(2)), N(3)), "num", "addition left assoc");
  add(bin("+", N(1), bin("+", N(2), N(3))), "num", "addition right grouped");
  add(bin("*", bin("+", N(1), N(2)), N(3)), "num", "parenthesized additive");
  add(bin("+", N(1), bin("*", N(2), N(3))), "num", "multiplicative tighter");
  add(bin("||", bin("&&", B(true), B(false)), B(true)), "bool", "and tighter than or");
  return fixtures;
}

// ---------- 2. Pipeline ↔ direct call equivalence (systematic cross-product) ----------
export function pipelineFixtures() {
  const fixtures = [];
  const lhsVariants = [
    { id: "lit1", node: N(1), lets: [] },
    { id: "lit2", node: N(2), lets: [] },
    { id: "add", node: bin("+", V("x1"), N(2)), lets: [letX1(3)] },
    { id: "neg", node: un("-", V("x1")), lets: [letX1(4)] },
    { id: "field", node: field(V("r"), "a"), lets: [letFieldRecord(3, 4)] },
    { id: "nestedPipe", node: pipe(N(2), "add1"), lets: [] },
    { id: "call", node: call("add1", [V("x1")]), lets: [letX1(5)] },
  ];
  const targets = [
    { name: "id", args: [] },
    { name: "add1", args: [] },
    { name: "sq", args: [] },
    { name: "sum2", args: [N(5)] },
    { name: "max2", args: [N(7)] },
    { name: "abs", args: [] },
    { name: "max", args: [N(7)] },
    { name: "min", args: [N(7)] },
    { name: "clamp", args: [N(0), N(10)] },
  ];
  let n = 0;
  for (const lhs of lhsVariants) {
    for (const target of targets) {
      const direct = { t: "call", name: target.name, args: [lhs.node, ...target.args] };
      const piped = pipe(lhs.node, target.name, target.args);
      let expected;
      try { expected = evalWithLets(piped, lhs.lets); } catch { continue; }
      const directExpected = evalWithLets(direct, lhs.lets);
      if (!deepEqual(expected, directExpected)) throw new Error("oracle direct/pipe mismatch");
      const id = `gen-pipe-${String(n++).padStart(3, "0")}-${lhs.id}-${target.name}`;
      const stateType = typeof expected === "number" ? "num" : typeof expected === "boolean" ? "bool" : "num";
      const baseStateType = stateType;
      for (const form of ["direct", "pipe"]) {
        const expr = form === "direct" ? direct : piped;
        fixtures.push({
          id: `${id}-${form}`,
          feature: "pipeline_direct_equivalence",
          group: `${lhs.id}->${target.name}`,
          pairId: id,
          source: wrapHandler(toSource(expr), baseStateType, lhs.lets.map((l) => ({ name: l.name, valueSource: l.valueSource }))),
          event: "go",
          expected: { status: "valid", value: expected },
          note: `direct vs pipe for ${lhs.id} -> ${target.name}`,
        });
      }
    }
  }
  // Chained pipelines (left assoc): 2 |> add1() |> sq() |> sum2(1)
  const chainNodes = [
    { expr: pipe(pipe(N(2), "add1"), "sq"), desc: "pipe left assoc add1 then sq" },
    { expr: pipe(pipe(pipe(N(1), "id"), "add1"), "sq"), desc: "3-stage pipe" },
    { expr: pipe(bin("+", N(1), N(2)), "add1"), desc: "arithmetic lhs pipe" },
    { expr: pipe(N(1), "clamp", [N(0), N(4)]), desc: "builtin pipe clamp" },
    { expr: pipe(N(1), "max", [N(9)]), desc: "builtin pipe max" },
  ];
  for (const c of chainNodes) {
    const expected = evalNode(c.expr);
    fixtures.push({
      id: `gen-pipe-chain-${fixtures.length}`,
      feature: "pipeline_direct_equivalence",
      group: "chain",
      source: wrapHandler(toSource(c.expr, "minimal"), "num"),
      event: "go",
      expected: { status: "valid", value: expected },
      note: c.desc,
    });
  }
  return fixtures;
}

// ---------- 3. Immutable record update positive/negative ----------
export function recordFixtures() {
  const fixtures = [];
  const cases = [
    {
      id: "rec-update-num",
      stateType: "{ a: num, b: num }",
      base: record({ a: N(1), b: N(2) }),
      update: { t: "record", fields: {}, kind: "update" },
    },
  ];
  // Build directly as source templates with independent expected values.
  const positive = [
    {
      id: "rec-update-simple",
      stateType: "{ a: num, b: num }",
      baseLet: "let s = { a: 1, b: 2 }",
      expr: "{ ..s, a: 5 }",
      expected: { a: 5, b: 2 },
    },
    {
      id: "rec-update-arithmetic",
      stateType: "{ a: num, b: num }",
      baseLet: "let s = { a: 1, b: 2 }\n  let x = 3",
      expr: "{ ..s, a: x + 2, b: x * 2 }",
      expected: { a: 5, b: 6 },
    },
    {
      id: "rec-update-shorthand",
      stateType: "{ a: num, b: num }",
      baseLet: "let s = { a: 1, b: 2 }\n  let a = 9",
      expr: "{ ..s, a }",
      expected: { a: 9, b: 2 },
    },
    {
      id: "rec-update-pipe-value",
      stateType: "{ a: num, b: num }",
      baseLet: "let s = { a: 1, b: 2 }",
      expr: "{ ..s, a: 1 |> max(7) }",
      expected: { a: 7, b: 2 },
    },
    {
      id: "rec-update-mixed-types",
      stateType: "{ a: num, b: text, c: bool }",
      baseLet: `let s = { a: 1, b: "hi", c: true }`,
      expr: `{ ..s, b: "bye", c: false }`,
      expected: { a: 1, b: "bye", c: false },
    },
    {
      id: "rec-update-shadowed-base",
      stateType: "{ a: num }",
      baseLet: "let s = { a: 2 }",
      expr: "{ ..s, a: 3 }",
      expected: { a: 3 },
      extra: "fn f(s: { a: num }) -> { a: num } { let s = { a: 2 } { ..s, a: 3 } }",
    },
  ];
  for (const p of positive) {
    const prelude = p.extra ?? "";
    const source = `${prelude}${prelude ? "\n" : ""}${preludeSource()}\non go() -> { state: ${p.stateType}, actions: list<action> } {\n  ${p.baseLet}\n  { state: ${p.expr}, actions: [] }\n}\n`;
    fixtures.push({
      id: p.id,
      feature: "record_update",
      group: "positive",
      source,
      event: "go",
      expected: { status: "valid", value: p.expected },
      note: "closed immutable record update",
    });
  }
  const negative = [
    { id: "rec-unknown-field", src: "fn f(s: { a: num }) -> { a: num } { { ..s, b: 1 } }", code: "UNKNOWN_FIELD" },
    { id: "rec-not-record", src: "fn f(s: num) -> num { { ..s, a: 1 } }", code: "NOT_A_RECORD" },
    { id: "rec-multiple-bases", src: "fn f(s: { a: num }) -> { a: num } { { ..s, ..s, a: 1 } }", code: "MULTIPLE_RECORD_BASES" },
    { id: "rec-duplicate-field", src: "fn f(s: { a: num }) -> { a: num } { { ..s, a: 1, a: 2 } }", code: "DUPLICATE_FIELD" },
    { id: "rec-type-mismatch", src: `fn f(s: { a: num }) -> { a: num } { { ..s, a: "bad" } }`, code: "TYPE_MISMATCH" },
    { id: "rec-forbidden-key", src: "fn f(s: { a: num }) -> { a: num } { { ..s, __simon: 1 } }", code: "FORBIDDEN_KEY" },
    { id: "rec-empty-update", src: "fn f(s: { a: num }) -> { a: num } { { ..s, } }", code: "EMPTY_RECORD_UPDATE" },
    { id: "rec-base-not-ident", src: "fn f(s: { a: num }) -> { a: num } { { ..(s), a: 1 } }", code: "UNEXPECTED_TOKEN" },
  ];
  for (const nfix of negative) {
    fixtures.push({
      id: nfix.id,
      feature: "record_update",
      group: "negative",
      source: nfix.src,
      expected: { status: "invalid", codes: [nfix.code] },
      note: "record update rejection",
    });
  }
  void cases;
  return fixtures;
}

// ---------- 4. Lexical scope fixtures ----------
export function scopeFixtures() {
  const fixtures = [];
  const plans = [
    { id: "scope-let-shadow", lets: "let x = 1\n  let x = x + 1", expr: "x", expected: 2, note: "later let shadows earlier, RHS sees old scope" },
    { id: "scope-sequential", lets: "let x = 2\n  let y = x * 3", expr: "y + x", expected: 8, note: "later let sees earlier binding" },
    { id: "scope-inner-block-hidden", lets: "let x = 1", expr: "(if true { let x = 2\n x } else { 3 }) + x", expected: 3, note: "if-branch let does not leak" },
    { id: "scope-param-shadow", source: "fn f(x: num) -> num { let x = x + 1 x }\n" + wrapHandler("f(1)", "num"), expected: 2, note: "local let may shadow parameter" },
  ];
  for (const p of plans) {
    const source = p.source ?? wrapHandler(p.expr, "num", []) .replace("on go() -> { state: num, actions: list<action> } {\n", `on go() -> { state: num, actions: list<action> } {\n  ${p.lets}\n`);
    fixtures.push({
      id: p.id,
      feature: "lexical_scope",
      group: "positive",
      source,
      event: "go",
      expected: { status: "valid", value: p.expected },
      note: p.note,
    });
  }
  const negative = [
    { id: "scope-undefined", source: "on go() -> { state: num, actions: list<action> } { let x = 1\n { state: y, actions: [] } }", code: "UNDEFINED_IDENTIFIER" },
    { id: "scope-forward-ref", source: "on go() -> { state: num, actions: list<action> } { let x = y\n let y = 2\n { state: x, actions: [] } }", code: "UNDEFINED_IDENTIFIER" },
    { id: "scope-reserved-builtin", source: "on go() -> { state: num, actions: list<action> } { let max = 5\n { state: max, actions: [] } }", code: "RESERVED_NAME" },
    { id: "scope-reserved-fn", source: "fn foo() -> num { 1 }\non go() -> { state: num, actions: list<action> } { let foo = 5\n { state: foo, actions: [] } }", code: "RESERVED_NAME" },
    { id: "scope-unicode-ident", source: "on go() -> { state: num, actions: list<action> } { let café = 1\n { state: 1, actions: [] } }", code: "UNEXPECTED_CHAR" },
  ];
  for (const n of negative) {
    fixtures.push({
      id: n.id,
      feature: "lexical_scope",
      group: "negative",
      source: n.source,
      expected: { status: "invalid", codes: [n.code] },
      note: "scope/reserved-name rejection",
    });
  }
  // Short-circuit semantics (manual, independent).
  const shortCircuit = [
    { id: "short-and-skip-div0", expr: "false && (1 / 0 == 0)", expected: true, value: false, stateType: "bool" },
    { id: "short-or-skip-div0", expr: "true || (1 / 0 == 0)", expected: true, value: true, stateType: "bool" },
    { id: "short-and-eval-div0", expr: "true && (1 / 0 == 0)", expectedError: "DIVISION_BY_ZERO", stateType: "bool" },
    { id: "short-or-eval-div0", expr: "false || (1 / 0 == 0)", expectedError: "DIVISION_BY_ZERO", stateType: "bool" },
  ];
  for (const s of shortCircuit) {
    fixtures.push({
      id: s.id,
      feature: "precedence",
      group: "short-circuit",
      source: wrapHandler(s.expr, s.stateType),
      event: "go",
      expected: s.expectedError ? { status: "valid", planError: s.expectedError } : { status: "valid", value: s.value },
      note: "short-circuit evaluation",
    });
  }
  void plans.find((p) => p.id === "scope-undefined");
  return fixtures;
}

// ---------- 5. F01 adversarial pipeline identifier family ----------
export function adversarialPipelineFixtures(kMax = 40) {
  const fixtures = [];
  const specs = [
    { name: "max", lhs: 1, bound: 99, expected: 99, args: "__B__", note: "max(1,99)=99 vs collision max(1,1)=1" },
    { name: "min", lhs: 99, bound: 1, expected: 1, args: "__B__", note: "min(99,1)=1 vs collision min(99,99)=99" },
    { name: "clamp", lhs: 100, bound: 99, expected: 99, args: `0, __B__`, note: "clamp(100,0,99)=99 vs collision clamp(100,0,100)=100" },
  ];
  for (const spec of specs) {
    for (let k = 1; k <= kMax; k++) {
      const name = `__pipe_${k}`;
      const src = `on go() -> { state: num, actions: list<action> } {\n  let ${name} = ${spec.bound}\n  { state: ${spec.lhs} |> ${spec.name}(${spec.args.replace("__B__", name)}), actions: [] }\n}\n`;
      fixtures.push({
        id: `f01-adversarial-${spec.name}-k${k}`,
        feature: "F01_pipeline_hygiene",
        group: `adversarial-name-${spec.name}`,
        source: src,
        event: "go",
        expected: { status: "valid", value: spec.expected },
        note: `${spec.note}; authored identifier ${name}`,
      });
    }
  }
  // Exact review probe (AST id 11 for this exact layout).
  const reviewProbe = `on go() -> {state: num, actions: list<action>} {\n  let __pipe_11 = 99\n  {state: 1 |> max(__pipe_11), actions: []}\n}`;
  fixtures.push({
    id: "f01-review-probe-exact",
    feature: "F01_pipeline_hygiene",
    group: "adversarial-name-exact",
    source: reviewProbe,
    event: "go",
    expected: { status: "valid", value: 99 },
    note: "Lucy review F01 probe: direct max(1,99)=99, pipe must agree",
  });
  return fixtures;
}

// ---------- 6. F01 metadata / F02 formatting contexts ----------
export function metadataFixtures() {
  const fixtures = [];
  // inspect at numeric LHS and builtin arg in a builtin pipeline
  const builtinPipeSrc = `on go() -> { state: num, actions: list<action> } {\n  { state: 1 |> max(2), actions: [] }\n}\n`;
  fixtures.push({
    id: "f01-inspect-lhs-kind",
    feature: "F01_pipeline_hygiene",
    kind: "inspect",
    group: "metadata",
    source: builtinPipeSrc,
    findText: "1 |>",
    offsetDelta: 0,
    expected: { status: "valid", kind: "NumLit", type: "num", spanText: "1", scopeExcludesPrefix: "__pipe_" },
    note: "inspect at piped LHS must report source NumLit, no synthetic scope",
  });
  fixtures.push({
    id: "f01-inspect-builtin-arg-scope",
    feature: "F01_pipeline_hygiene",
    kind: "inspect",
    group: "metadata",
    source: builtinPipeSrc,
    findText: "2)",
    offsetDelta: 0,
    expected: { status: "valid", kind: "NumLit", type: "num", spanText: "2", scopeExcludesPrefix: "__pipe_" },
    note: "builtin pipe target arg metadata must not expose synthetic __pipe_ binding",
  });
  fixtures.push({
    id: "f01-hole-scope-builtin-pipe",
    feature: "F01_pipeline_hygiene",
    kind: "holes",
    group: "metadata",
    source: `on go() -> { state: num, actions: list<action> } { { state: 1 |> clamp(?lo, ?hi), actions: [] } }\n`,
    expected: { status: "incomplete", holes: [{ name: "lo", expectedType: "num", scopeExcludesPrefix: "__pipe_" }, { name: "hi", expectedType: "num", scopeExcludesPrefix: "__pipe_" }] },
    note: "holes in piped builtin args must have expected type and no synthetic binding",
  });
  fixtures.push({
    id: "f01-hole-lhs-user-pipe-expected",
    feature: "typed_hole",
    kind: "holes",
    group: "expected-type",
    source: `fn id(x: num) -> num { x }\nfn f() -> num { ?input |> id() }\n`,
    expected: { status: "incomplete", holes: [{ name: "input", expectedType: "num" }] },
    note: "expected type of piped first parameter propagates to LHS hole",
  });
  fixtures.push({
    id: "typed-hole-record-update-field",
    feature: "typed_hole",
    kind: "holes",
    group: "expected-type",
    source: `fn f(s: { a: num, b: text }) -> { a: num, b: text } { { ..s, a: ?x } }\n`,
    expected: { status: "incomplete", holes: [{ name: "x", expectedType: "num" }] },
    note: "record update field propagates expected field type to hole",
  });
  fixtures.push({
    id: "typed-hole-record-shorthand-field",
    feature: "typed_hole",
    kind: "holes",
    group: "expected-type",
    source: `fn f() -> { a: num } { { a: ?x } }\n`,
    expected: { status: "incomplete", holes: [{ name: "x", expectedType: "num" }] },
    note: "record literal expected field type propagates to hole",
  });
  return fixtures;
}

export function formatContextFixtures() {
  const fixtures = [];
  const bases = [
    { id: "id1", src: "(1 |> id())", type: "num", value: 1 },
    { id: "add1sq2", src: "(2 |> add1() |> sq())", type: "num", value: 9 },
    { id: "sumPipe", src: "(1 + 2 |> add1())", type: "num", value: 4 },
    { id: "box7", src: "(7 |> box())", type: "{ v: num }", value: { v: 7 } },
    { id: "notTrue", src: "(true |> notb())", type: "bool", value: false },
  ];
  const numContexts = [
    { id: "binL", wrap: (p) => `${p} + 2`, type: "num", value: (v) => v + 2 },
    { id: "binR", wrap: (p) => `2 + ${p}`, type: "num", value: (v) => 2 + v },
    { id: "mulL", wrap: (p) => `${p} * 3`, type: "num", value: (v) => v * 3 },
    { id: "unaryMinus", wrap: (p) => `-${p}`, type: "num", value: (v) => -v },
    { id: "callArg", wrap: (p) => `add1(${p})`, type: "num", value: (v) => v + 1 },
    { id: "builtinArg", wrap: (p) => `abs(${p})`, type: "num", value: (v) => Math.abs(v) },
    { id: "listItem", wrap: (p) => `[${p}]`, type: "list<num>", value: (v) => [v] },
    { id: "recordField", wrap: (p) => `{ x: ${p} }`, type: "{ x: num }", value: (v) => ({ x: v }) },
    { id: "pipeNext", wrap: (p) => `${p} |> add1()`, type: "num", value: (v) => v + 1 },
    { id: "recordUpdateField", wrap: (p) => `{ ..r0, a: ${p} }`, type: "{ a: num, b: num }", value: (v) => ({ a: v, b: 1 }), extraLets: ["let r0 = { a: 0, b: 1 }"] },
  ];
  const boolContexts = [
    { id: "binOr", wrap: (p) => `${p} || false`, type: "bool", value: (v) => v || false },
    { id: "binAnd", wrap: (p) => `${p} && true`, type: "bool", value: (v) => v && true },
    { id: "unaryNot", wrap: (p) => `!${p}`, type: "bool", value: (v) => !v },
    { id: "ifCond", wrap: (p) => `if ${p} { 10 } else { 20 }`, type: "num", value: (v) => (v ? 10 : 20) },
    { id: "pipeNot", wrap: (p) => `${p} |> notb()`, type: "bool", value: (v) => !v },
    { id: "recordBool", wrap: (p) => `{ flag: ${p} }`, type: "{ flag: bool }", value: (v) => ({ flag: v }) },
  ];
  const recordContexts = [
    { id: "field", wrap: (p) => `${p}.v`, type: "num", value: (v) => v.v },
    { id: "fieldArith", wrap: (p) => `${p}.v + 1`, type: "num", value: (v) => v.v + 1 },
  ];
  for (const base of bases) {
    const contexts = base.type === "num" ? numContexts : base.type === "bool" ? boolContexts : recordContexts;
    for (const ctx of contexts) {
      const expected = ctx.value(base.value);
      const lets = ctx.extraLets ?? [];
      const src = wrapHandler(ctx.wrap(base.src), ctx.type, lets.map((l) => ({ name: l.split(" = ")[0].replace("let ", ""), valueSource: l.split(" = ")[1] })));
      fixtures.push({
        id: `fmt-${base.id}-${ctx.id}`,
        feature: "F02_format_reparse",
        kind: "format",
        group: "context-cross-product",
        source: src,
        event: "go",
        expected: { status: "valid", value: expected },
        note: `format/reparse pipe inside ${ctx.id}`,
      });
    }
  }
  return fixtures;
}

export function allGeneratedFixtures() {
  return [
    ...precedenceFixtures(),
    ...pipelineFixtures(),
    ...recordFixtures(),
    ...scopeFixtures(),
    ...adversarialPipelineFixtures(),
    ...metadataFixtures(),
    ...formatContextFixtures(),
  ];
}
