import { type V, qr, transpose, move, dot, scale, check } from "./spatial.js";
import { cross3 } from "./vecmat.js";
import { marchingSquares } from "./implicit.js";
import { clipBall } from "./euclidean.js";
// Published chart and viewing axes, fixed design parameters.
const w = [
  0.7016008207248324, -0.02009090529649608, -0.7119533004060367,
  0.01764471530242499, 0.012798669675275381,
];
const B = [
  [0.4154065905783666, -0.2622346291497524, -0.25773368452142714],
  [-0.8003921812133495, -0.28019681848984446, -0.28365199573610095],
  [0.4309817590108884, -0.23058134114096682, -0.232829264823959],
  [-0.021178688156010178, 0.8868965429200775, -0.11249288575862047],
  [-0.02481748021989552, -0.1138837541395136, 0.8867078308401077],
];
const U = transpose([
  [-0.19972704915143846, -0.38923858865842226],
  [0.9789962057008775, -0.040933300142352566],
  [-0.04093330014235257, 0.9202270296175046],
]);
U.push([...cross3(U[0]!, U[1]!)]);
export function clebsch(sections = true) {
  const ids = [0, 1, 2, 3, 4],
    lines: { x: number[]; d: number[]; f: number }[] = [],
    seen: number[][] = [];
  let residual = 0;
  function add(a: V, b: V, f: number) {
    const { q, rank } = qr(transpose([a, b]));
    check(rank === 2);
    const u = q[0]!,
      v = q[1]!;
    const proj = ids.flatMap((i) =>
      ids.map((j) => u[i]! * u[j]! + v[i]! * v[j]!),
    );
    if (seen.some((s) => Math.hypot(...move(s, proj, -1)) < 1e-8)) return;
    seen.push(proj);
    for (const t of [-1, 0, 1, 2]) {
      const p = move(u, v, t);
      residual = Math.max(
        residual,
        Math.abs(p.reduce((s, x) => s + x, 0)),
        Math.abs(p.reduce((s, x) => s + x ** 3, 0)),
      );
    }
    const h = dot(w, u),
      k = dot(w, v),
      r = h * h + k * k;
    check(r > 1e-10);
    const xyz = (p: V) => transpose(B).map((row) => dot(row, p));
    const x = xyz(move(scale(move(scale(u, h), v, k), 1 / r), w, -1));
    // Match the orientation of Householder QR used by the reference.
    const reflector = move(u, [1, 0, 0, 0, 0], u[0]! < 0 ? -1 : 1);
    const second = move(
      v,
      reflector,
      (-2 * dot(v, reflector)) / dot(reflector, reflector),
    );
    const sign = (u[0]! < 0 ? 1 : -1) * (second[1]! < 0 ? 1 : -1);
    const d = xyz(scale(move(scale(u, -k), v, h), sign / Math.sqrt(r)));
    lines.push({ x, d, f });
  }
  const diff = (i: number, j: number) =>
    ids.map((k) => +(k === i) - +(k === j));
  for (const zero of ids) {
    const [a, ...rest] = ids.filter((i) => i !== zero);
    for (const b of rest) {
      const [c, d] = rest.filter((i) => i !== b);
      add(diff(a!, b), diff(c!, d!), 0);
    }
  }
  function permute(p: number[], left: number[], parity: number): void {
    if (left.length)
      return left.forEach((x, i) =>
        permute(
          [...p, x],
          left.filter((y) => y !== x),
          (parity + i) % 2,
        ),
      );
    const t = p.map((x) => (2 * Math.PI * x) / 5);
    add(t.map(Math.cos), t.map(Math.sin), 1 + parity);
  }
  permute([], ids, 0);
  const counts = [0, 1, 2].map((k) => lines.filter((l) => l.f === k).length);
  check(counts.join() === "15,6,6" && residual < 1e-11);
  const R = 1.25 * Math.max(...lines.map((l) => Math.hypot(...l.x)));
  const view = (p: V) => U.map((row) => dot(p, row) / R);
  const segments = lines.map(({ x, d, f }) => {
    const [a, b] = clipBall(x, d, R).map(view);
    return { a: a!, b: b!, f };
  });
  const field = (p: V) =>
    B.reduce((s, row, i) => s + (w[i]! + dot(row, p)) ** 3, 0);
  const curves: V[][] = [];
  if (sections)
    for (let axis = 0; axis < 3; axis++)
      for (let j = -3; j <= 3; j++) {
        function at(x: number, y: number) {
          const p = [
            -R + Math.round(110 * x) * ((2 * R) / 110),
            -R + Math.round(110 * y) * ((2 * R) / 110),
          ];
          p.splice(axis, 0, -0.88 * R + (j + 3) * ((1.76 * R) / 6));
          return p;
        }
        for (const path of marchingSquares(
          field,
          at,
          110,
          (p) => dot(p, p) <= R * R,
        )) {
          if (path.length < 4) continue;
          // Keep positive values on the left before decimating, as in the print edition.
          const u = axis === 0 ? 1 : 0,
            v = axis === 2 ? 1 : 2;
          const delta = move(path[1]!, path[0]!, -1),
            left = [0, 0, 0];
          left[u] = -delta[v]!;
          left[v] = delta[u]!;
          if (
            field(move(path[0]!, left, 0.001)) <
            field(move(path[0]!, left, -0.001))
          )
            path.reverse();
          const n = Math.min(16, path.length);
          curves.push(
            Array.from(
              { length: n },
              (_, i) => path[Math.floor(i * ((path.length - 1) / (n - 1)))]!,
            ),
          );
        }
      }
  return {
    segments,
    curves: curves.map((c) => c.map(view)),
    counts,
    residual,
    R,
  };
}
