// SIMON-BABY-MATHS-001: 2D/3D vectors and small fixed matrices.
// Plain frozen number arrays on purpose: JSON-serialisable, API-trivial, and
// bounded by construction (lengths are validated, matrices are 2x2/3x3 only).
// Geometry for Baby Graphics (rotation matrices, directions, transforms) at
// double precision, with explicit refusals for zero-norm and singular cases.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data.

import { DataBoundaryError } from "../../core/data.js";

export const VECMAT_LIMITS = Object.freeze({
  /** Relative determinant refusal threshold for matrix inversion. */
  detRefusalRel: 1e-13,
});

type Vec = readonly number[];
type Mat = readonly number[];

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const num = (v: unknown, what: string): number => {
  const x = isFin(v) ? v : fail("NON_FINITE", `${what} must be a finite number`);
  return x === 0 ? 0 : x; // normalise -0
};

const asVec = (raw: readonly number[], what: string, dim?: number): Vec => {
  if (!Array.isArray(raw)) fail("BAD_INPUT", `${what} must be an array`);
  if (dim !== undefined && raw.length !== dim) {
    fail("BAD_DIM", `${what} must have length ${dim}, got ${raw.length}`);
  }
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) out.push(num(raw[i]!, `${what}[${i}]`));
  return out;
};

const asMat = (raw: readonly number[], n: number, what: string): Mat => {
  if (!Array.isArray(raw)) fail("BAD_INPUT", `${what} must be an array`);
  if (raw.length !== n * n) fail("BAD_DIM", `${what} must have length ${n * n} (row-major ${n}x${n})`);
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) out.push(num(raw[i]!, `${what}[${i}]`));
  return out;
};

const freeze = (v: number[]): readonly number[] => Object.freeze(v);

// ---- vectors (any validated length) --------------------------------------------

export function vecAdd(aRaw: readonly number[], bRaw: readonly number[]): readonly number[] {
  const a = asVec(aRaw, "a");
  const b = asVec(bRaw, "b");
  if (a.length !== b.length) fail("BAD_DIM", `vecAdd length mismatch: ${a.length} vs ${b.length}`);
  return freeze(a.map((v, i) => num(v + b[i]!, "vecAdd")));
}

export function vecSub(aRaw: readonly number[], bRaw: readonly number[]): readonly number[] {
  const a = asVec(aRaw, "a");
  const b = asVec(bRaw, "b");
  if (a.length !== b.length) fail("BAD_DIM", `vecSub length mismatch: ${a.length} vs ${b.length}`);
  return freeze(a.map((v, i) => num(v - b[i]!, "vecSub")));
}

export function vecScale(aRaw: readonly number[], kRaw: number): readonly number[] {
  const a = asVec(aRaw, "a");
  const k = num(kRaw, "k");
  return freeze(a.map((v) => num(v * k, "vecScale")));
}

export function vecDot(aRaw: readonly number[], bRaw: readonly number[]): number {
  const a = asVec(aRaw, "a");
  const b = asVec(bRaw, "b");
  if (a.length !== b.length) fail("BAD_DIM", `vecDot length mismatch: ${a.length} vs ${b.length}`);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return num(s, "vecDot");
}

export function vecNorm(aRaw: readonly number[]): number {
  const a = asVec(aRaw, "a");
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * a[i]!;
  return num(Math.sqrt(s), "vecNorm");
}

export function vecDistance(aRaw: readonly number[], bRaw: readonly number[]): number {
  if (aRaw.length !== bRaw.length) fail("BAD_DIM", "vecDistance length mismatch");
  return vecNorm(vecSub(aRaw, bRaw));
}

/** z-component of the 3D cross product, as a sign value for 2D orientation tests. */
export function cross2(aRaw: readonly number[], bRaw: readonly number[]): number {
  const a = asVec(aRaw, "a", 2);
  const b = asVec(bRaw, "b", 2);
  return num(a[0]! * b[1]! - a[1]! * b[0]!, "cross2");
}

/** 3D cross product. */
export function cross3(aRaw: readonly number[], bRaw: readonly number[]): readonly number[] {
  const a = asVec(aRaw, "a", 3);
  const b = asVec(bRaw, "b", 3);
  return freeze([
    num(a[1]! * b[2]! - a[2]! * b[1]!, "cross3"),
    num(a[2]! * b[0]! - a[0]! * b[2]!, "cross3"),
    num(a[0]! * b[1]! - a[1]! * b[0]!, "cross3"),
  ]);
}

/**
 * Unit vector; refuses the zero vector (no silent direction) and refuses
 * tiny norms before the division can underflow into nonsense.
 */
export function vecNormalize(aRaw: readonly number[]): readonly number[] {
  const a = asVec(aRaw, "a");
  const n = vecNorm(aRaw);
  if (n === 0) fail("ZERO_VECTOR", "vecNormalize of the zero vector");
  if (n < 1e-300) fail("ZERO_VECTOR", `vecNormalize norm too small: ${n}`);
  return freeze(a.map((v) => num(v / n, "vecNormalize")));
}

/** Angle between vectors in [0, pi]; refuses either vector being zero. */
export function vecAngle(aRaw: readonly number[], bRaw: readonly number[]): number {
  const a = asVec(aRaw, "a");
  const b = asVec(bRaw, "b");
  if (a.length !== b.length) fail("BAD_DIM", "vecAngle length mismatch");
  const na = vecNorm(a);
  const nb = vecNorm(b);
  if (na === 0 || nb === 0) fail("ZERO_VECTOR", "vecAngle of a zero vector");
  // Clamp guards against |cos| exceeding 1 by rounding.
  const cos = Math.min(1, Math.max(-1, vecDot(a, b) / (na * nb)));
  return num(Math.acos(cos), "vecAngle");
}

// ---- matrices 2x2 / 3x3 (row-major flat arrays) -----------------------------------

export function ident(n: number): Mat {
  if (!Number.isInteger(n) || n !== 2 && n !== 3) fail("BAD_DIM", "only 2x2/3x3 supported");
  const out: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push(i === j ? 1 : 0);
  return freeze(out);
}

export function matMul(mRaw: readonly number[], nMatRaw: readonly number[], n: number): Mat {
  if (!Number.isInteger(n) || (n !== 2 && n !== 3)) fail("BAD_DIM", "only 2x2/3x3 supported");
  const m = asMat(mRaw, n, "m");
  const p = asMat(nMatRaw, n, "n");
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += m[i * n + k]! * p[k * n + j]!;
      out.push(num(s, "matMul"));
    }
  }
  return freeze(out);
}

export function matVec(mRaw: readonly number[], vRaw: readonly number[], n: number): readonly number[] {
  if (!Number.isInteger(n) || (n !== 2 && n !== 3)) fail("BAD_DIM", "only 2x2/3x3 supported");
  const m = asMat(mRaw, n, "m");
  const v = asVec(vRaw, "v", n);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < n; k++) s += m[i * n + k]! * v[k]!;
    out.push(num(s, "matVec"));
  }
  return freeze(out);
}

export function matDet(mRaw: readonly number[], n: number): number {
  if (!Number.isInteger(n) || (n !== 2 && n !== 3)) fail("BAD_DIM", "only 2x2/3x3 supported");
  const m = asMat(mRaw, n, "m");
  if (n === 2) return num(m[0]! * m[3]! - m[1]! * m[2]!, "matDet");
  return num(
    m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) -
      m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) +
      m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!),
    "matDet"
  );
}

/**
 * Inverse via the adjugate. Refuses near-singular matrices by a relative
 * threshold: |det| <= detRefusalRel * max|entry| (scaled), so the refusal is
 * about representable structure, not an arbitrary absolute cutoff.
 */
export function matInv(mRaw: readonly number[], n: number): Mat {
  if (!Number.isInteger(n) || (n !== 2 && n !== 3)) fail("BAD_DIM", "only 2x2/3x3 supported");
  const m = asMat(mRaw, n, "m");
  const det = matDet(mRaw, n);
  let maxAbs = 0;
  for (let i = 0; i < m.length; i++) maxAbs = Math.max(maxAbs, Math.abs(m[i]!));
  if (Math.abs(det) <= VECMAT_LIMITS.detRefusalRel * Math.max(maxAbs, 1e-300)) {
    fail("SINGULAR", `determinant ${det} is numerically singular for this matrix scale`);
  }
  let inv: number[];
  if (n === 2) {
    inv = [m[3]!, -m[1]!, -m[2]!, m[0]!];
  } else {
    const c = (r1: number, c1: number, r2: number, c2: number): number =>
      m[r1 * 3 + c1]! * m[r2 * 3 + c2]! - m[r1 * 3 + c2]! * m[r2 * 3 + c1]!;
    inv = [
      c(1, 1, 2, 2), -c(0, 1, 2, 2), c(0, 1, 1, 2),
      -c(1, 0, 2, 2), c(0, 0, 2, 2), -c(0, 0, 1, 2),
      c(1, 0, 2, 1), -c(0, 0, 2, 1), c(0, 0, 1, 1),
    ];
  }
  return freeze(inv.map((v) => num(v / det, "matInv")));
}

/** 2D rotation matrix [cos -sin; sin cos], row-major [cos, -sin, sin, cos]. */
export function rotation2(theta: number): Mat {
  const t = num(theta, "theta");
  return freeze([num(Math.cos(t), "rotation2"), num(-Math.sin(t), "rotation2"), num(Math.sin(t), "rotation2"), num(Math.cos(t), "rotation2")]);
}

/** Apply a 2D rotation to a vector without materialising the matrix. */
export function rotate2(vRaw: readonly number[], theta: number): readonly number[] {
  const v = asVec(vRaw, "v", 2);
  const c = num(Math.cos(num(theta, "theta")), "rotate2");
  const s = num(Math.sin(num(theta, "theta")), "rotate2");
  return freeze([num(v[0]! * c - v[1]! * s, "rotate2"), num(v[0]! * s + v[1]! * c, "rotate2")]);
}
