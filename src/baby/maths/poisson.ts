// SIMON-MATHS-CREATIVE-SUPPORT-003: bounded deterministic Poisson-disc
// sampling requested by Baby Graphics (blue-noise composition/growth/stipple).
//
// Bridson-style dart throwing on a rectangle, reusing the std.rand Mulberry32
// stream (the same engine as stats.sampleUniform; the first point consumes the
// first two uniforms). Each active sample gets up to 30 local candidates in
// the annulus [r, 2r); a candidate is accepted only when its distance to every
// already accepted point is >= r. `toroidal` uses minimum-image distances and
// wraps candidates into the rectangle.
//
// Honesty: `exhausted` is true whenever the run stops because maxPoints or
// maxAttempts was reached while the active frontier was still non-empty, i.e.
// a cap may have cut the packing short; it is false only when the frontier
// emptied naturally (or no frontier remained within the attempt budget).
// Inputs and work are bounded; failures are explicit DataBoundaryError codes.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Frozen JSON-serialisable output.

import { DataBoundaryError } from "../../core/data.js";
import { DEFAULT_LIMITS, type Limits, type PureFnContract, type PureFnContext } from "../../core/types.js";
import { STD_RAND } from "../../stdlib/rand.js";

export const POISSON_DISC_LIMITS = Object.freeze({
  maxExtent: 4096,
  maxPoints: 4096,
  maxAttempts: 1_000_000,
  /** Hard cap on grid resolution per axis, keeping integer cell keys safe. */
  maxGridDimension: 1_000_000,
  /** Candidate attempts from each active sample before it retires. */
  candidatesPerPoint: 30,
});

export interface PoissonDiscSpec {
  /** Rectangle width in coordinate units, finite in (0, 4096]. */
  readonly width: number;
  /** Rectangle height in coordinate units, finite in (0, 4096]. */
  readonly height: number;
  /** Minimum accepted separation, finite > 0. */
  readonly minDistance: number;
  /** Safe-integer seed; normalized to uint32 for Mulberry32 like sampleUniform. */
  readonly seed: number;
  /** Maximum accepted points, integer in [1, 4096]. */
  readonly maxPoints: number;
  /** Maximum candidate attempts, integer in [1, 1_000_000]. */
  readonly maxAttempts: number;
  /** Wrap distances across both rectangle axes; default false. */
  readonly toroidal?: boolean;
}

export interface PoissonDiscPoint {
  readonly x: number;
  readonly y: number;
}

export interface PoissonDiscResult {
  readonly points: readonly PoissonDiscPoint[];
  readonly accepted: number;
  readonly attempts: number;
  /** True when maxPoints or maxAttempts capped the run before frontier exhaustion. */
  readonly exhausted: boolean;
}

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

const RAND_NEXT: PureFnContract = (() => {
  const hit = STD_RAND.functions.find((f) => f.name === "rand.next");
  if (hit === undefined) throw new DataBoundaryError("MISSING_PRIMITIVE", "std.rand does not expose rand.next");
  return hit;
})();

const randCtx: PureFnContext = Object.freeze({
  burnFuel: () => {},
  alloc: () => {},
  limits: DEFAULT_LIMITS as Limits,
});

const wrap = (v: number, span: number): number => {
  let r = v % span;
  if (r < 0) r += span;
  if (r >= span) r = 0;
  return pos0(r);
};

const GRID_STRIDE = POISSON_DISC_LIMITS.maxGridDimension + 1;
const cellKey = (gx: number, gy: number): number => gx * GRID_STRIDE + gy;

/**
 * Deterministic bounded Poisson-disc sample set on [0,width) × [0,height).
 * Returns frozen `{points, accepted, attempts, exhausted}`. Pairwise distances
 * (minimum-image when toroidal) are >= minDistance; every point lies inside
 * the rectangle. `attempts` counts candidate attempts, not the initial point.
 */
export function samplePoissonDisc2D(spec: PoissonDiscSpec): PoissonDiscResult {
  if (spec === null || typeof spec !== "object") fail("BAD_INPUT", "spec must be an object");
  const { width, height, minDistance, seed, maxPoints, maxAttempts } = spec;
  if (!isFin(width) || !isFin(height)) fail("NON_FINITE", "width and height must be finite numbers");
  if (!isFin(minDistance)) fail("NON_FINITE", "minDistance must be a finite number");
  if (!Number.isSafeInteger(seed)) fail("BAD_SEED", "seed must be a safe integer");
  if (!isFin(maxPoints) || !Number.isInteger(maxPoints)) fail("BAD_COUNT", "maxPoints must be a finite integer");
  if (!isFin(maxAttempts) || !Number.isInteger(maxAttempts)) fail("BAD_COUNT", "maxAttempts must be a finite integer");
  if (!(width > 0) || !(height > 0)) fail("RANGE", "width and height must be > 0");
  if (width > POISSON_DISC_LIMITS.maxExtent || height > POISSON_DISC_LIMITS.maxExtent) {
    fail("SIZE_LIMIT", `width and height must be <= ${POISSON_DISC_LIMITS.maxExtent}`);
  }
  if (!(minDistance > 0)) fail("RANGE", "minDistance must be > 0");
  if (maxPoints < 1) fail("BAD_COUNT", "maxPoints must be >= 1");
  if (maxPoints > POISSON_DISC_LIMITS.maxPoints) {
    fail("SIZE_LIMIT", `maxPoints ${maxPoints} exceeds ${POISSON_DISC_LIMITS.maxPoints}`);
  }
  if (maxAttempts < 1) fail("BAD_COUNT", "maxAttempts must be >= 1");
  if (maxAttempts > POISSON_DISC_LIMITS.maxAttempts) {
    fail("SIZE_LIMIT", `maxAttempts ${maxAttempts} exceeds ${POISSON_DISC_LIMITS.maxAttempts}`);
  }
  const toroidal = spec.toroidal ?? false;
  if (typeof toroidal !== "boolean") fail("BAD_INPUT", "toroidal must be a boolean");

  const cell = minDistance / Math.SQRT2;
  const gridW = Math.ceil(width / cell);
  const gridH = Math.ceil(height / cell);
  if (
    !isFin(gridW) ||
    !isFin(gridH) ||
    !(gridW >= 1) ||
    !(gridH >= 1) ||
    gridW > POISSON_DISC_LIMITS.maxGridDimension ||
    gridH > POISSON_DISC_LIMITS.maxGridDimension
  ) {
    fail(
      "SIZE_LIMIT",
      `minDistance ${minDistance} needs grid ${gridW}x${gridH}; per-axis ceiling is ${POISSON_DISC_LIMITS.maxGridDimension}`
    );
  }
  // Use cell extents that tile the rectangle exactly (<= r/sqrt(2)); this
  // keeps toroidal neighbor indices stable across the wrapped seam.
  const cellX = width / gridW;
  const cellY = height / gridH;
  if (!(cellX > 0) || !(cellY > 0) || !isFin(cellX) || !isFin(cellY)) {
    fail("SIZE_LIMIT", "grid cell size underflowed or is not finite");
  }

  // Reuse std.rand's deterministic Mulberry32 step (same stream as sampleUniform).
  let seedState = seed >>> 0;
  const nextUnit = (): number => {
    const r = RAND_NEXT.impl([seedState], randCtx) as unknown as { value?: unknown; seed?: unknown };
    if (!r || !isFin(r.value) || !isFin(r.seed)) fail("BAD_STATE", "std.rand.next returned a malformed step");
    const u = r.value as number;
    if (!(u >= 0 && u < 1)) fail("BAD_STATE", `std.rand.next returned ${u} outside [0,1)`);
    seedState = r.seed as number;
    return u;
  };

  const grid = new Map<number, number[]>();
  const points: PoissonDiscPoint[] = [];
  const addToGrid = (index: number, p: PoissonDiscPoint): void => {
    const gx = Math.min(gridW - 1, Math.max(0, Math.floor(p.x / cellX)));
    const gy = Math.min(gridH - 1, Math.max(0, Math.floor(p.y / cellY)));
    const key = cellKey(gx, gy);
    const bucket = grid.get(key);
    if (bucket === undefined) grid.set(key, [index]);
    else bucket.push(index);
  };

  // Initial point consumes the first two uniforms, matching sampleUniform(seed, 2).
  const first: PoissonDiscPoint = Object.freeze({ x: pos0(width * nextUnit()), y: pos0(height * nextUnit()) });
  points.push(first);
  addToGrid(0, first);

  const r2 = minDistance * minDistance;
  if (!isFin(r2)) fail("NON_FINITE", "minDistance squared is not finite");
  // Scale-safe separation (SIMON-TERRABAT-MATHS-NUMERIC): minDistance^2
  // underflows to 0 for tiny radii (e.g. 5e-201 squares to 0), which turned
  // the squared comparison below into a no-op and silently violated the
  // >= minDistance guarantee. When the square has underflowed, compare with
  // scale-safe hypot instead; normal scales keep the squared path exactly.
  const r2Underflowed = r2 === 0;
  const active: number[] = [0];
  const failures: number[] = [0];

  const fits = (x: number, y: number): boolean => {
    const cx = Math.min(gridW - 1, Math.max(0, Math.floor(x / cellX)));
    const cy = Math.min(gridH - 1, Math.max(0, Math.floor(y / cellY)));
    for (let ox = -2; ox <= 2; ox++) {
      let gx = cx + ox;
      if (toroidal) {
        gx = ((gx % gridW) + gridW) % gridW;
      } else if (gx < 0 || gx >= gridW) {
        continue;
      }
      for (let oy = -2; oy <= 2; oy++) {
        let gy = cy + oy;
        if (toroidal) {
          gy = ((gy % gridH) + gridH) % gridH;
        } else if (gy < 0 || gy >= gridH) {
          continue;
        }
        const bucket = grid.get(cellKey(gx, gy));
        if (bucket === undefined) continue;
        for (let k = 0; k < bucket.length; k++) {
          const q = points[bucket[k]!]!;
          let dx = Math.abs(x - q.x);
          let dy = Math.abs(y - q.y);
          if (toroidal) {
            if (dx > width / 2) dx = width - dx;
            if (dy > height / 2) dy = height - dy;
          }
          if (r2Underflowed ? Math.hypot(dx, dy) < minDistance : dx * dx + dy * dy < r2) return false;
        }
      }
    }
    return true;
  };

  let attempts = 0;
  const twoPi = 2 * Math.PI;
  const maxPerPoint = POISSON_DISC_LIMITS.candidatesPerPoint;

  while (active.length > 0 && attempts < maxAttempts && points.length < maxPoints) {
    attempts++;
    const activeSlot = Math.min(active.length - 1, Math.floor(nextUnit() * active.length));
    const sourceIndex = active[activeSlot]!;
    const source = points[sourceIndex]!;
    const angle = twoPi * nextUnit();
    const radius = minDistance * (1 + nextUnit());
    let x = source.x + radius * Math.cos(angle);
    let y = source.y + radius * Math.sin(angle);

    if (toroidal) {
      x = wrap(x, width);
      y = wrap(y, height);
    }
    const inside = toroidal || (x >= 0 && x < width && y >= 0 && y < height);
    if (inside && fits(x, y)) {
      const p: PoissonDiscPoint = Object.freeze({ x: pos0(x), y: pos0(y) });
      const index = points.length;
      points.push(p);
      addToGrid(index, p);
      active.push(index);
      failures.push(0);
    } else {
      const nextFailures = (failures[sourceIndex] ?? 0) + 1;
      failures[sourceIndex] = nextFailures;
      if (nextFailures >= maxPerPoint) active.splice(activeSlot, 1);
    }
  }

  const exhausted = active.length > 0;
  if (points.length > POISSON_DISC_LIMITS.maxPoints) {
    fail("SIZE_LIMIT", `output points ${points.length} exceeds ${POISSON_DISC_LIMITS.maxPoints}`);
  }
  return Object.freeze({
    points: Object.freeze(points),
    accepted: points.length,
    attempts,
    exhausted,
  });
}
