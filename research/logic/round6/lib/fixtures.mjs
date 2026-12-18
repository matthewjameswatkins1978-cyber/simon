// SIMON-LOGIC-006 fixtures: variant types, exhaustive match, Option/Outcome, typed holes,
// native module interfaces/linking, diagnostics, resources, formatting/GBNF.
// Expectations are independent of the prototype implementation.
import { sha256Text } from "./checker.mjs";

const SHAPE_DECL = `type Shape =
  | Circle { radius: num }
  | Rect { width: num, height: num }
`;
const AREA_FN = `fn area(s: Shape) -> num = match s { Circle { radius } => radius * radius, Rect { width, height } => width * height }`;
const MAIN_SHAPE = `module main\n${SHAPE_DECL}${AREA_FN}\nexport fn test() -> num = area(Circle { radius: 3 }) + area(Rect { width: 4, height: 5 })\n`;

function variantModule(body) {
  return `module main\n${SHAPE_DECL}${AREA_FN}\n${body}\n`;
}
function geoModule(extra = "") {
  const exportedShape = SHAPE_DECL.replace("type Shape =", "export type Shape =");
  return `module geo\n${exportedShape}export ${AREA_FN}\n${extra}`;
}

export function buildVariantFixtures() {
  const F = [];
  const add = (f) => F.push({ expect: { status: "valid" }, ...f });

  // ---------- Variant declarations & constructors ----------
  add({
    id: "r6-variant-area-eval",
    feature: "variants_constructors",
    source: MAIN_SHAPE,
    eval: { fn: "test", expectedValue: 9 + 20 },
    note: "closed variant declaration, constructor expressions and exhaustive match evaluate independently",
  });
  add({
    id: "r6-variant-nullary",
    feature: "variants_constructors",
    source: `module main\nexport type Status = Ready | Busy { code: num } | Failed { message: text }\nexport fn label(s: Status) -> num = match s { Ready => 0, Busy { code } => code, Failed { message } => -1 }\nexport fn test() -> num = label(Ready) + label(Busy { code: 4 }) + label(Failed { message: "no" })\n`,
    eval: { fn: "test", expectedValue: 3 },
    note: "nullary and payload constructors",
  });
  add({
    id: "r6-variant-alias-type",
    feature: "variants_constructors",
    source: `module main\ntype ShapeAlias = Shape\ntype Shape = Circle { radius: num } | Rect { width: num, height: num }\nexport fn test() -> num = match (Circle { radius: 2 }) { Circle { radius } => radius, Rect { width, height } => width + height }\n`,
    eval: { fn: "test", expectedValue: 2 },
    note: "type aliases resolve through closed variants",
  });
  add({
    id: "r6-constructor-expected-type-disambiguates",
    feature: "variants_constructors",
    modules: {
      a: `module a\nexport type A = Same { a: num } | OtherA\n`,
      b: `module b\nexport type B = Same { b: num } | OtherB\n`,
      main: `module main\nimport a as ma { A }\nimport b as mb { B }\nexport fn takeA(x: ma.A) -> num = match x { Same { a } => a, OtherA => 0 }\nexport fn takeB(x: mb.B) -> num = match x { Same { b } => b, OtherB => 0 }\nexport fn test() -> num = takeA(Same { a: 3 }) + takeB(Same { b: 4 })\n`,
    },
    entry: "main",
    eval: { fn: "test", moduleId: "main", expectedValue: 7 },
    note: "same constructor tag across imported variants resolves by expected type",
  });
  add({
    id: "r6-constructor-ambiguous-unannotated",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["AMBIGUOUS_CONSTRUCTOR"] },
    modules: {
      a: `module a\nexport type A = Same { a: num } | OtherA\n`,
      b: `module b\nexport type B = Same { b: num } | OtherB\n`,
      main: `module main\nimport a as ma { A }\nimport b as mb { B }\nexport fn test() -> num = match (Same { a: 1 }) { Same { a } => a, OtherA => 0 }\n`,
    },
    entry: "main",
    note: "ambiguous constructor tag without expected type rejected with candidate suggestions",
  });
  add({
    id: "r6-constructor-missing-field",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["MISSING_CONSTRUCTOR_FIELD"] },
    source: variantModule(`export fn test() -> num = area(Circle)`),
    note: "payload constructor called without fields rejected",
  });
  add({
    id: "r6-constructor-extra-field",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["UNKNOWN_FIELD"] },
    source: variantModule(`export fn test() -> num = area(Rect { width: 2, height: 3, depth: 4 })`),
    note: "unknown constructor field rejected",
  });
  add({
    id: "r6-constructor-wrong-field-type",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["TYPE_MISMATCH"] },
    source: variantModule(`export fn test() -> num = area(Circle { radius: "big" })`),
    note: "wrong payload field type rejected",
  });
  add({
    id: "r6-variant-recursive-rejected",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["RECURSIVE_TYPE"] },
    source: `module main\ntype Tree = Node { value: num, children: list<Tree> } | Leaf\nexport fn f(t: Tree) -> num = match t { Node { value, children } => value, Leaf => 0 }\n`,
    note: "recursive variant declarations remain forbidden (bounded finite types only)",
  });
  add({
    id: "r6-variant-duplicate-constructor",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["DUPLICATE_CONSTRUCTOR"] },
    source: `module main\ntype T = A | A\nexport fn f(x: T) -> num = match x { A => 1 }\n`,
    note: "duplicate constructor tags rejected",
  });
  add({
    id: "r6-variant-duplicate-field",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["DUPLICATE_FIELD"] },
    source: `module main\ntype T = A { x: num, x: text }\nexport fn f(t: T) -> num = match t { A { x } => 1 }\n`,
    note: "duplicate constructor field rejected",
  });
  add({
    id: "r6-unknown-type-in-variant",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["UNKNOWN_TYPE"] },
    source: `module main\ntype T = A { x: Missing }\nexport fn f(t: T) -> num = match t { A { x } => 0 }\n`,
    note: "unknown payload type rejected",
  });
  add({
    id: "r6-unknown-constructor-expression",
    feature: "variants_constructors",
    expect: { status: "invalid", codes: ["UNKNOWN_CONSTRUCTOR"] },
    source: variantModule(`export fn test() -> num = area(Triangle { base: 2 })`),
    note: "unknown constructor in expression rejected",
  });

  // ---------- Exhaustive match / patterns ----------
  add({
    id: "r6-match-exhaustive-basic",
    feature: "exhaustive_match",
    source: MAIN_SHAPE,
    eval: { fn: "test", expectedValue: 29 },
    note: "complete constructor arm set accepted",
  });
  add({
    id: "r6-match-wildcard",
    feature: "exhaustive_match",
    source: `module main\nexport type T = A | B | C\nexport fn test() -> num = match B { A => 1, _ => 2 }\n`,
    eval: { fn: "test", expectedValue: 2 },
    note: "wildcard arm covers remaining constructors",
  });
  add({
    id: "r6-match-nested-exhaustive",
    feature: "exhaustive_match",
    source: `module main\ntype Inner = X { n: num } | Y\ntype Outer = P { inner: Inner } | Q\nexport fn test() -> num = match (P { inner: Y }) { P { inner: X { n } } => n, P { inner: Y } => 1, Q => 2 }\n`,
    eval: { fn: "test", expectedValue: 1 },
    note: "nested constructor patterns exhaust both outer and inner constructors",
  });
  add({
    id: "r6-match-non-exhaustive-missing-ctor",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["NON_EXHAUSTIVE_MATCH"], witnessContains: "Rect" },
    source: variantModule(`export fn test() -> num = match (Circle { radius: 1 }) { Circle { radius } => radius }`),
    note: "missing Rect constructor diagnosed with missing witness",
  });
  add({
    id: "r6-match-nested-non-exhaustive",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["NON_EXHAUSTIVE_MATCH"], witnessContains: "Y" },
    source: `module main\ntype Inner = X { n: num } | Y\ntype Outer = P { inner: Inner } | Q\nexport fn f(o: Outer) -> num = match o { P { inner: X { n } } => n, Q => 0 }\n`,
    note: "nested pattern missing inner constructor diagnosed",
  });
  add({
    id: "r6-match-duplicate-case",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["DUPLICATE_MATCH_CASE"] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num = match t { A => 1, A => 2, B => 3 }\n`,
    note: "duplicate constructor arm diagnosed",
  });
  add({
    id: "r6-match-unreachable-wildcard-last",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["UNREACHABLE_MATCH_CASE"] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num = match t { _ => 0, A => 1 }\n`,
    note: "arm after wildcard unreachable",
  });
  add({
    id: "r6-match-empty-arms",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["NON_EXHAUSTIVE_MATCH"] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num = match t { }\n`,
    note: "empty match non-exhaustive",
  });
  add({
    id: "r6-match-unknown-constructor",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["UNKNOWN_CONSTRUCTOR"] },
    source: variantModule(`export fn test() -> num = area(Circle { radius: 2 })\nexport fn bad(s: Shape) -> num = match s { Circle { radius } => radius, Triangle { base } => base }`),
    note: "unknown constructor in pattern rejected",
  });
  add({
    id: "r6-match-unknown-pattern-field",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["UNKNOWN_FIELD"] },
    source: variantModule(`export fn bad(s: Shape) -> num = match s { Circle { radius, color } => radius, Rect { width, height } => width }`),
    note: "unknown field in pattern rejected",
  });
  add({
    id: "r6-match-duplicate-pattern-field",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["DUPLICATE_PATTERN_FIELD"] },
    source: variantModule(`export fn bad(s: Shape) -> num = match s { Circle { radius, radius } => radius, Rect { width, height } => width }`),
    note: "duplicate pattern field rejected",
  });
  add({
    id: "r6-match-duplicate-binding",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["DUPLICATE_PATTERN_BINDING"] },
    source: `module main\nexport type T = A { x: num, y: num }\nexport fn f(t: T) -> num = match t { A { x: v, y: v } => v }\n`,
    note: "duplicate variable binding inside a pattern rejected",
  });
  add({
    id: "r6-match-not-variant",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["MATCH_NOT_VARIANT"] },
    source: `module main\nexport fn f(n: num) -> num = match n { _ => 1 }\n`,
    note: "match on non-variant scrutinee rejected",
  });
  add({
    id: "r6-match-branch-type-mismatch",
    feature: "exhaustive_match",
    expect: { status: "invalid", codes: ["BRANCH_TYPE_MISMATCH"] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num = match t { A => 1, B => "two" }\n`,
    note: "incompatible arm result types rejected",
  });
  add({
    id: "r6-match-rename-binding",
    feature: "exhaustive_match",
    source: `module main\nexport type T = A { n: num } | B\nexport fn test() -> num = match (A { n: 5 }) { A { n: value } => value, B => 0 }\n`,
    eval: { fn: "test", expectedValue: 5 },
    note: "explicit pattern field rename binds value",
  });
  add({
    id: "r6-match-unqualified-nullary",
    feature: "exhaustive_match",
    source: `module main\nexport type T = Red | Green | Blue\nexport fn test() -> num = match Red { Red => 1, Green => 2, Blue => 3 }\n`,
    eval: { fn: "test", expectedValue: 1 },
    note: "nullary constructor patterns accepted",
  });

  // ---------- Option / Outcome ----------
  add({
    id: "r6-option-exhaustive",
    feature: "option_outcome",
    source: `module main\nexport fn unwrap(x: Option<num>) -> num = match x { Some { value } => value, None => 0 }\nexport fn test() -> num = unwrap(Some { value: 7 }) + unwrap(None)\n`,
    eval: { fn: "test", expectedValue: 7 },
    note: "built-in Option<T> Some/None constructor and exhaustive match",
  });
  add({
    id: "r6-outcome-exhaustive",
    feature: "option_outcome",
    source: `module main\nexport fn score(o: Outcome<num>) -> num = match o { Ok { value } => value, Err { message } => 0 }\nexport fn test() -> num = score(Ok { value: 9 }) + score(Err { message: "bad" })\n`,
    eval: { fn: "test", expectedValue: 9 },
    note: "built-in Outcome<T> Ok/Err constructor and exhaustive match",
  });
  add({
    id: "r6-option-nested-exhaustive",
    feature: "option_outcome",
    source: `module main\nexport fn f(x: Option<Option<num>>) -> num = match x { Some { value: None } => 0, Some { value: Some { value } } => value, None => 0 }\nexport fn test() -> num = f(Some { value: Some { value: 4 } }) + f(Some { value: None })\n`,
    eval: { fn: "test", expectedValue: 4 },
    note: "nested Option patterns exhaustively matched",
  });
  add({
    id: "r6-option-nested-non-exhaustive",
    feature: "option_outcome",
    expect: { status: "invalid", codes: ["NON_EXHAUSTIVE_MATCH"] },
    source: `module main\nexport fn f(x: Option<Option<num>>) -> num = match x { None => 0, Some { value: Some { value } } => value }\n`,
    note: "nested Option missing Some{None} case diagnosed",
  });
  add({
    id: "r6-option-missing-context",
    feature: "option_outcome",
    expect: { status: "invalid", codes: ["MISSING_TYPE_CONTEXT"] },
    source: `module main\nexport fn f() -> num {\n  let x = Some { value: 3 }\n  match x { Some { value } => value, None => 0 }\n}\n`,
    note: "unannotated generic constructor missing type context rejected",
  });
  add({
    id: "r6-outcome-missing-err",
    feature: "option_outcome",
    expect: { status: "invalid", codes: ["NON_EXHAUSTIVE_MATCH"] },
    source: `module main\nexport fn f(o: Outcome<num>) -> num = match o { Ok { value } => value }\n`,
    note: "Outcome match missing Err rejected",
  });
  add({
    id: "r6-user-generic-rejected",
    feature: "option_outcome",
    expect: { status: "invalid", codes: ["USER_GENERICS_UNSUPPORTED"] },
    source: `module main\ntype Box<T> = Box { value: T }\nexport fn f(b: Box<num>) -> num = 1\n`,
    note: "user-defined generics not required/rejected in prototype",
  });

  // ---------- Typed holes ----------
  add({
    id: "r6-hole-match-arm-expected",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "r", expectedType: "num" }] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num = match t { A => 1, B => ?r }\n`,
    note: "hole in match arm inherits function return type num",
  });
  add({
    id: "r6-hole-match-arm-inferred-from-other-arm",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "h", expectedType: "num" }] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num {\n  let x = match t { A => 1, B => ?h }\n  x\n}\n`,
    note: "typed hole expected type propagated from other arm when no outer expected annotation",
  });
  add({
    id: "r6-hole-constructor-field",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "r", expectedType: "num" }] },
    source: variantModule(`export fn test() -> num = area(Circle { radius: ?r })`),
    note: "hole in constructor payload gets field type",
  });
  add({
    id: "r6-hole-list-and-record",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "n", expectedType: "num" }, { name: "t", expectedType: "text" }] },
    source: `module main\nexport type P = P { xs: list<num>, label: text }\nexport fn f() -> P = P { xs: [?n], label: ?t }\n`,
    note: "holes in list literal and text field get propagated element/field types",
  });
  add({
    id: "r6-hole-imported-arg-expected",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "s", expectedType: "Shape" }] },
    modules: { geo: geoModule(), main: `module main\nimport geo as g { Shape, area }\nexport fn total() -> num = g.area(?s)\n` },
    entry: "main",
    note: "hole passed to imported function gets imported variant parameter type",
  });
  add({
    id: "r6-hole-option-constructor",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "v", expectedType: "num" }] },
    source: `module main\nexport fn f() -> Option<num> = Some { value: ?v }\n`,
    note: "hole in Some payload gets instantiated type num",
  });
  add({
    id: "r6-hole-spans-and-patch",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "n", expectedType: "num" }] },
    source: `module main\nexport type T = A { x: num } | B\nexport fn f(t: T) -> num = match t { A { x } => x + ?n, B => 0 }\nexport fn g() -> num = f(A { x: 7 })\n`,
    patch: { holeName: "n", replacement: "5", expectStatus: "valid", evalFn: "g", evalArgs: [], evalExpected: 12 },
    note: "hole span captured and patchable",
  });
  add({
    id: "r6-hole-patch-module-boundary",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "s", expectedType: "Shape" }] },
    modules: { geo: geoModule(), main: `module main\nimport geo as g { Shape, area }\nexport fn total() -> num = g.area(?s)\n` },
    entry: "main",
    patch: { moduleId: "main", holeName: "s", replacement: "Circle { radius: 3 }", expectStatus: "valid", evalFn: "total", evalModuleId: "main", evalExpected: 9 },
    note: "cross-module hole patch with constructor expression resolves imported variant type and evaluates",
  });
  add({
    id: "r6-hole-unknown-scrutinee",
    feature: "typed_holes",
    expect: { status: "incomplete", holes: [{ name: "x", expectedType: "unknown" }] },
    source: `module main\nexport type T = A | B\nexport fn f() -> num = match ?x { A => 1, B => 2 }\n`,
    note: "hole in match scrutinee has unknown expected type (documented limitation)",
  });
  add({
    id: "r6-hole-in-pattern-malformed",
    feature: "typed_holes",
    expect: { status: "invalid", anyCodes: ["PARSE_ERROR", "MALFORMED_PATTERN"] },
    source: `module main\nexport type T = A | B\nexport fn f(t: T) -> num = match t { ?p => 1 }\n`,
    note: "hole in pattern position malformed (holes only in expressions)",
  });

  // ---------- Module interfaces / linking ----------
  add({
    id: "r6-module-basic-link-eval",
    feature: "module_interfaces",
    modules: {
      geo: geoModule(),
      main: `module main\nimport geo as g { Shape, area }\nexport fn total() -> num = g.area(Circle { radius: 2 }) + g.area(Rect { width: 3, height: 4 })\n`,
    },
    entry: "main",
    eval: { fn: "total", moduleId: "main", expectedValue: 16 },
    expectExtra: (report) => report.modules.geo.digest.startsWith("sha256:") && report.modules.main.exports.functions.some((f) => f.name === "total") && !report.modules.geo.exports.functions.some((f) => f.name === "hidden"),
    note: "offline module link, content digests, explicit exports, qualified import call, private helper hidden",
  });
  add({
    id: "r6-module-private-symbol",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["PRIVATE_SYMBOL"] },
    modules: { geo: geoModule("fn hidden(x: num) -> num = x + 1\n"), main: `module main\nimport geo as g { hidden }\nexport fn f() -> num = g.hidden(1)\n` },
    entry: "main",
    note: "importing private declaration rejected",
  });
  add({
    id: "r6-module-export-not-imported",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["SYMBOL_NOT_IMPORTED"] },
    modules: { geo: geoModule(), main: `module main\nimport geo as g { Shape }\nexport fn total() -> num = g.area(Circle { radius: 2 })\n` },
    entry: "main",
    note: "qualified call to exported but non-imported symbol rejected",
  });
  add({
    id: "r6-module-missing",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_NOT_FOUND"] },
    modules: { main: `module main\nimport nope as n { X }\nexport fn f() -> num = 1\n` },
    entry: "main",
    note: "missing host-resolved module rejected",
  });
  add({
    id: "r6-module-cycle",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_CYCLE"] },
    modules: {
      a: `module a\nimport b as b { Y }\nexport fn f() -> num = 1\n`,
      b: `module b\nimport a as a { X }\nexport fn g() -> num = 2\n`,
    },
    entry: "a",
    note: "module import cycle rejected",
  });
  add({
    id: "r6-module-self-cycle",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_CYCLE"] },
    modules: { a: `module a\nimport a as self { f }\nexport fn f() -> num = 1\n` },
    entry: "a",
    note: "self-import cycle rejected",
  });
  add({
    id: "r6-module-hash-pin-match",
    feature: "module_interfaces",
    modules: (() => {
      const geo = geoModule();
      const pin = sha256Text(geo).slice(7, 19);
      return { geo, main: `module main\nimport geo @ "${pin}" as g { Shape, area }\nexport fn total() -> num = g.area(Circle { radius: 2 })\n` };
    })(),
    entry: "main",
    eval: { fn: "total", moduleId: "main", expectedValue: 4 },
    expectExtra: (report) => report.modules.geo.digest.startsWith("sha256:"),
    note: "content-hash prefix pin verified during link",
  });
  add({
    id: "r6-module-hash-pin-mismatch",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_HASH_MISMATCH"] },
    modules: { geo: geoModule(), main: `module main\nimport geo @ "deadbeef" as g { Shape, area }\nexport fn total() -> num = 1\n` },
    entry: "main",
    note: "content-hash pin mismatch rejected",
  });
  add({
    id: "r6-module-header-mismatch",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_ID_MISMATCH"] },
    modules: { geo: `module other\nexport fn f() -> num = 1\n` },
    entry: "geo",
    note: "module header id must match host id",
  });
  add({
    id: "r6-module-remote-import-url",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["REMOTE_IMPORT_FORBIDDEN"] },
    source: `module main\nimport "https://example.com/x.simon" as x { f }\nexport fn g() -> num = 1\n`,
    note: "URL import forbidden (no runtime network/registry resolution)",
  });
  add({
    id: "r6-module-remote-import-path",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["REMOTE_IMPORT_FORBIDDEN"] },
    source: `module main\nimport "../evil" as x { f }\nexport fn g() -> num = 1\n`,
    note: "path traversal import forbidden",
  });
  add({
    id: "r6-module-private-type-in-exported-signature",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["PRIVATE_TYPE_IN_SIGNATURE"] },
    source: `module main\ntype Hidden = A { n: num } | B\nexport fn f(x: Hidden) -> num = match x { A { n } => n, B => 0 }\n`,
    note: "exported function cannot expose private local type",
  });
  add({
    id: "r6-module-private-type-in-exported-type",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["PRIVATE_TYPE_IN_SIGNATURE"] },
    source: `module main\ntype Hidden = A | B\nexport type Public = Wrap { hidden: Hidden }\n`,
    note: "exported type cannot reference private type",
  });
  add({
    id: "r6-module-duplicate-alias-and-symbol",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["DUPLICATE_IMPORT_SYMBOL"] },
    modules: { geo: geoModule(), main: `module main\nimport geo as g { Shape, Shape }\nexport fn f() -> num = 1\n` },
    entry: "main",
    note: "duplicate symbol in import list rejected",
  });
  add({
    id: "r6-module-duplicate-type-fn",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["DUPLICATE_FUNCTION"] },
    source: `module main\nexport fn f() -> num = 1\nexport fn f() -> num = 2\n`,
    note: "duplicate function declaration rejected",
  });
  add({
    id: "r6-module-type-fn-kind-mismatch",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["IMPORT_KIND_MISMATCH"] },
    modules: { geo: geoModule(), main: `module main\nimport geo as g { Shape }\nexport fn f() -> num = g.Shape(1)\n` },
    entry: "main",
    note: "using imported type as function rejected",
  });
  add({
    id: "r6-module-transitive-capabilities",
    feature: "module_interfaces",
    modules: {
      leaf: `module leaf\nexport fn emit() -> action = ui.text("slot", "hi")\n`,
      mid: `module mid\nimport leaf as l { emit }\nexport fn emit2() -> action = l.emit()\n`,
      main: `module main\nimport mid as m { emit2 }\nexport fn run() -> action = m.emit2()\n`,
    },
    entry: "main",
    options: { grants: { allowedCapabilities: ["ui.text"], allowedEffects: ["ui"] } },
    expectExtra: (report) => {
      const tc = report.transitiveCapabilities.main;
      return tc.capabilities.some((c) => c.name === "ui.text" && c.effect === "ui" && c.granted === true) && tc.byModule.leaf.includes("ui.text");
    },
    note: "transitive capability accounting across module graph with granted flag",
  });
  add({
    id: "r6-module-transitive-capability-not-granted",
    feature: "module_interfaces",
    modules: {
      leaf: `module leaf\nexport fn emit() -> action = turtle.turn(90)\n`,
      main: `module main\nimport leaf as l { emit }\nexport fn run() -> action = l.emit()\n`,
    },
    entry: "main",
    options: { grants: { allowedCapabilities: ["ui.text"], allowedEffects: ["ui"] } },
    expectExtra: (report) => report.transitiveCapabilities.main.capabilities.some((c) => c.name === "turtle.turn" && c.effect === "graphics" && c.granted === false),
    note: "ungranted transitive capability reported not granted; declarations never grant authority",
  });
  add({
    id: "r6-module-unknown-capability",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["UNKNOWN_CAPABILITY"] },
    source: `module main\nexport fn f() -> action = mystery.do(1)\n`,
    note: "unknown capability/qualifier diagnosed",
  });
  add({
    id: "r6-module-link-limit-modules",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_LIMIT_EXCEEDED"] },
    modules: (() => {
      const geo = geoModule();
      return { geo, main: `module main\nimport geo as g { Shape }\nexport fn f() -> num = 1\n` };
    })(),
    entry: "main",
    options: { limits: { maxModules: 1 } },
    note: "module count limit enforced",
  });
  add({
    id: "r6-module-link-limit-bytes",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_LIMIT_EXCEEDED"] },
    modules: { geo: geoModule(), main: `module main\nimport geo as g { Shape }\nexport fn f() -> num = 1\n` },
    entry: "main",
    options: { limits: { maxLinkBytes: 10 } },
    note: "linked source byte budget enforced",
  });
  add({
    id: "r6-module-link-limit-depth",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["MODULE_LIMIT_EXCEEDED"] },
    modules: {
      leaf: `module leaf\nexport fn f() -> num = 1\n`,
      mid: `module mid\nimport leaf as l { f }\nexport fn g() -> num = l.f()\n`,
      main: `module main\nimport mid as m { g }\nexport fn h() -> num = m.g()\n`,
    },
    entry: "main",
    options: { limits: { maxImportDepth: 1 } },
    note: "transitive import depth limit enforced",
  });
  add({
    id: "r6-module-recursion-forbidden",
    feature: "module_interfaces",
    expect: { status: "invalid", codes: ["RECURSION_FORBIDDEN"] },
    source: `module main\nexport fn loop(x: num) -> num = loop(x)\n`,
    note: "self-recursion remains forbidden across module functions",
  });

  // ---------- Resource bounds / costs / formatter metadata ----------
  add({
    id: "r6-resource-fuel",
    feature: "resource_costs",
    source: MAIN_SHAPE,
    eval: { fn: "test", limits: { maxFuel: 1 }, expectedError: "FUEL_EXHAUSTED" },
    note: "evaluation fuel cap applies to variant/match evaluation",
  });
  add({
    id: "r6-resource-alloc",
    feature: "resource_costs",
    source: MAIN_SHAPE,
    eval: { fn: "test", limits: { maxAllocations: 0 }, expectedError: "ALLOCATION_LIMIT" },
    note: "variant constructor allocation cap applies",
  });
  add({
    id: "r6-cost-measured",
    feature: "resource_costs",
    source: MAIN_SHAPE,
    eval: { fn: "test", expectedValue: 29, recordMetrics: true },
    note: "variant construction + match fuel/allocation metrics measured",
  });

  return F;
}
