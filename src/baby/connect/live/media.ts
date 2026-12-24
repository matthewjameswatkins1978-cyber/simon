/**
 * Simon Baby Connect — Priority C modern media investigation register and
 * bounded WebSocket control surface.
 *
 * This module does not pretend to implement every media protocol. It records a
 * practical recommendation/deferral per candidate (Spout, Syphon, PipeWire,
 * WebSocket, CLAP, GStreamer, network audio, virtual cameras) and provides the
 * one lightweight, portable connector chosen for first delivery: a bounded
 * JSON control-frame validator for WebSocket browser/remote controls. Native
 * video/audio sharing adapters remain host-owned and deferred until scoped.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

export type MediaRecommendation = "implemented-contract" | "prototype" | "recommend-gateway" | "defer";

export interface MediaCandidate {
  readonly id: string;
  readonly platform: string;
  readonly recommendation: MediaRecommendation;
  readonly license: string;
  readonly reason: string;
  readonly nextStep: string;
}

export const MEDIA_CANDIDATES: readonly MediaCandidate[] = Object.freeze([
  {
    id: "spout",
    platform: "Windows",
    recommendation: "recommend-gateway",
    license: "BSD-3-Clause (Spout2)",
    reason: "Useful for live video texture sharing with Resolume/TouchDesigner; requires a Windows native host adapter and GPU/D3D interop, not portable to RPi/Linux.",
    nextStep: "If scoped, add an optional Windows host adapter that publishes/consumes GPU textures; keep SIMON scene data pure and out of the callback.",
  },
  {
    id: "syphon",
    platform: "macOS",
    recommendation: "defer",
    license: "MIT (Syphon framework)",
    reason: "macOS-only and not present in the current Windows/Linux/RPi priority environment.",
    nextStep: "Add alongside a future macOS host target; reuse the same MediaShareEndpoint contract as Spout.",
  },
  {
    id: "pipewire",
    platform: "Linux / RPi",
    recommendation: "recommend-gateway",
    license: "MIT (PipeWire)",
    reason: "Already the preferred ALSA/JACK replacement for audio and video routing on modern Linux; audio host adapter can negotiate via PipeWire/JACK rather than direct ALSA when present.",
    nextStep: "Host audio adapter detects PipeWire/JACK first, falls back to ALSA raw device; video routing deferred.",
  },
  {
    id: "websocket",
    platform: "cross-platform / browser",
    recommendation: "implemented-contract",
    license: "RFC 6455 (protocol), no library bundled",
    reason: "Portable remote/browser control with explicit allowlist and bounded JSON frames; fits the existing connector seam without runtime dependencies.",
    nextStep: "Host adapters (Node ws server or browser WebSocket) use validateControlFrame; frames are data, never authority.",
  },
  {
    id: "clap",
    platform: "cross-platform native",
    recommendation: "defer",
    license: "MIT (CLAP)",
    reason: "External audio instruments/effects require native ABI hosting and real-time plugin thread ownership; no live audio device path is hardware-verified yet.",
    nextStep: "Revisit after host audio adapter and callback safety are qualified on a real device.",
  },
  {
    id: "gstreamer",
    platform: "Linux / cross-platform",
    recommendation: "recommend-gateway",
    license: "LGPL-2.1+ (GStreamer)",
    reason: "Heavy runtime; better used through an external media gateway/process than linked into SIMON.",
    nextStep: "Use as an external process adapter if streaming pipelines are needed; never link into core.",
  },
  {
    id: "network-audio",
    platform: "cross-platform",
    recommendation: "defer",
    license: "varies (Dante/AES67/RAVENNA proprietary or AES standards)",
    reason: "Protocol/stack breadth is large and hardware-dependent; no test hardware available.",
    nextStep: "Expose audio host contract first; evaluate RAVENNA/AES67 gateway later.",
  },
  {
    id: "virtual-camera",
    platform: "cross-platform",
    recommendation: "defer",
    license: "platform-specific",
    reason: "Requires OS driver/kernel extension; outside the lightweight host-adapter boundary.",
    nextStep: "Prefer existing virtual camera gateways; SIMON publishes frames to a share contract instead.",
  },
]);

export interface MediaShareEndpoint {
  readonly id: string;
  readonly kind: "spout" | "syphon" | "pipewire" | "virtual_camera" | "unknown";
  readonly frameFormat: string;
  readonly width: number;
  readonly height: number;
  publish(handle: { readonly frameId: string; readonly hostMs: number; readonly width: number; readonly height: number }): Promise<{ readonly ok: boolean; readonly error?: string }>;
}

export const CONTROL_FRAME_LIMITS = Object.freeze({
  maxFrameBytes: 8192,
  maxDepth: 4,
  maxKeys: 64,
  maxArrayItems: 128,
});

export interface ControlFrame {
  readonly type: string;
  readonly id?: string;
  readonly payload?: Readonly<Record<string, string | number | boolean>>;
  readonly timestampMs?: number;
}

/**
 * Validate a bounded JSON control frame from a remote/browser WebSocket. The
 * frame is untrusted data; it cannot grant capability or authority. Unknown
 * top-level types are refused unless explicitly handled by the host.
 */
export function validateControlFrame(raw: string | Uint8Array, allowedTypes?: readonly string[]): { readonly ok: true; readonly frame: ControlFrame } | { readonly ok: false; readonly code: string; readonly message: string } {
  const bytes = typeof raw === "string" ? raw.length : raw.byteLength;
  if (bytes > CONTROL_FRAME_LIMITS.maxFrameBytes) {
    return { ok: false, code: "FRAME_TOO_LARGE", message: `control frame exceeds ${CONTROL_FRAME_LIMITS.maxFrameBytes} bytes` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
  } catch (err) {
    return { ok: false, code: "INVALID_JSON", message: err instanceof Error ? err.message : String(err) };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, code: "INVALID_FRAME", message: "control frame must be a JSON object" };
  }
  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length > CONTROL_FRAME_LIMITS.maxKeys) return { ok: false, code: "TOO_MANY_KEYS", message: "too many keys" };
  if (typeof obj.type !== "string" || obj.type.length === 0 || obj.type.length > 64) {
    return { ok: false, code: "INVALID_TYPE", message: "type must be a non-empty string <= 64 chars" };
  }
  if (allowedTypes && !allowedTypes.includes(obj.type)) {
    return { ok: false, code: "TYPE_NOT_ALLOWED", message: `control type '${obj.type}' is not allowlisted` };
  }
  if (obj.id !== undefined && (typeof obj.id !== "string" || obj.id.length > 128)) {
    return { ok: false, code: "INVALID_ID", message: "id must be a string <= 128 chars" };
  }
  if (obj.timestampMs !== undefined && (typeof obj.timestampMs !== "number" || !Number.isFinite(obj.timestampMs) || obj.timestampMs < 0)) {
    return { ok: false, code: "INVALID_TIMESTAMP", message: "timestampMs must be a non-negative finite number" };
  }
  let payload: Record<string, string | number | boolean> | undefined;
  if (obj.payload !== undefined) {
    if (typeof obj.payload !== "object" || obj.payload === null || Array.isArray(obj.payload)) {
      return { ok: false, code: "INVALID_PAYLOAD", message: "payload must be an object" };
    }
    const entries = Object.entries(obj.payload as Record<string, unknown>);
    if (entries.length > CONTROL_FRAME_LIMITS.maxKeys) return { ok: false, code: "TOO_MANY_KEYS", message: "payload has too many keys" };
    payload = {};
    for (const [k, v] of entries) {
      if (typeof v === "string") {
        if (v.length > 1024) return { ok: false, code: "VALUE_TOO_LONG", message: `payload '${k}' string too long` };
      } else if (typeof v === "number") {
        if (!Number.isFinite(v)) return { ok: false, code: "NON_FINITE", message: `payload '${k}' must be finite` };
      } else if (typeof v !== "boolean") {
        return { ok: false, code: "INVALID_VALUE", message: `payload '${k}' must be string|number|boolean` };
      }
      payload[k] = v as string | number | boolean;
    }
  }
  return {
    ok: true,
    frame: {
      type: obj.type,
      ...(typeof obj.id === "string" ? { id: obj.id } : {}),
      ...(payload ? { payload } : {}),
      ...(typeof obj.timestampMs === "number" ? { timestampMs: obj.timestampMs } : {}),
    },
  };
}

export function encodeControlFrame(frame: ControlFrame): string {
  const json = JSON.stringify(frame);
  if (json.length > CONTROL_FRAME_LIMITS.maxFrameBytes) throw new Error(`control frame exceeds ${CONTROL_FRAME_LIMITS.maxFrameBytes} bytes`);
  return json;
}
