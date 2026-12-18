// SIMON-BABY-MATHS-001: bounded field expression trees.
// Strict-TypeScript port of Mathematics Round 3 (research/mathematics/round3/field.mjs,
// commits 4b2caa4/a9590a4), adapted from array trees [op, ...] to the shared baby
// record contract { op, sort?, args? } (FieldExprNode, src/baby/shared/contracts.ts).
//
// A field is an immutable plain-data tree (frozen records/arrays, JSON-serialisable):
//   scalar field:  R^n -> R        vector field: R^n -> R^2 | R^3
// Deliberately NOT a symbolic engine: no simplification, no rewriting, no algebra
// beyond evaluation, structural validation, SSA-tape compilation and forward-dual
// scalar gradients. Bounds are part of the representation: depth, node count,
// input dimension, finite constants and per-evaluation fuel are checked, never assumed.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";

export type FieldSort = "S" | "V2" | "V3";

/**
 * Wire-format node of a field expression tree. `sort` is optional but, when
 * present, must equal the structurally inferred sort (checked in validateField).
 * `args` entries are numbers (leaf/attribute data) or nested FieldNode records.
 */
export interface FieldNode {
  readonly op: string;
  readonly sort?: FieldSort;
  readonly args?: readonly unknown[];
}

export const FIELD_LIMITS = Object.freeze({
  maxDepth: 48,
  maxNodes: 512,
  maxInputDim: 4,
  maxFuel: 100_000,
});

export interface FieldInfo {
  readonly sort: FieldSort;
  readonly nodes: number;
  readonly depth: number;
  readonly inputDim: number;
  readonly root: FieldNode;
}

const fail = (code: string, msg: string): never => {
  throw new DataBoundaryError(code, msg);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Deep-freeze a parsed JSON tree in place. We own the object graph after JSON.parse. */
function deepFreeze(v: unknown): unknown {
  if (Array.isArray(v)) {
    for (const item of v) deepFreeze(item);
    return Object.freeze(v);
  }
  if (typeof v === "object" && v !== null) {
    for (const key of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[key]);
    return Object.freeze(v);
  }
  return v;
}

/** Minimal-shaped check for records coming off the TS/host boundary. */
function asNode(raw: unknown, what: string): FieldNode {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    fail("BAD_NODE", `${what} must be a record {op, args}`);
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec["op"] !== "string") fail("BAD_NODE", `${what}.op must be text`);
  if (rec["args"] !== undefined && !Array.isArray(rec["args"])) {
    fail("BAD_NODE", `${what}.args must be a list when present`);
  }
  return raw as FieldNode;
}

// ---- Structural validation of (possibly untrusted) trees ----------------------

export function validateField(
  rootRaw: unknown,
  inputDim: number,
  limits?: { maxDepth?: number; maxNodes?: number; maxInputDim?: number }
): FieldInfo {
  const maxDepth = limits?.maxDepth ?? FIELD_LIMITS.maxDepth;
  const maxNodes = limits?.maxNodes ?? FIELD_LIMITS.maxNodes;
  // Default cap 4 keeps render fields bounded (FIELD_LIMITS.maxInputDim). The fit
  // contract (fit.ts) passes an explicit maxInputDim for AUGMENTED fields, where
  // parameters ride as extra coordinates: a separate descriptor class (Mathematics
  // R6 FINDINGS), never render fields. Absolute ceiling stays 12.
  const maxInputDim = limits?.maxInputDim ?? FIELD_LIMITS.maxInputDim;
  if (!Number.isInteger(inputDim) || inputDim < 1 || inputDim > 12 || inputDim > maxInputDim) {
    fail("BAD_INPUT_DIM", `inputDim must be an integer in [1, ${maxInputDim}] (absolute ceiling 12), got ${String(inputDim)}`);
  }
  asNode(rootRaw, "root");
  let nodes = 0;
  let depth = 0;
  const walk = (raw: unknown, d: number): FieldSort => {
    if (d > maxDepth) fail("TOO_DEEP", `depth exceeds ${maxDepth}`);
    if (d > depth) depth = d;
    const node = asNode(raw, `node at depth ${d}`);
    if (++nodes > maxNodes) fail("TOO_MANY_NODES", `node count exceeds ${maxNodes}`);
    const op: string = node.op;
    const args = node.args ?? [];
    const declared = node.sort;
    if (declared !== undefined && declared !== "S" && declared !== "V2" && declared !== "V3") {
      fail("BAD_SORT", `unknown sort annotation ${String(declared)} on '${op}'`);
    }
    // Declared sorts are cross-checked against the structurally inferred sort.
    const check = (inferred: FieldSort): FieldSort => {
      if (declared !== undefined && declared !== inferred) {
        fail("BAD_SORT", `'${op}' declares ${declared} but structurally sorts as ${inferred}`);
      }
      return inferred;
    };
    switch (op) {
      case "const": {
        if (args.length !== 1) fail("BAD_ARITY", `'const' wants 1 arg, got ${args.length}`);
        if (!isFin(args[0])) fail("NON_FINITE_CONST", `constant ${String(args[0])}`);
        return check("S");
      }
      case "coord": {
        if (args.length !== 1) fail("BAD_ARITY", `'coord' wants 1 arg, got ${args.length}`);
        const i = args[0];
        if (!Number.isInteger(i) || (i as number) < 0 || (i as number) >= inputDim) {
          fail("BAD_COORD", `coord index ${String(i)} outside inputDim ${inputDim}`);
        }
        return check("S");
      }
      case "add": case "sub": case "mul": case "div": case "min": case "max": {
        if (args.length !== 2) fail("BAD_ARITY", `'${op}' wants 2 args, got ${args.length}`);
        if (walk(args[0], d + 1) !== "S" || walk(args[1], d + 1) !== "S") fail("SORT", `'${op}' needs scalar children`);
        return check("S");
      }
      case "neg": case "abs": case "sin": case "cos": case "exp": case "sqrt": {
        if (args.length !== 1) fail("BAD_ARITY", `'${op}' wants 1 arg, got ${args.length}`);
        if (walk(args[0], d + 1) !== "S") fail("SORT", `'${op}' needs a scalar child`);
        return check("S");
      }
      case "clamp": {
        if (args.length !== 3) fail("BAD_ARITY", `'clamp' wants 3 args, got ${args.length}`);
        const lo = args[1];
        const hi = args[2];
        if (!isFin(lo) || !isFin(hi)) fail("BAD_ARITY", "'clamp' bounds must be finite numbers");
        if ((lo as number) > (hi as number)) fail("BAD_CLAMP", `clamp(${lo}, ${hi})`);
        if (walk(args[0], d + 1) !== "S") fail("SORT", "'clamp' needs a scalar child");
        return check("S");
      }
      case "smin": {
        if (args.length !== 3) fail("BAD_ARITY", `'smin' wants 3 args, got ${args.length}`);
        const k = args[2];
        if (!isFin(k)) fail("BAD_ARITY", "'smin' k must be a finite number");
        if ((k as number) <= 0) fail("BAD_SMIN", `smin k=${String(k)}`);
        if (walk(args[0], d + 1) !== "S" || walk(args[1], d + 1) !== "S") fail("SORT", "'smin' needs scalar children");
        return check("S");
      }
      case "vec": {
        if (args.length !== 2 && args.length !== 3) fail("BAD_ARITY", `'vec' wants 2-3 args, got ${args.length}`);
        for (const c of args) if (walk(c, d + 1) !== "S") fail("SORT", "'vec' components must be scalar");
        return check(`V${args.length}` as FieldSort);
      }
      case "vconst": {
        if (args.length !== 2 && args.length !== 3) fail("BAD_ARITY", `'vconst' wants 2-3 args, got ${args.length}`);
        for (const c of args) if (!isFin(c)) fail("BAD_VEC", "vconst needs 2-3 finite numbers");
        return check(`V${args.length}` as FieldSort);
      }
      case "vadd": case "vsub": {
        if (args.length !== 2) fail("BAD_ARITY", `'${op}' wants 2 args, got ${args.length}`);
        const a = walk(args[0], d + 1);
        const b = walk(args[1], d + 1);
        if (a !== b || a === "S") fail("SORT", `'${op}' needs equal vector sorts, got ${a}/${b}`);
        return check(a);
      }
      case "vneg": {
        if (args.length !== 1) fail("BAD_ARITY", `'vneg' wants 1 arg, got ${args.length}`);
        const a = walk(args[0], d + 1);
        if (a === "S") fail("SORT", "'vneg' needs a vector child");
        return check(a);
      }
      case "vscale": {
        if (args.length !== 2) fail("BAD_ARITY", `'vscale' wants 2 args, got ${args.length}`);
        if (walk(args[0], d + 1) !== "S") fail("SORT", "'vscale' scale must be scalar");
        const v = walk(args[1], d + 1);
        if (v === "S") fail("SORT", "'vscale' needs a vector child");
        return check(v);
      }
      case "dot": {
        if (args.length !== 2) fail("BAD_ARITY", `'dot' wants 2 args, got ${args.length}`);
        const a = walk(args[0], d + 1);
        const b = walk(args[1], d + 1);
        if (a !== b || a === "S") fail("SORT", `'dot' needs equal vector sorts, got ${a}/${b}`);
        return check("S");
      }
      case "len": {
        if (args.length !== 1) fail("BAD_ARITY", `'len' wants 1 arg, got ${args.length}`);
        const a = walk(args[0], d + 1);
        if (a === "S") fail("SORT", "'len' needs a vector child");
        return check("S");
      }
      case "comp": {
        if (args.length !== 2) fail("BAD_ARITY", `'comp' wants 2 args, got ${args.length}`);
        const v = walk(args[0], d + 1);
        const i = args[1];
        if (v === "S" || !Number.isInteger(i) || (i as number) < 0 || (i as number) >= (v === "V2" ? 2 : 3)) {
          fail("BAD_COMP", `comp ${String(i)} of ${v}`);
        }
        return check("S");
      }
      case "warp": {
        if (args.length !== 2) fail("BAD_ARITY", `'warp' wants 2 args, got ${args.length}`);
        const g = walk(args[1], d + 1);
        if (g !== (`V${inputDim}` as FieldSort)) fail("SORT", `warp point must be V${inputDim}, got ${g}`);
        if (walk(args[0], d + 1) !== "S") fail("SORT", "warp field must be scalar");
        return check("S");
      }
    }
    return fail("UNKNOWN_OP", op);
  };
  const sort = walk(rootRaw, 1);
  return { sort, nodes, depth, inputDim, root: rootRaw as FieldNode };
}

/** Parse + validate untrusted JSON text into a frozen field tree. This is the host boundary. */
export function parseFieldText(
  json: string,
  inputDim: number,
  limits?: { maxDepth?: number; maxNodes?: number }
): FieldInfo {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    fail("BAD_JSON", "unparseable field JSON");
  }
  deepFreeze(data);
  return validateField(data, inputDim, limits);
}

// ---- Points --------------------------------------------------------------------

function checkPoint(point: readonly unknown[], inputDim: number): readonly number[] {
  if (point.length !== inputDim) {
    fail("BAD_POINT", `point must have inputDim ${inputDim} coordinates, got ${point.length}`);
  }
  for (let i = 0; i < point.length; i++) {
    if (!isFin(point[i])) fail("BAD_POINT", `point[${i}] is not a finite number`);
  }
  return point as readonly number[];
}

const fin = (v: number, op: string): number => {
  if (!Number.isFinite(v)) fail("NON_FINITE", `'${op}' produced ${String(v)}`);
  return v;
};

// ---- Evaluator 1: tree-walking interpreter (reference semantics) ---------------

/** Scalar-or-vector value produced by evaluating a validated field at a point. */
export type FieldValue = number | readonly number[];

export function evalFieldTree(
  node: FieldNode,
  point: readonly number[],
  inputDim: number,
  fuel: number = FIELD_LIMITS.maxFuel
): FieldValue {
  const rootPoint = checkPoint(point, inputDim);
  let used = 0;
  const ev = (t: FieldNode, p: readonly number[]): FieldValue => {
    if (++used > fuel) fail("FUEL", `fuel ${fuel} exhausted`);
    const op = t.op;
    const a = t.args ?? [];
    switch (op) {
      case "const": return a[0] as number;
      case "coord": return p[a[0] as number] as number;
      case "add": return fin((ev(a[0] as FieldNode, p) as number) + (ev(a[1] as FieldNode, p) as number), op);
      case "sub": return fin((ev(a[0] as FieldNode, p) as number) - (ev(a[1] as FieldNode, p) as number), op);
      case "mul": return fin((ev(a[0] as FieldNode, p) as number) * (ev(a[1] as FieldNode, p) as number), op);
      case "div": return fin((ev(a[0] as FieldNode, p) as number) / (ev(a[1] as FieldNode, p) as number), op);
      case "neg": return -((ev(a[0] as FieldNode, p) as number));
      case "abs": return Math.abs(ev(a[0] as FieldNode, p) as number);
      case "sin": return Math.sin(ev(a[0] as FieldNode, p) as number);
      case "cos": return Math.cos(ev(a[0] as FieldNode, p) as number);
      case "exp": return fin(Math.exp(ev(a[0] as FieldNode, p) as number), op);
      case "sqrt": {
        const v = ev(a[0] as FieldNode, p) as number;
        if (v < 0) fail("DOMAIN", `sqrt(${v})`);
        return Math.sqrt(v);
      }
      case "min": return Math.min(ev(a[0] as FieldNode, p) as number, ev(a[1] as FieldNode, p) as number);
      case "max": return Math.max(ev(a[0] as FieldNode, p) as number, ev(a[1] as FieldNode, p) as number);
      case "clamp": {
        const v = ev(a[0] as FieldNode, p) as number;
        return Math.min(Math.max(v, a[1] as number), a[2] as number);
      }
      case "smin": {
        const x = ev(a[0] as FieldNode, p) as number;
        const y = ev(a[1] as FieldNode, p) as number;
        const k = a[2] as number;
        const h = Math.min(Math.max(0.5 + 0.5 * (y - x) / k, 0), 1);
        return fin(y * (1 - h) + x * h - k * h * (1 - h), op);
      }
      case "vec": return a.map((s) => ev(s as FieldNode, p) as number);
      case "vconst": return [...a] as number[];
      case "vadd": {
        const x = ev(a[0] as FieldNode, p) as readonly number[];
        const y = ev(a[1] as FieldNode, p) as readonly number[];
        return x.map((v, i) => fin(v + y[i]!, op));
      }
      case "vsub": {
        const x = ev(a[0] as FieldNode, p) as readonly number[];
        const y = ev(a[1] as FieldNode, p) as readonly number[];
        return x.map((v, i) => fin(v - y[i]!, op));
      }
      case "vneg": return (ev(a[0] as FieldNode, p) as readonly number[]).map((v) => -v);
      case "vscale": {
        const s = ev(a[0] as FieldNode, p) as number;
        return (ev(a[1] as FieldNode, p) as readonly number[]).map((v) => fin(s * v, op));
      }
      case "dot": {
        const x = ev(a[0] as FieldNode, p) as readonly number[];
        const y = ev(a[1] as FieldNode, p) as readonly number[];
        let acc = 0;
        for (let i = 0; i < x.length; i++) acc = fin(acc + x[i]! * y[i]!, op);
        return acc;
      }
      case "len": return Math.hypot(...((ev(a[0] as FieldNode, p) as readonly number[])));
      case "comp": return (ev(a[0] as FieldNode, p) as readonly number[])[a[1] as number]!;
      case "warp": {
        const gp = ev(a[1] as FieldNode, p) as readonly number[];
        for (let i = 0; i < gp.length; i++) if (!isFin(gp[i])) fail("NON_FINITE", "'warp' produced a non-finite point");
        return ev(a[0] as FieldNode, gp as readonly number[]);
      }
    }
    return fail("UNKNOWN_OP", op);
  };
  return ev(node, rootPoint);
}

// ---- Evaluator 2: SSA register tape with structural CSE (scalar-output kernels)

/** Compiled SSA tape. Every unique scalar subexpression is computed once into a register. */
export interface FieldTape {
  readonly instrs: readonly (readonly [number, string, ...readonly number[]])[];
  readonly out: number | readonly number[];
  readonly nRegs: number;
  readonly inputDim: number;
}

const fnode = (n: unknown): FieldNode => n as FieldNode;

export function compileFieldTape(node: FieldNode, inputDim: number): FieldTape {
  validateField(node, inputDim);
  const instrs: (readonly [number, string, ...readonly number[]])[] = [];
  const cache = new Map<string, number>();
  const emit = (key: string, instr: [string, ...readonly number[]]): number => {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const id = instrs.length; // input instructions are emitted first, so id == instruction index
    instrs.push([id, ...instr] as readonly [number, string, ...readonly number[]]);
    cache.set(key, id);
    return id;
  };

  // Scalar expressions compile to a single register id; vector expressions to arrays of ids.
  const compS = (t: FieldNode, env: readonly number[]): number => {
    const op = t.op;
    const a = t.args ?? [];
    switch (op) {
      case "const": return emit(`c${String(a[0])}`, ["const", a[0] as number]);
      case "coord": return env[a[0] as number] as number;
      case "add": case "sub": case "mul": case "div": case "min": case "max": {
        const x = compS(a[0] as FieldNode, env);
        const y = compS(a[1] as FieldNode, env);
        return emit(`${op}(${x},${y})`, [op, x, y]);
      }
      case "neg": case "abs": case "sin": case "cos": case "exp": case "sqrt": {
        const x = compS(a[0] as FieldNode, env);
        return emit(`${op}(${x})`, [op, x]);
      }
      case "clamp": {
        const x = compS(a[0] as FieldNode, env);
        return emit(`clamp(${x},${a[1]},${a[2]})`, ["clamp", x, a[1] as number, a[2] as number]);
      }
      case "smin": {
        const x = compS(a[0] as FieldNode, env);
        const y = compS(a[1] as FieldNode, env);
        const k = a[2] as number;
        return emit(`smin(${x},${y},${k})`, ["smin", x, y, k]);
      }
      case "dot": {
        const x = compV(a[0] as FieldNode, env);
        const y = compV(a[1] as FieldNode, env);
        let acc = emit(`mul(${x[0]},${y[0]})`, ["mul", x[0]!, y[0]!]);
        for (let i = 1; i < x.length; i++) {
          const m = emit(`mul(${x[i]},${y[i]})`, ["mul", x[i]!, y[i]!]);
          acc = emit(`add(${acc},${m})`, ["add", acc, m]);
        }
        return acc;
      }
      case "len": {
        const x = compV(a[0] as FieldNode, env);
        return emit(`hypot${x.length}(${x.join(",")})`, [`hypot${x.length}` as string, ...x]);
      }
      case "comp": return compV(a[0] as FieldNode, env)[a[1] as number] as number;
      case "warp": {
        const np = compV(a[1] as FieldNode, env);
        return compS(a[0] as FieldNode, np); // warp inlined: CSE sees warped registers
      }
    }
    return fail("SORT", `'${op}' is not a scalar expression`);
  };
  const compV = (t: FieldNode, env: readonly number[]): readonly number[] => {
    const op = t.op;
    const a = t.args ?? [];
    switch (op) {
      case "vec": return a.map((s) => compS(fnode(s), env));
      case "vconst": return a.map((v) => emit(`c${String(v)}`, ["const", v as number]));
      case "vadd": {
        const x = compV(fnode(a[0]), env);
        const y = compV(fnode(a[1]), env);
        return x.map((v, i) => emit(`add(${v},${y[i]})`, ["add", v, y[i]!]));
      }
      case "vsub": {
        const x = compV(fnode(a[0]), env);
        const y = compV(fnode(a[1]), env);
        return x.map((v, i) => emit(`sub(${v},${y[i]})`, ["sub", v, y[i]!]));
      }
      case "vneg": return compV(fnode(a[0]), env).map((v) => emit(`neg(${v})`, ["neg", v]));
      case "vscale": {
        const s = compS(fnode(a[0]), env);
        return compV(fnode(a[1]), env).map((v) => emit(`mul(${s},${v})`, ["mul", s, v]));
      }
      case "const": case "coord": case "add": case "sub": case "mul": case "div":
      case "min": case "max": case "clamp": case "smin": case "neg": case "abs":
      case "sin": case "cos": case "exp": case "sqrt": case "dot": case "len":
      case "comp": case "warp":
        fail("SORT", `'${op}' is scalar, expected a vector expression`);
    }
    return fail("UNKNOWN_OP", op);
  };
  const env0: number[] = [];
  for (let i = 0; i < inputDim; i++) env0.push(emit(`in${i}`, ["input", i]));
  const isScalarOp = node.op !== "vec" && node.op !== "vconst" && node.op !== "vadd"
    && node.op !== "vsub" && node.op !== "vneg" && node.op !== "vscale";
  const out = isScalarOp ? compS(node, env0) : compV(node, env0);
  instrs.forEach((ins) => Object.freeze(ins));
  return {
    instrs: Object.freeze(instrs),
    out: typeof out === "number" ? out : Object.freeze(out),
    nRegs: instrs.length,
    inputDim,
  };
}

export function evalFieldTape(tape: FieldTape, point: readonly number[], fuel: number = FIELD_LIMITS.maxFuel): FieldValue {
  const p = checkPoint(point, tape.inputDim);
  if (tape.instrs.length > fuel) fail("FUEL", `tape has ${tape.instrs.length} instrs > fuel ${fuel}`);
  const R = new Float64Array(tape.nRegs);
  // Register ids are produced by compileFieldTape and are in range by construction;
  // a read through rd() keeps the static type honest (out-of-range Float64Array
  // reads would already yield NaN, never undefined).
  const rd = (i: number): number => R[i]!;
  for (const ins of tape.instrs) {
    const id = ins[0];
    const op = ins[1];
    const a = ins[2] ?? 0;
    const b = ins[3] ?? 0;
    const c = ins[4] ?? 0;
    switch (op) {
      case "input": R[id] = p[a] as number; break;
      case "const": R[id] = a; break;
      case "add": R[id] = fin(rd(a) + rd(b), op); break;
      case "sub": R[id] = fin(rd(a) - rd(b), op); break;
      case "mul": R[id] = fin(rd(a) * rd(b), op); break;
      case "div": R[id] = fin(rd(a) / rd(b), op); break;
      case "min": R[id] = Math.min(rd(a), rd(b)); break;
      case "max": R[id] = Math.max(rd(a), rd(b)); break;
      case "neg": R[id] = -rd(a); break;
      case "abs": R[id] = Math.abs(rd(a)); break;
      case "sin": R[id] = Math.sin(rd(a)); break;
      case "cos": R[id] = Math.cos(rd(a)); break;
      case "exp": R[id] = fin(Math.exp(rd(a)), op); break;
      case "sqrt": if (rd(a) < 0) fail("DOMAIN", `sqrt(${rd(a)})`); R[id] = Math.sqrt(rd(a)); break;
      case "clamp": R[id] = Math.min(Math.max(rd(a), b), c); break;
      case "smin": {
        const x = rd(a);
        const y = rd(b);
        const k = c;
        const h = Math.min(Math.max(0.5 + 0.5 * (y - x) / k, 0), 1);
        R[id] = fin(y * (1 - h) + x * h - k * h * (1 - h), op);
        break;
      }
      case "hypot2": R[id] = Math.hypot(rd(a), rd(b)); break;
      case "hypot3": R[id] = Math.hypot(rd(a), rd(b), rd(c)); break;
      default: fail("UNKNOWN_OP", op);
    }
  }
  return typeof tape.out === "number" ? rd(tape.out) : tape.out.map((i) => rd(i));
}

// ---- Differentiation: forward dual numbers, scalar fields ---------------------

/** Forward-dual value: [value, derivative seed]. */
type Dual = readonly [number, number];

/** Shared mutable fuel pool for dual passes; warp nests gradient passes into the same pool. */
export interface FuelState { used: number; max: number }

export function evalFieldDual(
  node: FieldNode,
  point: readonly number[],
  inputDim: number,
  wrt: number,
  fuelState: FuelState = { used: 0, max: FIELD_LIMITS.maxFuel }
): [number, number] {
  checkPoint(point, inputDim);
  if (!Number.isInteger(wrt) || wrt < 0 || wrt >= inputDim) fail("BAD_COORD", `wrt ${String(wrt)}`);
  const D = (v: number, d = 0): Dual => [v, d] as Dual;
  const ev = (t: FieldNode, p: readonly Dual[]): Dual | readonly Dual[] => {
    if (++fuelState.used > fuelState.max) fail("FUEL", `dual fuel ${fuelState.max} exhausted`);
    const op = t.op;
    const a = t.args ?? [];
    switch (op) {
      case "const": return D(a[0] as number);
      case "coord": return p[a[0] as number] as Dual;
      case "add": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        return D(fin(x[0] + y[0], op), x[1] + y[1]);
      }
      case "sub": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        return D(x[0] - y[0], x[1] - y[1]);
      }
      case "mul": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        return D(fin(x[0] * y[0], op), x[1] * y[0] + x[0] * y[1]);
      }
      case "div": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        return D(fin(x[0] / y[0], op), (x[1] * y[0] - x[0] * y[1]) / (y[0] * y[0]));
      }
      case "neg": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        return D(-x[0], -x[1]);
      }
      case "abs": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        return D(Math.abs(x[0]), x[0] < 0 ? -x[1] : x[0] > 0 ? x[1] : 0);
      }
      case "sin": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        return D(Math.sin(x[0]), x[1] * Math.cos(x[0]));
      }
      case "cos": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        return D(Math.cos(x[0]), -x[1] * Math.sin(x[0]));
      }
      case "exp": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const e = fin(Math.exp(x[0]), op);
        return D(e, x[1] * e);
      }
      case "sqrt": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        if (x[0] < 0) fail("DOMAIN", `sqrt(${x[0]})`);
        const s = Math.sqrt(x[0]);
        return D(s, s === 0 ? 0 : x[1] / (2 * s));
      }
      case "min": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        return x[0] <= y[0] ? x : y;
      }
      case "max": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        return x[0] >= y[0] ? x : y;
      }
      case "clamp": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const lo = a[1] as number;
        const hi = a[2] as number;
        return D(Math.min(Math.max(x[0], lo), hi), x[0] <= lo || x[0] >= hi ? 0 : x[1]);
      }
      case "smin": {
        const x = ev(a[0] as FieldNode, p) as Dual;
        const y = ev(a[1] as FieldNode, p) as Dual;
        const k = a[2] as number;
        const h = Math.min(Math.max(0.5 + 0.5 * (y[0] - x[0]) / k, 0), 1);
        const v = y[0] * (1 - h) + x[0] * h - k * h * (1 - h);
        const dh = h === 0 || h === 1 ? 0 : 0.5 * (y[1] - x[1]) / k;
        return D(fin(v, op), y[1] * (1 - h) - y[0] * dh + x[1] * h + x[0] * dh - k * dh * (1 - 2 * h));
      }
      case "vec": return a.map((s) => ev(s as FieldNode, p) as Dual);
      case "vconst": return (a as readonly number[]).map((v) => D(v));
      case "vadd": {
        const x = ev(a[0] as FieldNode, p) as readonly Dual[];
        const y = ev(a[1] as FieldNode, p) as readonly Dual[];
        return x.map((v, i) => D(fin(v[0] + y[i]![0], op), v[1] + y[i]![1]));
      }
      case "vsub": {
        const x = ev(a[0] as FieldNode, p) as readonly Dual[];
        const y = ev(a[1] as FieldNode, p) as readonly Dual[];
        return x.map((v, i) => D(v[0] - y[i]![0], v[1] - y[i]![1]));
      }
      case "vneg": return (ev(a[0] as FieldNode, p) as readonly Dual[]).map((v) => D(-v[0], -v[1]));
      case "vscale": {
        const s = ev(a[0] as FieldNode, p) as Dual;
        return (ev(a[1] as FieldNode, p) as readonly Dual[]).map((v) => D(fin(s[0] * v[0], op), s[1] * v[0] + s[0] * v[1]));
      }
      case "dot": {
        const x = ev(a[0] as FieldNode, p) as readonly Dual[];
        const y = ev(a[1] as FieldNode, p) as readonly Dual[];
        let v = 0;
        let d = 0;
        for (let i = 0; i < x.length; i++) {
          v = fin(v + x[i]![0] * y[i]![0], op);
          d += x[i]![1] * y[i]![0] + x[i]![0] * y[i]![1];
        }
        return D(v, d);
      }
      case "len": {
        const x = ev(a[0] as FieldNode, p) as readonly Dual[];
        const vs = x.map((q) => q[0]);
        const v = Math.hypot(...vs);
        let d = 0;
        if (v !== 0) for (let i = 0; i < x.length; i++) d += x[i]![0] * x[i]![1];
        return D(v, v === 0 ? 0 : d / v);
      }
      case "comp": return (ev(a[0] as FieldNode, p) as readonly Dual[])[a[1] as number] as Dual;
      case "warp": {
        const gp = ev(a[1] as FieldNode, p) as readonly Dual[];
        const innerPoint = gp.map((q) => q[0]);
        for (let i = 0; i < innerPoint.length; i++) {
          if (!isFin(innerPoint[i])) fail("NON_FINITE", "'warp' produced a non-finite point");
        }
        // Nested warp gradients share the caller's fuel pool so nested warps cannot
        // multiply work exponentially beyond the pool: bounded by construction.
        const g = fieldGradient(a[0] as FieldNode, innerPoint as readonly number[], inputDim, fuelState);
        const val = evalFieldDual(a[0] as FieldNode, innerPoint as readonly number[], inputDim, 0, fuelState)[0];
        let d = 0;
        for (let i = 0; i < gp.length; i++) d += g[i]! * gp[i]![1];
        return D(val, d);
      }
    }
    return fail("UNKNOWN_OP", op);
  };
  const pDual: readonly Dual[] = point.map((v, i) => D(v, i === wrt ? 1 : 0));
  const out = ev(node, pDual);
  if (Array.isArray(out) && Array.isArray(out[0])) fail("SORT", "evalFieldDual is for scalar fields");
  return out as Dual as [number, number];
}

/** Full scalar gradient: one dual pass per input coordinate of the point. */
export function fieldGradient(
  node: FieldNode,
  point: readonly number[],
  inputDim: number,
  fuelState: FuelState = { used: 0, max: FIELD_LIMITS.maxFuel }
): readonly number[] {
  return point.map((_, i) => evalFieldDual(node, point, inputDim, i, fuelState)[1]);
}
