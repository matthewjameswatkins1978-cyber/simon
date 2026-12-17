import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { fillHole, inspectComponents, replaceFunction, runSemanticWorkflowDemo } from "../src/experiments/semantic_ops.js";
import { astToIr, checkIr, irToCanonicalSource } from "../src/experiments/structured_ir.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { W1_STEPS, W2_INPUT, W3_EVENTS, W3_INITIAL_STATE, W4_EVENT, W4_INITIAL_STATE, W5_EVENT } from "../benchmarks/oracles.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("Candidate D (Simon IR) lowers W1-W5 identically to Candidate A and prints valid canonical source", () => {
  const cases = [
    { file: "examples/w1_turtle_star.simon", event: "draw", payload: { steps: W1_STEPS }, state: null },
    { file: "examples/w2_music_pattern.simon", event: "render", payload: W2_INPUT, state: null },
    { file: "examples/w3_stateful_counter.simon", event: "click", payload: W3_EVENTS[0], state: W3_INITIAL_STATE },
    { file: "examples/w4_physics_oscillator.simon", event: "simulate", payload: W4_EVENT, state: W4_INITIAL_STATE },
    { file: "examples/w5_data_transform.simon", event: "summarize", payload: W5_EVENT, state: null },
  ];

  for (const tc of cases) {
    const cA = check(fs.readFileSync(tc.file, "utf8"), ctx);
    assert.equal(cA.status, "valid");
    const ir = astToIr(cA.ast!);
    const cIr = checkIr(ir, ctx);
    assert.equal(cIr.status, "valid", `IR failed on ${tc.file}: ${JSON.stringify(cIr.diagnostics)}`);

    const pA = plan(cA, tc.event, tc.payload, tc.state);
    const pIr = plan(cIr, tc.event, tc.payload, tc.state);
    assert.equal(pA.ok && pIr.ok, true);
    if (pA.ok && pIr.ok) {
      assert.deepEqual(pIr.state, pA.state);
      assert.deepEqual(pIr.actions, pA.actions);
    }

    const printed = irToCanonicalSource(ir);
    assert.ok(printed !== null);
    assert.equal(check(printed!, ctx).status, "valid");
  }
});

test("Simon IR enforces security invariants (recursion, forbidden keys, accessors, cycles, bounds)", () => {
  const recIr = {
    v: 1,
    fns: [{ name: "f", params: [["n", "num"]], ret: "num", body: [["call", "f", ["-", "n", 1]]] }],
  };
  const cRec = checkIr(recIr, ctx);
  assert.equal(cRec.status, "invalid");
  assert.equal(cRec.diagnostics[0]?.code, "RECURSION_FORBIDDEN");

  const keyIr = {
    v: 1,
    fns: [{ name: "f", params: [], ret: JSON.parse('{"__proto__":"num"}'), body: [["rec", JSON.parse('{"__proto__":1}')]] }],
  };
  assert.equal(checkIr(keyIr, ctx).status, "invalid");

  const getterIr: Record<string, unknown> = { v: 1 };
  Object.defineProperty(getterIr, "fns", { enumerable: true, get: () => [] });
  assert.equal(checkIr(getterIr, ctx).status, "invalid");

  const cyclicIr: Record<string, unknown> = { v: 1 };
  cyclicIr.types = cyclicIr;
  assert.equal(checkIr(cyclicIr, ctx).status, "invalid");
});

test("semantic operations workflow executes 6-step cycle and saves tokens vs full regeneration", () => {
  const demo = runSemanticWorkflowDemo();
  assert.equal(demo.initialStatus, "incomplete");
  assert.equal(demo.holeCount, 1);
  assert.equal(demo.repairedStatus, "valid");
  assert.equal(demo.planOk, true);
  assert.equal(demo.hostStatus, "ok");
  assert.equal(demo.executedCount, 10);
  assert.ok(demo.patchChars < demo.fullSourceChars);

  const w1Src = fs.readFileSync("examples/w1_turtle_star.simon", "utf8");
  const c1 = check(w1Src, ctx);
  const comp = inspectComponents(c1);
  assert.equal(comp.functions.length, 1);

  const stale = replaceFunction(c1, "sha256:stale", "star_step", "fn star_step(i: num) -> list<action> { [] }", ctx);
  assert.equal(stale.ok, false);

  const replaced = replaceFunction(c1, c1.revision, "star_step", "fn star_step(i: num) -> list<action> {\n  [turtle.forward(50), turtle.turn(170)]\n}", ctx);
  assert.equal(replaced.ok, true);
  if (replaced.ok) {
    assert.equal(replaced.checked.status, "valid");
    assert.ok(replaced.patchChars < replaced.fullSourceChars);
  }

  const holeSrc = fs.readFileSync("examples/w6_hole_incomplete.simon", "utf8");
  const cHole = check(holeSrc, ctx);
  const filled = fillHole(cHole, cHole.revision, "angle", "170", ctx);
  assert.equal(filled.ok, true);
});
