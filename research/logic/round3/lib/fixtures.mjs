// Round 3 actual-SUT fixtures for SIMON-P and the foundation closure gates.
// Every expectation is independent of Simon: computed from the SIMON-005 packet,
// syntax delta and documented semantics. New Simon-P fixtures are gated by feature
// probes in run.mjs; a feature whose probe is not implemented is reported as
// NOT_IMPLEMENTED rather than a failure (baseline/Unicode/patch/resource fixtures
// always run against the pinned commit).

import {
  refRat,
  refSegments,
  refPatternVariation,
  refOnsets,
  refTotalDuration,
  refTimeInWindow,
  refTimeToTicks,
  refTimeAdd,
  refRange,
} from "./oracle.mjs";

export const FEATURE_PROBES = {
  expression_body: {
    source: "fn probe_expr(x: num) -> num = x + 1",
    note: "expression-bodied fn declaration",
  },
  range: {
    source: "fn probe_range() -> list<num> { 0..4 }",
    note: "half-open range sugar",
  },
  rational_literal: {
    source: "fn probe_rat_lit() -> { n: num, d: num } { 1/4r }",
    note: "contiguous unsigned rational literal",
  },
  explicit_rat: {
    source: "fn probe_rat() -> { n: num, d: num } { rat(1, 4) }",
    note: "authoritative rat(n,d) constructor",
  },
  explicit_hold: {
    source: "fn probe_hold() -> { value: num, duration: { n: num, d: num } } { hold(1, rat(1, 4)) }",
    note: "authoritative hold(value,duration) constructor",
  },
  timed_at: {
    source: "fn probe_at(x: num) -> { value: num, duration: { n: num, d: num } } { x @ rat(1, 4) }",
    note: "@ timed segment sugar (also requires explicit rat)",
  },
};

const RAT = "{ n: num, d: num }";
const SEG = `{ value: num, duration: ${RAT} }`;
const prelude = "fn id(x: num) -> num { x }\nfn add1(x: num) -> num { x + 1 }\nfn sq(x: num) -> num { x * x }\nfn box(x: num) -> { v: num } { { v: x } }\n";
const textHandler = (inner) => `on go() -> { state: text, actions: list<action> } { { state: "${inner}", actions: [] } }\n`;
const handler = (stateType, expr, lets = "", fns = "") =>
  `${fns}${fns ? "\n" : ""}on go() -> { state: ${stateType}, actions: list<action> } {\n${lets ? "  " + lets.replace(/\n/g, "\n  ") + "\n" : ""}  { state: ${expr}, actions: [] }\n}\n`;

const LS = String.fromCharCode(0xd800);
const LL = String.fromCharCode(0xdc00);

const MOTIF = refSegments([[0, 1, 4], [4, 1, 4], [7, 1, 2]]);
const VARIATION = refPatternVariation(MOTIF);
const THIRDS = refSegments([[1, 1, 3], [2, 1, 3], [3, 1, 3]]);
const zeros = (n) => Array.from({ length: n }, () => 0);
const ones = (n) => Array.from({ length: n }, (_, i) => i + 1);
const BIG_ADD = "1" + " + 1".repeat(1200);

const exactPatternSource = `type Rat = { n: num, d: num }
type Segment = { value: num, duration: Rat }

fn add_dur(acc: Rat, seg: Segment) -> Rat { time.add(acc, seg.duration) }
fn motif() -> list<Segment> = [0 @ 1/4r, 4 @ 1/4r, 7 @ 1/2r]
fn variation() -> list<Segment> = motif() |> reverse() |> rotate(1)
fn thirds() -> list<Segment> = [1 @ 1/3r, 2 @ 1/3r, 3 @ 1/3r]
fn total(xs: list<Segment>) -> Rat { fold(xs, rat(0, 1), add_dur) }
fn onsets(xs: list<Segment>) -> list<Rat> { scan(xs, rat(0, 1), add_dur) }

on go() -> {
  state: {
    motif: list<Segment>,
    variation: list<Segment>,
    thirds: list<Segment>,
    total_motif: Rat,
    total_variation: Rat,
    total_thirds: Rat,
    onsets_motif: list<Rat>,
    onsets_thirds: list<Rat>,
    window_a: bool,
    window_b: bool,
    tick_q: num,
    tick_t: num
  },
  actions: list<action>
} {
  let m = motif()
  let v = variation()
  let t = thirds()
  {
    state: {
      motif: m,
      variation: v,
      thirds: t,
      total_motif: total(m),
      total_variation: total(v),
      total_thirds: total(t),
      onsets_motif: onsets(m),
      onsets_thirds: onsets(t),
      window_a: time.in_window(rat(1, 3), rat(1, 4), rat(1, 2)),
      window_b: time.in_window(rat(1, 2), rat(1, 4), rat(1, 2)),
      tick_q: time.to_ticks(rat(1, 4), 12),
      tick_t: time.to_ticks(rat(1, 3), 12)
    },
    actions: []
  }
}
`;

const exactPatternExpected = {
  motif: MOTIF,
  variation: VARIATION,
  thirds: THIRDS,
  total_motif: refTotalDuration(MOTIF),
  total_variation: refTotalDuration(VARIATION),
  total_thirds: refTotalDuration(THIRDS),
  onsets_motif: refOnsets(MOTIF),
  onsets_thirds: refOnsets(THIRDS),
  window_a: refTimeInWindow(refRat(1, 3), refRat(1, 4), refRat(1, 2)),
  window_b: refTimeInWindow(refRat(1, 2), refRat(1, 4), refRat(1, 2)),
  tick_q: refTimeToTicks(refRat(1, 4), 12),
  tick_t: refTimeToTicks(refRat(1, 3), 12),
};

export function round3Fixtures() {
  const out = [];
  const add = (f) => out.push(f);

  // ================= Baseline format identity (current A+ regression) =================
  const formatProbes = [
    { id: "fmt-baseline-binpipe", src: "(1 |> id()) + 2", type: "num", value: 3, note: "round2 F02 silent change guard" },
    { id: "fmt-baseline-fieldpipe", src: "(1 |> box()).v", type: "num", value: 1, note: "round2 F02 field/pipe reparse guard" },
    { id: "fmt-baseline-unarypipe", src: "-(1 |> add1())", type: "num", value: -2, note: "round2 F02 unary/pipe silent change guard" },
    { id: "fmt-baseline-sum-pipe-chain", src: "2 + (2 |> add1() |> sq())", type: "num", value: 11, note: "-2 -> 0 class silent change guard" },
    { id: "fmt-baseline-unary-pipe-chain", src: "-(2 |> add1() |> sq())", type: "num", value: -9, note: "-9 -> 1 class silent change guard" },
    { id: "fmt-baseline-unary-add-pipe", src: "-(1 + 2 |> add1())", type: "num", value: -4, note: "-4 -> -2 class silent change guard" },
    { id: "fmt-baseline-bool-pipe", src: "!((1 |> id()) == 2)", type: "bool", value: true, note: "boolean/unary/pipe format identity" },
    { id: "fmt-baseline-if-pipe", src: "if (1 |> id()) > 0 { 4 } else { 5 }", type: "num", value: 4, note: "if condition/pipe format identity" },
  ];
  for (const p of formatProbes) {
    add({
      id: p.id,
      feature: "formatter_identity",
      category: "formatter_identity",
      kind: "format",
      requiredFeatures: [],
      source: `${prelude}on go() -> { state: ${p.type}, actions: list<action> } { { state: ${p.src}, actions: [] } }\n`,
      event: "go",
      expected: { status: "valid", value: p.value },
      note: p.note,
    });
  }

  // ================= Malformed Unicode and boundary policy =================
  const unicodeReject = [
    { id: "uni3-brace-lone-high", inner: "\\u{D800}", codes: ["INVALID_ESCAPE"], note: "brace lone high surrogate rejected" },
    { id: "uni3-brace-lone-low", inner: "\\u{DFFF}", codes: ["INVALID_ESCAPE"], note: "brace lone low surrogate rejected" },
    { id: "uni3-short-lone-high", inner: "\\uD800", codes: ["INVALID_ESCAPE"], note: "short escape lone high surrogate rejected (Stage 0 gate)" },
    { id: "uni3-short-lone-low", inner: "\\uDC00", codes: ["INVALID_ESCAPE"], note: "short escape lone low surrogate rejected" },
    { id: "uni3-short-high-nonlow", inner: "\\uD800A", codes: ["INVALID_ESCAPE"], note: "high surrogate followed by non-low rejected" },
    { id: "uni3-short-low-after-text", inner: "A\\uDC00", codes: ["INVALID_ESCAPE"], note: "lone low surrogate after text rejected" },
    { id: "uni3-malformed-x", inner: "\\x41", codes: ["INVALID_ESCAPE"], note: "unsupported escape rejected" },
    { id: "uni3-malformed-short", inner: "\\u12", codes: ["INVALID_ESCAPE"], note: "short malformed unicode escape rejected" },
    { id: "uni3-out-of-range", inner: "\\u{110000}", codes: ["INVALID_ESCAPE"], note: "out-of-range scalar rejected" },
  ];
  for (const u of unicodeReject) {
    add({
      id: u.id,
      feature: "malformed_unicode",
      category: "malformed_unicode",
      kind: "check",
      requiredFeatures: [],
      source: textHandler(u.inner),
      expected: { status: "invalid", codes: u.codes },
      note: u.note,
    });
  }
  add({
    id: "uni3-literal-lone-high",
    feature: "malformed_unicode",
    category: "malformed_unicode",
    kind: "check",
    requiredFeatures: [],
    source: textHandler(LS),
    expected: { status: "invalid", anyError: true },
    note: "literal source unpaired high surrogate rejected",
  });
  add({
    id: "uni3-literal-lone-low",
    feature: "malformed_unicode",
    category: "malformed_unicode",
    kind: "check",
    requiredFeatures: [],
    source: textHandler(LL),
    expected: { status: "invalid", anyError: true },
    note: "literal source unpaired low surrogate rejected",
  });
  const unicodeFormat = [
    { id: "uni3-paired-short-astral", inner: "\\uD83C\\uDFB5", value: "🎵", note: "valid paired surrogate escapes accepted/formatted" },
    { id: "uni3-brace-astral", inner: "\\u{1F3B5}", value: "🎵", note: "valid scalar brace escape accepted/formatted" },
    { id: "uni3-raw-astral", inner: "🎵", value: "🎵", note: "literal astral character accepted/formatted" },
    { id: "uni3-backspace-formfeed", inner: "\\u0008\\u000c", value: "\b\f", note: "formatter emits reparseable escapes for control chars" },
    { id: "uni3-nul-escape", inner: "\\u0000", value: "\u0000", note: "NUL escape roundtrip" },
    { id: "uni3-raw-nonascii", inner: "é 🎵", value: "é 🎵", note: "raw non-ASCII roundtrip" },
  ];
  for (const u of unicodeFormat) {
    add({
      id: u.id,
      feature: "malformed_unicode",
      category: "malformed_unicode",
      kind: "format",
      requiredFeatures: [],
      source: textHandler(u.inner),
      event: "go",
      expected: { status: "valid", value: u.value },
      note: u.note,
    });
  }
  add({
    id: "uni3-astral-span",
    feature: "malformed_unicode",
    category: "malformed_unicode",
    kind: "inspect",
    requiredFeatures: [],
    source: textHandler("🎵"),
    findText: "🎵",
    offsetDelta: 0,
    expected: { status: "valid", kind: "TextLit", type: "text", spanText: '"🎵"' },
    note: "inspect span preserves literal astral source range",
  });
  const unicodeBoundary = [
    { id: "uni3-boundary-state-lone-high", src: "on go(s: text, e: num) -> { state: text, actions: list<action> } { { state: s, actions: [] } }\n", payload: 0, state: LS },
    { id: "uni3-boundary-event-lone-low", src: "on go(e: text) -> { state: num, actions: list<action> } { { state: 1, actions: [] } }\n", payload: LL, state: null },
    { id: "uni3-boundary-capability-arg", src: "on go(e: text) -> list<action> { [ui.text(\"slot\", e)] }\n", payload: LS, state: null },
  ];
  for (const u of unicodeBoundary) {
    add({
      id: u.id,
      feature: "malformed_unicode",
      category: "malformed_unicode",
      kind: "plan",
      requiredFeatures: [],
      source: u.src,
      event: "go",
      payload: u.payload,
      state: u.state,
      expected: { status: "valid", planErrorAny: true },
      note: "host text boundary rejects unpaired surrogate consistently",
    });
  }

  // ================= Resource limits =================
  add({
    id: "res-source-too-large",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "check",
    requiredFeatures: [],
    source: `fn f() -> text { "${"a".repeat(33000)}" }`,
    expected: { status: "invalid", codes: ["SOURCE_TOO_LARGE"] },
    note: "maxSourceBytes enforced before lexing",
  });
  add({
    id: "res-nesting-too-deep",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "check",
    requiredFeatures: [],
    source: `fn f() -> num { ${"(".repeat(40)}1${")".repeat(40)} }`,
    expected: { status: "invalid", codes: ["NESTING_TOO_DEEP"] },
    note: "maxNesting enforced by parser",
  });
  add({
    id: "res-ast-too-large",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "check",
    requiredFeatures: [],
    source: `fn f() -> num { ${BIG_ADD} }`,
    expected: { status: "invalid", codes: ["AST_TOO_LARGE"] },
    note: "maxAstNodes enforced during parsing",
  });
  add({
    id: "res-range-baseline-too-long",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("list<num>", "range(0, 2001)"),
    event: "go",
    expected: { status: "valid", planError: "LIST_TOO_LONG" },
    note: "range expansion rejected before materialising 2001 items",
  });
  add({
    id: "res-range-baseline-boundary-ok",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("list<num>", "range(0, 2000)"),
    event: "go",
    expected: { status: "valid", value: refRange(0, 2000) },
    note: "range at maxListLength boundary succeeds",
  });
  add({
    id: "res-repeat-too-long",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("list<num>", "repeat(2001, 0)"),
    event: "go",
    expected: { status: "valid", planError: "LIST_TOO_LONG" },
    note: "repeat cap enforced",
  });
  add({
    id: "res-fuel-exhausted",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("num", "1 + 2 + 3 + 4 + 5"),
    event: "go",
    limits: { maxFuel: 5 },
    expected: { status: "valid", planError: "FUEL_EXHAUSTED" },
    note: "fuel cap enforced",
  });
  add({
    id: "res-allocation-limit",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: "on go() -> list<action> { [] }\n",
    event: "go",
    limits: { maxAllocations: 0 },
    expected: { status: "valid", planError: "ALLOCATION_LIMIT" },
    note: "allocation cap enforced",
  });
  add({
    id: "res-call-depth",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("num", "f1()", "", "fn f1() -> num { f2() }\nfn f2() -> num { 1 }"),
    event: "go",
    limits: { maxCallDepth: 1 },
    expected: { status: "valid", planError: "CALL_DEPTH_EXCEEDED" },
    note: "call depth cap enforced",
  });
  add({
    id: "res-max-actions",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: "on go() -> list<action> { [ui.enable(\"a\", true), ui.enable(\"b\", true), ui.enable(\"c\", true)] }\n",
    event: "go",
    limits: { maxActions: 2 },
    expected: { status: "valid", planError: "ACTION_LIMIT_EXCEEDED" },
    note: "action count cap enforced",
  });
  add({
    id: "res-state-too-large",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("text", "\"1234567890\""),
    event: "go",
    limits: { maxStateBytes: 8 },
    expected: { status: "valid", planError: "STATE_TOO_LARGE" },
    note: "state byte cap enforced",
  });
  add({
    id: "res-string-too-long",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler("text", "\"abcdefgh\" ++ \"ijklmnop\""),
    event: "go",
    limits: { maxStringLength: 10 },
    expected: { status: "valid", planError: "STRING_TOO_LONG" },
    note: "maxStringLength enforced at runtime",
  });
  add({
    id: "res-rational-overflow-baseline",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: [],
    source: handler(RAT, "time.add(time.rat(9007199254740991, 1), time.rat(1, 1))"),
    event: "go",
    expected: { status: "valid", planError: "SAFE_INTEGER_OVERFLOW" },
    note: "exact rational overflow rejected by std.time",
  });
  add({
    id: "res-range-sugar-too-long",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "plan",
    requiredFeatures: ["range"],
    source: handler("list<num>", "0..2001"),
    event: "go",
    expected: { status: "valid", planError: "LIST_TOO_LONG" },
    note: "range sugar shares bounded expansion policy",
  });
  add({
    id: "res-range-sugar-unsafe-bound",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "check",
    requiredFeatures: ["range"],
    source: "fn f() -> list<num> { 999999999999999999999..8 }",
    expected: { status: "invalid", codes: ["UNSAFE_RANGE_BOUND"] },
    note: "unsafe range bound rejected before materialising",
  });
  add({
    id: "res-rat-unsafe-explicit",
    feature: "resource_limits",
    category: "resource_limits",
    kind: "check",
    requiredFeatures: ["explicit_rat"],
    source: `fn f() -> ${RAT} { rat(9007199254740992, 1) }`,
    expected: { status: "invalid", codes: ["SAFE_INTEGER_OVERFLOW"] },
    note: "explicit rat rejects unsafe integer component",
  });

  // ================= Stale patches and repair identity =================
  add({
    id: "patch3-baseline-hole",
    feature: "stale_patches",
    category: "stale_patches",
    kind: "patch",
    requiredFeatures: [],
    source: "// keep this comment\nfn f() -> action { turtle.turn(?angle) }",
    holeName: "angle",
    replacement: "90",
    expectedPatchedSource: "// keep this comment\nfn f() -> action { turtle.turn(90) }",
    expectedRecheckStatus: "valid",
    note: "baseline stale revision refusal and comment-preserving patch",
  });
  add({
    id: "patch3-expression-body-hole",
    feature: "stale_patches",
    category: "stale_patches",
    kind: "patch",
    requiredFeatures: ["expression_body"],
    source: handler("num", "f(2)", "", "fn f(x: num) -> num = x + ?n"),
    holeName: "n",
    replacement: "1",
    expectedRecheckStatus: "valid",
    expectedValue: 3,
    note: "hole in expression body patches cleanly and plans",
  });
  add({
    id: "patch3-range-hole",
    feature: "stale_patches",
    category: "stale_patches",
    kind: "patch",
    requiredFeatures: ["range"],
    source: handler("list<num>", "f()", "", "fn f() -> list<num> = 0..?end"),
    holeName: "end",
    replacement: "4",
    expectedRecheckStatus: "valid",
    expectedValue: [0, 1, 2, 3],
    note: "hole in range bound patches cleanly and plans",
  });
  add({
    id: "patch3-timed-duration-hole",
    feature: "stale_patches",
    category: "stale_patches",
    kind: "patch",
    requiredFeatures: ["rational_literal", "timed_at"],
    source:
      "fn f(x: num) -> { value: num, duration: { n: num, d: num } } = x @ ?d\n" +
      handler(RAT, "f(9).duration"),
    holeName: "d",
    replacement: "1/4r",
    expectedRecheckStatus: "valid",
    expectedValue: refRat(1, 4),
    note: "hole in timed duration patches cleanly and plans",
  });

  // ================= Shadowing / authoritative sugar =================
  add({
    id: "shadow3-range-fn-reserved",
    feature: "shadowing",
    category: "shadowing",
    kind: "check",
    requiredFeatures: [],
    source: "fn range(a: num, b: num) -> list<num> { [] }\nfn f() -> num { 1 }\n",
    expected: { status: "invalid", codes: ["RESERVED_NAME"] },
    note: "user fn cannot redefine range builtin",
  });
  add({
    id: "shadow3-range-let-reserved",
    feature: "shadowing",
    category: "shadowing",
    kind: "check",
    requiredFeatures: [],
    source: handler("num", "range", "let range = 9"),
    expected: { status: "invalid", codes: ["RESERVED_NAME"] },
    note: "local let cannot bind reserved builtin name",
  });
  add({
    id: "shadow3-let-rat-sugar",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["rational_literal"],
    source: handler(RAT, "1/4r", "let rat = 99"),
    expectedValue: refRat(1, 4),
    note: "local binding named rat cannot alter rational literal sugar",
  });
  add({
    id: "shadow3-let-rat-constructor",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["explicit_rat"],
    source: handler(RAT, "rat(1, 4)", "let rat = 99"),
    expectedValue: refRat(1, 4),
    note: "local binding named rat cannot alter authoritative constructor",
  });
  add({
    id: "shadow3-let-range-sugar",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["range"],
    source: handler("list<num>", "0..4", "let range = 99"),
    expectedValue: [0, 1, 2, 3],
    note: "local binding named range cannot alter range sugar",
  });
  add({
    id: "shadow3-let-hold-sugar",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["rational_literal", "timed_at"],
    source: handler(SEG, "7 @ 1/4r", "let hold = 99"),
    expectedValue: { value: 7, duration: refRat(1, 4) },
    note: "local binding named hold cannot alter @ sugar",
  });
  add({
    id: "shadow3-fn-rat-authoritative",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["expression_body", "rational_literal", "explicit_rat"],
    source:
      "fn rat(n: num, d: num) -> { n: num, d: num } = { n: 0, d: 1 }\n" +
      "fn f() -> { n: num, d: num } = 1/4r\n" +
      "fn g() -> { n: num, d: num } = rat(1, 4)\n" +
      handler(`{ f: ${RAT}, g: ${RAT} }`, "{ f: f(), g: g() }"),
    expectedValue: { f: refRat(1, 4), g: refRat(1, 4) },
    note: "user fn named rat must not override literal or authoritative constructor (reject or authoritative value)",
  });
  add({
    id: "shadow3-fn-hold-authoritative",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["expression_body", "rational_literal", "explicit_rat", "explicit_hold", "timed_at"],
    source:
      `fn hold(v: num, d: ${RAT}) -> ${SEG} = { value: 0, duration: { n: 1, d: 1 } }\n` +
      `fn f(x: num) -> ${SEG} = x @ 1/4r\n` +
      `fn g(x: num) -> ${SEG} = hold(x, rat(1, 4))\n` +
      handler(`{ f: ${SEG}, g: ${SEG} }`, "{ f: f(7), g: g(7) }"),
    expectedValue: { f: { value: 7, duration: refRat(1, 4) }, g: { value: 7, duration: refRat(1, 4) } },
    note: "user fn named hold must not override @ or authoritative constructor (reject or authoritative value)",
  });
  add({
    id: "shadow3-fn-range-sugar",
    feature: "shadowing",
    category: "shadowing",
    kind: "shadow",
    requiredFeatures: ["range", "expression_body"],
    source: "fn range(a: num, b: num) -> list<num> { [] }\n" + handler("list<num>", "0..4"),
    expectedValue: [0, 1, 2, 3],
    note: "user fn named range must not override range sugar (reject or authoritative value)",
  });

  // ================= Typed holes =================
  add({
    id: "holes3-expression-body",
    feature: "typed_holes",
    category: "typed_holes",
    kind: "holes",
    requiredFeatures: ["expression_body"],
    source: "fn f(x: num) -> num = x + ?n",
    expected: { status: "incomplete", holes: [{ name: "n", expectedType: "num" }] },
    note: "hole in expression body receives expected num type",
  });
  add({
    id: "holes3-range-bounds",
    feature: "typed_holes",
    category: "typed_holes",
    kind: "holes",
    requiredFeatures: ["range"],
    source: "fn f() -> list<num> { ?lo..?hi }",
    expected: { status: "incomplete", holes: [{ name: "lo", expectedType: "num" }, { name: "hi", expectedType: "num" }] },
    note: "range bound holes receive expected num types",
  });
  add({
    id: "holes3-at-value",
    feature: "typed_holes",
    category: "typed_holes",
    kind: "holes",
    requiredFeatures: ["rational_literal", "timed_at"],
    source: `fn f() -> { value: num, duration: ${RAT} } { ?v @ 1/4r }`,
    expected: { status: "incomplete", holes: [{ name: "v", expectedType: "num", scopeExcludesPrefix: "__pipe_" }] },
    note: "timed value hole receives expected type and no synthetic scope",
  });
  add({
    id: "holes3-at-duration",
    feature: "typed_holes",
    category: "typed_holes",
    kind: "holes",
    requiredFeatures: ["timed_at"],
    source: `fn f(x: num) -> { value: num, duration: ${RAT} } { x @ ?d }`,
    expected: { status: "incomplete", holes: [{ name: "d", expectedType: RAT, scopeExcludesPrefix: "__pipe_" }] },
    note: "timed duration hole receives expected rational record type",
  });
  add({
    id: "holes3-rat-constructor",
    feature: "typed_holes",
    category: "typed_holes",
    kind: "holes",
    requiredFeatures: ["explicit_rat"],
    source: `fn f() -> ${RAT} { rat(?n, ?d) }`,
    expected: { status: "incomplete", holes: [{ name: "n", expectedType: "num" }, { name: "d", expectedType: "num" }] },
    note: "explicit rat constructor holes receive expected num types",
  });
  add({
    id: "holes3-combined-segment",
    feature: "typed_holes",
    category: "typed_holes",
    kind: "holes",
    requiredFeatures: ["expression_body", "rational_literal", "timed_at"],
    source: `type Rat = { n: num, d: num }\ntype Segment = { value: num, duration: Rat }\nfn motif() -> list<Segment> = [0 @ ?dur, 4 @ 1/4r]`,
    expected: { status: "incomplete", holes: [{ name: "dur", expectedType: RAT }] },
    note: "hole inside Simon-P motif receives duration type",
  });

  // ================= Precedence and sugar semantics =================
  add({
    id: "prec3-range-additive-left",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["range"],
    source: handler("list<num>", "f()", "", "fn f() -> list<num> { 1 + 1..6 }"),
    event: "go",
    expected: { status: "valid", value: [2, 3, 4, 5] },
    note: "additive binds tighter than range on left",
  });
  add({
    id: "prec3-range-additive-right",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["range"],
    source: handler("list<num>", "f()", "", "fn f() -> list<num> { 0..2 + 3 }"),
    event: "go",
    expected: { status: "valid", value: [0, 1, 2, 3, 4] },
    note: "additive binds tighter than range on right",
  });
  add({
    id: "prec3-range-then-at",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["range", "rational_literal", "timed_at"],
    source: handler(`{ value: list<num>, duration: ${RAT} }`, "f()", "", `fn f() -> { value: list<num>, duration: ${RAT} } { 0..3 @ 1/4r }`),
    event: "go",
    expected: { status: "valid", value: { value: [0, 1, 2], duration: refRat(1, 4) } },
    note: "range binds tighter than @",
  });
  add({
    id: "prec3-at-equals-parenthesised",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["rational_literal", "timed_at"],
    source: handler("bool", "1 @ 1/4r == 1 @ 1/4r"),
    event: "go",
    expected: { status: "valid", value: true },
    note: "@ binds tighter than equality; timed records compare by value",
  });
  add({
    id: "prec3-timed-eq-parenthesised",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["rational_literal", "timed_at"],
    source: handler("bool", "(1 @ 1/4r) == (1 @ 1/4r)"),
    event: "go",
    expected: { status: "valid", value: true },
    note: "parenthesised timed equality",
  });
  add({
    id: "prec3-pipe-map-range",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["range"],
    source: handler("list<num>", "f()", "", "fn inc(x: num) -> num { x + 1 }\nfn f() -> list<num> { (0..4) |> map(inc) }"),
    event: "go",
    expected: { status: "valid", value: [1, 2, 3, 4] },
    note: "range operand pipes into map",
  });
  add({
    id: "prec3-no-implicit-num-rational",
    feature: "precedence",
    category: "precedence",
    kind: "check",
    requiredFeatures: ["rational_literal"],
    source: `fn f() -> ${RAT} { 1 + 1/4r }`,
    expected: { status: "invalid", codes: ["TYPE_MISMATCH"] },
    note: "no implicit num/rational conversion",
  });
  add({
    id: "prec3-no-implicit-rational-rational",
    feature: "precedence",
    category: "precedence",
    kind: "check",
    requiredFeatures: ["rational_literal"],
    source: `fn f() -> ${RAT} { 1/4r + 1/4r }`,
    expected: { status: "invalid", anyCodes: ["TYPE_MISMATCH", "UNSUPPORTED_OPERATOR", "INVALID_ARGUMENT"] },
    note: "rational records use explicit time operations, not numeric +",
  });
  add({
    id: "prec3-unsuffixed-division",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: [],
    source: handler("num", "2 * 1/4"),
    event: "go",
    expected: { status: "valid", value: 0.5 },
    note: "1/4 stays ordinary numeric division with multiplicative precedence",
  });
  add({
    id: "prec3-rat-equality-normalised",
    feature: "precedence",
    category: "precedence",
    kind: "plan",
    requiredFeatures: ["explicit_rat"],
    source: handler("bool", "rat(2, 8) == rat(1, 4)"),
    event: "go",
    expected: { status: "valid", value: true },
    note: "canonical rational records compare structurally",
  });
  add({
    id: "prec3-at-nested-action-forbidden",
    feature: "precedence",
    category: "precedence",
    kind: "forbidden",
    requiredFeatures: ["rational_literal", "timed_at"],
    source:
      `fn make() -> { value: action, duration: ${RAT} } { turtle.forward(1) @ 1/4r }\n` +
      handler("num", "1", "let s = make()"),
    note: "timed values cannot nest action values",
  });

  // ================= Formatter identity for Simon-P =================
  add({
    id: "fmt3-simonp-motif",
    feature: "formatter_identity",
    category: "formatter_identity",
    kind: "format",
    requiredFeatures: ["expression_body", "rational_literal", "timed_at"],
    source: exactPatternSource,
    event: "go",
    expected: { status: "valid", value: exactPatternExpected },
    note: "formatter preserves AST/value identity and idempotence for exact-time motif",
  });
  add({
    id: "fmt3-simonp-precedence",
    feature: "formatter_identity",
    category: "formatter_identity",
    kind: "format",
    requiredFeatures: ["expression_body", "range", "rational_literal", "timed_at"],
    source:
      "fn inc(x: num) -> num = x + 1\n" +
      `fn f(a: num, b: num) -> { seg: ${SEG}, nums: list<num>, eq: bool } {\n` +
      "  { seg: a + b @ 1/4r, nums: 0..3 |> map(inc), eq: (a > b) @ 1/4r == (a > b) @ 1/4r }\n" +
      "}\n" +
      `on go() -> { state: { seg: ${SEG}, nums: list<num>, eq: bool }, actions: list<action> } { { state: f(2, 5), actions: [] } }\n`,
    event: "go",
    expected: { status: "valid", value: { seg: { value: 7, duration: refRat(1, 4) }, nums: [1, 2, 3], eq: true } },
    note: "formatter preserves mixed range/@/pipe/expression-body precedence",
  });
  add({
    id: "fmt3-simonp-guard-formatted-source",
    feature: "formatter_identity",
    category: "formatter_identity",
    kind: "format",
    requiredFeatures: ["expression_body", "range", "rational_literal", "timed_at"],
    source:
      "fn f() -> list<{ value: num, duration: { n: num, d: num } }> =\n" +
      "  [\n" +
      "    0 @ 1/4r,\n" +
      "    4 @ 1/4r\n" +
      "  ]\n" +
      `on go() -> { state: list<${SEG}>, actions: list<action> } { { state: f(), actions: [] } }\n`,
    event: "go",
    expected: { status: "valid", value: refSegments([[0, 1, 4], [4, 1, 4]]) },
    note: "multi-line list/expression body formats and reparses with same AST/value",
  });

  // ================= Exact-time pattern fixtures =================
  add({
    id: "time3-baseline-std-time",
    feature: "exact_time_patterns",
    category: "exact_time_patterns",
    kind: "plan",
    requiredFeatures: [],
    source: handler(
      `{ sum: ${RAT}, in_a: bool, in_b: bool, ticks: num }`,
      "{ sum: time.add(a, b), in_a: time.in_window(a, time.rat(1, 4), time.rat(1, 2)), in_b: time.in_window(time.rat(1, 2), time.rat(1, 4), time.rat(1, 2)), ticks: time.to_ticks(time.rat(1, 3), 12) }",
      "let a = time.rat(1, 3)\nlet b = time.rat(1, 6)"
    ),
    event: "go",
    expected: {
      status: "valid",
      value: {
        sum: refTimeAdd(refRat(1, 3), refRat(1, 6)),
        in_a: refTimeInWindow(refRat(1, 3), refRat(1, 4), refRat(1, 2)),
        in_b: refTimeInWindow(refRat(1, 2), refRat(1, 4), refRat(1, 2)),
        ticks: refTimeToTicks(refRat(1, 3), 12),
      },
    },
    note: "baseline exact-time std.time semantics including half-open window and inexact tick guard",
  });
  add({
    id: "time3-exact-inexact-ticks-reject",
    feature: "exact_time_patterns",
    category: "exact_time_patterns",
    kind: "plan",
    requiredFeatures: [],
    source: handler("num", "time.to_ticks(time.rat(1, 5), 12)"),
    event: "go",
    expected: { status: "valid", planError: "INEXACT_TICK_CONVERSION" },
    note: "inexact tick conversion rejected at boundaries",
  });
  add({
    id: "time3-exact-motif-onsets",
    feature: "exact_time_patterns",
    category: "exact_time_patterns",
    kind: "plan",
    requiredFeatures: ["expression_body", "rational_literal", "explicit_rat", "timed_at"],
    source: exactPatternSource,
    event: "go",
    expected: { status: "valid", value: exactPatternExpected },
    note: "exact prefix onsets, thirds, 3:4 ticks and half-open windows across motif/variation",
  });
  add({
    id: "time3-at-closed-record-shape",
    feature: "exact_time_patterns",
    category: "exact_time_patterns",
    kind: "plan",
    requiredFeatures: ["rational_literal", "timed_at"],
    source: handler(SEG, "0 @ 1/2r"),
    event: "go",
    expected: { status: "valid", value: { value: 0, duration: refRat(1, 2) } },
    note: "@ yields closed { value, duration } record, no scheduling side effects",
  });
  add({
    id: "time3-at-matched-pair",
    feature: "exact_time_patterns",
    category: "exact_time_patterns",
    kind: "plan",
    requiredFeatures: ["explicit_rat", "timed_at"],
    source: handler(SEG, "f() @ rat(1, 4)", "", `fn f() -> num { 7 }`) ,
    event: "go",
    expected: { status: "valid", value: { value: 7, duration: refRat(1, 4) } },
    note: "value expression evaluated before @, same as hold(7, rat(1,4))",
  });

  return out;
}
