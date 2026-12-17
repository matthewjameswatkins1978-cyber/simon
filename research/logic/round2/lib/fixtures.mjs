// High-value static fixtures for F01/F02, typed holes, node metadata, Unicode, AST golden shapes.

const N = (v) => ({ k: "num", v });
const B = (v) => ({ k: "bool", v });
const T = (v) => ({ k: "text", v });
const I = (name) => ({ k: "ident", name });
const BIN = (op, left, right) => ({ k: "bin", op, left, right });
const UN = (op, operand) => ({ k: "un", op, operand });
const CALL = (callee, args) => ({ k: "call", callee, args });
const PIPE = (left, target) => ({ k: "pipe", left, target });
const FIELD = (target, field) => ({ k: "field", target, field });
const REC = (fields) => ({ k: "record", fields: fields.map(([name, value, shorthand = false]) => ({ name, value, shorthand })) });
const UPD = (base, fields) => ({ k: "update", base, fields: fields.map(([name, value, shorthand = false]) => ({ name, value, shorthand })) });

const textHandler = (contentSource) =>
  `on go() -> { state: text, actions: list<action> } { { state: "${contentSource}", actions: [] } }\n`;

export function staticFixtures() {
  const fixtures = [];

  // ---------- Golden AST / precedence / shorthand / update ----------
  const ast = [
    {
      id: "ast-arith-precedence",
      source: "fn f() -> num { 1 + 2 * 3 }",
      expectedResult: BIN("+", N(1), BIN("*", N(2), N(3))),
      note: "multiplicative tighter than additive",
    },
    {
      id: "ast-sub-left-assoc",
      source: "fn f() -> num { 10 - 3 - 2 }",
      expectedResult: BIN("-", BIN("-", N(10), N(3)), N(2)),
      note: "subtraction left-associative",
    },
    {
      id: "ast-div-left-assoc",
      source: "fn f() -> num { 20 / 5 / 2 }",
      expectedResult: BIN("/", BIN("/", N(20), N(5)), N(2)),
      note: "division left-associative",
    },
    {
      id: "ast-pipe-lowest",
      source: "fn f() -> num { 1 + 2 |> add1() }",
      expectedResult: PIPE(BIN("+", N(1), N(2)), CALL("add1", [])),
      note: "pipe lowest precedence, arithmetic forms left operand",
    },
    {
      id: "ast-pipe-left-assoc",
      source: "fn f() -> num { 1 |> id() |> add1() }",
      expectedResult: PIPE(PIPE(N(1), CALL("id", [])), CALL("add1", [])),
      note: "chained pipeline left-associative",
    },
    {
      id: "ast-unary-pipe",
      source: "fn f() -> num { -(1 |> add1()) }",
      expectedResult: UN("-", PIPE(N(1), CALL("add1", []))),
      note: "unary wraps parenthesized pipe",
    },
    {
      id: "ast-field-pipe",
      source: "fn f() -> num { (1 |> box()).v }",
      expectedResult: FIELD(PIPE(N(1), CALL("box", [])), "v"),
      note: "field access wraps parenthesized pipe",
    },
    {
      id: "ast-bool-precedence",
      source: "fn f() -> bool { 1 + 2 < 4 && !false || false }",
      expectedResult: BIN("||", BIN("&&", BIN("<", BIN("+", N(1), N(2)), N(4)), UN("!", B(false))), B(false)),
      note: "comparison > && > ||, unary ! tighter",
    },
    {
      id: "ast-record-shorthand",
      source: "fn f(a: num, b: num) -> { a: num, b: num } { { a, b } }",
      expectedResult: REC([["a", I("a"), true], ["b", I("b"), true]]),
      note: "record shorthand lowers to ident values with shorthand provenance",
    },
    {
      id: "ast-record-shorthand-mixed",
      source: "fn f(a: num, n: num) -> { a: num, count: num } { { a, count: n } }",
      expectedResult: REC([["a", I("a"), true], ["count", I("n"), false]]),
      note: "mixed shorthand and explicit field",
    },
    {
      id: "ast-record-update",
      source: "fn f(s: { a: num, b: num }) -> { a: num, b: num } { { ..s, a: 1 } }",
      expectedResult: UPD("s", [["a", N(1), false]]),
      note: "record update AST base and field",
    },
    {
      id: "ast-record-update-shorthand",
      source: "fn f(s: { a: num }) -> { a: num } { { ..s, a } }",
      expectedResult: UPD("s", [["a", I("a"), true]]),
      note: "record update shorthand value is ident a",
    },
  ];
  for (const a of ast) {
    fixtures.push({
      id: a.id,
      feature: a.id.includes("record") ? "record_update" : "precedence",
      kind: "ast",
      group: "golden-ast",
      source: a.source,
      functionName: "f",
      expectedResult: a.expectedResult,
      note: a.note,
    });
  }

  // ---------- F02 explicit review probes ----------
  const prelude = "fn id(x: num) -> num { x }\nfn add1(x: num) -> num { x + 1 }\nfn box(x: num) -> { v: num } { { v: x } }\n";
  const formatProbes = [
    { id: "f02-review-binpipe", src: "(1 |> id()) + 2", type: "num", value: 3, note: "Lucy review F02: (1 |> id()) + 2" },
    { id: "f02-review-fieldpipe", src: "(1 |> box()).v", type: "num", value: 1, note: "Lucy review F02: (1 |> box()).v" },
    { id: "f02-review-unarypipe", src: "-(1 |> add1())", type: "num", value: -2, note: "Lucy review F02: -(1 |> add1())" },
  ];
  for (const p of formatProbes) {
    fixtures.push({
      id: p.id,
      feature: "F02_format_reparse",
      kind: "format",
      group: "review-probes",
      source: `${prelude}on go() -> { state: ${p.type}, actions: list<action> } { { state: ${p.src}, actions: [] } }\n`,
      event: "go",
      expected: { status: "valid", value: p.value },
      note: p.note,
    });
  }

  // ---------- Unicode lexical/formatter boundaries ----------
  const unicodeFormat = [
    { id: "uni-raw-nonascii", inner: "é 🎵", value: "é 🎵", note: "raw non-ASCII text roundtrip" },
    { id: "uni-escapes-valid", inner: "\\u00E9 \\u{1F3B5}", value: "é 🎵", note: "valid \\uXXXX and \\u{...}" },
    { id: "uni-control-supported", inner: "\\n\\t\\r\\\"\\\\", value: "\n\t\r\"\\", note: "supported standard escapes" },
    { id: "uni-nul-escape", inner: "\\u0000", value: "\u0000", note: "NUL escape roundtrip" },
    { id: "uni-backspace-formfeed", inner: "\\u0008\\u000c", value: "\b\f", note: "F02 backspace/formfeed formatter boundary" },
  ];
  for (const u of unicodeFormat) {
    fixtures.push({
      id: u.id,
      feature: "unicode",
      kind: "format",
      group: "unicode-format",
      source: textHandler(u.inner),
      event: "go",
      expected: { status: "valid", value: u.value },
      note: u.note,
    });
  }
  const unicodeCheck = [
    { id: "uni-lone-surrogate-brace", inner: "\\u{D800}", codes: ["INVALID_ESCAPE"], note: "escaped lone surrogate rejected (brace form)" },
    { id: "uni-lone-surrogate-short", inner: "\\uD800", codes: ["INVALID_ESCAPE"], note: "escaped lone surrogate rejected consistently (contract)" },
    { id: "uni-malformed-x", inner: "\\x41", codes: ["INVALID_ESCAPE"], note: "unsupported escape" },
    { id: "uni-malformed-short", inner: "\\u12", codes: ["INVALID_ESCAPE"], note: "short unicode escape" },
    { id: "uni-out-of-range", inner: "\\u{110000}", codes: ["INVALID_ESCAPE"], note: "out-of-range scalar" },
  ];
  for (const u of unicodeCheck) {
    fixtures.push({
      id: u.id,
      feature: "unicode",
      kind: "check",
      group: "unicode-reject",
      source: textHandler(u.inner),
      expected: { status: "invalid", codes: u.codes },
      note: u.note,
    });
  }
  // Raw newline inside string is rejected as unterminated.
  fixtures.push({
    id: "uni-raw-newline-in-string",
    feature: "unicode",
    kind: "check",
    group: "unicode-reject",
    source: `on go() -> { state: text, actions: list<action> } { { state: "line1\nline2", actions: [] } }\n`,
    expected: { status: "invalid", codes: ["UNTERMINATED_STRING"] },
    note: "raw newline inside string rejected",
  });

  // ---------- Node metadata for holes ----------
  fixtures.push({
    id: "metadata-hole-kind",
    feature: "node_metadata",
    kind: "inspect",
    group: "metadata",
    source: `on go() -> { state: num, actions: list<action> } { { state: 1 + ?h, actions: [] } }\n`,
    findText: "?h",
    offsetDelta: 0,
    expected: { status: "incomplete", kind: "HoleExpr", type: "hole", spanText: "?h" },
    note: "inspect at hole reports HoleExpr metadata",
  });
  fixtures.push({
    id: "metadata-let-scope",
    feature: "node_metadata",
    kind: "inspect",
    group: "metadata",
    source: `on go() -> { state: num, actions: list<action> } { let x = 4\n { state: x + 1, actions: [] } }\n`,
    findText: "x + 1",
    offsetDelta: 2,
    expected: { status: "valid", kind: "BinaryExpr", type: "num", spanText: "x + 1", scopeIncludes: [["x", "num"]] },
    note: "inspect at binary expression includes lexical let binding in scope",
  });

  // ---------- Short exact F01 direct-equivalence sanity ----------
  fixtures.push({
    id: "f01-user-fn-pipe-controlled",
    feature: "F01_pipeline_hygiene",
    kind: "plan",
    group: "user-fn-pipe",
    source: `${prelude}on go() -> { state: num, actions: list<action> } { let __pipe_7 = 99\n { state: 1 |> add1(), actions: [] } }\n`,
    event: "go",
    expected: { status: "valid", value: 2 },
    note: "user function pipe is not affected by authored __pipe_ identifier",
  });

  return fixtures;
}

export const PATCH_PROTOCOL_CASES = [
  {
    id: "patch-stale-wrong-revision",
    feature: "stale_revision",
    source: "fn f() -> action { turtle.turn(?angle) }",
    note: "wrong revision refuses patch with STALE_REVISION",
  },
  {
    id: "patch-vs-format-revision",
    feature: "stale_revision",
    source: "on go() -> { state: num, actions: list<action> } { { state: 1 |> max(2), actions: [] } }\n",
    note: "source revision changes after canonical formatting; old revision rejected; format preserves plan value",
  },
  {
    id: "patch-comment-preservation",
    feature: "repair_identity",
    source: "// keep this comment\nfn f() -> action { turtle.turn(?angle) }",
    note: "patch replaces hole span and preserves surrounding comment/source",
  },
  {
    id: "patch-level-separation",
    feature: "repair_identity",
    source: "on go() -> { state: num, actions: list<action> } { { state: 1 |> max(2), actions: [] } }\n",
    note: "comment/whitespace source identities distinct while normalized AST and plan value agree",
  },
];
