import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, inspect, patchNode, plan } from "../src/core/index.js";
import { createCombinedReferenceHost, REFERENCE_MANIFEST, run } from "../src/host/index.js";
import { runJsW1, runJsW2, runJsW3, runJsW4, runJsW5 } from "../benchmarks/js_baselines.js";
import {
  oracleW1,
  oracleW2,
  oracleW3Step,
  oracleW4,
  oracleW5,
  W1_STEPS,
  W2_INPUT,
  W3_EVENTS,
  W3_INITIAL_STATE,
  W4_EVENT,
  W4_INITIAL_STATE,
  W5_EVENT,
} from "../benchmarks/oracles.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("W1: procedural turtle graphics matches independent oracle and never executes during plan()", () => {
  const src = fs.readFileSync("examples/w1_turtle_star.simon", "utf8");
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const host = createCombinedReferenceHost();
  const p = plan(checked, "draw", { steps: W1_STEPS }, null);
  assert.equal(p.ok, true);
  if (!p.ok) return;

  // Pure plan() must not have mutated host turtle state
  assert.equal(host.turtle.segments.length, 0);

  const outcome = run(p, host.manifest, host.grants, host.executors);
  assert.equal(outcome.status, "ok");

  const expected = oracleW1(W1_STEPS);
  assert.deepEqual(
    p.actions.map((a) => ({ capability: a.capability, args: a.args })),
    expected.actions
  );
  assert.equal(host.turtle.segments.length, expected.segments.length);
  assert.ok(Math.abs(host.turtle.state.x - expected.finalPose.x) < 1e-10);
  assert.ok(Math.abs(host.turtle.state.y - expected.finalPose.y) < 1e-10);

  // JS baseline also matches oracle
  assert.deepEqual(runJsW1({ steps: W1_STEPS }), expected.actions);
});

test("W2: musical pattern inversion & transposition matches independent oracle", () => {
  const src = fs.readFileSync("examples/w2_music_pattern.simon", "utf8");
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const p = plan(checked, "render", W2_INPUT, null);
  assert.equal(p.ok, true);
  if (!p.ok) return;

  const host = createCombinedReferenceHost();
  const outcome = run(p, host.manifest, host.grants, host.executors);
  assert.equal(outcome.status, "ok");

  const expected = oracleW2(W2_INPUT);
  assert.deepEqual(
    p.actions.map((a) => ({ capability: a.capability, args: a.args })),
    expected.actions
  );
  assert.equal(host.music.getTempo(), expected.tempo);
  assert.deepEqual(host.music.notes, expected.notes);
  assert.deepEqual(runJsW2(W2_INPUT), expected.actions);
});

test("W3: stateful counter widget matches oracle across all 6 events", () => {
  const src = fs.readFileSync("examples/w3_stateful_counter.simon", "utf8");
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  let simonState: unknown = W3_INITIAL_STATE;
  let oracleState = W3_INITIAL_STATE;
  let jsState = W3_INITIAL_STATE;

  for (const ev of W3_EVENTS) {
    const p = plan(checked, "click", ev, simonState);
    assert.equal(p.ok, true);
    if (!p.ok) return;
    const exp = oracleW3Step(oracleState, ev);
    const js = runJsW3(jsState, ev);

    assert.deepEqual(p.state, exp.state);
    assert.deepEqual(
      p.actions.map((a) => ({ capability: a.capability, args: a.args })),
      exp.actions
    );
    assert.deepEqual(js, exp);

    simonState = p.state;
    oracleState = exp.state;
    jsState = js.state;
  }
});

test("W4: damped harmonic oscillator matches oracle within 1e-12", () => {
  const src = fs.readFileSync("examples/w4_physics_oscillator.simon", "utf8");
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const p = plan(checked, "simulate", W4_EVENT, W4_INITIAL_STATE);
  assert.equal(p.ok, true);
  if (!p.ok) return;

  const exp = oracleW4(W4_INITIAL_STATE, W4_EVENT);
  const s = p.state as typeof exp.state;
  assert.equal(s.step, exp.state.step);
  assert.ok(Math.abs(s.pos - exp.state.pos) < 1e-12);
  assert.ok(Math.abs(s.vel - exp.state.vel) < 1e-12);
  assert.ok(Math.abs(s.energy - exp.state.energy) < 1e-12);
  assert.deepEqual(
    p.actions.map((a) => ({ capability: a.capability, args: a.args })),
    exp.actions
  );
  assert.deepEqual(runJsW4(W4_INITIAL_STATE, W4_EVENT), exp);
});

test("W5: structured data filter/map/fold matches oracle", () => {
  const src = fs.readFileSync("examples/w5_data_transform.simon", "utf8");
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const p = plan(checked, "summarize", W5_EVENT, null);
  assert.equal(p.ok, true);
  if (!p.ok) return;

  const exp = oracleW5(W5_EVENT);
  assert.deepEqual(p.state, exp.state);
  assert.deepEqual(
    p.actions.map((a) => ({ capability: a.capability, args: a.args })),
    exp.actions
  );
  assert.deepEqual(runJsW5(W5_EVENT), exp);
});

test("W6: targeted modification, typed hole repair, and invalid program diagnostics", () => {
  // 1. Hole inspection + revision-bound repair
  const holeSrc = fs.readFileSync("examples/w6_hole_incomplete.simon", "utf8");
  const cHole = check(holeSrc, ctx);
  assert.equal(cHole.status, "incomplete");
  assert.equal(cHole.holes.length, 1);
  assert.equal(cHole.holes[0]!.name, "angle");
  assert.equal(cHole.holes[0]!.expectedType, "num");
  const holesViaInspect = inspect(cHole, { kind: "holes" }) as typeof cHole.holes;
  assert.equal(holesViaInspect.length, 1);

  const patched = patchNode(cHole, cHole.revision, cHole.holes[0]!.nodeId, "170");
  assert.equal(patched.ok, true);
  if (!patched.ok) return;
  const cRepaired = check(patched.source, ctx);
  assert.equal(cRepaired.status, "valid");
  const pRepaired = plan(cRepaired, "draw", { steps: W1_STEPS }, null);
  assert.equal(pRepaired.ok, true);
  if (pRepaired.ok) {
    assert.deepEqual(
      pRepaired.actions.map((a) => ({ capability: a.capability, args: a.args })),
      oracleW1(W1_STEPS).actions
    );
  }

  // 2. Targeted modification of W3 preserving all original transitions while adding "double"
  const w3Src = fs.readFileSync("examples/w3_stateful_counter.simon", "utf8");
  const w3Mod = w3Src.replace(
    `if e.op == "reset" { 0 } else { s.count }`,
    `if e.op == "reset" { 0 } else { if e.op == "double" { s.count * 2 } else { s.count } }`
  );
  const cMod = check(w3Mod, ctx);
  assert.equal(cMod.status, "valid");
  let s: unknown = W3_INITIAL_STATE;
  let o = W3_INITIAL_STATE;
  for (const ev of W3_EVENTS) {
    const p = plan(cMod, "click", ev, s);
    assert.equal(p.ok, true);
    if (!p.ok) return;
    const exp = oracleW3Step(o, ev);
    assert.deepEqual(p.state, exp.state);
    s = p.state;
    o = exp.state;
  }
  const pDouble = plan(cMod, "click", { op: "double", delta: 0 }, { count: 4, min: -2, max: 10 });
  assert.equal(pDouble.ok, true);
  if (pDouble.ok) assert.deepEqual(pDouble.state, { count: 8, min: -2, max: 10 });

  // 3. Invalid programs produce structured diagnostics
  const d1 = check(`fn f(x: num) -> num { x + "bad" }`, ctx);
  assert.equal(d1.diagnostics[0]?.code, "TYPE_MISMATCH");
  assert.equal(d1.diagnostics[0]?.expected, "num");
  assert.equal(d1.diagnostics[0]?.found, "text");

  const d2 = check(`fn f(count: num) -> num { cout + 1 }`, ctx);
  assert.equal(d2.diagnostics[0]?.code, "UNDEFINED_IDENTIFIER");
  assert.ok(d2.diagnostics[0]?.suggestions?.includes("count"));

  const d3 = check(`fn f() -> action { turtle.turn(400) }`, ctx);
  assert.equal(d3.diagnostics[0]?.code, "CAPABILITY_ARG_OUT_OF_RANGE");

  const d4 = check(`fn f() -> action { turtle.fly(10) }`, ctx);
  assert.equal(d4.diagnostics[0]?.code, "CAPABILITY_UNKNOWN");
});
