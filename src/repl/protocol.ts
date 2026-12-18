import { Diagnostic, PlannedAction, ResourceMetrics, Span } from "../core/types.js";
import { RunOutcome } from "../host/runner.js";
import { ContractDiagnosticGuidance } from "../library/discovery.js";
import { PresentationResult, PresentationRole } from "./presentation.js";

export type SessionOperation =
  | "open"
  | "eval"
  | "define"
  | "replace"
  | "delete"
  | "check"
  | "inspect"
  | "describe"
  | "undo"
  | "redo"
  | "export"
  | "interrupt"
  | "reset"
  | "close"
  | "plan"
  | "diff"
  | "restore"
  | "refresh_dependencies";

export type SessionStatus =
  | "ok"
  | "validation_error"
  | "resource_exhausted"
  | "stale_revision"
  | "cancelled"
  | "host_effect_error"
  | "unsupported_operation"
  | "not_found";

export interface SessionLimits {
  readonly maxSessions: number;
  readonly maxSourceBytes: number;
  readonly maxDefinitions: number;
  readonly maxHistory: number;
  readonly maxRetainedResultBytes: number;
  readonly maxDiagnostics: number;
  readonly maxExportBytes: number;
  readonly maxRequestCache: number;
  readonly maxCancelledRequests: number;
  readonly maxEffectLedger: number;
  readonly maxEvictedRequestIds: number;
}

export const DEFAULT_SESSION_LIMITS: SessionLimits = {
  maxSessions: 16,
  maxSourceBytes: 65536,
  maxDefinitions: 128,
  maxHistory: 64,
  maxRetainedResultBytes: 65536,
  maxDiagnostics: 32,
  maxExportBytes: 65536,
  maxRequestCache: 128,
  maxCancelledRequests: 128,
  maxEffectLedger: 256,
  maxEvictedRequestIds: 512,
};

export type DefinitionKind = "import" | "let" | "fn" | "type" | "on";

export interface SessionDefinition {
  readonly name: string;
  readonly kind: DefinitionKind;
  readonly source: string;
  readonly typeString?: string;
}

export interface SessionRequest {
  readonly requestId: string;
  readonly requestSeq?: number;
  readonly sessionId?: string;
  readonly expectedRevision?: string;
  readonly expectedIncarnationId?: string;
  readonly operation: SessionOperation;
  readonly arguments?: Readonly<Record<string, unknown>>;
}

export interface SessionResponse {
  readonly requestId: string;
  readonly sessionId: string;
  readonly operation: SessionOperation;
  readonly status: SessionStatus;
  readonly revision: string;
  readonly incarnationId?: string;
  readonly generation?: number;
  readonly contentHash?: string;
  readonly committed: boolean;
  readonly commitStatus?: "committed" | "unchanged" | "failed";
  readonly hostEffectStatus?: "none" | "planned" | "ok" | "denied" | "failed" | "partial_failure";
  readonly duplicate?: boolean;
  readonly effectsAdded?: number;
  readonly highWaterSeq?: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly value?: unknown;
  readonly typeString?: string;
  readonly presentation?: PresentationResult;
  readonly actions?: readonly PlannedAction[];
  readonly actionSpans?: readonly (Span | null)[];
  readonly effectOutcome?: RunOutcome;
  readonly metrics?: ResourceMetrics;
  readonly diagnostics?: readonly Diagnostic[];
  readonly guidance?: readonly ContractDiagnosticGuidance[];
  readonly exportedSource?: string;
  readonly definitions?: readonly SessionDefinition[];
  readonly dependencies?: readonly { readonly moduleId: string; readonly version: string; readonly sourceDigest: string }[];
  readonly diff?: { readonly added: readonly string[]; readonly removed: readonly string[]; readonly changed: readonly string[] };
  readonly discovery?: { readonly compact: string; readonly full?: unknown };
  readonly error?: { readonly code: string; readonly message: string };
}

export interface OpenSessionOptions {
  readonly profile?: "reference" | "exhibit" | "pure" | "console";
  readonly withStdlib?: boolean;
  readonly presentationRole?: PresentationRole;
}

export function splitTopLevelDefinitions(source: string): SessionDefinition[] {
  const lines = source.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let inString = false;

    const isTopDecl = (line: string): boolean => {
      const tr = line.trim();
      if (tr.startsWith("|")) return false;
      return /^(module|import|(?:export\s+)?(?:type|fn)|let|on)\s+[a-zA-Z_][a-zA-Z0-9_]*/.test(tr);
    };

  for (const line of lines) {
    const trimmed = line.trim();
    if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0 && !inString && isTopDecl(line) && current.length > 0) {
      const joined = current.join("\n").trim();
      if (joined.length > 0) blocks.push(joined);
      current = [];
    }
    if (current.length === 0 && (trimmed.length === 0 || trimmed.startsWith("//"))) {
      continue;
    }
    current.push(line);
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === "/" && line[i + 1] === "/" && !inString) break;
      if (ch === '"' && line[i - 1] !== "\\") inString = !inString;
      if (inString) continue;
      if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === "(") parenDepth++;
      else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === "[") bracketDepth++;
      else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    }
  }
  const tail = current.join("\n").trim();
  if (tail.length > 0) blocks.push(tail);

  const defs: SessionDefinition[] = [];
  for (const b of blocks) {
    const m = b.match(/^(type|let|fn|on)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
    if (m) {
      defs.push({ kind: m[1] as DefinitionKind, name: m[2]!, source: b });
    }
  }
  return defs;
}
