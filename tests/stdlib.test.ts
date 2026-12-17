import assert from "node:assert/strict";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createManifest } from "../src/host/minimal.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

const emptyManifest = createManifest([]);
const ctx = { manifest: emptyManifest, libraries: ALL_STD_LIBRARIES };

test("std.text: slice (UTF-16 + surrogate safety), split, join, trim, parse_num_or", () => {
  const src = `
on t() -> {
  state: { sl: text, has: bool, parts: list<text>, joined: text, tr: text, n1: num, n2: num },
  actions: list<action>
} {
  let s = "  a,b,c  "
  {
    state: {
      sl: text.slice("é🎵z", 0, 3),
      has: text.contains("hello world", "world"),
      parts: text.split(text.trim(s), ","),
      joined: text.join(["x", "y"], "-"),
      tr: text.trim(s),
      n1: text.parse_num_or(" -0.0 ", 99),
      n2: text.parse_num_or("NaN", -1)
    },
    actions: []
  }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "t", null, null);
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.deepEqual(p.state, {
      sl: "é🎵",
      has: true,
      parts: ["a", "b", "c"],
      joined: "x-y",
      tr: "a,b,c",
      n1: 0,
      n2: -1,
    });
  }

  // Splitting a surrogate pair in the middle fails cleanly
  const badSlice = check(`on s() -> { state: text, actions: list<action> } { { state: text.slice("🎵", 0, 1), actions: [] } }`, ctx);
  const pBad = plan(badSlice, "s", null, null);
  assert.equal(pBad.ok, false);
  if (!pBad.ok) assert.equal(pBad.error.code, "INVALID_UNICODE_BOUNDARY");
});

test("std.time: exact rational 1/3+1/3+1/3, 3:4 coincidence, pickup window, overflow & inexact tick rejection", () => {
  const src = `
on t() -> {
  state: { eq1: bool, ticks: num, win_in: bool, win_out: bool },
  actions: list<action>
} {
  let third = time.rat(1, 3)
  let sum = time.add(time.add(third, third), third)
  let pickup = time.rat(-1, 4)
  {
    state: {
      eq1: time.eq(sum, time.rat(1, 1)),
      ticks: time.to_ticks(time.rat(3, 4), 480),
      win_in: time.in_window(pickup, time.rat(-1, 2), time.rat(1, 1)),
      win_out: time.in_window(time.rat(1, 1), time.rat(0, 1), time.rat(1, 1))
    },
    actions: []
  }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "t", null, null);
  assert.equal(p.ok, true);
  if (p.ok) assert.deepEqual(p.state, { eq1: true, ticks: 360, win_in: true, win_out: false });

  // Denominator 0, inexact ticks, and safe-integer overflow fail deterministically
  const errSrc = `
on e(ev: { mode: text }) -> { state: num, actions: list<action> } {
  let out = if ev.mode == "zero" { time.rat(1, 0).n }
    else { if ev.mode == "inexact" { time.to_ticks(time.rat(1, 3), 10) }
    else { time.add(time.rat(9007199254740991, 1), time.rat(1, 1)).n } }
  { state: out, actions: [] }
}
`;
  const ce = check(errSrc, ctx);
  assert.equal((plan(ce, "e", { mode: "zero" }, null) as { error: { code: string } }).error.code, "DIVISION_BY_ZERO");
  assert.equal((plan(ce, "e", { mode: "inexact" }, null) as { error: { code: string } }).error.code, "INEXACT_TICK_CONVERSION");
  assert.equal((plan(ce, "e", { mode: "ovf" }, null) as { error: { code: string } }).error.code, "SAFE_INTEGER_OVERFLOW");
});

test("std.math, std.rand, std.gfx, std.music: group laws, matrix inverse, and deterministic PRNG", () => {
  const src = `
on m() -> {
  state: { modn: num, pt: { x: num, y: num }, inv_step: num, hz: num, r1: num, r2: num },
  actions: list<action>
} {
  let m1 = gfx.mat_mul(gfx.mat_translate(10, 20), gfx.mat_rotate(90))
  let m_id = gfx.mat_mul(m1, gfx.mat_inv(m1))
  let pt = gfx.apply_pt(m_id, { x: 3, y: 4 })
  let step1 = music.invert(music.invert(7, 4), 4)
  let rA = rand.next(42)
  let rB = rand.next(42)
  {
    state: {
      modn: math.mod(-3, 5),
      pt,
      inv_step: step1,
      hz: music.step_to_hz(0, "just-5limit"),
      r1: rA.value,
      r2: rB.value
    },
    actions: []
  }
}
`;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "m", null, null);
  assert.equal(p.ok, true);
  if (p.ok) {
    const st = p.state as { modn: number; pt: { x: number; y: number }; inv_step: number; hz: number; r1: number; r2: number };
    assert.equal(st.modn, 2);
    assert.ok(Math.abs(st.pt.x - 3) < 1e-12 && Math.abs(st.pt.y - 4) < 1e-12);
    assert.equal(st.inv_step, 7);
    assert.ok(Math.abs(st.hz - 261.625565) < 1e-4);
    assert.equal(st.r1, st.r2);
  }

  // Singular matrix rejected
  const sing = check(`on s() -> { state: num, actions: list<action> } { { state: gfx.mat_inv(gfx.mat_scale(0, 1)).a, actions: [] } }`, ctx);
  assert.equal((plan(sing, "s", null, null) as { error: { code: string } }).error.code, "SINGULAR_MATRIX");
});
