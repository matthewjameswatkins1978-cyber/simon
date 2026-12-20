import { ResourceBudget } from "../core/budget.js";
import { SimonValue } from "../core/types.js";
import { GeneratorSpec } from "./types.js";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULT_ALPHABET = "abc012 _-";
const MAX_GENERATOR_DEPTH = 16;
const MAX_TEXT_LEN = 256;
const MAX_LIST_LEN = 64;
const MAX_RATIONAL_DEN = 1024;

export type GeneratorValidationResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly what: string;
      readonly why: string;
      readonly whatNext: readonly string[];
    };

export function validateGeneratorSpec(spec: GeneratorSpec, depth = 0): GeneratorValidationResult {
  if (!spec || typeof spec !== "object") {
    return {
      ok: false,
      what: "Invalid generator specification.",
      why: "Generator must be an object.",
      whatNext: ["Provide a valid GeneratorSpec object."],
    };
  }
  if (depth > MAX_GENERATOR_DEPTH) {
    return {
      ok: false,
      what: "Generator nesting depth exceeded.",
      why: `Generator nesting depth exceeds maximum (${MAX_GENERATOR_DEPTH}).`,
      whatNext: ["Flatten or simplify nested generator specifications."],
    };
  }
  switch (spec.kind) {
    case "int": {
      if (!Number.isSafeInteger(spec.min) || !Number.isSafeInteger(spec.max)) {
        return {
          ok: false,
          what: "Unsafe integer generator bounds.",
          why: `int generator bounds must be safe integers, got [${String(spec.min)}, ${String(spec.max)}].`,
          whatNext: ["Use finite safe integers for min and max."],
        };
      }
      if (spec.min > spec.max) {
        return {
          ok: false,
          what: "Reversed integer generator bounds.",
          why: `int generator min (${spec.min}) exceeds max (${spec.max}).`,
          whatNext: ["Ensure min <= max."],
        };
      }
      if (!Number.isSafeInteger(spec.max - spec.min)) {
        return {
          ok: false,
          what: "Integer generator span exceeds safe integer range.",
          why: `int generator span (${spec.max} - ${spec.min}) is not a safe integer.`,
          whatNext: ["Narrow [min, max] so max - min is a safe integer."],
        };
      }
      return { ok: true };
    }
    case "num": {
      if (!Number.isFinite(spec.min) || !Number.isFinite(spec.max)) {
        return {
          ok: false,
          what: "Non-finite number generator bounds.",
          why: `num generator bounds must be finite, got [${String(spec.min)}, ${String(spec.max)}].`,
          whatNext: ["Use finite numbers for min and max."],
        };
      }
      if (spec.min > spec.max) {
        return {
          ok: false,
          what: "Reversed number generator bounds.",
          why: `num generator min (${spec.min}) exceeds max (${spec.max}).`,
          whatNext: ["Ensure min <= max."],
        };
      }
      if (!Number.isFinite(spec.max - spec.min)) {
        return {
          ok: false,
          what: "Number generator span overflows finite range.",
          why: `num generator span (${spec.max} - ${spec.min}) is not finite.`,
          whatNext: ["Narrow [min, max] so max - min is finite."],
        };
      }
      if (spec.integer) {
        const lo = Math.ceil(spec.min);
        const hi = Math.floor(spec.max);
        if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || !Number.isSafeInteger(hi - lo)) {
          return {
            ok: false,
            what: "Unsafe integer bounds in num generator.",
            why: `Integer num generator bounds [${lo}, ${hi}] exceed safe integer range.`,
            whatNext: ["Use safe integer bounds when integer: true."],
          };
        }
        if (lo > hi) {
          return {
            ok: false,
            what: "Empty integer domain in num generator.",
            why: `No integer lies in [${spec.min}, ${spec.max}].`,
            whatNext: ["Widen [min, max] to include at least one integer."],
          };
        }
      }
      return { ok: true };
    }
    case "bool":
      return { ok: true };
    case "text": {
      const minLen = spec.minLen ?? 0;
      const maxLen = spec.maxLen ?? 8;
      if (!Number.isSafeInteger(minLen) || minLen < 0 || minLen > MAX_TEXT_LEN) {
        return {
          ok: false,
          what: "Invalid text generator minLen.",
          why: `text minLen must be an integer in [0, ${MAX_TEXT_LEN}], got ${String(spec.minLen)}.`,
          whatNext: [`Set minLen between 0 and ${MAX_TEXT_LEN}.`],
        };
      }
      if (!Number.isSafeInteger(maxLen) || maxLen < 0 || maxLen > MAX_TEXT_LEN) {
        return {
          ok: false,
          what: "Invalid text generator maxLen.",
          why: `text maxLen must be an integer in [0, ${MAX_TEXT_LEN}], got ${String(spec.maxLen)}.`,
          whatNext: [`Set maxLen between 0 and ${MAX_TEXT_LEN}.`],
        };
      }
      if (minLen > maxLen) {
        return {
          ok: false,
          what: "Reversed text length bounds.",
          why: `text minLen (${minLen}) exceeds maxLen (${maxLen}).`,
          whatNext: ["Ensure minLen <= maxLen."],
        };
      }
      if (spec.alphabet !== undefined && spec.alphabet.length === 0) {
        return {
          ok: false,
          what: "Empty text generator alphabet.",
          why: "text generator alphabet must be non-empty when provided.",
          whatNext: ["Provide a non-empty alphabet or omit it to use the default."],
        };
      }
      return { ok: true };
    }
    case "list": {
      const minLen = spec.minLen ?? 0;
      const maxLen = spec.maxLen ?? 6;
      if (!Number.isSafeInteger(minLen) || minLen < 0 || minLen > MAX_LIST_LEN) {
        return {
          ok: false,
          what: "Invalid list generator minLen.",
          why: `list minLen must be an integer in [0, ${MAX_LIST_LEN}], got ${String(spec.minLen)}.`,
          whatNext: [`Set minLen between 0 and ${MAX_LIST_LEN}.`],
        };
      }
      if (!Number.isSafeInteger(maxLen) || maxLen < 0 || maxLen > MAX_LIST_LEN) {
        return {
          ok: false,
          what: "Invalid list generator maxLen.",
          why: `list maxLen must be an integer in [0, ${MAX_LIST_LEN}], got ${String(spec.maxLen)}.`,
          whatNext: [`Set maxLen between 0 and ${MAX_LIST_LEN}.`],
        };
      }
      if (minLen > maxLen) {
        return {
          ok: false,
          what: "Reversed list length bounds.",
          why: `list minLen (${minLen}) exceeds maxLen (${maxLen}).`,
          whatNext: ["Ensure minLen <= maxLen."],
        };
      }
      return validateGeneratorSpec(spec.item, depth + 1);
    }
    case "record": {
      if (!spec.fields || typeof spec.fields !== "object") {
        return {
          ok: false,
          what: "Invalid record generator fields.",
          why: "record generator requires a fields object.",
          whatNext: ["Provide fields mapping field names to GeneratorSpec."],
        };
      }
      for (const k of Object.keys(spec.fields).sort()) {
        const res = validateGeneratorSpec(spec.fields[k]!, depth + 1);
        if (!res.ok) return res;
      }
      return { ok: true };
    }
    case "oneOf": {
      if (!Array.isArray(spec.values) || spec.values.length === 0) {
        return {
          ok: false,
          what: "Empty oneOf generator.",
          why: "oneOf generator requires at least one candidate value.",
          whatNext: ["Provide a non-empty values array."],
        };
      }
      return { ok: true };
    }
    case "variant": {
      if (typeof spec.type !== "string" || spec.type.length === 0) {
        return {
          ok: false,
          what: "Invalid variant generator type.",
          why: "variant generator requires a non-empty type name.",
          whatNext: ["Specify the variant type name."],
        };
      }
      if (!Array.isArray(spec.cases) || spec.cases.length === 0) {
        return {
          ok: false,
          what: "Empty variant generator cases.",
          why: "variant generator requires at least one constructor case.",
          whatNext: ["Provide at least one case in cases."],
        };
      }
      for (const c of spec.cases) {
        if (!c || typeof c.tag !== "string" || c.tag.length === 0) {
          return {
            ok: false,
            what: "Invalid variant generator case tag.",
            why: "Each variant case must have a non-empty tag.",
            whatNext: ["Provide a valid tag for each variant case."],
          };
        }
        for (const k of Object.keys(c.fields ?? {}).sort()) {
          const res = validateGeneratorSpec(c.fields![k]!, depth + 1);
          if (!res.ok) return res;
        }
      }
      return { ok: true };
    }
    case "rational": {
      if (spec.maxDen !== undefined && (!Number.isSafeInteger(spec.maxDen) || spec.maxDen < 1 || spec.maxDen > MAX_RATIONAL_DEN)) {
        return {
          ok: false,
          what: "Invalid rational generator maxDen.",
          why: `rational maxDen must be an integer in [1, ${MAX_RATIONAL_DEN}], got ${String(spec.maxDen)}.`,
          whatNext: [`Set maxDen between 1 and ${MAX_RATIONAL_DEN}.`],
        };
      }
      return { ok: true };
    }
    default:
      return {
        ok: false,
        what: "Unknown generator kind.",
        why: `Unsupported generator kind '${String((spec as { kind?: unknown }).kind)}'.`,
        whatNext: ["Use a supported generator kind from describeTestingCapabilities()."],
      };
  }
}

export function generateValue(
  spec: GeneratorSpec,
  rng: () => number,
  budget: ResourceBudget,
  depth = 0
): unknown {
  if (!budget.charge("nodes", 1).ok) return null;
  if (depth > MAX_GENERATOR_DEPTH) return null;
  switch (spec.kind) {
    case "int": {
      const lo = Math.ceil(spec.min);
      const hi = Math.floor(spec.max);
      if (hi < lo) return lo;
      return lo + Math.floor(rng() * (hi - lo + 1));
    }
    case "num": {
      if (spec.integer) {
        const lo = Math.ceil(spec.min);
        const hi = Math.floor(spec.max);
        return hi < lo ? lo : lo + Math.floor(rng() * (hi - lo + 1));
      }
      const raw = spec.min + rng() * (spec.max - spec.min);
      return Number(raw.toFixed(4));
    }
    case "bool":
      return rng() < 0.5;
    case "text": {
      const minLen = spec.minLen ?? 0;
      const maxLen = Math.min(spec.maxLen ?? 8, MAX_TEXT_LEN);
      const len = minLen + Math.floor(rng() * Math.max(1, maxLen - minLen + 1));
      const alpha = spec.alphabet && spec.alphabet.length > 0 ? spec.alphabet : DEFAULT_ALPHABET;
      let out = "";
      for (let i = 0; i < len; i++) {
        if (!budget.charge("nodes", 1).ok) break;
        out += alpha[Math.floor(rng() * alpha.length)]!;
      }
      return out;
    }
    case "list": {
      const minLen = spec.minLen ?? 0;
      const maxLen = Math.min(spec.maxLen ?? 6, MAX_LIST_LEN);
      const len = minLen + Math.floor(rng() * Math.max(1, maxLen - minLen + 1));
      const out: unknown[] = [];
      for (let i = 0; i < len; i++) {
        if (budget.isExhausted) break;
        out.push(generateValue(spec.item, rng, budget, depth + 1));
      }
      return out;
    }
    case "record": {
      const rec: Record<string, unknown> = {};
      for (const k of Object.keys(spec.fields).sort()) {
        if (budget.isExhausted) break;
        rec[k] = generateValue(spec.fields[k]!, rng, budget, depth + 1);
      }
      return rec;
    }
    case "oneOf": {
      if (spec.values.length === 0) return null;
      return spec.values[Math.floor(rng() * spec.values.length)];
    }
    case "variant": {
      if (spec.cases.length === 0) return null;
      const c = spec.cases[Math.floor(rng() * spec.cases.length)]!;
      const fields: Record<string, unknown> = {};
      for (const k of Object.keys(c.fields ?? {}).sort()) {
        if (budget.isExhausted) break;
        fields[k] = generateValue(c.fields![k]!, rng, budget, depth + 1);
      }
      return { __simon: "variant", type: spec.type, tag: c.tag, fields };
    }
    case "rational": {
      const maxDen = Math.max(1, Math.min(spec.maxDen ?? 16, MAX_RATIONAL_DEN));
      const d = 1 + Math.floor(rng() * maxDen);
      const n = spec.positive ? 1 + Math.floor(rng() * maxDen) : Math.floor(rng() * (2 * maxDen + 1)) - maxDen;
      return { n, d };
    }
  }
}

export type FiniteDomainStatus =
  | "complete"
  | "too_large"
  | "not_finite"
  | "invalid_spec"
  | "exhausted"
  | "cancelled";

export interface FiniteDomainResult {
  readonly status: FiniteDomainStatus;
  readonly complete: boolean;
  readonly values: readonly SimonValue[];
  readonly reason?: string;
}

export function enumerateFiniteDomain(
  spec: GeneratorSpec,
  maxItems: number,
  budget?: ResourceBudget,
  signal?: AbortSignal,
  depth = 0
): FiniteDomainResult {
  if (signal?.aborted) {
    return { status: "cancelled", complete: false, values: [], reason: "Enumeration cancelled via AbortSignal." };
  }
  if (depth === 0) {
    const v = validateGeneratorSpec(spec);
    if (!v.ok) {
      return { status: "invalid_spec", complete: false, values: [], reason: v.why };
    }
  }
  if (depth > MAX_GENERATOR_DEPTH) {
    return { status: "too_large", complete: false, values: [], reason: "Generator nesting depth exceeds limit." };
  }
  if (!Number.isSafeInteger(maxItems) || maxItems < 0) {
    return { status: "invalid_spec", complete: false, values: [], reason: `Invalid maxItems: ${String(maxItems)}.` };
  }

  switch (spec.kind) {
    case "bool": {
      if (2 > maxItems) {
        return { status: "too_large", complete: false, values: [], reason: `Domain size 2 exceeds cap ${maxItems}.` };
      }
      if (budget && !budget.charge("nodes", 2).ok) {
        return { status: "exhausted", complete: false, values: [], reason: budget.reason ?? "Budget exhausted." };
      }
      return { status: "complete", complete: true, values: [false, true] };
    }
    case "int":
    case "num": {
      if (spec.kind === "num" && !spec.integer) {
        return {
          status: "not_finite",
          complete: false,
          values: [],
          reason: "Non-integer num generator is not finite-enumerable.",
        };
      }
      const lo = Math.ceil(spec.min);
      const hi = Math.floor(spec.max);
      if (hi < lo) return { status: "complete", complete: true, values: [] };
      const span = hi - lo;
      if (span >= maxItems) {
        return {
          status: "too_large",
          complete: false,
          values: [],
          reason: `Integer domain size exceeds cap ${maxItems}.`,
        };
      }
      const count = span + 1;
      if (budget && !budget.charge("nodes", count).ok) {
        return { status: "exhausted", complete: false, values: [], reason: budget.reason ?? "Budget exhausted." };
      }
      const out: number[] = [];
      for (let k = 0; k < count; k++) {
        if (signal?.aborted) {
          return { status: "cancelled", complete: false, values: [], reason: "Enumeration cancelled via AbortSignal." };
        }
        const val = lo + k;
        out.push(val === 0 ? 0 : val);
      }
      return { status: "complete", complete: true, values: out as readonly SimonValue[] };
    }
    case "oneOf": {
      if (spec.values.length > maxItems) {
        return {
          status: "too_large",
          complete: false,
          values: [],
          reason: `oneOf domain size (${spec.values.length}) exceeds cap ${maxItems}.`,
        };
      }
      if (budget && !budget.charge("nodes", spec.values.length).ok) {
        return { status: "exhausted", complete: false, values: [], reason: budget.reason ?? "Budget exhausted." };
      }
      return { status: "complete", complete: true, values: spec.values as readonly SimonValue[] };
    }
    case "record": {
      let acc: Record<string, unknown>[] = [{}];
      for (const k of Object.keys(spec.fields).sort()) {
        if (signal?.aborted) {
          return { status: "cancelled", complete: false, values: [], reason: "Enumeration cancelled via AbortSignal." };
        }
        const sub = enumerateFiniteDomain(spec.fields[k]!, maxItems, budget, signal, depth + 1);
        if (!sub.complete) return sub;
        const productSize = acc.length * sub.values.length;
        if (productSize > maxItems) {
          return {
            status: "too_large",
            complete: false,
            values: [],
            reason: `Record Cartesian product (${productSize}) exceeds cap ${maxItems}.`,
          };
        }
        if (budget && productSize > 0 && !budget.charge("nodes", productSize).ok) {
          return { status: "exhausted", complete: false, values: [], reason: budget.reason ?? "Budget exhausted." };
        }
        const next: Record<string, unknown>[] = [];
        for (const base of acc) {
          for (const v of sub.values) {
            if (signal?.aborted) {
              return { status: "cancelled", complete: false, values: [], reason: "Enumeration cancelled via AbortSignal." };
            }
            next.push({ ...base, [k]: v });
          }
        }
        acc = next;
      }
      return { status: "complete", complete: true, values: acc as readonly SimonValue[] };
    }
    case "variant": {
      const out: SimonValue[] = [];
      for (const c of spec.cases) {
        if (signal?.aborted) {
          return { status: "cancelled", complete: false, values: [], reason: "Enumeration cancelled via AbortSignal." };
        }
        const recSpec: GeneratorSpec = { kind: "record", fields: c.fields ?? {} };
        const remaining = maxItems - out.length;
        const sub = enumerateFiniteDomain(recSpec, remaining, budget, signal, depth + 1);
        if (!sub.complete) return sub;
        if (out.length + sub.values.length > maxItems) {
          return {
            status: "too_large",
            complete: false,
            values: [],
            reason: `Variant domain exceeds cap ${maxItems}.`,
          };
        }
        if (budget && sub.values.length > 0 && !budget.charge("nodes", sub.values.length).ok) {
          return { status: "exhausted", complete: false, values: [], reason: budget.reason ?? "Budget exhausted." };
        }
        for (const fields of sub.values) {
          out.push({
            __simon: "variant",
            type: spec.type,
            tag: c.tag,
            fields: fields as Record<string, SimonValue>,
          } as unknown as SimonValue);
        }
      }
      return { status: "complete", complete: true, values: out };
    }
    default:
      return {
        status: "not_finite",
        complete: false,
        values: [],
        reason: `Generator kind '${spec.kind}' is not finite-enumerable.`,
      };
  }
}

/**
 * Bounded deterministic shrinking toward simpler candidate values.
 * Note: a reduced counterexample is NOT guaranteed to be mathematically minimal.
 */
export function shrinkCandidates(
  spec: GeneratorSpec,
  value: unknown,
  maxCandidates = 32,
  budget?: ResourceBudget,
  signal?: AbortSignal,
  depth = 0
): unknown[] {
  const out: unknown[] = [];
  if (signal?.aborted || budget?.isExhausted || depth > MAX_GENERATOR_DEPTH || maxCandidates <= 0) {
    return out;
  }
  const push = (v: unknown): boolean => {
    if (out.length >= maxCandidates || signal?.aborted) return false;
    if (budget && !budget.charge("nodes", 1).ok) return false;
    out.push(v);
    return true;
  };
  switch (spec.kind) {
    case "int":
    case "num": {
      const n = value as number;
      if (typeof n !== "number" || !Number.isFinite(n)) return out;
      const target = spec.min <= 0 && spec.max >= 0 ? 0 : spec.min;
      if (n !== target && !push(target)) return out;
      let cur = n;
      while (out.length < maxCandidates && cur !== target && !signal?.aborted && !budget?.isExhausted) {
        const mid = spec.kind === "int" || spec.integer
          ? Math.trunc((cur + target) / 2)
          : Number(((cur + target) / 2).toFixed(4));
        if (!Number.isFinite(mid) || mid === cur || mid === target) break;
        if (!push(mid)) break;
        cur = mid;
      }
      return out;
    }
    case "bool":
      if (value === true) push(false);
      return out;
    case "text": {
      const s = value as string;
      const minLen = spec.minLen ?? 0;
      if (typeof s !== "string") return out;
      if (s.length > minLen && !push(s.slice(0, minLen))) return out;
      for (let len = Math.floor(s.length / 2); len > minLen && out.length < maxCandidates; len = Math.floor(len / 2)) {
        if (!push(s.slice(0, len))) break;
      }
      return out;
    }
    case "list": {
      const arr = value as unknown[];
      const minLen = spec.minLen ?? 0;
      if (!Array.isArray(arr)) return out;
      if (arr.length > minLen && !push(arr.slice(0, minLen))) return out;
      if (arr.length > minLen + 1) {
        if (!push(arr.slice(0, Math.max(minLen, Math.floor(arr.length / 2))))) return out;
        if (!push(arr.slice(1))) return out;
      }
      for (let i = 0; i < arr.length && out.length < maxCandidates; i++) {
        if (signal?.aborted || budget?.isExhausted) break;
        for (const sub of shrinkCandidates(spec.item, arr[i], 3, budget, signal, depth + 1)) {
          const copy = arr.slice();
          copy[i] = sub;
          if (!push(copy)) break;
        }
      }
      return out;
    }
    case "record": {
      const rec = value as Record<string, unknown>;
      if (!rec || typeof rec !== "object") return out;
      for (const k of Object.keys(spec.fields).sort()) {
        if (signal?.aborted || budget?.isExhausted) break;
        for (const sub of shrinkCandidates(spec.fields[k]!, rec[k], 4, budget, signal, depth + 1)) {
          if (!push({ ...rec, [k]: sub })) break;
        }
      }
      return out;
    }
    default:
      return out;
  }
}
