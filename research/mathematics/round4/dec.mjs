// Spike A — Discrete Exterior Calculus on a rectangular cell complex. Zero dependencies.
// Claim under test: incidence operators (d0: vertices->edges, d1: edges->faces) give EXACT
// topological identities (d1∘d0 = 0, discrete Stokes, Euler characteristic) and a heat
// solver with exact mass conservation and a provable explicit-step bound.
// Operators are integer incidence data; identities are proved by the tests using
// integer-valued forms, where floating-point sums telescope exactly.

export function buildGrid(nx, ny) {
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 1 || ny < 1) throw new RangeError("grid dims");
  const V = (r, c) => r * (nx + 1) + c;
  const edges = []; // [tail, head]
  const hId = [], vId = [];
  for (let r = 0; r <= ny; r++) { hId.push([]); for (let c = 0; c < nx; c++) { hId[r].push(edges.length); edges.push([V(r, c), V(r, c + 1)]); } }
  for (let r = 0; r < ny; r++) { vId.push([]); for (let c = 0; c <= nx; c++) { vId[r].push(edges.length); edges.push([V(r, c), V(r + 1, c)]); } }
  const faces = []; // CCW boundary: bottom +, right +, top -, left -
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++)
    faces.push([[hId[r][c], 1], [vId[r][c + 1], 1], [hId[r + 1][c], -1], [vId[r][c], -1]]);
  const adj = Array.from({ length: (nx + 1) * (ny + 1) }, () => []);
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  return Object.freeze({ nx, ny, nV: (nx + 1) * (ny + 1), edges: Object.freeze(edges), faces: Object.freeze(faces), adj });
}

/** d0: vertex 0-form -> edge 1-form (head minus tail). */
export const applyD0 = (g, f) => g.edges.map(([a, b]) => f[b] - f[a]);
/** d1: edge 1-form -> face 2-form (signed boundary sum). */
export const applyD1 = (g, w) => g.faces.map((face) => face.reduce((s, [e, sgn]) => s + sgn * w[e], 0));
/** Boundary edges with outward CCW sign, for the discrete Stokes check. */
export function boundarySum(g, w) {
  const { nx, ny } = g;
  const hId = (r, c) => r * nx + c, vOff = nx * (ny + 1); // horizontal edges are stored first, row-major
  let s = 0;
  for (let c = 0; c < nx; c++) s += w[hId(0, c)] - w[hId(ny, c)];           // bottom +, top -
  for (let r = 0; r < ny; r++) s += w[vOff + r * (nx + 1) + nx] - w[vOff + r * (nx + 1)]; // right +, left -
  return s;
}
export const eulerCharacteristic = (g) => g.nV - g.edges.length + g.faces.length;

/** Explicit heat flow du/dt = -L u on vertices (graph Laplacian L from incidence: L = d0ᵀ d0).
 *  Stability (proof sketch): L is PSD with λmax ≤ 2·maxDegree = 8 (Gershgorin), so explicit
 *  Euler is stable for dt ≤ 2/λmax; dt ≤ 1/4 is a sufficient worst-case bound on any grid.
 *  Mass Σu is conserved exactly by symmetry of L (each edge contributes antisymmetrically). */
export function heatStep(g, u, dt) {
  if (!(dt > 0) || dt > 0.25) throw new RangeError(`dt ${dt} outside proven stable bound (0, 1/4]`);
  const out = new Float64Array(u.length);
  for (let i = 0; i < u.length; i++) {
    let lap = 0; for (const j of g.adj[i]) lap += u[i] - u[j];
    out[i] = u[i] - dt * lap;
  }
  return out;
}
export const heat = (g, u0, dt, steps) => { let u = Float64Array.from(u0); for (let s = 0; s < steps; s++) u = heatStep(g, u, dt); return u; };
