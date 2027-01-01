import { check, dot, move, scale, transpose, type V } from "./spatial.js";
export function factorSquare(a: readonly V[], tol = 1e-12) {
  transpose(a);
  const n = a.length;
  check(n === a[0]!.length && tol > 0 && tol < 1);
  const m = a.map((row, i) => [...row, ...a.map((_, j) => +(i === j))]);
  const eps = tol * Math.max(...a.map((row) => Math.max(...row.map(Math.abs))));
  let determinant = 1;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++)
      if (Math.abs(m[j]![i]!) > Math.abs(m[pivot]![i]!)) pivot = j;
    if (Math.abs(m[pivot]![i]!) <= eps)
      return { determinant: 0, inverse: null };
    if (i !== pivot) {
      const tmp = m[pivot]!;
      m[pivot] = m[i]!;
      m[i] = tmp;
      determinant *= -1;
    }
    const d = m[i]![i]!;
    determinant *= d;
    m[i] = scale(m[i]!, 1 / d);
    for (let j = 0; j < n; j++)
      if (i !== j) m[j] = move(m[j]!, m[i]!, -m[j]![i]!);
  }
  check(
    Number.isFinite(determinant) && m.every((r) => r.every(Number.isFinite)),
  );
  return { determinant, inverse: m.map((row) => row.slice(n)) };
}
export const lerp = (a: V, b: V, t: number) => move(a, move(b, a, -1), t);
export function linePoint(p: V, d: V, x: V) {
  const dd = dot(d, d);
  check(dd > 0);
  const t = dot(move(x, p, -1), d) / dd,
    point = move(p, d, t);
  return { point, t, distance: Math.hypot(...move(x, point, -1)) };
}
export function linePlane(p: V, d: V, n: V, offset: number, tol = 1e-10) {
  const len = Math.hypot(...n),
    speed = Math.hypot(...d),
    den = dot(d, n),
    h = offset - dot(p, n);
  check(len > 0 && speed > 0 && tol > 0);
  if (Math.abs(den) <= tol * len * speed)
    return { kind: Math.abs(h) <= tol * len ? "contained" : "parallel" };
  return { kind: "point", point: move(p, d, h / den), t: h / den };
}
export function sameLine(a: V, d: V, b: V, e: V, tol = 1e-9) {
  const l = Math.hypot(...e);
  check(l > 0 && tol > 0);
  return (
    linePoint(a, d, b).distance <= tol &&
    linePoint(
      d.map(() => 0),
      d,
      scale(e, 1 / l),
    ).distance <= tol
  );
}

export function clipBall(p: V, d: V, r: number) {
  const dd = dot(d, d);
  check(dd > 0 && r > 0 && Number.isFinite(r));
  const foot = move(p, d, -dot(p, d) / dd),
    h = (r * r - dot(foot, foot)) / dd;
  return h < 0
    ? []
    : [move(foot, d, -Math.sqrt(h)), move(foot, d, Math.sqrt(h))];
}
