// Round 3 independent oracle additions for SIMON-P acceptance.
// Reuses Round 2's independent evaluator/reference helpers read-only; no Simon core
// code is imported here. Expectations are computed from the documented contract.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export {
  evalNode,
  deepEqual,
  normProgram,
  normExpr,
  normBlock,
  classifyProposal,
  parseRationalLiteral,
  refRat,
  refHold,
  PROPOSAL_PRECEDENCE,
  OracleError,
} from "../../round2/lib/oracle.mjs";

export function hashFile(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function round2Provenance() {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = join(here, "..", "..", "round2");
  const files = [
    "lib/proposal.mjs",
    "lib/oracle.mjs",
    "run.mjs",
    "fixtures/repair-tasks.json",
    "fixtures/heldout-tasks.json",
  ];
  const out = {};
  for (const f of files) out[f] = hashFile(join(root, f));
  return out;
}

// Generic AST normalizer: strips source/identity metadata (id, span, nodeCount) and
// compares structural AST shape. Works with any additional SIMON-P node kinds the
// implementation may add, without knowing their names.
export function genericNormAst(value) {
  if (Array.isArray(value)) return value.map(genericNormAst);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value)) {
      if (k === "id" || k === "span" || k === "nodeCount") continue;
      out[k] = genericNormAst(value[k]);
    }
    return out;
  }
  return value;
}

// Canonicalise a type string enough to compare record field order independently.
function parseTypeString(src) {
  let i = 0;
  const s = src;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const ident = () => { ws(); const st = i; while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) i++; return s.slice(st, i); };
  function type() {
    ws();
    if (s[i] === "{") {
      i++;
      const fields = [];
      ws();
      while (i < s.length && s[i] !== "}") {
        const name = ident();
        ws(); if (s[i] === ":") i++;
        const t = type();
        fields.push([name, t]);
        ws(); if (s[i] === ",") { i++; ws(); }
        if (!name) break;
      }
      if (s[i] === "}") i++;
      fields.sort((a, b) => a[0].localeCompare(b[0]));
      return { kind: "record", fields };
    }
    const name = ident();
    ws();
    if (name === "list" && s[i] === "<") {
      i++;
      const item = type();
      ws(); if (s[i] === ">") i++;
      return { kind: "list", item };
    }
    return { kind: "name", name };
  }
  const t = type();
  ws();
  if (i !== s.length || !t.kind) return null;
  return t;
}
function canonicalType(t) {
  if (!t) return null;
  if (t.kind === "name") return t.name;
  if (t.kind === "list") return `list<${canonicalType(t.item)}>`;
  if (t.kind === "record") return `{ ${t.fields.map(([n, f]) => `${n}: ${canonicalType(f)}`).join(", ")} }`;
  return null;
}
export function extractTypeAliases(source) {
  const aliases = {};
  const re = /^\s*type\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s*$/gm;
  let m;
  while ((m = re.exec(String(source ?? ""))) !== null) aliases[m[1]] = m[2].trim();
  return aliases;
}
function expandTypeAliases(ast, aliases, seen = new Set()) {
  if (!ast) return ast;
  if (ast.kind === "name") {
    const alias = aliases[ast.name];
    if (alias && !seen.has(ast.name)) {
      const parsed = parseTypeString(alias);
      if (parsed) return expandTypeAliases(parsed, aliases, new Set([...seen, ast.name]));
    }
    return ast;
  }
  if (ast.kind === "list") return { kind: "list", item: expandTypeAliases(ast.item, aliases, seen) };
  if (ast.kind === "record") {
    return { kind: "record", fields: ast.fields.map(([n, t]) => [n, expandTypeAliases(t, aliases, seen)]) };
  }
  return ast;
}
export function canonicalTypeString(src, aliases = {}) {
  const parsed = parseTypeString(String(src ?? ""));
  if (parsed) return canonicalType(expandTypeAliases(parsed, aliases));
  return String(src ?? "").replace(/\s+/g, " ").trim();
}
export function holeTypeMatches(actual, expected, aliases = {}) {
  return canonicalTypeString(actual, aliases) === canonicalTypeString(expected, aliases);
}

// ---------- Independent exact rational/time reference helpers (BigInt oracle) ----------
import { refRat, deepEqual } from "../../round2/lib/oracle.mjs";

function toBig(r) { return { n: BigInt(r.n), d: BigInt(r.d) }; }
function gcdBig(a, b) {
  let x = a < 0n ? -a : a, y = b < 0n ? -b : b;
  while (y !== 0n) { const t = x % y; x = y; y = t; }
  return x === 0n ? 1n : x;
}
function fromBig(n, d) {
  if (d === 0n) throw new Error("DIVISION_BY_ZERO");
  let sign = d < 0n ? -1n : 1n;
  n = n * sign; d = d * sign;
  const g = gcdBig(n, d);
  n /= g; d /= g;
  if (n < BigInt(Number.MIN_SAFE_INTEGER) || n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("SAFE_INTEGER_OVERFLOW");
  if (d < 1n || d > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("SAFE_INTEGER_OVERFLOW");
  return { n: Number(n === 0n ? 0n : n), d: Number(d) };
}
export function refTimeAdd(a, b) {
  const x = toBig(a), y = toBig(b);
  return fromBig(x.n * y.d + y.n * x.d, x.d * y.d);
}
export function refTimeSub(a, b) {
  const x = toBig(a), y = toBig(b);
  return fromBig(x.n * y.d - y.n * x.d, x.d * y.d);
}
export function refTimeMul(a, b) {
  const x = toBig(a), y = toBig(b);
  return fromBig(x.n * y.n, x.d * y.d);
}
export function refTimeCmp(a, b) {
  const x = toBig(a), y = toBig(b);
  const l = x.n * y.d, r = y.n * x.d;
  return l < r ? -1 : l > r ? 1 : 0;
}
export function refTimeToTicks(t, ppq) {
  const x = toBig(t);
  const num = x.n * BigInt(ppq);
  if (num % x.d !== 0n) throw new Error("INEXACT_TICK_CONVERSION");
  return Number(num / x.d);
}
export function refTimeInWindow(t, start, end) {
  return refTimeCmp(t, start) >= 0 && refTimeCmp(t, end) < 0;
}

export function refRange(start, end) {
  const out = [];
  for (let v = start; v < end; v++) out.push(v === 0 ? 0 : v);
  return out;
}

export function refSegment(value, duration) {
  return { value, duration: { n: duration.n, d: duration.d } };
}

export function refSegments(list) {
  return list.map(([value, n, d]) => refSegment(value, refRat(n, d)));
}

export function refTotalDuration(segments) {
  let total = { n: 0, d: 1 };
  for (const seg of segments) total = refTimeAdd(total, seg.duration);
  return total;
}

export function refOnsets(segments) {
  const out = [{ n: 0, d: 1 }];
  let cur = { n: 0, d: 1 };
  for (const seg of segments) {
    cur = refTimeAdd(cur, seg.duration);
    out.push(cur);
  }
  return out;
}

export function refReverse(list) { return [...list].reverse(); }
export function refRotate(list, k) {
  if (list.length === 0) return [];
  const shift = ((k % list.length) + list.length) % list.length;
  return [...list.slice(shift), ...list.slice(0, shift)];
}
export function refPatternVariation(motif) {
  return refRotate(refReverse(motif), 1);
}

// Normal-check: expected values are always compared order-insensitively for records.
export function valueEquals(a, b) { return deepEqual(a, b); }
