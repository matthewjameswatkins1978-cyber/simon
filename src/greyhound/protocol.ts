import { GreyhoundExhibitDescriptor } from "./descriptor.js";

export const GREYHOUND_PROTOCOL_VERSION = 1 as const;

export type GreyhoundPlayerState =
  | "poster"
  | "loading"
  | "ready"
  | "playing"
  | "paused"
  | "stopped"
  | "refused"
  | "failed"
  | "disposed";

export interface PreparedMediaPayload {
  readonly id: string;
  readonly kind: "audio" | "image" | "data";
  readonly mimeType: string;
  readonly buffer: ArrayBuffer;
}

export interface HostInitMessage {
  readonly type: "greyhound:init";
  readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
  readonly incarnation: number;
  readonly nonce: string;
  readonly descriptor: GreyhoundExhibitDescriptor;
  readonly cartridgeJson: string;
  readonly preparedMedia?: readonly PreparedMediaPayload[];
  readonly workerSource?: string;
}

export interface FrameReadyMessage {
  readonly type: "greyhound:ready";
  readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
  readonly incarnation: number;
  readonly nonce: string;
}

export type HostPortCommand =
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "play" }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "pause" }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "stop" }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "reset" }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "seek"; readonly tSec: number }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "control"; readonly id: string; readonly value: number | boolean | string }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "visibility"; readonly hidden: boolean }
  | { readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION; readonly incarnation: number; readonly seq: number; readonly type: "dispose" };

export type FramePortEvent =
  | {
      readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
      readonly incarnation: number;
      readonly type: "state";
      readonly state: GreyhoundPlayerState;
      readonly playheadSec: number;
      readonly reducedMotion: boolean;
      readonly audioState?: "idle" | "running" | "suspended" | "blocked" | "muted";
      readonly clockSource?: string;
    }
  | {
      readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
      readonly incarnation: number;
      readonly type: "metrics";
      readonly frameWorkMs: number;
      readonly fps: number;
      readonly droppedFrames: number;
      readonly loadMs?: number;
      readonly skewMs?: number;
      readonly clockSource?: string;
    }
  | {
      readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
      readonly incarnation: number;
      readonly type: "refused";
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
      readonly incarnation: number;
      readonly type: "error";
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly protocolVersion: typeof GREYHOUND_PROTOCOL_VERSION;
      readonly incarnation: number;
      readonly type: "disposed";
    };

export type GreyhoundWorkerRequest =
  | {
      readonly kind: "load";
      readonly incarnation: number;
      readonly cartridgeJson: string;
      readonly expectedCanonicalDigest: string;
      readonly entryEvent: string;
      readonly initialPayload: Record<string, unknown>;
    }
  | {
      readonly kind: "step";
      readonly incarnation: number;
      readonly event: string;
      readonly payload: Record<string, unknown>;
      readonly state?: unknown;
    }
  | {
      readonly kind: "reset";
      readonly incarnation: number;
      readonly entryEvent: string;
      readonly initialPayload: Record<string, unknown>;
    }
  | {
      readonly kind: "dispose";
      readonly incarnation: number;
    };

export type GreyhoundWorkerResponse =
  | {
      readonly ok: true;
      readonly kind: "loaded" | "stepped" | "reset";
      readonly incarnation: number;
      readonly digest: string;
      readonly plan: unknown;
      readonly nextState: unknown;
    }
  | {
      readonly ok: true;
      readonly kind: "disposed";
      readonly incarnation: number;
    }
  | {
      readonly ok: false;
      readonly kind: "refused" | "error";
      readonly incarnation: number;
      readonly code: string;
      readonly message: string;
    };

const VALID_STATES = new Set<string>([
  "poster",
  "loading",
  "ready",
  "playing",
  "paused",
  "stopped",
  "refused",
  "failed",
  "disposed",
]);

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function validateHostCommand(v: unknown, expectedIncarnation: number): v is HostPortCommand {
  if (!isPlainRecord(v)) return false;
  if (v.protocolVersion !== GREYHOUND_PROTOCOL_VERSION) return false;
  if (typeof v.incarnation !== "number" || !Number.isSafeInteger(v.incarnation) || v.incarnation !== expectedIncarnation) return false;
  if (typeof v.seq !== "number" || !Number.isSafeInteger(v.seq) || v.seq < 0) return false;
  switch (v.type) {
    case "play":
    case "pause":
    case "stop":
    case "reset":
    case "dispose":
      return true;
    case "seek":
      return typeof v.tSec === "number" && Number.isFinite(v.tSec) && v.tSec >= 0;
    case "visibility":
      return typeof v.hidden === "boolean";
    case "control":
      return (
        typeof v.id === "string" &&
        v.id.length > 0 &&
        v.id.length <= 64 &&
        (typeof v.value === "number" ? Number.isFinite(v.value) : typeof v.value === "boolean" || (typeof v.value === "string" && v.value.length <= 64))
      );
    default:
      return false;
  }
}

export function validateFrameEvent(v: unknown, expectedIncarnation: number): v is FramePortEvent {
  if (!isPlainRecord(v)) return false;
  if (v.protocolVersion !== GREYHOUND_PROTOCOL_VERSION) return false;
  if (typeof v.incarnation !== "number" || !Number.isSafeInteger(v.incarnation) || v.incarnation !== expectedIncarnation) return false;
  switch (v.type) {
    case "state":
      return (
        typeof v.state === "string" &&
        VALID_STATES.has(v.state) &&
        typeof v.playheadSec === "number" &&
        Number.isFinite(v.playheadSec) &&
        v.playheadSec >= 0 &&
        typeof v.reducedMotion === "boolean"
      );
    case "metrics":
      return (
        typeof v.frameWorkMs === "number" &&
        Number.isFinite(v.frameWorkMs) &&
        v.frameWorkMs >= 0 &&
        typeof v.fps === "number" &&
        Number.isFinite(v.fps) &&
        v.fps >= 0 &&
        typeof v.droppedFrames === "number" &&
        Number.isSafeInteger(v.droppedFrames) &&
        v.droppedFrames >= 0
      );
    case "refused":
    case "error":
      return typeof v.code === "string" && v.code.length <= 64 && typeof v.message === "string" && v.message.length <= 512;
    case "disposed":
      return true;
    default:
      return false;
  }
}

export function validateWorkerRequest(v: unknown): v is GreyhoundWorkerRequest {
  if (!isPlainRecord(v)) return false;
  if (typeof v.incarnation !== "number" || !Number.isSafeInteger(v.incarnation) || v.incarnation < 0) return false;
  switch (v.kind) {
    case "load":
      return (
        typeof v.cartridgeJson === "string" &&
        v.cartridgeJson.length > 0 &&
        typeof v.expectedCanonicalDigest === "string" &&
        typeof v.entryEvent === "string" &&
        v.entryEvent.length > 0 &&
        v.entryEvent.length <= 64 &&
        isPlainRecord(v.initialPayload)
      );
    case "step":
      return (
        typeof v.event === "string" &&
        v.event.length > 0 &&
        v.event.length <= 64 &&
        isPlainRecord(v.payload)
      );
    case "reset":
      return (
        typeof v.entryEvent === "string" &&
        v.entryEvent.length > 0 &&
        v.entryEvent.length <= 64 &&
        isPlainRecord(v.initialPayload)
      );
    case "dispose":
      return true;
    default:
      return false;
  }
}

export function validateWorkerResponse(v: unknown): v is GreyhoundWorkerResponse {
  if (!isPlainRecord(v)) return false;
  if (typeof v.ok !== "boolean") return false;
  if (typeof v.incarnation !== "number" || !Number.isSafeInteger(v.incarnation) || v.incarnation < 0) return false;
  if (v.ok) {
    if (v.kind === "disposed") return true;
    if (v.kind === "loaded" || v.kind === "stepped" || v.kind === "reset") {
      return typeof v.digest === "string" && v.digest.startsWith("sha256:") && isPlainRecord(v.plan);
    }
    return false;
  }
  return (
    (v.kind === "refused" || v.kind === "error") &&
    typeof v.code === "string" &&
    v.code.length <= 64 &&
    typeof v.message === "string" &&
    v.message.length <= 512
  );
}

export interface MessageRateLimiter {
  readonly allow: (nowMs: number) => boolean;
  readonly reset: () => void;
}

export function createMessageRateLimiter(opts: { readonly maxMessages: number; readonly windowMs: number }): MessageRateLimiter {
  const timestamps: number[] = [];
  return {
    allow(nowMs: number): boolean {
      const cutoff = nowMs - opts.windowMs;
      while (timestamps.length > 0 && timestamps[0]! < cutoff) {
        timestamps.shift();
      }
      if (timestamps.length >= opts.maxMessages) {
        return false;
      }
      timestamps.push(nowMs);
      return true;
    },
    reset(): void {
      timestamps.length = 0;
    },
  };
}
