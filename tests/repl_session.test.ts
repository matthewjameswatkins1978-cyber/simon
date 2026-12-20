import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createExhibitHost, REFERENCE_MANIFEST } from "../src/host/index.js";
import { createDefaultEcosystem, createLibraryIndex, formatModulesCompact, formatSearchHitsCompact, formatSymbolCompact } from "../src/library/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { createDefaultPresentationRegistry, createSessionManager, resolvePresentation } from "../src/repl/index.js";
import { runTerminalCommands } from "../src/repl/terminal.js";
import { handleReplWorkerRequest } from "../exhibit/repl-worker.js";

test("REPL session semantics: independent sessions, CRUD, stale revisions, undo/redo, reset, close", () => {
  const mgr = createSessionManager();
  const o1 = mgr.handle({ requestId: "1", operation: "open" });
  const o2 = mgr.handle({ requestId: "2", operation: "open" });
  assert.equal(o1.status, "ok");
  assert.equal(o2.status, "ok");
  assert.notEqual(o1.sessionId, o2.sessionId);
  assert.equal(mgr.getSessionCount(), 2);

  // Define, reference earlier definition, evaluate
  const d1 = mgr.handle({ requestId: "3", sessionId: o1.sessionId, expectedRevision: o1.revision, operation: "define", arguments: { source: "let base = 10" } });
  assert.equal(d1.status, "ok");
  assert.equal(d1.committed, true);

  // fn-to-fn reference and let-binding in eval both work cleanly
  const d3 = mgr.handle({ requestId: "5", sessionId: o1.sessionId, expectedRevision: d1.revision, operation: "define", arguments: { source: "fn inc(x: num) -> num = x + 1" } });
  assert.equal(d3.status, "ok");
  const d4 = mgr.handle({ requestId: "6", sessionId: o1.sessionId, expectedRevision: d3.revision, operation: "define", arguments: { source: "fn inc2(x: num) -> num = inc(inc(x))" } });
  assert.equal(d4.status, "ok");

  const ev1 = mgr.handle({ requestId: "7", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "inc2(base)" } });
  assert.equal(ev1.status, "ok");
  assert.equal(ev1.value, 12);
  assert.equal(ev1.typeString, "num");

  // Session 2 is isolated
  const ev2 = mgr.handle({ requestId: "8", sessionId: o2.sessionId, operation: "eval", arguments: { expr: "inc2(1)" } });
  assert.equal(ev2.status, "validation_error");

  // Reject duplicate definition
  const dup = mgr.handle({ requestId: "9", sessionId: o1.sessionId, expectedRevision: d4.revision, operation: "define", arguments: { source: "fn inc(x: num) -> num = x + 2" } });
  assert.equal(dup.status, "validation_error");
  assert.equal(dup.error?.code, "DUPLICATE_DEFINITION");

  // Replace definition
  const rep = mgr.handle({ requestId: "10", sessionId: o1.sessionId, expectedRevision: d4.revision, operation: "replace", arguments: { source: "fn inc(x: num) -> num = x + 10" } });
  assert.equal(rep.status, "ok");
  const ev3 = mgr.handle({ requestId: "11", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "inc2(base)" } });
  assert.equal(ev3.value, 30);

  // Reject stale revision & preserve previous valid revision on invalid edit
  const stale = mgr.handle({
    requestId: "12",
    sessionId: o1.sessionId,
    expectedRevision: "sha256:stale",
    operation: "define",
    arguments: { source: "let z = 1" },
  });
  assert.equal(stale.status, "stale_revision");

  const badDef = mgr.handle({
    requestId: "13",
    sessionId: o1.sessionId,
    expectedRevision: rep.revision,
    operation: "define",
    arguments: { source: "fn broken() -> num = 1 @ 0/4r" },
  });
  assert.equal(badDef.status, "validation_error");
  assert.equal(badDef.committed, false);
  assert.equal(badDef.revision, rep.revision);

  // Undo / redo and divergent edit truncating redo
  const u1 = mgr.handle({ requestId: "14", sessionId: o1.sessionId, expectedRevision: rep.revision, operation: "undo" });
  assert.equal(u1.status, "ok");
  assert.equal(u1.canRedo, true);
  assert.equal(mgr.handle({ requestId: "15", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "inc2(base)" } }).value, 12);

  const r1 = mgr.handle({ requestId: "16", sessionId: o1.sessionId, expectedRevision: u1.revision, operation: "redo" });
  assert.equal(r1.status, "ok");
  assert.equal(mgr.handle({ requestId: "17", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "inc2(base)" } }).value, 30);

  const u2 = mgr.handle({ requestId: "18", sessionId: o1.sessionId, expectedRevision: r1.revision, operation: "undo" });
  const div = mgr.handle({ requestId: "19", sessionId: o1.sessionId, expectedRevision: u2.revision, operation: "define", arguments: { source: "let y = 5" } });
  assert.equal(div.canRedo, false);

  // Delete removes binding cleanly
  const del = mgr.handle({ requestId: "20", sessionId: o1.sessionId, expectedRevision: div.revision, operation: "delete", arguments: { name: "y" } });
  assert.equal(del.status, "ok");
  assert.equal(mgr.handle({ requestId: "21", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "y" } }).status, "validation_error");

  // Reset & Close
  const rst = mgr.handle({ requestId: "22", sessionId: o1.sessionId, expectedRevision: del.revision, operation: "reset" });
  assert.equal(rst.status, "ok");
  assert.equal(rst.definitions?.length, 0);
  const cls = mgr.handle({ requestId: "23", sessionId: o1.sessionId, operation: "close" });
  assert.equal(cls.status, "ok");
  assert.equal(mgr.hasSession(o1.sessionId), false);
});

test("REPL reproducibility: exported source checks & plans identically via ordinary Simon", () => {
  const mgr = createSessionManager();
  const o = mgr.handle({ requestId: "1", operation: "open" });
  const sid = o.sessionId;
  const d1 = mgr.handle({ requestId: "2", sessionId: sid, expectedRevision: o.revision, operation: "define", arguments: { source: "fn sq(x: num) -> num = x * x" } });
  mgr.handle({ requestId: "3", sessionId: sid, expectedRevision: d1.revision, operation: "define", arguments: { source: "on go() -> { state: num, actions: list<action> } = { state: sq(7), actions: [] }" } });

  const exp = mgr.handle({ requestId: "4", sessionId: sid, operation: "export" });
  assert.equal(exp.status, "ok");
  assert.ok(exp.exportedSource);

  const c = check(exp.exportedSource!, { manifest: REFERENCE_MANIFEST, libraries: ALL_STD_LIBRARIES });
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "go", null, null);
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.state, 49);

  const pSession = mgr.handle({ requestId: "5", sessionId: sid, operation: "plan", arguments: { event: "go" } });
  assert.equal(pSession.status, "ok");
  assert.equal(pSession.value, 49);
});

test("REPL effects: pure eval/check/undo execute zero host effects; host failure separate from commit", () => {
  const executed: string[] = [];
  const mgr = createSessionManager({
    grants: {
      allowedCapabilities: new Set(["turtle.forward"]),
      allowedEffects: new Set(["graphics"]),
      maxActions: 10,
      maxPayloadBytes: 4096,
    },
    executors: {
      "turtle.forward": (args) => {
        executed.push(`fwd:${args[0]}`);
        throw new Error("simulated hardware failure");
      },
    },
  });
  const o = mgr.handle({ requestId: "1", operation: "open" });
  const sid = o.sessionId;
  const def = mgr.handle({
    requestId: "2",
    sessionId: sid,
    expectedRevision: o.revision,
    operation: "define",
    arguments: { source: "on draw() -> list<action> = [turtle.forward(25)]" },
  });
  assert.equal(def.status, "ok");
  assert.equal(executed.length, 0);

  // Planning without execute=true emits actions without executing
  const planned = mgr.handle({ requestId: "3", sessionId: sid, operation: "plan", arguments: { event: "draw" } });
  assert.equal(planned.status, "ok");
  assert.equal(planned.actions?.length, 1);
  assert.equal(executed.length, 0);

  // Executing failing host action reports host_effect_error while source revision stays committed
  const runFail = mgr.handle({ requestId: "4", sessionId: sid, expectedRevision: def.revision, operation: "plan", arguments: { event: "draw", execute: true } });
  assert.equal(runFail.status, "host_effect_error");
  assert.equal(runFail.revision, def.revision);
  assert.equal(executed.length, 1);

  // Undo does NOT replay effects
  mgr.handle({ requestId: "5", sessionId: sid, expectedRevision: def.revision, operation: "undo" });
  assert.equal(executed.length, 1);
});

test("REPL resource & concurrency safety: bounds, interruption, and repeated-edit memory stability", () => {
  const mgr = createSessionManager({
    limits: { maxSourceBytes: 512, maxHistory: 5, maxRetainedResultBytes: 256 },
  });
  const o = mgr.handle({ requestId: "1", operation: "open" });
  const sid = o.sessionId;
  let curRev = o.revision;

  // Oversized source rejected before parsing
  const tooBig = mgr.handle({ requestId: "2", sessionId: sid, expectedRevision: curRev, operation: "define", arguments: { source: `let s = "${"a".repeat(600)}"` } });
  assert.equal(tooBig.status, "resource_exhausted");
  assert.equal(tooBig.error?.code, "SOURCE_TOO_LARGE");

  // Excessive retained result rejected
  const bigRes = mgr.handle({ requestId: "3", sessionId: sid, operation: "eval", arguments: { expr: "0..200" } });
  assert.equal(bigRes.status, "resource_exhausted");
  assert.equal(bigRes.error?.code, "RESULT_TOO_LARGE");

  // Fuel exhaustion
  const fuelBad = mgr.handle({ requestId: "4", sessionId: sid, operation: "eval", arguments: { expr: "0..2001" } });
  assert.equal(fuelBad.status, "resource_exhausted");

  // Interrupt & late cancelled request rejected
  mgr.handle({ requestId: "5", sessionId: sid, operation: "interrupt", arguments: { targetRequestId: "late-1" } });
  const late = mgr.handle({ requestId: "late-1", sessionId: sid, expectedRevision: curRev, operation: "define", arguments: { source: "let stale = 1" } });
  assert.equal(late.status, "cancelled");

  // Repeated editing (100 iterations) stays bounded by maxHistory=5
  for (let i = 0; i < 100; i++) {
    const op = i === 0 ? "define" : "replace";
    const r = mgr.handle({ requestId: `loop-${i}`, sessionId: sid, expectedRevision: curRev, operation: op, arguments: { source: `fn f() -> num = ${i}` } });
    assert.equal(r.status, "ok");
    curRev = r.revision;
  }
  let undoCount = 0;
  while (true) {
    const u = mgr.handle({ requestId: `u-${undoCount}`, sessionId: sid, expectedRevision: curRev, operation: "undo" });
    if (u.status !== "ok") break;
    curRev = u.revision;
    undoCount++;
  }
  assert.ok(undoCount <= 4, `History exceeded maxHistory=5 (undid ${undoCount} times)`);
});

test("REPL presentation contracts: tagged values, ordinary record safety, and capability restriction", () => {
  const reg = createDefaultPresentationRegistry();
  const noGrants = { allowedCapabilities: new Set<string>(), allowedEffects: new Set<string>(), maxActions: 10, maxPayloadBytes: 4096 };
  const gfxGrants = { allowedCapabilities: new Set(["gfx.segment"]), allowedEffects: new Set(["graphics"]), maxActions: 10, maxPayloadBytes: 4096 };

  // Ordinary untagged record resembling scene/music stays 'record', NEVER 'scene'
  const ordinary = resolvePresentation({ background: "#111318", elements: [] }, undefined, reg, gfxGrants);
  assert.equal(ordinary.role, "record");
  assert.equal(ordinary.mechanisms.includes("svg_dom"), false);

  // Explicitly tagged scene validated & capability-gated
  const validScene = { kind: "scene", background: "#111318", elements: [{ type: "circle", cx: 10, cy: 10, r: 5 }] };
  const restricted = resolvePresentation(validScene, undefined, reg, noGrants);
  assert.equal(restricted.role, "scene");
  assert.equal(restricted.valid, true);
  assert.equal(restricted.renderPermitted, false);
  assert.deepEqual(restricted.mechanisms, ["text"]);

  const permitted = resolvePresentation(validScene, undefined, reg, gfxGrants);
  assert.equal(permitted.renderPermitted, true);
  assert.ok(permitted.mechanisms.includes("svg_dom"));

  // Invalid tagged scene rejected fail-closed
  const invalidScene = resolvePresentation({ kind: "scene", background: 'bad"color', elements: [] }, undefined, reg, gfxGrants);
  assert.equal(invalidScene.valid, false);
  assert.equal(invalidScene.renderPermitted, false);
});

test("REPL semantic discovery: compact vs full agreement, restricted authority, diagnostic revision", () => {
  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco, {
    loadedLibraries: ALL_STD_LIBRARIES,
    manifest: REFERENCE_MANIFEST,
    grants: { allowedCapabilities: new Set(), allowedEffects: new Set(), maxActions: 10, maxPayloadBytes: 4096 },
  });

  const mods = idx.listModules();
  const modsCompact = formatModulesCompact(mods);
  assert.ok(modsCompact.includes("std.pattern@1"));
  assert.ok(modsCompact.includes("cap.reference@1"));
  assert.ok(modsCompact.length < JSON.stringify(mods).length);

  const hits = idx.searchSymbols({ text: "turtle", limit: 4 });
  const hitsCompact = formatSearchHitsCompact(hits);
  assert.ok(hitsCompact.includes("restricted"));

  const desc = idx.describeSymbol("std.pattern#pattern.euclid")!;
  const descCompact = formatSymbolCompact(desc);
  assert.ok(descCompact.includes("mechanically_derived"));
  assert.ok(descCompact.length < JSON.stringify(desc).length);

  const bad = check("fn f() -> num = 1 @ 0/4r", { manifest: REFERENCE_MANIFEST });
  const guid = idx.diagnoseWithContract(bad.diagnostics[0]!, "hold", bad.revision);
  assert.equal(guid.revision, bad.revision);
});

test("REPL human & AI equivalence: Terminal REPL, Browser Worker, and Programmatic API match", () => {
  const script = [
    "fn scale_hit(x: num) -> num = x * 10",
    "0..4 |> map(scale_hit)",
    ":export",
  ];

  // 1. Terminal REPL
  const termOut = runTerminalCommands(script, { withStdlib: true });
  assert.equal(termOut.length, 3);
  const termEval = termOut[1]!.response;
  const termExport = termOut[2]!.response;

  // 2. Browser Worker boundary
  const wOpen = handleReplWorkerRequest({ requestId: "w1", operation: "open", arguments: { profile: "reference", withStdlib: true } });
  const wDef = handleReplWorkerRequest({ requestId: "w2", sessionId: wOpen.sessionId, expectedRevision: wOpen.revision, operation: "define", arguments: { source: script[0]! } });
  const wEval = handleReplWorkerRequest({ requestId: "w3", sessionId: wOpen.sessionId, operation: "eval", arguments: { expr: script[1]! } });
  const wExp = handleReplWorkerRequest({ requestId: "w4", sessionId: wOpen.sessionId, operation: "export" });

  // 3. Direct Programmatic Session API
  const mgr = createSessionManager();
  const aOpen = mgr.handle({ requestId: "a1", operation: "open", arguments: { profile: "reference", withStdlib: true } });
  const aDef = mgr.handle({ requestId: "a2", sessionId: aOpen.sessionId, expectedRevision: aOpen.revision, operation: "define", arguments: { source: script[0]! } });
  const aEval = mgr.handle({ requestId: "a3", sessionId: aOpen.sessionId, operation: "eval", arguments: { expr: script[1]! } });
  const aExp = mgr.handle({ requestId: "a4", sessionId: aOpen.sessionId, operation: "export" });

  assert.equal(wDef.generation, aDef.generation);
  assert.equal(wDef.contentHash, aDef.contentHash);
  assert.notEqual(wDef.incarnationId, aDef.incarnationId);
  assert.equal(termEval.generation, aEval.generation);
  assert.equal(termEval.contentHash, aEval.contentHash);
  assert.deepEqual(termEval.value, [0, 10, 20, 30]);
  assert.deepEqual(wEval.value, aEval.value);
  assert.deepEqual(termEval.value, aEval.value);
  assert.equal(termExport.exportedSource, aExp.exportedSource);
  assert.equal(wExp.exportedSource, aExp.exportedSource);
});

test("REPL purity: src/repl/(presentation|protocol|session|index).ts have zero node:* or eval", () => {
  for (const file of ["presentation.ts", "protocol.ts", "session.ts", "index.ts"]) {
    const content = fs.readFileSync(path.join("src", "repl", file), "utf8");
    assert.equal(/\bfrom\s+["']node:/.test(content), false, `${file} must not import node:*`);
    assert.equal(/\beval\s*\(|\bnew\s+Function\b/.test(content), false, `${file} must not use eval/Function`);
  }
});
