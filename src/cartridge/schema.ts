import { utf8ByteLength } from "../core/data.js";
import { sha256Hex } from "../core/hash.js";

export const CARTRIDGE_SCHEMA_VERSION = "simon.cartridge.v1" as const;

export interface CartridgeLimits {
  readonly maxCartridgeBytes: number;
  readonly maxSourceBytes: number;
  readonly maxModules: number;
  readonly maxTotalModuleBytes: number;
  readonly maxAssets: number;
  readonly maxAssetBytes: number;
  readonly maxTotalAssetBytes: number;
  readonly maxInitialStateBytes: number;
  readonly maxCapabilities: number;
  readonly maxLibraries: number;
}

export const DEFAULT_CARTRIDGE_LIMITS: CartridgeLimits = Object.freeze({
  maxCartridgeBytes: 262_144,
  maxSourceBytes: 32_768,
  maxModules: 16,
  maxTotalModuleBytes: 98_304,
  maxAssets: 16,
  maxAssetBytes: 32_768,
  maxTotalAssetBytes: 131_072,
  maxInitialStateBytes: 32_768,
  maxCapabilities: 32,
  maxLibraries: 16,
});

export interface CartridgeModuleEntry {
  readonly moduleId: string;
  readonly version: string;
  readonly source: string;
  readonly sourceDigest: string;
}

export type CartridgeAssetEncoding = "utf8" | "base64" | "json";

export interface CartridgeAsset {
  readonly mimeType: string;
  readonly encoding: CartridgeAssetEncoding;
  readonly data: unknown;
  readonly sha256: string;
  readonly bytes: number;
}

export interface CartridgeMetadata {
  readonly title: string;
  readonly author: string;
  readonly license: string;
  readonly description?: string;
  readonly version?: string;
  readonly tags?: readonly string[];
  readonly frameworks?: readonly string[];
}

export interface CartridgeCanvasSpec {
  readonly width: number;
  readonly height: number;
  readonly background?: string;
}

export interface CartridgePresentation {
  readonly entryEvent: string;
  readonly canvas?: CartridgeCanvasSpec;
  readonly role?: "reference" | "exhibit" | "pure" | "console";
}

export interface CartridgeResources {
  readonly maxFuel?: number;
  readonly maxAllocations?: number;
  readonly maxActions?: number;
  readonly maxStateBytes?: number;
  readonly maxActionPayloadBytes?: number;
  readonly maxCallDepth?: number;
}

export interface CartridgeCapabilities {
  readonly required: readonly string[];
  readonly optional?: readonly string[];
}

export interface SimonCartridge {
  readonly schema: typeof CARTRIDGE_SCHEMA_VERSION;
  readonly metadata: CartridgeMetadata;
  readonly source: string;
  readonly modules: readonly CartridgeModuleEntry[];
  readonly libraries?: readonly string[];
  readonly capabilities: CartridgeCapabilities;
  readonly presentation: CartridgePresentation;
  readonly resources?: CartridgeResources;
  readonly seed: number;
  readonly initialState: unknown;
  readonly assets: Readonly<Record<string, CartridgeAsset>>;
}

export type CartridgeErrorCode =
  | "INVALID_JSON"
  | "INVALID_SCHEMA"
  | "UNSUPPORTED_VERSION"
  | "CARTRIDGE_TOO_LARGE"
  | "SOURCE_TOO_LARGE"
  | "TOO_MANY_MODULES"
  | "MODULE_HASH_MISMATCH"
  | "MISSING_DEPENDENCY"
  | "TOO_MANY_ASSETS"
  | "ASSET_TOO_LARGE"
  | "ASSET_HASH_MISMATCH"
  | "INITIAL_STATE_TOO_LARGE"
  | "FORBIDDEN_KEY"
  | "INVALID_SEED"
  | "INVALID_CAPABILITY_DECLARATION"
  | "MISSING_LIBRARY"
  | "UNAUTHORIZED_CAPABILITY"
  | "AUTHORITY_SMUGGLING"
  | "CHECK_FAILED"
  | "SESSION_ERROR";

export interface CartridgeIssue {
  readonly code: CartridgeErrorCode;
  readonly path: string;
  readonly message: string;
}

export interface CartridgeInspection {
  readonly schema: string;
  readonly digest: string;
  readonly metadata: CartridgeMetadata;
  readonly presentation: CartridgePresentation;
  readonly libraries: readonly string[];
  readonly capabilities: CartridgeCapabilities;
  readonly resources?: CartridgeResources;
  readonly seed: number;
  readonly modules: readonly { readonly moduleId: string; readonly version: string; readonly sourceDigest: string }[];
  readonly assets: readonly { readonly name: string; readonly mimeType: string; readonly encoding: CartridgeAssetEncoding; readonly sha256: string; readonly bytes: number }[];
}

export function canonicalAssetPayloadString(encoding: CartridgeAssetEncoding, data: unknown): string {
  if (encoding === "json") {
    return canonicalJsonString(data);
  }
  return String(data);
}

export function canonicalJsonString(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJsonString(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonString(obj[k])}`).join(",")}}`;
}

export function createCartridgeModule(moduleId: string, version: string, source: string): CartridgeModuleEntry {
  return Object.freeze({
    moduleId,
    version,
    source,
    sourceDigest: `sha256:${sha256Hex(source)}`,
  });
}

export function createCartridgeAsset(
  mimeType: string,
  encoding: CartridgeAssetEncoding,
  data: unknown
): CartridgeAsset {
  const payload = canonicalAssetPayloadString(encoding, data);
  return Object.freeze({
    mimeType,
    encoding,
    data,
    sha256: `sha256:${sha256Hex(payload)}`,
    bytes: utf8ByteLength(payload),
  });
}

export function computeCartridgeDigest(cartridge: SimonCartridge): string {
  const canonical = canonicalJsonString({
    schema: cartridge.schema,
    metadata: cartridge.metadata,
    source: cartridge.source,
    modules: cartridge.modules
      .slice()
      .sort((a, b) => a.moduleId.localeCompare(b.moduleId))
      .map((m) => ({
        moduleId: m.moduleId,
        version: m.version,
        source: m.source,
        sourceDigest: m.sourceDigest,
      })),
    libraries: cartridge.libraries ?? [],
    capabilities: {
      required: cartridge.capabilities.required.slice(),
      optional: (cartridge.capabilities.optional ?? []).slice(),
    },
    presentation: cartridge.presentation,
    resources: cartridge.resources ?? null,
    seed: cartridge.seed,
    initialState: cartridge.initialState,
    assets: Object.keys(cartridge.assets)
      .sort()
      .map((name) => ({
        name,
        mimeType: cartridge.assets[name]!.mimeType,
        encoding: cartridge.assets[name]!.encoding,
        sha256: cartridge.assets[name]!.sha256,
        bytes: cartridge.assets[name]!.bytes,
      })),
  });
  return `sha256:${sha256Hex(canonical)}`;
}
