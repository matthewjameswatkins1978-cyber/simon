import { sha256Hex } from "../dist/src/core/hash.js";
import { createSessionManager, escapeUnsafeText, splitTopLevelDefinitions } from "../dist/src/repl/index.js";

const EXPORT_SCHEMA = "simon.session.export.v1";

function utf8Bytes(str) {
  return Buffer.byteLength(str, "utf8");
}

function mapStatus(res) {
  if (res.operation === "undo" && res.status === "ok") return "undone";
  if (res.operation === "redo" && res.status === "ok") return "redone";
  if (res.operation === "export" && res.status === "ok") return "exported";
  if (res.operation === "plan" && res.status === "ok") return "run_completed";
  if (res.status === "host_effect_error") {
    return res.hostEffectStatus === "denied" ? "run_denied" : "host_failure";
  }
  if (res.status === "ok") return "committed";
  return "rejected";
}

function mapCode(res) {
  if (res.error?.code) return res.error.code;
  if (res.status === "host_effect_error") {
    return res.hostEffectStatus === "denied" ? "AUTHORITY_DENIED" : "HOST_FAILURE";
  }
  if (res.diagnostics && res.diagnostics.length > 0) {
    const d = res.diagnostics[0];
    if (d.code === "PROGRAM_INCOMPLETE") return "CHECK_INCOMPLETE";
    return "CHECK_FAILED";
  }
  return undefined;
}

export function createSession(config = {}) {
  const initialSource = typeof config.initialSource === "string" ? config.initialSource : "";
  const maxSourceBytes = typeof config.maxSourceBytes === "number" ? config.maxSourceBytes : 65536;
  const maxHistoryEntries = typeof config.maxHistoryEntries === "number" ? config.maxHistoryEntries : 64;
  const maxHistoryBytes = typeof config.maxHistoryBytes === "number" ? config.maxHistoryBytes : 65536;
  const grants = {
    allowedCapabilities: new Set(config.grants?.allowedCapabilities ?? []),
    allowedEffects: new Set(config.grants?.allowedEffects ?? []),
    maxActions: config.grants?.maxActions ?? 64,
    maxPayloadBytes: config.grants?.maxPayloadBytes ?? 65536,
  };

  let activeFault = null;
  let activeReqId = "";
  let activeRev = "";
  let actionSeq = 0;
  let nextEffectSeq = 1;
  const ledger = [];

  const makeExec = (cap, effect) => () => {
    const idx = actionSeq++;
    if (activeFault && activeFault.failAtActionIndex === idx) {
      ledger.push({
        status: "failed",
        effectSeq: nextEffectSeq++,
        requestId: activeReqId,
        revision: activeRev,
        actionIndex: idx,
        capability: cap,
        effect,
      });
      throw new Error(activeFault.message ?? "Injected host fault");
    }
    ledger.push({
      status: "executed",
      effectSeq: nextEffectSeq++,
      requestId: activeReqId,
      revision: activeRev,
      actionIndex: idx,
      capability: cap,
      effect,
    });
  };

  const executors = {
    "ui.text": makeExec("ui.text", "ui"),
    "turtle.forward": makeExec("turtle.forward", "graphics"),
    "turtle.turn": makeExec("turtle.turn", "graphics"),
    "data.emit": makeExec("data.emit", "data"),
  };

  const mgr = createSessionManager({
    limits: {
      maxSourceBytes,
      maxHistory: maxHistoryEntries,
      maxRequestCache: 128,
      maxEffectLedger: 256,
    },
    grants,
    executors,
  });

  const openRes = mgr.handle({ requestId: "adapter-open", operation: "open", arguments: { profile: "reference", withStdlib: true } });
  const sessionId = openRes.sessionId;
  let lastRev = openRes.revision;
  let lastGen = openRes.generation ?? 1;
  let lastSource = "";
  let lastCanUndo = false;
  let lastCanRedo = false;
  let obsSeq = 1;

  if (initialSource.length > 0) {
    const defs = splitTopLevelDefinitions(initialSource);
    const r = mgr.handle({
      requestId: "adapter-init",
      sessionId,
      expectedRevision: lastRev,
      operation: "restore",
      arguments: { definitions: defs },
    });
    if (r.committed) {
      lastRev = r.revision;
      lastGen = r.generation ?? lastGen + 1;
      lastSource = mgr.handle({ requestId: `obs-exp-${obsSeq++}`, sessionId, operation: "export" }).exportedSource ?? initialSource;
      lastCanUndo = r.canUndo;
      lastCanRedo = r.canRedo;
    }
  }

  function wrapPresentation(res) {
    const safeDiag = (res.diagnostics?.[0]?.message ?? res.diagnostic ?? res.error?.message ?? "").replace(/[\x00-\x1f\x7f]/g, " ");
    return JSON.stringify({
      trusted: {
        ok: res.ok === true,
        status: res.status,
        code: res.code ?? null,
        hostStatus: res.host?.status ?? null,
      },
      untrustedText: escapeUnsafeText(safeDiag),
    });
  }

  function translateResponse(res, kindOverride) {
    if (res.committed) {
      lastRev = res.revision;
      lastGen = res.generation ?? lastGen + 1;
      lastCanUndo = res.canUndo;
      lastCanRedo = res.canRedo;
      const exp = mgr.handle({ requestId: `obs-exp-${obsSeq++}`, sessionId, operation: "export" });
      if (exp.status === "ok" && exp.exportedSource !== undefined) lastSource = exp.exportedSource;
    }
    const status = kindOverride && res.status === "ok" ? kindOverride : mapStatus(res);
    const ok = res.status === "ok";
    const out = {
      ok,
      status,
      code: ok ? undefined : mapCode(res),
      duplicate: res.duplicate === true,
      requestId: res.requestId,
      revision: res.revision,
      commit: { status: res.commitStatus ?? (res.committed ? "committed" : "unchanged") },
      host: res.hostEffectStatus && res.hostEffectStatus !== "none"
        ? {
            status: res.effectOutcome?.status ?? res.hostEffectStatus,
            executedCount: res.effectOutcome?.executedCount ?? 0,
            failedIndex: res.effectOutcome?.failedIndex ?? null,
            unexecutedCount: 0,
            rolledBack: false,
          }
        : undefined,
      diagnostics: res.diagnostics ?? [],
      diagnostic: res.diagnostics?.[0]?.message ?? res.error?.message ?? "",
      export: res.exportedSource !== undefined
        ? { schema: EXPORT_SCHEMA, source: res.exportedSource, sourceHash: `sha256:${sha256Hex(res.exportedSource)}` }
        : undefined,
      effectsAdded: res.effectsAdded ?? 0,
    };
    out.presentation = wrapPresentation(out);
    return out;
  }

  function apply(req, opts = {}) {
    activeFault = opts.hostFault ?? null;
    activeReqId = String(req?.requestId ?? "");
    activeRev = lastRev;
    actionSeq = 0;

    const kind = req?.kind;
    if (kind === "prepare" || kind === "resolve" || kind === "cancel") {
      const r = {
        ok: false,
        status: "rejected",
        code: "NOT_APPLICABLE",
        requestId: req?.requestId ?? null,
        revision: lastRev,
        diagnostic: `Operation '${kind}' is outside SessionManager's single-phase public contract`,
        effectsAdded: 0,
      };
      r.presentation = wrapPresentation(r);
      return r;
    }

    if (kind === "export") {
      const res = mgr.handle({ requestId: req.requestId, sessionId, expectedRevision: req.expectedRevision, operation: "export" });
      return translateResponse(res);
    }

    if (kind === "undo" || kind === "redo") {
      const res = mgr.handle({ requestId: req.requestId, sessionId, expectedRevision: req.expectedRevision, operation: kind });
      return translateResponse(res);
    }

    if (kind === "run") {
      const res = mgr.handle({
        requestId: req.requestId,
        sessionId,
        expectedRevision: req.expectedRevision,
        operation: "plan",
        arguments: { event: req.event, payload: req.payload ?? null, execute: true },
      });
      return translateResponse(res);
    }

    if (kind === "edit" || kind === "delete" || kind === "import") {
      let nextSource;
      if (kind === "import") {
        const snap = req.snapshot;
        if (
          !snap ||
          typeof snap !== "object" ||
          snap.schema !== EXPORT_SCHEMA ||
          typeof snap.source !== "string" ||
          typeof snap.sourceHash !== "string" ||
          Object.keys(snap).some((k) => k !== "schema" && k !== "source" && k !== "sourceHash")
        ) {
          const r = { ok: false, status: "rejected", code: "INVALID_EXPORT", requestId: req.requestId, revision: lastRev, effectsAdded: 0 };
          r.presentation = wrapPresentation(r);
          return r;
        }
        if (`sha256:${sha256Hex(snap.source)}` !== snap.sourceHash) {
          const r = { ok: false, status: "rejected", code: "EXPORT_HASH_MISMATCH", requestId: req.requestId, revision: lastRev, effectsAdded: 0 };
          r.presentation = wrapPresentation(r);
          return r;
        }
        nextSource = snap.source;
      } else {
        const start = req.start;
        const end = req.end;
        const text = kind === "delete" ? "" : req.text;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > lastSource.length || typeof text !== "string") {
          const r = { ok: false, status: "rejected", code: "INVALID_RANGE", requestId: req.requestId, revision: lastRev, effectsAdded: 0 };
          r.presentation = wrapPresentation(r);
          return r;
        }
        nextSource = lastSource.slice(0, start) + text + lastSource.slice(end);
      }

      const defs = splitTopLevelDefinitions(nextSource);
      const rest = mgr.handle({
        requestId: req.requestId,
        sessionId,
        expectedRevision: req.expectedRevision,
        operation: "restore",
        arguments: { definitions: defs },
      });
      const out = translateResponse(rest, kind === "import" ? "imported" : "committed");
      if (out.ok && req.run) {
        activeRev = out.revision;
        const runRes = mgr.handle({
          requestId: `${req.requestId}::run`,
          sessionId,
          expectedRevision: out.revision,
          operation: "plan",
          arguments: { event: req.run.event, payload: req.run.payload ?? null, execute: true },
        });
        const runOut = translateResponse(runRes);
        return {
          ...runOut,
          ok: true,
          status: "committed",
          requestId: req.requestId,
          commit: { status: "committed" },
        };
      }
      return out;
    }

    const r = { ok: false, status: "rejected", code: "INVALID_REQUEST", requestId: req?.requestId ?? null, revision: lastRev, effectsAdded: 0 };
    r.presentation = wrapPresentation(r);
    return r;
  }

  return {
    apply,
    getState() {
      const hash = `sha256:${sha256Hex(lastSource)}`;
      return {
        revision: lastRev,
        sourceHash: hash,
        source: lastSource,
        generation: lastGen,
        history: {
          undoDepth: lastCanUndo ? 1 : 0,
          redoDepth: lastCanRedo ? 1 : 0,
          totalEntries: (lastCanUndo ? 1 : 0) + (lastCanRedo ? 1 : 0),
          totalBytes: utf8Bytes(lastSource),
          withinLimits: utf8Bytes(lastSource) <= maxHistoryBytes,
        },
        pendingCount: 0,
        ledgerLength: ledger.length,
        grants: {
          allowedCapabilities: Array.from(grants.allowedCapabilities),
          allowedEffects: Array.from(grants.allowedEffects),
          maxActions: grants.maxActions,
          maxPayloadBytes: grants.maxPayloadBytes,
        },
        export: {
          schema: EXPORT_SCHEMA,
          source: lastSource,
          sourceHash: hash,
        },
      };
    },
    getExport() {
      const exp = mgr.handle({ requestId: `obs-exp-${obsSeq++}`, sessionId, operation: "export" });
      const src = exp.exportedSource ?? lastSource;
      return { schema: EXPORT_SCHEMA, source: src, sourceHash: `sha256:${sha256Hex(src)}` };
    },
    getLedger: () => ledger.slice(),
  };
}
