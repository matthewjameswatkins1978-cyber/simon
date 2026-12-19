// SIMON-BABY-MATHS-001 tests: bounded field expression trees.
// Independent oracles: closed-form scalar values, central finite differences,
// tree/tape cross-evaluation, and structural CSE expectations.
import test from "node:test";
import assert from "node:assert/strict";

import {
  FIELD_LIMITS,
  type FieldNode,
  parseFieldText,
  validateField,
  evalFieldTree,
  compileFieldTape,
  evalFieldTape,
  evalFieldDual,
  fieldGradient,
} from "../src/baby/maths/field.js";
import { DataBoundaryError } from "../src/core/data.js";

const node = (op: string, ...args: unknown[]): FieldNode => ({ op, args });

// ---------- shared fields ------------------------------------------------------

// (x + y) * 2
const F_LINEAR: FieldNode = node("mul", node("add", node("coord", 0), node("coord", 1)), node("const", 2));
// sin(3x) + cos(y)
const F_TRIG: FieldNode = node("add", node("sin", node("mul", node("coord", 0), node("const", 3))), node("cos", node("coord", 1)));
// smooth min of x and y with k = 0.2
const F_SMIN: FieldNode = node("smin", node("coord", 0), node("coord", 1), 0.2);
// sqrt(1 + x^2 + y^2)
const F_RADIUS: FieldNode = node("sqrt", node("add", node("const", 1), node("add", node("mul", node("coord", 0), node("coord", 0)), node("mul", node("coord", 1), node("coord", 1)))));
// clamp(2x, -0.5, 0.5)
const F_CLAMP: FieldNode = node("clamp", node("mul", node("coord", 0), node("const", 2)), -0.5, 0.5);
// vec(x, -x, y)
const F_VEC3: FieldNode = node("vec", node("coord", 0), node("neg", node("coord", 0)), node("coord", 1));
// warp: length of (0.5x, y + 0.25) — inner field over its own point space
const F_WARP: FieldNode = node(
  "warp",
  node("len", node("vec", node("mul", node("coord", 0), node("const", 0.5)), node("add", node("coord", 1), node("const", 0.25)))),
  node("vec", node("add", node("coord", 0), node("const", 0.25)), node("coord", 1))
);

// Nested warp chain: warp^d( x + y ) with a shared translation
const chainWarp = (depth: number): FieldNode => {
  let f: FieldNode = node("add", node("coord", 0), node("coord", 1));
  for (let i = 0; i < depth; i++) {
    f = node("warp", f, node("vec", node("add", node("coord", 0), node("const", 0.1)), node("coord", 1)));
  }
  return f;
};

const GRID_5 = [-1, -0.5, 0, 0.5, 1];
const points2 = (): readonly (readonly number[])[] => {
  const ps: number[][] = [];
  for (const x of GRID_5) for (const y of GRID_5) ps.push([x, y]);
  return ps;
};

const expectBoundary = (code: string, fn: () => unknown): void => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `expected DataBoundaryError ${code}, got ${String(e)}`);
    assert.equal((e as DataBoundaryError).code, code);
    return;
  }
  assert.fail(`expected DataBoundaryError with code ${code}, but no error was thrown`);
};

// ---------- validation and the parse boundary ----------------------------------

test("M1: validateField infers sort, node count and depth", () => {
  const info = validateField(F_LINEAR, 2);
  assert.equal(info.sort, "S");
  assert.equal(info.nodes, 5);
  assert.equal(info.depth, 3);
  assert.equal(info.inputDim, 2);

  const v = validateField(F_VEC3, 2);
  assert.equal(v.sort, "V3");
  assert.equal(validateField(F_WARP, 2).sort, "S");

  // inputDim bounds
  assert.equal(validateField(node("const", 1), 4).sort, "S");
  expectBoundary("BAD_INPUT_DIM", () => validateField(node("const", 1), 0));
  expectBoundary("BAD_INPUT_DIM", () => validateField(node("const", 1), 2.5));
  expectBoundary("BAD_INPUT_DIM", () => validateField(node("const", 1), FIELD_LIMITS.maxInputDim + 1));
});

test("M2: parseFieldText deep-freezes the parsed tree (JSON boundary)", () => {
  const info = parseFieldText(JSON.stringify(F_LINEAR), 2);
  assert.equal(info.sort, "S");
  assert.ok(Object.isFrozen(info.root));
  assert.ok(Object.isFrozen(info.root.args));
  assert.throws(() => {
    (info.root as unknown as { op: string }).op = "tamper";
  }, TypeError);
  // frozen nested node
  assert.throws(() => {
    (info.root.args![0] as unknown as { op: string }).op = "tamper";
  }, TypeError);
  // field round-trips one-to-one through JSON
  assert.deepEqual(JSON.parse(JSON.stringify(info.root)), JSON.parse(JSON.stringify(F_LINEAR)));
});

test("M3: untrusted trees are rejected with precise boundary codes", () => {
  expectBoundary("BAD_JSON", () => parseFieldText("{oops", 2));
  expectBoundary("BAD_NODE", () => parseFieldText("42", 2));
  expectBoundary("BAD_NODE", () => parseFieldText("[]", 2));
  expectBoundary("BAD_NODE", () => parseFieldText('{"args":[]}', 2));
  expectBoundary("UNKNOWN_OP", () => validateField(node("quux", 1), 2));
  expectBoundary("BAD_ARITY", () => validateField(node("add"), 2));
  expectBoundary("BAD_ARITY", () => validateField(node("const", 1, 2), 2));
  expectBoundary("NON_FINITE_CONST", () => validateField(node("const", 1e999), 2));
  expectBoundary("BAD_COORD", () => validateField(node("coord", 2), 2));
  expectBoundary("BAD_COORD", () => validateField(node("coord", -1), 2));
  expectBoundary("BAD_SORT", () => validateField({ op: "const", args: [1], sort: "V2" }, 2));
  expectBoundary("BAD_SORT", () => validateField({ op: "const", args: [1], sort: "Q" as never }, 2));
  expectBoundary("BAD_CLAMP", () => validateField(node("clamp", node("coord", 0), 2, 1), 2));
  expectBoundary("BAD_SMIN", () => validateField(node("smin", node("coord", 0), node("coord", 1), 0), 2));
  expectBoundary("BAD_SMIN", () => validateField(node("smin", node("coord", 0), node("coord", 1), -1), 2));
  expectBoundary("BAD_COMP", () => validateField(node("comp", node("vec", node("coord", 0), node("coord", 1)), 2), 2));
  expectBoundary("BAD_COMP", () => validateField(node("comp", node("vec", node("coord", 0), node("coord", 1)), 1.5), 2));
  expectBoundary("BAD_ARITY", () => validateField(node("vec", node("const", 1)), 2));
  expectBoundary("BAD_NODE", () => validateField(node("vec", 1, 2), 2));
  expectBoundary("BAD_VEC", () => validateField(node("vconst", 1e999, 2), 2));
  expectBoundary("SORT", () => validateField(node("vadd", node("vec", node("coord", 0), node("coord", 1)), node("vec", node("coord", 0), node("coord", 1), node("coord", 0))), 2));
  // warp point expression must have the input dimension
  expectBoundary("SORT", () => validateField(node("warp", node("coord", 0), node("vec", node("coord", 0), node("coord", 1), node("coord", 0))), 2));
  // depth and node-count limits are enforceable per call
  const deep = (n: FieldNode, d: number): FieldNode => (d === 0 ? n : node("neg", deep(n, d - 1)));
  expectBoundary("TOO_DEEP", () => validateField(deep(node("coord", 0), 10), 2, { maxDepth: 4 }));
  expectBoundary("TOO_MANY_NODES", () => validateField(F_TRIG, 2, { maxNodes: 3 }));
  // structural limits default: a saturating chain is refused only at the enormous defaults
  expectBoundary("TOO_DEEP", () => validateField(deep(node("coord", 0), FIELD_LIMITS.maxDepth + 1), 2));
});

// ---------- evaluation and cross-checking --------------------------------------

test("M4: tree evaluator matches closed-form independent oracles exactly", () => {
  assert.equal(evalFieldTree(F_LINEAR, [3, 4], 2), 14);
  assert.equal(
    evalFieldTree(F_TRIG, [0.5, 0.2], 2),
    Math.sin(3 * 0.5) + Math.cos(0.2)
  );
  assert.equal(evalFieldTree(F_VEC3, [2, -3], 2) as readonly number[] instanceof Array, true);
  assert.deepEqual(evalFieldTree(F_VEC3, [2, -3], 2), [2, -2, -3]);
  assert.equal(evalFieldTree(F_WARP, [2, 2], 2), Math.hypot(0.5 * (2 + 0.25), 2 + 0.25));
  assert.equal(evalFieldTree(F_RADIUS, [1, 2], 2), Math.sqrt(6)); // 1 + 1^2 + 2^2 = 6
  assert.equal(
    evalFieldTree(chainWarp(3), [0.3, 0.7], 2),
    0.3 + 0.1 + 0.1 + 0.1 + 0.7 // each warp adds 0.1 to the first coordinate
  );
});

test("M5: tree evaluator rejects bad points and enforces its fuel", () => {
  expectBoundary("BAD_POINT", () => evalFieldTree(F_LINEAR, [1], 2));
  expectBoundary("BAD_POINT", () => evalFieldTree(F_LINEAR, [1, Number.NaN], 2));
  expectBoundary("BAD_POINT", () => evalFieldTree(F_LINEAR, [1, 2, 3], 2));
  expectBoundary("FUEL", () => evalFieldTree(F_LINEAR, [1, 2], 2, 4));
  // exactly enough fuel succeeds: 5 nodes
  assert.equal(evalFieldTree(F_LINEAR, [3, 4], 2, 5), 14);
});

test("M6: tape and tree evaluators agree exactly across a deterministic grid", () => {
  const fields: readonly FieldNode[] = [F_LINEAR, F_TRIG, F_SMIN, F_RADIUS, F_CLAMP, F_WARP, F_VEC3, chainWarp(4)];
  for (const f of fields) {
    const tape = compileFieldTape(f, 2);
    for (const pt of points2()) {
      const a = evalFieldTree(f, pt, 2);
      const b = evalFieldTape(tape, pt);
      assert.deepEqual(b, a, `tape/tree mismatch for field at ${JSON.stringify(pt)}`);
    }
  }
});

test("M7: structural CSE compiles each unique subexpression once", () => {
  // x*x + x*x -> in0, in1, mul, add : 4 instructions
  const f = node("add", node("mul", node("coord", 0), node("coord", 0)), node("mul", node("coord", 0), node("coord", 0)));
  const tape = compileFieldTape(f, 2);
  assert.equal(tape.instrs.length, 4);
  assert.equal(tape.nRegs, 4);
  assert.deepEqual(tape.instrs[0], [0, "input", 0]);
  assert.deepEqual(tape.instrs[1], [1, "input", 1]);
  assert.deepEqual(tape.instrs[2], [2, "mul", 0, 0]);
  assert.deepEqual(tape.instrs[3], [3, "add", 2, 2]);
  // instruction ids are dense indices
  assert.ok(tape.instrs.every((ins, i) => ins[0] === i));
  assert.ok(Object.isFrozen(tape.instrs));
  assert.ok(Object.isFrozen(tape.instrs[0]));
  // duplicated constant folding by CSE: c2 + c2 -> const emitted once
  const f2 = node("add", node("const", 2), node("const", 2));
  const t2 = compileFieldTape(f2, 2);
  assert.equal(t2.instrs.length, 4); // in0, in1, const (once), add
});

test("M8: tapes are frozen JSON-serialisable plain data (replay through JSON)", () => {
  const tape = compileFieldTape(F_TRIG, 2);
  const revived = JSON.parse(JSON.stringify(tape));
  for (const pt of points2()) {
    assert.deepEqual(evalFieldTape(revived, pt), evalFieldTape(tape, pt));
  }
  // deterministic replay: identical evaluation is identically repeatable
  assert.deepEqual(evalFieldTape(tape, [0.25, -0.75]), evalFieldTape(tape, [0.25, -0.75]));
  // vector-valued tape output is a frozen id tuple
  const vt = compileFieldTape(F_VEC3, 2);
  assert.ok(Object.isFrozen(vt.out));
});

test("M9: tape evaluator enforces domain, non-finite and fuel refusals", () => {
  const divTape = compileFieldTape(node("div", node("coord", 0), node("coord", 1)), 2);
  expectBoundary("NON_FINITE", () => evalFieldTape(divTape, [1, 0]));
  expectBoundary("DOMAIN", () => evalFieldTape(compileFieldTape(node("sqrt", node("coord", 0)), 2), [-1, 0]));
  expectBoundary("NON_FINITE", () => evalFieldTape(compileFieldTape(node("exp", node("coord", 0)), 2), [1000, 0]));
  const t = compileFieldTape(F_LINEAR, 2);
  expectBoundary("FUEL", () => evalFieldTape(t, [1, 2], 4));
  assert.equal(evalFieldTape(t, [3, 4], 5), 14);
  // tree evaluator refuses the same class of failure
  expectBoundary("NON_FINITE", () => evalFieldTree(node("div", node("coord", 0), node("coord", 1)), [1, 0], 2));
  expectBoundary("DOMAIN", () => evalFieldTree(node("sqrt", node("coord", 0)), [-1, 0], 2));
});

// ---------- gradients ------------------------------------------------------------

const finiteDifference = (f: FieldNode, pt: readonly number[], i: number, h = 1e-6): number => {
  const hi = pt.map((v, j) => (j === i ? v + h : v));
  const lo = pt.map((v, j) => (j === i ? v - h : v));
  return ((evalFieldTree(f, hi, 2) as number) - (evalFieldTree(f, lo, 2) as number)) / (2 * h);
};

test("M10: dual gradients match central finite-difference oracle", () => {
  const fields: readonly FieldNode[] = [F_LINEAR, F_TRIG, F_SMIN, F_RADIUS, F_CLAMP, F_WARP, chainWarp(3)];
  const pts = points2().filter((p) => p[0] !== 0 && p[1] !== 0); // avoid abs/clamp kink on axes
  for (const f of fields) {
    for (const pt of pts) {
      const g = fieldGradient(f, pt, 2);
      for (let i = 0; i < 2; i++) {
        const fd = finiteDifference(f, pt, i);
        assert.ok(
          Math.abs(g[i]! - fd) <= 2e-6 * (1 + Math.abs(fd)),
          `gradient mismatch d/dx${i} at ${JSON.stringify(pt)}: dual=${g[i]} fd=${fd}`
        );
      }
    }
  }
});

test("M11: subgradient conventions at kinks are honest one-sided values", () => {
  // abs: excluded from M10 by axis filter; check one-sided pieces
  const fAbs = node("abs", node("coord", 0));
  assert.deepEqual(fieldGradient(fAbs, [0.5, 0], 2), [1, 0]);
  assert.deepEqual(fieldGradient(fAbs, [-0.5, 0], 2), [-1, -0]); // -0 derivative sign is preserved honestly
  assert.equal(fieldGradient(fAbs, [0, 0], 2)[0], 0); // declared subgradient at kink
  // clamp outside its range: zero slope
  assert.deepEqual(fieldGradient(F_CLAMP, [10, 0], 2), [0, 0]);
  assert.deepEqual(fieldGradient(F_CLAMP, [0.1, 0], 2), [2, 0]);
  // min/max pick the winning branch's derivative
  const fMin = node("min", node("coord", 0), node("coord", 1));
  assert.deepEqual(fieldGradient(fMin, [1, 2], 2), [1, 0]);
  assert.deepEqual(fieldGradient(fMin, [3, 2], 2), [0, 1]);
  // sqrt at 0: declared subgradient 0, no domain error
  const fSqrt = node("sqrt", node("coord", 0));
  assert.equal(fieldGradient(fSqrt, [0, 0], 2)[0], 0);
});

test("M12: evalFieldDual refuses vector fields and bad coordinates", () => {
  expectBoundary("SORT", () => evalFieldDual(F_VEC3, [1, 2], 2, 0));
  expectBoundary("BAD_COORD", () => evalFieldDual(F_LINEAR, [1, 2], 2, 2));
  expectBoundary("BAD_COORD", () => evalFieldDual(F_LINEAR, [1, 2], 2, -1));
  const [v, d] = evalFieldDual(F_LINEAR, [3, 4], 2, 0);
  assert.equal(v, 14);
  assert.equal(d, 2);
});

test("M13: nested warp gradients are bounded by the shared fuel pool", () => {
  // A nested-warp chain multiplies gradient work exponentially in depth;
  // the shared pool must refuse (FUEL) instead of running away.
  expectBoundary("FUEL", () => evalFieldDual(chainWarp(14), [0.37, 0.53], 2, 0));
  expectBoundary("FUEL", () => fieldGradient(chainWarp(16), [0.37, 0.53], 2));
  // a shallow chain stays cheap and correct (chainWarp(3) is covered by M10)
  const g = fieldGradient(chainWarp(6), [0.2, -0.4], 2, { used: 0, max: 1_000_000 });
  const fd0 = finiteDifference(chainWarp(6), [0.2, -0.4], 0);
  const fd1 = finiteDifference(chainWarp(6), [0.2, -0.4], 1);
  assert.ok(Math.abs(g[0]! - fd0) <= 2e-6 * (1 + Math.abs(fd0)));
  assert.ok(Math.abs(g[1]! - fd1) <= 2e-6 * (1 + Math.abs(fd1)));
});

test("M14: max limits and dimensions behave as declared", () => {
  assert.equal(FIELD_LIMITS.maxDepth, 48);
  assert.equal(FIELD_LIMITS.maxNodes, 512);
  assert.equal(FIELD_LIMITS.maxInputDim, 4);
  assert.equal(FIELD_LIMITS.maxFuel, 100_000);
  // inputDim 3 and 4 accepted with correct sorts
  const f3 = node("add", node("coord", 0), node("coord", 2));
  assert.equal(validateField(f3, 3).sort, "S");
  assert.equal(evalFieldTree(f3, [1, 5, 9], 3), 10);
  const f4 = node("vec", node("coord", 0), node("coord", 1), node("coord", 2), node("coord", 3));
  expectBoundary("BAD_ARITY", () => validateField(f4, 4)); // vec arity is 2 or 3
  const g4 = node("len", node("vec", node("coord", 0), node("coord", 1), node("coord", 2)));
  assert.equal(validateField(g4, 4).sort, "S");
  assert.equal(evalFieldTree(g4, [1, 2, 3, 4], 4), Math.hypot(1, 2, 3));
  // gradients in 3D
  const g = fieldGradient(F_RADIUS, [0.25, -0.5, 1.75], 3);
  const fd = (i: number): number => {
    const h = 1e-6;
    const hi = [0.25, -0.5, 1.75].map((v, j) => (j === i ? v + h : v));
    const lo = [0.25, -0.5, 1.75].map((v, j) => (j === i ? v - h : v));
    return ((evalFieldTree(F_RADIUS, hi, 3) as number) - (evalFieldTree(F_RADIUS, lo, 3) as number)) / (2 * h);
  };
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(g[i]! - fd(i)) <= 2e-6 * (1 + Math.abs(fd(i))));
  }
});
