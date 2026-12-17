// SIMON-LOGIC-005 independent reference state machine for a transactional REPL/session.
// Research model only: no production code imported here. Host validation/execution is
// injected (host.check / host.run), so the model can run with the pinned 3fd3898 baseline
// adapter, a deterministic fake host, or a future SIMON-REPL implementation adapter.
import { createHash } from "node:crypto";

const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const EXPORT_SCHEMA = "simon.session.export.v1";
const MAX_SAFE = 9007199254740991;

export function sha256Text(text) {
  return "sha256:" + createHash("sha256").update(text, "utf8").digest("hex");
}
export function utf8Bytes(text) {
  return new TextEncoder().encode(text).byteLength;
}
function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      if (value[k] !== undefined) out[k] = canonicalize(value[k]);
    }
    return out;
  }
  return value;
}
function fingerprintOf(obj) {
  return sha256Text(JSON.stringify(canonicalize(obj)));
}

// Presentation hardening: untrusted strings are rendered inside JSON with control,
// line-separator and bidi-override characters escaped; trusted status fields are separate.
const DANGEROUS_UNICODE_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
function escapeUntrustedJson(value) {
  const json = JSON.stringify(value);
  return json.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, (ch) => {
    return "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0");
  });
}
function safeJsonFromObj(obj) {
  // Build single-line JSON with dangerous codepoints escaped inside all string values.
  if (typeof obj === "string") return escapeUntrustedJson(obj);
  if (Array.isArray(obj)) return "[" + obj.map(safeJsonFromObj).join(",") + "]";
  if (obj && typeof obj === "object") {
    return "{" + Object.keys(obj).map((k) => `${escapeUntrustedJson(k)}:${safeJsonFromObj(obj[k])}`).join(",") + "}";
  }
  return JSON.stringify(obj);
}
export function renderResultPresentation(result) {
  const trusted = {
    ok: result.ok === true,
    status: result.status ?? null,
    code: result.code ?? null,
    duplicate: result.duplicate === true,
    requestId: result.requestId ?? null,
    revision: result.revision ?? null,
    commitStatus: result.commit?.status ?? null,
    hostStatus: result.host?.status ?? null,
    executedCount: result.host?.executedCount ?? null,
    failedIndex: result.host?.failedIndex ?? null,
  };
  const untrusted = {
    message: result.message ?? null,
    diagnostics: (result.diagnostics ?? []).map((d) => ({ code: d.code ?? null, message: d.message ?? null, line: d.line ?? null, col: d.col ?? null })),
    hostError: result.host?.error ?? null,
    violations: result.host?.violations ?? [],
  };
  const env = { kind: "simon.session.presentation.v1", trusted, untrusted };
  return safeJsonFromObj(env);
}
export function hasUnsafePresentationChar(text) {
  return DANGEROUS_UNICODE_RE.test(text);
}

function normaliseGrants(input, defaults = {}) {
  const g = input ?? {};
  const caps = Array.isArray(g.allowedCapabilities) ? g.allowedCapabilities.filter((x) => typeof x === "string") : (defaults.allowedCapabilities ?? []);
  const effects = Array.isArray(g.allowedEffects) ? g.allowedEffects.filter((x) => typeof x === "string") : (defaults.allowedEffects ?? null);
  const maxActions = Number.isSafeInteger(g.maxActions) && g.maxActions >= 0 ? g.maxActions : (defaults.maxActions ?? 1000);
  const maxPayloadBytes = Number.isSafeInteger(g.maxPayloadBytes) && g.maxPayloadBytes >= 0 ? g.maxPayloadBytes : (defaults.maxPayloadBytes ?? 65536);
  return Object.freeze({
    allowedCapabilities: Object.freeze([...new Set(caps)].sort()),
    allowedEffects: effects ? Object.freeze([...new Set(effects)].sort()) : null,
    maxActions,
    maxPayloadBytes,
  });
}
function decodeBase64Utf8(value) {
  try {
    return Buffer.from(value, "base64").toString("utf8");
  } catch {
    return null;
  }
}
function requestBase64Decoded(req) {
  // Fixture portability helper: requests may carry base64 text for control-character tests.
  return req && typeof req.textBase64 === "string" ? decodeBase64Utf8(req.textBase64) : null;
}
function operationFields(req) {
  if (!req || typeof req !== "object") return {};
  const out = {};
  const keys = [
    "kind", "expectedRevision", "start", "end", "text", "textBase64",
    "event", "payload", "run", "snapshot", "operation", "targetRequestId",
  ];
  for (const k of keys) if (req[k] !== undefined) out[k] = req[k];
  return out;
}

export function createSession(config, host) {
  if (!host || typeof host.check !== "function" || typeof host.run !== "function") {
    throw new Error("createSession requires host.check and host.run");
  }
  const cfg = config ?? {};
  const maxSourceChars = Number.isSafeInteger(cfg.maxSourceChars) && cfg.maxSourceChars >= 1 ? cfg.maxSourceChars : 32768;
  const maxHistoryEntries = Number.isSafeInteger(cfg.maxHistoryEntries) && cfg.maxHistoryEntries >= 0 ? cfg.maxHistoryEntries : 32;
  const maxHistoryBytes = Number.isSafeInteger(cfg.maxHistoryBytes) && cfg.maxHistoryBytes >= 0 ? cfg.maxHistoryBytes : 65536;
  const grants = normaliseGrants(cfg.grants, { allowedCapabilities: [], allowedEffects: null });
  let source = typeof cfg.initialSource === "string" ? cfg.initialSource : "";
  if (source.length > maxSourceChars) throw new Error("initialSource exceeds maxSourceChars");
  const initialCheck = host.check(source);
  if (!initialCheck || initialCheck.status !== "valid") throw new Error("initialSource must be valid");
  let sourceHash = sha256Text(source);
  let generation = 0;
  let revision = revisionFor(generation, sourceHash);
  const undoStack = [];
  const redoStack = [];
  let ledger = [];
  let effectSeq = 0;
  const requests = new Map();
  const pending = new Map();

  function revisionFor(gen, hash) {
    return `rev:${gen}:${hash.slice(7, 19)}`;
  }
  function currentSnapshot() {
    return { source, sourceHash };
  }
  function ensureRevision(newSource, newHash) {
    generation += 1;
    source = newSource;
    sourceHash = newHash;
    revision = revisionFor(generation, sourceHash);
  }
  function historyBytes() {
    return [...undoStack, ...redoStack].reduce((sum, s) => sum + utf8Bytes(s.source), 0);
  }
  function enforceHistoryBounds() {
    while (undoStack.length + redoStack.length > maxHistoryEntries || historyBytes() > maxHistoryBytes) {
      if (undoStack.length > 0) undoStack.shift();
      else if (redoStack.length > 0) redoStack.shift();
      else break;
    }
  }
  function pushUndo(snapshot) {
    undoStack.push({ source: snapshot.source, sourceHash: snapshot.sourceHash });
    redoStack.length = 0;
    enforceHistoryBounds();
  }
  function historyView() {
    const totalBytes = historyBytes();
    return {
      undoDepth: undoStack.length,
      redoDepth: redoStack.length,
      totalEntries: undoStack.length + redoStack.length,
      totalBytes,
      maxHistoryEntries,
      maxHistoryBytes,
      withinLimits: undoStack.length + redoStack.length <= maxHistoryEntries && totalBytes <= maxHistoryBytes,
    };
  }
  function exportSnapshot() {
    return { schema: EXPORT_SCHEMA, source, sourceHash };
  }
  function validateRequestId(id) {
    return typeof id === "string" && REQUEST_ID_RE.test(id);
  }
  function reject(code, message, extra = {}) {
    return { ok: false, status: "rejected", code, message, ...extra };
  }
  function staleCheck(expectedRevision) {
    if (typeof expectedRevision !== "string" || expectedRevision.length === 0) {
      return { ok: false, result: reject("MISSING_REVISION", "expectedRevision is required") };
    }
    if (expectedRevision !== revision) {
      return { ok: false, result: reject("STALE_REVISION", `Expected revision ${expectedRevision}, current ${revision}`, { currentRevision: revision }) };
    }
    return { ok: true };
  }
  function checkCandidate(newSource) {
    if (newSource.length > maxSourceChars) return reject("SOURCE_TOO_LARGE", `source exceeds maxSourceChars (${maxSourceChars})`);
    const checked = host.check(newSource);
    if (!checked || checked.status === "invalid") {
      return reject("CHECK_FAILED", "Program check failed", {
        diagnostics: checked?.diagnostics ?? [],
        commit: { status: "rejected", diagnostics: checked?.diagnostics ?? [] },
      });
    }
    if (checked.status !== "valid") {
      return reject("CHECK_INCOMPLETE", `Program is ${checked.status}; transactional commits require a valid program`, {
        diagnostics: checked?.diagnostics ?? [],
        commit: { status: "rejected" },
      });
    }
    return { ok: true, checked };
  }
  function appendLedger(outcome, requestId, rev) {
    const actions = outcome.actions ?? [];
    const added = [];
    if (outcome.status === "ok") {
      for (let i = 0; i < outcome.executedCount; i++) {
        const action = actions[i] ?? {};
        effectSeq += 1;
        const entry = {
          effectSeq,
          requestId,
          revision: rev,
          actionIndex: i,
          capability: action.capability ?? null,
          effect: action.effect ?? null,
          argsHash: sha256Text(JSON.stringify(canonicalize(action.args ?? []))).slice(0, 19),
          status: "executed",
        };
        ledger.push(entry); added.push(entry);
      }
    } else if (outcome.status === "failed" || outcome.status === "partial_failure") {
      for (let i = 0; i < outcome.executedCount; i++) {
        const action = actions[i] ?? {};
        effectSeq += 1;
        const entry = {
          effectSeq, requestId, revision: rev, actionIndex: i,
          capability: action.capability ?? null, effect: action.effect ?? null,
          argsHash: sha256Text(JSON.stringify(canonicalize(action.args ?? []))).slice(0, 19),
          status: "executed",
        };
        ledger.push(entry); added.push(entry);
      }
      if (outcome.failedIndex !== null && outcome.failedIndex !== undefined) {
        const action = actions[outcome.failedIndex] ?? {};
        effectSeq += 1;
        const entry = {
          effectSeq, requestId, revision: rev, actionIndex: outcome.failedIndex,
          capability: action.capability ?? null, effect: action.effect ?? null,
          argsHash: sha256Text(JSON.stringify(canonicalize(action.args ?? []))).slice(0, 19),
          status: "failed",
          error: String(outcome.error ?? "HOST_EXECUTION_FAILED"),
        };
        ledger.push(entry); added.push(entry);
      }
    }
    return added;
  }
  function hostNormalise(raw) {
    const status = raw?.status ?? "failed";
    const actions = Array.isArray(raw?.actions) ? raw.actions.map((a) => ({
      capability: a.capability ?? null,
      effect: a.effect ?? null,
      args: a.args ?? [],
    })) : [];
    const executedCount = Number.isInteger(raw?.executedCount) ? raw.executedCount : 0;
    const totalActions = Number.isInteger(raw?.totalActions) ? raw.totalActions : actions.length;
    const failedIndex = Number.isInteger(raw?.failedIndex) ? raw.failedIndex : null;
    const unexecutedCount = Number.isInteger(raw?.unexecutedCount) ? raw.unexecutedCount : Math.max(0, totalActions - executedCount);
    return {
      status,
      executedCount,
      totalActions,
      failedIndex,
      unexecutedCount,
      rolledBack: raw?.rolledBack === true ? true : false,
      results: Array.isArray(raw?.results) ? raw.results : [],
      violations: Array.isArray(raw?.violations) ? raw.violations.map(String) : [],
      error: raw?.error !== undefined && raw?.error !== null ? String(raw.error) : null,
      code: raw?.code ?? null,
      actions,
    };
  }
  function executeHost(op, requestId, hostFault, targetRevision, targetSource) {
    const event = typeof op.event === "string" ? op.event : null;
    if (!event) {
      return { host: { status: "failed", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: "Missing event for host run", code: "MISSING_EVENT", actions: [] }, added: [] };
    }
    const raw = host.run(targetSource, event, op.payload ?? null, grants, hostFault ?? null);
    const outcome = hostNormalise(raw);
    const added = appendLedger(outcome, requestId, targetRevision);
    return { host: outcome, added };
  }
  function commitCandidate(candidateSource, extraCheck) {
    const checkRes = extraCheck ?? checkCandidate(candidateSource);
    if (!checkRes.ok) return checkRes;
    const prev = currentSnapshot();
    pushUndo(prev);
    const newHash = sha256Text(candidateSource);
    ensureRevision(candidateSource, newHash);
    return { ok: true, prev, newHash };
  }

  // ---------- operation executors (without request-id caching wrapper) ----------
  function executeOperation(requestId, req, hostFault) {
    const kind = req.kind;
    const beforeRev = revision;
    const beforeHash = sourceHash;
    const beforeLedger = ledger.length;
    const beforeHistory = historyView();
    if (kind === "edit" || kind === "delete") {
      const stale = staleCheck(req.expectedRevision);
      if (!stale.ok) return { ...stale.result, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      if (!Number.isInteger(req.start) || !Number.isInteger(req.end) || req.start < 0 || req.end < req.start || req.end > source.length) {
        return { ...reject("INVALID_RANGE", `Invalid edit range [${req.start}, ${req.end}) for source length ${source.length}`), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      let text;
      if (kind === "delete") text = "";
      else {
        if (typeof req.text === "string") text = req.text;
        else {
          const decoded = requestBase64Decoded(req);
          if (decoded === null) return { ...reject("INVALID_EDIT", "edit text must be a string"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
          text = decoded;
        }
      }
      const candidate = source.slice(0, req.start) + text + source.slice(req.end);
      const commit = commitCandidate(candidate);
      if (!commit.ok) {
        return { ...commit, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      let hostResult = { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] };
      let added = [];
      if (req.run && typeof req.run === "object") {
        const runOp = { ...req.run, kind: "run" };
        const h = executeHost(runOp, requestId, hostFault, revision, source);
        hostResult = h.host;
        added = h.added;
      }
      return {
        ok: true,
        requestId,
        duplicate: false,
        status: "committed",
        revision,
        sourceHash,
        commit: { status: "committed", revision, sourceHash },
        host: hostResult,
        effectsAdded: added.length,
        ledgerLength: ledger.length,
        history: historyView(),
        diagnostics: [],
      };
    }
    if (kind === "run") {
      const stale = staleCheck(req.expectedRevision);
      if (!stale.ok) return { ...stale.result, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      const h = executeHost(req, requestId, hostFault, revision, source);
      const ok = h.host.status === "ok";
      return {
        ok,
        requestId,
        duplicate: false,
        status: ok ? "run_completed" : h.host.status === "denied" ? "run_denied" : "run_failed",
        revision,
        sourceHash,
        commit: { status: "none" },
        host: h.host,
        effectsAdded: h.added.length,
        ledgerLength: ledger.length,
        history: historyView(),
        code: ok ? null : (h.host.code ?? (h.host.status === "denied" ? "AUTHORITY_DENIED" : "HOST_FAILED")),
        message: ok ? null : (h.host.error ?? (h.host.violations[0] ?? "Host execution failed")),
      };
    }
    if (kind === "undo" || kind === "redo") {
      const stale = staleCheck(req.expectedRevision);
      if (!stale.ok) return { ...stale.result, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      if (kind === "undo") {
        if (undoStack.length === 0) return { ...reject("NOTHING_TO_UNDO", "Undo history is empty"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
        const prev = undoStack.pop();
        redoStack.push(currentSnapshot());
        ensureRevision(prev.source, prev.sourceHash);
        enforceHistoryBounds();
        return {
          ok: true, requestId, duplicate: false, status: "undone", revision, sourceHash,
          commit: { status: "none" }, host: { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] },
          effectsAdded: 0, ledgerLength: ledger.length, history: historyView(),
        };
      }
      if (redoStack.length === 0) return { ...reject("NOTHING_TO_REDO", "Redo history is empty"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      const next = redoStack.pop();
      undoStack.push(currentSnapshot());
      ensureRevision(next.source, next.sourceHash);
      enforceHistoryBounds();
      return {
        ok: true, requestId, duplicate: false, status: "redone", revision, sourceHash,
        commit: { status: "none" }, host: { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] },
        effectsAdded: 0, ledgerLength: ledger.length, history: historyView(),
      };
    }
    if (kind === "export") {
      if (req.expectedRevision !== undefined) {
        const stale = staleCheck(req.expectedRevision);
        if (!stale.ok) return { ...stale.result, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      return {
        ok: true, requestId, duplicate: false, status: "exported",
        revision, sourceHash, export: exportSnapshot(),
        commit: { status: "none" }, host: { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] },
        effectsAdded: 0, ledgerLength: ledger.length, history: historyView(),
      };
    }
    if (kind === "import") {
      const stale = staleCheck(req.expectedRevision);
      if (!stale.ok) return { ...stale.result, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      const snap = req.snapshot;
      if (!snap || typeof snap !== "object" || Array.isArray(snap)) return { ...reject("INVALID_EXPORT", "Import snapshot must be a plain object"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      const keys = Object.keys(snap);
      const allowed = ["schema", "source", "sourceHash"];
      if (keys.length !== allowed.length || !allowed.every((k) => keys.includes(k))) {
        return { ...reject("INVALID_EXPORT", `Import snapshot must contain exactly schema, source, sourceHash; found ${keys.join(",")}`), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      if (snap.schema !== EXPORT_SCHEMA) return { ...reject("INVALID_EXPORT", `Unsupported export schema '${snap.schema}'`), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      if (typeof snap.source !== "string") return { ...reject("INVALID_EXPORT", "Export source must be text"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      if (typeof snap.sourceHash !== "string" || snap.sourceHash !== sha256Text(snap.source)) {
        return { ...reject("EXPORT_HASH_MISMATCH", "Export sourceHash does not match source"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      const commit = commitCandidate(snap.source);
      if (!commit.ok) return { ...commit, requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      return {
        ok: true, requestId, duplicate: false, status: "imported", revision, sourceHash,
        commit: { status: "committed", revision, sourceHash },
        export: exportSnapshot(),
        host: { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] },
        effectsAdded: 0, ledgerLength: ledger.length, history: historyView(),
      };
    }
    if (kind === "prepare") {
      const op = req.operation;
      if (!op || typeof op !== "object" || !["edit", "delete", "run"].includes(op.kind)) {
        return { ...reject("INVALID_PREPARE", "prepare requires operation.kind in edit|delete|run"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      if (typeof op.expectedRevision !== "string" || op.expectedRevision.length === 0) {
        return { ...reject("MISSING_REVISION", "Prepared operation requires expectedRevision"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      return {
        ok: true, requestId, duplicate: false, status: "pending", pendingId: requestId,
        revision: beforeRev, sourceHash: beforeHash,
        commit: { status: "none" }, host: { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] },
        effectsAdded: 0, ledgerLength: ledger.length, history: beforeHistory,
      };
    }
    if (kind === "resolve") {
      const target = req.targetRequestId;
      if (typeof target !== "string") return { ...reject("UNKNOWN_PENDING", "resolve requires targetRequestId"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      const prec = requests.get(target);
      if (!pending.has(target)) {
        if (prec?.status === "canceled") {
          return { ok: false, requestId, duplicate: false, status: "cancelled", code: "CANCELLED", message: "Prepared request was cancelled", resolvedRequestId: target, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
        }
        const code = prec?.status === "completed" ? "ALREADY_RESOLVED" : "UNKNOWN_PENDING";
        return { ...reject(code, `No pending request '${target}'`), requestId, duplicate: false, resolvedRequestId: target, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      const p = pending.get(target);
      pending.delete(target);
      const targetResult = executeOperation(target, { ...p.operation, requestId: target }, hostFault);
      requests.set(target, { status: "completed", fingerprint: p.fingerprint, result: targetResult });
      return { ...targetResult, requestId, duplicate: false, resolvedRequestId: target };
    }
    if (kind === "cancel") {
      const target = req.targetRequestId;
      if (typeof target !== "string") return { ...reject("UNKNOWN_PENDING", "cancel requires targetRequestId"), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      if (!pending.has(target)) {
        const prec = requests.get(target);
        return { ...reject("NOT_PENDING", `No pending request '${target}' to cancel`, { targetStatus: prec?.status ?? "unknown" }), requestId, duplicate: false, targetRequestId: target, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
      }
      const p = pending.get(target);
      pending.delete(target);
      const canceledResult = { ok: false, status: "cancelled", code: "CANCELLED", message: "Prepared request was cancelled", requestId: target, duplicate: false };
      requests.set(target, { status: "canceled", fingerprint: p.fingerprint, result: canceledResult });
      return {
        ok: true, requestId, duplicate: false, status: "cancelled", cancelled: true, targetRequestId: target,
        revision: beforeRev, sourceHash: beforeHash,
        commit: { status: "none" }, host: { status: "skipped", executedCount: 0, totalActions: 0, failedIndex: null, unexecutedCount: 0, rolledBack: false, results: [], violations: [], error: null, code: null, actions: [] },
        effectsAdded: 0, ledgerLength: ledger.length, history: beforeHistory,
      };
    }
    return { ...reject("UNKNOWN_OPERATION", `Unknown operation kind '${String(kind)}'`), requestId, duplicate: false, revision: beforeRev, sourceHash: beforeHash, history: beforeHistory, ledgerLength: beforeLedger };
  }

  function apply(req, opts = {}) {
    if (!req || typeof req !== "object" || Array.isArray(req)) {
      return { ...reject("INVALID_REQUEST", "Request must be a plain object"), requestId: null, duplicate: false, revision, sourceHash, history: historyView(), ledgerLength: ledger.length };
    }
    if (!validateRequestId(req.requestId)) {
      return { ...reject("INVALID_REQUEST_ID", "requestId must be 1..128 chars of [A-Za-z0-9._:-]"), requestId: typeof req.requestId === "string" ? req.requestId : null, duplicate: false, revision, sourceHash, history: historyView(), ledgerLength: ledger.length };
    }
    const knownFields = operationFields(req);
    const fp = fingerprintOf(knownFields);
    const existing = requests.get(req.requestId);
    if (existing) {
      if (existing.fingerprint !== fp) {
        return { ...reject("REQUEST_ID_CONFLICT", `requestId '${req.requestId}' already used with a different payload`), requestId: req.requestId, duplicate: false, revision, sourceHash, history: historyView(), ledgerLength: ledger.length };
      }
      if (existing.status === "pending") {
        return { ok: true, requestId: req.requestId, duplicate: true, status: "pending", pendingId: req.requestId, revision, sourceHash, commit: { status: "none" }, host: { status: "skipped" }, effectsAdded: 0, ledgerLength: ledger.length, history: historyView() };
      }
      return { ...existing.result, duplicate: true, effectsAdded: 0, ledgerLength: ledger.length };
    }
    // For prepare we need the nested operation in fingerprint (operationFields includes operation object).
    if (req.kind === "prepare") {
      const op = req.operation;
      if (!op || typeof op !== "object" || !["edit", "delete", "run"].includes(op.kind)) {
        const res = { ...reject("INVALID_PREPARE", "prepare requires operation.kind in edit|delete|run"), requestId: req.requestId, duplicate: false, revision, sourceHash, history: historyView(), ledgerLength: ledger.length };
        requests.set(req.requestId, { status: "completed", fingerprint: fp, result: res });
        return res;
      }
      if (typeof op.expectedRevision !== "string" || op.expectedRevision.length === 0) {
        const res = { ...reject("MISSING_REVISION", "Prepared operation requires expectedRevision"), requestId: req.requestId, duplicate: false, revision, sourceHash, history: historyView(), ledgerLength: ledger.length };
        requests.set(req.requestId, { status: "completed", fingerprint: fp, result: res });
        return res;
      }
      pending.set(req.requestId, { requestId: req.requestId, operation: op, fingerprint: fp });
      const res = {
        ok: true, requestId: req.requestId, duplicate: false, status: "pending", pendingId: req.requestId,
        revision, sourceHash, commit: { status: "none" }, host: { status: "skipped" }, effectsAdded: 0, ledgerLength: ledger.length, history: historyView(),
      };
      requests.set(req.requestId, { status: "pending", fingerprint: fp, result: res });
      return res;
    }
    const res = executeOperation(req.requestId, knownFields, opts.hostFault ?? null);
    requests.set(req.requestId, { status: "completed", fingerprint: fp, result: res });
    return res;
  }

  return Object.freeze({
    apply,
    getState() {
      return Object.freeze({
        revision,
        sourceHash,
        source,
        generation,
        history: historyView(),
        pendingCount: pending.size,
        ledgerLength: ledger.length,
        grants: Object.freeze({
          allowedCapabilities: grants.allowedCapabilities,
          allowedEffects: grants.allowedEffects,
          maxActions: grants.maxActions,
          maxPayloadBytes: grants.maxPayloadBytes,
        }),
        export: exportSnapshot(),
      });
    },
    getExport() { return exportSnapshot(); },
    getLedger() { return ledger.map((e) => ({ ...e })); },
    getPendingIds() { return [...pending.keys()].sort(); },
    getRequestIds() { return [...requests.keys()].sort(); },
  });
}
