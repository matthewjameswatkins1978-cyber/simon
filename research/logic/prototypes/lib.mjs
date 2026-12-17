// Shared, dependency-free helpers for SIMON-LOGIC-001 prototypes.
// Plain Node ESM; no third-party packages, no network, no writes outside stdout.
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";

export const sha256 = (text) =>
  createHash("sha256").update(text).digest("hex");

export const canonJSON = (value) => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonJSON).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonJSON(value[k])).join(",") + "}";
};

// A transparent, reproducible lexical proxy. NOT a BPE/tokenizer measurement.
export function lexemes(text) {
  const noWs = text.replace(/\s+/g, "");
  const m = noWs.match(/[A-Za-z_$][A-Za-z0-9_$]*|[0-9]+(?:\.[0-9]+)?|"[^"]*"|./g);
  return m ? m.length : 0;
}

export function textStats(text) {
  const bytes = Buffer.byteLength(text, "utf8");
  const deflated = deflateRawSync(Buffer.from(text, "utf8"), { level: 9 }).length;
  return {
    bytes,
    chars: [...text].length,
    lines: text.split(/\r?\n/).length,
    lexemes: lexemes(text),
    deflateBytes: deflated,
  };
}

export function quantile(values, q) {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 0) return 0;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

export function bench(fn, reps = 200) {
  const samples = [];
  let result;
  for (let i = 0; i < reps; i++) {
    const t0 = process.hrtime.bigint();
    result = fn();
    const t1 = process.hrtime.bigint();
    samples.push(Number(t1 - t0) / 1e6);
  }
  return { result, medianMs: quantile(samples, 0.5), p95Ms: quantile(samples, 0.95), reps };
}

export const round = (x, d = 3) => Number(x.toFixed(d));
