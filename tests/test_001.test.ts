import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import {
  analyzeProgramSummaries,
  check,
  createMemoryModuleResolver,
  DEFAULT_LIMITS,
  ResourceBudget,
  TYPE_NUM,
  typeVariant,
} from "../src/core/index.js";
import * as embedded from "../src/embedded.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { createSessionManager } from "../src/repl/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import {
  formatTestReportHuman,
  formatTestReportJson,
  generateCapabilityProbes,
  generateSummaryProbes,
  generateTypeProbes,
  mulberry32,
  runTestSuite,
} from "../src/testing/index.js";

test("F04 regression: deferred module DAG summaries match full check and resist resolver mutation", () => {
  const bodies = ["x + 1", "x / 0", "abs(x)"];
  const fullDigests: string[] = [];
  const defDigests: string[] = [];

  for (const body of bodies) {
    let curBody = body;
    const mutableResolver = {
      resolve: (id: string) =>
        id === "m.a"
          ? { moduleId: "m.a", source: `module m.a version "1"\nexport fn g(x: num) -> num = ${curBody}` }
          : null,
    };
    const rootSrc = `import m.a as a\nfn f(x: num) -> num = a.g(x)\non init() -> list<action> = [turtle.forward(f(1))]`;
    const full = check(rootSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: mutableResolver });
    const emb = embedded.check(rootSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: mutableResolver });

    // Mutate resolver AFTER embedded.check: deferred analysis must use pinned checked DAG, not mutable resolver!
    curBody = "999999";

    const fullSum = full.functionSummaries!.get("f")!;
    const defSums = analyzeProgramSummaries(emb);
    const defSum = defSums.get("f")!;

    assert.equal(defSum.analysisStatus, "complete");
    assert.equal(defSum.semanticDigest, fullSum.semanticDigest);
    assert.equal(defSum.failureBehavior, fullSum.failureBehavior);
    assert.equal(defSum.parallelEligible, fullSum.parallelEligible);
    assert.equal(defSum.hasTrustworthyDependencyIdentity, true);

    fullDigests.push(fullSum.semanticDigest!);
    defDigests.push(defSum.semanticDigest!);
  }

  assert.equal(new Set(fullDigests).size, 3);
  assert.deepEqual(defDigests, fullDigests);
});

test("F04 extended: 2-hop transitive DAG, selective imports, callbacks, defaults, capabilities, budget, unauthentic", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "m.leaf",
      source: `module m.leaf version "1"
export fn safe_inc(x: num) -> num = abs(x)
export fn step_act(d: num) -> action = turtle.forward(d)`,
    },
    {
      moduleId: "m.mid",
      source: `module m.mid version "1"
import m.leaf { safe_inc as inc, step_act }
export fn map_inc(xs: list<num>) -> list<num> = map(xs, inc)
export fn act_def(d: num = 10) -> action = step_act(d)`,
    },
  ]);

  const rootSrc = `import m.mid as mid
fn run_map(xs: list<num>) -> list<num> = mid.map_inc(xs)
fn run_act() -> action = mid.act_def()
on init() -> list<action> = [run_act()]`;

  const full = check(rootSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  const emb = embedded.check(rootSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  const def = analyzeProgramSummaries(emb);

  assert.equal(def.get("run_map")!.semanticDigest, full.functionSummaries!.get("run_map")!.semanticDigest);
  assert.equal(def.get("run_map")!.costClass, "input_dependent");
  assert.equal(def.get("run_act")!.semanticDigest, full.functionSummaries!.get("run_act")!.semanticDigest);
  assert.equal(def.get("run_act")!.constructsActions, true);
  assert.deepEqual(def.get("run_act")!.capabilities, ["turtle.forward"]);

  // Budget exhaustion fails closed
  const embTiny = embedded.check(rootSrc, {
    manifest: REFERENCE_MANIFEST,
    moduleResolver: resolver,
    limits: { ...DEFAULT_LIMITS, maxSummaryWork: 2 },
  });
  const defTiny = analyzeProgramSummaries(embTiny);
  assert.equal(defTiny.get("run_map")!.analysisStatus, "budget_exhausted");
  assert.equal(defTiny.get("run_map")!.semanticDigest, null);

  // Forged / unauthentic CheckedProgram fails closed
  const forged = { ...emb };
  const defForged = analyzeProgramSummaries(forged);
  assert.equal(defForged.get("run_map")!.analysisStatus, "invalid_program");
  assert.ok(defForged.get("run_map")!.failureReasons.includes("unauthentic_program"));
  assert.equal(defForged.get("run_map")!.semanticDigest, null);
});

test("TEST-001: contract probes, seeded property shrinking, exhaustive domain, cancellation, and CLI", () => {
  const b = new ResourceBudget("probe_test", { nodes: 1000 });
  const capProbes = generateCapabilityProbes(REFERENCE_MANIFEST.capabilities.get("turtle.forward")!, b);
  assert.ok(capProbes.paramProbes.distance!.some((p) => p.category === "invalid"));

  const optType = typeVariant("<builtin>", "Option", [{ tag: "Some", fields: [{ name: "value", type: TYPE_NUM }] }, { tag: "None", fields: [] }], [TYPE_NUM], "Option");
  const typeProbes = generateTypeProbes(optType, b);
  assert.equal(typeProbes.length, 2);

  const cp = check(`fn safe_div(a: num, b: num) -> num = a / b\non init() -> list<action> { [] }`, { manifest: REFERENCE_MANIFEST });
  const sumProbes = generateSummaryProbes(cp.functionSummaries!.get("safe_div")!, cp.functions.get("safe_div")!, b);
  assert.ok(sumProbes.paramProbes.b!.some((p) => p.value === 0 && p.oracleKind === "generated_probe"));

  // Seeded property shrinking: invariant fails whenever x >= 5
  const shrinkSuite = runTestSuite({
    name: "shrink_test",
    seed: 17,
    context: { manifest: REFERENCE_MANIFEST },
    properties: [
      {
        id: "p_lt5",
        name: "x < 5 fails and shrinks toward 5",
        source: `on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]`,
        generator: { kind: "record", fields: { x: { kind: "int", min: 0, max: 100 } } },
        trials: 50,
        invariant: (_input, outcome) => {
          const val = (outcome.actions?.[0]?.args[0] as number) ?? 0;
          return val < 5 ? true : `Expected < 5, got ${val}`;
        },
      },
      {
        id: "p_bool_exhaustive",
        name: "Boolean domain exhaustive check",
        source: `on init(e: { b: bool }) -> list<action> = [turtle.pen(e.b)]`,
        generator: { kind: "record", fields: { b: { kind: "bool" } } },
        exhaustive: true,
        trials: 10,
        invariant: (_input, outcome) => outcome.ok,
      },
    ],
  });
  const failRep = shrinkSuite.results.find((r) => r.id === "p_lt5")!;
  assert.equal(failRep.status, "failed");
  assert.ok((failRep.reducedCounterexample as { x: number }).x <= (failRep.originalCounterexample as { x: number }).x);
  assert.ok(failRep.what.length > 0 && failRep.why.length > 0 && failRep.whatNext.length > 0);

  const exhRep = shrinkSuite.results.find((r) => r.id === "p_bool_exhaustive")!;
  assert.equal(exhRep.status, "passed");
  assert.equal(exhRep.oracleKind, "exhaustive_domain");
  assert.equal(exhRep.exhaustiveComplete, true);
  assert.equal(exhRep.attempts, 2);

  // Human "Simon Says:" and JSON formatting
  assert.match(formatTestReportHuman(shrinkSuite), /^Simon Says:/);
  assert.equal(JSON.parse(formatTestReportJson(shrinkSuite)).seed, 17);

  // AbortSignal cancellation
  const ac = new AbortController();
  ac.abort();
  const cancelled = runTestSuite(
    {
      name: "cancel_test",
      context: { manifest: REFERENCE_MANIFEST },
      cases: [{ id: "c1", name: "c1", source: `on init() -> list<action> { [] }`, expect: { kind: "actions", actions: [] } }],
    },
    { signal: ac.signal }
  );
  assert.equal(cancelled.status, "cancelled");

  // CLI `simon test` on creative_suite.json
  const cliOut = execFileSync("node", ["dist/src/cli.js", "test", "examples/tests/creative_suite.json", "--json", "--seed", "42"], {
    encoding: "utf8",
  });
  const parsedCli = JSON.parse(cliOut);
  assert.equal(parsedCli.status, "passed");
  assert.equal(parsedCli.passed, 5);
});

test("Stage 4: creative suites (graphics, music, game state, native modules, action plans) with independent oracles", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "creative.lib",
      source: `module creative.lib version "1"
export fn transpose(pitch: num, semi: num) -> num = pitch + semi`,
    },
  ]);

  const report = runTestSuite({
    name: "creative_oracles",
    seed: 99,
    context: { manifest: REFERENCE_MANIFEST, libraries: ALL_STD_LIBRARIES, moduleResolver: resolver },
    cases: [
      {
        id: "gfx_box",
        name: "Turtle square closure oracle",
        source: `on init() -> list<action> = [turtle.forward(10), turtle.turn(90), turtle.forward(10), turtle.turn(90), turtle.forward(10), turtle.turn(90), turtle.forward(10), turtle.turn(90)]`,
        expect: {
          kind: "predicate",
          description: "Turtle returns to origin (0,0) with heading 0",
          check: ({ actions }) => {
            let x = 0, y = 0, deg = 0;
            for (const a of actions) {
              if (a.capability === "turtle.forward") {
                const d = a.args[0] as number;
                const rad = (deg * Math.PI) / 180;
                x += d * Math.cos(rad);
                y += d * Math.sin(rad);
              } else if (a.capability === "turtle.turn") {
                deg = (deg + (a.args[0] as number)) % 360;
              }
            }
            return Math.hypot(x, y) < 1e-9 && deg === 0;
          },
        },
      },
      {
        id: "music_involution",
        name: "Transposition up/down by k is identity",
        source: `import creative.lib as cl\non init(e: { p: num, k: num }) -> list<action> = [turtle.forward(cl.transpose(cl.transpose(e.p, e.k), -e.k))]`,
        payload: { p: 60, k: 7 },
        expect: { kind: "equals", value: 60 },
      },
    ],
  });
  assert.equal(report.status, "passed");
  assert.equal(report.passed, 2);
});

test("Stage 7: production SessionManager R5 contract coverage and Logic R6 seeded properties", () => {
  // Production Logic R5 SessionManager contract suite
  const mgr = createSessionManager({ limits: { maxHistory: 3 } });
  const o = mgr.handle({ requestId: "r-open", operation: "open" });
  assert.equal(o.status, "ok");

  // Failed edit preserves revision and adds no history
  const bad = mgr.handle({
    requestId: "r-bad",
    sessionId: o.sessionId,
    expectedRevision: o.revision,
    operation: "define",
    arguments: { source: "fn broken( -> num = 1" },
  });
  assert.equal(bad.status, "validation_error");
  assert.equal(bad.revision, o.revision);

  // Linear edits + maxHistory cap + branch discard on redo
  let rev = o.revision;
  for (let i = 1; i <= 4; i++) {
    const d = mgr.handle({
      requestId: `r-d${i}`,
      sessionId: o.sessionId,
      expectedRevision: rev,
      operation: "define",
      arguments: { source: `fn f${i}() -> num = ${i}` },
    });
    assert.equal(d.status, "ok");
    rev = d.revision;
  }
  const u1 = mgr.handle({ requestId: "r-u1", sessionId: o.sessionId, expectedRevision: rev, operation: "undo" });
  assert.equal(u1.status, "ok");
  assert.equal(u1.canRedo, true);
  // Divergent edit discards redo
  const div = mgr.handle({
    requestId: "r-div",
    sessionId: o.sessionId,
    expectedRevision: u1.revision,
    operation: "define",
    arguments: { source: "fn branch() -> num = 99" },
  });
  assert.equal(div.status, "ok");
  assert.equal(div.canRedo, false);

  // Production Logic R6 seeded nested variant + Option/Outcome properties (50 seeds)
  for (let seed = 1; seed <= 50; seed++) {
    const rng = mulberry32(seed);
    const v = Math.floor(rng() * 100);
    const useSome = rng() < 0.5;
    const src = `type Wrap = | Val { n: num } | Empty
fn f(x: num) -> num {
  let opt = at_opt([x], ${useSome ? 0 : 1})
  let out = ok_or(opt, "missing")
  let w = match out { Ok(k) => Val { n: k }, Err(_) => Empty }
  match w { Val { n } => n + 1, Empty => -1 }
}
on init() -> list<action> = [turtle.forward(f(${v}))]`;
    const full = check(src, { manifest: REFERENCE_MANIFEST });
    const emb = embedded.check(src, { manifest: REFERENCE_MANIFEST });
    assert.equal(full.status, "valid", `Seed ${seed} invalid`);
    const def = analyzeProgramSummaries(emb);
    assert.equal(def.get("f")!.semanticDigest, full.functionSummaries!.get("f")!.semanticDigest);
    const pFull = embedded.plan(emb, "init", {});
    assert.equal(pFull.ok, true);
    if (pFull.ok) {
      assert.equal(pFull.actions[0]!.args[0], useSome ? v + 1 : -1);
    }
  }
});
