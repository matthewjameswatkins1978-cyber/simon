import { move, dot, check, type V } from "../maths/spatial.js";
export { clipBall } from "../maths/euclidean.js";
export function clipPlane(poly: V[], normal: V, offset: number, closed = true) {
  check(poly.length <= 65536 && dot(normal, normal) > 0);
  const out: V[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!,
      b = poly[(i + 1) % poly.length]!,
      u = dot(a, normal) - offset,
      v = dot(b, normal) - offset;
    if (u <= 0) out.push(a);
    if ((closed || i + 1 < poly.length) && u * v < 0)
      out.push(move(a, move(b, a, -1), u / (u - v)));
  }
  return out;
}
export function camera({
  yaw = 0,
  tilt = 0,
  zoom = 1,
  origin = [0, 0, 0],
  focal = Infinity,
  cx = 0,
  cy = 0,
} = {}) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    u = Math.cos(tilt),
    v = Math.sin(tilt);
  check(zoom > 0 && focal > 0);
  return (p: V) => {
    check(p.length === 3 && p.every(Number.isFinite));
    const a = move(p, origin, -1),
      z = a[2]! * c - a[0]! * s,
      depth = z * u + a[1]! * v;
    check(depth < focal);
    const k = zoom / (1 - depth / focal);
    return {
      x: cx + k * (a[0]! * c + a[2]! * s),
      y: cy - k * (a[1]! * u - z * v),
      depth,
    };
  };
}
export function wireframe(surface: (u: number, v: number) => V, n: number) {
  check(Number.isInteger(n) && n > 0 && n <= 192);
  const rows = Array.from({ length: n + 1 }, (_, j) =>
    Array.from({ length: n + 1 }, (_, i) => surface(i / n, j / n)),
  );
  return [...rows, ...rows.map((_, i) => rows.map((row) => row[i]!))];
}
export function vectorField(field: (p: V) => V, n: number, length: number) {
  const points = wireframe((x, y) => [2 * x - 1, 2 * y - 1, 0], n)
    .slice(0, n + 1)
    .flat();
  return points.map((p) => [p, move(p, field(p), length)]);
}
