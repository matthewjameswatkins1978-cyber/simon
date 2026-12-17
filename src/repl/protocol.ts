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
  | "diff";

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
}

export const DEFAULT_SESSION_LIMITS: SessionLimits = {
  maxSessions: 16,
  maxSourceBytes: 65536,
  maxDefinitions: 128,
  maxHistory: 64,
  maxRetainedResultBytes: 65536,
  maxDiagnostics: 32,
  maxExportBytes: 65536,
};

export type DefinitionKind = "let" | "fn" | "type" | "on";

export interface SessionDefinition {
  readonly name: string;
  readonly kind: DefinitionKind;
  readonly source: string;
  readonly typeString?: string;
}

export interface SessionRequest {
  readonly requestId: string;
  readonly sessionId?: string;
  readonly expectedRevision?: string;
  readonly operation: SessionOperation;
  readonly arguments?: Readonly<Record<string, unknown>>;
}

export interface SessionResponse {
  readonly requestId: string;
  readonly sessionId: string;
  readonly operation: SessionOperation;
  readonly status: SessionStatus;
  readonly revision: string;
  readonly committed: boolean;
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
  readonly diff?: { readonly added: readonly string[]; readonly removed: readonly string[]; readonly changed: readonly string[] };
  readonly discovery?: { readonly compact: string; readonly full?: unknown };
  readonly error?: { readonly code: string; readonly message: string };
}

export interface OpenSessionOptions {
  readonly profile?: "reference" | "exhibit" | "pure";
  readonly withStdlib?: boolean;
  readonly presentationRole?: PresentationRole;
}
