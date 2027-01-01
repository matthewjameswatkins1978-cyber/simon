import { check, move, type V } from "./spatial.js";
type Sample = { p: V; y: number };
type Edge = [V, V];
function face(c: Sample[]): Edge[] {
  const cuts: V[] = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i]!,
      b = c[(i + 1) % c.length]!;
    if (a.y > 0 !== b.y > 0)
      cuts.push(move(a.p, move(b.p, a.p, -1), a.y / (a.y - b.y)));
  }
  if (cuts.length === 4 && c[0]!.y > 0 === c.reduce((s, v) => s + v.y, 0) > 0)
    cuts.push(cuts.shift()!);
  return cuts.length === 4
    ? [
        [cuts[0]!, cuts[1]!],
        [cuts[2]!, cuts[3]!],
      ]
    : cuts.length
      ? [[cuts[0]!, cuts[1]!]]
      : [];
}
function stitch(edges: Edge[]) {
  const key = (p: V) =>
    p.map((x) => (Math.abs(x) < 5e-11 ? "0" : x.toFixed(10))).join(",");
  const links = new Map<string, Set<Edge>>();
  for (const e of edges)
    for (const p of e) {
      const k = key(p);
      if (!links.has(k)) links.set(k, new Set());
      links.get(k)!.add(e);
    }
  const paths: V[][] = [];
  for (const degree of [1, 2])
    for (const [start, set] of links) {
      if (set.size !== degree) continue;
      let k = start;
      const path: V[] = [];
      while (links.get(k)?.size) {
        const e: Edge = links.get(k)!.values().next().value!;
        const [a, b] = key(e[0]) === k ? e : ([e[1], e[0]] as Edge);
        if (!path.length) path.push(a);
        path.push(b);
        links.get(k)!.delete(e);
        k = key(b);
        links.get(k)!.delete(e);
      }
      paths.push(path);
    }
  return paths;
}
export function marchingSquares(
  f: (p: V) => number,
  at: (x: number, y: number) => V,
  n: number,
  inside: (p: V) => boolean = () => true,
) {
  check(Number.isInteger(n) && n > 0 && n <= 512);
  const edges: Edge[] = [];
  let prev: Sample[] = [];
  for (let j = 0; j <= n; j++) {
    const row: Sample[] = [];
    for (let i = 0; i <= n; i++) {
      const p = at(i / n, j / n),
        y = f(p);
      check(Number.isFinite(y));
      row.push({ p, y });
      if (i && j) {
        const c = [prev[i - 1]!, prev[i]!, row[i]!, row[i - 1]!].filter((s) =>
          inside(s.p),
        );
        if (c.length >= 3) edges.push(...face(c));
      }
    }
    prev = row;
  }
  return stitch(edges);
}
// Face-connected marching cubes. Stitch face intersections before triangulation.
export function marchingCubes(f: (p: V) => number, n: number, r = 1) {
  check(
    Number.isInteger(n) && n > 0 && n <= 48 && r >= 1e-6 && Number.isFinite(r),
  );
  const triangles: V[][] = [];
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const cube = Array.from({ length: 8 }, (_, i) => {
          const p = [x, y, z].map(
            (v, j) => r * ((2 * (v + ((i >> j) & 1))) / n - 1),
          );
          const y0 = f(p);
          check(Number.isFinite(y0));
          return { p, y: y0 };
        });
        const edges = [
          [0, 1, 3, 2],
          [4, 5, 7, 6],
          [0, 1, 5, 4],
          [2, 3, 7, 6],
          [0, 2, 6, 4],
          [1, 3, 7, 5],
        ].flatMap((ids) => face(ids.map((i) => cube[i]!)));
        if (!edges.length) continue;
        for (const path of stitch(edges))
          for (let i = 2; i < path.length - 1; i++) {
            check(triangles.length < 120000);
            triangles.push([path[0]!, path[i - 1]!, path[i]!]);
          }
      }
  return triangles;
}
export const sphere = (center: V, r: number) => (p: V) =>
  Math.hypot(...move(p, center, -1)) - r;
