import {
  CheckedFnSig,
  CheckedProgram,
  FunctionSummary,
  Limits,
  PlanCallHeadroom,
  PlanCallMetricsSnapshot,
  PlanComputeBeforeResult,
  PlanComputeHook,
  PlanResult,
  SimonValue,
  isActionValue,
  isCheckedProgramAuthentic,
  isUnitValue,
  isVariantValue,
  plan,
  sha256Hex,
} from "../core/index.js";

const TEXT_ENCODER = new TextEncoder();
function utf8ByteLength(s: string): number {
  return TEXT_ENCODER.encode(s).length;
}

export const SIMON_COMPUTE_SEMANTIC_VERSION = "simon.compute.memo.v1";

export type ComputeMemoPolicy = "auto" | "always" | "off";

export interface ComputeMemoConfig {
  readonly policy?: ComputeMemoPolicy;
  readonly maxEntries?: number;
  readonly maxRetainedBytes?: number;
  readonly maxKeyBytes?: number;
  readonly maxEntryBytes?: number;
  readonly autoMinFuel?: number;
  readonly maxValueNodes?: number;
}

export interface ComputeMemoStats {
  readonly hits: number;
  readonly misses: number;
  readonly stores: number;
  readonly skippedPolicy: number;
  readonly skippedIneligible: number;
  readonly skippedTooLarge: number;
  readonly skippedGuardMismatch: number;
  readonly evictions: number;
  /** UTF-8 encoded key + value payload bytes plus fixed entry metadata (not V8 JS heap footprint). */
  readonly retainedBytes: number;
  /** Alias for retainedBytes emphasizing encoded payload accounting rather than heap size. */
  readonly estimatedPayloadBytes: number;
  readonly entryCount: number;
  readonly lookupTimeMs: number;
}

interface MemoEntry {
  readonly key: string;
  readonly value: SimonValue;
  readonly bytes: number;
  readonly fuelUsed: number;
  readonly allocationsUsed: number;
  readonly maxCallDepthReached: number;
}

export type CanonicalSerializationResult =
  | { readonly ok: true; readonly canonical: string; readonly bytes: number }
  | { readonly ok: false; readonly reason: string };

function validateNonNegSafeInt(name: string, value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`ComputeMemoConfig.${name} must be a nonnegative safe integer (got ${String(value)})`);
  }
  return value;
}

export function serializeCanonicalValueBounded(
  value: SimonValue,
  maxBytes: number,
  maxNodes = 4096,
  maxDepth = 64
): CanonicalSerializationResult {
  let bytes = 0;
  let nodes = 0;
  const parts: string[] = [];

  const pushStr = (s: string): string | null => {
    bytes += utf8ByteLength(s);
    if (bytes > maxBytes) {
      return "key_bytes_exceeded";
    }
    parts.push(s);
    return null;
  };

  const visit = (v: SimonValue, depth: number): string | null => {
    if (depth > maxDepth) return "nesting_exceeded";
    nodes++;
    if (nodes > maxNodes) return "node_limit_exceeded";

    if (typeof v === "number") {
      if (!Number.isFinite(v)) return "non_finite_number";
      const n = v === 0 ? 0 : v;
      return pushStr(`N:${String(n)}`);
    }
    if (typeof v === "boolean") {
      return pushStr(v ? "B:1" : "B:0");
    }
    if (typeof v === "string") {
      return pushStr(`S:${JSON.stringify(v)}`);
    }
    if (isUnitValue(v)) {
      return pushStr("U");
    }
    if (isActionValue(v)) {
      return "action_not_cacheable";
    }
    if (isVariantValue(v)) {
      const err = pushStr(`V(${JSON.stringify(v.typeId ?? v.type)},${JSON.stringify(v.tag)},`);
      if (err) return err;
      const fKeys = Object.keys(v.fields).sort();
      const open = pushStr("{");
      if (open) return open;
      for (let i = 0; i < fKeys.length; i++) {
        if (i > 0) {
          const comma = pushStr(",");
          if (comma) return comma;
        }
        const k = fKeys[i]!;
        const kErr = pushStr(`${JSON.stringify(k)}:`);
        if (kErr) return kErr;
        const fErr = visit(v.fields[k]!, depth + 1);
        if (fErr) return fErr;
      }
      return pushStr("})");
    }
    if (Array.isArray(v)) {
      const err = pushStr("[");
      if (err) return err;
      for (let i = 0; i < v.length; i++) {
        if (i > 0) {
          const comma = pushStr(",");
          if (comma) return comma;
        }
        const itemErr = visit(v[i]!, depth + 1);
        if (itemErr) return itemErr;
      }
      return pushStr("]");
    }
    const keys = Object.keys(v).sort();
    const open = pushStr("{");
    if (open) return open;
    for (let i = 0; i < keys.length; i++) {
      if (i > 0) {
        const comma = pushStr(",");
        if (comma) return comma;
      }
      const k = keys[i]!;
      const kErr = pushStr(`${JSON.stringify(k)}:`);
      if (kErr) return kErr;
      const vErr = visit((v as Record<string, SimonValue>)[k]!, depth + 1);
      if (vErr) return vErr;
    }
    return pushStr("}");
  };

  const err = visit(value, 0);
  if (err) {
    return { ok: false, reason: err };
  }
  return { ok: true, canonical: parts.join(""), bytes };
}

function freezeCloneSimonValue(value: SimonValue): SimonValue {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (isUnitValue(value) || isActionValue(value)) {
    return value;
  }
  if (isVariantValue(value)) {
    const frozenFields: Record<string, SimonValue> = {};
    for (const k of Object.keys(value.fields)) {
      frozenFields[k] = freezeCloneSimonValue(value.fields[k]!);
    }
    return Object.freeze({
      __simon: "variant" as const,
      type: value.type,
      ...(value.typeId !== undefined ? { typeId: value.typeId } : {}),
      tag: value.tag,
      fields: Object.freeze(frozenFields),
    });
  }
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => freezeCloneSimonValue(item)));
  }
  const out: Record<string, SimonValue> = {};
  for (const k of Object.keys(value)) {
    out[k] = freezeCloneSimonValue((value as Record<string, SimonValue>)[k]!);
  }
  return Object.freeze(out);
}

function isScalarSimonValue(value: SimonValue): boolean {
  return (
    (typeof value === "number" && Number.isFinite(value)) ||
    typeof value === "boolean" ||
    typeof value === "string" ||
    isUnitValue(value)
  );
}

function areLimitsValid(limits: Limits): boolean {
  return (
    Number.isSafeInteger(limits.maxFuel) &&
    limits.maxFuel >= 0 &&
    Number.isSafeInteger(limits.maxAllocations) &&
    limits.maxAllocations >= 0 &&
    Number.isSafeInteger(limits.maxCallDepth) &&
    limits.maxCallDepth >= 0 &&
    Number.isSafeInteger(limits.maxListLength) &&
    limits.maxListLength >= 0 &&
    Number.isSafeInteger(limits.maxRecordFields) &&
    limits.maxRecordFields >= 0 &&
    Number.isSafeInteger(limits.maxStringLength) &&
    limits.maxStringLength >= 0 &&
    Number.isSafeInteger(limits.maxNesting) &&
    limits.maxNesting >= 0 &&
    Number.isSafeInteger(limits.maxActionPayloadBytes) &&
    limits.maxActionPayloadBytes >= 0 &&
    Number.isSafeInteger(limits.maxStateBytes) &&
    limits.maxStateBytes >= 0
  );
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export class ComputeMemoCache {
  readonly policy: ComputeMemoPolicy;
  readonly maxEntries: number;
  readonly maxRetainedBytes: number;
  readonly maxKeyBytes: number;
  readonly maxEntryBytes: number;
  readonly autoMinFuel: number;
  readonly maxValueNodes: number;

  private readonly entries = new Map<string, MemoEntry>();
  private readonly trivialDigests = new Set<string>();
  private retainedBytes = 0;

  private hits = 0;
  private misses = 0;
  private stores = 0;
  private skippedPolicy = 0;
  private skippedIneligible = 0;
  private skippedTooLarge = 0;
  private skippedGuardMismatch = 0;
  private evictions = 0;
  private lookupTimeMs = 0;

  constructor(config: ComputeMemoConfig = {}) {
    this.policy = config.policy ?? "auto";
    this.maxEntries = validateNonNegSafeInt("maxEntries", config.maxEntries ?? 256);
    this.maxRetainedBytes = validateNonNegSafeInt("maxRetainedBytes", config.maxRetainedBytes ?? 256 * 1024);
    this.maxKeyBytes = validateNonNegSafeInt("maxKeyBytes", config.maxKeyBytes ?? 16 * 1024);
    this.maxEntryBytes = validateNonNegSafeInt("maxEntryBytes", config.maxEntryBytes ?? 32 * 1024);
    this.autoMinFuel = validateNonNegSafeInt("autoMinFuel", config.autoMinFuel ?? 16);
    this.maxValueNodes = validateNonNegSafeInt("maxValueNodes", config.maxValueNodes ?? 4096);
  }

  clear(): void {
    this.entries.clear();
    this.trivialDigests.clear();
    this.retainedBytes = 0;
  }

  stats(): ComputeMemoStats {
    return Object.freeze({
      hits: this.hits,
      misses: this.misses,
      stores: this.stores,
      skippedPolicy: this.skippedPolicy,
      skippedIneligible: this.skippedIneligible,
      skippedTooLarge: this.skippedTooLarge,
      skippedGuardMismatch: this.skippedGuardMismatch,
      evictions: this.evictions,
      retainedBytes: this.retainedBytes,
      estimatedPayloadBytes: this.retainedBytes,
      entryCount: this.entries.size,
      lookupTimeMs: this.lookupTimeMs,
    });
  }

  private buildKey(
    sig: CheckedFnSig,
    args: readonly SimonValue[],
    summary: FunctionSummary,
    limits: Limits
  ): string | null {
    const ser = serializeCanonicalValueBounded(
      args as unknown as SimonValue,
      this.maxKeyBytes,
      this.maxValueNodes,
      limits.maxNesting
    );
    if (!ser.ok) {
      this.skippedTooLarge++;
      return null;
    }
    const guardTuple = `${limits.maxListLength},${limits.maxRecordFields},${limits.maxStringLength},${limits.maxNesting},${limits.maxActionPayloadBytes},${limits.maxStateBytes}`;
    return sha256Hex(
      `${SIMON_COMPUTE_SEMANTIC_VERSION}|${summary.semanticDigest}|${sig.moduleId}:${sig.name}|${guardTuple}|${ser.canonical}`
    );
  }

  private isSummaryEligible(summary: FunctionSummary | undefined): summary is FunctionSummary {
    return Boolean(
      summary &&
        summary.analysisStatus === "complete" &&
        summary.valueReuseEligible &&
        summary.hasTrustworthyDependencyIdentity &&
        typeof summary.semanticDigest === "string" &&
        summary.semanticDigest.length > 0
    );
  }

  createHook(checked: CheckedProgram): PlanComputeHook {
    const authentic = isCheckedProgramAuthentic(checked) && checked.status === "valid";
    return {
      beforeCall: (
        sig: CheckedFnSig,
        args: readonly SimonValue[],
        summary: FunctionSummary | undefined,
        limits: Limits,
        headroom: PlanCallHeadroom
      ): PlanComputeBeforeResult | null => {
        if (!authentic || this.policy === "off" || this.maxEntries === 0 || this.maxRetainedBytes === 0) {
          this.skippedPolicy++;
          return null;
        }
        if (!this.isSummaryEligible(summary) || !args.every(isScalarSimonValue)) {
          this.skippedIneligible++;
          return null;
        }
        if (!areLimitsValid(limits)) {
          this.skippedGuardMismatch++;
          return null;
        }
        if (this.policy === "auto" && summary.costBound === "EXACT" && this.trivialDigests.has(summary.semanticDigest!)) {
          this.skippedPolicy++;
          return null;
        }
        const t0 = nowMs();
        const key = this.buildKey(sig, args, summary, limits);
        if (!key) {
          this.lookupTimeMs += nowMs() - t0;
          return null;
        }
        const existing = this.entries.get(key);
        this.lookupTimeMs += nowMs() - t0;
        if (!existing) {
          this.misses++;
          return null;
        }
        if (
          existing.fuelUsed > headroom.fuelRemaining ||
          existing.allocationsUsed > headroom.allocationsRemaining ||
          existing.maxCallDepthReached > headroom.callDepthRemaining
        ) {
          this.skippedGuardMismatch++;
          return null;
        }
        // Refresh LRU order
        this.entries.delete(key);
        this.entries.set(key, existing);
        this.hits++;
        return {
          hit: true,
          value: existing.value,
          fuelUsed: existing.fuelUsed,
          allocationsUsed: existing.allocationsUsed,
          maxCallDepthReached: existing.maxCallDepthReached,
        };
      },

      afterCall: (
        sig: CheckedFnSig,
        args: readonly SimonValue[],
        summary: FunctionSummary | undefined,
        limits: Limits,
        result: SimonValue,
        delta: PlanCallMetricsSnapshot
      ): void => {
        if (!authentic || this.policy === "off" || this.maxEntries === 0 || this.maxRetainedBytes === 0) {
          return;
        }
        if (!this.isSummaryEligible(summary) || !args.every(isScalarSimonValue) || !isScalarSimonValue(result)) {
          this.skippedIneligible++;
          return;
        }
        if (!areLimitsValid(limits)) {
          this.skippedGuardMismatch++;
          return;
        }
        if (this.policy === "auto" && delta.fuelUsed < this.autoMinFuel) {
          if (summary.costBound === "EXACT" && this.trivialDigests.size < this.maxEntries * 4) {
            this.trivialDigests.add(summary.semanticDigest!);
          }
          this.skippedPolicy++;
          return;
        }
        const key = this.buildKey(sig, args, summary, limits);
        if (!key) return;

        const valSer = serializeCanonicalValueBounded(result, this.maxEntryBytes, this.maxValueNodes, limits.maxNesting);
        if (!valSer.ok) {
          this.skippedTooLarge++;
          return;
        }
        const entryBytes = valSer.bytes + key.length + 64;
        if (entryBytes > this.maxEntryBytes || entryBytes > this.maxRetainedBytes) {
          this.skippedTooLarge++;
          return;
        }

        const prev = this.entries.get(key);
        if (prev) {
          this.retainedBytes -= prev.bytes;
          this.entries.delete(key);
        }

        while (
          this.entries.size >= this.maxEntries ||
          this.retainedBytes + entryBytes > this.maxRetainedBytes
        ) {
          const oldestKey = this.entries.keys().next().value as string | undefined;
          if (!oldestKey) break;
          const oldest = this.entries.get(oldestKey)!;
          this.entries.delete(oldestKey);
          this.retainedBytes -= oldest.bytes;
          this.evictions++;
        }

        const frozenValue = freezeCloneSimonValue(result);
        this.entries.set(key, {
          key,
          value: frozenValue,
          bytes: entryBytes,
          fuelUsed: delta.fuelUsed,
          allocationsUsed: delta.allocationsUsed,
          maxCallDepthReached: delta.maxCallDepthReached,
        });
        this.retainedBytes += entryBytes;
        this.stores++;
      },
    };
  }
}

export function createComputeMemoCache(config: ComputeMemoConfig = {}): ComputeMemoCache {
  return new ComputeMemoCache(config);
}

export interface PlanWithMemoOptions {
  readonly cache?: ComputeMemoCache;
  readonly signal?: AbortSignal;
}

export function planWithMemo(
  checked: CheckedProgram,
  eventName: string,
  eventPayload: unknown = null,
  state: unknown = null,
  overrideLimits?: Partial<Limits>,
  options?: PlanWithMemoOptions
): PlanResult {
  const hook = options?.cache ? options.cache.createHook(checked) : undefined;
  return plan(checked, eventName, eventPayload, state, overrideLimits, {
    signal: options?.signal,
    computeHook: hook,
  });
}
