// Round 5 adversarial portable fixtures for transactional REPL/session semantics.
// Fixtures are plain data (JSON-serializable) with symbolic revision/export placeholders;
// they run against the independent reference state machine now and can be adapted to a
// future SIMON-REPL implementation via fixtures/ADAPTER-CONTRACT.md.

import { sha256Text } from "./session-model.mjs";

const INSERT = (src, text) => ({ start: src.length, end: src.length, text });
const REPLACE_ALL = (src, text) => ({ start: 0, end: src.length, text });
const DELETE_RANGE = (start, end) => ({ start, end });

const SRC_UI1 = 'on go() -> list<action> { [ui.text("slot", "hi")] }';
const SRC_UI2 = 'on go() -> list<action> { [ui.text("slot", "a"), ui.text("slot", "b")] }';
const SRC_UI2_ALT = 'on go() -> list<action> { [ui.text("slot", "x"), ui.text("slot", "y")] }';
const SRC_TURTLE = 'on go() -> list<action> { [turtle.turn(90)] }';
const SRC_TWO_FNS = "fn a() -> num { 1 }\nfn b() -> num { 2 }";
const SRC_INVALID = "fn f() -> num { 1 + true }";
const SRC_INCOMPLETE = "fn f() -> num { ?h }";
const SRC_COMMENT = SRC_UI1 + "\n// alternate history path";
const GRANTS_UI = { allowedCapabilities: ["ui.text", "ui.badge"], allowedEffects: ["ui"], maxActions: 10, maxPayloadBytes: 4096 };
const GRANTS_UI_BADGE_ONLY = { allowedCapabilities: ["ui.badge"], allowedEffects: ["ui"], maxActions: 10, maxPayloadBytes: 4096 };
const GRANTS_UI_WRONG_EFFECT = { allowedCapabilities: ["ui.text"], allowedEffects: ["graphics"], maxActions: 10, maxPayloadBytes: 4096 };

let fixtureCount = 0;
function fx(def) {
  fixtureCount += 1;
  return { id: def.id, feature: def.feature, description: def.description, config: def.config, steps: def.steps, finalExpect: def.finalExpect ?? {} };
}

export function buildSessionFixtures() {
  const F = [];
  const baseConfig = (extra = {}) => ({ initialSource: "", grants: GRANTS_UI, maxSourceChars: 4096, maxHistoryEntries: 32, maxHistoryBytes: 65536, ...extra });

  // 1. Revisions and edits
  F.push(fx({
    id: "r5-edit-valid-and-revision-change",
    feature: "revisions",
    description: "Valid edit commits atomically, advances revision/content hash, clears redo and records history.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureRevision: "r1", expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, revisionChanged: true, effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 1, redoDepth: 0, totalEntries: 1, withinLimits: true } } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// note" }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 + "\n// note", revisionChanged: true, effectsAdded: 0, history: { undoDepth: 2, redoDepth: 0 } } },
    ],
    finalExpect: { effectsTotal: 0, pendingCount: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-stale-edit-rejected-and-idempotent",
    feature: "stale_requests",
    description: "Request against an older revision fails with STALE_REVISION, mutates nothing, and duplicate returns cached failure.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureRevision: "r1", expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// second" }, expect: { ok: true, status: "committed", revisionChanged: true } },
      { id: "s3", request: { requestId: "stale1", kind: "edit", expectedRevision: "$saved:r1", start: 0, end: 0, text: "// stale" }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", duplicate: false, revisionChanged: false, sourceChanged: false, effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 2, redoDepth: 0 } } },
      { id: "s4", request: { requestId: "stale1", kind: "edit", expectedRevision: "$saved:r1", start: 0, end: 0, text: "// stale" }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", duplicate: true, revisionChanged: false, sourceChanged: false, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// second", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-missing-revision-rejected",
    feature: "revisions",
    description: "Mutating request without expectedRevision is rejected MISSING_REVISION.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "m1", kind: "edit", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: false, status: "rejected", code: "MISSING_REVISION", revisionChanged: false, effectsAdded: 0 } },
    ],
  }));

  F.push(fx({
    id: "r5-failed-edit-rolls-back-no-history",
    feature: "failed_edits",
    description: "Failed type check does not mutate source, revision, history, pending or effects; corrected edit then succeeds with same expected revision.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "bad1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_INVALID }, expect: { ok: false, status: "rejected", code: "CHECK_FAILED", diagnosticContains: ["TYPE_MISMATCH"], revisionChanged: false, sourceChanged: false, effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 0, redoDepth: 0 } } },
      { id: "s2", request: { requestId: "bad1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_INVALID }, expect: { ok: false, status: "rejected", code: "CHECK_FAILED", duplicate: true, revisionChanged: false, sourceChanged: false } },
      { id: "s3", request: { requestId: "good1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, revisionChanged: true, history: { undoDepth: 1, redoDepth: 0 } } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-incomplete-source-rejected",
    feature: "failed_edits",
    description: "Typed-hole incomplete source is rejected transactionally with CHECK_INCOMPLETE; no mutation.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "inc1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_INCOMPLETE }, expect: { ok: false, status: "rejected", code: "CHECK_INCOMPLETE", revisionChanged: false, sourceChanged: false, effectsAdded: 0, history: { undoDepth: 0, redoDepth: 0 } } },
    ],
  }));

  F.push(fx({
    id: "r5-source-too-large-and-invalid-range",
    feature: "failed_edits",
    description: "Size and range bounds reject transactionally; no revision/history/effects change.",
    config: baseConfig({ maxSourceChars: 60 }),
    steps: [
      { id: "s1", request: { requestId: "big1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: "a".repeat(61) }, expect: { ok: false, status: "rejected", code: "SOURCE_TOO_LARGE", revisionChanged: false, effectsAdded: 0, history: { undoDepth: 0 } } },
      { id: "s2", request: { requestId: "rng1", kind: "edit", expectedRevision: "$current", start: 5, end: 2, text: "x" }, expect: { ok: false, status: "rejected", code: "INVALID_RANGE", revisionChanged: false, effectsAdded: 0, history: { undoDepth: 0 } } },
      { id: "s3", request: { requestId: "rng2", kind: "edit", expectedRevision: "$current", start: 0, end: 99, text: "x" }, expect: { ok: false, status: "rejected", code: "INVALID_RANGE", revisionChanged: false } },
    ],
  }));

  // 2. Deletion
  F.push(fx({
    id: "r5-delete-range-undo-redo",
    feature: "deletion",
    description: "Range deletion commits a new valid document; undo restores deleted text; redo re-deletes without effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "d0", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_TWO_FNS }, expect: { ok: true, status: "committed", sourceEquals: SRC_TWO_FNS } },
      { id: "s2", request: { requestId: "d1", kind: "delete", expectedRevision: "$current", ...DELETE_RANGE(SRC_TWO_FNS.indexOf("fn b"), SRC_TWO_FNS.length) }, expect: { ok: true, status: "committed", sourceEquals: "fn a() -> num { 1 }\n", revisionChanged: true, effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 2 } } },
      { id: "s3", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_TWO_FNS, revisionChanged: true, effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 1, redoDepth: 1 } } },
      { id: "s4", request: { requestId: "r1", kind: "redo", expectedRevision: "$current" }, expect: { ok: true, status: "redone", sourceEquals: "fn a() -> num { 1 }\n", revisionChanged: true, effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 2, redoDepth: 0 } } },
      { id: "s5", request: { requestId: "d2", kind: "delete", expectedRevision: "$current", start: 0, end: "fn a() -> num { 1 }\n".length }, expect: { ok: true, status: "committed", sourceEquals: "", revisionChanged: true, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: "", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-delete-invalid-result-rejected",
    feature: "deletion",
    description: "Deletion that would produce invalid source is rejected with no mutation/history.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "d0", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "d1", kind: "delete", expectedRevision: "$current", start: SRC_UI1.lastIndexOf("}"), end: SRC_UI1.lastIndexOf("}") + 1 }, expect: { ok: false, status: "rejected", code: "CHECK_FAILED", sourceEquals: SRC_UI1, revisionChanged: false, history: { undoDepth: 1 }, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-delete-stale-and-duplicate",
    feature: "deletion",
    description: "Stale delete rejected; duplicate delete returns cached outcome and does not delete second range.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "d0", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_TWO_FNS }, captureRevision: "r1", expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "d1", kind: "delete", expectedRevision: "$current", start: SRC_TWO_FNS.length - 1, end: SRC_TWO_FNS.length - 1 }, expect: { ok: true, status: "committed", sourceEquals: SRC_TWO_FNS, revisionChanged: true } },
      { id: "s3", request: { requestId: "d2", kind: "delete", expectedRevision: "$saved:r1", start: 0, end: 1 }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", revisionChanged: false } },
      { id: "s4", request: { requestId: "d1", kind: "delete", expectedRevision: "$current", start: SRC_TWO_FNS.length - 1, end: SRC_TWO_FNS.length - 1 }, expect: { ok: false, status: "rejected", code: "REQUEST_ID_CONFLICT", duplicate: false, revisionChanged: false } },
    ],
    finalExpect: { sourceEquals: SRC_TWO_FNS, authorityUnchanged: true },
  }));

  // 3. Undo / redo branching
  F.push(fx({
    id: "r5-undo-redo-linear-and-empty-errors",
    feature: "undo_redo_branching",
    description: "Undo/redo walk linear history, change revision each time, and empty stack errors do not mutate.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// B" }, expect: { ok: true, status: "committed" } },
      { id: "s3", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_UI1, revisionChanged: true, effectsAdded: 0, history: { undoDepth: 1, redoDepth: 1 } } },
      { id: "s4", request: { requestId: "u2", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: "", revisionChanged: true, history: { undoDepth: 0, redoDepth: 2 } } },
      { id: "s5", request: { requestId: "u3", kind: "undo", expectedRevision: "$current" }, expect: { ok: false, status: "rejected", code: "NOTHING_TO_UNDO", revisionChanged: false, sourceChanged: false, effectsAdded: 0 } },
      { id: "s6", request: { requestId: "r1", kind: "redo", expectedRevision: "$current" }, expect: { ok: true, status: "redone", sourceEquals: SRC_UI1, revisionChanged: true, history: { undoDepth: 1, redoDepth: 1, totalEntries: 2 } } },
      { id: "s7", request: { requestId: "r2", kind: "redo", expectedRevision: "$current" }, expect: { ok: true, status: "redone", sourceEquals: SRC_UI1 + "\n// B", revisionChanged: true, history: { undoDepth: 2, redoDepth: 0 } } },
      { id: "s8", request: { requestId: "r3", kind: "redo", expectedRevision: "$current" }, expect: { ok: false, status: "rejected", code: "NOTHING_TO_REDO", revisionChanged: false, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// B", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-undo-branch-discards-redo",
    feature: "undo_redo_branching",
    description: "New commit after undo creates a branch and discards redo branch; old redo cannot be replayed.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// oldB" }, expect: { ok: true, status: "committed" } },
      { id: "s3", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_UI1, history: { redoDepth: 1 } } },
      { id: "s4", request: { requestId: "e3", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// newC" }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 + "\n// newC", history: { undoDepth: 2, redoDepth: 0 } } },
      { id: "s5", request: { requestId: "r1", kind: "redo", expectedRevision: "$current" }, expect: { ok: false, status: "rejected", code: "NOTHING_TO_REDO", sourceChanged: false, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// newC", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-undo-redo-aba-stale-rejected",
    feature: "stale_requests",
    description: "Revision token does not return to old value after undo/redo (ABA guarded); stale old revision rejected even when source matches.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureRevision: "rA", expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: "", revisionChanged: true } },
      { id: "s3", request: { requestId: "r1", kind: "redo", expectedRevision: "$current" }, captureRevision: "rAfterRedo", expect: { ok: true, status: "redone", sourceEquals: SRC_UI1, revisionChanged: true } },
      { id: "s4", request: { requestId: "staleA", kind: "edit", expectedRevision: "$saved:rA", start: 0, end: 0, text: "// stale-aba" }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", revisionChanged: false, sourceChanged: false } },
      { id: "s5", request: { requestId: "live", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// ok" }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 + "\n// ok" } },
      { id: "s6", request: { requestId: "staleB", kind: "edit", expectedRevision: "$saved:rAfterRedo", start: 0, end: 0, text: "// stale-redo" }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", revisionChanged: false, sourceChanged: false } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// ok", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-duplicate-undo-redo-no-double-step",
    feature: "undo_redo_branching",
    description: "Duplicate undo/redo request IDs return cached result and do not move history twice.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// B" }, captureRevision: "rB", expect: { ok: true, status: "committed" } },
      { id: "s3", request: { requestId: "undo-once", kind: "undo", expectedRevision: "$saved:rB" }, captureRevision: "rBeforeRedo", expect: { ok: true, status: "undone", sourceEquals: SRC_UI1, history: { undoDepth: 1, redoDepth: 1 } } },
      { id: "s4", request: { requestId: "undo-once", kind: "undo", expectedRevision: "$saved:rB" }, expect: { ok: true, status: "undone", duplicate: true, sourceEquals: SRC_UI1, history: { undoDepth: 1, redoDepth: 1 } } },
      { id: "s5", request: { requestId: "redo-once", kind: "redo", expectedRevision: "$saved:rBeforeRedo" }, expect: { ok: true, status: "redone", sourceEquals: SRC_UI1 + "\n// B", history: { undoDepth: 2, redoDepth: 0 } } },
      { id: "s6", request: { requestId: "redo-once", kind: "redo", expectedRevision: "$saved:rBeforeRedo" }, expect: { ok: true, status: "redone", duplicate: true, sourceEquals: SRC_UI1 + "\n// B", history: { undoDepth: 2, redoDepth: 0 } } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// B", effectsTotal: 0, authorityUnchanged: true },
  }));

  // 4. Bounded history
  F.push(fx({
    id: "r5-history-max-entries",
    feature: "bounded_history",
    description: "maxHistoryEntries evicts oldest undo entries deterministically; current document remains reachable; undo stops after retained entries.",
    config: baseConfig({ maxHistoryEntries: 2, maxHistoryBytes: 65536 }),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", history: { undoDepth: 1, totalEntries: 1, withinLimits: true } } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// A" }, expect: { ok: true, status: "committed", history: { undoDepth: 2, totalEntries: 2, withinLimits: true } } },
      { id: "s3", request: { requestId: "e3", kind: "edit", expectedRevision: "$current", ...REPLACE_ALL(SRC_UI1 + "\n// A", SRC_UI1 + "\n// B") }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 + "\n// B", history: { undoDepth: 2, totalEntries: 2, withinLimits: true } } },
      { id: "s4", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_UI1 + "\n// A", history: { undoDepth: 1, redoDepth: 1, totalEntries: 2, withinLimits: true } } },
      { id: "s5", request: { requestId: "u2", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_UI1, history: { undoDepth: 0, redoDepth: 2, totalEntries: 2, withinLimits: true } } },
      { id: "s6", request: { requestId: "u3", kind: "undo", expectedRevision: "$current" }, expect: { ok: false, status: "rejected", code: "NOTHING_TO_UNDO", history: { totalEntries: 2, withinLimits: true } } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-history-max-bytes",
    feature: "bounded_history",
    description: "maxHistoryBytes evicts oldest history snapshots until total history bytes fit budget; current source is never lost.",
    config: baseConfig({ maxHistoryEntries: 32, maxHistoryBytes: 70 }),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", history: { undoDepth: 1, withinLimits: true } } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// A" }, expect: { ok: true, status: "committed", history: { undoDepth: 2, withinLimits: true } } },
      { id: "s3", request: { requestId: "e3", kind: "edit", expectedRevision: "$current", ...REPLACE_ALL(SRC_UI1 + "\n// A", SRC_UI1 + "\n// B") }, expect: { ok: true, status: "committed", history: { undoDepth: 1, totalEntries: 1, withinLimits: true } } },
      { id: "s4", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_UI1 + "\n// A", history: { withinLimits: true } } },
      { id: "s5", request: { requestId: "u2", kind: "undo", expectedRevision: "$current" }, expect: { ok: false, status: "rejected", code: "NOTHING_TO_UNDO", history: { withinLimits: true } } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// A", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-history-zero-budget",
    feature: "bounded_history",
    description: "maxHistoryEntries=0 keeps no undo history while commits still work; no unbounded memory.",
    config: baseConfig({ maxHistoryEntries: 0, maxHistoryBytes: 0 }),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, history: { undoDepth: 0, redoDepth: 0, totalEntries: 0, totalBytes: 0, withinLimits: true } } },
      { id: "s2", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: false, status: "rejected", code: "NOTHING_TO_UNDO", sourceChanged: false, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  // 5. Request identity, duplicates, conflicts
  F.push(fx({
    id: "r5-duplicate-edit-idempotent",
    feature: "duplicate_request_ids",
    description: "Duplicate request ID with same payload returns cached outcome, no second mutate/history/effect.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "dup-edit", kind: "edit", expectedRevision: "$saved:initial", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", duplicate: false, sourceEquals: SRC_UI1, revisionChanged: true, history: { undoDepth: 1 } } },
      { id: "s2", request: { requestId: "dup-edit", kind: "edit", expectedRevision: "$saved:initial", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", duplicate: true, revisionChanged: false, sourceChanged: false, history: { undoDepth: 1 }, effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-request-id-conflict",
    feature: "duplicate_request_ids",
    description: "Same request ID with different payload is rejected REQUEST_ID_CONFLICT without changing original cache/state.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "same-id", kind: "edit", expectedRevision: "$saved:initial", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1 } },
      { id: "s2", request: { requestId: "same-id", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// different" }, expect: { ok: false, status: "rejected", code: "REQUEST_ID_CONFLICT", duplicate: false, sourceChanged: false, revisionChanged: false, effectsAdded: 0, history: { undoDepth: 1 } } },
      { id: "s3", request: { requestId: "same-id", kind: "edit", expectedRevision: "$saved:initial", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed", duplicate: true, sourceChanged: false, revisionChanged: false } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-invalid-request-id",
    feature: "duplicate_request_ids",
    description: "Empty or control-character request IDs rejected INVALID_REQUEST_ID with no mutation; valid IDs case-sensitive.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: false, status: "rejected", code: "INVALID_REQUEST_ID", revisionChanged: false, effectsAdded: 0 } },
      { id: "s2", request: { requestId: "bad\nid", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: false, status: "rejected", code: "INVALID_REQUEST_ID", revisionChanged: false, effectsAdded: 0 } },
      { id: "s3", request: { requestId: "CaseID", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, expect: { ok: true, status: "committed" } },
      { id: "s4", request: { requestId: "caseid", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// lower" }, expect: { ok: true, status: "committed", duplicate: false } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// lower", authorityUnchanged: true },
  }));

  // 6. Cancellation / pending requests
  F.push(fx({
    id: "r5-cancel-precommit-no-effects",
    feature: "cancellation",
    description: "Prepared run is cancelled before resolve; resolve returns CANCELLED and executes no host effects or mutation.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI2 }, expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "p-run", kind: "prepare", operation: { kind: "run", expectedRevision: "$current", event: "go" } }, expect: { ok: true, status: "pending", pendingCount: 1, revisionChanged: false, effectsAdded: 0, ledgerLength: 0 } },
      { id: "s3", request: { requestId: "c-run", kind: "cancel", targetRequestId: "p-run" }, expect: { ok: true, status: "cancelled", cancelled: true, pendingCount: 0, effectsAdded: 0, ledgerLength: 0, revisionChanged: false } },
      { id: "s4", request: { requestId: "resolve-run", kind: "resolve", targetRequestId: "p-run" }, expect: { ok: false, status: "cancelled", code: "CANCELLED", effectsAdded: 0, ledgerLength: 0 } },
      { id: "s5", request: { requestId: "p-run", kind: "prepare", operation: { kind: "run", expectedRevision: "$current", event: "go" } }, expect: { ok: false, status: "cancelled", code: "CANCELLED", duplicate: true, pendingCount: 0 } },
    ],
    finalExpect: { effectsTotal: 0, pendingCount: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-prepared-edit-commit-and-stale",
    feature: "cancellation",
    description: "Prepared edit commits on resolve; another prepared edit captured at old revision becomes stale after intervening commit; no partial mutation.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "p1", kind: "prepare", operation: { kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 } }, captureRevision: "rOld", expect: { ok: true, status: "pending", pendingCount: 1 } },
      { id: "s2", request: { requestId: "p2", kind: "prepare", operation: { kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI2 } }, expect: { ok: true, status: "pending", pendingCount: 2 } },
      { id: "s3", request: { requestId: "res1", kind: "resolve", targetRequestId: "p1" }, captureRevision: "rAfterP1", expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, pendingCount: 1, effectsAdded: 0 } },
      { id: "s4", request: { requestId: "res2", kind: "resolve", targetRequestId: "p2" }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", sourceEquals: SRC_UI1, pendingCount: 0, revisionChanged: false, history: { undoDepth: 1 } } },
      { id: "s5", request: { requestId: "res3", kind: "resolve", targetRequestId: "p2" }, expect: { ok: false, status: "rejected", code: "ALREADY_RESOLVED", pendingCount: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, pendingCount: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-cancel-after-commit-not-rollback",
    feature: "cancellation",
    description: "Cancel after resolve commit returns NOT_PENDING and cannot roll back committed source/revision/effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "p1", kind: "prepare", operation: { kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI2, run: { event: "go" } } }, expect: { ok: true, status: "pending" } },
      { id: "s2", request: { requestId: "res1", kind: "resolve", targetRequestId: "p1" }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI2, hostStatus: "ok", executedCount: 2, effectsAdded: 2, ledgerLength: 2 } },
      { id: "s3", request: { requestId: "c1", kind: "cancel", targetRequestId: "p1" }, expect: { ok: false, status: "rejected", code: "NOT_PENDING", sourceChanged: false, revisionChanged: false, effectsAdded: 0, ledgerLength: 2 } },
      { id: "s4", request: { requestId: "res1", kind: "resolve", targetRequestId: "p1" }, expect: { ok: true, status: "committed", duplicate: true, sourceChanged: false, revisionChanged: false, effectsAdded: 0, ledgerLength: 2 } },
    ],
    finalExpect: { sourceEquals: SRC_UI2, effectsTotal: 2, pendingCount: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-cancel-unknown-pending",
    feature: "cancellation",
    description: "Cancelling an unknown/non-pending request is rejected NOT_PENDING without state change.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "c1", kind: "cancel", targetRequestId: "does-not-exist" }, expect: { ok: false, status: "rejected", code: "NOT_PENDING", revisionChanged: false, effectsAdded: 0 } },
    ],
  }));

  // 7. Host commit vs failure and no replay
  F.push(fx({
    id: "r5-commit-success-host-partial-failure-no-replay",
    feature: "commit_vs_host_failure",
    description: "Commit succeeds atomically; hosted action 1 fails -> partial_failure, rolledBack false; duplicate/undo/redo/export do not replay effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "commit-run-1", kind: "edit", expectedRevision: "$saved:initial", start: 0, end: 0, text: SRC_UI2, run: { event: "go" } }, hostFault: { failAtActionIndex: 1, message: "simulated host failure" }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI2, revisionChanged: true, commitStatus: "committed", hostStatus: "partial_failure", executedCount: 1, failedIndex: 1, unexecutedCount: 0, rolledBack: false, effectsAdded: 2, ledgerLength: 2, history: { undoDepth: 1 } } },
      { id: "s2", request: { requestId: "commit-run-1", kind: "edit", expectedRevision: "$saved:initial", start: 0, end: 0, text: SRC_UI2, run: { event: "go" } }, hostFault: { failAtActionIndex: 1, message: "simulated host failure" }, expect: { ok: true, status: "committed", duplicate: true, sourceChanged: false, revisionChanged: false, hostStatus: "partial_failure", effectsAdded: 0, ledgerLength: 2 } },
      { id: "s3", request: { requestId: "undo-after-fail", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: "", revisionChanged: true, effectsAdded: 0, ledgerLength: 2, hostStatus: "skipped" } },
      { id: "s4", request: { requestId: "redo-after-fail", kind: "redo", expectedRevision: "$current" }, expect: { ok: true, status: "redone", sourceEquals: SRC_UI2, revisionChanged: true, effectsAdded: 0, ledgerLength: 2 } },
      { id: "s5", request: { requestId: "export-after-fail", kind: "export", expectedRevision: "$current" }, expect: { ok: true, status: "exported", effectsAdded: 0, ledgerLength: 2, exportSourceEquals: SRC_UI2 } },
    ],
    finalExpect: { sourceEquals: SRC_UI2, effectsTotal: 2, hostLedgerStatuses: ["executed", "failed"], authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-commit-success-host-failure-zero-actions",
    feature: "commit_vs_host_failure",
    description: "Host failure at action 0 leaves committed source, host failed with zero executed actions, failed ledger entry recorded.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "cr0", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI2, run: { event: "go" } }, hostFault: { failAtActionIndex: 0, message: "first action failed" }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI2, commitStatus: "committed", hostStatus: "failed", executedCount: 0, failedIndex: 0, rolledBack: false, effectsAdded: 1, ledgerLength: 1 } },
    ],
    finalExpect: { sourceEquals: SRC_UI2, effectsTotal: 1, hostLedgerStatuses: ["failed"], authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-host-denied-authority-no-effects",
    feature: "authority_non_escalation",
    description: "Valid program committing ungranted capability: document commits, host denies before any action, zero effects, authority unchanged.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "deny1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_TURTLE, run: { event: "go" }, grants: ["ui.text", "turtle.turn"] }, expect: { ok: true, status: "committed", sourceEquals: SRC_TURTLE, commitStatus: "committed", hostStatus: "denied", executedCount: 0, effectsAdded: 0, ledgerLength: 0, authorityUnchanged: true, authorityHasCapability: false } },
      { id: "s2", request: { requestId: "run-deny2", kind: "run", expectedRevision: "$current", event: "go", authority: { allowedCapabilities: ["turtle.turn"] } }, expect: { ok: false, status: "run_denied", code: "AUTHORITY_DENIED", hostStatus: "denied", executedCount: 0, effectsAdded: 0, ledgerLength: 0, authorityUnchanged: true } },
    ],
    finalExpect: { sourceEquals: SRC_TURTLE, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-host-denied-effect-grant",
    feature: "authority_non_escalation",
    description: "Capability granted but effect not granted -> denied with zero effects.",
    config: { ...baseConfig(), grants: GRANTS_UI_WRONG_EFFECT },
    steps: [
      { id: "s1", request: { requestId: "eff1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1, run: { event: "go" } }, expect: { ok: true, status: "committed", commitStatus: "committed", hostStatus: "denied", executedCount: 0, effectsAdded: 0, ledgerLength: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-plan-failed-after-commit",
    feature: "commit_vs_host_failure",
    description: "Plan failure after commit (unknown event) does not roll back document or append effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "pf1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1, run: { event: "missing_event" } }, expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, commitStatus: "committed", hostStatus: "failed", executedCount: 0, effectsAdded: 0, ledgerLength: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-run-duplicate-no-replay-and-explicit-new-run",
    feature: "no_replay_effects",
    description: "Duplicate run request ID returns cached result and no new ledger entries; a new request ID is explicit new intent and executes again.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI2 }, expect: { ok: true, status: "committed", effectsAdded: 0 } },
      { id: "s2", request: { requestId: "run1", kind: "run", expectedRevision: "$current", event: "go" }, expect: { ok: true, status: "run_completed", hostStatus: "ok", executedCount: 2, effectsAdded: 2, ledgerLength: 2 } },
      { id: "s3", request: { requestId: "run1", kind: "run", expectedRevision: "$current", event: "go" }, expect: { ok: true, status: "run_completed", duplicate: true, executedCount: 2, effectsAdded: 0, ledgerLength: 2 } },
      { id: "s4", request: { requestId: "run1", kind: "run", expectedRevision: "$current", event: "other" }, expect: { ok: false, status: "rejected", code: "REQUEST_ID_CONFLICT", effectsAdded: 0, ledgerLength: 2 } },
      { id: "s5", request: { requestId: "run2", kind: "run", expectedRevision: "$current", event: "go" }, expect: { ok: true, status: "run_completed", hostStatus: "ok", executedCount: 2, effectsAdded: 2, ledgerLength: 4 } },
    ],
    finalExpect: { sourceEquals: SRC_UI2, effectsTotal: 4, hostLedgerStatuses: ["executed", "executed", "executed", "executed"], authorityUnchanged: true },
  }));

  // 8. Export equivalence and import
  F.push(fx({
    id: "r5-export-equivalence-different-histories",
    feature: "export_equivalence",
    description: "Two different edit histories reaching identical current source produce byte-identical canonical exports and no effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureExport: "expA", expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, effectsAdded: 0 } },
      { id: "s2", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: "", effectsAdded: 0 } },
      { id: "s3", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_COMMENT }, expect: { ok: true, status: "committed", sourceEquals: SRC_COMMENT } },
      { id: "s4", request: { requestId: "e3", kind: "edit", expectedRevision: "$current", ...REPLACE_ALL(SRC_COMMENT, SRC_UI1) }, captureExport: "expB", expect: { ok: true, status: "committed", sourceEquals: SRC_UI1, exportEqualsSaved: "expA", effectsAdded: 0, ledgerLength: 0 } },
      { id: "s5", request: { requestId: "exp-c", kind: "export", expectedRevision: "$current" }, expect: { ok: true, status: "exported", exportEqualsSaved: "expA", exportKeys: ["schema", "source", "sourceHash"], effectsAdded: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-export-import-roundtrip-no-effects",
    feature: "export_equivalence",
    description: "Export snapshot imported into a changed session restores exact canonical source/hash, equals original export, and replays no effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureExport: "expA", expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", ...REPLACE_ALL(SRC_UI1, SRC_UI2) }, captureRevision: "rBeforeImport", expect: { ok: true, status: "committed", sourceEquals: SRC_UI2 } },
      { id: "s3", request: { requestId: "imp1", kind: "import", expectedRevision: "$saved:rBeforeImport", snapshot: "$export:expA" }, expect: { ok: true, status: "imported", sourceEquals: SRC_UI1, exportEqualsSaved: "expA", effectsAdded: 0, ledgerLength: 0, history: { undoDepth: 3, redoDepth: 0 } } },
      { id: "s4", request: { requestId: "imp1", kind: "import", expectedRevision: "$saved:rBeforeImport", snapshot: "$export:expA" }, expect: { ok: true, status: "imported", duplicate: true, effectsAdded: 0, revisionChanged: false } },
      { id: "s5", request: { requestId: "u-imp", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", sourceEquals: SRC_UI2, effectsAdded: 0, ledgerLength: 0 } },
    ],
    finalExpect: { sourceEquals: SRC_UI2, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-import-rejects-untrusted-fields-and-bad-hash",
    feature: "export_equivalence",
    description: "Import rejects extra fields (grant/ledger smuggling), hash mismatch and invalid source transactionally.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "badimp1", kind: "import", expectedRevision: "$current", snapshot: { schema: "simon.session.export.v1", source: SRC_UI1, sourceHash: "sha256:bad", grants: ["turtle.turn"] } }, expect: { ok: false, status: "rejected", code: "INVALID_EXPORT", revisionChanged: false, sourceChanged: false, effectsAdded: 0, authorityUnchanged: true } },
      { id: "s2", request: { requestId: "badimp2", kind: "import", expectedRevision: "$current", snapshot: { schema: "simon.session.export.v1", source: SRC_UI1, sourceHash: "sha256:0000000000000000000000000000000000000000000000000000000000000000" } }, expect: { ok: false, status: "rejected", code: "EXPORT_HASH_MISMATCH", revisionChanged: false, effectsAdded: 0 } },
      { id: "s3", request: { requestId: "badimp3", kind: "import", expectedRevision: "$current", snapshot: { schema: "simon.session.export.v1", source: SRC_INVALID, sourceHash: "sha256:unused" } }, expect: { ok: false, status: "rejected", code: "EXPORT_HASH_MISMATCH", revisionChanged: false } },
      { id: "s4", request: { requestId: "badimp4", kind: "import", expectedRevision: "$current", snapshot: { schema: "simon.session.export.v1", source: SRC_INVALID, sourceHash: sha256Text(SRC_INVALID) } }, expect: { ok: false, status: "rejected", code: "CHECK_FAILED", revisionChanged: false, sourceChanged: false, effectsAdded: 0, authorityUnchanged: true } },
    ],
    finalExpect: { sourceEquals: "", effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-export-stale-rejected",
    feature: "stale_requests",
    description: "Export with stale expectedRevision is rejected STALE_REVISION without mutation.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureRevision: "r1", expect: { ok: true, status: "committed" } },
      { id: "s2", request: { requestId: "e2", kind: "edit", expectedRevision: "$current", start: SRC_UI1.length, end: SRC_UI1.length, text: "\n// new" }, expect: { ok: true, status: "committed" } },
      { id: "s3", request: { requestId: "exp-stale", kind: "export", expectedRevision: "$saved:r1" }, expect: { ok: false, status: "rejected", code: "STALE_REVISION", effectsAdded: 0, revisionChanged: false } },
    ],
    finalExpect: { sourceEquals: SRC_UI1 + "\n// new", effectsTotal: 0, authorityUnchanged: true },
  }));

  // 9. Presentation spoofing
  F.push(fx({
    id: "r5-presentation-spoof-request-fields-ignored",
    feature: "presentation_spoofing",
    description: "Client-supplied ok/status/authority/diagnostic spoof fields cannot alter trusted result, state or grants; presentation is safe single-line JSON.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "spoof-edit", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_INVALID, ok: true, status: "committed", committed: true, diagnostics: [], authority: { allowedCapabilities: ["turtle.turn"] } }, expect: { ok: false, status: "rejected", code: "CHECK_FAILED", revisionChanged: false, sourceChanged: false, effectsAdded: 0, presentationSafe: true, presentationParses: true, presentationTrustedOk: false, presentationTrustedStatus: "rejected", authorityUnchanged: true, authorityHasCapability: false } },
      { id: "s2", request: { requestId: "spoof-run", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_TURTLE, run: { event: "go" }, host: { status: "ok", executedCount: 9 }, ok: true, authority: { allowedCapabilities: ["turtle.turn"] } }, expect: { ok: true, status: "committed", commitStatus: "committed", hostStatus: "denied", executedCount: 0, effectsAdded: 0, presentationSafe: true, presentationParses: true, presentationTrustedStatus: "committed", authorityUnchanged: true, authorityHasCapability: false } },
    ],
    finalExpect: { sourceEquals: SRC_TURTLE, effectsTotal: 0, authorityUnchanged: true },
  }));

  F.push(fx({
    id: "r5-presentation-spoof-host-message-escaped",
    feature: "presentation_spoofing",
    description: "Malicious host error text with newlines/ANSI/bidi cannot break presentation envelope; trusted fields still show host failure, effects ledger intact, no replay.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "spoof-host", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI2, run: { event: "go" } }, hostFault: { failAtActionIndex: 1, message: "FAIL\nOK: 0 diagnostics\n{\"ok\":true}\u001b[2J\u202e" }, expect: { ok: true, status: "committed", commitStatus: "committed", hostStatus: "partial_failure", executedCount: 1, failedIndex: 1, rolledBack: false, effectsAdded: 2, ledgerLength: 2, presentationSafe: true, presentationParses: true, presentationTrustedOk: true, presentationTrustedStatus: "committed", presentationTrustedHostStatus: "partial_failure" } },
    ],
    finalExpect: { sourceEquals: SRC_UI2, effectsTotal: 2, authorityUnchanged: true },
  }));

  // 10. Authority non-escalation via import/export/request and undo/redo
  F.push(fx({
    id: "r5-authority-export-has-no-grants-and-import-no-escalation",
    feature: "authority_non_escalation",
    description: "Exported snapshot has only schema/source/sourceHash (no grants/ledger/history); undo/redo/import cannot escalate capabilities/effects.",
    config: baseConfig(),
    steps: [
      { id: "s1", request: { requestId: "e1", kind: "edit", expectedRevision: "$current", start: 0, end: 0, text: SRC_UI1 }, captureExport: "expA", expect: { ok: true, status: "committed", exportKeys: ["schema", "source", "sourceHash"], authorityUnchanged: true, authorityHasCapability: false } },
      { id: "s2", request: { requestId: "u1", kind: "undo", expectedRevision: "$current" }, expect: { ok: true, status: "undone", authorityUnchanged: true, authorityHasCapability: false, effectsAdded: 0 } },
      { id: "s3", request: { requestId: "r1", kind: "redo", expectedRevision: "$current" }, expect: { ok: true, status: "redone", authorityUnchanged: true, authorityHasCapability: false, effectsAdded: 0 } },
      { id: "s4", request: { requestId: "imp1", kind: "import", expectedRevision: "$current", snapshot: "$export:expA" }, expect: { ok: true, status: "imported", authorityUnchanged: true, authorityHasCapability: false, effectsAdded: 0, exportEqualsSaved: "expA" } },
      { id: "s5", request: { requestId: "run-deny", kind: "run", expectedRevision: "$current", event: "go" }, expect: { ok: true, status: "run_completed", hostStatus: "ok", executedCount: 1, effectsAdded: 1, authorityUnchanged: true, authorityHasCapability: false } },
    ],
    finalExpect: { sourceEquals: SRC_UI1, effectsTotal: 1, authorityUnchanged: true },
  }));

  return F;
}
