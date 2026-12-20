import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { discoverModelAccess } from "../benchmarks/adapters.js";
import { shuffleSeeded, SIMON_003_TASKS, verifyTaskForRepresentation, wilsonInterval } from "../benchmarks/eval_tasks.js";
import { ModelAdapter, runEvalSuite } from "../benchmarks/harness.js";
import { JS_W1 } from "../benchmarks/js_baselines.js";
import { astToIr } from "../src/experiments/structured_ir.js";
import { check } from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";

test("eval tasks do not leak reference example implementations", () => {
  const w1Example = fs.readFileSync("examples/w1_turtle_star.simon", "utf8");
  const w3Example = fs.readFileSync("examples/w3_stateful_counter.simon", "utf8");
  for (const t of SIMON_003_TASKS) {
    assert.equal(t.prompt.includes(w1Example), false);
    assert.equal(t.prompt.includes(w3Example), false);
  }
});

test("shuffleSeeded is deterministic for fixed seed and wilsonInterval bounds are valid", () => {
  const a = shuffleSeeded([1, 2, 3, 4, 5, 6], 42);
  const b = shuffleSeeded([1, 2, 3, 4, 5, 6], 42);
  const c = shuffleSeeded([1, 2, 3, 4, 5, 6], 99);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);

  const w = wilsonInterval(8, 10);
  assert.ok(w.low > 0.4 && w.high < 1.0 && w.low < w.high);
});

test("verifyTaskForRepresentation verifies Simon IR and fails closed on untrusted JS", () => {
  const c1 = check(fs.readFileSync("examples/w1_turtle_star.simon", "utf8"), { manifest: REFERENCE_MANIFEST });
  const irStr = JSON.stringify(astToIr(c1.ast!));
  assert.equal(verifyTaskForRepresentation("G-W1", "simon-ir", irStr).ok, true);
  assert.equal(
    verifyTaskForRepresentation(
      "G-W1",
      "simon-p",
      `fn step(i: num) -> list<action> = [turtle.forward(40 + (i % 4) * 15), turtle.turn(170)]\non draw(e: { steps: num }) -> list<action> = concat([turtle.pen(true), turtle.color("ink")], 0..e.steps |> map(step) |> flatten())`
    ).ok,
    true
  );
  const jsRes = verifyTaskForRepresentation("G-W1", "js-untyped", JS_W1);
  assert.equal(jsRes.ok, false);
  assert.equal(jsRes.kind, "isolation_unavailable");
});

test("discoverModelAccess never exposes secret values", () => {
  const d = discoverModelAccess();
  const s = JSON.stringify(d);
  assert.equal(typeof d.liveTrialsAuthorized, "boolean");
  assert.equal(s.includes("sk-"), false);
  assert.equal(s.includes("AIza"), false);
});

test("runEvalSuite records multi-representation metrics and Wilson bounds with mock adapter", async () => {
  const mock: ModelAdapter = {
    name: "mock-eval",
    provider: "mock",
    async generate(prompt: string) {
      const base = { reasoningTokens: null, reasoningTokensAvailable: false, elapsedMs: 2, estimatedCostUsd: null };
      if (prompt.includes("?tone")) return { ...base, text: '"warn" "ok"', promptTokens: 10, completionTokens: 4 };
      if (prompt.includes("Reply with JSON array only")) return { ...base, text: "[0,2,10]", promptTokens: 10, completionTokens: 4 };
      if (prompt.includes("next_count")) return { ...base, text: '{"next_count":10,"tone":"warn"}', promptTokens: 10, completionTokens: 6 };
      if (prompt.includes("?angle")) return { ...base, text: "170", promptTokens: 10, completionTokens: 2 };
      if (prompt.includes("js-untyped") && prompt.includes("Implement `draw(e)`")) {
        return { ...base, text: JS_W1, promptTokens: 30, completionTokens: 40 };
      }
      return { ...base, text: "invalid", promptTokens: 10, completionTokens: 2 };
    },
  };
  const report = await runEvalSuite(mock, { representations: ["simon-a", "js-untyped"], trials: 1, seed: 7, maxRepairAttempts: 1 });
  assert.equal(report.status, "COMPLETED");
  assert.equal(report.byRepresentation.length, 2);
  assert.equal(report.byRepresentation[0]!.reasoningTokensAvailable, false);
  assert.equal(report.byRepresentation[1]!.attemptedEvaluations, 4);
  assert.equal(report.byRepresentation[1]!.unavailableEvaluations, report.byRepresentation[1]!.sampleSize - 4);
  assert.equal(report.byRepresentation[1]!.eventualCorrect, 4);
});
