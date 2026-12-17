// P2: type-constrained generation vs untyped syntax enumeration, plus bidirectional hole typing.
// The language is a tiny first-order subset: Num, Bool, List<Num>, and Num->Num.
import { bench, round } from "./lib.mjs";

const T = { NUM: "num", BOOL: "bool", LIST: "list", FN: "fn" };

// Context and operator signatures. Arity is the number of child terms.
const CONTEXT = { x: T.NUM, y: T.NUM, xs: T.LIST, f: T.FN };
const LEAVES = [
  { term: ["lit", 0], type: T.NUM },
  { term: ["lit", 1], type: T.NUM },
  { term: ["var", "x"], type: T.NUM },
  { term: ["var", "y"], type: T.NUM },
  { term: ["lit", true], type: T.BOOL },
  { term: ["lit", false], type: T.BOOL },
  { term: ["var", "xs"], type: T.LIST },
  { term: ["lit", null], type: T.LIST }, // nil
];

const OPERATORS = [
  { name: "neg", args: [T.NUM], ret: T.NUM },
  { name: "sum", args: [T.LIST], ret: T.NUM },
  { name: "len", args: [T.LIST], ret: T.NUM },
  { name: "f", args: [T.NUM], ret: T.NUM },
  { name: "add", args: [T.NUM, T.NUM], ret: T.NUM },
  { name: "mul", args: [T.NUM, T.NUM], ret: T.NUM },
  { name: "cons", args: [T.NUM, T.LIST], ret: T.LIST },
  { name: "eq", args: [T.NUM, T.NUM], ret: T.BOOL },
  { name: "if", args: [T.BOOL, "SAME", "SAME"], ret: "SAME" }, // polymorphic if
];

// ---------- Type checker for untyped terms (unification for `if`) ----------
function typeCheck(term, env = CONTEXT) {
  // Returns a type string or throws.
  const go = (t, expected) => {
    if (t[0] === "lit") {
      const lf = LEAVES.find((l) => l.term[0] === "lit" && l.term[1] === t[1]);
      if (!lf) throw new Error("bad literal");
      if (expected && lf.type !== expected) throw new Error("mismatch");
      return lf.type;
    }
    if (t[0] === "var") {
      const ty = env[t[1]];
      if (!ty) throw new Error("unbound " + t[1]);
      if (expected && ty !== expected) throw new Error("mismatch");
      return ty;
    }
    if (t[0] === "op") {
      const op = OPERATORS.find((o) => o.name === t[1]);
      if (!op || op.args.length !== t.length - 2) throw new Error("bad op arity");
      if (op.name === "if") {
        if (go(t[2], T.BOOL) !== T.BOOL) throw new Error("if cond");
        const branchExpected = expected || null;
        const a = go(t[3], branchExpected);
        const b = go(t[4], a);
        if (a !== b) throw new Error("if branch mismatch");
        if (expected && a !== expected) throw new Error("if result mismatch");
        return a;
      }
      if (expected && op.ret !== expected) throw new Error("result mismatch");
      op.args.forEach((argTy, i) => go(t[2 + i], argTy));
      return op.ret;
    }
    throw new Error("bad term");
  };
  return go(term, null);
}

// ---------- Untyped grammar counts by size (all syntactically well-formed terms) ----------
function untypedCounts(maxSize) {
  // term size = 1 + sum(child sizes); leaves size 1.
  const total = new Array(maxSize + 1).fill(0);
  total[0] = 0;
  for (let n = 1; n <= maxSize; n++) {
    let c = n === 1 ? LEAVES.length : 0; // leaves have size 1
    for (const op of OPERATORS) {
      if (op.args.length === 1) c += total[n - 1] || 0;
      else if (op.args.length === 2) {
        for (let i = 1; i <= n - 2; i++) c += (total[i] || 0) * (total[n - 1 - i] || 0);
      } else if (op.args.length === 3) {
        for (let i = 1; i <= n - 3; i++)
          for (let j = 1; j <= n - 2 - i; j++) {
            const k = n - 1 - i - j;
            if (k >= 1) c += (total[i] || 0) * (total[j] || 0) * (total[k] || 0);
          }
      }
    }
    total[n] = c;
  }
  return total;
}

// ---------- Type-directed counts by size (well-typed terms of each type) ----------
function typedCounts(maxSize) {
  const leavesByType = {};
  for (const l of LEAVES) leavesByType[l.type] = (leavesByType[l.type] || 0) + 1;
  const counts = { [T.NUM]: new Array(maxSize + 1).fill(0), [T.BOOL]: new Array(maxSize + 1).fill(0), [T.LIST]: new Array(maxSize + 1).fill(0) };
  const conv = (a, b, n) => {
    let s = 0;
    for (let i = 1; i <= n - a - b; i++) {
      const j = n - a - b - i + 1;
      // implement generic convolution below instead
    }
    return s;
  };
  const conv2 = (arrA, arrB, n, extraNodes = 1) => {
    // sum over sizes i+j = n - extraNodes, i,j >= 1
    let s = 0;
    for (let i = 1; i <= n - extraNodes - 1; i++) {
      const j = n - extraNodes - i;
      if (j >= 1) s += (arrA[i] || 0) * (arrB[j] || 0);
    }
    return s;
  };
  for (let n = 1; n <= maxSize; n++) {
    // leaves
    if (n === 1) for (const t of Object.keys(counts)) counts[t][n] += leavesByType[t] || 0;
    // unary operators (node + child)
    for (const op of OPERATORS.filter((o) => o.args.length === 1)) {
      counts[op.ret][n] += counts[op.args[0]][n - 1] || 0;
    }
    // binary monomorphic operators
    for (const op of OPERATORS.filter((o) => o.args.length === 2)) {
      counts[op.ret][n] += conv2(counts[op.args[0]], counts[op.args[1]], n, 1);
    }
    // polymorphic if : Bool -> T -> T -> T
    for (const t of [T.NUM, T.BOOL, T.LIST]) {
      let s = 0;
      for (let i = 1; i <= n - 3; i++) {
        for (let j = 1; j <= n - 2 - i; j++) {
          const k = n - 1 - i - j;
          if (k >= 1) s += (counts[T.BOOL][i] || 0) * (counts[t][j] || 0) * (counts[t][k] || 0);
        }
      }
      counts[t][n] += s;
    }
  }
  return { counts, leavesByType };
}

// Materialize all untyped terms of exact size n (small n only) to verify counts/type-check.
function enumerateUntyped(n) {
  if (n === 1) return LEAVES.map((l) => l.term);
  const out = [];
  for (const op of OPERATORS) {
    if (op.args.length === 1) {
      for (const a of enumerateUntyped(n - 1)) out.push(["op", op.name, a]);
    } else if (op.args.length === 2) {
      for (let i = 1; i <= n - 2; i++) {
        const j = n - 1 - i;
        if (j < 1) continue;
        const as = enumerateUntyped(i), bs = enumerateUntyped(j);
        for (const a of as) for (const b of bs) out.push(["op", op.name, a, b]);
      }
    } else if (op.args.length === 3) {
      for (let i = 1; i <= n - 3; i++) {
        for (let j = 1; j <= n - 2 - i; j++) {
          const k = n - 1 - i - j;
          if (k < 1) continue;
          const as = enumerateUntyped(i), bs = enumerateUntyped(j), cs = enumerateUntyped(k);
          for (const a of as) for (const b of bs) for (const c of cs) {
            out.push(["op", op.name, a, b, c]);
          }
        }
      }
    }
  }
  return out;
}

// ---------- Type-directed generator: only builds well-typed terms ----------
function generateTyped(type, n, depthLimit = 2) {
  if (n === 1) return LEAVES.filter((l) => l.type === type).map((l) => l.term);
  const out = [];
  if (depthLimit < 0) return out;
  for (const op of OPERATORS) {
    if (op.name === "if") continue;
    if (op.ret !== type) continue;
    if (op.args.length === 1) {
      for (const a of generateTyped(op.args[0], n - 1, depthLimit - 1)) out.push(["op", op.name, a]);
    } else if (op.args.length === 2) {
      for (let i = 1; i <= n - 2; i++) {
        const j = n - 1 - i;
        if (j < 1) continue;
        const as = generateTyped(op.args[0], i, depthLimit - 1);
        const bs = generateTyped(op.args[1], j, depthLimit - 1);
        for (const a of as) for (const b of bs) out.push(["op", op.name, a, b]);
      }
    }
  }
  // polymorphic if at target type
  for (let i = 1; i <= n - 3; i++) {
    for (let j = 1; j <= n - 2 - i; j++) {
      const k = n - 1 - i - j;
      if (k < 1) continue;
      const as = generateTyped(T.BOOL, i, depthLimit - 1);
      const bs = generateTyped(type, j, depthLimit - 1);
      const cs = generateTyped(type, k, depthLimit - 1);
      for (const a of as) for (const b of bs) for (const c of cs) out.push(["op", "if", a, b, c]);
    }
  }
  return out;
}

// ---------- Bidirectional checker with holes ----------
// check(term, expected) propagates expected types into operator arguments.
// synth(term) is bottom-up and cannot assign a type to an unconstrained hole.
function bidirCheck(term, expected) {
  const holeTypes = [];
  const go = (t, exp) => {
    if (t[0] === "hole") {
      holeTypes.push({ index: holeTypes.length, name: t[1] || "h", type: exp === undefined ? "UNKNOWN" : exp });
      return exp === undefined ? "UNKNOWN" : exp;
    }
    if (t[0] === "lit") {
      const lf = LEAVES.find((l) => l.term[0] === "lit" && l.term[1] === t[1]);
      if (!lf) throw new Error("bad literal");
      if (exp !== undefined && lf.type !== exp) throw new Error("mismatch");
      return lf.type;
    }
    if (t[0] === "var") {
      const ty = CONTEXT[t[1]];
      if (!ty) throw new Error("unbound " + t[1]);
      if (exp !== undefined && ty !== exp) throw new Error("mismatch");
      return ty;
    }
    if (t[0] === "op") {
      const op = OPERATORS.find((o) => o.name === t[1]);
      if (!op || op.args.length !== t.length - 2) throw new Error("bad op");
      if (op.name === "if") {
        go(t[2], T.BOOL);
        if (exp !== undefined) {
          go(t[3], exp);
          go(t[4], exp);
          return exp;
        }
        const a = go(t[3], undefined);
        const b = go(t[4], a === "UNKNOWN" ? undefined : a);
        if (a !== "UNKNOWN" && b !== "UNKNOWN" && a !== b) throw new Error("branch mismatch");
        return a === "UNKNOWN" ? b : a;
      }
      if (exp !== undefined && op.ret !== exp) throw new Error("result mismatch");
      op.args.forEach((argTy, i) => go(t[2 + i], argTy));
      return op.ret;
    }
    throw new Error("bad term");
  };
  const ty = go(term, expected);
  return { type: ty, holeTypes };
}

function synth(term) {
  // Bottom-up synthesis with no expected-type propagation.
  if (term[0] === "hole") return { type: "UNKNOWN", holeTypes: [{ name: term[1] || "h", type: "UNKNOWN" }] };
  if (term[0] === "lit") {
    const lf = LEAVES.find((l) => l.term[0] === "lit" && l.term[1] === term[1]);
    return { type: lf.type, holeTypes: [] };
  }
  if (term[0] === "var") return { type: CONTEXT[term[1]], holeTypes: [] };
  const op = OPERATORS.find((o) => o.name === term[1]);
  if (op.name === "if") {
    const c = synth(term[2]);
    const a = synth(term[3]);
    const b = synth(term[4]);
    const branch = a.type === "UNKNOWN" ? b.type : a.type;
    return { type: branch, holeTypes: [...c.holeTypes, ...a.holeTypes, ...b.holeTypes] };
  }
  const holes = [];
  op.args.forEach((argTy, i) => {
    const r = synth(term[2 + i]);
    holes.push(...r.holeTypes);
  });
  return { type: op.ret, holeTypes: holes };
}

// Replace the first matching leaf in a term by a hole, for each leaf position.
function holeVariants(term) {
  const out = [];
  const rec = (t, path) => {
    if (t[0] === "lit" || t[0] === "var") {
      out.push({ path: path.join("."), term: replaceAt(term, path, ["hole", "h"]) });
      return;
    }
    if (t[0] === "op") {
      for (let i = 2; i < t.length; i++) rec(t[i], [...path, i]);
    }
  };
  rec(term, []);
  return out;
}
function replaceAt(term, path, replacement) {
  if (path.length === 0) return replacement;
  const [head, ...rest] = path;
  const copy = term.slice();
  copy[head] = replaceAt(term[head], rest, replacement);
  return copy;
}

export function run() {
  const maxSize = 7;
  const untyped = untypedCounts(maxSize);
  const { counts: typed } = typedCounts(maxSize);

  // Verify by materialization at sizes 1..4 that type-directed counts match type-checking of untyped terms.
  const verification = [];
  for (const n of [1, 2, 3, 4]) {
    const terms = enumerateUntyped(n);
    const byType = { [T.NUM]: 0, [T.BOOL]: 0, [T.LIST]: 0 };
    let wellTyped = 0;
    for (const t of terms) {
      try {
        const ty = typeCheck(t);
        wellTyped++;
        byType[ty]++;
      } catch { /* ill-typed */ }
    }
    const typedSum = typed[T.NUM][n] + typed[T.BOOL][n] + typed[T.LIST][n];
    verification.push({
      size: n,
      untypedTotal: terms.length,
      expectedUntypedTotal: untyped[n],
      enumeratedWellTyped: wellTyped,
      typedDpTotal: typedSum,
      byType,
      typedDpByType: { num: typed[T.NUM][n], bool: typed[T.BOOL][n], list: typed[T.LIST][n] },
      countsMatch: terms.length === untyped[n],
      wellTypedMatch: wellTyped === typedSum,
    });
  }

  // Materialized typed generation sample: all generated terms type-check; measure enumeration time vs untyped.
  const target = T.NUM;
  const nSample = 4;
  const typedSample = generateTyped(target, nSample);
  let typedSampleValid = 0;
  for (const t of typedSample) {
    try { typeCheck(t, CONTEXT); typedSampleValid++; } catch { /* should not happen */ }
  }
  const untypedSample = enumerateUntyped(nSample);
  const tTyped = bench(() => generateTyped(target, nSample), 50);
  const tUntyped = bench(() => enumerateUntyped(nSample), 50);
  const tUntypedChecked = bench(() => {
    const terms = enumerateUntyped(nSample);
    let matched = 0;
    for (const t of terms) {
      try { if (typeCheck(t, CONTEXT) === target) matched++; } catch { /* ill-typed */ }
    }
    return matched;
  }, 50);

  // Fraction table sizes 1..7
  const space = [];
  for (let n = 1; n <= maxSize; n++) {
    const typedTotal = typed[T.NUM][n] + typed[T.BOOL][n] + typed[T.LIST][n];
    space.push({
      size: n,
      untypedTerms: untyped[n],
      wellTypedNum: typed[T.NUM][n],
      wellTypedBool: typed[T.BOOL][n],
      wellTypedList: typed[T.LIST][n],
      wellTypedTotal: typedTotal,
      wellTypedFraction: untyped[n] ? Number((typedTotal / untyped[n]).toPrecision(4)) : 0,
    });
  }

  // Hole typing: bidirectional vs synthesis-only on sample terms.
  const sampleTerms = [
    { term: ["op", "cons", ["var", "x"], ["var", "xs"]], expected: T.LIST },
    { term: ["op", "add", ["lit", 1], ["var", "y"]], expected: T.NUM },
    { term: ["op", "if", ["op", "eq", ["lit", 0], ["var", "x"]], ["op", "mul", ["lit", 1], ["var", "y"]], ["op", "sum", ["var", "xs"]]], expected: T.NUM },
  ];
  const holeReport = [];
  let bidirTypedHoles = 0, totalHoles = 0;
  for (const { term, expected } of sampleTerms) {
    for (const v of holeVariants(term)) {
      totalHoles++;
      const rB = bidirCheck(v.term, expected);
      const rS = synth(v.term);
      const holeB = rB.holeTypes.find((h) => h.type !== "UNKNOWN");
      if (holeB) bidirTypedHoles++;
      holeReport.push({
        path: v.path,
        bidirectionalHoleType: rB.holeTypes.map((h) => h.type).join(",") || "none",
        synthesisHoleType: rS.holeTypes.map((h) => h.type).join(",") || "none",
      });
    }
  }

  return {
    prototype: "typegen",
    verification,
    allVerificationPassed: verification.every((v) => v.countsMatch && v.wellTypedMatch),
    space,
    typedGeneration: {
      targetType: target,
      size: nSample,
      typedGenerated: typedSample.length,
      typedGeneratedValid: typedSampleValid,
      untypedEnumerated: untypedSample.length,
      typedMedianMs: round(tTyped.medianMs, 4),
      untypedEnumerateOnlyMedianMs: round(tUntyped.medianMs, 4),
      untypedEnumerateAndCheckMedianMs: round(tUntypedChecked.medianMs, 4),
      untypedMatchingTargetType: tUntypedChecked.result,
    },
    holes: {
      totalHolePositions: totalHoles,
      bidirectionalTyped: bidirTypedHoles,
      synthesisTyped: holeReport.filter((h) => h.synthesisHoleType !== "UNKNOWN").length,
      samples: holeReport.slice(0, 6),
    },
  };
}

const argPath = process.argv[1] ? process.argv[1].replace(/\\/g, "/") : "";
if (import.meta.url === `file:///${argPath.replace(/^\//, "")}` || import.meta.url === `file://${argPath}`) {
  console.log(JSON.stringify(run(), null, 2));
}
