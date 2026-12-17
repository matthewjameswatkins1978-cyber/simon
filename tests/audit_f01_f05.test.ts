import assert from "node:assert/strict";
import test from "node:test";
import { check, checkAst, format, patchNode, plan } from "../src/core/index.js";
import { createCombinedReferenceHost, HostGrants, REFERENCE_MANIFEST, run, runJson } from "../src/host/index.js";

const ctx = { manifest: REFERENCE_MANIFEST };

test("F01: host rejects oversized payload incrementally without full stringify allocation", () => {
  const host = createCombinedReferenceHost();
  const tightGrants: HostGrants = {
    ...host.grants,
    maxActions: 1000,
    maxPayloadBytes: 128,
  };
  // Build a plan with 50 actions whose total exceeds 128 bytes
  const actions = Array.from({ length: 50 }, (_, i) => ({
    capability: "turtle.forward",
    version: "1",
    args: [10 + i],
  }));
  const outcome = run({ ok: true, actions }, host.manifest, tightGrants, host.executors);
  assert.equal(outcome.status, "denied");
  assert.equal(outcome.executedCount, 0);
  assert.match(outcome.violations[0] ?? "", /byte budget/);
});

test("F02: host freezes deep-cloned argument snapshots so mutation cannot affect subsequent actions", () => {
  const host = createCombinedReferenceHost();
  const sharedPayload = { label: "x", value: 42 };
  const proposedPlan = {
    ok: true,
    actions: [
      { capability: "data.emit", version: "1", args: ["ch1", sharedPayload] },
      { capability: "data.emit", version: "1", args: ["ch2", sharedPayload] },
    ],
  };

  let sawSecondValue: number | undefined;
  const mutatingExecutors = {
    ...host.executors,
    "data.emit": (args: readonly unknown[]) => {
      const channel = args[0] as string;
      const rec = args[1] as { label: string; value: number };
      if (channel === "ch1") {
        // Attempt to mutate snapshot (throws TypeError in strict mode because frozen)
        assert.throws(() => {
          rec.value = 999;
        }, TypeError);
        // Also mutate original caller object after run() started
        sharedPayload.value = 777;
      } else {
        sawSecondValue = rec.value;
      }
      return rec;
    },
  };

  const outcome = run(proposedPlan, host.manifest, host.grants, mutatingExecutors);
  assert.equal(outcome.status, "ok");
  assert.equal(sawSecondValue, 42);
});

test("F03: host rejects getters, custom toJSON, cyclic structures, and non-plain prototypes", () => {
  const host = createCombinedReferenceHost();

  // 1. Getter on action args or plan
  let getterCalls = 0;
  const getterObj = {};
  Object.defineProperty(getterObj, "label", {
    enumerable: true,
    get() {
      getterCalls++;
      return "x";
    },
  });
  Object.defineProperty(getterObj, "value", { enumerable: true, value: 1 });
  const getterPlan = {
    ok: true,
    actions: [{ capability: "data.emit", version: "1", args: ["ch", getterObj] }],
  };
  const outGetter = run(getterPlan, host.manifest, host.grants, host.executors);
  assert.equal(outGetter.status, "invalid_plan");
  assert.equal(getterCalls, 0, "getter must never be invoked");

  // 2. Cyclic object
  const cyclic: Record<string, unknown> = { label: "a" };
  cyclic.self = cyclic;
  const outCyclic = run(
    { ok: true, actions: [{ capability: "data.emit", version: "1", args: ["ch", cyclic] }] },
    host.manifest,
    host.grants,
    host.executors
  );
  assert.equal(outCyclic.status, "invalid_plan");

  // 3. Non-plain prototype (Date / Map)
  const outProto = run(
    { ok: true, actions: [{ capability: "data.emit", version: "1", args: ["ch", new Date()] }] },
    host.manifest,
    host.grants,
    host.executors
  );
  assert.equal(outProto.status, "invalid_plan");

  // 4. runJson explicit serialization boundary
  const jsonOk = JSON.stringify({
    ok: true,
    actions: [{ capability: "turtle.forward", version: "1", args: [10] }],
  });
  const outJson = runJson(jsonOk, host.manifest, host.grants, host.executors);
  assert.equal(outJson.status, "ok");
  assert.equal(outJson.executedCount, 1);

  const outHugeJson = runJson("x".repeat(host.grants.maxPayloadBytes * 3), host.manifest, host.grants, host.executors);
  assert.equal(outHugeJson.status, "denied");
});

test("F04: per-action generation check stops before stale action and preserves partial execution truth", () => {
  const host = createCombinedReferenceHost();
  const planObj = {
    ok: true,
    actions: [
      { capability: "turtle.forward", version: "1", args: [20] },
      { capability: "turtle.forward", version: "1", args: [30] },
    ],
  };

  let gen = 1;
  const executors = {
    ...host.executors,
    "turtle.forward": (args: readonly unknown[]) => {
      const res = host.executors["turtle.forward"]!(args);
      gen = 2; // Newer event arrives during action 0!
      return res;
    },
  };

  // Default: before_each_action
  const out = run(planObj, host.manifest, host.grants, executors, {
    expectedGeneration: 1,
    getCurrentGeneration: () => gen,
  });
  assert.equal(out.status, "stale_event");
  assert.equal(out.executedCount, 1);
  assert.equal(out.failedIndex, 1);
  assert.equal(out.unexecutedCount, 1);
  assert.equal(out.rolledBack, false);
  assert.equal(host.turtle.segments.length, 1);

  // Opt-in atomic admission: before_start
  gen = 1;
  const outAtomic = run(planObj, host.manifest, host.grants, executors, {
    expectedGeneration: 1,
    getCurrentGeneration: () => gen,
    generationCheck: "before_start",
  });
  assert.equal(outAtomic.status, "ok");
  assert.equal(outAtomic.executedCount, 2);
});

test("F05-A: DAG sharing-amplification bombs fail fast in state and actions", () => {
  const dagStateSrc = `
on bomb() -> { state: list<list<list<num>>>, actions: list<action> } {
  let a = repeat(100, 1)
  let b = repeat(100, a)
  let c = repeat(100, b)
  { state: c, actions: [] }
}
`;
  const cState = check(dagStateSrc, ctx);
  assert.equal(cState.status, "valid");
  const pState = plan(cState, "bomb", null, null);
  assert.equal(pState.ok, false);
  if (!pState.ok) assert.equal(pState.error.code, "STATE_TOO_LARGE");

  const dagActionSrc = `
fn mk(i: num) -> action { turtle.color("ink") }
on bomb() -> list<action> {
  repeat(500, turtle.color("ink"))
}
`;
  const cAct = check(dagActionSrc, ctx);
  assert.equal(cAct.status, "valid");
  const pAct = plan(cAct, "bomb", null, null, { maxActionPayloadBytes: 256 });
  assert.equal(pAct.ok, false);
  if (!pAct.ok) assert.equal(pAct.error.code, "ACTION_PAYLOAD_TOO_LARGE");
});

test("F05-B/C/D/E: getters in plan inputs, string ++ fuel, forged CheckedProgram, deep AST, format, patchNode", () => {
  // F05-B: getter in event payload to plan()
  const cEv = check(`on go(e: { x: num }) -> list<action> { [turtle.forward(e.x)] }`, ctx);
  const getterEv = {};
  Object.defineProperty(getterEv, "x", { enumerable: true, get: () => 10 });
  const pGetter = plan(cEv, "go", getterEv, null);
  assert.equal(pGetter.ok, false);
  if (!pGetter.ok) assert.equal(pGetter.error.code, "ACCESSOR_FORBIDDEN");

  // F05-C: string ++ charges proportional fuel
  const cStr = check(`on s() -> { state: text, actions: list<action> } { let x = "abcdefghij"
  { state: x ++ x, actions: [] } }`, ctx);
  const pStr = plan(cStr, "s", null, null);
  assert.equal(pStr.ok, true);

  // F05-D: forged CheckedProgram rejected by plan()
  const forgedChecked = { ...cEv };
  const pForged = plan(forgedChecked, "go", { x: 10 }, null);
  assert.equal(pForged.ok, false);
  if (!pForged.ok) assert.equal(pForged.error.code, "UNVERIFIED_PROGRAM");

  // F05-D: deeply nested forged AST rejected by checkAst() without stack overflow
  let deepExpr: Record<string, unknown> = { id: 1, kind: "NumLit", value: 1, span: { start: 0, end: 1, line: 1, col: 1 } };
  for (let i = 0; i < 60; i++) {
    deepExpr = { id: i + 2, kind: "UnaryExpr", op: "-", operand: deepExpr, span: { start: 0, end: 1, line: 1, col: 1 } };
  }
  const deepAst = {
    typeAliases: [],
    functions: [{
      id: 100,
      name: "f",
      params: [],
      returnType: { id: 101, kind: "NamedType", name: "num", span: { start: 0, end: 3, line: 1, col: 1 } },
      body: { id: 102, lets: [], result: deepExpr, span: { start: 0, end: 1, line: 1, col: 1 } },
      span: { start: 0, end: 1, line: 1, col: 1 },
    }],
    handlers: [],
    nodeCount: 103,
  };
  const cDeep = checkAst(deepAst as never, "fn f() -> num { 1 }", "canonical", ctx);
  assert.equal(cDeep.status, "invalid");
  assert.equal(cDeep.diagnostics[0]?.code, "NESTING_TOO_DEEP");

  // F05-E: stateless plan() rejects non-plain state
  const cStateless = check(`on draw() -> list<action> { [turtle.forward(10)] }`, ctx);
  const pBadState = plan(cStateless, "draw", null, () => 1);
  assert.equal(pBadState.ok, false);
  if (!pBadState.ok) assert.equal(pBadState.error.code, "INVALID_INPUT");

  // F05-E: format() parenthesizes (if ... { ... } else { ... }).x
  const cIfField = check(`fn f(b: bool) -> num { (if b { { x: 1 } } else { { x: 2 } }).x }`, ctx);
  assert.equal(cIfField.status, "valid");
  const formatted = format(cIfField.ast!);
  assert.equal(check(formatted, ctx).status, "valid");

  // F05-E: patchNode rejects oversized replacement
  const cHole = check(`fn f() -> action { turtle.turn(?a) }`, ctx);
  const hole = cHole.holes[0]!;
  const pPatch = patchNode(cHole, cHole.revision, hole.nodeId, "1".repeat(40_000));
  assert.equal(pPatch.ok, false);
  if (!pPatch.ok) assert.equal(pPatch.code, "SOURCE_TOO_LARGE");
});
