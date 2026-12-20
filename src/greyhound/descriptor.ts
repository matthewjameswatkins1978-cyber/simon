import { hasLoneSurrogate, utf8ByteLength } from "../core/data.js";
import { FORBIDDEN_KEYS } from "../core/types.js";

export const GREYHOUND_DESCRIPTOR_SCHEMA = "greyhound.exhibit.v1" as const;

export type GreyhoundProfile = "basic" | "cross-media";
export type GreyhoundPresentationMode = "svg" | "canvas" | "hybrid";

export interface GreyhoundAttribution {
  readonly author: string;
  readonly license: string;
  readonly sourceUrl?: string;
}

export interface GreyhoundPosterSpec {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export interface GreyhoundCartridgeRef {
  readonly path: string;
  readonly rawSha256: string;
  readonly canonicalDigest: string;
  readonly bytes: number;
}

export interface GreyhoundDerivationRecord {
  readonly cartridgeDigest: string;
  readonly seed: number;
  readonly manifestVersion: string;
  readonly settingsHash: string;
}

export interface GreyhoundPreparedMediaEntry {
  readonly id: string;
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly mimeType: string;
  readonly kind: "audio" | "image" | "data";
  readonly durationSec?: number;
  readonly channels?: number;
  readonly sampleRate?: number;
  readonly decodedBytes?: number;
  readonly width?: number;
  readonly height?: number;
  readonly derivation: GreyhoundDerivationRecord;
}

export type GreyhoundControlSpec =
  | {
      readonly id: string;
      readonly type: "number";
      readonly label: string;
      readonly event: string;
      readonly param: string;
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly initial: number;
    }
  | {
      readonly id: string;
      readonly type: "boolean";
      readonly label: string;
      readonly event: string;
      readonly param: string;
      readonly initial: boolean;
    }
  | {
      readonly id: string;
      readonly type: "enum";
      readonly label: string;
      readonly event: string;
      readonly param: string;
      readonly options: readonly string[];
      readonly initial: string;
    };

export interface GreyhoundPresentationSpec {
  readonly mode: GreyhoundPresentationMode;
  readonly width: number;
  readonly height: number;
  readonly maxFps: number;
  readonly maxDurationSec: number;
  readonly reducedMotion?: "manual-step" | "static-poster";
}

export interface GreyhoundExhibitDescriptor {
  readonly schema: typeof GREYHOUND_DESCRIPTOR_SCHEMA;
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly attribution: GreyhoundAttribution;
  readonly poster: GreyhoundPosterSpec;
  readonly fallback: { readonly summary: string; readonly mediaPath?: string };
  readonly profile: GreyhoundProfile;
  readonly playerVersion: string;
  readonly cartridge: GreyhoundCartridgeRef;
  readonly preparedMedia?: readonly GreyhoundPreparedMediaEntry[];
  readonly controls: readonly GreyhoundControlSpec[];
  readonly presentation: GreyhoundPresentationSpec;
}

export interface GreyhoundHostPolicy {
  readonly maxCartridgeBytes: number;
  readonly maxPreparedMediaBytes: number;
  readonly maxAudioDurationSec: number;
  readonly maxAudioChannels: number;
  readonly maxAudioSampleRate: number;
  readonly maxDecodedAudioBytes: number;
  readonly maxPixels: number;
  readonly maxControls: number;
  readonly allowedProfiles: readonly GreyhoundProfile[];
  readonly maxFps: number;
  readonly maxDurationSec: number;
}

export const DEFAULT_GREYHOUND_HOST_POLICY: GreyhoundHostPolicy = Object.freeze({
  maxCartridgeBytes: 262_144,
  maxPreparedMediaBytes: 8 * 1024 * 1024,
  maxAudioDurationSec: 30,
  maxAudioChannels: 2,
  maxAudioSampleRate: 48_000,
  maxDecodedAudioBytes: 16 * 1024 * 1024,
  maxPixels: 2_000_000,
  maxControls: 16,
  allowedProfiles: ["basic", "cross-media"] as readonly GreyhoundProfile[],
  maxFps: 60,
  maxDurationSec: 120,
});

export interface AdmittedExhibitDescriptor {
  readonly descriptor: GreyhoundExhibitDescriptor;
  readonly effectivePolicy: GreyhoundHostPolicy;
}

export type DescriptorAdmissionResult =
  | { readonly ok: true; readonly admitted: AdmittedExhibitDescriptor }
  | { readonly ok: false; readonly code: string; readonly message: string };

const SHA256_PIN_RE = /^sha256:[0-9a-f]{64}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const ALLOWED_AUDIO_MIME = new Set(["audio/wav", "audio/wave", "audio/x-wav", "audio/ogg", "audio/webm", "audio/mpeg"]);
const ALLOWED_IMAGE_MIME = new Set(["image/svg+xml", "image/png", "image/webp"]);
const ALLOWED_DATA_MIME = new Set(["application/json"]);

function fail(code: string, message: string): DescriptorAdmissionResult {
  return { ok: false, code, message };
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function hasUnsafeText(s: string): boolean {
  if (hasLoneSurrogate(s)) return true;
  if (s.includes("<") || s.includes(">")) return true;
  if (/javascript:/i.test(s)) return true;
  return false;
}

function checkSafeString(v: unknown, maxBytes: number, allowEmpty = false): string | null {
  if (typeof v !== "string") return null;
  if (!allowEmpty && v.trim().length === 0) return null;
  if (utf8ByteLength(v) > maxBytes) return null;
  if (hasUnsafeText(v)) return null;
  return v;
}

function checkCleanStructure(v: unknown, depth = 0, seen = new Set<object>()): string | null {
  if (depth > 16) return "Descriptor exceeds maximum nesting depth 16";
  if (v === null || typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isFinite(v) ? null : "Non-finite number in descriptor";
  if (typeof v === "string") return hasLoneSurrogate(v) ? "Unpaired surrogate in descriptor" : null;
  if (typeof v !== "object") return `Unsupported value type ${typeof v}`;
  if (seen.has(v)) return "Cyclic reference in descriptor";
  seen.add(v);
  if (Array.isArray(v)) {
    for (const item of v) {
      const err = checkCleanStructure(item, depth + 1, seen);
      if (err) return err;
    }
  } else if (isPlainRecord(v)) {
    for (const k of Object.keys(v)) {
      if (FORBIDDEN_KEYS.has(k)) return `Forbidden property key '${k}'`;
      const err = checkCleanStructure(v[k], depth + 1, seen);
      if (err) return err;
    }
  } else {
    return "Non-plain object in descriptor";
  }
  seen.delete(v);
  return null;
}

/**
 * Validates a relative static asset path. Rejects schemes, traversal, backslashes,
 * leading slashes, queries, fragments, whitespace, and control characters.
 */
export function isSafeRelativeAssetPath(p: unknown): p is string {
  if (typeof p !== "string" || p.length === 0 || p.length > 256) return false;
  if (p.startsWith("/") || p.startsWith("\\")) return false;
  if (p.includes("\\") || p.includes(":") || p.includes("?") || p.includes("#")) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(p)) return false;
  const parts = p.split("/");
  for (const seg of parts) {
    if (!seg || seg === "." || seg === "..") return false;
    if (!SAFE_SEGMENT_RE.test(seg)) return false;
  }
  return true;
}

export function admitExhibitDescriptor(
  raw: unknown,
  policyOverrides?: Partial<GreyhoundHostPolicy>
): DescriptorAdmissionResult {
  const effectivePolicy: GreyhoundHostPolicy = Object.freeze({
    ...DEFAULT_GREYHOUND_HOST_POLICY,
    ...policyOverrides,
  });

  const cleanErr = checkCleanStructure(raw);
  if (cleanErr) return fail("DESCRIPTOR_INVALID_STRUCTURE", cleanErr);
  if (!isPlainRecord(raw)) return fail("DESCRIPTOR_INVALID_STRUCTURE", "Descriptor must be a plain object");
  if (raw.schema !== GREYHOUND_DESCRIPTOR_SCHEMA) {
    return fail("DESCRIPTOR_UNSUPPORTED_SCHEMA", `Expected schema '${GREYHOUND_DESCRIPTOR_SCHEMA}'`);
  }

  const id = checkSafeString(raw.id, 64);
  if (!id || !SAFE_ID_RE.test(id)) return fail("DESCRIPTOR_INVALID_ID", "Invalid exhibit id");

  const title = checkSafeString(raw.title, 256);
  const description = checkSafeString(raw.description, 1024);
  if (!title || !description) return fail("DESCRIPTOR_INVALID_TEXT", "Invalid title or description");

  if (!isPlainRecord(raw.attribution)) return fail("DESCRIPTOR_INVALID_ATTRIBUTION", "Missing attribution");
  const author = checkSafeString(raw.attribution.author, 128);
  const license = checkSafeString(raw.attribution.license, 64);
  if (!author || !license) return fail("DESCRIPTOR_INVALID_ATTRIBUTION", "Invalid attribution author/license");

  if (!isPlainRecord(raw.poster)) return fail("DESCRIPTOR_INVALID_POSTER", "Missing poster");
  if (!isSafeRelativeAssetPath(raw.poster.path)) return fail("DESCRIPTOR_UNSAFE_PATH", "Unsafe poster path");
  const posterW = raw.poster.width;
  const posterH = raw.poster.height;
  const posterAlt = checkSafeString(raw.poster.alt, 512);
  if (
    typeof posterW !== "number" ||
    typeof posterH !== "number" ||
    !Number.isSafeInteger(posterW) ||
    !Number.isSafeInteger(posterH) ||
    posterW <= 0 ||
    posterH <= 0 ||
    posterW * posterH > effectivePolicy.maxPixels ||
    !posterAlt
  ) {
    return fail("DESCRIPTOR_INVALID_POSTER", "Invalid poster dimensions or alt text");
  }

  if (!isPlainRecord(raw.fallback)) return fail("DESCRIPTOR_INVALID_FALLBACK", "Missing fallback");
  const fallbackSummary = checkSafeString(raw.fallback.summary, 1024);
  if (!fallbackSummary) return fail("DESCRIPTOR_INVALID_FALLBACK", "Invalid fallback summary");
  if (raw.fallback.mediaPath !== undefined && !isSafeRelativeAssetPath(raw.fallback.mediaPath)) {
    return fail("DESCRIPTOR_UNSAFE_PATH", "Unsafe fallback mediaPath");
  }

  const profile = raw.profile;
  if (profile !== "basic" && profile !== "cross-media") {
    return fail("DESCRIPTOR_UNKNOWN_PROFILE", `Unknown profile '${String(profile)}'`);
  }
  if (!effectivePolicy.allowedProfiles.includes(profile)) {
    return fail("DESCRIPTOR_PROFILE_DENIED", `Profile '${profile}' is not admitted by host policy`);
  }

  const playerVersion = checkSafeString(raw.playerVersion, 64);
  if (!playerVersion || !SAFE_ID_RE.test(playerVersion)) {
    return fail("DESCRIPTOR_INVALID_PLAYER_VERSION", "Invalid playerVersion");
  }

  if (!isPlainRecord(raw.cartridge)) return fail("DESCRIPTOR_INVALID_CARTRIDGE", "Missing cartridge ref");
  if (!isSafeRelativeAssetPath(raw.cartridge.path)) {
    return fail("DESCRIPTOR_UNSAFE_PATH", "Unsafe cartridge path");
  }
  if (typeof raw.cartridge.rawSha256 !== "string" || !SHA256_PIN_RE.test(raw.cartridge.rawSha256)) {
    return fail("DESCRIPTOR_INVALID_HASH", "Invalid cartridge rawSha256");
  }
  if (typeof raw.cartridge.canonicalDigest !== "string" || !SHA256_PIN_RE.test(raw.cartridge.canonicalDigest)) {
    return fail("DESCRIPTOR_INVALID_HASH", "Invalid cartridge canonicalDigest");
  }
  if (
    typeof raw.cartridge.bytes !== "number" ||
    !Number.isSafeInteger(raw.cartridge.bytes) ||
    raw.cartridge.bytes <= 0 ||
    raw.cartridge.bytes > effectivePolicy.maxCartridgeBytes
  ) {
    return fail("DESCRIPTOR_CARTRIDGE_TOO_LARGE", "Cartridge bytes exceed host policy");
  }

  let totalPreparedBytes = 0;
  const preparedMedia: GreyhoundPreparedMediaEntry[] = [];
  if (raw.preparedMedia !== undefined) {
    if (!Array.isArray(raw.preparedMedia) || raw.preparedMedia.length > 16) {
      return fail("DESCRIPTOR_INVALID_MEDIA", "preparedMedia must be an array of at most 16 entries");
    }
    for (const entry of raw.preparedMedia) {
      if (!isPlainRecord(entry)) return fail("DESCRIPTOR_INVALID_MEDIA", "Invalid preparedMedia entry");
      const mId = checkSafeString(entry.id, 64);
      if (!mId || !SAFE_ID_RE.test(mId)) return fail("DESCRIPTOR_INVALID_MEDIA", "Invalid media id");
      if (!isSafeRelativeAssetPath(entry.path)) return fail("DESCRIPTOR_UNSAFE_PATH", "Unsafe preparedMedia path");
      if (typeof entry.sha256 !== "string" || !SHA256_PIN_RE.test(entry.sha256)) {
        return fail("DESCRIPTOR_INVALID_HASH", "Invalid preparedMedia sha256");
      }
      if (typeof entry.bytes !== "number" || !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0) {
        return fail("DESCRIPTOR_INVALID_MEDIA", "Invalid preparedMedia bytes");
      }
      totalPreparedBytes += entry.bytes;
      if (totalPreparedBytes > effectivePolicy.maxPreparedMediaBytes) {
        return fail("DESCRIPTOR_MEDIA_TOO_LARGE", "Total preparedMedia exceeds host policy");
      }
      const kind = entry.kind;
      const mime = entry.mimeType;
      if (typeof mime !== "string") return fail("DESCRIPTOR_INVALID_MIME", "Missing mimeType");
      if (kind === "audio") {
        if (!ALLOWED_AUDIO_MIME.has(mime)) return fail("DESCRIPTOR_INVALID_MIME", `Disallowed audio MIME '${mime}'`);
        if (
          typeof entry.durationSec !== "number" ||
          entry.durationSec <= 0 ||
          entry.durationSec > effectivePolicy.maxAudioDurationSec ||
          typeof entry.channels !== "number" ||
          !Number.isSafeInteger(entry.channels) ||
          entry.channels < 1 ||
          entry.channels > effectivePolicy.maxAudioChannels ||
          typeof entry.sampleRate !== "number" ||
          !Number.isSafeInteger(entry.sampleRate) ||
          entry.sampleRate < 8000 ||
          entry.sampleRate > effectivePolicy.maxAudioSampleRate ||
          typeof entry.decodedBytes !== "number" ||
          !Number.isSafeInteger(entry.decodedBytes) ||
          entry.decodedBytes <= 0 ||
          entry.decodedBytes > effectivePolicy.maxDecodedAudioBytes
        ) {
          return fail("DESCRIPTOR_AUDIO_OUT_OF_BOUNDS", "Audio entry exceeds host policy bounds");
        }
      } else if (kind === "image") {
        if (!ALLOWED_IMAGE_MIME.has(mime)) return fail("DESCRIPTOR_INVALID_MIME", `Disallowed image MIME '${mime}'`);
        if (
          typeof entry.width !== "number" ||
          typeof entry.height !== "number" ||
          !Number.isSafeInteger(entry.width) ||
          !Number.isSafeInteger(entry.height) ||
          entry.width <= 0 ||
          entry.height <= 0 ||
          entry.width * entry.height > effectivePolicy.maxPixels
        ) {
          return fail("DESCRIPTOR_IMAGE_OUT_OF_BOUNDS", "Image dimensions exceed host policy");
        }
      } else if (kind === "data") {
        if (!ALLOWED_DATA_MIME.has(mime)) return fail("DESCRIPTOR_INVALID_MIME", `Disallowed data MIME '${mime}'`);
      } else {
        return fail("DESCRIPTOR_INVALID_MEDIA", `Unknown media kind '${String(kind)}'`);
      }
      if (!isPlainRecord(entry.derivation)) return fail("DESCRIPTOR_INVALID_DERIVATION", "Missing derivation record");
      if (
        typeof entry.derivation.cartridgeDigest !== "string" ||
        !SHA256_PIN_RE.test(entry.derivation.cartridgeDigest) ||
        typeof entry.derivation.seed !== "number" ||
        !Number.isSafeInteger(entry.derivation.seed) ||
        !checkSafeString(entry.derivation.manifestVersion, 64) ||
        !checkSafeString(entry.derivation.settingsHash, 128)
      ) {
        return fail("DESCRIPTOR_INVALID_DERIVATION", "Invalid derivation record");
      }
      preparedMedia.push(entry as unknown as GreyhoundPreparedMediaEntry);
    }
  }

  if (!Array.isArray(raw.controls) || raw.controls.length > effectivePolicy.maxControls) {
    return fail("DESCRIPTOR_INVALID_CONTROLS", "Controls must be a bounded array");
  }
  const seenControls = new Set<string>();
  const controls: GreyhoundControlSpec[] = [];
  for (const c of raw.controls) {
    if (!isPlainRecord(c)) return fail("DESCRIPTOR_INVALID_CONTROL", "Control must be plain object");
    const cId = checkSafeString(c.id, 64);
    const label = checkSafeString(c.label, 64);
    const event = checkSafeString(c.event, 64);
    const param = checkSafeString(c.param, 64);
    if (!cId || !SAFE_ID_RE.test(cId) || seenControls.has(cId) || !label || !event || !param) {
      return fail("DESCRIPTOR_INVALID_CONTROL", "Invalid control identity or label");
    }
    seenControls.add(cId);
    if (c.type === "number") {
      if (
        typeof c.min !== "number" ||
        typeof c.max !== "number" ||
        typeof c.step !== "number" ||
        typeof c.initial !== "number" ||
        !Number.isFinite(c.min) ||
        !Number.isFinite(c.max) ||
        !Number.isFinite(c.step) ||
        !Number.isFinite(c.initial) ||
        c.min >= c.max ||
        c.step <= 0 ||
        c.initial < c.min ||
        c.initial > c.max
      ) {
        return fail("DESCRIPTOR_INVALID_CONTROL", `Invalid numeric bounds for control '${cId}'`);
      }
    } else if (c.type === "boolean") {
      if (typeof c.initial !== "boolean") {
        return fail("DESCRIPTOR_INVALID_CONTROL", `Invalid boolean initial for control '${cId}'`);
      }
    } else if (c.type === "enum") {
      if (!Array.isArray(c.options) || c.options.length === 0 || c.options.length > 32) {
        return fail("DESCRIPTOR_INVALID_CONTROL", `Invalid enum options for control '${cId}'`);
      }
      const opts: string[] = [];
      for (const opt of c.options) {
        const s = checkSafeString(opt, 64);
        if (!s) return fail("DESCRIPTOR_INVALID_CONTROL", `Invalid enum option in '${cId}'`);
        opts.push(s);
      }
      if (typeof c.initial !== "string" || !opts.includes(c.initial)) {
        return fail("DESCRIPTOR_INVALID_CONTROL", `Invalid enum initial for '${cId}'`);
      }
    } else {
      return fail("DESCRIPTOR_INVALID_CONTROL", `Unsupported control type '${String(c.type)}'`);
    }
    controls.push(c as unknown as GreyhoundControlSpec);
  }

  if (!isPlainRecord(raw.presentation)) return fail("DESCRIPTOR_INVALID_PRESENTATION", "Missing presentation");
  const mode = raw.presentation.mode;
  if (mode !== "svg" && mode !== "canvas" && mode !== "hybrid") {
    return fail("DESCRIPTOR_INVALID_PRESENTATION", `Invalid presentation mode '${String(mode)}'`);
  }
  const presW = raw.presentation.width;
  const presH = raw.presentation.height;
  const reqFps = raw.presentation.maxFps;
  const reqDur = raw.presentation.maxDurationSec;
  if (
    typeof presW !== "number" ||
    typeof presH !== "number" ||
    !Number.isSafeInteger(presW) ||
    !Number.isSafeInteger(presH) ||
    presW <= 0 ||
    presH <= 0 ||
    presW * presH > effectivePolicy.maxPixels ||
    typeof reqFps !== "number" ||
    !Number.isSafeInteger(reqFps) ||
    reqFps <= 0 ||
    typeof reqDur !== "number" ||
    !Number.isFinite(reqDur) ||
    reqDur <= 0
  ) {
    return fail("DESCRIPTOR_INVALID_PRESENTATION", "Presentation dimensions or timing out of bounds");
  }

  const clampedPresentation: GreyhoundPresentationSpec = Object.freeze({
    mode,
    width: presW,
    height: presH,
    maxFps: Math.min(reqFps, effectivePolicy.maxFps),
    maxDurationSec: Math.min(reqDur, effectivePolicy.maxDurationSec),
    reducedMotion: raw.presentation.reducedMotion === "static-poster" ? "static-poster" : "manual-step",
  });

  const descriptor: GreyhoundExhibitDescriptor = Object.freeze({
    schema: GREYHOUND_DESCRIPTOR_SCHEMA,
    id,
    title,
    description,
    attribution: Object.freeze({
      author,
      license,
      ...(typeof raw.attribution.sourceUrl === "string" && isSafeRelativeAssetPath(raw.attribution.sourceUrl)
        ? { sourceUrl: raw.attribution.sourceUrl }
        : {}),
    }),
    poster: Object.freeze({ path: raw.poster.path, width: posterW, height: posterH, alt: posterAlt }),
    fallback: Object.freeze({
      summary: fallbackSummary,
      ...(typeof raw.fallback.mediaPath === "string" ? { mediaPath: raw.fallback.mediaPath } : {}),
    }),
    profile,
    playerVersion,
    cartridge: Object.freeze({
      path: raw.cartridge.path,
      rawSha256: raw.cartridge.rawSha256,
      canonicalDigest: raw.cartridge.canonicalDigest,
      bytes: raw.cartridge.bytes,
    }),
    ...(preparedMedia.length > 0 ? { preparedMedia: Object.freeze(preparedMedia) } : {}),
    controls: Object.freeze(controls),
    presentation: clampedPresentation,
  });

  return { ok: true, admitted: Object.freeze({ descriptor, effectivePolicy }) };
}
