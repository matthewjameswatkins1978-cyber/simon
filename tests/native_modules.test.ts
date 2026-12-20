import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";
import {
  check,
  checkAst,
  createMemoryModuleResolver,
  format,
  inspect,
  parse,
  plan,
  sha256Hex,
} from "../src/core/index.js";
import { astToIr, irToAst } from "../src/experiments/structured_ir.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { run } from "../src/host/runner.js";
import {
  buildEcosystemFromSources,
  createLibraryIndex,
  formatModulesCompact,
  formatSearchHitsCompact,
  formatSymbolCompact,
  projectNativeSimonModule,
  validateLibraryEcosystem,
} from "../src/library/index.js";
import { createSessionManager } from "../src/repl/index.js";
import { createTerminalCommandHandler } from "../src/repl/terminal.js";

const EMPTY_MANIFEST = { capabilities: new Map() };

function loadDemoResolver() {
  const geomSrc = fs.readFileSync("examples/modules/geom_shapes.simon", "utf8");
  const musicSrc = fs.readFileSync("examples/modules/music_rhythm.simon", "utf8");
  return createMemoryModuleResolver([
    {
      moduleId: "geom.shapes",
      source: geomSrc,
      version: "1.0",
      summary: "Pure 2D geometry helpers",
      domains: ["geometry", "graphics"],
    },
    {
      moduleId: "music.rhythm",
      source: musicSrc,
      version: "1.0",
      summary: "Pure Euclidean pulse pattern helpers",
      domains: ["music", "rhythm"],
    },
  ]);
}

test("1. Import/export correctness, cross-module composition, and two independent consumers", () => {
  const resolver = loadDemoResolver();
  const consumer1Src = fs.readFileSync("examples/modules/cross_media_consumer.simon", "utf8");
  const consumer2Src = fs.readFileSync("examples/modules/second_consumer.simon", "utf8");

  const c1 = check(consumer1Src, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(c1.status, "valid", JSON.stringify(c1.diagnostics));
  assert.deepEqual(c1.moduleOrder, ["geom.shapes", "music.rhythm", "<main>"]);

  const p1a = plan(c1, "render", { count: 8, hits: 3, radius: 40, base_pitch: 60 });
  const p1b = plan(c1, "render", { count: 8, hits: 3, radius: 40, base_pitch: 60 });
  assert.equal(p1a.ok, true);
  assert.deepEqual(p1a, p1b);
  if (p1a.ok) {
    assert.equal(p1a.actions.length, 11);
    assert.equal(p1a.actions[0]!.capability, "turtle.forward");
    assert.equal(p1a.actions[8]!.capability, "music.note");
  }

  const c2 = check(consumer2Src, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(c2.status, "valid", JSON.stringify(c2.diagnostics));
  const p2 = plan(c2, "shift", { x: 3, y: 4 });
  assert.equal(p2.ok, true);
  if (p2.ok) {
    assert.deepEqual(p2.actions[0]!.args, ["pos", "13,9"]);
  }
});

test("2. Privacy enforcement and non-colliding private helpers across modules", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "mod.a",
      source: `module mod.a
type Secret = { v: num }
fn helper(x: num) -> num = x + 1
export fn run_a(x: num) -> num = helper(x)`,
    },
    {
      moduleId: "mod.b",
      source: `module mod.b
fn helper(x: num) -> num = x * 10
export fn run_b(x: num) -> num = helper(x)`,
    },
  ]);

  const ok = check(
    `import mod.a as a
import mod.b as b
on go(x: num) -> { state: num, actions: list<action> } = { state: a.run_a(x) + b.run_b(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(ok.status, "valid", JSON.stringify(ok.diagnostics));
  const res = plan(ok, "go", 5);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.state, 56);

  const privFn = check(
    `import mod.a as a
on go(x: num) -> { state: num, actions: list<action> } = { state: a.helper(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(privFn.status, "invalid");
  assert.equal(privFn.diagnostics[0]?.code, "PRIVATE_SYMBOL");

  const privType = check(
    `import mod.a as a
on go(x: a.Secret) -> { state: num, actions: list<action> } = { state: x.v, actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(privType.status, "invalid");
  assert.equal(privType.diagnostics[0]?.code, "PRIVATE_SYMBOL");

  const privSelective = check(
    `import mod.a { helper }
on go(x: num) -> { state: num, actions: list<action> } = { state: helper(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(privSelective.status, "invalid");
  assert.equal(privSelective.diagnostics[0]?.code, "PRIVATE_SYMBOL");
});

test("3. Name collisions: alias collision, selective symbol collision, and capability collision", () => {
  const resolver = createMemoryModuleResolver([
    { moduleId: "alpha", source: `module alpha\nexport fn f(x: num) -> num = x + 1` },
    { moduleId: "beta", source: `module beta\nexport fn f(x: num) -> num = x + 2` },
    { moduleId: "turtle_fake", source: `module turtle_fake\nexport fn forward(d: num) -> num = d` },
  ]);

  const aliasCol = check(
    `import alpha as ns
import beta as ns
on go(x: num) -> { state: num, actions: list<action> } = { state: ns.f(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(aliasCol.status, "invalid");
  assert.ok(aliasCol.diagnostics.some((d) => d.code === "IMPORT_ALIAS_COLLISION"));

  const symCol = check(
    `import alpha { f }
fn f(x: num) -> num = x
on go(x: num) -> { state: num, actions: list<action> } = { state: f(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(symCol.status, "invalid");
  assert.ok(symCol.diagnostics.some((d) => d.code === "IMPORT_SYMBOL_COLLISION"));

  const capCol = check(
    `import turtle_fake as turtle
on go(x: num) -> { state: num, actions: list<action> } = { state: turtle.forward(x), actions: [] }`,
    { manifest: REFERENCE_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(capCol.status, "invalid");
  assert.ok(capCol.diagnostics.some((d) => d.code === "IMPORT_SYMBOL_COLLISION"));
});

test("4. Missing dependencies, missing resolver, and remote/path import rejection", () => {
  const noResolver = check(`import missing.mod\non go() -> list<action> = []`, { manifest: EMPTY_MANIFEST });
  assert.equal(noResolver.status, "invalid");
  assert.equal(noResolver.diagnostics[0]?.code, "MODULE_RESOLVER_MISSING");

  const emptyResolver = createMemoryModuleResolver([]);
  const missing = check(`import missing.mod\non go() -> list<action> = []`, {
    manifest: EMPTY_MANIFEST,
    moduleResolver: emptyResolver,
  });
  assert.equal(missing.status, "invalid");
  assert.equal(missing.diagnostics[0]?.code, "MODULE_NOT_FOUND");

  for (const badImport of [
    `import "https://evil.example/mod.simon"`,
    `import ./local_mod`,
    `import /abs/path`,
    `import https://evil.example/mod`,
  ]) {
    const res = check(`${badImport}\non go() -> list<action> = []`, { manifest: EMPTY_MANIFEST });
    assert.equal(res.status, "invalid");
    assert.equal(res.diagnostics[0]?.code, "REMOTE_IMPORT_FORBIDDEN");
  }
});

test("5. Hash mismatches (inline pin and host expectedDigest)", () => {
  const modSrc = `module pinned.math\nexport fn inc(x: num) -> num = x + 1`;
  const goodDigest = `sha256:${sha256Hex(modSrc)}`;
  const resolver = createMemoryModuleResolver([{ moduleId: "pinned.math", source: modSrc }]);

  const ok = check(
    `import pinned.math @ "${goodDigest}" as pm
on go(x: num) -> { state: num, actions: list<action> } = { state: pm.inc(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(ok.status, "valid", JSON.stringify(ok.diagnostics));

  const badPin = check(
    `import pinned.math @ "sha256:0000000000000000000000000000000000000000000000000000000000000000" as pm
on go(x: num) -> { state: num, actions: list<action> } = { state: pm.inc(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(badPin.status, "invalid");
  assert.equal(badPin.diagnostics[0]?.code, "MODULE_HASH_MISMATCH");

  const badHostResolver = createMemoryModuleResolver([
    { moduleId: "pinned.math", source: modSrc, expectedDigest: "sha256:deadbeef" },
  ]);
  const badHost = check(
    `import pinned.math as pm
on go(x: num) -> { state: num, actions: list<action> } = { state: pm.inc(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: badHostResolver }
  );
  assert.equal(badHost.status, "invalid");
  assert.equal(badHost.diagnostics[0]?.code, "MODULE_HASH_MISMATCH");
});

test("6. Cyclic dependencies (self, mutual, 3-node)", () => {
  const resolver = createMemoryModuleResolver([
    { moduleId: "self_mod", source: `module self_mod\nimport self_mod\nexport fn f(x: num) -> num = x` },
    { moduleId: "a", source: `module a\nimport b\nexport fn fa(x: num) -> num = b.fb(x)` },
    { moduleId: "b", source: `module b\nimport a\nexport fn fb(x: num) -> num = a.fa(x)` },
    { moduleId: "c1", source: `module c1\nimport c2\nexport fn f1(x: num) -> num = c2.f2(x)` },
    { moduleId: "c2", source: `module c2\nimport c3\nexport fn f2(x: num) -> num = c3.f3(x)` },
    { moduleId: "c3", source: `module c3\nimport c1\nexport fn f3(x: num) -> num = c1.f1(x)` },
  ]);

  for (const entry of ["self_mod", "a", "c1"]) {
    const res = check(`import ${entry}\non go() -> list<action> = []`, {
      manifest: EMPTY_MANIFEST,
      moduleResolver: resolver,
    });
    assert.equal(res.status, "invalid");
    assert.equal(res.diagnostics[0]?.code, "CYCLIC_MODULE_DEPENDENCY");
  }
});

test("7. Diamond dependency graph deduplicates checking and avoids exponential work", () => {
  const sharedSrc = `module shared\nexport type Pair = { a: num, b: num }\nexport fn sum_pair(p: Pair) -> num = p.a + p.b`;
  const leftSrc = `module left\nimport shared as s\nexport fn left_val(x: num) -> num = s.sum_pair({ a: x, b: 1 })`;
  const rightSrc = `module right\nimport shared as s\nexport fn right_val(x: num) -> num = s.sum_pair({ a: x, b: 2 })`;
  const resolver = createMemoryModuleResolver([
    { moduleId: "shared", source: sharedSrc },
    { moduleId: "left", source: leftSrc },
    { moduleId: "right", source: rightSrc },
  ]);

  const checked = check(
    `import left
import right
on go(x: num) -> { state: num, actions: list<action> } = { state: left.left_val(x) + right.right_val(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.equal(checked.moduleGraphMetrics?.uniqueModulesChecked, 4);
  assert.deepEqual(checked.moduleOrder, ["shared", "left", "right", "<main>"]);

  const res = plan(checked, "go", 10);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.state, 23);
});

test("8. Module-specific error locations and 9. Cross-module type checking", () => {
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "broken.mod",
      source: `module broken.mod
export fn bad(x: num) -> num {
  let y = "oops"
  x + y
}`,
    },
    {
      moduleId: "typed.mod",
      source: `module typed.mod
export type Vec = { x: num, y: num }
export fn mag2(v: Vec) -> num = v.x * v.x + v.y * v.y`,
    },
  ]);

  const broken = check(
    `import broken.mod as bm
on go(x: num) -> { state: num, actions: list<action> } = { state: bm.bad(x), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(broken.status, "invalid");
  assert.equal(broken.diagnostics[0]?.moduleId, "broken.mod");
  assert.equal(broken.diagnostics[0]?.span.moduleId, "broken.mod");
  assert.equal(broken.diagnostics[0]?.span.line, 4);

  const typeMismatch = check(
    `import typed.mod as tm
on go() -> { state: num, actions: list<action> } = { state: tm.mag2({ x: "bad", y: 2 }), actions: [] }`,
    { manifest: EMPTY_MANIFEST, moduleResolver: resolver }
  );
  assert.equal(typeMismatch.status, "invalid");
  assert.equal(typeMismatch.diagnostics[0]?.code, "TYPE_MISMATCH");
  assert.equal(typeMismatch.diagnostics[0]?.moduleId, "<main>");
});

test("10. Capability non-escalation and 12. Zero effects during module loading/checking", () => {
  let sideEffects = 0;
  const resolver = createMemoryModuleResolver([
    {
      moduleId: "turtle.helper",
      source: `module turtle.helper
export fn step(d: num) -> action = turtle.forward(d)`,
    },
  ]);

  const rootSrc = `import turtle.helper as th
on go(d: num) -> list<action> = [th.step(d)]`;

  // Absent from manifest -> fails check
  const unmanifested = check(rootSrc, { manifest: EMPTY_MANIFEST, moduleResolver: resolver });
  assert.equal(unmanifested.status, "invalid");
  assert.equal(unmanifested.diagnostics[0]?.code, "CAPABILITY_UNKNOWN");

  // Present in manifest -> check & plan execute 0 host effects; run() denies without grants
  const checked = check(rootSrc, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.deepEqual(
    checked.requiredCapabilities.map((c) => c.name),
    ["turtle.forward"]
  );
  const planned = plan(checked, "go", 25);
  assert.equal(planned.ok, true);
  assert.equal(sideEffects, 0);

  const deniedRun = run(
    planned,
    REFERENCE_MANIFEST,
    { allowedCapabilities: new Set(), allowedEffects: new Set(), maxActions: 10, maxPayloadBytes: 4096 },
    {
      "turtle.forward": () => {
        sideEffects++;
        return null;
      },
    }
  );
  assert.notEqual(deniedRun.status, "ok");
  assert.equal(sideEffects, 0);
});

test("11. Aggregate resource limits across module graph", () => {
  const resolver = createMemoryModuleResolver([
    { moduleId: "m3", source: `module m3\nexport fn f(x: num) -> num = x + 1` },
    { moduleId: "m2", source: `module m2\nimport m3\nexport fn f(x: num) -> num = m3.f(x) + 1` },
    { moduleId: "m1", source: `module m1\nimport m2\nexport fn f(x: num) -> num = m2.f(x) + 1` },
  ]);

  const depthFail = check(`import m1\non go(x: num) -> { state: num, actions: list<action> } = { state: m1.f(x), actions: [] }`, {
    manifest: EMPTY_MANIFEST,
    moduleResolver: resolver,
    limits: { maxModuleDepth: 2 },
  });
  assert.equal(depthFail.status, "invalid");
  assert.equal(depthFail.diagnostics[0]?.code, "MODULE_DEPTH_EXCEEDED");

  const countFail = check(`import m1\non go(x: num) -> { state: num, actions: list<action> } = { state: m1.f(x), actions: [] }`, {
    manifest: EMPTY_MANIFEST,
    moduleResolver: resolver,
    limits: { maxModules: 2 },
  });
  assert.equal(countFail.status, "invalid");
  assert.equal(countFail.diagnostics[0]?.code, "MODULE_LIMIT_EXCEEDED");

  const bytesFail = check(`import m1\non go(x: num) -> { state: num, actions: list<action> } = { state: m1.f(x), actions: [] }`, {
    manifest: EMPTY_MANIFEST,
    moduleResolver: resolver,
    limits: { maxTotalSourceBytes: 120 },
  });
  assert.equal(bytesFail.status, "invalid");
  assert.equal(bytesFail.diagnostics[0]?.code, "TOTAL_SOURCE_TOO_LARGE");

  const astFail = check(`import m1\non go(x: num) -> { state: num, actions: list<action> } = { state: m1.f(x), actions: [] }`, {
    manifest: EMPTY_MANIFEST,
    moduleResolver: resolver,
    limits: { maxTotalAstNodes: 25 },
  });
  assert.equal(astFail.status, "invalid");
  assert.equal(astFail.diagnostics[0]?.code, "TOTAL_AST_TOO_LARGE");
});

test("13. Deterministic formatting round-trip and inspect({ kind: 'modules' })", () => {
  const resolver = loadDemoResolver();
  const src = fs.readFileSync("examples/modules/cross_media_consumer.simon", "utf8");
  const parsed = parse(src);
  assert.ok(parsed.ast);
  const formatted1 = format(parsed.ast);
  const reparsed = parse(formatted1);
  assert.ok(reparsed.ast);
  const formatted2 = format(reparsed.ast);
  assert.equal(formatted1, formatted2);

  const checked1 = check(src, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  const checked2 = check(formatted1, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  const modSummary = inspect(checked1, { kind: "modules" }) as { moduleOrder: string[]; metrics: { uniqueModulesChecked: number } };
  assert.equal(modSummary.metrics.uniqueModulesChecked, 3);
  assert.deepEqual(modSummary.moduleOrder, ["geom.shapes", "music.rhythm", "<main>"]);

  const p1 = plan(checked1, "render", { count: 4, hits: 2, radius: 20, base_pitch: 60 });
  const p2 = plan(checked2, "render", { count: 4, hits: 2, radius: 20, base_pitch: 60 });
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  if (p1.ok && p2.ok) assert.deepEqual(p1.actions, p2.actions);
});

test("14. Failed and stale module edits in REPL SessionManager preserve state & zero replay", () => {
  const resolver = loadDemoResolver();
  const mgr = createSessionManager({ moduleResolver: resolver });
  const open = mgr.handle({ requestId: "o1", requestSeq: 1, operation: "open", arguments: { profile: "reference", withStdlib: false } });
  assert.equal(open.status, "ok");

  const d1 = mgr.handle({
    requestId: "d1",
    requestSeq: 2,
    sessionId: open.sessionId,
    expectedRevision: open.revision,
    operation: "define",
    arguments: { source: "import geom.shapes as g" },
  });
  assert.equal(d1.status, "ok");

  const d2 = mgr.handle({
    requestId: "d2",
    requestSeq: 3,
    sessionId: open.sessionId,
    expectedRevision: d1.revision,
    operation: "define",
    arguments: { source: "fn moved_x(x: num) -> num = g.translate({ x: x, y: 0 }, 5, 0).x" },
  });
  assert.equal(d2.status, "ok");

  // Failed edit (private symbol) must preserve d2 revision and dependency graph
  const badEdit = mgr.handle({
    requestId: "d3",
    requestSeq: 4,
    sessionId: open.sessionId,
    expectedRevision: d2.revision,
    operation: "define",
    arguments: { source: "fn bad() -> num = g.clamp_positive(1)" },
  });
  assert.equal(badEdit.status, "validation_error");
  assert.equal(badEdit.committed, false);
  assert.equal(badEdit.revision, d2.revision);
  assert.equal(badEdit.diagnostics?.[0]?.code, "PRIVATE_SYMBOL");

  // Stale revision must be rejected
  const stale = mgr.handle({
    requestId: "d4",
    requestSeq: 5,
    sessionId: open.sessionId,
    expectedRevision: d1.revision,
    operation: "define",
    arguments: { source: "fn ok2(x: num) -> num = x" },
  });
  assert.equal(stale.status, "stale_revision");

  const ev = mgr.handle({
    requestId: "e1",
    requestSeq: 6,
    sessionId: open.sessionId,
    operation: "eval",
    arguments: { expr: "moved_x(10)" },
  });
  assert.equal(ev.status, "ok");
  assert.equal(ev.value, 15);
});

test("15. CLI and REPL equivalence on native module execution", () => {
  const resolver = loadDemoResolver();
  const consumer2Src = fs.readFileSync("examples/modules/second_consumer.simon", "utf8");

  // Direct API
  const directChecked = check(consumer2Src, { manifest: REFERENCE_MANIFEST, moduleResolver: resolver });
  const directPlan = plan(directChecked, "shift", { x: 3, y: 4 });
  assert.equal(directPlan.ok, true);

  // CLI
  const cliOut = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "dist/src/cli.js",
        "plan",
        "examples/modules/second_consumer.simon",
        "--module-dir",
        "examples/modules",
        "--event",
        "shift",
        "--payload",
        '{"x":3,"y":4}',
      ],
      { encoding: "utf8" }
    )
  ) as { ok: boolean; actions: unknown[] };
  assert.equal(cliOut.ok, true);
  if (directPlan.ok) assert.deepEqual(cliOut.actions, directPlan.actions);

  // Terminal REPL
  const term = createTerminalCommandHandler({ profile: "reference", withStdlib: false, moduleResolver: resolver });
  const r1 = term.executeLine("import geom.shapes { Point, translate }");
  const r2 = term.executeLine("translate({ x: 3, y: 4 }, 10, 5)");
  assert.equal(r1?.response.status, "ok");
  assert.equal(r2?.response.status, "ok");
  assert.deepEqual(r2?.response.value, { x: 13, y: 9 });
});

test("16. Semantic library discovery, honest unknown cost, private exclusion, and validation", () => {
  const resolver = loadDemoResolver();
  const consumerChecked = check(fs.readFileSync("examples/modules/cross_media_consumer.simon", "utf8"), {
    manifest: REFERENCE_MANIFEST,
    moduleResolver: resolver,
  });
  assert.equal(consumerChecked.status, "valid");
  const geomLinked = consumerChecked.linkedModules!.get("geom.shapes")!;
  const musicLinked = consumerChecked.linkedModules!.get("music.rhythm")!;

  const eco = buildEcosystemFromSources({
    includeBuiltins: true,
    nativeModules: [geomLinked, musicLinked],
  });
  const index = createLibraryIndex(eco, {
    loadedNativeModules: ["geom.shapes"],
    manifest: REFERENCE_MANIFEST,
  });

  const mods = index.listModules({ kind: "native_simon" });
  assert.equal(mods.length, 2);
  assert.equal(mods.find((m) => m.moduleId === "geom.shapes")?.availability, "loaded");
  assert.equal(mods.find((m) => m.moduleId === "music.rhythm")?.availability, "available");

  // Private helpers must not be exposed in catalogue
  assert.equal(index.describeSymbol("geom.shapes#clamp_positive"), null);
  assert.equal(index.describeSymbol("music.rhythm#normalize_velocity"), null);

  // Exported symbols are discoverable and report unmeasured cost honestly
  const desc = index.describeSymbol("geom.shapes#translate");
  assert.ok(desc);
  assert.equal(desc.contract.cost.kind, "unmeasured");
  assert.equal(desc.contract.cost.measured, false);
  assert.ok(formatModulesCompact(mods).includes("geom.shapes@1.0"));
  assert.ok(formatSymbolCompact(desc).includes("geom.shapes#translate"));

  const hits = index.searchSymbols({ domain: "rhythm" });
  assert.ok(hits.some((h) => h.entry.symbolId === "music.rhythm#euclid_pulse"));
  assert.ok(formatSearchHitsCompact(hits).includes("music.rhythm#euclid_pulse"));

  const report = validateLibraryEcosystem(eco, { moduleResolver: resolver });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
});

test("17. Structured IR round-trip for native modules", () => {
  const resolver = loadDemoResolver();
  const geomSrc = fs.readFileSync("examples/modules/geom_shapes.simon", "utf8");
  const parsed = parse(geomSrc);
  assert.ok(parsed.ast);
  const ir = astToIr(parsed.ast);
  assert.equal(ir.module?.id, "geom.shapes");
  assert.ok(ir.exportedTypes?.includes("Point"));

  const lowered = irToAst(ir);
  assert.equal(lowered.diagnostics.length, 0, JSON.stringify(lowered.diagnostics));
  assert.ok(lowered.ast);
  const checked = checkAst(lowered.ast, geomSrc, "canonical", { manifest: EMPTY_MANIFEST, moduleResolver: resolver });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
});

test("18. F01: module depth limit is import-order invariant with memoized diamond/shared subtrees", () => {
  const resolver = createMemoryModuleResolver([
    { moduleId: "leaf", source: `module leaf\nexport fn f(x: num) -> num = x + 1` },
    { moduleId: "tail", source: `module tail\nimport leaf\nexport fn f(x: num) -> num = leaf.f(x)` },
    { moduleId: "head", source: `module head\nimport tail\nexport fn f(x: num) -> num = tail.f(x)` },
  ]);

  const tailFirst = `import tail\nimport head\non go(x: num) -> { state: num, actions: list<action> } = { state: tail.f(x) + head.f(x), actions: [] }`;
  const headFirst = `import head\nimport tail\non go(x: num) -> { state: num, actions: list<action> } = { state: tail.f(x) + head.f(x), actions: [] }`;

  const r1 = check(tailFirst, { manifest: EMPTY_MANIFEST, moduleResolver: resolver, limits: { maxModuleDepth: 2 } });
  const r2 = check(headFirst, { manifest: EMPTY_MANIFEST, moduleResolver: resolver, limits: { maxModuleDepth: 2 } });
  assert.equal(r1.status, "invalid");
  assert.equal(r2.status, "invalid");
  assert.equal(r1.diagnostics[0]?.code, "MODULE_DEPTH_EXCEEDED");
  assert.equal(r2.diagnostics[0]?.code, "MODULE_DEPTH_EXCEEDED");
  assert.ok((r1.diagnostics[0]?.suggestions?.length ?? 0) > 0);
  assert.equal(r1.moduleGraphMetrics?.maxDepthReached, 3);
  assert.equal(r2.moduleGraphMetrics?.maxDepthReached, 3);

  // When within maxModuleDepth, both orders succeed and report identical depth & memoized module count
  const ok1 = check(tailFirst, { manifest: EMPTY_MANIFEST, moduleResolver: resolver, limits: { maxModuleDepth: 3 } });
  const ok2 = check(headFirst, { manifest: EMPTY_MANIFEST, moduleResolver: resolver, limits: { maxModuleDepth: 3 } });
  assert.equal(ok1.status, "valid", JSON.stringify(ok1.diagnostics));
  assert.equal(ok2.status, "valid", JSON.stringify(ok2.diagnostics));
  assert.equal(ok1.moduleGraphMetrics?.maxDepthReached, 3);
  assert.equal(ok2.moduleGraphMetrics?.maxDepthReached, 3);
  assert.equal(ok1.moduleGraphMetrics?.uniqueModulesChecked, 4);
  assert.equal(ok2.moduleGraphMetrics?.uniqueModulesChecked, 4);

  // All 6 permutations of importing {leaf, tail, head} fail consistently at maxModuleDepth=2
  const perms = [
    ["leaf", "tail", "head"],
    ["leaf", "head", "tail"],
    ["tail", "leaf", "head"],
    ["tail", "head", "leaf"],
    ["head", "leaf", "tail"],
    ["head", "tail", "leaf"],
  ];
  for (const p of perms) {
    const src = `${p.map((m) => `import ${m}`).join("\n")}\non go(x: num) -> { state: num, actions: list<action> } = { state: head.f(x), actions: [] }`;
    const res = check(src, { manifest: EMPTY_MANIFEST, moduleResolver: resolver, limits: { maxModuleDepth: 2 } });
    assert.equal(res.status, "invalid", `Permutation ${p.join(",")} must fail maxModuleDepth=2`);
    assert.equal(res.diagnostics[0]?.code, "MODULE_DEPTH_EXCEEDED");
    assert.equal(res.moduleGraphMetrics?.maxDepthReached, 3);
  }
});

test("19. F02: REPL committed revision binds dependency closure; explicit refresh, undo/redo, export/restore", () => {
  let depSource = `module dep version "1.0"\nexport fn f(x: num) -> num = x + 1`;
  const mutableResolver = {
    resolve(id: string) {
      if (id === "dep") return { moduleId: "dep", source: depSource, version: "1.0" };
      return null;
    },
  };

  const mgr = createSessionManager({ moduleResolver: mutableResolver });
  const open = mgr.handle({ requestId: "o1", requestSeq: 1, operation: "open", arguments: { profile: "reference", withStdlib: false } });
  assert.equal(open.status, "ok");

  const d1 = mgr.handle({
    requestId: "d1",
    requestSeq: 2,
    sessionId: open.sessionId,
    expectedRevision: open.revision,
    operation: "define",
    arguments: { source: "import dep" },
  });
  assert.equal(d1.status, "ok");
  assert.equal(d1.dependencies?.length, 1);
  const revV1 = d1.revision;
  const digestV1 = d1.dependencies![0]!.sourceDigest;

  const ev1 = mgr.handle({
    requestId: "e1",
    requestSeq: 3,
    sessionId: open.sessionId,
    operation: "eval",
    arguments: { expr: "dep.f(1)" },
  });
  assert.equal(ev1.status, "ok");
  assert.equal(ev1.value, 2);

  // Mutate host resolver behind the session's back
  depSource = `module dep version "2.0"\nexport fn f(x: num) -> num = x + 100`;

  // Committed session MUST still evaluate to 2 with unchanged revision and describe v1
  const evAfterMutate = mgr.handle({
    requestId: "e2",
    requestSeq: 4,
    sessionId: open.sessionId,
    operation: "eval",
    arguments: { expr: "dep.f(1)" },
  });
  assert.equal(evAfterMutate.status, "ok");
  assert.equal(evAfterMutate.value, 2);
  assert.equal(evAfterMutate.revision, revV1);

  const descV1 = mgr.handle({
    requestId: "desc1",
    requestSeq: 5,
    sessionId: open.sessionId,
    operation: "describe",
    arguments: { symbol: "dep#f" },
  });
  assert.equal(descV1.status, "ok");
  assert.ok(descV1.discovery?.compact.includes("dep#f"));

  // Stale refresh_dependencies is rejected
  const staleRefresh = mgr.handle({
    requestId: "ref_stale",
    requestSeq: 6,
    sessionId: open.sessionId,
    expectedRevision: open.revision,
    operation: "refresh_dependencies",
  });
  assert.equal(staleRefresh.status, "stale_revision");

  // Explicit refresh_dependencies with current revision commits new revision
  const refreshOk = mgr.handle({
    requestId: "ref_ok",
    requestSeq: 7,
    sessionId: open.sessionId,
    expectedRevision: revV1,
    operation: "refresh_dependencies",
  });
  assert.equal(refreshOk.status, "ok");
  assert.equal(refreshOk.committed, true);
  assert.notEqual(refreshOk.revision, revV1);
  assert.deepEqual(refreshOk.diff, { added: [], removed: [], changed: ["dep"] });
  const revV2 = refreshOk.revision;

  const evV2 = mgr.handle({
    requestId: "e3",
    requestSeq: 8,
    sessionId: open.sessionId,
    operation: "eval",
    arguments: { expr: "dep.f(1)" },
  });
  assert.equal(evV2.status, "ok");
  assert.equal(evV2.value, 101);

  // Undo restores v1 dependency closure (returns 2); Redo restores v2 (returns 101)
  const undoRes = mgr.handle({
    requestId: "u1",
    requestSeq: 9,
    sessionId: open.sessionId,
    expectedRevision: revV2,
    operation: "undo",
  });
  assert.equal(undoRes.status, "ok");
  assert.equal(mgr.handle({ requestId: "e4", requestSeq: 10, sessionId: open.sessionId, operation: "eval", arguments: { expr: "dep.f(1)" } }).value, 2);

  const redoRes = mgr.handle({
    requestId: "r1",
    requestSeq: 11,
    sessionId: open.sessionId,
    expectedRevision: undoRes.revision,
    operation: "redo",
  });
  assert.equal(redoRes.status, "ok");
  assert.equal(mgr.handle({ requestId: "e5", requestSeq: 12, sessionId: open.sessionId, operation: "eval", arguments: { expr: "dep.f(1)" } }).value, 101);

  // Export pins digest; restoring v1-pinned definitions against v2 resolver fails MODULE_HASH_MISMATCH
  const expRes = mgr.handle({ requestId: "exp1", requestSeq: 13, sessionId: open.sessionId, operation: "export" });
  assert.equal(expRes.status, "ok");
  assert.ok(expRes.exportedSource?.includes("@"));

  const v1PinnedRestore = mgr.handle({
    requestId: "rest_bad",
    requestSeq: 14,
    sessionId: open.sessionId,
    expectedRevision: redoRes.revision,
    operation: "restore",
    arguments: { definitions: [{ source: `import dep @ "${digestV1}"` }] },
  });
  assert.equal(v1PinnedRestore.status, "validation_error");
  assert.equal(v1PinnedRestore.diagnostics?.[0]?.code, "MODULE_HASH_MISMATCH");

  // Failed refresh_dependencies preserves committed revision & closure
  depSource = `module dep\nexport fn broken(x: num) -> num = x + "bad"`;
  const refreshFail = mgr.handle({
    requestId: "ref_fail",
    requestSeq: 15,
    sessionId: open.sessionId,
    expectedRevision: redoRes.revision,
    operation: "refresh_dependencies",
  });
  assert.equal(refreshFail.status, "validation_error");
  assert.equal(refreshFail.committed, false);
  assert.equal(refreshFail.revision, redoRes.revision);
  assert.equal(mgr.handle({ requestId: "e6", requestSeq: 16, sessionId: open.sessionId, operation: "eval", arguments: { expr: "dep.f(1)" } }).value, 101);
});

test("20. F03: 26-module diamond graph deduplicates capability provenance to 1 entry and stays deterministic", () => {
  const mods: { moduleId: string; source: string }[] = [
    { moduleId: "d0", source: `module d0\nexport fn act() -> action = turtle.forward(10)` },
  ];
  for (let i = 1; i <= 12; i++) {
    const prev = `d${i - 1}`;
    mods.push({ moduleId: `a${i}`, source: `module a${i}\nimport ${prev}\nexport fn act() -> action = ${prev}.act()` });
    mods.push({ moduleId: `b${i}`, source: `module b${i}\nimport ${prev}\nexport fn act() -> action = ${prev}.act()` });
    mods.push({
      moduleId: `d${i}`,
      source: `module d${i}\nimport a${i}\nimport b${i}\nexport fn act() -> action = a${i}.act()`,
    });
  }
  // 1 (d0) + 12*3 = 37 modules; slice to 25 deps + root = 26 modules (8 diamond layers: 1 + 8*3 = 25)
  const mods25 = mods.slice(0, 25);
  const resolver = createMemoryModuleResolver(mods25);
  const checked = check(
    `import d8\non go() -> list<action> = [d8.act()]`,
    { manifest: REFERENCE_MANIFEST, moduleResolver: resolver, limits: { maxModuleDepth: 32, maxModules: 32 } }
  );
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  assert.equal(checked.moduleGraphMetrics?.uniqueModulesChecked, 26);
  assert.equal(checked.requiredCapabilities.length, 1);
  assert.equal(checked.requiredCapabilities[0]?.name, "turtle.forward");
  assert.equal(checked.requiredCapabilities[0]?.spans.length, 1);
  assert.equal(checked.requiredCapabilities[0]?.spans[0]?.moduleId, "d0");
});

test("21. Boundary guards: pre-hash SOURCE_TOO_LARGE, CLI oversized guard, and AI-first diagnostics", () => {
  const huge = "x".repeat(50_000);
  const rootHuge = check(huge, { manifest: EMPTY_MANIFEST, limits: { maxSourceBytes: 1024 } });
  assert.equal(rootHuge.status, "invalid");
  assert.equal(rootHuge.revision, "sha256:oversized");
  assert.equal(rootHuge.diagnostics[0]?.code, "SOURCE_TOO_LARGE");
  assert.ok((rootHuge.diagnostics[0]?.suggestions?.length ?? 0) > 0);

  const resolverHuge = createMemoryModuleResolver([{ moduleId: "huge.mod", source: huge }]);
  const depHuge = check(`import huge.mod\non go() -> list<action> = []`, {
    manifest: EMPTY_MANIFEST,
    moduleResolver: resolverHuge,
    limits: { maxSourceBytes: 1024 },
  });
  assert.equal(depHuge.status, "invalid");
  assert.equal(depHuge.diagnostics[0]?.code, "SOURCE_TOO_LARGE");
  assert.ok((depHuge.diagnostics[0]?.suggestions?.length ?? 0) > 0);

  // CLI oversized file guard (write temp file > 32KB, verify CLI rejects cleanly with SOURCE_TOO_LARGE)
  const tmpFile = "dist/oversized_probe.simon";
  fs.writeFileSync(tmpFile, "// " + "a".repeat(40_000), "utf8");
  try {
    let failed = false;
    try {
      execFileSync(process.execPath, ["dist/src/cli.js", "check", tmpFile], { encoding: "utf8" });
    } catch (err: unknown) {
      failed = true;
      const e = err as { stdout?: string };
      const parsedOut = JSON.parse(e.stdout ?? "{}") as { status: string; diagnostics: { code: string }[] };
      assert.equal(parsedOut.status, "invalid");
      assert.equal(parsedOut.diagnostics[0]?.code, "SOURCE_TOO_LARGE");
    }
    assert.equal(failed, true);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
