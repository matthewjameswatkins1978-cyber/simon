// Augmented-field validation for the fit contract. Round-3's render-field format caps
// inputDim at 4 (x, y, z, t) — fitting fields carry parameters as extra coordinates and
// legitimately need more (7-8 here). This validator mirrors Round-3 sort rules exactly,
// with a fit-specific cap of 12 total coordinates and the same depth/node bounds.
// The divergence is deliberate and documented (FINDINGS): production must decide
// whether augmented fields are a separate descriptor class — they are NOT render fields.
const SCALAR_BIN = new Set(["add", "sub", "mul", "div", "min", "max"]);
const SCALAR_UN = new Set(["neg", "abs", "sin", "cos", "exp", "sqrt"]);
export const MAX_AUG_DIM = 12;
export function validateAugmented(tree, totalDim) {
  if (!Number.isInteger(totalDim) || totalDim < 1 || totalDim > MAX_AUG_DIM) throw Object.assign(new Error(`augmented dim ${totalDim}`), { code: "BAD_INPUT_DIM" });
  let nodes = 0;
  const fail = (code, msg) => { throw Object.assign(new Error(msg), { code }); };
  const walk = (t, depth) => {
    if (depth > 48) fail("TOO_DEEP", "depth>48");
    if (!Array.isArray(t) || typeof t[0] !== "string") fail("BAD_NODE", "node");
    if (++nodes > 512) fail("TOO_MANY_NODES", "nodes>512");
    const [op, ...r] = t;
    const arity = (n) => { if (r.length !== n) fail("BAD_ARITY", op); };
    if (op === "const") { arity(1); if (!Number.isFinite(r[0])) fail("NON_FINITE_CONST", op); return "S"; }
    if (op === "coord") { arity(1); if (!Number.isInteger(r[0]) || r[0] < 0 || r[0] >= totalDim) fail("BAD_COORD", `coord ${r[0]} vs dim ${totalDim}`); return "S"; }
    if (SCALAR_BIN.has(op)) { arity(2); if (walk(r[0], depth + 1) !== "S" || walk(r[1], depth + 1) !== "S") fail("SORT", op); return "S"; }
    if (SCALAR_UN.has(op)) { arity(1); if (walk(r[0], depth + 1) !== "S") fail("SORT", op); return "S"; }
    if (op === "clamp") { arity(3); if (!Number.isFinite(r[1]) || !Number.isFinite(r[2]) || r[1] > r[2]) fail("BAD_CLAMP", op); if (walk(r[0], depth + 1) !== "S") fail("SORT", op); return "S"; }
    if (op === "smin") { arity(3); if (!Number.isFinite(r[2]) || r[2] <= 0) fail("BAD_SMIN", op); if (walk(r[0], depth + 1) !== "S" || walk(r[1], depth + 1) !== "S") fail("SORT", op); return "S"; }
    if (op === "vec") { if (r.length !== 2 && r.length !== 3) fail("BAD_ARITY", op); for (const c of r) if (walk(c, depth + 1) !== "S") fail("SORT", op); return `V${r.length}`; }
    if (op === "vconst") { arity(1); if (!Array.isArray(r[0]) || (r[0].length !== 2 && r[0].length !== 3) || !r[0].every(Number.isFinite)) fail("BAD_VEC", op); return `V${r[0].length}`; }
    if (op === "vadd" || op === "vsub") { arity(2); const a = walk(r[0], depth + 1), b = walk(r[1], depth + 1); if (a !== b || !a.startsWith("V")) fail("SORT", op); return a; }
    if (op === "vneg") { arity(1); const a = walk(r[0], depth + 1); if (!a.startsWith("V")) fail("SORT", op); return a; }
    if (op === "vscale") { arity(2); if (walk(r[0], depth + 1) !== "S") fail("SORT", op); const v = walk(r[1], depth + 1); if (!v.startsWith("V")) fail("SORT", op); return v; }
    if (op === "dot") { arity(2); const a = walk(r[0], depth + 1), b = walk(r[1], depth + 1); if (a !== b || !a.startsWith("V")) fail("SORT", op); return "S"; }
    if (op === "len") { arity(1); if (!walk(r[0], depth + 1).startsWith("V")) fail("SORT", op); return "S"; }
    if (op === "comp") { arity(2); const v = walk(r[0], depth + 1); if (!v.startsWith("V") || !Number.isInteger(r[1]) || r[1] < 0 || r[1] >= Number(v[1])) fail("BAD_COMP", op); return "S"; }
    if (op === "warp") { arity(2); const g = walk(r[1], depth + 1); if (!g.startsWith("V")) fail("SORT", op); if (walk(r[0], depth + 1) !== "S") fail("SORT", op); return "S"; }
    fail("UNKNOWN_OP", op);
  };
  const sort = walk(tree, 0);
  if (sort !== "S") fail("SORT", "fitting field must be scalar");
  return Object.freeze({ sort, nodes, inputDim: totalDim });
}
