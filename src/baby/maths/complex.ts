// SIMON-BABY-MATHS-001: complex numbers as frozen JSON-serialisable records.
// Plain-value arithmetic for the Baby laboratory: figures, spiral generators and
// (via Baby Sound) complex-valued control signals. No std complex cells exist,
// so this is a leaf module: the mathematics is direct IEEE-754 arithmetic and
// every op validates its inputs and refuses non-finite results explicitly.
//
// Precision honesty: add/sub/mul/conj are exact IEEE-754 double ops (correctly
// rounded individually); div/abs/arg use transcendental functions and pow uses
// repeated multiplication - results carry no false "exact" claim beyond the
// individual operand ops. Every composite below returns a frozen record.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data.

import { DataBoundaryError } from "../../core/data.js";

/** A complex value: frozen record { re, im } with finite components. */
export interface Complex {
  readonly re: number;
  readonly im: number;
}

export const COMPLEX_LIMITS = Object.freeze({
  /** Exponent cap for complexPow / rootsOfUnity (guarded integer exponent). */
  maxExponent: 1024,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const fin = (v: number, what: string): number => {
  if (!Number.isFinite(v)) fail("NON_FINITE", `${what} produced a non-finite component`);
  return v === 0 ? 0 : v; // normalise -0
};

const asComplex = (raw: unknown, what: string): Complex => {
  if (typeof raw !== "object" || raw === null) fail("BAD_INPUT", `${what} must be a complex record`);
  const r = raw as Record<string, unknown>;
  const re = r.re;
  const im = r.im;
  if (typeof re !== "number" || typeof im !== "number") {
    fail("BAD_INPUT", `${what} must have numeric re/im`);
  }
  if (!Number.isFinite(re) || !Number.isFinite(im)) fail("NON_FINITE", `${what} has non-finite components`);
  return Object.freeze({ re: (re as number) === 0 ? 0 : (re as number), im: (im as number) === 0 ? 0 : (im as number) });
};

export const makeComplex = (re: number, im: number): Complex => asComplex({ re, im }, "complex value");

/** Z = z + w. */
export function complexAdd(z: Complex, w: Complex): Complex {
  const a = asComplex(z, "z");
  const b = asComplex(w, "w");
  return Object.freeze({ re: fin(a.re + b.re, "add"), im: fin(a.im + b.im, "add") });
}

/** Z = z - w. */
export function complexSub(z: Complex, w: Complex): Complex {
  const a = asComplex(z, "z");
  const b = asComplex(w, "w");
  return Object.freeze({ re: fin(a.re - b.re, "sub"), im: fin(a.im - b.im, "sub") });
}

/** Z = z * w = (re_z re_w - im_z im_w, re_z im_w + im_z re_w). */
export function complexMul(z: Complex, w: Complex): Complex {
  const a = asComplex(z, "z");
  const b = asComplex(w, "w");
  return Object.freeze({
    re: fin(a.re * b.re - a.im * b.im, "mul"),
    im: fin(a.re * b.im + a.im * b.re, "mul"),
  });
}

/** Conjugate z* = (re, -im). */
export function complexConj(z: Complex): Complex {
  const a = asComplex(z, "z");
  return Object.freeze({ re: a.re, im: fin(-a.im, "conj") });
}

/** |z| = hypot(re, im) - magnitudes do not overflow for finite components. */
export function complexAbs(z: Complex): number {
  const a = asComplex(z, "z");
  return fin(Math.hypot(a.re, a.im), "abs");
}

/** arg(z) in (-pi, pi]. */
export function complexArg(z: Complex): number {
  const a = asComplex(z, "z");
  return fin(Math.atan2(a.im, a.re), "arg");
}

/**
 * Z = z / w. Refuses w = 0: a division by zero is data-level and must not
 * silently produce NaN/Infinity.
 */
export function complexDiv(z: Complex, w: Complex): Complex {
  const a = asComplex(z, "z");
  const b = asComplex(w, "w");
  // Scaled computation (Smith's algorithm) keeps intermediate products bounded.
  if (b.re === 0 && b.im === 0) fail("DIV_BY_ZERO", "complexDiv by zero");
  let re: number;
  let im: number;
  if (Math.abs(b.re) >= Math.abs(b.im)) {
    const r = b.im / b.re;
    const d = b.re + b.im * r;
    re = (a.re + a.im * r) / d;
    im = (a.im - a.re * r) / d;
  } else {
    const r = b.re / b.im;
    const d = b.re * r + b.im;
    re = (a.re * r + a.im) / d;
    im = (a.im * r - a.re) / d;
  }
  return Object.freeze({ re: fin(re, "div"), im: fin(im, "div") });
}

/** 1/z from |z|^2 = z z*; refuses z = 0. */
export function complexInv(z: Complex): Complex {
  const a = asComplex(z, "z");
  if (a.re === 0 && a.im === 0) fail("DIV_BY_ZERO", "complexInv of zero");
  const d = a.re * a.re + a.im * a.im;
  return Object.freeze({ re: fin(a.re / d, "inv"), im: fin(-a.im / d, "inv") });
}

/** z from polar magnitude r >= 0 and angle theta. */
export function complexFromPolar(r: number, theta: number): Complex {
  if (!Number.isFinite(r) || !Number.isFinite(theta) || r < 0) {
    fail("BAD_INPUT", "complexFromPolar needs finite r >= 0 theta");
  }
  return Object.freeze({
    re: fin(r * Math.cos(theta), "fromPolar"),
    im: fin(r * Math.sin(theta), "fromPolar"),
  });
}

/**
 * z^n for integer n with |n| <= COMPLEX_LIMITS.maxExponent, by
 * exponentiation-by-squaring: at most 2*log2(n) bounded multiplications.
 * z^(-n) = inv(z)^n.
 */
export function complexPow(z: Complex, n: number): Complex {
  const a = asComplex(z, "z");
  if (typeof n !== "number" || !Number.isInteger(n) || Math.abs(n) > COMPLEX_LIMITS.maxExponent) {
    fail("BAD_EXPONENT", `exponent must be an integer with |n| <= ${COMPLEX_LIMITS.maxExponent}`);
  }
  if (n === 0) return Object.freeze({ re: 1, im: 0 });
  const neg = n < 0;
  const base = neg ? complexInv(a) : a;
  let acc: Complex = { re: 1, im: 0 };
  let m = Math.abs(n);
  let sq = base;
  while (m > 0) {
    if (m & 1) acc = complexMul(acc, sq);
    m = Math.floor(m / 2);
    if (m > 0) sq = complexMul(sq, sq);
  }
  return Object.freeze(acc);
}

/** Frozen list of the n-th roots of unity e^(2*pi*i*k/n), k = 0..n-1. */
export function complexRootsOfUnity(n: number): readonly Complex[] {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > COMPLEX_LIMITS.maxExponent) {
    fail("BAD_ROOT_COUNT", `n must be an integer in [1, ${COMPLEX_LIMITS.maxExponent}]`);
  }
  const roots: Complex[] = [];
  for (let k = 0; k < n; k++) {
    const theta = (2 * Math.PI * k) / n;
    roots.push(Object.freeze({ re: fin(Math.cos(theta), "roots"), im: fin(Math.sin(theta), "roots") }));
  }
  return Object.freeze(roots);
}
