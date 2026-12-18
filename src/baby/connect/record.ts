/**
 * Simon Baby Connect — recording and deterministic replay.
 *
 * A recording captures the canonical request fingerprint and the deterministic
 * outcome (trace hash + outputs). `verifyReplay` re-executes the request and
 * checks the outcome; because the engine is deterministic and seeded, replay
 * equality is testable. Recordings are plain JSON-safe data and never carry
 * authority, capabilities or media handles.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { sha256Hex } from "../../core/hash.js";
import { executePatch, type ExecuteRequest, type ExecutionResult, type SignalValue } from "./execute.js";

export const RECORDING_SCHEMA = "simon.connect.recording.v1";

export interface ExecutionRecording {
  readonly schema: typeof RECORDING_SCHEMA;
  /** Canonical fingerprint of the execution request (graph, inputs, events, budget). */
  readonly requestFingerprint: string;
  readonly traceHash: string;
  readonly outputs: Readonly<Record<string, SignalValue>>;
  readonly steps: number;
  readonly workUnits: number;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/**
 * Fingerprint of everything that can affect the result. Excludes host kernels
 * and grants on purpose: those are authority, not data, and must never leak
 * into a portable recording.
 */
export function fingerprintRequest(request: ExecuteRequest): string {
  return sha256Hex(
    canonicalJson({
      graph: request.graph,
      inputs: request.inputs ? [...request.inputs.entries()] : null,
      events: request.events ? [...request.events.entries()] : null,
      steps: request.steps,
      dtMs: request.dtMs ?? 1,
      queue: request.queue ?? null,
      maxWorkUnits: request.maxWorkUnits ?? null,
    })
  );
}

export function recordExecution(request: ExecuteRequest, result: ExecutionResult): ExecutionRecording | null {
  if (!result.ok) return null;
  return {
    schema: RECORDING_SCHEMA,
    requestFingerprint: fingerprintRequest(request),
    traceHash: result.traceHash,
    outputs: result.outputs,
    steps: result.steps,
    workUnits: result.workUnits,
  };
}

export type ReplayVerification =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: "RECORDING_MISMATCH" | "REPLAY_FAILED"; readonly message: string };

/**
 * Deterministic replay verification: re-execute the request and require the
 * identical trace hash and outputs. A changed request fingerprint is refused
 * (anti-ABA: the recording pins exactly what it recorded).
 */
export function verifyReplay(recording: ExecutionRecording, request: ExecuteRequest): ReplayVerification {
  if (recording.schema !== RECORDING_SCHEMA) {
    return { ok: false, code: "RECORDING_MISMATCH", message: `Unknown recording schema '${String(recording.schema)}'` };
  }
  const fingerprint = fingerprintRequest(request);
  if (fingerprint !== recording.requestFingerprint) {
    return {
      ok: false,
      code: "RECORDING_MISMATCH",
      message: "Request fingerprint differs from the recorded one; this is a different execution, not a replay",
    };
  }
  const rerun = executePatch(request);
  if (!rerun.ok) {
    return { ok: false, code: "REPLAY_FAILED", message: `Replay execution refused: ${rerun.code} — ${rerun.message}` };
  }
  if (rerun.traceHash !== recording.traceHash) {
    return {
      ok: false,
      code: "REPLAY_FAILED",
      message: `Trace hash drift: recorded ${recording.traceHash}, replayed ${rerun.traceHash}`,
    };
  }
  if (canonicalJson(rerun.outputs) !== canonicalJson(recording.outputs)) {
    return { ok: false, code: "REPLAY_FAILED", message: "Replay outputs differ from the recorded outputs" };
  }
  return { ok: true };
}
