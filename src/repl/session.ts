import { check, createMemoryModuleResolver } from "../core/index.js";
import { utf8ByteLength } from "../core/data.js";
import { plan } from "../core/eval.js";
import { sha256Hex } from "../core/hash.js";
import { inspect } from "../core/inspect.js";
import {
  CapabilityManifest,
  CheckedProgram,
  Diagnostic,
  LinkedModule,
  ModuleResolver,
  ModuleSource,
  PureLibrary,
  SimonType,
  typeToString,
} from "../core/types.js";
import { CONSOLE_MANIFEST, createConsoleHost } from "../host/console-capabilities.js";
import { createExhibitHost, EXHIBIT_MANIFEST } from "../host/exhibit-capabilities.js";
import { REFERENCE_MANIFEST } from "../host/reference-capabilities.js";
import { CapabilityExecutor, HostGrants, run } from "../host/runner.js";
import {
  createDefaultEcosystem,
  createLibraryIndex,
  formatModulesCompact,
  formatSearchHitsCompact,
  formatSymbolCompact,
  LibraryIndex,
  projectNativeSimonModule,
} from "../library/index.js";
import { ALL_STD_LIBRARIES } from "../stdlib/index.js";
import {
  createDefaultPresentationRegistry,
  PresentationRegistry,
  PresentationRole,
  resolvePresentation,
} from "./presentation.js";
import {
  DEFAULT_SESSION_LIMITS,
  DefinitionKind,
  SessionDefinition,
  SessionLimits,
  SessionRequest,
  SessionResponse,
  SessionStatus,
} from "./protocol.js";

interface DependencyDigestEntry {
  readonly moduleId: string;
  readonly version: string;
  readonly sourceDigest: string;
}

interface ResolvedClosure {
  readonly resolvedDependencies: ReadonlyMap<string, ModuleSource>;
  readonly linkedModules: readonly LinkedModule[];
  readonly dependencyDigests: readonly DependencyDigestEntry[];
}

const EMPTY_CLOSURE: ResolvedClosure = {
  resolvedDependencies: new Map(),
  linkedModules: [],
  dependencyDigests: [],
};

interface RevisionSnapshot {
  readonly revision: string;
  readonly generation: number;
  readonly contentHash: string;
  readonly definitions: readonly SessionDefinition[];
  readonly resolvedDependencies: ReadonlyMap<string, ModuleSource>;
  readonly linkedModules: readonly LinkedModule[];
  readonly dependencyDigests: readonly DependencyDigestEntry[];
  readonly lastEvaluatedSummary?: string;
}

interface RequestCacheEntry {
  readonly fingerprint: string;
  readonly response: SessionResponse;
}

interface EffectLedgerEntry {
  readonly requestId: string;
  readonly revision: string;
  readonly executedCount: number;
  readonly status: string;
}

interface SessionState {
  readonly sessionId: string;
  readonly incarnationId: string;
  readonly profile: "reference" | "exhibit" | "pure" | "console";
  readonly withStdlib: boolean;
  readonly manifest: CapabilityManifest;
  readonly libraries: readonly PureLibrary[];
  readonly moduleResolver?: ModuleResolver;
  readonly grants?: HostGrants;
  readonly executors?: Readonly<Record<string, CapabilityExecutor>>;
  generation: number;
  history: RevisionSnapshot[];
  historyIndex: number;
  pendingRequestId: string | null;
  cancelledRequests: Set<string>;
  requestCache: Map<string, RequestCacheEntry>;
  evictedRequestIds: Set<string>;
  dedupOverflowed: boolean;
  highWaterSeq: number;
  effectLedger: EffectLedgerEntry[];
  closed: boolean;
}

function emptyManifest(): CapabilityManifest {
  return { capabilities: new Map() };
}

function parseDefinitionHeader(rawSource: string): { readonly ok: true; readonly kind: DefinitionKind; readonly name: string; readonly source: string } | { readonly ok: false; readonly message: string } {
  const src = rawSource.trim();
  const impMatch = src.match(/^import\s+([a-zA-Z_][a-zA-Z0-9_.]*)(?:.*?\bas\s+([a-zA-Z_][a-zA-Z0-9_]*))?/);
  if (impMatch) return { ok: true, kind: "import", name: impMatch[2] ?? impMatch[1]!, source: src };
  const letMatch = src.match(/^let\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
  if (letMatch) return { ok: true, kind: "let", name: letMatch[1]!, source: src };
  const fnMatch = src.match(/^(?:export\s+)?fn\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
  if (fnMatch) return { ok: true, kind: "fn", name: fnMatch[1]!, source: src };
  const typeMatch = src.match(/^(?:export\s+)?type\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
  if (typeMatch) return { ok: true, kind: "type", name: typeMatch[1]!, source: src };
  const onMatch = src.match(/^on\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
  if (onMatch) return { ok: true, kind: "on", name: onMatch[1]!, source: src };
  return { ok: false, message: "Definition must begin with 'import <mod>', 'let <name> =', 'fn <name>(', 'type <Name> =', or 'on <event>('" };
}

export function buildModuleSource(defs: readonly SessionDefinition[], evalExpr?: string): string {
  const importDecls = defs.filter((d) => d.kind === "import").map((d) => d.source);
  const topDecls = defs.filter((d) => d.kind !== "let" && d.kind !== "import").map((d) => d.source);
  const letDecls = defs.filter((d) => d.kind === "let").map((d) => d.source);
  const parts: string[] = [...importDecls, ...topDecls];

  if (evalExpr !== undefined) {
    const bodyLines = [...letDecls, `let __repl_probe = ${evalExpr}`, `{ state: __repl_probe, actions: [] }`];
    parts.push(`on __repl_eval() -> { state: __repl_type, actions: list<action> } {\n  ${bodyLines.join("\n  ")}\n}`);
  } else if (letDecls.length > 0 || !defs.some((d) => d.kind === "on")) {
    const bodyLines = [...letDecls, `{ state: (), actions: [] }`];
    const fnName = defs.some((d) => d.kind === "on") ? "__repl_lets" : "__repl_idle";
    parts.push(`on ${fnName}() -> { state: unit, actions: list<action> } {\n  ${bodyLines.join("\n  ")}\n}`);
  }
  return parts.join("\n\n");
}

function pinImportSource(src: string, depsById: ReadonlyMap<string, DependencyDigestEntry>): string {
  const m = src.match(/^import\s+([a-zA-Z_][a-zA-Z0-9_.]*)(.*)$/);
  if (!m) return src;
  const modId = m[1]!;
  const rest = m[2] ?? "";
  if (rest.includes("@")) return src;
  const dep = depsById.get(modId);
  if (!dep) return src;
  return `import ${modId} @ "${dep.sourceDigest}"${rest}`;
}

function buildExportSource(
  defs: readonly SessionDefinition[],
  deps: readonly DependencyDigestEntry[] = []
): string {
  const depsById = new Map(deps.map((d) => [d.moduleId, d]));
  const importDecls = defs
    .filter((d) => d.kind === "import")
    .map((d) => (deps.length > 0 ? pinImportSource(d.source, depsById) : d.source));
  const topDecls = defs.filter((d) => d.kind !== "let" && d.kind !== "import").map((d) => d.source);
  const letDecls = defs.filter((d) => d.kind === "let").map((d) => d.source);
  if (letDecls.length === 0) {
    return [...importDecls, ...topDecls].join("\n\n");
  }
  const hasOn = defs.some((d) => d.kind === "on");
  if (hasOn) {
    return [...importDecls, ...topDecls, `// Session let bindings\nfn __session_bindings() -> unit {\n  ${letDecls.join("\n  ")}\n  ()\n}`].join("\n\n");
  }
  return [...importDecls, ...topDecls, `on main() -> { state: unit, actions: list<action> } {\n  ${letDecls.join("\n  ")}\n  { state: (), actions: [] }\n}`].join("\n\n");
}

function computeSnapshotHash(defs: readonly SessionDefinition[], deps: readonly DependencyDigestEntry[] = []): string {
  const payload =
    deps.length > 0
      ? JSON.stringify({
          source: buildExportSource(defs),
          deps: deps.map((d) => [d.moduleId, d.version, d.sourceDigest]),
        })
      : buildExportSource(defs);
  return `sha256:${sha256Hex(payload)}`;
}

function makeSnapshotResolver(pinned: ReadonlyMap<string, ModuleSource>): ModuleResolver | undefined {
  if (pinned.size === 0) return undefined;
  return createMemoryModuleResolver(Array.from(pinned.values()));
}

function makeLayeredResolver(
  pinned: ReadonlyMap<string, ModuleSource>,
  live?: ModuleResolver
): ModuleResolver | undefined {
  if (pinned.size === 0) return live;
  if (!live) return makeSnapshotResolver(pinned);
  return {
    resolve(moduleId: string) {
      return pinned.get(moduleId) ?? live.resolve(moduleId);
    },
  };
}

function extractResolvedClosure(checked: CheckedProgram): ResolvedClosure {
  if (!checked.linkedModules || checked.linkedModules.size === 0) return EMPTY_CLOSURE;
  const resolvedDependencies = new Map<string, ModuleSource>();
  const linkedModules: LinkedModule[] = [];
  const dependencyDigests: DependencyDigestEntry[] = [];
  const ids = Array.from(checked.linkedModules.keys())
    .filter((id) => id !== checked.moduleId)
    .sort();
  for (const id of ids) {
    const m = checked.linkedModules.get(id)!;
    linkedModules.push(m);
    dependencyDigests.push({
      moduleId: m.moduleId,
      version: m.version,
      sourceDigest: m.sourceDigest,
    });
    resolvedDependencies.set(
      m.moduleId,
      Object.freeze({
        moduleId: m.moduleId,
        source: m.source,
        version: m.version,
        expectedDigest: m.sourceDigest,
        ...(m.summary !== undefined ? { summary: m.summary } : {}),
        ...(m.domains !== undefined ? { domains: m.domains } : {}),
      })
    );
  }
  return { resolvedDependencies, linkedModules, dependencyDigests };
}

function makeRevisionToken(incarnationId: string, generation: number, contentHash: string): string {
  const shortHex = contentHash.startsWith("sha256:") ? contentHash.slice(7, 19) : contentHash.slice(0, 12);
  return `rev:${incarnationId}:${generation}:${shortHex}`;
}

function isValidRequestId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 128 && !/[\u0000-\u001f\u007f]/.test(id);
}

function canonicalRequestFingerprint(req: SessionRequest): string {
  return JSON.stringify({
    op: req.operation,
    seq: req.requestSeq ?? null,
    sid: req.sessionId ?? "",
    exp: req.expectedRevision ?? null,
    args: req.arguments ?? null,
  });
}

function inferExprTypeAndCheck(
  defs: readonly SessionDefinition[],
  expr: string,
  manifest: CapabilityManifest,
  libraries: readonly PureLibrary[],
  moduleResolver?: ModuleResolver
): {
  readonly checked: CheckedProgram;
  readonly inferredType?: SimonType;
  readonly expressionDiagnostics?: readonly Diagnostic[];
} {
  const importDecls = defs.filter((d) => d.kind === "import").map((d) => d.source);
  const topDecls = [...importDecls, ...defs.filter((d) => d.kind !== "let" && d.kind !== "import").map((d) => d.source)];
  const letDecls = defs.filter((d) => d.kind === "let").map((d) => d.source);
  const ctx = { manifest, libraries, ...(moduleResolver ? { moduleResolver } : {}) };

  // Probe inside a dummy fn/handler using block lets so check() infers __repl_probe's exact type
  const probePrefix = [...topDecls, `fn __repl_typecheck() -> unit {\n  ${[...letDecls, "let __repl_probe = "].join("\n  ")}`].join("\n\n");
  const probeSrc = probePrefix + expr + "\n  ()\n}";
  const probeChecked = check(probeSrc, ctx);

  let inferredType: SimonType | undefined;
  for (const meta of probeChecked.nodeMap.values()) {
    if (meta.kind === "LetStmt" && probeChecked.source.slice(meta.span.start, meta.span.end).startsWith("let __repl_probe")) {
      inferredType = meta.type;
      break;
    }
  }

  // Filter out the synthetic __repl_typecheck signature mismatch if expr parsed cleanly
  if (probeChecked.status !== "valid" || !inferredType) {
    // Keep checked.source and its node spans intact. Only the diagnostics
    // returned to expression clients use coordinates within their input.
    const start = probePrefix.length;
    const end = start + expr.length;
    const expressionDiagnostics = probeChecked.diagnostics.map((d) => {
      const span = d.span;
      if (d.moduleId || span.moduleId || span.start < start) return d;
      // An unfinished expression may consume the probe's trailing unit
      // literal. Report the end of the user's text, never the wrapper.
      const offset = Math.min(span.start, end) - start;
      const prefix = expr.slice(0, offset);
      const detail = span.start > end && d.code === "EMPTY_BLOCK"
        ? { code: "EXPECTED_EXPR", message: "Expected an expression at the end of the input",
            suggestions: ["Complete the expression after the operator"] }
        : {};
      return { ...d, ...detail, span: {
        start: offset, end: Math.min(span.end, end) - start,
        line: prefix.split("\n").length, col: offset - prefix.lastIndexOf("\n"),
      } };
    });
    return { checked: probeChecked, inferredType, expressionDiagnostics };
  }

  const typeStr = typeToString(inferredType);
  if (typeStr === "action") {
    const actSrc = [...topDecls, `on __repl_eval() -> list<action> {\n  ${[...letDecls, `[${expr}\n]`].join("\n  ")}\n}`].join("\n\n");
    return { checked: check(actSrc, ctx), inferredType };
  }

  // If expr is list<action>, run as stateless handler; otherwise wrap in { state, actions: [] }
  if (inferredType.kind === "list" && inferredType.item.kind === "action") {
    const listActSrc = [...topDecls, `on __repl_eval() -> list<action> {\n  ${[...letDecls, expr].join("\n  ")}\n}`].join("\n\n");
    return { checked: check(listActSrc, ctx), inferredType };
  }

  const evalSrc = [
    ...topDecls,
    `on __repl_eval() -> { state: ${typeStr}, actions: list<action> } {\n  ${[...letDecls, `let __repl_res = ${expr}`, `{ state: __repl_res, actions: [] }`].join("\n  ")}\n}`,
  ].join("\n\n");
  return { checked: check(evalSrc, ctx), inferredType };
}

export interface SessionManagerOptions {
  /** Optional pure libraries selected by a trusted host, never by request data. */
  readonly additionalLibraries?: readonly PureLibrary[];
  readonly limits?: Partial<SessionLimits>;
  readonly presentationRegistry?: PresentationRegistry;
  readonly libraryIndex?: LibraryIndex;
  readonly moduleResolver?: ModuleResolver;
  readonly nativeModules?: readonly LinkedModule[];
  readonly grants?: HostGrants;
  readonly executors?: Readonly<Record<string, CapabilityExecutor>>;
}

export interface SessionManager {
  readonly handle: (req: SessionRequest) => SessionResponse;
  readonly getSessionCount: () => number;
  readonly hasSession: (sessionId: string) => boolean;
}

export function createSessionManager(opts: SessionManagerOptions = {}): SessionManager {
  const limits: SessionLimits = { ...DEFAULT_SESSION_LIMITS, ...opts.limits };
  const presentationRegistry = opts.presentationRegistry ?? createDefaultPresentationRegistry();
  const baseEco = createDefaultEcosystem();
  const defaultEco = (() => {
    if (!opts.nativeModules || opts.nativeModules.length === 0) return baseEco;
    const modules = [...baseEco.modules];
    const entries = [...baseEco.entries];
    const contracts = new Map(baseEco.contracts);
    for (const nm of opts.nativeModules) {
      const p = projectNativeSimonModule(nm);
      modules.push(p.module);
      entries.push(...p.entries);
      for (const [k, v] of p.contracts) contracts.set(k, v);
    }
    return { modules, entries, contracts };
  })();
  const sessions = new Map<string, SessionState>();
  const openRequestCache = new Map<string, RequestCacheEntry>();
  const evictedOpenRequestIds = new Set<string>();
  const managerNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let nextSessionNum = 1;
  let nextIncarnationNum = 1;

  function recordEvicted(set: Set<string>, id: string, maxEntries: number): boolean {
    if (maxEntries <= 0) return true;
    let overflowed = false;
    if (set.size >= maxEntries) {
      overflowed = true;
      const oldest = set.values().next().value;
      if (oldest !== undefined) set.delete(oldest);
    }
    set.add(id);
    return overflowed;
  }

  function isMutatingOperation(op: SessionRequest["operation"]): boolean {
    return (
      op === "define" ||
      op === "replace" ||
      op === "delete" ||
      op === "reset" ||
      op === "undo" ||
      op === "redo" ||
      op === "restore" ||
      op === "refresh_dependencies"
    );
  }

  function recordCancelled(s: SessionState, id: string): void {
    if (limits.maxCancelledRequests <= 0) return;
    if (s.cancelledRequests.size >= limits.maxCancelledRequests) {
      const oldest = s.cancelledRequests.values().next().value;
      if (oldest !== undefined) s.cancelledRequests.delete(oldest);
    }
    s.cancelledRequests.add(id);
  }

  function makeIndex(s: SessionState): LibraryIndex {
    const current = s.history[s.historyIndex];
    const loadedNativeModules = (current?.definitions ?? [])
      .filter((d) => d.kind === "import")
      .map((d) => d.source.match(/^import\s+([a-zA-Z_][a-zA-Z0-9_.]*)/)?.[1])
      .filter((x): x is string => Boolean(x));

    const eco = (() => {
      const committedMods = current?.linkedModules ?? [];
      if (committedMods.length === 0) return defaultEco;
      const committedIds = new Set(committedMods.map((m) => m.moduleId));
      const modules = defaultEco.modules.filter((m) => !committedIds.has(m.moduleId));
      const entries = defaultEco.entries.filter((e) => !committedIds.has(e.moduleId));
      const contracts = new Map(defaultEco.contracts);
      for (const e of defaultEco.entries) {
        if (committedIds.has(e.moduleId)) contracts.delete(e.symbolId);
      }
      for (const nm of committedMods) {
        const p = projectNativeSimonModule(nm);
        modules.push(p.module);
        entries.push(...p.entries);
        for (const [k, v] of p.contracts) contracts.set(k, v);
      }
      return { modules, entries, contracts };
    })();

    return (
      opts.libraryIndex ??
      createLibraryIndex(eco, {
        loadedLibraries: s.libraries,
        loadedNativeModules,
        manifest: s.manifest,
        grants: s.grants,
      })
    );
  }

  function errResp(
    req: SessionRequest,
    sessionId: string,
    revision: string,
    status: SessionStatus,
    code: string,
    message: string,
    s?: SessionState
  ): SessionResponse {
    return {
      requestId: req.requestId,
      sessionId,
      operation: req.operation,
      status,
      revision,
      ...(s ? { incarnationId: s.incarnationId } : {}),
      committed: false,
      canUndo: s ? s.historyIndex > 0 : false,
      canRedo: s ? s.historyIndex < s.history.length - 1 : false,
      error: { code, message },
    };
  }

  function pushSnapshot(
    s: SessionState,
    defs: readonly SessionDefinition[],
    closure: ResolvedClosure = EMPTY_CLOSURE,
    summary?: string
  ): RevisionSnapshot {
    s.generation += 1;
    const contentHash = computeSnapshotHash(defs, closure.dependencyDigests);
    const revision = makeRevisionToken(s.incarnationId, s.generation, contentHash);
    const snap: RevisionSnapshot = {
      revision,
      generation: s.generation,
      contentHash,
      definitions: defs,
      resolvedDependencies: closure.resolvedDependencies,
      linkedModules: closure.linkedModules,
      dependencyDigests: closure.dependencyDigests,
      lastEvaluatedSummary: summary,
    };
    // Truncate redo branch on divergent commit
    const nextHistory = s.history.slice(0, s.historyIndex + 1);
    nextHistory.push(snap);
    // Keep at least the active committed snapshot even when maxHistory=0 (zero undo revisions).
    const maxSnapshots = Math.max(1, limits.maxHistory);
    while (nextHistory.length > maxSnapshots) {
      nextHistory.shift();
    }
    s.history = nextHistory;
    s.historyIndex = s.history.length - 1;
    return snap;
  }

  function cacheResponse(s: SessionState, req: SessionRequest, res: SessionResponse): SessionResponse {
    if (req.requestSeq !== undefined && req.requestSeq > s.highWaterSeq) {
      s.highWaterSeq = req.requestSeq;
    }
    const withInc: SessionResponse = {
      ...res,
      incarnationId: res.incarnationId ?? s.incarnationId,
      highWaterSeq: s.highWaterSeq,
    };
    if (req.operation === "interrupt") return withInc;
    if (s.requestCache.size >= limits.maxRequestCache) {
      const oldest = s.requestCache.keys().next().value;
      if (oldest !== undefined) {
        s.requestCache.delete(oldest);
        if (recordEvicted(s.evictedRequestIds, oldest, limits.maxEvictedRequestIds)) {
          s.dedupOverflowed = true;
        }
      }
    }
    s.requestCache.set(req.requestId, { fingerprint: canonicalRequestFingerprint(req), response: withInc });
    return withInc;
  }

  function checkCandidate(
    defs: readonly SessionDefinition[],
    s: SessionState,
    resolver: ModuleResolver | undefined
  ): CheckedProgram {
    const src = buildModuleSource(defs);
    const ctx = {
      manifest: s.manifest,
      libraries: s.libraries,
      ...(resolver ? { moduleResolver: resolver } : {}),
    };
    if (src.trim().length === 0) {
      return check("on __repl_idle() -> { state: unit, actions: list<action> } { { state: (), actions: [] } }", ctx);
    }
    return check(src, ctx);
  }

  return {
    getSessionCount: () => sessions.size,
    hasSession: (id: string) => sessions.has(id),

    handle(req: SessionRequest): SessionResponse {
      if (!isValidRequestId(req.requestId)) {
        return errResp(req, req.sessionId ?? "", "rev:0:none", "validation_error", "INVALID_REQUEST_ID", "requestId must be non-empty <= 128 chars without control characters");
      }

      if (req.operation === "open") {
        const cachedOpen = openRequestCache.get(req.requestId);
        if (cachedOpen) {
          const fp = canonicalRequestFingerprint(req);
          if (cachedOpen.fingerprint !== fp) {
            return errResp(req, req.sessionId ?? "", "rev:0:none", "validation_error", "REQUEST_ID_CONFLICT", `RequestId '${req.requestId}' already used with a different open payload`);
          }
          return { ...cachedOpen.response, duplicate: true, effectsAdded: 0 };
        }
        if (evictedOpenRequestIds.has(req.requestId)) {
          return errResp(req, req.sessionId ?? "", "rev:0:none", "validation_error", "REQUEST_ID_EXPIRED", `RequestId '${req.requestId}' was evicted from bounded openRequestCache; issue a fresh requestId`);
        }
        if (sessions.size >= limits.maxSessions) {
          return errResp(req, req.sessionId ?? "", "rev:0:none", "resource_exhausted", "SESSION_LIMIT", `Active sessions (${sessions.size}) reached maxSessions (${limits.maxSessions})`);
        }
        if (req.sessionId !== undefined && req.sessionId.length > 0 && sessions.has(req.sessionId)) {
          return errResp(
            req,
            req.sessionId,
            "rev:0:none",
            "validation_error",
            "SESSION_ID_CONFLICT",
            `Session '${req.sessionId}' already exists`
          );
        }
        let sessionId = req.sessionId;
        if (!sessionId) {
          while (sessions.has(`repl-${nextSessionNum}`)) nextSessionNum++;
          sessionId = `repl-${nextSessionNum++}`;
        }
        if (req.requestSeq !== undefined && (!Number.isSafeInteger(req.requestSeq) || req.requestSeq <= 0)) {
          return errResp(req, sessionId, "rev:0:none", "validation_error", "INVALID_REQUEST_SEQ", "requestSeq must be a positive safe integer");
        }
        const incarnationId = `${managerNonce}-${nextIncarnationNum++}`;
        const args = req.arguments ?? {};
        const profile = (args.profile as "reference" | "exhibit" | "pure" | "console" | undefined) ?? "reference";
        const withStdlib = args.withStdlib !== false;
        const manifest =
          profile === "pure"
            ? emptyManifest()
            : profile === "exhibit"
              ? EXHIBIT_MANIFEST
              : profile === "console"
                ? CONSOLE_MANIFEST
                : REFERENCE_MANIFEST;
        const libraries = withStdlib ? [...ALL_STD_LIBRARIES, ...(opts.additionalLibraries ?? [])] : [];

        let grants = opts.grants;
        let executors = opts.executors;
        if (!grants && !executors && profile === "exhibit") {
          const eh = createExhibitHost();
          grants = eh.grants;
          executors = eh.executors;
        } else if (!grants && !executors && profile === "console") {
          const ch = createConsoleHost();
          grants = ch.grants;
          executors = ch.executors;
        }

        const initHash = computeSnapshotHash([]);
        const initRev = makeRevisionToken(incarnationId, 1, initHash);
        const initSnap: RevisionSnapshot = {
          revision: initRev,
          generation: 1,
          contentHash: initHash,
          definitions: [],
          resolvedDependencies: EMPTY_CLOSURE.resolvedDependencies,
          linkedModules: EMPTY_CLOSURE.linkedModules,
          dependencyDigests: EMPTY_CLOSURE.dependencyDigests,
        };
        const st: SessionState = {
          sessionId,
          incarnationId,
          profile,
          withStdlib,
          manifest,
          libraries,
          ...(args.moduleResolver ? { moduleResolver: args.moduleResolver as ModuleResolver } : {}),
          grants,
          executors,
          generation: 1,
          history: [initSnap],
          historyIndex: 0,
          pendingRequestId: null,
          cancelledRequests: new Set(),
          requestCache: new Map(),
          evictedRequestIds: new Set(),
          dedupOverflowed: false,
          highWaterSeq: req.requestSeq ?? 0,
          effectLedger: [],
          closed: false,
        };
        sessions.set(sessionId, st);
        const openResp: SessionResponse = {
          requestId: req.requestId,
          sessionId,
          incarnationId,
          operation: "open",
          status: "ok",
          revision: initSnap.revision,
          generation: initSnap.generation,
          contentHash: initSnap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: false,
          canRedo: false,
          definitions: [],
        };
        if (openRequestCache.size >= limits.maxRequestCache) {
          const oldest = openRequestCache.keys().next().value;
          if (oldest !== undefined) {
            openRequestCache.delete(oldest);
            recordEvicted(evictedOpenRequestIds, oldest, limits.maxEvictedRequestIds);
          }
        }
        openRequestCache.set(req.requestId, { fingerprint: canonicalRequestFingerprint(req), response: openResp });
        return cacheResponse(st, req, openResp);
      }

      const sid = req.sessionId ?? "";
      const s = sessions.get(sid);
      if (!s || s.closed) {
        return errResp(req, sid, "rev:0:none", "not_found", "SESSION_NOT_FOUND", `Session '${sid}' is not open`);
      }

      const current = s.history[s.historyIndex]!;

      // Idempotency & conflict guard
      const cached = s.requestCache.get(req.requestId);
      if (cached) {
        const fp = canonicalRequestFingerprint(req);
        if (cached.fingerprint !== fp) {
          return errResp(req, sid, current.revision, "validation_error", "REQUEST_ID_CONFLICT", `RequestId '${req.requestId}' already used with a different payload`, s);
        }
        return { ...cached.response, duplicate: true, effectsAdded: 0 };
      }

      if (req.operation !== "interrupt") {
        if (req.requestSeq !== undefined) {
          if (!Number.isSafeInteger(req.requestSeq) || req.requestSeq <= 0) {
            return errResp(req, sid, current.revision, "validation_error", "INVALID_REQUEST_SEQ", "requestSeq must be a positive safe integer", s);
          }
          if (req.requestSeq <= s.highWaterSeq) {
            return errResp(
              req,
              sid,
              current.revision,
              "validation_error",
              "REQUEST_ID_EXPIRED",
              `Request sequence ${req.requestSeq} <= highWaterSeq ${s.highWaterSeq}`,
              s
            );
          }
        } else {
          if (s.evictedRequestIds.has(req.requestId) || s.effectLedger.some((e) => e.requestId === req.requestId)) {
            return errResp(
              req,
              sid,
              current.revision,
              "validation_error",
              "REQUEST_ID_EXPIRED",
              `RequestId '${req.requestId}' is outside the bounded deduplication window and cannot be safely retried`,
              s
            );
          }
          const isEffectExec = req.operation === "plan" && Boolean(req.arguments?.execute);
          if (s.dedupOverflowed && (isMutatingOperation(req.operation) || isEffectExec)) {
            return errResp(
              req,
              sid,
              current.revision,
              "validation_error",
              "DEDUP_WINDOW_EXHAUSTED",
              "Bounded deduplication window overflowed; supply monotonic requestSeq > highWaterSeq or open a new session incarnation",
              s
            );
          }
        }
      }

      if (req.operation === "interrupt") {
        const targetId = (req.arguments?.targetRequestId as string | undefined) ?? s.pendingRequestId;
        if (targetId) recordCancelled(s, targetId);
        s.pendingRequestId = null;
        return {
          requestId: req.requestId,
          sessionId: sid,
          incarnationId: s.incarnationId,
          operation: "interrupt",
          status: "cancelled",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
        };
      }

      if (s.cancelledRequests.has(req.requestId)) {
        return errResp(req, sid, current.revision, "cancelled", "REQUEST_CANCELLED", "Request was cancelled", s);
      }

      if (req.expectedIncarnationId !== undefined && req.expectedIncarnationId !== s.incarnationId) {
        return errResp(
          req,
          sid,
          current.revision,
          "stale_revision",
          "STALE_INCARNATION",
          `Expected incarnation ${req.expectedIncarnationId}, current is ${s.incarnationId}`,
          s
        );
      }

      const requiresRevision =
        isMutatingOperation(req.operation) || (req.operation === "plan" && Boolean(req.arguments?.execute));
      if (requiresRevision && req.expectedRevision === undefined) {
        return errResp(
          req,
          sid,
          current.revision,
          "validation_error",
          "MISSING_REVISION",
          `Operation '${req.operation}' requires expectedRevision for incarnation/revision protection`,
          s
        );
      }

      if (req.expectedRevision !== undefined && req.expectedRevision !== current.revision) {
        return errResp(
          req,
          sid,
          current.revision,
          "stale_revision",
          "STALE_REVISION",
          `Expected revision ${req.expectedRevision}, current is ${current.revision}`,
          s
        );
      }

      if (s.pendingRequestId !== null && s.pendingRequestId !== req.requestId) {
        return errResp(req, sid, current.revision, "resource_exhausted", "CONCURRENT_REQUEST", "Another operation is already pending on this session", s);
      }

      if (req.operation === "close") {
        s.closed = true;
        s.history = [];
        s.cancelledRequests.clear();
        s.evictedRequestIds.clear();
        sessions.delete(sid);
        return {
          requestId: req.requestId,
          sessionId: sid,
          incarnationId: s.incarnationId,
          operation: "close",
          status: "ok",
          revision: current.revision,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: false,
          canRedo: false,
        };
      }

      if (req.operation === "reset") {
        const snap = pushSnapshot(s, []);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          incarnationId: s.incarnationId,
          operation: "reset",
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: [],
        });
      }

      if (req.operation === "undo") {
        if (s.historyIndex === 0) {
          return errResp(req, sid, current.revision, "validation_error", "NOTHING_TO_UNDO", "Already at initial revision", s);
        }
        s.historyIndex -= 1;
        s.generation += 1;
        const prevSnap = s.history[s.historyIndex]!;
        const newRev = makeRevisionToken(s.incarnationId, s.generation, prevSnap.contentHash);
        const updatedSnap: RevisionSnapshot = { ...prevSnap, revision: newRev, generation: s.generation };
        s.history[s.historyIndex] = updatedSnap;
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "undo",
          status: "ok",
          revision: updatedSnap.revision,
          generation: updatedSnap.generation,
          contentHash: updatedSnap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          definitions: updatedSnap.definitions,
        });
      }

      if (req.operation === "redo") {
        if (s.historyIndex >= s.history.length - 1) {
          return errResp(req, sid, current.revision, "validation_error", "NOTHING_TO_REDO", "No redo revision available", s);
        }
        s.historyIndex += 1;
        s.generation += 1;
        const nextSnap = s.history[s.historyIndex]!;
        const newRev = makeRevisionToken(s.incarnationId, s.generation, nextSnap.contentHash);
        const updatedSnap: RevisionSnapshot = { ...nextSnap, revision: newRev, generation: s.generation };
        s.history[s.historyIndex] = updatedSnap;
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "redo",
          status: "ok",
          revision: updatedSnap.revision,
          generation: updatedSnap.generation,
          contentHash: updatedSnap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          definitions: updatedSnap.definitions,
        });
      }

      if (req.operation === "restore") {
        const rawDefs = req.arguments?.definitions;
        if (!Array.isArray(rawDefs) || rawDefs.length > limits.maxDefinitions) {
          return errResp(req, sid, current.revision, "validation_error", "INVALID_RESTORE", "restore requires bounded definitions array", s);
        }
        const restoredDefs: SessionDefinition[] = [];
        for (const item of rawDefs) {
          if (!item || typeof item !== "object") return errResp(req, sid, current.revision, "validation_error", "INVALID_RESTORE", "Invalid definition entry", s);
          const parsed = parseDefinitionHeader(String((item as { source?: unknown }).source ?? ""));
          if (!parsed.ok) return cacheResponse(s, req, errResp(req, sid, current.revision, "validation_error", "INVALID_RESTORE", parsed.message, s));
          restoredDefs.push({ name: parsed.name, kind: parsed.kind, source: parsed.source });
        }
        const totalBytes = utf8ByteLength(buildModuleSource(restoredDefs));
        if (totalBytes > limits.maxSourceBytes) {
          return cacheResponse(
            s,
            req,
            errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Restored source (${totalBytes} B) exceeds maxSourceBytes (${limits.maxSourceBytes})`, s)
          );
        }
        const checked = checkCandidate(restoredDefs, s, s.moduleResolver ?? opts.moduleResolver);
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "restore",
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked.diagnostics.slice(0, limits.maxDiagnostics),
            guidance: checked.diagnostics.slice(0, limits.maxDiagnostics).map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
            error: {
              code: checked.status === "incomplete" ? "CHECK_INCOMPLETE" : "INVALID_RESTORE",
              message: "Restored definitions failed check()",
            },
          });
        }
        const closure = extractResolvedClosure(checked);
        const snap = pushSnapshot(s, restoredDefs, closure);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "restore",
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: restoredDefs,
          ...(snap.dependencyDigests.length > 0 ? { dependencies: snap.dependencyDigests } : {}),
        });
      }

      if (req.operation === "refresh_dependencies") {
        const checked = checkCandidate(current.definitions, s, s.moduleResolver ?? opts.moduleResolver);
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "refresh_dependencies",
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked.diagnostics.slice(0, limits.maxDiagnostics),
            guidance: checked.diagnostics.slice(0, limits.maxDiagnostics).map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
            error: {
              code: "REFRESH_DEPENDENCIES_FAILED",
              message: "Dependency refresh failed type/link check; previous committed revision preserved",
            },
          });
        }
        const nextClosure = extractResolvedClosure(checked);
        const oldMap = new Map(current.dependencyDigests.map((d) => [d.moduleId, d.sourceDigest]));
        const newMap = new Map(nextClosure.dependencyDigests.map((d) => [d.moduleId, d.sourceDigest]));
        const added: string[] = [];
        const removed: string[] = [];
        const changed: string[] = [];
        for (const [id, dig] of newMap) {
          if (!oldMap.has(id)) added.push(id);
          else if (oldMap.get(id) !== dig) changed.push(id);
        }
        for (const id of oldMap.keys()) {
          if (!newMap.has(id)) removed.push(id);
        }
        if (added.length === 0 && removed.length === 0 && changed.length === 0) {
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "refresh_dependencies",
            status: "ok",
            revision: current.revision,
            generation: current.generation,
            contentHash: current.contentHash,
            committed: false,
            commitStatus: "unchanged",
            hostEffectStatus: "none",
            effectsAdded: 0,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            definitions: current.definitions,
            ...(current.dependencyDigests.length > 0 ? { dependencies: current.dependencyDigests } : {}),
            diff: { added, removed, changed },
          });
        }
        const snap = pushSnapshot(s, current.definitions, nextClosure);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "refresh_dependencies",
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: current.definitions,
          ...(snap.dependencyDigests.length > 0 ? { dependencies: snap.dependencyDigests } : {}),
          diff: { added, removed, changed },
        });
      }

      if (req.operation === "export") {
        const exportedSource = buildExportSource(current.definitions, current.dependencyDigests);
        if (utf8ByteLength(exportedSource) > limits.maxExportBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "EXPORT_TOO_LARGE", "Exported source exceeds maxExportBytes", s);
        }
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "export",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          exportedSource,
          definitions: current.definitions,
          ...(current.dependencyDigests.length > 0 ? { dependencies: current.dependencyDigests } : {}),
        };
      }

      if (req.operation === "inspect") {
        const checked = checkCandidate(current.definitions, s, makeSnapshotResolver(current.resolvedDependencies));
        const queryKind = (req.arguments?.kind as "summary" | "capabilities" | "holes" | undefined) ?? "summary";
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "inspect",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          definitions: current.definitions,
          value: inspect(checked, { kind: queryKind }),
        };
      }

      if (req.operation === "describe") {
        const idx = makeIndex(s);
        const symbol = req.arguments?.symbol as string | undefined;
        const queryText = req.arguments?.query as string | undefined;
        const domain = req.arguments?.domain as string | undefined;
        const includeFull = Boolean(req.arguments?.full);
        if (symbol) {
          const desc = idx.describeSymbol(symbol);
          if (!desc) {
            return errResp(req, sid, current.revision, "not_found", "SYMBOL_NOT_FOUND", `Symbol '${symbol}' not found`, s);
          }
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "describe",
            status: "ok",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            discovery: { compact: formatSymbolCompact(desc), ...(includeFull ? { full: desc } : {}) },
          };
        }
        if (queryText || domain) {
          const hits = idx.searchSymbols({ text: queryText, domain, limit: 8 });
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "describe",
            status: "ok",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            discovery: { compact: formatSearchHitsCompact(hits), ...(includeFull ? { full: hits } : {}) },
          };
        }
        const mods = idx.listModules();
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "describe",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          discovery: { compact: formatModulesCompact(mods), ...(includeFull ? { full: mods } : {}) },
        };
      }

      if (req.operation === "define" || req.operation === "replace" || req.operation === "delete") {
        if (req.operation === "delete") {
          const name = String(req.arguments?.name ?? "");
          const exists = current.definitions.some((d) => d.name === name);
          if (!exists) {
            return errResp(req, sid, current.revision, "not_found", "DEFINITION_NOT_FOUND", `Definition '${name}' not found`, s);
          }
          const nextDefs = current.definitions.filter((d) => d.name !== name);
          const checked = checkCandidate(nextDefs, s, makeSnapshotResolver(current.resolvedDependencies));
          if (checked.status !== "valid") {
            const idx = makeIndex(s);
            return {
              requestId: req.requestId,
              sessionId: sid,
              operation: "delete",
              status: "validation_error",
              revision: current.revision,
              committed: false,
              canUndo: s.historyIndex > 0,
              canRedo: s.historyIndex < s.history.length - 1,
              diagnostics: checked.diagnostics,
              guidance: checked.diagnostics.map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
            };
          }
          const closure = extractResolvedClosure(checked);
          const snap = pushSnapshot(s, nextDefs, closure);
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "delete",
            status: "ok",
            revision: snap.revision,
            generation: snap.generation,
            contentHash: snap.contentHash,
            committed: true,
            commitStatus: "committed",
            hostEffectStatus: "none",
            effectsAdded: 0,
            canUndo: s.historyIndex > 0,
            canRedo: false,
            definitions: nextDefs,
            ...(snap.dependencyDigests.length > 0 ? { dependencies: snap.dependencyDigests } : {}),
          });
        }

        const rawSource = String(req.arguments?.source ?? "");
        if (utf8ByteLength(rawSource) > limits.maxSourceBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Definition exceeds maxSourceBytes (${limits.maxSourceBytes})`, s);
        }
        const parsedDef = parseDefinitionHeader(rawSource);
        if (!parsedDef.ok) {
          return errResp(req, sid, current.revision, "validation_error", "INVALID_DEFINITION", parsedDef.message, s);
        }

        const existingIdx = current.definitions.findIndex((d) => d.name === parsedDef.name && d.kind === parsedDef.kind);
        if (req.operation === "define" && existingIdx !== -1) {
          return errResp(req, sid, current.revision, "validation_error", "DUPLICATE_DEFINITION", `Definition '${parsedDef.name}' already exists; use 'replace'`, s);
        }
        if (req.operation === "replace" && existingIdx === -1) {
          return errResp(req, sid, current.revision, "not_found", "DEFINITION_NOT_FOUND", `Definition '${parsedDef.name}' does not exist to replace`, s);
        }
        if (req.operation === "define" && current.definitions.length >= limits.maxDefinitions) {
          return errResp(req, sid, current.revision, "resource_exhausted", "DEFINITION_LIMIT", `Reached maxDefinitions (${limits.maxDefinitions})`, s);
        }

        const newDef: SessionDefinition = { name: parsedDef.name, kind: parsedDef.kind, source: parsedDef.source };
        const nextDefs =
          req.operation === "replace"
            ? current.definitions.map((d, i) => (i === existingIdx ? newDef : d))
            : [...current.definitions, newDef];

        const totalBytes = utf8ByteLength(buildModuleSource(nextDefs));
        if (totalBytes > limits.maxSourceBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Session source (${totalBytes} B) exceeds maxSourceBytes (${limits.maxSourceBytes})`, s);
        }

        const checked = checkCandidate(nextDefs, s, makeLayeredResolver(current.resolvedDependencies, s.moduleResolver ?? opts.moduleResolver));
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: req.operation,
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked.diagnostics.slice(0, limits.maxDiagnostics),
            guidance: checked.diagnostics.slice(0, limits.maxDiagnostics).map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
          };
        }

        const closure = extractResolvedClosure(checked);
        const snap = pushSnapshot(s, nextDefs, closure);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: req.operation,
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: nextDefs,
          ...(snap.dependencyDigests.length > 0 ? { dependencies: snap.dependencyDigests } : {}),
        });
      }

      if (req.operation === "check" || req.operation === "eval" || req.operation === "plan") {
        const expr = req.arguments?.expr !== undefined ? String(req.arguments.expr) : undefined;
        if (expr !== undefined && utf8ByteLength(expr) > limits.maxSourceBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Expression exceeds maxSourceBytes (${limits.maxSourceBytes})`, s);
        }
        const pinnedResolver = makeSnapshotResolver(current.resolvedDependencies);

        if (req.operation === "check") {
          const probe = expr === undefined ? undefined
            : inferExprTypeAndCheck(current.definitions, expr, s.manifest, s.libraries, pinnedResolver);
          const checked = probe?.checked ?? checkCandidate(current.definitions, s, pinnedResolver);
          const diagnostics = probe?.expressionDiagnostics ?? checked.diagnostics;
          const idx = makeIndex(s);
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "check",
            ...(checked.status === "valid" && probe?.inferredType
              ? { typeString: typeToString(probe.inferredType) } : {}),
            status: checked.status === "valid" ? "ok" : "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics,
            guidance: diagnostics.map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
          };
        }

        if (req.operation === "plan") {
          const eventName = String(req.arguments?.event ?? "");
          const payload = req.arguments?.payload ?? null;
          const state = req.arguments?.state ?? null;
          const execute = Boolean(req.arguments?.execute);
          const checked = checkCandidate(current.definitions, s, pinnedResolver);
          if (checked.status !== "valid") {
            const idx = makeIndex(s);
            return {
              requestId: req.requestId,
              sessionId: sid,
              operation: "plan",
              status: "validation_error",
              revision: current.revision,
              committed: false,
              canUndo: s.historyIndex > 0,
              canRedo: s.historyIndex < s.history.length - 1,
              diagnostics: checked.diagnostics,
              guidance: checked.diagnostics.map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
            };
          }
          const planned = plan(checked, eventName, payload, state);
          if (!planned.ok) {
            const isResource = planned.error.code === "FUEL_EXHAUSTED" || planned.error.code === "ALLOCATION_LIMIT" || planned.error.code === "CALL_DEPTH_EXCEEDED";
            return {
              requestId: req.requestId,
              sessionId: sid,
              operation: "plan",
              status: isResource ? "resource_exhausted" : "validation_error",
              revision: current.revision,
              committed: false,
              canUndo: s.historyIndex > 0,
              canRedo: s.historyIndex < s.history.length - 1,
              metrics: planned.metrics,
              error: { code: planned.error.code, message: planned.error.message },
            };
          }
          let effectOutcome = undefined;
          if (execute) {
            if (!s.grants || !s.executors) {
              return {
                requestId: req.requestId,
                sessionId: sid,
                operation: "plan",
                status: "host_effect_error",
                revision: current.revision,
                committed: false,
                canUndo: s.historyIndex > 0,
                canRedo: s.historyIndex < s.history.length - 1,
                value: planned.state,
                actions: planned.actions,
                actionSpans: planned.actionSpans,
                metrics: planned.metrics,
                error: { code: "NO_HOST_GRANTS", message: "Host execution requested without configured HostGrants/executors" },
              };
            }
            effectOutcome = run(planned, s.manifest, s.grants, s.executors);
            if (s.effectLedger.length >= limits.maxEffectLedger) s.effectLedger.shift();
            s.effectLedger.push({
              requestId: req.requestId,
              revision: current.revision,
              executedCount: effectOutcome.executedCount,
              status: effectOutcome.status,
            });
          }
          const hostEffectStatus: SessionResponse["hostEffectStatus"] = !execute
            ? planned.actions.length > 0
              ? "planned"
              : "none"
            : effectOutcome!.status === "ok"
              ? "ok"
              : effectOutcome!.status === "denied"
                ? "denied"
                : effectOutcome!.status === "partial_failure"
                  ? "partial_failure"
                  : "failed";

          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "plan",
            status: effectOutcome && effectOutcome.status !== "ok" ? "host_effect_error" : "ok",
            revision: current.revision,
            generation: current.generation,
            contentHash: current.contentHash,
            committed: false,
            commitStatus: "unchanged",
            hostEffectStatus,
            effectsAdded: effectOutcome ? effectOutcome.executedCount : 0,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            value: planned.state,
            actions: planned.actions,
            actionSpans: planned.actionSpans,
            effectOutcome,
            metrics: planned.metrics,
          });
        }

        // operation === "eval"
        if (!expr || expr.trim().length === 0) {
          return errResp(req, sid, current.revision, "validation_error", "EMPTY_EXPR", "Expected expression to evaluate", s);
        }
        const { checked, inferredType, expressionDiagnostics } = inferExprTypeAndCheck(
          current.definitions,
          expr,
          s.manifest,
          s.libraries,
          pinnedResolver
        );
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          const diagnostics = (expressionDiagnostics ?? checked.diagnostics).slice(0, limits.maxDiagnostics);
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "eval",
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics,
            guidance: diagnostics.map((d) => idx.diagnoseWithContract(d, undefined, current.revision)),
          };
        }
        const planned = plan(checked, "__repl_eval", null, null);
        if (!planned.ok) {
          const isResource = planned.error.code === "FUEL_EXHAUSTED" || planned.error.code === "ALLOCATION_LIMIT" || planned.error.code === "CALL_DEPTH_EXCEEDED" || planned.error.code === "LIST_TOO_LONG" || planned.error.code === "STATE_TOO_LARGE";
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "eval",
            status: isResource ? "resource_exhausted" : "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            metrics: planned.metrics,
            error: { code: planned.error.code, message: planned.error.message },
          };
        }

        const resultValue = planned.actions.length > 0 ? planned.actions : planned.state;
        const resultBytes = utf8ByteLength(JSON.stringify(resultValue) ?? "");
        if (resultBytes > limits.maxRetainedResultBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "RESULT_TOO_LARGE", `Evaluated result (${resultBytes} B) exceeds maxRetainedResultBytes (${limits.maxRetainedResultBytes})`, s);
        }

        const explicitRole = req.arguments?.presentationRole as PresentationRole | undefined;
        const presentation = resolvePresentation(resultValue, inferredType, presentationRegistry, s.grants, explicitRole);

        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "eval",
          status: "ok",
          revision: current.revision,
          generation: current.generation,
          contentHash: current.contentHash,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          value: resultValue,
          typeString: inferredType ? typeToString(inferredType) : undefined,
          presentation,
          actions: planned.actions,
          actionSpans: planned.actionSpans,
          metrics: planned.metrics,
        });
      }

      if (req.operation === "diff") {
        const targetIdx = Math.max(0, s.historyIndex - 1);
        const prev = s.history[targetIdx]!;
        const prevMap = new Map(prev.definitions.map((d) => [`${d.kind}:${d.name}`, d.source]));
        const curMap = new Map(current.definitions.map((d) => [`${d.kind}:${d.name}`, d.source]));
        const added: string[] = [];
        const removed: string[] = [];
        const changed: string[] = [];
        for (const [k, src] of curMap) {
          if (!prevMap.has(k)) added.push(k);
          else if (prevMap.get(k) !== src) changed.push(k);
        }
        for (const k of prevMap.keys()) {
          if (!curMap.has(k)) removed.push(k);
        }
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "diff",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          diff: { added, removed, changed },
        };
      }

      return errResp(req, sid, current.revision, "unsupported_operation", "UNSUPPORTED_OPERATION", `Unsupported operation '${String(req.operation)}'`, s);
    },
  };
}
