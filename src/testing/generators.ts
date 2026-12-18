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

export function generateValue(
  spec: GeneratorSpec,
  rng: () => number,
  budget: ResourceBudget,
  depth = 0
): unknown {
  if (!budget.charge("nodes", 1).ok) return null;
  if (depth > 16) return null;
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
      const maxLen = Math.min(spec.maxLen ?? 8, 64);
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
      const maxLen = Math.min(spec.maxLen ?? 6, 32);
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
      const maxDen = Math.max(1, Math.min(spec.maxDen ?? 16, 64));
      const d = 1 + Math.floor(rng() * maxDen);
      const n = spec.positive ? 1 + Math.floor(rng() * maxDen) : Math.floor(rng() * (2 * maxDen + 1)) - maxDen;
      return { n, d };
    }
  }
}

export function enumerateFiniteDomain(
  spec: GeneratorSpec,
  maxItems: number
): { readonly complete: boolean; readonly values: readonly SimonValue[] } {
  const pushAll = (items: unknown[]): { readonly complete: boolean; readonly values: readonly SimonValue[] } =>
    items.length <= maxItems
      ? { complete: true, values: items as readonly SimonValue[] }
      : { complete: false, values: [] };

  switch (spec.kind) {
    case "bool":
      return pushAll([false, true]);
    case "int": {
      const lo = Math.ceil(spec.min);
      const hi = Math.floor(spec.max);
      if (hi < lo) return pushAll([]);
      if (hi - lo + 1 > maxItems) return { complete: false, values: [] };
      const out: number[] = [];
      for (let v = lo; v <= hi; v++) out.push(v === 0 ? 0 : v);
      return pushAll(out);
    }
    case "oneOf":
      return pushAll([...spec.values]);
    case "record": {
      const keys = Object.keys(spec.fields).sort();
      let acc: Record<string, unknown>[] = [{}];
      for (const k of keys) {
        const sub = enumerateFiniteDomain(spec.fields[k]!, maxItems);
        if (!sub.complete) return { complete: false, values: [] };
        const next: Record<string, unknown>[] = [];
        for (const prefix of acc) {
          for (const v of sub.values) {
            if (next.length >= maxItems && next.length + 1 > maxItems) {
              return { complete: false, values: [] };
            }
            next.push({ ...prefix, [k]: v });
          }
        }
        acc = next;
      }
      return pushAll(acc);
    }
    case "variant": {
      const out: unknown[] = [];
      for (const c of spec.cases) {
        const fieldKeys = Object.keys(c.fields ?? {}).sort();
        if (fieldKeys.length === 0) {
          out.push({ __simon: "variant", type: spec.type, tag: c.tag, fields: {} });
          if (out.length > maxItems) return { complete: false, values: [] };
        } else {
          const recDom = enumerateFiniteDomain({ kind: "record", fields: c.fields! }, maxItems);
          if (!recDom.complete) return { complete: false, values: [] };
          for (const f of recDom.values) {
            out.push({ __simon: "variant", type: spec.type, tag: c.tag, fields: f });
            if (out.length > maxItems) return { complete: false, values: [] };
          }
        }
      }
      return pushAll(out);
    }
    default:
      return { complete: false, values: [] };
  }
}

/**
 * Bounded deterministic shrinking toward simpler candidate values.
 * Note: a reduced counterexample is NOT guaranteed to be mathematically minimal.
 */
export function shrinkCandidates(spec: GeneratorSpec, value: unknown, maxCandidates = 32): unknown[] {
  const out: unknown[] = [];
  const push = (v: unknown) => {
    if (out.length < maxCandidates) out.push(v);
  };
  switch (spec.kind) {
    case "int":
    case "num": {
      const n = value as number;
      if (typeof n !== "number" || !Number.isFinite(n)) return out;
      const target = spec.min <= 0 && spec.max >= 0 ? 0 : spec.min;
      if (n !== target) push(target);
      let cur = n;
      while (out.length < maxCandidates && cur !== target) {
        const mid = spec.kind === "int" || spec.integer
          ? Math.trunc((cur + target) / 2)
          : Number(((cur + target) / 2).toFixed(4));
        if (mid === cur || mid === target) break;
        push(mid);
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
      if (s.length > minLen) push(s.slice(0, minLen));
      for (let len = Math.floor(s.length / 2); len > minLen && out.length < maxCandidates; len = Math.floor(len / 2)) {
        push(s.slice(0, len));
      }
      return out;
    }
    case "list": {
      const arr = value as unknown[];
      const minLen = spec.minLen ?? 0;
      if (!Array.isArray(arr)) return out;
      if (arr.length > minLen) push(arr.slice(0, minLen));
      if (arr.length > minLen + 1) {
        push(arr.slice(0, Math.max(minLen, Math.floor(arr.length / 2))));
        push(arr.slice(1));
      }
      for (let i = 0; i < arr.length && out.length < maxCandidates; i++) {
        for (const sub of shrinkCandidates(spec.item, arr[i], 3)) {
          const copy = arr.slice();
          copy[i] = sub;
          push(copy);
          if (out.length >= maxCandidates) break;
        }
      }
      return out;
    }
    case "record": {
      const rec = value as Record<string, unknown>;
      if (!rec || typeof rec !== "object") return out;
      for (const k of Object.keys(spec.fields).sort()) {
        for (const sub of shrinkCandidates(spec.fields[k]!, rec[k], 4)) {
          push({ ...rec, [k]: sub });
          if (out.length >= maxCandidates) break;
        }
      }
      return out;
    }
    default:
      return out;
  }
}
