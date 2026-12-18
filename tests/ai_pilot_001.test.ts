import test from "node:test";
import assert from "node:assert/strict";
import {
  check,
  plan,
  sha256Hex,
  createMemoryModuleResolver,
  REFERENCE_MANIFEST,
  DEFAULT_LIMITS,
} from "../src/index.js";
import { createSessionManager } from "../src/repl/index.js";
import {
  AI_PILOT_TASKS,
  runAiPilot,
  runDisposableJs,
  runDisposablePython,
  verifyAllPilotReferences,
  verifyLanguagePilotCandidate,
} from "../benchmarks/ai_pilot.js";
import type { ModelAdapter } from "../benchmarks/adapters.js";

test("all 10 held-out comparative tasks verify in Simon, disposable JS, and disposable Python", () => {
  const res = verifyAllPilotReferences();
  assert.equal(res.rows.length, 10);
  for (const r of res.rows) {
    assert.equal(r.simonOk, true, `Simon ref failed on ${r.id}`);
    assert.equal(r.jsOk, true, `JS ref failed on ${r.id}`);
    assert.equal(r.pythonOk, true, `Python ref failed on ${r.id}`);
  }
  assert.equal(res.allPassed, true);
});

test("hidden boundary oracles and disposable sandboxes reject buggy, unauthorized, and non-terminating candidates", () => {
  const mathTask = AI_PILOT_TASKS.find((t) => t.id === "P01_math_safe")!;
  // Buggy JS ignores b === 0 and returns Infinity/null
  const buggyJs = verifyLanguagePilotCandidate(
    mathTask,
    "js",
    `export function solve(e) { return { label: "ok", value: e.a / e.b }; }`
  );
  assert.equal(buggyJs.ok, false);

  // Buggy Python misses -0 / a < 0
  const buggyPy = verifyLanguagePilotCandidate(
    mathTask,
    "python",
    `def solve(e):\n    return {"label": "ok", "value": e["a"] / e["b"] if e["b"] != 0 else 0}`
  );
  assert.equal(buggyPy.ok, false);

  // Unauthorized capability in Simon rejected
  const unauthSimon = verifyLanguagePilotCandidate(
    mathTask,
    "simon",
    `on solve(e: { a: num, b: num }) -> list<action> = [unknown.cap(1)]`
  );
  assert.equal(unauthSimon.ok, false);

  // Disposable JS blocks new Function / eval via --disallow-code-generation-from-strings
  const evalBlocked = runDisposableJs(`export function solve(e) { return (new Function("return 1"))(); }`, "solve", [{}]);
  assert.equal(evalBlocked.ok, false);

  // Disposable Python isolates env (no API keys leaked)
  const pyEnv = runDisposablePython(
    `import os\ndef solve(e):\n    return any(k in os.environ for k in ["OPENAI_API_KEY","GEMINI_API_KEY","NEBIUS_API_KEY"])`,
    "solve",
    [{}]
  );
  assert.equal(pyEnv.ok, true);
  assert.deepEqual(pyEnv.results, [false]);
});

test("runAiPilot(null) reports PENDING_MODEL_ACCESS without fabricated results, and mockAdapter exercises A/B/C/D", async () => {
  const pending = await runAiPilot(null);
  assert.equal(pending.status, "PENDING_MODEL_ACCESS");
  assert.equal(pending.summaries.length, 0);

  let calls = 0;
  const mockAdapter: ModelAdapter = {
    name: "mock-pilot-model",
    provider: "mock",
    async generate(prompt: string) {
      calls++;
      const task = AI_PILOT_TASKS.find((t) => prompt.includes(t.id))!;
      const isJs = prompt.startsWith("Language: js");
      const isPy = prompt.startsWith("Language: python");
      const lang = isJs ? "js" : isPy ? "python" : "simon";
      // Fail first attempt on B_checked_repair for Simon P01 to test bounded repair loop
      const shouldFailFirst =
        prompt.includes("P01_math_safe") &&
        lang === "simon" &&
        !prompt.includes("Previous attempt failed") &&
        calls > 30;
      const text = shouldFailFirst ? `bad syntax` : task.references[lang];
      return {
        text,
        promptTokens: 50,
        completionTokens: 20,
        reasoningTokens: null,
        reasoningTokensAvailable: false,
        elapsedMs: 1,
        estimatedCostUsd: null,
      };
    },
  };

  const report = await runAiPilot(mockAdapter, {
    conditions: ["A_unassisted", "B_checked_repair", "C_simon_semantic", "D_constrained_gbnf"],
    languages: ["simon", "js", "python"],
    maxRepairAttempts: 2,
  });
  assert.equal(report.status, "COMPLETED");
  assert.equal(report.summaries.length, 8); // A(3) + B(3) + C(1) + D(1)
  for (const s of report.summaries) {
    assert.equal(s.sampleSize, 10);
    assert.equal(s.eventualPass, 10);
    assert.ok(s.wilson95Eventual.low > 0.6 && s.wilson95Eventual.high <= 1);
  }
});

test("ported Logic Round 6 production fixtures across variants, match, Option/Outcome, holes, modules, and limits", () => {
  // 1. Nullary & payload constructors + eval
  const c1 = check(
    `type Status = | Ready | Busy { code: num } | Failed { message: text }
fn label(s: Status) -> num = match s { Ready => 0, Busy { code } => code, Failed { message } => -1 }
on init() -> list<action> = [turtle.forward(label(Ready) + label(Busy { code: 4 }) + label(Failed { message: "no" }))]`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(c1.status, "valid");
  const p1 = plan(c1, "init", {});
  assert.equal(p1.ok, true);
  if (p1.ok) assert.equal(p1.actions[0]!.args[0], 3);

  // 2. Non-exhaustive match reports missing witness
  const c2 = check(
    `type T = | A | B | C\nfn f(t: T) -> num = match t { A => 1, C => 3 }\non init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(c2.status, "invalid");
  assert.ok(c2.diagnostics.some((d) => d.code === "NON_EXHAUSTIVE_MATCH" && d.message.includes("B")));

  // 3. Nested variant + bool exhaustiveness witness
  const c3 = check(
    `type L = | X | Y\ntype W = | Box { l: L, ok: bool } | Nil
fn f(w: W) -> num = match w {
  Box { l: X, ok: true } => 1,
  Box { l: X, ok: false } => 2,
  Box { l: Y, ok: true } => 3,
  Nil => 0
}
on init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(c3.status, "invalid");
  assert.ok(c3.diagnostics.some((d) => d.code === "NON_EXHAUSTIVE_MATCH"));

  // 4. Typed hole in constructor payload & match arm
  const c4 = check(
    `type Box = | Item { v: num }
fn f(b: Box) -> num = match b { Item { v } => ?res }
on init() -> list<action> { [turtle.forward(f(Item { v: ?arg }))] }`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(c4.status, "incomplete");
  assert.equal(c4.holes.length, 2);

  // 5. Cross-module hash pinning & mismatch rejection
  const modSrc = `module pin.mod\nexport fn val() -> num = 42`;
  const goodDigest = `sha256:${sha256Hex(modSrc)}`;
  const resolver = createMemoryModuleResolver([{ moduleId: "pin.mod", source: modSrc }]);
  const pinOk = check(`import pin.mod @ "${goodDigest}" as m\non init() -> list<action> = [turtle.forward(m.val())]`, {
    manifest: REFERENCE_MANIFEST,
    moduleResolver: resolver,
  });
  assert.equal(pinOk.status, "valid");

  const pinBad = check(`import pin.mod @ "sha256:0000" as m\non init() -> list<action> = [turtle.forward(m.val())]`, {
    manifest: REFERENCE_MANIFEST,
    moduleResolver: resolver,
  });
  assert.equal(pinBad.status, "invalid");
  assert.ok(pinBad.diagnostics.some((d) => d.code === "MODULE_HASH_MISMATCH"));

  // 6. Resource limit (maxPatternWork)
  const lim = check(
    `type B3 = { a: bool, b: bool, c: bool }
fn f(x: B3) -> num = match x {
  { a: true, b: true, c: true } => 1,
  { a: true, b: true, c: false } => 2,
  _ => 3
}
on init() -> list<action> { [] }`,
    { manifest: REFERENCE_MANIFEST, limits: { ...DEFAULT_LIMITS, maxPatternWork: 1 } }
  );
  assert.equal(lim.status, "invalid");
  assert.ok(lim.diagnostics.some((d) => d.code === "MATCH_ANALYSIS_LIMIT"));
});

test("Stage 4 honest defect record: r5-history-zero-budget fails on SessionManager when maxHistory is 0", () => {
  const mgr = createSessionManager({ limits: { maxHistory: 0 } });
  const open = mgr.handle({ requestId: "o1", operation: "open" });
  assert.equal(open.status, "ok");
  const def = mgr.handle({
    requestId: "d1",
    sessionId: open.sessionId,
    expectedRevision: open.revision,
    operation: "define",
    arguments: { source: "fn a() -> num = 1" },
  });
  assert.equal(def.status, "ok");
  // With maxHistory: 0, undo must not exist, and undoStack was truncated to [] cleanly.
  assert.equal(def.canUndo, false);
});
