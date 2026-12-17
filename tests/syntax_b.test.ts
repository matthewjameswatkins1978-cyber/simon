import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { checkCompact, formatCompact } from "../src/experiments/syntax_b.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { W1_STEPS, W2_INPUT, W3_EVENTS, W3_INITIAL_STATE, W4_EVENT, W4_INITIAL_STATE, W5_EVENT } from "../benchmarks/oracles.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("Candidate B compact syntax parses, checks via shared checkAst, and produces identical plans to Candidate A", () => {
  const cases = [
    { file: "examples/w1_turtle_star.simon", event: "draw", payload: { steps: W1_STEPS }, state: null },
    { file: "examples/w2_music_pattern.simon", event: "render", payload: W2_INPUT, state: null },
    { file: "examples/w3_stateful_counter.simon", event: "click", payload: W3_EVENTS[0], state: W3_INITIAL_STATE },
    { file: "examples/w4_physics_oscillator.simon", event: "simulate", payload: W4_EVENT, state: W4_INITIAL_STATE },
    { file: "examples/w5_data_transform.simon", event: "summarize", payload: W5_EVENT, state: null },
  ];

  for (const tc of cases) {
    const srcA = fs.readFileSync(tc.file, "utf8");
    const cA = check(srcA, ctx);
    assert.equal(cA.status, "valid");

    const srcB = formatCompact(cA.ast!);
    const cB = checkCompact(srcB, ctx);
    assert.equal(cB.status, "valid", `Candidate B failed on ${tc.file}: ${JSON.stringify(cB.diagnostics)}`);
    assert.equal(cB.syntax, "compact");

    const pA = plan(cA, tc.event, tc.payload, tc.state);
    const pB = plan(cB, tc.event, tc.payload, tc.state);
    assert.equal(pA.ok && pB.ok, true);
    if (pA.ok && pB.ok) {
      assert.deepEqual(pB.state, pA.state);
      assert.deepEqual(pB.actions, pA.actions);
    }
  }
});
