import { hasLoneSurrogate, utf8ByteLength } from "../core/data.js";
import { sha256Hex } from "../core/hash.js";
import { isValidModuleId } from "../core/modules.js";
import { FORBIDDEN_KEYS } from "../core/types.js";
import {
  canonicalAssetPayloadString,
  canonicalJsonString,
  CARTRIDGE_SCHEMA_VERSION,
  CartridgeAsset,
  CartridgeAssetEncoding,
  CartridgeCapabilities,
  CartridgeErrorCode,
  CartridgeInspection,
  CartridgeIssue,
  CartridgeLimits,
  CartridgeMetadata,
  CartridgeModuleEntry,
  CartridgePresentation,
  CartridgeResources,
  computeCartridgeDigest,
  DEFAULT_CARTRIDGE_LIMITS,
  SimonCartridge,
} from "./schema.js";

export type CartridgeValidationResult =
  | {
      readonly ok: true;
      readonly cartridge: SimonCartridge;
      readonly digest: string;
      readonly totalBytes: number;
    }
  | {
      readonly ok: false;
      readonly code: CartridgeErrorCode;
      readonly message: string;
      readonly issues: readonly CartridgeIssue[];
    };

export type CartridgeExportResult =
  | {
      readonly ok: true;
      readonly json: string;
      readonly digest: string;
      readonly bytes: number;
    }
  | {
      readonly ok: false;
      readonly code: CartridgeErrorCode;
      readonly message: string;
      readonly issues: readonly CartridgeIssue[];
    };

export type CartridgeInspectResult =
  | {
      readonly ok: true;
      readonly inspection: CartridgeInspection;
    }
  | {
      readonly ok: false;
      readonly code: CartridgeErrorCode;
      readonly message: string;
      readonly issues: readonly CartridgeIssue[];
    };

function mergeLimits(partial?: Partial<CartridgeLimits>): CartridgeLimits {
  return partial ? { ...DEFAULT_CARTRIDGE_LIMITS, ...partial } : DEFAULT_CARTRIDGE_LIMITS;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function checkCleanData(
  v: unknown,
  path: string,
  seen: Set<object>,
  issues: CartridgeIssue[],
  depth = 0
): void {
  if (depth > 32) {
    issues.push({ code: "INVALID_SCHEMA", path, message: "Nested data exceeds maximum depth 32" });
    return;
  }
  if (v === null || typeof v === "boolean") return;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) {
      issues.push({ code: "INVALID_SCHEMA", path, message: `Non-finite number at ${path}` });
    }
    return;
  }
  if (typeof v === "string") {
    if (hasLoneSurrogate(v)) {
      issues.push({ code: "INVALID_SCHEMA", path, message: `Unpaired UTF-16 surrogate at ${path}` });
    }
    return;
  }
  if (typeof v !== "object") {
    issues.push({ code: "INVALID_SCHEMA", path, message: `Unsupported value type ${typeof v} at ${path}` });
    return;
  }
  if (seen.has(v)) {
    issues.push({ code: "INVALID_SCHEMA", path, message: `Cyclic reference at ${path}` });
    return;
  }
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      for (const key of Reflect.ownKeys(v)) {
        if (key === "length") continue;
        if (typeof key === "symbol") {
          issues.push({ code: "INVALID_SCHEMA", path, message: `Symbol property key at ${path} is not allowed` });
          continue;
        }
        if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= v.length) {
          issues.push({ code: "INVALID_SCHEMA", path, message: `Non-index array property '${key}' at ${path}` });
        }
      }
      for (let i = 0; i < v.length; i++) {
        const desc = Object.getOwnPropertyDescriptor(v, String(i));
        if (!desc) {
          issues.push({ code: "INVALID_SCHEMA", path: `${path}[${i}]`, message: `Missing array element at ${path}[${i}]` });
          continue;
        }
        if ("get" in desc || "set" in desc) {
          issues.push({ code: "INVALID_SCHEMA", path: `${path}[${i}]`, message: `Accessor getter/setter forbidden at ${path}[${i}]` });
          continue;
        }
        if (!desc.enumerable) {
          issues.push({ code: "INVALID_SCHEMA", path: `${path}[${i}]`, message: `Hidden non-enumerable property at ${path}[${i}]` });
          continue;
        }
        checkCleanData(desc.value, `${path}[${i}]`, seen, issues, depth + 1);
      }
    } else if (isPlainRecord(v)) {
      for (const key of Reflect.ownKeys(v)) {
        if (typeof key === "symbol") {
          issues.push({ code: "INVALID_SCHEMA", path, message: `Symbol property key at ${path} is not allowed` });
          continue;
        }
        const desc = Object.getOwnPropertyDescriptor(v, key)!;
        if ("get" in desc || "set" in desc) {
          issues.push({ code: "INVALID_SCHEMA", path: `${path}.${key}`, message: `Accessor getter/setter forbidden at ${path}.${key}` });
          continue;
        }
        if (!desc.enumerable) {
          issues.push({ code: "INVALID_SCHEMA", path: `${path}.${key}`, message: `Hidden non-enumerable property at ${path}.${key}` });
          continue;
        }
        if (FORBIDDEN_KEYS.has(key)) {
          issues.push({ code: "FORBIDDEN_KEY", path: `${path}.${key}`, message: `Forbidden property key '${key}'` });
          continue;
        }
        checkCleanData(desc.value, `${path}.${key}`, seen, issues, depth + 1);
      }
    } else {
      issues.push({ code: "INVALID_SCHEMA", path, message: `Non-plain object prototype at ${path}` });
    }
  } finally {
    seen.delete(v);
  }
}

function failValidation(issues: CartridgeIssue[]): CartridgeValidationResult {
  const first = issues[0] ?? { code: "INVALID_SCHEMA" as const, path: "$", message: "Invalid cartridge" };
  return { ok: false, code: first.code, message: first.message, issues };
}

export function validateCartridge(
  raw: unknown,
  partialLimits?: Partial<CartridgeLimits>
): CartridgeValidationResult {
  const limits = mergeLimits(partialLimits);
  const issues: CartridgeIssue[] = [];

  if (!isPlainRecord(raw)) {
    return failValidation([{ code: "INVALID_SCHEMA", path: "$", message: "Cartridge root must be a plain object" }]);
  }

  checkCleanData(raw, "$", new Set(), issues);
  if (issues.length > 0) {
    return failValidation(issues);
  }

  if (raw.schema !== CARTRIDGE_SCHEMA_VERSION) {
    issues.push({
      code: "UNSUPPORTED_VERSION",
      path: "$.schema",
      message: `Unsupported cartridge schema '${String(raw.schema)}'; expected '${CARTRIDGE_SCHEMA_VERSION}'`,
    });
    return failValidation(issues);
  }

  // Metadata
  if (!isPlainRecord(raw.metadata)) {
    issues.push({ code: "INVALID_SCHEMA", path: "$.metadata", message: "metadata must be an object" });
  } else {
    for (const reqField of ["title", "author", "license"] as const) {
      if (typeof raw.metadata[reqField] !== "string" || raw.metadata[reqField]!.trim().length === 0) {
        issues.push({
          code: "INVALID_SCHEMA",
          path: `$.metadata.${reqField}`,
          message: `metadata.${reqField} must be a non-empty string`,
        });
      }
    }
  }

  // Source
  if (typeof raw.source !== "string" || raw.source.trim().length === 0) {
    issues.push({ code: "INVALID_SCHEMA", path: "$.source", message: "source must be a non-empty string" });
  } else if (utf8ByteLength(raw.source) > limits.maxSourceBytes) {
    issues.push({
      code: "SOURCE_TOO_LARGE",
      path: "$.source",
      message: `source exceeds maxSourceBytes (${limits.maxSourceBytes})`,
    });
  }

  // Seed
  if (typeof raw.seed !== "number" || !Number.isSafeInteger(raw.seed) || raw.seed < 0) {
    issues.push({
      code: "INVALID_SEED",
      path: "$.seed",
      message: "seed must be a non-negative safe integer",
    });
  }

  // Initial state
  if (!("initialState" in raw)) {
    issues.push({ code: "INVALID_SCHEMA", path: "$.initialState", message: "initialState is required" });
  } else {
    const stateStr = canonicalJsonString(raw.initialState);
    if (utf8ByteLength(stateStr) > limits.maxInitialStateBytes) {
      issues.push({
        code: "INITIAL_STATE_TOO_LARGE",
        path: "$.initialState",
        message: `initialState exceeds maxInitialStateBytes (${limits.maxInitialStateBytes})`,
      });
    }
  }

  // Modules
  const normModules: CartridgeModuleEntry[] = [];
  if (!Array.isArray(raw.modules)) {
    issues.push({ code: "INVALID_SCHEMA", path: "$.modules", message: "modules must be an array" });
  } else if (raw.modules.length > limits.maxModules) {
    issues.push({
      code: "TOO_MANY_MODULES",
      path: "$.modules",
      message: `modules count (${raw.modules.length}) exceeds maxModules (${limits.maxModules})`,
    });
  } else {
    const seenMods = new Set<string>();
    let totalModBytes = 0;
    for (let i = 0; i < raw.modules.length; i++) {
      const m = raw.modules[i];
      if (!isPlainRecord(m)) {
        issues.push({ code: "INVALID_SCHEMA", path: `$.modules[${i}]`, message: "module entry must be an object" });
        continue;
      }
      if (typeof m.moduleId !== "string" || !isValidModuleId(m.moduleId)) {
        issues.push({ code: "INVALID_SCHEMA", path: `$.modules[${i}].moduleId`, message: "invalid moduleId" });
        continue;
      }
      if (seenMods.has(m.moduleId)) {
        issues.push({
          code: "INVALID_SCHEMA",
          path: `$.modules[${i}].moduleId`,
          message: `duplicate moduleId '${m.moduleId}'`,
        });
        continue;
      }
      seenMods.add(m.moduleId);
      if (typeof m.version !== "string" || m.version.length === 0) {
        issues.push({ code: "INVALID_SCHEMA", path: `$.modules[${i}].version`, message: "module version required" });
        continue;
      }
      if (typeof m.source !== "string") {
        issues.push({ code: "INVALID_SCHEMA", path: `$.modules[${i}].source`, message: "module source required" });
        continue;
      }
      totalModBytes += utf8ByteLength(m.source);
      if (totalModBytes > limits.maxTotalModuleBytes) {
        issues.push({
          code: "SOURCE_TOO_LARGE",
          path: `$.modules[${i}].source`,
          message: `total module source bytes exceed maxTotalModuleBytes (${limits.maxTotalModuleBytes})`,
        });
        continue;
      }
      const actualDigest = `sha256:${sha256Hex(m.source)}`;
      if (m.sourceDigest !== actualDigest) {
        issues.push({
          code: "MODULE_HASH_MISMATCH",
          path: `$.modules[${i}].sourceDigest`,
          message: `module '${m.moduleId}' sourceDigest mismatch: expected ${actualDigest}, got ${String(m.sourceDigest)}`,
        });
        continue;
      }
      normModules.push({
        moduleId: m.moduleId,
        version: m.version,
        source: m.source,
        sourceDigest: actualDigest,
      });
    }
  }

  // Optional libraries
  let normLibs: string[] | undefined;
  if (raw.libraries !== undefined) {
    if (!Array.isArray(raw.libraries) || !raw.libraries.every((l) => typeof l === "string" && l.length > 0)) {
      issues.push({ code: "INVALID_SCHEMA", path: "$.libraries", message: "libraries must be an array of non-empty strings" });
    } else if (raw.libraries.length > limits.maxLibraries) {
      issues.push({
        code: "INVALID_SCHEMA",
        path: "$.libraries",
        message: `libraries count (${raw.libraries.length}) exceeds maxLibraries (${limits.maxLibraries})`,
      });
    } else {
      normLibs = Array.from(new Set(raw.libraries as string[]));
    }
  }

  // Capabilities
  let normCaps: CartridgeCapabilities | undefined;
  if (!isPlainRecord(raw.capabilities)) {
    issues.push({
      code: "INVALID_CAPABILITY_DECLARATION",
      path: "$.capabilities",
      message: "capabilities object with required array is required",
    });
  } else {
    const req = raw.capabilities.required;
    const opt = raw.capabilities.optional;
    if (!Array.isArray(req) || !req.every((c) => typeof c === "string" && c.length > 0)) {
      issues.push({
        code: "INVALID_CAPABILITY_DECLARATION",
        path: "$.capabilities.required",
        message: "capabilities.required must be an array of capability names",
      });
    } else if (opt !== undefined && (!Array.isArray(opt) || !opt.every((c) => typeof c === "string" && c.length > 0))) {
      issues.push({
        code: "INVALID_CAPABILITY_DECLARATION",
        path: "$.capabilities.optional",
        message: "capabilities.optional must be an array of capability names",
      });
    } else {
      const totalCaps = req.length + (opt?.length ?? 0);
      if (totalCaps > limits.maxCapabilities) {
        issues.push({
          code: "INVALID_CAPABILITY_DECLARATION",
          path: "$.capabilities",
          message: `declared capabilities (${totalCaps}) exceed maxCapabilities (${limits.maxCapabilities})`,
        });
      } else {
        normCaps = {
          required: Array.from(new Set(req as string[])),
          ...(opt ? { optional: Array.from(new Set(opt as string[])) } : {}),
        };
      }
    }
  }

  // Presentation
  let normPres: CartridgePresentation | undefined;
  if (!isPlainRecord(raw.presentation)) {
    issues.push({ code: "INVALID_SCHEMA", path: "$.presentation", message: "presentation must be an object" });
  } else if (typeof raw.presentation.entryEvent !== "string" || raw.presentation.entryEvent.length === 0) {
    issues.push({
      code: "INVALID_SCHEMA",
      path: "$.presentation.entryEvent",
      message: "presentation.entryEvent must be a non-empty string",
    });
  } else {
    normPres = raw.presentation as unknown as CartridgePresentation;
  }

  // Assets
  const normAssets: Record<string, CartridgeAsset> = {};
  if (!isPlainRecord(raw.assets)) {
    issues.push({ code: "INVALID_SCHEMA", path: "$.assets", message: "assets must be a plain object" });
  } else {
    const assetKeys = Object.keys(raw.assets);
    if (assetKeys.length > limits.maxAssets) {
      issues.push({
        code: "TOO_MANY_ASSETS",
        path: "$.assets",
        message: `asset count (${assetKeys.length}) exceeds maxAssets (${limits.maxAssets})`,
      });
    } else {
      let totalAssetBytes = 0;
      for (const name of assetKeys) {
        const a = raw.assets[name];
        if (!isPlainRecord(a)) {
          issues.push({ code: "INVALID_SCHEMA", path: `$.assets.${name}`, message: "asset entry must be an object" });
          continue;
        }
        const encoding = a.encoding as CartridgeAssetEncoding;
        if (encoding !== "utf8" && encoding !== "base64" && encoding !== "json") {
          issues.push({
            code: "INVALID_SCHEMA",
            path: `$.assets.${name}.encoding`,
            message: `unsupported asset encoding '${String(a.encoding)}'`,
          });
          continue;
        }
        if (typeof a.mimeType !== "string" || a.mimeType.length === 0) {
          issues.push({ code: "INVALID_SCHEMA", path: `$.assets.${name}.mimeType`, message: "mimeType required" });
          continue;
        }
        if (encoding !== "json" && typeof a.data !== "string") {
          issues.push({
            code: "INVALID_SCHEMA",
            path: `$.assets.${name}.data`,
            message: `asset '${name}' with encoding '${encoding}' requires string data`,
          });
          continue;
        }
        const payload = canonicalAssetPayloadString(encoding, a.data);
        const actualBytes = utf8ByteLength(payload);
        if (actualBytes > limits.maxAssetBytes) {
          issues.push({
            code: "ASSET_TOO_LARGE",
            path: `$.assets.${name}`,
            message: `asset '${name}' (${actualBytes} B) exceeds maxAssetBytes (${limits.maxAssetBytes})`,
          });
          continue;
        }
        totalAssetBytes += actualBytes;
        if (totalAssetBytes > limits.maxTotalAssetBytes) {
          issues.push({
            code: "ASSET_TOO_LARGE",
            path: `$.assets.${name}`,
            message: `total asset bytes exceed maxTotalAssetBytes (${limits.maxTotalAssetBytes})`,
          });
          continue;
        }
        const actualSha = `sha256:${sha256Hex(payload)}`;
        if (a.sha256 !== actualSha || a.bytes !== actualBytes) {
          issues.push({
            code: "ASSET_HASH_MISMATCH",
            path: `$.assets.${name}`,
            message: `asset '${name}' integrity mismatch (expected ${actualSha}, ${actualBytes} B)`,
          });
          continue;
        }
        normAssets[name] = {
          mimeType: a.mimeType,
          encoding,
          data: a.data,
          sha256: actualSha,
          bytes: actualBytes,
        };
      }
    }
  }

  // Resources (optional)
  let normRes: CartridgeResources | undefined;
  if (raw.resources !== undefined) {
    if (!isPlainRecord(raw.resources)) {
      issues.push({ code: "INVALID_SCHEMA", path: "$.resources", message: "resources must be an object" });
    } else {
      for (const k of ["maxFuel", "maxAllocations", "maxActions", "maxStateBytes", "maxActionPayloadBytes", "maxCallDepth"] as const) {
        const val = raw.resources[k];
        if (val !== undefined && (typeof val !== "number" || !Number.isSafeInteger(val) || val <= 0)) {
          issues.push({
            code: "INVALID_SCHEMA",
            path: `$.resources.${k}`,
            message: `resources.${k} must be a positive safe integer`,
          });
        }
      }
      normRes = raw.resources as unknown as CartridgeResources;
    }
  }

  if (issues.length > 0) {
    return failValidation(issues);
  }

  const cartridge: SimonCartridge = {
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: raw.metadata as unknown as CartridgeMetadata,
    source: raw.source as string,
    modules: normModules,
    ...(normLibs ? { libraries: normLibs } : {}),
    capabilities: normCaps!,
    presentation: normPres!,
    ...(normRes ? { resources: normRes } : {}),
    seed: raw.seed as number,
    initialState: raw.initialState,
    assets: normAssets,
  };

  const totalBytes = utf8ByteLength(JSON.stringify(cartridge));
  if (totalBytes > limits.maxCartridgeBytes) {
    return failValidation([
      {
        code: "CARTRIDGE_TOO_LARGE",
        path: "$",
        message: `cartridge (${totalBytes} B) exceeds maxCartridgeBytes (${limits.maxCartridgeBytes})`,
      },
    ]);
  }

  return {
    ok: true,
    cartridge,
    digest: computeCartridgeDigest(cartridge),
    totalBytes,
  };
}

export function importCartridge(
  jsonText: string,
  partialLimits?: Partial<CartridgeLimits>
): CartridgeValidationResult {
  const limits = mergeLimits(partialLimits);
  if (typeof jsonText !== "string") {
    return failValidation([{ code: "INVALID_JSON", path: "$", message: "Cartridge input must be a JSON string" }]);
  }
  const rawBytes = utf8ByteLength(jsonText);
  if (rawBytes > limits.maxCartridgeBytes) {
    return failValidation([
      {
        code: "CARTRIDGE_TOO_LARGE",
        path: "$",
        message: `raw cartridge JSON (${rawBytes} B) exceeds maxCartridgeBytes (${limits.maxCartridgeBytes})`,
      },
    ]);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    return failValidation([
      {
        code: "INVALID_JSON",
        path: "$",
        message: `Malformed cartridge JSON: ${e instanceof Error ? e.message : String(e)}`,
      },
    ]);
  }
  return validateCartridge(parsed, limits);
}

export function exportCartridge(
  cartridge: SimonCartridge,
  partialLimits?: Partial<CartridgeLimits>
): CartridgeExportResult {
  const validated = validateCartridge(cartridge, partialLimits);
  if (!validated.ok) return validated;
  const limits = mergeLimits(partialLimits);
  const json = JSON.stringify(validated.cartridge, null, 2);
  const bytes = utf8ByteLength(json);
  if (bytes > limits.maxCartridgeBytes) {
    return {
      ok: false,
      code: "CARTRIDGE_TOO_LARGE",
      message: `serialized cartridge (${bytes} B) exceeds maxCartridgeBytes (${limits.maxCartridgeBytes})`,
      issues: [{ code: "CARTRIDGE_TOO_LARGE", path: "$", message: "serialized cartridge exceeds maxCartridgeBytes" }],
    };
  }
  return { ok: true, json, digest: validated.digest, bytes };
}

export function inspectCartridge(
  cartridgeOrJson: string | unknown,
  partialLimits?: Partial<CartridgeLimits>
): CartridgeInspectResult {
  const res =
    typeof cartridgeOrJson === "string"
      ? importCartridge(cartridgeOrJson, partialLimits)
      : validateCartridge(cartridgeOrJson, partialLimits);
  if (!res.ok) return res;
  const c = res.cartridge;
  return {
    ok: true,
    inspection: {
      schema: c.schema,
      digest: res.digest,
      metadata: c.metadata,
      presentation: c.presentation,
      libraries: c.libraries ?? [],
      capabilities: c.capabilities,
      ...(c.resources ? { resources: c.resources } : {}),
      seed: c.seed,
      modules: c.modules.map((m) => ({
        moduleId: m.moduleId,
        version: m.version,
        sourceDigest: m.sourceDigest,
      })),
      assets: Object.keys(c.assets)
        .sort()
        .map((name) => ({
          name,
          mimeType: c.assets[name]!.mimeType,
          encoding: c.assets[name]!.encoding,
          sha256: c.assets[name]!.sha256,
          bytes: c.assets[name]!.bytes,
        })),
    },
  };
}
