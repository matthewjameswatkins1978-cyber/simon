import test from "node:test";
import assert from "node:assert/strict";
import {
  check,
  plan,
  createMemoryModuleResolver,
  REFERENCE_MANIFEST,
} from "../src/index.js";

test("Repair 2: direct and transitive local helper capability calls in default values are rejected", () => {
  const cases: { name: string; src: string }[] = [
    {
      name: "direct capability in default",
      src: `
fn f(a: action = turtle.forward(1)) -> action = a
on init() -> list<action> { [] }
`,
    },
    {
      name: "single-hop local helper in default",
      src: `
fn step() -> action = turtle.forward(1)
fn f(a: action = step()) -> action = a
on init() -> list<action> { [] }
`,
    },
    {
      name: "multi-hop local helper chain in default",
      src: `
fn h0() -> action = turtle.forward(2)
fn h1() -> action = h0()
fn h2() -> action = h1()
fn f(a: action = h2()) -> action = a
on init() -> list<action> { [] }
`,
    },
    {
      name: "combinator callback directly in default",
      src: `
fn emit(x: num) -> action = turtle.forward(x)
fn f(xs: list<action> = map([1, 2], emit)) -> list<action> = xs
on init() -> list<action> { [] }
`,
    },
    {
      name: "combinator callback via local helper in default",
      src: `
fn emit(x: num) -> action = turtle.forward(x)
fn helper() -> list<action> = map([1, 2], emit)
fn f(xs: list<action> = helper()) -> list<action> = xs
on init() -> list<action> { [] }
`,
    },
    {
      name: "nested default chain",
      src: `
fn step() -> action = turtle.forward(3)
fn g(a: action = step()) -> action = a
fn f(a: action = g()) -> action = a
on init() -> list<action> { [] }
`,
    },
  ];

  for (const c of cases) {
    const res = check(c.src, { manifest: REFERENCE_MANIFEST });
    assert.equal(res.status, "invalid", `${c.name} must be invalid`);
    assert.ok(
      res.diagnostics.some((d) => d.code === "DEFAULT_VALUE_EFFECT_FORBIDDEN"),
      `${c.name}: expected DEFAULT_VALUE_EFFECT_FORBIDDEN, got ${JSON.stringify(res.diagnostics)}`
    );
  }
});

test("Repair 2: cross-module effectful exports rejected in defaults while pure exports in mixed module are allowed", () => {
  const mixedLib = `
module mixed.gfx
export fn pure_bias() -> num = 7
export fn draw_one(d: num) -> action = turtle.forward(d)
`;
  const resolver = createMemoryModuleResolver([{ moduleId: "mixed.gfx", source: mixedLib }]);

  const badCases: { name: string; src: string }[] = [
    {
      name: "qualified module effectful call in default",
      src: `
import mixed.gfx as g
fn f(a: action = g.draw_one(5)) -> action = a
on init() -> list<action> { [] }
`,
    },
    {
      name: "piped qualified module effectful call in default",
      src: `
import mixed.gfx as g
fn f(a: action = 5 |> g.draw_one()) -> action = a
on init() -> list<action> { [] }
`,
    },
    {
      name: "selective import effectful call in default",
      src: `
import mixed.gfx { draw_one }
fn f(a: action = draw_one(5)) -> action = a
on init() -> list<action> { [] }
`,
    },
    {
      name: "local helper wrapping module effectful call in default",
      src: `
import mixed.gfx as g
fn local_wrap() -> action = g.draw_one(5)
fn f(a: action = local_wrap()) -> action = a
on init() -> list<action> { [] }
`,
    },
  ];

  for (const c of badCases) {
    const res = check(c.src, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
    assert.equal(res.status, "invalid", `${c.name} must be invalid`);
    assert.ok(
      res.diagnostics.some((d) => d.code === "DEFAULT_VALUE_EFFECT_FORBIDDEN"),
      `${c.name}: expected DEFAULT_VALUE_EFFECT_FORBIDDEN, got ${JSON.stringify(res.diagnostics)}`
    );
  }

  // Pure exported function in the SAME mixed module must still work cleanly in defaults!
  const pureOk = check(
    `
import mixed.gfx as g
fn add_with_bias(x: num, b: num = g.pure_bias()) -> num = x + b
on init() -> list<action> { [turtle.forward(add_with_bias(3))] }
`,
    { manifest: REFERENCE_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(pureOk.status, "valid", JSON.stringify(pureOk.diagnostics));
  const planned = plan(pureOk, "init", {});
  assert.equal(planned.ok, true);
  if (planned.ok) assert.equal(planned.actions[0]!.args[0], 10);
});

test("Repair 1: Option/Outcome at_opt, ok_or, unwrap_or and family structural equality", () => {
  const src = `
on init() -> list<action> {
  let xs = [10, 20]
  let o1 = at_opt(xs, 0)
  let o2 = at_opt(xs, 5)
  let r1 = ok_or(o1, "missing")
  let r2 = ok_or(o2, "missing")
  let v1 = unwrap_or(o1, 0)
  let v2 = unwrap_or(r2, 99)
  let eq_ok = (o1 == Some(10)) && (o2 == None) && (r1 == Ok(10)) && (r2 == Err("missing"))
  [turtle.forward(if eq_ok { v1 + v2 } else { 0 })]
}
`;
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  const planned = plan(checked, "init", {});
  assert.equal(planned.ok, true);
  if (planned.ok) assert.equal(planned.actions[0]!.args[0], 109);
});
