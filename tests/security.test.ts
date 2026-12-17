import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createCombinedReferenceHost, REFERENCE_MANIFEST, run } from "../src/host/index.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("rejects direct and mutual recursive call cycles", () => {
  const direct = check(`fn f(n: num) -> num { f(n - 1) }`, ctx);
  assert.equal(direct.status, "invalid");
  assert.equal(direct.diagnostics[0]?.code, "RECURSION_FORBIDDEN");

  const mutual = check(`
fn a(n: num) -> num { b(n) }
fn b(n: num) -> num { a(n) }
`, ctx);
  assert.equal(mutual.status, "invalid");
  assert.equal(mutual.diagnostics[0]?.code, "RECURSION_FORBIDDEN");

  const viaCombinator = check(`
fn step(x: num) -> num { len(map([x], step)) }
`, ctx);
  assert.equal(viaCombinator.status, "invalid");
  assert.equal(viaCombinator.diagnostics[0]?.code, "RECURSION_FORBIDDEN");
});

test("rejects incomplete and invalid programs from executing", () => {
  const incomplete = check(`on draw() -> list<action> { [turtle.turn(?a)] }`, ctx);
  assert.equal(incomplete.status, "incomplete");
  const p1 = plan(incomplete, "draw", null, null);
  assert.equal(p1.ok, false);
  if (!p1.ok) assert.equal(p1.error.code, "PROGRAM_INCOMPLETE");

  const invalid = check(`on draw() -> list<action> { [turtle.turn("bad")] }`, ctx);
  assert.equal(invalid.status, "invalid");
  const p2 = plan(invalid, "draw", null, null);
  assert.equal(p2.ok, false);
  if (!p2.ok) assert.equal(p2.error.code, "PROGRAM_INVALID");
});

test("rejects prototype pollution keys and nested actions", () => {
  const protoKey = check(`fn f() -> { __proto__: num } { { __proto__: 1 } }`, ctx);
  assert.equal(protoKey.status, "invalid");
  assert.equal(protoKey.diagnostics[0]?.code, "FORBIDDEN_KEY");

  const simonKey = check(`fn f() -> { __simon: text } { { __simon: "action" } }`, ctx);
  assert.equal(simonKey.status, "invalid");
  assert.equal(simonKey.diagnostics[0]?.code, "FORBIDDEN_KEY");

  const actionInState = check(`
on ev(s: action, e: num) -> { state: action, actions: list<action> } {
  { state: s, actions: [s] }
}
`, ctx);
  assert.equal(actionInState.status, "invalid");
  assert.equal(actionInState.diagnostics[0]?.code, "ACTION_NOT_ALLOWED_IN_DATA");
});

test("enforces resource limits: fuel, list length, string length, nesting, source size", () => {
  // Fuel exhaustion via nested repeat/range
  const fuelSrc = `
fn noop(x: num) -> num { x + 1 }
on run_big() -> { state: num, actions: list<action> } {
  { state: len(map(range(0, 500), noop)), actions: [] }
}
`;
  const cFuel = check(fuelSrc, ctx);
  assert.equal(cFuel.status, "valid");
  const pFuel = plan(cFuel, "run_big", null, null, { maxFuel: 100 });
  assert.equal(pFuel.ok, false);
  if (!pFuel.ok) assert.equal(pFuel.error.code, "FUEL_EXHAUSTED");

  // List length bomb
  const pList = plan(cFuel, "run_big", null, null, { maxListLength: 50 });
  assert.equal(pList.ok, false);
  if (!pList.ok) assert.equal(pList.error.code, "LIST_TOO_LONG");

  // Allocation limit bomb
  const pAlloc = plan(cFuel, "run_big", null, null, { maxAllocations: 1 });
  assert.equal(pAlloc.ok, false);
  if (!pAlloc.ok) assert.equal(pAlloc.error.code, "ALLOCATION_LIMIT");

  // String length bomb
  const strSrc = `on s_bomb() -> { state: text, actions: list<action> } { let s = "abcdefgh"
  { state: s ++ s, actions: [] } }`;
  const cStr = check(strSrc, ctx);
  assert.equal(cStr.status, "valid");
  const pStr = plan(cStr, "s_bomb", null, null, { maxStringLength: 10 });
  assert.equal(pStr.ok, false);
  if (!pStr.ok) assert.equal(pStr.error.code, "STRING_TOO_LONG");

  // Ambient authority identifiers are undefined
  for (const name of ["process", "globalThis", "window", "fetch", "eval"]) {
    const cAmb = check(`fn f() -> num { ${name} }`, ctx);
    assert.equal(cAmb.status, "invalid");
    assert.equal(cAmb.diagnostics[0]?.code, "UNDEFINED_IDENTIFIER");
  }

  // Source size bomb
  const hugeSrc = "// " + "a".repeat(40_000);
  const cHuge = check(hugeSrc, ctx);
  assert.equal(cHuge.status, "invalid");
  assert.equal(cHuge.diagnostics[0]?.code, "SOURCE_TOO_LARGE");

  // Nesting bomb
  const deepSrc = `fn f() -> num { ${"(".repeat(40)}1${")".repeat(40)} }`;
  const cDeep = check(deepSrc, ctx);
  assert.equal(cDeep.status, "invalid");
  assert.equal(cDeep.diagnostics[0]?.code, "NESTING_TOO_DEEP");
});

test("rejects non-finite overflow at runtime", () => {
  const src = `on ov() -> { state: num, actions: list<action> } { { state: 1e308 * 10, actions: [] } }`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid");
  const p = plan(c, "ov", null, null);
  assert.equal(p.ok, false);
  if (!p.ok) assert.equal(p.error.code, "NON_FINITE_NUMBER");
});

test("host rejects forged/tampered untrusted plans", () => {
  const host = createCombinedReferenceHost();
  const forgedPlans = [
    { ok: true, actions: [{ capability: "turtle.turn", version: "1", args: [999] }] }, // out of range
    { ok: true, actions: [{ capability: "turtle.turn", version: "99", args: [90] }] }, // wrong version
    { ok: true, actions: [{ capability: "turtle.turn", version: "1", args: [() => 1] }] }, // function object
    { ok: true, actions: [{ capability: "turtle.turn", version: "1", args: [{ __simon: "action" }] }] }, // nested action
    { ok: true, actions: [{ capability: "os.exec", version: "1", args: ["rm -rf"] }] }, // unknown cap
  ];
  for (const fp of forgedPlans) {
    const out = run(fp, host.manifest, host.grants, host.executors);
    assert.equal(out.status, "invalid_plan");
    assert.equal(out.executedCount, 0);
  }
});

test("static invariant: zero runtime dependencies, MIT license, no node:* or eval in src/core and src/host", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as Record<string, unknown>;
  assert.equal("dependencies" in pkg, false, "package.json must have zero runtime dependencies");
  assert.equal(pkg.license, "MIT", "package.json must declare MIT license");
  assert.equal(fs.existsSync("LICENSE"), true, "LICENSE file must exist");
  const licenseText = fs.readFileSync("LICENSE", "utf8");
  assert.ok(licenseText.includes("MIT License"), "LICENSE must be MIT");
  assert.ok(licenseText.includes("Copyright (c) 2026 Matthew Watkins"), "LICENSE must include copyright notice");

  for (const dir of ["src/core", "src/host"]) {
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".ts")) continue;
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      assert.equal(/from\s+["']node:/.test(content), false, `${dir}/${file} must not import node:*`);
      assert.equal(/\beval\s*\(/.test(content), false, `${dir}/${file} must not call eval()`);
      assert.equal(/\bnew\s+Function\b/.test(content), false, `${dir}/${file} must not use new Function`);
    }
  }
});
