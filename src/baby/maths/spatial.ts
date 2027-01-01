// Dense row-major matrices. Q is returned as a list of orthonormal columns.
export type V = readonly number[];
type M = readonly V[];
export function check(ok: boolean) {
  if (!ok)
    throw new RangeError("Invalid dimensions, budget or degenerate geometry");
}
export function dot(a: V, b: V) {
  check(a.length === b.length && a.length > 0 && a.length <= 64);
  const x = a.reduce((s, v, i) => s + v * b[i]!, 0);
  check(Number.isFinite(x));
  return x;
}
export function move(a: V, b: V, t = 1) {
  check(a.length === b.length && a.length <= 64 && Number.isFinite(t));
  return a.map((v, i) => v + t * b[i]!);
}
export const scale = (a: V, t: number) => a.map((x) => x * t);
export function transpose(a: M) {
  check(
    a.length > 0 &&
      a.length <= 64 &&
      a[0]!.length > 0 &&
      a[0]!.length <= 64 &&
      a.every((r) => r.length === a[0]!.length && r.every(Number.isFinite)),
  );
  return a[0]!.map((_, j) => a.map((r) => r[j]!));
}
export function multiply(a: M, b: M) {
  const cols = transpose(b);
  transpose(a);
  return a.map((r) => cols.map((c) => dot(r, c)));
}
export function qr(a: M, tol = 1e-12) {
  const cols = transpose(a),
    q: number[][] = [];
  check(tol > 0 && tol < 1);
  const eps = tol * Math.max(...cols.map((c) => Math.hypot(...c)));
  function reject(c: V) {
    let v = [...c];
    for (let pass = 0; pass < 2; pass++)
      for (const u of q) v = move(v, u, -dot(u, v));
    return v;
  }
  for (const c of cols) {
    const v = reject(c),
      n = Math.hypot(...v);
    if (n > eps) q.push(scale(v, 1 / n));
  }
  const rank = q.length,
    r = q.map((u) => cols.map((c) => dot(u, c)));
  for (let i = 0; i < a.length && q.length < a.length; i++) {
    const v = reject(a.map((_, j) => +(j === i))),
      n = Math.hypot(...v);
    if (n > 1e-10) q.push(scale(v, 1 / n));
  }
  check(q.length === a.length);
  return { q: q.slice(0, rank), r, rank, complement: q.slice(rank) };
}
export const nullSpace = (a: M, tol = 1e-12) =>
  qr(transpose(a), tol).complement;
export function solve(a: M, b: V, tol = 1e-12) {
  const { q, r, rank } = qr(a, tol);
  check(rank === a[0]!.length);
  const x = q.map((c) => dot(c, b));
  for (let i = rank - 1; i >= 0; i--) {
    for (let j = i + 1; j < rank; j++) x[i] = x[i]! - r[i]![j]! * x[j]!;
    x[i] = x[i]! / r[i]![i]!;
  }
  return {
    x,
    residual: Math.hypot(
      ...move(
        a.map((row) => dot(row, x)),
        b,
        -1,
      ),
    ),
  };
}
export function root(
  f: (x: number) => number,
  a: number,
  b: number,
  tol = 1e-10,
) {
  let fa = f(a),
    fb = f(b);
  check(
    a < b &&
      tol > 0 &&
      Number.isFinite(fa) &&
      Number.isFinite(fb) &&
      (fa === 0 || fb === 0 || Math.sign(fa) !== Math.sign(fb)),
  );
  for (let i = 0; i < 100; i++) {
    const x = fa === 0 ? a : fb === 0 ? b : a / 2 + b / 2,
      y = f(x);
    check(Number.isFinite(y));
    if (y === 0 || b - a <= tol)
      return { x, residual: Math.abs(y), error: y === 0 ? 0 : b - a };
    if (Math.sign(y) === Math.sign(fa)) {
      a = x;
      fa = y;
    } else {
      b = x;
      fb = y;
    }
  }
  throw new RangeError("Bisection budget exhausted");
}
export function adaptive(
  f: (t: number) => V,
  a: number,
  b: number,
  tol = 1e-3,
) {
  check(tol > 0 && a < b);
  const out = [f(a)];
  let fuel = 8192;
  function visit(l: number, h: number, u: V, v: V, depth = 0) {
    check(--fuel >= 0 && depth <= 48);
    const m = (l + h) / 2,
      w = f(m);
    if (Math.hypot(...move(w, scale(move(u, v), 0.5), -1)) <= tol) out.push(v);
    else {
      check(l < m && m < h);
      visit(l, m, u, w, depth + 1);
      visit(m, h, w, v, depth + 1);
    }
  }
  visit(a, b, out[0]!, f(b));
  return out;
}
