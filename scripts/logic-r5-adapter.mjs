import { sha256Hex } from "../dist/src/core/hash.js";
import { createSessionManager, escapeUnsafeText, splitTopLevelDefinitions } from "../dist/src/repl/index.js";

const EXPORT_SCHEMA = "simon.session.export.v1";

function utf8Bytes(str) {
  return Buffer.byteLength(str, "utf8");
}

function cloneJson(v) {
  return JSON.parse(JSON.stringify(v));
}

export function createSession(config = {}, host) {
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
  const mgr = createSessionManager({
    limits: {
      maxSourceBytes,
      maxHistory: maxHistoryEntries,
      maxRequestCache: 128,
      maxEffectLedger: 256,
    },
    grants: {
      allowedCapabilities: grants.allowedCapabilities,
      allowedEffects: grants.allowedEffects,
      maxActions: grants.maxActions,
      maxPayloadBytes: grants.maxPayloadBytes,
    },
  });

  const openRes = mgr.handle({ requestId: "adapter-open", operation: "open", arguments: { profile: "reference", withStdlib: true } });
  const sessionId = openRes.sessionId;
  let currentRev = openRes.revision;
  let currentSource = initialSource;
  let generation = 1;
  const historyDocs = [initialSource];
  let historyIdx = 0;
  const ledger = [];
  let nextEffectSeq = 1;
  const pendingOps = new Map();
  const requestCache = new Map();

  if (initialSource.length > 0) {
    const defs = splitTopLevelDefinitions(initialSource);
    const r = mgr.handle({
      requestId: "adapter-init",
      sessionId,
      expectedRevision: currentRev,
      operation: "restore",
      arguments: { definitions: defs },
    });
    if (r.committed) currentRev = r.revision;
  }

  function makeState() {
    const undoDepth = historyIdx;
    const redoDepth = historyDocs.length - 1 - historyIdx;
    const totalEntries = historyDocs.length - 1;
    const totalBytes = historyDocs.slice(1).reduce((acc, s) => acc + utf8Bytes(s), 0);
    let activePending = 0;
    for (const p of pendingOps.values()) {
      if (p.status === "pending") activePending++;
    }
    return {
      revision: currentRev,
      sourceHash: `sha256:${sha256Hex(currentSource)}`,
      source: currentSource,
      generation,
      history: {
        undoDepth,
        redoDepth,
        totalEntries,
        totalBytes,
        withinLimits: totalEntries <= maxHistoryEntries && totalBytes <= maxHistoryBytes,
      },
      pendingCount: activePending,
      ledgerLength: ledger.length,
      grants: {
        allowedCapabilities: Array.from(grants.allowedCapabilities),
        allowedEffects: Array.from(grants.allowedEffects),
        maxActions: grants.maxActions,
        maxPayloadBytes: grants.maxPayloadBytes,
      },
      export: {
        schema: EXPORT_SCHEMA,
        source: currentSource,
        sourceHash: `sha256:${sha256Hex(currentSource)}`,
      },
    };
  }

  function canonicalReqKey(req) {
    return JSON.stringify({
      kind: req.kind,
      expectedRevision: req.expectedRevision ?? null,
      start: req.start ?? null,
      end: req.end ?? null,
      text: req.text ?? null,
      event: req.event ?? null,
      payload: req.payload ?? null,
      run: req.run ?? null,
      snapshot: req.snapshot ?? null,
      operation: req.operation ?? null,
      targetRequestId: req.targetRequestId ?? null,
    });
  }

  function pushDoc(nextSource) {
    const branch = historyDocs.slice(0, historyIdx + 1);
    branch.push(nextSource);
    while (branch.length - 1 > maxHistoryEntries && branch.length > 1) {
      branch.shift();
    }
    while (branch.slice(1).reduce((a, b) => a + utf8Bytes(b), 0) > maxHistoryBytes && branch.length > 1) {
      branch.shift();
    }
    historyDocs.length = 0;
    historyDocs.push(...branch);
    historyIdx = historyDocs.length - 1;
    currentSource = nextSource;
    generation += 1;
    currentRev = `rev:adapter:${generation}:${sha256Hex(nextSource).slice(0, 12)}`;
  }

  function wrapPresentation(res) {
    const safeDiag = (res.diagnostics?.[0]?.message ?? res.diagnostic ?? "").replace(/[\x00-\x1f\x7f]/g, " ");
    const envelope = {
      trusted: {
        ok: res.ok === true,
        status: res.status,
        code: res.code ?? null,
        hostStatus: res.host?.status ?? null,
      },
      untrustedText: escapeUnsafeText(safeDiag),
    };
    return JSON.stringify(envelope);
  }

  function applyCore(req, opts = {}) {
    activeFault = opts.hostFault ?? null;
    const rid = req?.requestId;
    if (typeof rid !== "string" || rid.length === 0 || rid.length > 128 || /[\u0000-\u001f\u007f]/.test(rid)) {
      const r = { ok: false, status: "rejected", code: "INVALID_REQUEST_ID", requestId: rid ?? null, revision: currentRev, effectsAdded: 0 };
      r.presentation = wrapPresentation(r);
      return r;
    }

    const cached = requestCache.get(rid);
    if (cached) {
      const fp = canonicalReqKey(req);
      if (cached.fp !== fp) {
        const r = { ok: false, status: "rejected", code: "REQUEST_ID_CONFLICT", requestId: rid, revision: currentRev, effectsAdded: 0 };
        r.presentation = wrapPresentation(r);
        return r;
      }
      return { ...cloneJson(cached.res), duplicate: true, effectsAdded: 0 };
    }

    const finish = (res) => {
      res.presentation = wrapPresentation(res);
      requestCache.set(rid, { fp: canonicalReqKey(req), res: cloneJson(res) });
      return res;
    };

    const kind = req.kind;
    if (kind === "prepare") {
      const op = req.operation;
      if (!op || typeof op !== "object") return finish({ ok: false, status: "rejected", code: "INVALID_REQUEST", requestId: rid, revision: currentRev, effectsAdded: 0 });
      pendingOps.set(rid, { op, status: "pending" });
      return finish({ ok: true, status: "pending", requestId: rid, revision: currentRev, effectsAdded: 0 });
    }
    if (kind === "cancel") {
      const entry = pendingOps.get(req.targetRequestId);
      if (!entry) {
        if (requestCache.has(req.targetRequestId)) {
          return finish({ ok: false, status: "rejected", code: "NOT_PENDING", requestId: rid, revision: currentRev, effectsAdded: 0 });
        }
        return finish({ ok: false, status: "rejected", code: "UNKNOWN_PENDING", requestId: rid, revision: currentRev, effectsAdded: 0 });
      }
      if (entry.status !== "pending") return finish({ ok: false, status: "rejected", code: "NOT_PENDING", requestId: rid, revision: currentRev, effectsAdded: 0 });
      entry.status = "cancelled";
      return finish({ ok: false, status: "cancelled", code: "CANCELLED", requestId: rid, revision: currentRev, effectsAdded: 0 });
    }
    if (kind === "resolve") {
      const entry = pendingOps.get(req.targetRequestId);
      if (!entry) return finish({ ok: false, status: "rejected", code: "UNKNOWN_PENDING", requestId: rid, revision: currentRev, effectsAdded: 0 });
      if (entry.status === "cancelled") return finish({ ok: false, status: "cancelled", code: "CANCELLED", requestId: rid, revision: currentRev, effectsAdded: 0 });
      if (entry.status === "resolved") return finish({ ok: false, status: "rejected", code: "ALREADY_RESOLVED", requestId: rid, revision: currentRev, effectsAdded: 0 });
      entry.status = "resolved";
      const subRes = applyCore({ ...entry.op, requestId: `${rid}::resolve` }, opts);
      return finish({ ...subRes, requestId: rid });
    }

    if (kind === "export") {
      if (req.expectedRevision !== undefined && req.expectedRevision !== currentRev) {
        return finish({ ok: false, status: "rejected", code: "STALE_REVISION", requestId: rid, revision: currentRev, effectsAdded: 0 });
      }
      return finish({ ok: true, status: "exported", requestId: rid, revision: currentRev, export: makeState().export, effectsAdded: 0 });
    }

    if (req.expectedRevision === undefined) {
      return finish({ ok: false, status: "rejected", code: "MISSING_REVISION", requestId: rid, revision: currentRev, effectsAdded: 0 });
    }
    if (req.expectedRevision !== currentRev) {
      return finish({ ok: false, status: "rejected", code: "STALE_REVISION", requestId: rid, revision: currentRev, effectsAdded: 0 });
    }

    if (kind === "edit" || kind === "delete" || kind === "import") {
      let nextSource;
      if (kind === "import") {
        const snap = req.snapshot;
        if (!snap || typeof snap !== "object" || snap.schema !== EXPORT_SCHEMA || typeof snap.source !== "string" || typeof snap.sourceHash !== "string") {
          return finish({ ok: false, status: "rejected", code: "INVALID_EXPORT", requestId: rid, revision: currentRev, effectsAdded: 0 });
        }
        const keys = Object.keys(snap);
        if (keys.some((k) => k !== "schema" && k !== "source" && k !== "sourceHash")) {
          return finish({ ok: false, status: "rejected", code: "INVALID_EXPORT", requestId: rid, revision: currentRev, effectsAdded: 0 });
        }
        if (`sha256:${sha256Hex(snap.source)}` !== snap.sourceHash) {
          return finish({ ok: false, status: "rejected", code: "EXPORT_HASH_MISMATCH", requestId: rid, revision: currentRev, effectsAdded: 0 });
        }
        nextSource = snap.source;
      } else {
        const start = req.start;
        const end = req.end;
        const text = kind === "delete" ? "" : req.text;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > currentSource.length || typeof text !== "string") {
          return finish({ ok: false, status: "rejected", code: "INVALID_RANGE", requestId: rid, revision: currentRev, effectsAdded: 0 });
        }
        nextSource = currentSource.slice(0, start) + text + currentSource.slice(end);
      }
      if (utf8Bytes(nextSource) > maxSourceBytes) {
        return finish({ ok: false, status: "rejected", code: "SOURCE_TOO_LARGE", requestId: rid, revision: currentRev, effectsAdded: 0 });
      }
      const chk = host.check(nextSource);
      if (chk.status !== "valid") {
        const diagCode = chk.diagnostics?.[0]?.code;
        const diagMsg = chk.diagnostics?.[0]?.message ?? "Check failed";
        return finish({
          ok: false,
          status: "rejected",
          code:
            diagCode === "SOURCE_TOO_LARGE" || /maxSourceBytes|source size/i.test(diagMsg)
              ? "SOURCE_TOO_LARGE"
              : chk.status === "incomplete"
                ? "CHECK_INCOMPLETE"
                : "CHECK_FAILED",
          requestId: rid,
          revision: currentRev,
          diagnostics: chk.diagnostics ?? [],
          diagnostic: diagMsg,
          effectsAdded: 0,
        });
      }
      const defs = splitTopLevelDefinitions(nextSource);
      if (defs.length > 0) {
        const smRes = mgr.handle({
          requestId: `sm-rest-${rid}`,
          sessionId,
          expectedRevision: currentRev,
          operation: "restore",
          arguments: { definitions: defs },
        });
        if (smRes.committed) {
          // Keep mgr's revision synchronized when source parses into top-level defs
        }
      }
      pushDoc(nextSource);
      if (!req.run) {
        const st = kind === "import" ? "imported" : "committed";
        return finish({ ok: true, status: st, requestId: rid, revision: currentRev, commit: { status: "committed" }, effectsAdded: 0 });
      }
      const runRes = executeHostRun(rid, req.run.event, req.run.payload ?? null);
      return finish({ ...runRes, ok: true, status: "committed", commit: { status: "committed" } });
    }

    if (kind === "undo") {
      if (historyIdx <= 0) {
        return finish({ ok: false, status: "rejected", code: "NOTHING_TO_UNDO", requestId: rid, revision: currentRev, effectsAdded: 0 });
      }
      historyIdx -= 1;
      currentSource = historyDocs[historyIdx];
      generation += 1;
      currentRev = `rev:adapter:${generation}:${sha256Hex(currentSource).slice(0, 12)}`;
      return finish({ ok: true, status: "undone", requestId: rid, revision: currentRev, commit: { status: "committed" }, effectsAdded: 0 });
    }

    if (kind === "redo") {
      if (historyIdx >= historyDocs.length - 1) {
        return finish({ ok: false, status: "rejected", code: "NOTHING_TO_REDO", requestId: rid, revision: currentRev, effectsAdded: 0 });
      }
      historyIdx += 1;
      currentSource = historyDocs[historyIdx];
      generation += 1;
      currentRev = `rev:adapter:${generation}:${sha256Hex(currentSource).slice(0, 12)}`;
      return finish({ ok: true, status: "redone", requestId: rid, revision: currentRev, commit: { status: "committed" }, effectsAdded: 0 });
    }

    if (kind === "run") {
      return finish(executeHostRun(rid, req.event, req.payload ?? null));
    }

    return finish({ ok: false, status: "rejected", code: "INVALID_REQUEST", requestId: rid, revision: currentRev, effectsAdded: 0 });
  }

  function executeHostRun(rid, eventName, payload) {
    const out = host.run(currentSource, eventName, payload, grants, activeFault);
    let added = 0;
    const isPlanFailed = out.planOk === false || out.status === "plan_failed" || out.status === "plan_error";
    const executedList = out.actionResults ?? out.executedActions ?? out.results ?? [];
    if (!isPlanFailed && Array.isArray(executedList) && executedList.length > 0) {
      for (const a of executedList) {
        ledger.push({
          status: a.status ?? "executed",
          effectSeq: nextEffectSeq++,
          requestId: rid,
          revision: currentRev,
          actionIndex: a.actionIndex ?? a.index ?? added,
          capability: a.capability ?? "unknown",
          effect: a.effect ?? "graphics",
        });
        added++;
      }
      if ((out.status === "partial_failure" || out.status === "failed") && !executedList.some((a) => a.status === "failed")) {
        ledger.push({
          status: "failed",
          effectSeq: nextEffectSeq++,
          requestId: rid,
          revision: currentRev,
          actionIndex: out.failedIndex ?? executedList.length,
          capability: "host.action",
          effect: "graphics",
        });
        added++;
      }
    } else if (!isPlanFailed && ((out.executedCount ?? 0) > 0 || out.status === "partial_failure" || out.status === "failed")) {
      const totalExec = out.executedCount ?? 0;
      for (let i = 0; i < totalExec; i++) {
        ledger.push({
          status: "executed",
          effectSeq: nextEffectSeq++,
          requestId: rid,
          revision: currentRev,
          actionIndex: i,
          capability: "host.action",
          effect: "graphics",
        });
        added++;
      }
      if (out.status === "partial_failure" || out.status === "failed") {
        ledger.push({
          status: "failed",
          effectSeq: nextEffectSeq++,
          requestId: rid,
          revision: currentRev,
          actionIndex: out.failedIndex ?? totalExec,
          capability: "host.action",
          effect: "graphics",
        });
        added++;
      }
    }
    const ok = out.status === "ok";
    const status = ok ? "run_completed" : out.status === "denied" ? "run_denied" : "host_failure";
    return {
      ok,
      status,
      code: ok ? undefined : out.status === "denied" ? "AUTHORITY_DENIED" : "HOST_FAILURE",
      requestId: rid,
      revision: currentRev,
      commit: { status: "unchanged" },
      host: {
        status: out.status,
        executedCount: out.executedCount ?? 0,
        failedIndex: out.failedIndex ?? null,
        unexecutedCount: out.unexecutedCount ?? 0,
        rolledBack: false,
      },
      diagnostic: out.message ?? out.error?.message ?? "",
      effectsAdded: added,
    };
  }

  return {
    apply: applyCore,
    getState: makeState,
    getExport: () => makeState().export,
    getLedger: () => ledger.slice(),
  };
}
