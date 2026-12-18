import test from "node:test";
import assert from "node:assert/strict";
import {
  check,
  plan,
  createMemoryModuleResolver,
  REFERENCE_MANIFEST,
  DEFAULT_LIMITS,
  typeRecord,
  TYPE_BOOL,
} from "../src/index.js";
import {
  createExhaustivenessBudget,
  findMissingWitness,
  isPatternUseful,
  WILD_CELL,
} from "../src/core/exhaustiveness.js";
import { createDefaultEcosystem, createLibraryIndex } from "../src/library/index.js";

function makeWideRecordType(count: number, extra?: string): string {
  const fields: string[] = [];
  for (let i = 0; i < count; i++) {
    fields.push(`a${String(i).padStart(2, "0")}: num`);
  }
  if (extra) fields.push(extra);
  return `{ ${fields.join(", ")} }`;
}

function makeBoolRecordType(count: number): string {
  const fields: string[] = [];
  for (let i = 0; i < count; i++) {
    fields.push(`b${String(i).padStart(2, "0")}: bool`);
  }
  return `{ ${fields.join(", ")} }`;
}

test("F01 Repro 1: 33-field flat record non-exhaustive match fails at check() with NON_EXHAUSTIVE_MATCH", () => {
  const recType = makeWideRecordType(32, "z: num");
  const src = `
type R = ${recType}
fn f(r: R) -> num = match r {
  { z: 0 } => 1
}
on init() -> list<action> { [] }
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "invalid");
  const diag = checked.diagnostics.find((d) => d.code === "NON_EXHAUSTIVE_MATCH");
  assert.ok(diag, JSON.stringify(checked.diagnostics));
  assert.ok(diag.message.includes("z"), diag.message);
});

test("F01 Repro 2: 33-field flat record wildcard followed by { z: 0 } fails with UNREACHABLE_MATCH_CASE", () => {
  const recType = makeWideRecordType(32, "z: num");
  const src = `
type R = ${recType}
fn f(r: R) -> num = match r {
  _ => 1,
  { z: 0 } => 2
}
on init() -> list<action> { [] }
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "invalid");
  assert.ok(
    checked.diagnostics.some((d) => d.code === "UNREACHABLE_MATCH_CASE"),
    JSON.stringify(checked.diagnostics)
  );
});

test("F01 wide records (64 fields) with late constrained fields: missing, exhaustive, and unreachable", () => {
  const fields: string[] = [];
  for (let i = 0; i < 64; i++) {
    fields.push(`f${String(i).padStart(2, "0")}: num`);
  }
  const typeDef = `type W64 = { ${fields.join(", ")} }`;

  const missing = check(
    `
${typeDef}
fn f(w: W64) -> num = match w {
  { f00: 0, f63: 0 } => 1
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(missing.status, "invalid");
  assert.ok(missing.diagnostics.some((d) => d.code === "NON_EXHAUSTIVE_MATCH"));

  const exhaustive = check(
    `
${typeDef}
fn f(w: W64) -> num = match w {
  { f00: 0, f63: 0 } => 1,
  _ => 2
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(exhaustive.status, "valid", JSON.stringify(exhaustive.diagnostics));

  const unreachable = check(
    `
${typeDef}
fn f(w: W64) -> num = match w {
  { f00: 0 } => 1,
  { f00: 0, f63: 0 } => 2,
  _ => 3
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(unreachable.status, "invalid");
  assert.ok(
    unreachable.diagnostics.some((d) => d.code === "UNREACHABLE_MATCH_CASE"),
    JSON.stringify(unreachable.diagnostics)
  );
});

test("nested variants and mixed variant/record/bool matrices", () => {
  const srcMissing = `
type Leaf = | L1 | L2
type Box = | Wrap { leaf: Leaf, active: bool } | Empty
fn f(b: Box) -> num = match b {
  Wrap { leaf: L1, active: true } => 1,
  Wrap { leaf: L1, active: false } => 2,
  Wrap { leaf: L2, active: true } => 3,
  Empty => 0
}
on init() -> list<action> { [] }
`;
  const miss = check(srcMissing, { manifest: REFERENCE_MANIFEST });
  assert.equal(miss.status, "invalid");
  const d = miss.diagnostics.find((x) => x.code === "NON_EXHAUSTIVE_MATCH");
  assert.ok(d && d.message.includes("L2") && d.message.includes("false"), d?.message);

  const srcUnreach = `
type Leaf = | L1 | L2
type Box = | Wrap { leaf: Leaf, active: bool } | Empty
fn f(b: Box) -> num = match b {
  Wrap { leaf: L1, active: _ } => 1,
  Wrap { leaf: L1, active: true } => 2,
  Wrap { leaf: L2, active: _ } => 3,
  Empty => 0
}
on init() -> list<action> { [] }
`;
  const unreach = check(srcUnreach, { manifest: REFERENCE_MANIFEST });
  assert.equal(unreach.status, "invalid");
  assert.ok(unreach.diagnostics.some((x) => x.code === "UNREACHABLE_MATCH_CASE"));
});

test("boolean product types: 3-bool exhaustive, unreachable 9th arm, missing combo, wildcard subsumption", () => {
  const exhaustive = check(
    `
type B3 = { a: bool, b: bool, c: bool }
fn f(x: B3) -> num = match x {
  { a: true, b: true, c: true } => 1,
  { a: true, b: true, c: false } => 2,
  { a: true, b: false, c: true } => 3,
  { a: true, b: false, c: false } => 4,
  { a: false, b: true, c: true } => 5,
  { a: false, b: true, c: false } => 6,
  { a: false, b: false, c: true } => 7,
  { a: false, b: false, c: false } => 8
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(exhaustive.status, "valid", JSON.stringify(exhaustive.diagnostics));

  const extraArm = check(
    `
type B3 = { a: bool, b: bool, c: bool }
fn f(x: B3) -> num = match x {
  { a: true, b: true, c: true } => 1,
  { a: true, b: true, c: false } => 2,
  { a: true, b: false, c: true } => 3,
  { a: true, b: false, c: false } => 4,
  { a: false, b: true, c: true } => 5,
  { a: false, b: true, c: false } => 6,
  { a: false, b: false, c: true } => 7,
  { a: false, b: false, c: false } => 8,
  _ => 9
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(extraArm.status, "invalid");
  assert.ok(extraArm.diagnostics.some((d) => d.code === "UNREACHABLE_MATCH_CASE"));

  const missingOne = check(
    `
type B3 = { a: bool, b: bool, c: bool }
fn f(x: B3) -> num = match x {
  { a: true, b: true, c: true } => 1,
  { a: true, b: true, c: false } => 2,
  { a: true, b: false, c: true } => 3,
  { a: true, b: false, c: false } => 4,
  { a: false, b: true, c: true } => 5,
  { a: false, b: false, c: true } => 7,
  { a: false, b: false, c: false } => 8
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(missingOne.status, "invalid");
  const d = missingOne.diagnostics.find((x) => x.code === "NON_EXHAUSTIVE_MATCH");
  assert.ok(d && d.message.includes("false") && d.message.includes("true"), d?.message);
});

test("F02 wildcard benchmark & deterministic work across 8, 16, 24, 32, and 64 boolean fields", () => {
  for (const n of [8, 16, 24, 32, 64]) {
    const src = `
type B = ${makeBoolRecordType(n)}
fn f(x: B) -> num = match x {
  _ => 1
}
on init() -> list<action> { [] }
`;
    const t0 = performance.now();
    const checked = check(src, { manifest: REFERENCE_MANIFEST });
    const dt = performance.now() - t0;
    assert.equal(checked.status, "valid", `N=${n}: ${JSON.stringify(checked.diagnostics)}`);
    assert.ok(dt < 50, `Expected < 50ms for N=${n} bools, got ${dt.toFixed(2)}ms`);

    const fields: Record<string, typeof TYPE_BOOL> = {};
    for (let i = 0; i < n; i++) fields[`b${String(i).padStart(2, "0")}`] = TYPE_BOOL;
    const recT = typeRecord(fields);
    const budget = createExhaustivenessBudget();
    const res = findMissingWitness([[WILD_CELL]], [recT], budget);
    assert.equal(res.kind, "exhaustive");
    assert.ok(res.workUsed <= 2, `Expected O(1) workUsed <= 2 for N=${n}, got ${res.workUsed}`);
    const useRes = isPatternUseful([[WILD_CELL]], [recT], [WILD_CELL], createExhaustivenessBudget());
    assert.equal(useRes.kind, "unreachable");
    assert.ok(useRes.workUsed <= 2);
  }
});

test("analysis-budget exhaustion fails closed with MATCH_ANALYSIS_LIMIT and discovery guidance", () => {
  const src = `
type B6 = ${makeBoolRecordType(6)}
fn f(x: B6) -> num = match x {
  { b00: true, b01: true, b02: true } => 1,
  { b00: true, b01: true, b02: false } => 2,
  { b00: true, b01: false, b02: true } => 3,
  { b00: true, b01: false, b02: false } => 4,
  { b00: false, b01: true, b02: true } => 5,
  { b00: false, b01: true, b02: false } => 6,
  { b00: false, b01: false, b02: true } => 7,
  { b00: false, b01: false, b02: false } => 8
}
on init() -> list<action> { [] }
`;
  const checked = check(src, {
    manifest: REFERENCE_MANIFEST,
    limits: { ...DEFAULT_LIMITS, maxPatternWork: 10 },
  });
  assert.equal(checked.status, "invalid");
  const diag = checked.diagnostics.find((d) => d.code === "MATCH_ANALYSIS_LIMIT");
  assert.ok(diag, JSON.stringify(checked.diagnostics));

  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco, { manifest: REFERENCE_MANIFEST });
  const guidance = idx.diagnoseWithContract(diag, undefined, checked.revision);
  assert.ok(guidance.why.length > 0);
  assert.ok(guidance.suggestedNextSteps.length > 0);
});

test("ported Logic Round 6 production fixtures across all 6 categories", () => {
  // 1. variants_constructors: closed variant eval & missing constructor field
  const shapeEval = check(
    `
type Shape = | Circle { radius: num } | Rect { width: num, height: num }
fn area(s: Shape) -> num = match s {
  Circle { radius } => radius * radius,
  Rect { width, height } => width * height
}
on init() -> list<action> {
  [turtle.forward(area(Circle { radius: 3 }) + area(Rect { width: 4, height: 5 }))]
}
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(shapeEval.status, "valid", JSON.stringify(shapeEval.diagnostics));
  const pShape = plan(shapeEval, "init", {});
  assert.equal(pShape.ok, true);
  if (pShape.ok) assert.equal(pShape.actions[0]!.args[0], 29);

  const missingField = check(
    `
type Shape = | Circle { radius: num } | Rect { width: num, height: num }
fn area(s: Shape) -> num = match s {
  Circle { radius } => radius * radius,
  Rect { width, height } => width * height
}
on init() -> list<action> { [turtle.forward(area(Circle))] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(missingField.status, "invalid");
  assert.ok(missingField.diagnostics.some((d) => d.code === "MISSING_CONSTRUCTOR_FIELD"));

  // 2. exhaustive_match: unreachable branch detection
  const unreach = check(
    `
type Mode = | A | B
fn f(m: Mode) -> num = match m { A => 1, _ => 2, B => 3 }
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(unreach.status, "invalid");
  assert.ok(unreach.diagnostics.some((d) => d.code === "UNREACHABLE_MATCH_CASE"));

  // 3. option_outcome: safe composition
  const optOut = check(
    `
fn safe_div(a: num, b: num) -> Outcome<num> = if b == 0 { Err("div0") } else { Ok(a / b) }
fn opt_pos(x: num) -> Option<num> = if x > 0 { Some(x) } else { None }
on init() -> list<action> {
  let x = match safe_div(20, 4) { Ok(v) => v, Err(m) => 0 }
  let y = match opt_pos(x) { Some(v) => v, None => 0 }
  [turtle.forward(y)]
}
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(optOut.status, "valid", JSON.stringify(optOut.diagnostics));

  // 4. typed_holes: hole inside match arm propagates expected type and bound pattern vars
  const holeMatch = check(
    `
type Event = | Hit { force: num } | Miss
fn power(e: Event) -> num = match e {
  Hit { force } => ?val,
  Miss => 0
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(holeMatch.status, "incomplete");
  assert.equal(holeMatch.holes[0]!.expectedType, "num");
  assert.ok(holeMatch.holes[0]!.scope.some((b) => b.name === "force"));

  // 5. module_interfaces: cross-module variant privacy & disambiguation
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "mod.a",
      source: `module mod.a
type Secret = | Hidden
export type A = | Same { a: num } | OtherA`,
    },
    {
      moduleId: "mod.b",
      source: `module mod.b
export type B = | Same { b: num } | OtherB`,
    },
  ]);
  const crossMod = check(
    `
import mod.a as ma
import mod.b as mb
fn takeA(x: ma.A) -> num = match x { ma.Same { a } => a, ma.OtherA => 0 }
fn takeB(x: mb.B) -> num = match x { mb.Same { b } => b, mb.OtherB => 0 }
on init() -> list<action> { [turtle.forward(takeA(ma.Same { a: 3 }) + takeB(mb.Same { b: 4 }))] }
`,
    { manifest: REFERENCE_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(crossMod.status, "valid", JSON.stringify(crossMod.diagnostics));
  const pCross = plan(crossMod, "init", {});
  assert.equal(pCross.ok, true);
  if (pCross.ok) assert.equal(pCross.actions[0]!.args[0], 7);

  // 6. resource_costs: pattern budget exhaustion
  const resLimit = check(
    `
type P = { a: bool, b: bool, c: bool }
fn f(p: P) -> num = match p {
  { a: true, b: true, c: true } => 1,
  { a: true, b: true, c: false } => 2,
  _ => 3
}
on init() -> list<action> { [] }
`,
    { manifest: REFERENCE_MANIFEST, limits: { ...DEFAULT_LIMITS, maxPatternWork: 1 } }
  );
  assert.equal(resLimit.status, "invalid");
  assert.ok(resLimit.diagnostics.some((d) => d.code === "MATCH_ANALYSIS_LIMIT"));
});
