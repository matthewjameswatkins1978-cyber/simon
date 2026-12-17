import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import {
  desugarLispSpike,
  LISP_SPIKE_W1,
  LISP_SPIKE_W2,
  LISP_SPIKE_W3,
  LISP_SPIKE_W4,
  LISP_SPIKE_W5,
  runCrossMediaPatternDemo,
} from "../src/experiments/lisp_spike.js";
import { checkSexp, formatSexp } from "../src/experiments/syntax_c_sexp.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { ModelAdapter, runEvalSuite } from "../benchmarks/harness.js";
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

test("Candidate C (S-expr) parses W1-W5, checks via shared checkAst, and matches Candidate A plans", () => {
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
    const sexpSrc = formatSexp(cA.ast!);
    const cC = checkSexp(sexpSrc, ctx);
    assert.equal(cC.status, "valid", `Candidate C failed on ${tc.file}: ${JSON.stringify(cC.diagnostics)}`);
    const pA = plan(cA, tc.event, tc.payload, tc.state);
    const pC = plan(cC, tc.event, tc.payload, tc.state);
    assert.equal(pA.ok && pC.ok, true);
    if (pA.ok && pC.ok) {
      assert.deepEqual(pC.state, pA.state);
      assert.deepEqual(pC.actions, pA.actions);
    }
  }
});

test("Lisp composition spike W1-W5 desugar cleanly and match independent oracles", () => {
  const p1 = plan(check(desugarLispSpike(LISP_SPIKE_W1), ctx), "draw", { steps: W1_STEPS }, null);
  assert.equal(p1.ok, true);
  if (p1.ok) assert.deepEqual(p1.actions.map((a) => ({ capability: a.capability, args: a.args })), oracleW1(W1_STEPS).actions);

  const p2 = plan(check(desugarLispSpike(LISP_SPIKE_W2), ctx), "render", W2_INPUT, null);
  assert.equal(p2.ok, true);
  if (p2.ok) assert.deepEqual(p2.actions.map((a) => ({ capability: a.capability, args: a.args })), oracleW2(W2_INPUT).actions);

  const p3 = plan(check(desugarLispSpike(LISP_SPIKE_W3, { s: ["count", "min", "max"] }), ctx), "click", W3_EVENTS[0], W3_INITIAL_STATE);
  assert.equal(p3.ok, true);
  if (p3.ok) assert.deepEqual(p3.state, oracleW3Step(W3_INITIAL_STATE, W3_EVENTS[0]!).state);

  const p4 = plan(check(desugarLispSpike(LISP_SPIKE_W4), ctx), "simulate", W4_EVENT, W4_INITIAL_STATE);
  assert.equal(p4.ok, true);
  if (p4.ok) {
    const exp = oracleW4(W4_INITIAL_STATE, W4_EVENT).state;
    assert.ok(Math.abs((p4.state as typeof exp).pos - exp.pos) < 1e-12);
  }

  const p5 = plan(check(desugarLispSpike(LISP_SPIKE_W5), ctx), "summarize", W5_EVENT, null);
  assert.equal(p5.ok, true);
  if (p5.ok) assert.deepEqual(p5.state, oracleW5(W5_EVENT).state);
});

test("cross-media pattern prototype drives graphics, music, and animation from one pattern", () => {
  const demo = runCrossMediaPatternDemo([0, 2, 1, 3], 6);
  assert.deepEqual(demo.seq, [0, 2, 1, 3, 0, 2]);
  assert.equal(demo.turtleActions.length, 12);
  assert.equal(demo.musicActions.length, 6);
  assert.equal(demo.animationKeyframes.length, 6);
});

test("runEvalSuite harness executes bounded repair loop with mock adapter", async () => {
  let calls = 0;
  const mockAdapter: ModelAdapter = {
    name: "mock-test-only",
    provider: "mock",
    async generate(prompt: string) {
      calls++;
      const base = { reasoningTokens: null, reasoningTokensAvailable: false, elapsedMs: 1, estimatedCostUsd: null };
      if (prompt.includes("?tone")) return { ...base, text: 'if next_count == s.max || next_count == s.min { "warn" } else { "ok" }', promptTokens: 10, completionTokens: 12 };
      if (prompt.includes("Reply with JSON array only")) return { ...base, text: "[0,2,10]", promptTokens: 10, completionTokens: 5 };
      if (prompt.includes("next_count")) return { ...base, text: '{"next_count":10,"tone":"warn"}', promptTokens: 10, completionTokens: 8 };
      if (prompt.includes("?angle")) return { ...base, text: "170", promptTokens: 10, completionTokens: 2 };
      if (prompt.includes("Implement `draw(e)`")) {
        return { ...base, text: fs.readFileSync("examples/w1_turtle_star.simon", "utf8"), promptTokens: 50, completionTokens: 50 };
      }
      return { ...base, text: `on noop() -> list<action> { [] }`, promptTokens: 20, completionTokens: 10 };
    },
  };
  const report = await runEvalSuite(mockAdapter, { representations: ["simon-a"], trials: 1, maxRepairAttempts: 1 });
  assert.equal(report.status, "COMPLETED");
  assert.equal(report.byRepresentation.length, 1);
  const m = report.byRepresentation[0]!;
  assert.equal(m.sampleSize, 11);
  assert.ok(calls >= 11);
  assert.ok(m.firstAttemptCorrect >= 5);
});
