// SIMON-02-MATHS-FINAL: the actual SIMON-callable surface over the canonical
// maths families, plus the canonical designation record (SIMON-BABY-AIFIRST-004
// common catalogue). A BabyFrameworkContribution PureLibrary in the Graphics
// wrapper pattern: every entry is a PureFnContract with named parameters,
// CLOSED SimonType inputs and outputs, and an impl that marshals SimonValues
// to the bounded engine functions and back. Refusals are the shared maths
// failure codes (DataBoundaryError): BAD_INPUT for wrong shape/type at the
// boundary, and the engines' own NON_FINITE / RANGE / BAD_* codes unchanged.
//
// Canonical designation: Maths owns src/baby/maths/* (sole writer). The five
// designated families below carry the canonical source module and the SIMON
// callables that expose them; MATHS_CANONICAL_DESIGNATION records affected
// consumers and compatibility for Mummy's consolidation.
//
// Measurement conventions (Sound/Connect assist, no transport added):
// timing-distribution summaries use maths.stats_quantile / stats_percentiles
// (type-7 linear interpolation, matching summarize median/Q1/Q3), and
// browser-estimated latency (baseLatency/outputLatency) is always reported
// separately from physically measured loopback latency. Connect keeps clock
// and transport authority; nothing here schedules or timestamps.
//
// Explicit exceptions (no host-only operations exist in maths — it is pure):
// explain/export, fitField, the FFT/signal lanes and wire adapters remain
// TypeScript-API only until the shared descriptor schema is agreed;
// segmentIntersection / polylineIntersections return variant-shaped unions and
// stay TypeScript-only until a shared variant wire type is agreed.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation.

import { trails, flock, forest, pigment } from "./ecology.js";
import { logistic, lorenz, cells, synchrony } from "./dynamics.js";
import { binomial, simulateBinomial, bootstrapMean, markov } from "./probability.js";
import { DataBoundaryError } from "../../core/data.js";
import {
  type PureFnContract,
  type PureFnContext,
  type PureLibrary,
  type SimonValue,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import type { ExecutableExample, ExtendedDoc } from "../../library/contract.js";
import type { ContractOverlay } from "../../library/registry.js";
import { MATHS_FAILURE_CODES } from "./failures.js";
import type { Point2 } from "./curves.js";
import { POLYLINE_LIMITS, resamplePolyline } from "./curves.js";
import { orient2d, polygonAreaAndWinding, pointInPolygon, removeDegenerateEdges } from "./predicates.js";
import { POISSON_DISC_LIMITS, samplePoissonDisc2D } from "./poisson.js";
import { SPRING_LIMITS, springTrajectory } from "./spring.js";
import {
  histogram,
  percentiles,
  sampleNormal,
  sampleUniform,
  summarize,
  quantile,
  STATS_LIMITS,
} from "./stats.js";
import { GAMUT_LIMITS, gamutMapOklch, isInSrgbGamut, oklchToSrgb, validatedOklch } from "./gamut.js";

/* ---------------------------------------------------------------------------
 * Boundary marshalling: shape/type checks refuse BAD_INPUT before delegation.
 * ------------------------------------------------------------------------- */

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const asNum = (v: SimonValue | undefined, what: string): number => {
  if (typeof v !== "number") return fail("BAD_INPUT", `${what} must be a number`);
  if (!Number.isFinite(v)) return fail("NON_FINITE", `${what} is not a finite number`);
  return v;
};

const asBool = (v: SimonValue | undefined, what: string): boolean => {
  if (typeof v !== "boolean") return fail("BAD_INPUT", `${what} must be a boolean`);
  return v;
};

const asNums = (v: SimonValue | undefined, what: string): readonly number[] => {
  if (!Array.isArray(v)) fail("BAD_INPUT", `${what} must be a list of numbers`);
  return (v as readonly SimonValue[]).map((x, i) => asNum(x, `${what}[${i}]`));
};

const asPoint = (v: SimonValue | undefined, what: string): Point2 => {
  if (v === null || typeof v !== "object" || Array.isArray(v)) fail("BAD_INPUT", `${what} must be a point record`);
  const r = v as { x?: unknown; y?: unknown };
  return Object.freeze({ x: asNum(r.x as SimonValue, `${what}.x`), y: asNum(r.y as SimonValue, `${what}.y`) });
};

const asPoints = (v: SimonValue | undefined, what: string): readonly Point2[] => {
  if (!Array.isArray(v)) fail("BAD_INPUT", `${what} must be a list of point records`);
  return (v as readonly SimonValue[]).map((p, i) => asPoint(p, `${what}[${i}]`));
};

const rec = (fields: Record<string, SimonValue>): SimonValue => Object.freeze(fields);

/* ---------------------------------------------------------------------------
 * Closed return types.
 * ------------------------------------------------------------------------- */

const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });

const TYPE_SUMMARY = typeRecord({
  kind: TYPE_TEXT,
  count: TYPE_NUM,
  min: TYPE_NUM,
  max: TYPE_NUM,
  mean: TYPE_NUM,
  median: TYPE_NUM,
  variance: TYPE_NUM,
  stdDev: TYPE_NUM,
  q1: TYPE_NUM,
  q3: TYPE_NUM,
  method: TYPE_TEXT,
});

const TYPE_PERCENTILES = typeRecord({
  kind: TYPE_TEXT,
  count: TYPE_NUM,
  probabilities: typeList(TYPE_NUM),
  values: typeList(TYPE_NUM),
  method: TYPE_TEXT,
});

const TYPE_HISTOGRAM = typeRecord({
  kind: TYPE_TEXT,
  bins: TYPE_NUM,
  lo: TYPE_NUM,
  hi: TYPE_NUM,
  counts: typeList(TYPE_NUM),
  under: TYPE_NUM,
  over: TYPE_NUM,
});

const TYPE_SEEDED_SAMPLE = typeRecord({
  kind: TYPE_TEXT,
  distribution: TYPE_TEXT,
  seed: TYPE_NUM,
  values: typeList(TYPE_NUM),
  method: TYPE_TEXT,
});

const TYPE_RESAMPLED_POINT = typeRecord({
  x: TYPE_NUM,
  y: TYPE_NUM,
  distance: TYPE_NUM,
  tangentX: TYPE_NUM,
  tangentY: TYPE_NUM,
  normalX: TYPE_NUM,
  normalY: TYPE_NUM,
});

const TYPE_RESAMPLED_POLYLINE = typeRecord({
  points: typeList(TYPE_RESAMPLED_POINT),
  totalLength: TYPE_NUM,
  closed: TYPE_BOOL,
});

const TYPE_ORIENT2D = typeRecord({
  value: TYPE_NUM,
  sign: TYPE_NUM,
  tolerance: TYPE_NUM,
  withinTolerance: TYPE_BOOL,
});

const TYPE_POLYGON_AREA = typeRecord({
  signedArea: TYPE_NUM,
  area: TYPE_NUM,
  winding: TYPE_NUM,
  orientation: TYPE_TEXT,
  perimeter: TYPE_NUM,
  tolerance: TYPE_NUM,
});

const TYPE_POINT_IN_POLYGON = typeRecord({
  location: TYPE_TEXT,
  inside: TYPE_BOOL,
  onBoundary: TYPE_BOOL,
  windingNumber: TYPE_NUM,
  tolerance: TYPE_NUM,
});

const TYPE_DEGENERATE_EDGES = typeRecord({
  points: typeList(TYPE_PT),
  removed: typeList(TYPE_NUM),
  closed: TYPE_BOOL,
  tolerance: TYPE_NUM,
});

const TYPE_POISSON_RESULT = typeRecord({
  points: typeList(TYPE_PT),
  accepted: TYPE_NUM,
  attempts: TYPE_NUM,
  exhausted: TYPE_BOOL,
});

const TYPE_SPRING_RESULT = typeRecord({
  xs: typeList(TYPE_NUM),
  vs: typeList(TYPE_NUM),
  dt: TYPE_NUM,
  steps: TYPE_NUM,
  settled: TYPE_BOOL,
  settledStep: TYPE_NUM,
  clamped: TYPE_BOOL,
  clampedCount: TYPE_NUM,
  clampedSteps: typeList(TYPE_NUM),
  positionTolerance: TYPE_NUM,
  velocityTolerance: TYPE_NUM,
  method: TYPE_TEXT,
  precision: TYPE_TEXT,
});

const TYPE_GAMUT_MAP = typeRecord({
  kind: TYPE_TEXT,
  requestedL: TYPE_NUM,
  requestedC: TYPE_NUM,
  requestedH: TYPE_NUM,
  mappedL: TYPE_NUM,
  mappedC: TYPE_NUM,
  mappedH: TYPE_NUM,
  r: TYPE_NUM,
  g: TYPE_NUM,
  b: TYPE_NUM,
  hex: TYPE_TEXT,
  wasInGamut: TYPE_BOOL,
  chromaScale: TYPE_NUM,
  iterations: TYPE_NUM,
  method: TYPE_TEXT,
  precision: TYPE_TEXT,
});

const TYPE_RGB = typeRecord({ r: TYPE_NUM, g: TYPE_NUM, b: TYPE_NUM });

/* ---------------------------------------------------------------------------
 * Callables. Naming follows the baby.* convention (gfx.hex_oklab, sound.*):
 * maths.<family>_<operation>.
 * ------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
 * Metering (SIMON-TERRABAT-MATHS-METER). TerraBat showed repeated wrapper
 * calls could sail past plan-time budgets because impls ignored ctx: 100
 * maths.stats_quantile calls over a 2000-element list reported fuel 2606 and
 * alloc 2 while performing 100 copies and sorts. Every wrapper now PRECHARGES
 * the evaluator budget through ctx in proportion to validated input size,
 * cell counts and iteration bounds BEFORE the engine runs, fulfilling the
 * cost formula declared in its overlay. Units: fuel ~= elementary steps (one
 * comparison or element move = 1 fuel, matching the evaluator's own import
 * metering); allocations ~= heap objects. Only in-range arguments meter, so
 * an out-of-range argument falls through to the engine's own structured
 * refusal (RANGE, BAD_INPUT, ...) unchanged instead of being preempted by a
 * metering error; on genuine budget exhaustion the evaluator raises the
 * structured FUEL_EXHAUSTED / ALLOCATION_LIMIT refusals. Direct TypeScript
 * calls to the engine modules stay unmetered trusted API (no ctx there); only
 * the SIMON surface is metered.
 * ------------------------------------------------------------------------- */

const log2ceil = (n: number): number => (n <= 1 ? 0 : Math.ceil(Math.log2(n)));

/** Sort-shaped work over n values: validation scan + copy + comparison sort. */
const sortFuel = (n: number): number => 16 + 2 * n + n * log2ceil(n);

/** One linear pass over n values. */
const linearFuel = (n: number): number => 16 + 4 * n;

/** Charge component from a raw argument: only in-range values meter; anything
 *  else meters 0 and lets the engine refuse authoritatively. */
const metered = (v: number, min: number, max: number): number =>
  Number.isFinite(v) && v >= min && v <= max ? Math.floor(v) : 0;

/** Precharge the evaluator budget (integral, non-negative, never throws). */
const precharge = (ctx: PureFnContext, fuel: number, alloc: number): void => {
  ctx.burnFuel(Math.max(0, Math.ceil(fuel)));
  const a = Math.max(0, Math.ceil(alloc));
  if (a > 0) ctx.alloc(a);
};

export const MATHS_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "maths.eco_trails", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "evaporation", type: TYPE_NUM },
      { name: "reward", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      share: typeList(TYPE_NUM), probability: typeList(TYPE_NUM), visits: TYPE_NUM, steps: TYPE_NUM, seed: TYPE_NUM
    }),
    summary: "Two routes with squared scent reinforcement. Chance of route A before each choice and cumulative share after it. Reward for B is one.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const steps = asNum(args[1], "steps");
      const evaporation = asNum(args[2], "evaporation");
      const reward = asNum(args[3], "reward");
      const n = metered(steps,1,512);
      if (n) precharge(ctx, 32+8*n, 4*n+12);
      return rec({ ...trails(seed, steps, evaporation, reward) });
    },
  },
  {
    name: "maths.eco_flock", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "birds", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "alignment", type: TYPE_NUM },
      { name: "radius", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      xs: typeList(TYPE_NUM), ys: typeList(TYPE_NUM), birds: TYPE_NUM, steps: TYPE_NUM, seed: TYPE_NUM, order: typeList(TYPE_NUM)
    }),
    summary: "Local alignment, cohesion and avoidance on a unit torus. Time-major positions and heading agreement include frame zero.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const birds = asNum(args[1], "birds");
      const steps = asNum(args[2], "steps");
      const alignment = asNum(args[3], "alignment");
      const radius = asNum(args[4], "radius");
      const n = metered(steps,1,128);
      if (n && birds>=2 && birds<=24 && birds*birds*n<=18000) precharge(ctx, 32+2*n*birds*birds+10*birds, 6*n*birds+10*birds+20);
      return rec({ ...flock(seed, birds, steps, alignment, radius) });
    },
  },
  {
    name: "maths.eco_forest", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "growth", type: TYPE_NUM },
      { name: "lightning", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      rows: typeList(TYPE_TEXT), cover: typeList(TYPE_NUM), fire: typeList(TYPE_NUM), seed: TYPE_NUM, steps: TYPE_NUM
    }),
    summary: "24 by 16 toroidal forest. Empty cells regrow, fire consumes trees in one tick. Final rows encode empty 0, tree 1, fire 2.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const steps = asNum(args[1], "steps");
      const growth = asNum(args[2], "growth");
      const lightning = asNum(args[3], "lightning");
      const n = metered(steps,1,22);
      if (n) precharge(ctx, 32+2*384*(n+1), 384*(n+1)+5*n+60);
      return rec({ ...forest(seed, steps, growth, lightning) });
    },
  },
  {
    name: "maths.eco_pigment", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "feed", type: TYPE_NUM },
      { name: "loss", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      rows: typeList(TYPE_TEXT), values: typeList(TYPE_NUM), mean: typeList(TYPE_NUM), seed: TYPE_NUM, steps: TYPE_NUM
    }),
    summary: "Gray-Scott unit-step stencil on a 40 by 24 torus. Final B values in row order, quantised hex rows, mean B from step zero.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const steps = asNum(args[1], "steps");
      const feed = asNum(args[2], "feed");
      const loss = asNum(args[3], "loss");
      const n = metered(steps,1,42);
      if (n) precharge(ctx, 32+960*(n+1), 2*n+1100);
      return rec({ ...pigment(seed, steps, feed, loss) });
    },
  },
  {
    name: "maths.dyn_logistic", library: "baby.maths", version: "1",
    params: [
      { name: "initial", type: TYPE_NUM },
      { name: "rate", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      values: typeList(TYPE_NUM), final: TYPE_NUM, rate: TYPE_NUM, steps: TYPE_NUM
    }),
    summary: "Iterate x = rate*x*(1-x). Index zero holds the initial value.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const initial = asNum(args[0], "initial");
      const rate = asNum(args[1], "rate");
      const steps = asNum(args[2], "steps");
      const n = metered(steps,1,1024);
      if (n) precharge(ctx, 32+4*n, n+4);
      return rec({ ...logistic(initial, rate, steps) });
    },
  },
  {
    name: "maths.dyn_lorenz", library: "baby.maths", version: "1",
    params: [
      { name: "x", type: TYPE_NUM },
      { name: "y", type: TYPE_NUM },
      { name: "z", type: TYPE_NUM },
      { name: "rho", type: TYPE_NUM },
      { name: "dt", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      xs: typeList(TYPE_NUM), ys: typeList(TYPE_NUM), zs: typeList(TYPE_NUM), dt: TYPE_NUM, rho: TYPE_NUM, steps: TYPE_NUM
    }),
    summary: "Lorenz RK4 with sigma 10, beta 8/3. Index zero is the starting point. Finite trajectories approximate the continuous flow.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const x = asNum(args[0], "x");
      const y = asNum(args[1], "y");
      const z = asNum(args[2], "z");
      const rho = asNum(args[3], "rho");
      const dt = asNum(args[4], "dt");
      const steps = asNum(args[5], "steps");
      const n = metered(steps,1,768);
      if (n) precharge(ctx, 32+60*n, 8*n+8);
      return rec({ ...lorenz(x, y, z, rho, dt, steps) });
    },
  },
  {
    name: "maths.dyn_cells", library: "baby.maths", version: "1",
    params: [
      { name: "rule", type: TYPE_NUM },
      { name: "width", type: TYPE_NUM },
      { name: "seed", type: TYPE_TEXT },
      { name: "steps", type: TYPE_NUM },
      { name: "wrap", type: TYPE_BOOL }
    ],
    returnType: typeRecord({
      rows: typeList(TYPE_TEXT), counts: typeList(TYPE_NUM), width: TYPE_NUM, steps: TYPE_NUM, rule: TYPE_NUM, wrap: TYPE_BOOL
    }),
    summary: "Elementary cellular automaton. Centre the binary seed, update synchronously, wrap or use fixed zero edges. Row zero is the seed.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const rule = asNum(args[0], "rule");
      const width = asNum(args[1], "width");
      const seed = args[2];
      if (typeof seed !== "string") return fail("BAD_INPUT","seed must be binary text");
      const steps = asNum(args[3], "steps");
      const wrap = asBool(args[4], "wrap");
      const n = metered(steps,1,127);
      if (n && Number.isInteger(width) && width>=3 && width<=191) precharge(ctx, 32+n*width+width, 6*n+12);
      return rec({ ...cells(rule, width, seed, steps, wrap) });
    },
  },
  {
    name: "maths.dyn_synchrony", library: "baby.maths", version: "1",
    params: [
      { name: "frequencies", type: typeList(TYPE_NUM) },
      { name: "phases", type: typeList(TYPE_NUM) },
      { name: "coupling", type: TYPE_NUM },
      { name: "dt", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      order: typeList(TYPE_NUM), phases: typeList(TYPE_NUM), steps: TYPE_NUM, dt: TYPE_NUM, coupling: TYPE_NUM
    }),
    summary: "Kuramoto mean field, simultaneous Euler steps. Order runs from incoherent (0) to aligned (1), including time zero. Returns final unwrapped phases.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const frequencies = asNums(args[0], "frequencies");
      const phases = asNums(args[1], "phases");
      const coupling = asNum(args[2], "coupling");
      const dt = asNum(args[3], "dt");
      const steps = asNum(args[4], "steps");
      const n = metered(steps,1,512);
      if (n && frequencies.length<=32 && frequencies.length*n<=4096) precharge(ctx, 32+10*n*frequencies.length+2*frequencies.length, n+4*frequencies.length+10);
      return rec({ ...synchrony(frequencies, phases, coupling, dt, steps) });
    },
  },
  {
    name: "maths.prob_binomial", library: "baby.maths", version: "1",
    params: [
      { name: "trials", type: TYPE_NUM },
      { name: "p", type: TYPE_NUM },
      { name: "threshold", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      trials: TYPE_NUM, p: TYPE_NUM, threshold: TYPE_NUM, expected: TYPE_NUM, exactly: TYPE_NUM, atLeast: TYPE_NUM, method: TYPE_TEXT
    }),
    summary: "Binomial mass at threshold and inclusive upper tail for independent trials with fixed p.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const trials = asNum(args[0], "trials");
      const p = asNum(args[1], "p");
      const threshold = asNum(args[2], "threshold");
      const n = metered(trials, 1, 128);
      precharge(ctx, 16 + 8*n, 2);
      return rec({ ...binomial(trials, p, threshold) });
    },
  },
  {
    name: "maths.sim_binomial", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "runs", type: TYPE_NUM },
      { name: "trials", type: TYPE_NUM },
      { name: "p", type: TYPE_NUM },
      { name: "threshold", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      seed: TYPE_NUM, runs: TYPE_NUM, hits: TYPE_NUM, estimate: TYPE_NUM, meanSuccesses: TYPE_NUM, low95: TYPE_NUM, high95: TYPE_NUM, method: TYPE_TEXT
    }),
    summary: "Simulate independent trials per run. A hit reaches threshold. Wilson 95% bounds measure simulation noise. Up to 4096 draws.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const runs = asNum(args[1], "runs");
      const trials = asNum(args[2], "trials");
      const p = asNum(args[3], "p");
      const threshold = asNum(args[4], "threshold");
      const n = metered(runs*trials, 1, 4096);
      precharge(ctx, 24 + 8*n, 8 + 2*n);
      return rec({ ...simulateBinomial(seed, runs, trials, p, threshold) });
    },
  },
  {
    name: "maths.sim_bootstrap_mean", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "runs", type: TYPE_NUM },
      { name: "values", type: typeList(TYPE_NUM) }
    ],
    returnType: typeRecord({
      seed: TYPE_NUM, runs: TYPE_NUM, mean: TYPE_NUM, low95: TYPE_NUM, high95: TYPE_NUM, method: TYPE_TEXT
    }),
    summary: "Resample independent observations with replacement. Percentile 95% interval for the mean, not a prediction. Up to 4096 draws.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const runs = asNum(args[1], "runs");
      const values = asNums(args[2], "values");
      const n = metered(runs*values.length, 1, 4096);
      if (Number.isInteger(runs) && runs >= 1 && runs <= 1024 && values.length >= 2 && values.length <= 128 && n)
        precharge(ctx, 32 + 6*n + sortFuel(runs) + sortFuel(values.length), 12 + 2*n + 3*runs);
      return rec({ ...bootstrapMean(seed, runs, values) });
    },
  },
  {
    name: "maths.sim_markov", library: "baby.maths", version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "initial", type: TYPE_NUM },
      { name: "enter", type: TYPE_NUM },
      { name: "stay", type: TYPE_NUM }
    ],
    returnType: typeRecord({
      seed: TYPE_NUM, steps: TYPE_NUM, states: typeList(TYPE_NUM), occupied: TYPE_NUM, switches: TYPE_NUM, finalProbability: TYPE_NUM, method: TYPE_TEXT
    }),
    summary: "Transitions from 0 or 1 to 1 use enter or stay. States exclude initial. finalProbability is analytical.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const steps = asNum(args[1], "steps");
      const initial = asNum(args[2], "initial");
      const enter = asNum(args[3], "enter");
      const stay = asNum(args[4], "stay");
      const n = metered(steps, 1, 512);
      precharge(ctx, 16 + 8*n, 8 + 3*n);
      return rec({ ...markov(seed, steps, initial, enter, stay) });
    },
  },
  {
    name: "maths.stats_summarize",
    library: "baby.maths",
    version: "1",
    params: [{ name: "values", type: typeList(TYPE_NUM) }],
    returnType: TYPE_SUMMARY,
    summary:
      "Frozen descriptive summary of a numeric sample: compensated mean (Neumaier), type-7 median/quartiles and two-pass sample variance (n-1). Bounded to 65536 finite values.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const values = asNums(args[0], "values");
      const n = metered(values.length, 0, STATS_LIMITS.maxValues);
      precharge(ctx, sortFuel(n), n + 8);
      const out = summarize(values);
      return rec({ ...out });
    },
  },
  {
    name: "maths.stats_quantile",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "values", type: typeList(TYPE_NUM) },
      { name: "q", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary:
      "Type-7 linear-interpolation quantile at q in [0, 1] over a bounded sample (<= 65536 finite values); matches summarize median/Q1/Q3. The canonical timing-distribution helper for Sound.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const values = asNums(args[0], "values");
      const q = asNum(args[1], "q");
      const n = metered(values.length, 0, STATS_LIMITS.maxValues);
      precharge(ctx, sortFuel(n), n + 1);
      return quantile(values, q);
    },
  },
  {
    name: "maths.stats_percentiles",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "values", type: typeList(TYPE_NUM) },
      { name: "probabilities", type: typeList(TYPE_NUM) },
    ],
    returnType: TYPE_PERCENTILES,
    summary:
      "Simultaneous type-7 quantiles for up to 256 probabilities in [0, 1] (input order preserved, sorted once) over a bounded sample (<= 65536 finite values).",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const values = asNums(args[0], "values");
      const probabilities = asNums(args[1], "probabilities");
      const n = metered(values.length, 0, STATS_LIMITS.maxValues);
      const p = metered(probabilities.length, 0, STATS_LIMITS.maxProbabilities);
      precharge(ctx, sortFuel(n) + 4 * p, n + p + 1);
      const out = percentiles(values, probabilities);
      return rec({ ...out });
    },
  },
  {
    name: "maths.stats_histogram",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "values", type: typeList(TYPE_NUM) },
      { name: "bins", type: TYPE_NUM },
      { name: "lo", type: TYPE_NUM },
      { name: "hi", type: TYPE_NUM },
    ],
    returnType: TYPE_HISTOGRAM,
    summary:
      "Histogram on [lo, hi] with explicit under/over counts: out-of-range values are accounted, never dropped silently. bins in [1, 1024], values bounded to 65536.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const values = asNums(args[0], "values");
      const bins = asNum(args[1], "bins");
      const lo = asNum(args[2], "lo");
      const hi = asNum(args[3], "hi");
      const n = metered(values.length, 0, STATS_LIMITS.maxValues);
      const b = metered(bins, 1, STATS_LIMITS.maxBins);
      precharge(ctx, linearFuel(n) + 4 * b, b + 4);
      const out = histogram(values, bins, lo, hi);
      return rec({ ...out });
    },
  },
  {
    name: "maths.stats_sample_uniform",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "n", type: TYPE_NUM },
      { name: "lo", type: TYPE_NUM },
      { name: "hi", type: TYPE_NUM },
    ],
    returnType: TYPE_SEEDED_SAMPLE,
    summary:
      "Seeded uniform sample on [lo, hi] from the std.rand Mulberry32 engine: bit-identical replay for the same seed and bounds, seed recorded in the frozen result.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const nRaw = asNum(args[1], "n");
      const lo = asNum(args[2], "lo");
      const hi = asNum(args[3], "hi");
      const n = metered(nRaw, 0, STATS_LIMITS.maxSamplePoints);
      precharge(ctx, linearFuel(n), n + 1);
      const out = sampleUniform(seed, nRaw, lo, hi);
      return rec({ ...out });
    },
  },
  {
    name: "maths.stats_sample_normal",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "n", type: TYPE_NUM },
      { name: "mu", type: TYPE_NUM },
      { name: "sigma", type: TYPE_NUM },
    ],
    returnType: TYPE_SEEDED_SAMPLE,
    summary:
      "Seeded normal sample (Box-Muller over std.rand Mulberry32 pairs): deterministic replay, seed recorded; sigma must be finite >= 0, n bounded to 65536.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const seed = asNum(args[0], "seed");
      const nRaw = asNum(args[1], "n");
      const mu = asNum(args[2], "mu");
      const sigma = asNum(args[3], "sigma");
      const n = metered(nRaw, 0, STATS_LIMITS.maxSamplePoints);
      precharge(ctx, 16 + 8 * n, n + 1);
      const out = sampleNormal(seed, nRaw, mu, sigma);
      return rec({ ...out });
    },
  },
  {
    name: "maths.curves_resample",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "points", type: typeList(TYPE_PT) },
      { name: "closed", type: TYPE_BOOL },
      { name: "count", type: TYPE_NUM },
      { name: "startOffset", type: TYPE_NUM },
    ],
    returnType: TYPE_RESAMPLED_POLYLINE,
    summary:
      "Count-mode arc-length polyline resampling with unit tangents and left-hand normals always included: points are spaced equally by traversal distance with explicit endpoint/closure rules. Bounded to 4096 input/output points, coordinates and total length <= 1e6. Spacing/fractions modes stay TypeScript-API only.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const points = asPoints(args[0], "points");
      const closed = asBool(args[1], "closed");
      const count = asNum(args[2], "count");
      const startOffset = asNum(args[3], "startOffset");
      const m = metered(points.length, 0, POLYLINE_LIMITS.maxPoints);
      const c = metered(count, 0, POLYLINE_LIMITS.maxPoints);
      precharge(ctx, 16 + 4 * m + 8 * c, 2 * m + 3 * c + 4);
      const out = resamplePolyline(points, {
        closed,
        count,
        startOffset,
        includeTangents: true,
      });
      return rec({
        points: out.points.map((p, i) =>
          rec({
            x: p.x,
            y: p.y,
            distance: p.distance,
            tangentX: p.tangentX ?? fail("BAD_STATE", `points[${i}].tangentX missing`),
            tangentY: p.tangentY ?? fail("BAD_STATE", `points[${i}].tangentY missing`),
            normalX: p.normalX ?? fail("BAD_STATE", `points[${i}].normalX missing`),
            normalY: p.normalY ?? fail("BAD_STATE", `points[${i}].normalY missing`),
          })
        ),
        totalLength: out.totalLength,
        closed: out.closed,
      });
    },
  },
  {
    name: "maths.predicates_orient2d",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "a", type: TYPE_PT },
      { name: "b", type: TYPE_PT },
      { name: "c", type: TYPE_PT },
      { name: "tol", type: TYPE_NUM },
    ],
    returnType: TYPE_ORIENT2D,
    summary:
      "Robust orientation of triangle (a, b, c) with an explicit positive perpendicular-distance tolerance: raw determinant, sign (-1 right/CW, 0 within tolerance, +1 left/CCW) and the echoed tolerance. Coordinates are never snapped.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const a = asPoint(args[0], "a");
      const b = asPoint(args[1], "b");
      const c = asPoint(args[2], "c");
      const tol = asNum(args[3], "tol");
      precharge(ctx, 8, 1);
      const out = orient2d(a, b, c, tol);
      return rec({ ...out });
    },
  },
  {
    name: "maths.predicates_polygon_area",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "points", type: typeList(TYPE_PT) },
      { name: "tol", type: TYPE_NUM },
    ],
    returnType: TYPE_POLYGON_AREA,
    summary:
      "Signed/absolute polygon area, winding (-1/0/+1) and orientation with perimeter and an explicit tolerance (degenerate when |signedArea| <= tol * perimeter). Bounded to 4096 vertices.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const points = asPoints(args[0], "points");
      const tol = asNum(args[1], "tol");
      precharge(ctx, 16 + 6 * metered(points.length, 0, POLYLINE_LIMITS.maxPoints), 2);
      const out = polygonAreaAndWinding(points, tol);
      return rec({ ...out });
    },
  },
  {
    name: "maths.predicates_point_in_polygon",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "point", type: TYPE_PT },
      { name: "polygon", type: typeList(TYPE_PT) },
      { name: "tol", type: TYPE_NUM },
    ],
    returnType: TYPE_POINT_IN_POLYGON,
    summary:
      "Boundary-aware point-in-polygon: reports location (inside/outside/boundary), strict inside flag, onBoundary flag and winding number at an explicit tolerance. Bounded to 4096 vertices.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const point = asPoint(args[0], "point");
      const polygon = asPoints(args[1], "polygon");
      const tol = asNum(args[2], "tol");
      precharge(ctx, 16 + 8 * metered(polygon.length, 0, POLYLINE_LIMITS.maxPoints), 2);
      const out = pointInPolygon(point, polygon, tol);
      return rec({ ...out });
    },
  },
  {
    name: "maths.predicates_remove_degenerate_edges",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "points", type: typeList(TYPE_PT) },
      { name: "tol", type: TYPE_NUM },
      { name: "closed", type: TYPE_BOOL },
    ],
    returnType: TYPE_DEGENERATE_EDGES,
    summary:
      "Remove consecutive points closer than tol (and the closure point for closed input), reporting every removed input index; kept coordinates are returned unchanged, never snapped. Bounded to 4096 vertices.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const points = asPoints(args[0], "points");
      const tol = asNum(args[1], "tol");
      const closed = asBool(args[2], "closed");
      const m = metered(points.length, 0, POLYLINE_LIMITS.maxPoints);
      precharge(ctx, 16 + 4 * m, m + 2);
      const out = removeDegenerateEdges(points, {
        tol,
        closed,
      });
      return rec({
        points: out.points.map((p) => rec({ x: p.x, y: p.y })),
        removed: out.removed,
        closed: out.closed,
        tolerance: out.tolerance,
      });
    },
  },
  {
    name: "maths.poisson_disc_sample",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "minDistance", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
      { name: "maxPoints", type: TYPE_NUM },
      { name: "maxAttempts", type: TYPE_NUM },
      { name: "toroidal", type: TYPE_BOOL },
    ],
    returnType: TYPE_POISSON_RESULT,
    summary:
      "Seeded Bridson-style Poisson-disc blue-noise sampling on a width x height rectangle with minimum separation minDistance; replay is bit-identical. exhausted is true whenever maxPoints or maxAttempts capped the run before the active frontier emptied. Extents <= 4096, points <= 4096, attempts <= 1e6.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const width = asNum(args[0], "width");
      const height = asNum(args[1], "height");
      const minDistance = asNum(args[2], "minDistance");
      const seed = asNum(args[3], "seed");
      const maxPoints = asNum(args[4], "maxPoints");
      const maxAttempts = asNum(args[5], "maxAttempts");
      const toroidal = asBool(args[6], "toroidal");
      // Work bound: the engine grids the rectangle at minDistance/sqrt(2).
      // Only in-range components meter; a degenerate minDistance or oversized
      // cap meters nothing here and the engine refuses authoritatively.
      const cell = minDistance > 0 && Number.isFinite(minDistance) ? minDistance / Math.SQRT2 : 0;
      const rawW = cell > 0 ? Math.ceil(width / cell) : 0;
      const rawH = cell > 0 ? Math.ceil(height / cell) : 0;
      const gridOk =
        rawW >= 1 && rawH >= 1 &&
        rawW <= POISSON_DISC_LIMITS.maxGridDimension &&
        rawH <= POISSON_DISC_LIMITS.maxGridDimension;
      const cells = gridOk ? rawW * rawH : 0;
      const P = metered(maxPoints, 1, POISSON_DISC_LIMITS.maxPoints);
      const A = metered(maxAttempts, 1, POISSON_DISC_LIMITS.maxAttempts);
      precharge(ctx, 32 + 4 * cells + 24 * P + 2 * A, cells + P + 4);
      const out = samplePoissonDisc2D({
        width,
        height,
        minDistance,
        seed,
        maxPoints,
        maxAttempts,
        toroidal,
      });
      return rec({
        points: out.points.map((p) => rec({ x: p.x, y: p.y })),
        accepted: out.accepted,
        attempts: out.attempts,
        exhausted: out.exhausted,
      });
    },
  },
  {
    name: "maths.spring_trajectory",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "from", type: TYPE_NUM },
      { name: "to", type: TYPE_NUM },
      { name: "velocity0", type: TYPE_NUM },
      { name: "smoothTime", type: TYPE_NUM },
      { name: "dt", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "response", type: TYPE_NUM },
      { name: "maxSpeed", type: TYPE_NUM },
    ],
    returnType: TYPE_SPRING_RESULT,
    summary:
      "Critically damped spring / smooth-damp trajectory from `from` toward `to` (exact closed form, omega = 2*response/smoothTime): xs/vs carry steps+1 samples at fixed dt. maxSpeed caps velocity and per-step displacement when finite >= 0 (negative requests the uncapped trajectory); every affected index is reported in clampedSteps. settledStep is the first sample inside the declared tolerances or -1 when not settled within steps. Bounded to 16384 steps.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const maxSpeed = asNum(args[7], "maxSpeed");
      const s = metered(asNum(args[5], "steps"), 0, SPRING_LIMITS.maxSteps);
      precharge(ctx, 16 + 8 * s, 2 * s + 8);
      const out = springTrajectory({
        from: asNum(args[0], "from"),
        to: asNum(args[1], "to"),
        velocity0: asNum(args[2], "velocity0"),
        smoothTime: asNum(args[3], "smoothTime"),
        dt: asNum(args[4], "dt"),
        steps: asNum(args[5], "steps"),
        response: asNum(args[6], "response"),
        ...(maxSpeed >= 0 ? { maxSpeed } : {}),
      });
      return rec({
        xs: out.xs,
        vs: out.vs,
        dt: out.dt,
        steps: out.steps,
        settled: out.settledStep !== null,
        settledStep: out.settledStep === null ? -1 : out.settledStep,
        clamped: out.clamped,
        clampedCount: out.clampedCount,
        clampedSteps: out.clampedSteps,
        positionTolerance: out.positionTolerance,
        velocityTolerance: out.velocityTolerance,
        method: out.method,
        precision: out.precision,
      });
    },
  },
  {
    name: "maths.gamut_map_oklch",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "L", type: TYPE_NUM },
      { name: "C", type: TYPE_NUM },
      { name: "h", type: TYPE_NUM },
    ],
    returnType: TYPE_GAMUT_MAP,
    summary:
      "Map an OKLCH colour into the sRGB gamut by bisecting chroma at constant L and h: lightness and hue are preserved exactly, only chroma shrinks. wasInGamut reports untouched passthrough; chromaScale = mappedC/requestedC; iterations reports bisection steps used (<= 32). L in [0, 1], C in [0, 2], h in degrees normalised to [0, 360). hex is 8-bit quantised.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const lch = validatedOklch(asNum(args[0], "L"), asNum(args[1], "C"), asNum(args[2], "h"));
      precharge(ctx, 64 + 24 * GAMUT_LIMITS.maxIterations, 2);
      const out = gamutMapOklch(lch);
      return rec({
        kind: out.kind,
        requestedL: out.requested.L,
        requestedC: out.requested.C,
        requestedH: out.requested.h,
        mappedL: out.mapped.L,
        mappedC: out.mapped.C,
        mappedH: out.mapped.h,
        r: out.rgb.r,
        g: out.rgb.g,
        b: out.rgb.b,
        hex: out.hex,
        wasInGamut: out.wasInGamut,
        chromaScale: out.chromaScale,
        iterations: out.iterations,
        method: out.method,
        precision: out.precision,
      });
    },
  },
  {
    name: "maths.gamut_is_in_srgb",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "L", type: TYPE_NUM },
      { name: "C", type: TYPE_NUM },
      { name: "h", type: TYPE_NUM },
    ],
    returnType: TYPE_BOOL,
    summary:
      "True exactly when the OKLCH colour lands inside the sRGB cube (all channels in [0, 1] up to 2e-6, the measured conversion noise floor). Honest predicate: out-of-gamut answers false rather than clamping.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const lch = validatedOklch(asNum(args[0], "L"), asNum(args[1], "C"), asNum(args[2], "h"));
      precharge(ctx, 16, 1);
      return isInSrgbGamut(lch);
    },
  },
  {
    name: "maths.gamut_oklch_srgb",
    library: "baby.maths",
    version: "1",
    params: [
      { name: "L", type: TYPE_NUM },
      { name: "C", type: TYPE_NUM },
      { name: "h", type: TYPE_NUM },
    ],
    returnType: TYPE_RGB,
    summary:
      "Unclamped OKLCH to sRGB conversion: channels may leave [0, 1] for out-of-gamut inputs — that is the signal. Use maths.gamut_map_oklch for an in-gamut guarantee. L in [0, 1], C in [0, 2], h in degrees.",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const lch = validatedOklch(asNum(args[0], "L"), asNum(args[1], "C"), asNum(args[2], "h"));
      precharge(ctx, 16, 1);
      const out = oklchToSrgb(lch);
      return rec({ r: out.r, g: out.g, b: out.b });
    },
  },
]);

export const BABY_MATHS_LIBRARY: PureLibrary = Object.freeze({
  id: "baby.maths",
  version: "1",
  functions: MATHS_FUNCTIONS,
});

/* ---------------------------------------------------------------------------
 * Canonical designation (SIMON-02-MATHS-FINAL). Maths owns src/baby/maths/*
 * as sole writer; these five families are the canonical curve, predicate,
 * Poisson-disc, spring and statistics versions for SIMON 0.2 consolidation.
 * ------------------------------------------------------------------------- */

export interface CanonicalDesignationEntry {
  readonly family: string;
  readonly canonicalSource: string;
  readonly canonicalFunctions: readonly string[];
  readonly simonCallables: readonly string[];
  readonly compatibility: string;
  readonly affectedConsumers: readonly string[];
}

export const MATHS_CANONICAL_DESIGNATION: readonly CanonicalDesignationEntry[] = Object.freeze([
  {
    family: "maths.curves",
    canonicalSource: "src/baby/maths/curves.ts",
    canonicalFunctions: Object.freeze(["resamplePolyline", "ResampledPolyline", "ResamplePolylineOptions"]),
    simonCallables: Object.freeze(["maths.curves_resample"]),
    compatibility:
      "Single arc-length resampler: count/spacing/fractions/startOffset modes with explicit endpoint/closure rules; tangents are unit direction-of-travel with vertex averaging, normals left-hand perpendiculars. additively compatible with prior consumers; SIMON callable exposes count mode only.",
    affectedConsumers: Object.freeze([
      "baby/graphics-001 gesture.ts imports resamplePolyline (local copy byte-identical; drop at consolidation)",
    ]),
  },
  {
    family: "maths.planar_predicates",
    canonicalSource: "src/baby/maths/predicates.ts",
    canonicalFunctions: Object.freeze([
      "orient2d",
      "segmentIntersection",
      "polylineIntersections",
      "polygonAreaAndWinding",
      "pointInPolygon",
      "removeDegenerateEdges",
    ]),
    simonCallables: Object.freeze([
      "maths.predicates_orient2d",
      "maths.predicates_polygon_area",
      "maths.predicates_point_in_polygon",
      "maths.predicates_remove_degenerate_edges",
    ]),
    compatibility:
      "Explicit caller tolerance on every classification, echoed in results; no snapping. segmentIntersection/polylineIntersections return variant-shaped unions and stay TypeScript-only pending a shared variant wire type.",
    affectedConsumers: Object.freeze([
      "baby/graphics-001 gesture.ts imports polylineIntersections (local copy byte-identical; drop at consolidation)",
    ]),
  },
  {
    family: "maths.poisson_disc",
    canonicalSource: "src/baby/maths/poisson.ts",
    canonicalFunctions: Object.freeze(["samplePoissonDisc2D", "PoissonDiscSpec", "PoissonDiscResult"]),
    simonCallables: Object.freeze(["maths.poisson_disc_sample"]),
    compatibility:
      "Bridson-style dart throwing on std.rand Mulberry32 (same seeded stream as stats.sampleUniform); bounded extents/points/attempts; exhausted flag distinguishes capped runs from natural completion.",
    affectedConsumers: Object.freeze([
      "baby/graphics-001 generative.ts imports samplePoissonDisc2D (local copy byte-identical; drop at consolidation)",
    ]),
  },
  {
    family: "maths.spring",
    canonicalSource: "src/baby/maths/spring.ts",
    canonicalFunctions: Object.freeze(["springTrajectory", "SpringSpec", "SpringTrajectory"]),
    simonCallables: Object.freeze(["maths.spring_trajectory"]),
    compatibility:
      "Exact closed-form critically damped trajectory (Unity SmoothDamp relation); optional maxSpeed projection with explicit clampedSteps reporting; settledStep is index-or-null in TypeScript and index-or--1 on the SIMON surface (settled flag disambiguates).",
    affectedConsumers: Object.freeze([
      "baby/graphics-001 generative.ts imports springTrajectory (local copy byte-identical; drop at consolidation)",
    ]),
  },
  {
    family: "maths.stats",
    canonicalSource: "src/baby/maths/stats.ts",
    canonicalFunctions: Object.freeze([
      "summarize",
      "quantile",
      "percentiles",
      "histogram",
      "sampleUniform",
      "sampleNormal",
    ]),
    simonCallables: Object.freeze([
      "maths.stats_summarize",
      "maths.stats_quantile",
      "maths.stats_percentiles",
      "maths.stats_histogram",
      "maths.stats_sample_uniform",
      "maths.stats_sample_normal",
    ]),
    compatibility:
      "Type-7 linear-interpolation quantiles match summarize median/Q1/Q3 exactly; compensated mean/variance. NOTE: baby/graphics-001's stats.ts copy predates the quantile/percentiles increment (81 insertions / 4 deletions behind) and MUST be dropped, not merged.",
    affectedConsumers: Object.freeze([
      "baby/graphics-001 holds a stale stats.ts copy (missing quantile/percentiles/DEFAULT_PERCENTILES)",
      "baby/sound-001 consumes quantile/percentiles for timing-distribution reporting (SIMON-SOUND-REALTIME-003)",
      "Connect measurement conventions: DriftEstimate shape consumed by clockEstimation",
    ]),
  },
  {
    family: "maths.gamut",
    canonicalSource: "src/baby/maths/gamut.ts",
    canonicalFunctions: Object.freeze([
      "gamutMapOklch",
      "isInSrgbGamut",
      "oklchToSrgb",
      "srgbToOklch",
      "validatedOklch",
    ]),
    simonCallables: Object.freeze([
      "maths.gamut_map_oklch",
      "maths.gamut_is_in_srgb",
      "maths.gamut_oklch_srgb",
    ]),
    compatibility:
      "New bounded pure algorithms (SIMON-02-MATHS-FINAL): OKLab/OKLCH conversions (Ottosson 2020 matrices) plus chroma-bisection gamut mapping that preserves L and h exactly. Supplies Graphics' missing gamut mapping; gfx/color.ts keeps its own conversions until consolidation (its oklabToRgb clamps, which distorts hue).",
    affectedConsumers: Object.freeze([
      "baby/graphics-001 color.ts needs gamut mapping (currently naive RGB clamping in gfx.oklch_hex)",
    ]),
  },
]);

export const MATHS_DESIGNATION_VERSION = "simon.maths.canonical.1";

/* ---------------------------------------------------------------------------
 * Per-callable overlays (lookup key = fn.name in projectPureLibraryModule).
 * ------------------------------------------------------------------------- */

const CALLABLE_DOMAINS = ["maths", "bounded", "deterministic"] as const;
const ALL_CODES = [...MATHS_FAILURE_CODES];

const overlay = (
  roles: readonly string[],
  guarantees: readonly string[],
  cost: "constant" | "linear",
  costFormula: string,
  outputBound: string,
  paramMeanings: Readonly<Record<string, string>>,
  paramConstraints: Readonly<Record<string, readonly string[]>>,
  compositionNotes: string
): ContractOverlay =>
  Object.freeze({
    domains: [...CALLABLE_DOMAINS],
    roles: [...roles],
    paramMeanings,
    paramConstraints,
    guarantees: [
      ...guarantees,
      "metered: precharges fuel/allocations through the evaluator budget in proportion to the declared cost formula; budget exhaustion refuses structurally (FUEL_EXHAUSTED / ALLOCATION_LIMIT)",
    ],
    failureCodes: ALL_CODES,
    cost: Object.freeze({
      kind: cost,
      fuelFormula: costFormula,
      allocationsFormula: cost === "linear" ? "O(n) on the bounded input" : "0..1",
      outputBound,
      refusalConditions: ALL_CODES,
      measured: false,
    }),
    compositionNotes,
  });

export const MATHS_CALLABLE_OVERLAYS: Readonly<Record<string, ContractOverlay>> = Object.freeze({
  "maths.eco_trails": overlay(
    ["evaluator"], ["Two routes with squared scent reinforcement. Chance of route A before each choice and cumulative share after it. Reward for B is one.", "Replayable seeded simulation"],
    "linear", "steps work units, fuel 32+8*n with n=steps", "at most 513 time samples",
    { seed: "integer 0..4294967295", steps: "integer 1..512", evaporation: "0..1", reward: "0..4" },
    { seed: ["integer 0..4294967295"], steps: ["integer 1..512"], evaporation: ["0..1"], reward: ["0..4"] },
    "Use the same seed for controlled comparisons."
  ),
  "maths.eco_flock": overlay(
    ["evaluator"], ["Local alignment, cohesion and avoidance on a unit torus. Time-major positions and heading agreement include frame zero.", "Replayable seeded simulation"],
    "linear", "birds squared times steps work units, fuel 32+2*n*birds*birds+10*birds with n=steps", "at most 129 time samples",
    { seed: "integer 0..4294967295", birds: "integer 2..24, birds squared times steps <= 18000", steps: "integer 1..128", alignment: "0..1", radius: "0 < radius <= 0.5" },
    { seed: ["integer 0..4294967295"], birds: ["integer 2..24, birds squared times steps <= 18000"], steps: ["integer 1..128"], alignment: ["0..1"], radius: ["0 < radius <= 0.5"] },
    "Use the same seed for controlled comparisons."
  ),
  "maths.eco_forest": overlay(
    ["evaluator"], ["24 by 16 toroidal forest. Empty cells regrow, fire consumes trees in one tick. Final rows encode empty 0, tree 1, fire 2.", "Replayable seeded simulation"],
    "linear", "384 times (steps + 1) work units, fuel 32+2*384*(n+1) with n=steps", "at most 23 time samples",
    { seed: "integer 0..4294967295", steps: "integer 1..22", growth: "0..1", lightning: "0..1" },
    { seed: ["integer 0..4294967295"], steps: ["integer 1..22"], growth: ["0..1"], lightning: ["0..1"] },
    "Use the same seed for controlled comparisons."
  ),
  "maths.eco_pigment": overlay(
    ["evaluator"], ["Gray-Scott unit-step stencil on a 40 by 24 torus. Final B values in row order, quantised hex rows, mean B from step zero.", "Replayable seeded simulation"],
    "linear", "960 times (steps + 1) work units, fuel 32+960*(n+1) with n=steps", "at most 43 time samples",
    { seed: "integer 0..4294967295", steps: "integer 1..42", feed: "0..0.1", loss: "0..0.1" },
    { seed: ["integer 0..4294967295"], steps: ["integer 1..42"], feed: ["0..0.1"], loss: ["0..0.1"] },
    "Use the same seed for controlled comparisons."
  ),
  "maths.dyn_logistic": overlay(
    ["evaluator"], ["Iterate x = rate*x*(1-x). Index zero holds the initial value.", "Deterministic bounded evolution"],
    "linear", "32 + 4*n where n = steps", "at most 1025 samples per trace",
    { initial: "0..1", rate: "0..4", steps: "integer 1..1024" },
    { initial: ["0..1"], rate: ["0..4"], steps: ["integer 1..1024"] },
    "Return a selected trace or compose with maths.stats_summarize."
  ),
  "maths.dyn_lorenz": overlay(
    ["evaluator"], ["Lorenz RK4 with sigma 10, beta 8/3. Index zero is the starting point. Finite trajectories approximate the continuous flow.", "Deterministic bounded evolution"],
    "linear", "32 + 60*n where n = steps", "at most 769 samples per trace",
    { x: "-50..50", y: "-50..50", z: "-50..50", rho: "0..50", dt: "0.0001..0.025", steps: "integer 1..768" },
    { x: ["-50..50"], y: ["-50..50"], z: ["-50..50"], rho: ["0..50"], dt: ["0.0001..0.025"], steps: ["integer 1..768"] },
    "Return a selected trace or compose with maths.stats_summarize."
  ),
  "maths.dyn_cells": overlay(
    ["evaluator"], ["Elementary cellular automaton. Centre the binary seed, update synchronously, wrap or use fixed zero edges. Row zero is the seed.", "Deterministic bounded evolution"],
    "linear", "32 + n*width+width where n = steps", "at most 128 samples per trace",
    { rule: "integer 0..255", width: "integer 3..191", seed: "1..width binary digits", steps: "integer 1..127", wrap: "true for periodic edges" },
    { rule: ["integer 0..255"], width: ["integer 3..191"], seed: ["1..width binary digits"], steps: ["integer 1..127"], wrap: ["true for periodic edges"] },
    "Return a selected trace or compose with maths.stats_summarize."
  ),
  "maths.dyn_synchrony": overlay(
    ["evaluator"], ["Kuramoto mean field, simultaneous Euler steps. Order runs from incoherent (0) to aligned (1), including time zero. Returns final unwrapped phases.", "Deterministic bounded evolution"],
    "linear", "32 + 10*n*frequencies.length+2*frequencies.length where n = steps", "at most 513 samples per trace",
    { frequencies: "2..32 values in -10..10 rad/time, length times steps <= 4096", phases: "same length as frequencies, -100..100 radians", coupling: "0..10", dt: "0.001..0.05", steps: "integer 1..512" },
    { frequencies: ["2..32 values in -10..10 rad/time, length times steps <= 4096"], phases: ["same length as frequencies, -100..100 radians"], coupling: ["0..10"], dt: ["0.001..0.05"], steps: ["integer 1..512"] },
    "Return a selected trace or compose with maths.stats_summarize."
  ),
  "maths.prob_binomial": overlay(
    ["evaluator"], ["Binomial mass at threshold and inclusive upper tail for independent trials with fixed p.", "Bounded deterministic result"],
    "linear", "trials <= 128", "fixed record",
    {"trials":"integer 1..128","p":"probability 0..1","threshold":"integer 0..trials inclusive"},
    {"trials":["integer 1..128"],"p":["probability 0..1"],"threshold":["integer 0..trials inclusive"]},
    "Binomial mass at threshold and inclusive upper tail for independent trials with fixed p."
  ),
  "maths.sim_binomial": overlay(
    ["evaluator"], ["Simulate independent trials per run. A hit reaches threshold. Wilson 95% bounds measure simulation noise.", "Bounded deterministic result"],
    "linear", "runs*trials <= 4096", "fixed record",
    {"seed":"integer 0..4294967295","runs":"integer 1..1024","trials":"integer 1..128","p":"probability 0..1","threshold":"integer 0..trials inclusive"},
    {"seed":["integer 0..4294967295"],"runs":["integer 1..1024"],"trials":["integer 1..128"],"p":["probability 0..1"],"threshold":["integer 0..trials inclusive"]},
    "Simulate independent trials per run. A hit reaches threshold. Wilson 95% bounds measure simulation noise. Up to 4096 draws."
  ),
  "maths.sim_bootstrap_mean": overlay(
    ["evaluator"], ["Resample independent observations with replacement. Percentile 95% interval for the mean, not a prediction.", "Bounded deterministic result"],
    "linear", "runs*values.length <= 4096 plus sample and replicate sorts", "fixed record",
    {"seed":"integer 0..4294967295","runs":"integer 1..1024","values":"2..128 finite numbers"},
    {"seed":["integer 0..4294967295"],"runs":["integer 1..1024"],"values":["2..128 finite numbers"]},
    "Resample independent observations with replacement. Percentile 95% interval for the mean, not a prediction. Up to 4096 draws."
  ),
  "maths.sim_markov": overlay(
    ["evaluator"], ["Transitions from 0 or 1 to 1 use enter or stay. States exclude initial. finalProbability is analytical.", "Bounded deterministic result"],
    "linear", "steps <= 512", "record with <= 512 states",
    {"seed":"integer 0..4294967295","steps":"integer 1..512","initial":"0 or 1","enter":"probability 0..1","stay":"probability 0..1"},
    {"seed":["integer 0..4294967295"],"steps":["integer 1..512"],"initial":["0 or 1"],"enter":["probability 0..1"],"stay":["probability 0..1"]},
    "Transitions from 0 or 1 to 1 use enter or stay. States exclude initial. finalProbability is analytical."
  ),
  "maths.stats_summarize": overlay(
    ["evaluator"],
    [
      "mean is Neumaier-compensated so cancellation cannot silently corrupt it",
      "variance is the compensated two-pass sample variance (n-1 denominator); 0 when n = 1",
      "spread and fences describe THIS sample only, never a distributional estimate",
    ],
    "linear",
    "1 + O(n log n) sort of <= 65536 values",
    "frozen baby.maths.summary record",
    { values: "finite numeric sample" },
    { values: ["1..65536 finite numbers"] },
    "Pure; composes with maths.stats_quantile/percentiles for the same sample."
  ),
  "maths.stats_quantile": overlay(
    ["evaluator"],
    [
      "type-7 linear interpolation j = q*(n-1) on ascending order, matching summarize median/Q1/Q3",
      "refuses q outside [0, 1] as RANGE and non-finite inputs as NON_FINITE before any sorting",
    ],
    "linear",
    "1 + O(n log n) sort of <= 65536 values",
    "one finite number",
    { values: "finite numeric sample", q: "probability in [0, 1]" },
    { values: ["1..65536 finite numbers"], q: ["finite, in [0, 1]"] },
    "Canonical timing-distribution helper (Sound); pair with maths.stats_percentiles for p50/p95/p99 batches."
  ),
  "maths.stats_percentiles": overlay(
    ["evaluator"],
    [
      "one shared sort for all requested probabilities; input order preserved in the output",
      "type-7 convention identical to maths.stats_quantile; bounded to 256 probabilities",
    ],
    "linear",
    "1 + O(n log n + k) for n values and k <= 256 probabilities",
    "frozen baby.maths.percentiles record",
    { values: "finite numeric sample", probabilities: "probabilities in [0, 1]" },
    { values: ["1..65536 finite numbers"], probabilities: ["1..256 finite numbers, each in [0, 1]"] },
    "Pure; the batch form of maths.stats_quantile."
  ),
  "maths.stats_histogram": overlay(
    ["evaluator"],
    [
      "out-of-range values are counted in under/over, never dropped silently",
      "bins edges are lo + i*(hi-lo)/bins with explicit left-inclusive convention documented in the engine",
    ],
    "linear",
    "1 + O(n + bins) for <= 65536 values and <= 1024 bins",
    "frozen baby.maths.histogram record",
    { values: "finite numeric sample", bins: "bin count", lo: "range low", hi: "range high" },
    {
      values: ["1..65536 finite numbers"],
      bins: ["integer in [1, 1024]"],
      lo: ["finite"],
      hi: ["finite, > lo"],
    },
    "Pure; feeds visual bar charts via Graphics without touching rendering."
  ),
  "maths.stats_sample_uniform": overlay(
    ["generator"],
    [
      "seeded stream is reproducible bit-for-bit across platforms (std.rand Mulberry32)",
      "the seed is recorded in the result; no hidden RNG state",
    ],
    "linear",
    "1 + O(n) draws for n <= 65536",
    "frozen baby.maths.sampled record",
    { seed: "safe-integer seed", n: "sample size", lo: "range low", hi: "range high" },
    { seed: ["safe integer"], n: ["integer in [1, 65536]"], lo: ["finite"], hi: ["finite, >= lo"] },
    "Same seeded engine as maths.poisson_disc; useful as an independent oracle source in tests."
  ),
  "maths.stats_sample_normal": overlay(
    ["generator"],
    [
      "Box-Muller over Mulberry32 pairs; deterministic replay with recorded seed",
      "sigma must be finite >= 0; zero sigma yields the constant mu stream",
    ],
    "linear",
    "1 + O(n) draws for n <= 65536",
    "frozen baby.maths.sampled record",
    { seed: "safe-integer seed", n: "sample size", mu: "mean", sigma: "std deviation" },
    { seed: ["safe integer"], n: ["integer in [1, 65536]"], mu: ["finite"], sigma: ["finite, >= 0"] },
    "Pure; host tests may use it to synthesise bounded measurement noise."
  ),
  "maths.curves_resample": overlay(
    ["geometry", "sampling"],
    [
      "count-mode arc-length resampling with explicit endpoint/closure rules; closed input never duplicates the closing sample",
      "tangents are unit direction-of-travel vectors with deterministic vertex averaging; normals are left-hand perpendiculars",
      "duplicate input points are collapsed explicitly; kept coordinates pass through unchanged",
    ],
    "linear",
    "1 + O(p + count) for p <= 4096 input points and count <= 4096",
    "frozen resampled-polyline record with tangent fields always present",
    {
      points: "input polyline vertices",
      closed: "treat the polyline as closed",
      count: "number of equal-arc-length samples",
      startOffset: "traversal arc offset before the first sample",
    },
    {
      points: ["2..4096 point records", "coordinates and total length <= 1e6"],
      closed: ["boolean"],
      count: ["integer >= 2, <= 4096"],
      startOffset: ["finite"],
    },
    "Pure geometry for Graphics gesture/animation paths; spacing/fractions modes remain TypeScript-API only."
  ),
  "maths.predicates_orient2d": overlay(
    ["geometry", "oracle"],
    [
      "robust determinant with perpendicular-distance tolerance; sign 0 exactly when within tolerance",
      "coordinates are never silently snapped; the tolerance is echoed in the result",
    ],
    "constant",
    "1",
    "frozen orientation record",
    { a: "triangle point", b: "triangle point", c: "triangle point", tol: "perpendicular distance tolerance" },
    { a: ["finite coordinates"], b: ["finite coordinates"], c: ["finite coordinates"], tol: ["finite, > 0"] },
    "Independent geometric oracle for Graphics recipes and tests."
  ),
  "maths.predicates_polygon_area": overlay(
    ["geometry", "oracle"],
    [
      "signed area and winding computed in one pass with an explicit degenerate threshold (tol * perimeter)",
      "orientation text mirrors winding exactly: ccw / cw / degenerate",
    ],
    "linear",
    "1 + O(p) for p <= 4096 vertices",
    "frozen area/winding record",
    { points: "polygon vertices", tol: "area tolerance" },
    { points: ["3..4096 point records"], tol: ["finite, > 0"] },
    "Pure; feeds palette/composition analysis without owning rendering."
  ),
  "maths.predicates_point_in_polygon": overlay(
    ["geometry", "oracle"],
    [
      "boundary-aware: boundary points report onBoundary true and inside false rather than a coin flip",
      "winding number reported alongside the classification for independent checking",
    ],
    "linear",
    "1 + O(p) for p <= 4096 vertices",
    "frozen point-in-polygon record",
    { point: "query point", polygon: "polygon vertices", tol: "boundary tolerance" },
    { point: ["finite coordinates"], polygon: ["3..4096 point records"], tol: ["finite, > 0"] },
    "Pure; hit-testing helper for Graphics interactive editing."
  ),
  "maths.predicates_remove_degenerate_edges": overlay(
    ["geometry"],
    [
      "tolerance-short consecutive edges and closure duplicates are removed with every removed input index reported",
      "kept coordinates are returned unchanged (no snapping)",
    ],
    "linear",
    "1 + O(p) for p <= 4096 vertices",
    "frozen cleaned-polyline record",
    { points: "input polyline vertices", tol: "minimum edge length", closed: "close the polyline" },
    { points: ["1..4096 point records"], tol: ["finite, > 0"], closed: ["boolean"] },
    "Pure; normaliser before resampling or area computation."
  ),
  "maths.poisson_disc_sample": overlay(
    ["generator", "sampling"],
    [
      "deterministic seeded blue noise: bit-identical replay for the same seed and spec (std.rand Mulberry32)",
      "exhausted is true whenever maxPoints or maxAttempts capped the run before the active frontier emptied",
      "toroidal mode uses minimum-image distances and wraps candidates",
    ],
    "linear",
    "bounded by maxAttempts <= 1e6 candidate draws and maxPoints <= 4096 acceptances",
    "frozen poisson-disc result record",
    {
      width: "rectangle width",
      height: "rectangle height",
      minDistance: "minimum separation",
      seed: "safe-integer seed",
      maxPoints: "acceptance cap",
      maxAttempts: "candidate-attempt cap",
      toroidal: "wrap distances across both axes",
    },
    {
      width: ["finite, in (0, 4096]"],
      height: ["finite, in (0, 4096]"],
      minDistance: ["finite, > 0"],
      seed: ["safe integer"],
      maxPoints: ["integer in [1, 4096]"],
      maxAttempts: ["integer in [1, 1000000]"],
      toroidal: ["boolean"],
    },
    "Blue-noise composition/growth/stipple input for Graphics; same seeded stream family as maths.stats_sample_uniform."
  ),
  "maths.spring_trajectory": overlay(
    ["generator", "physics", "control"],
    [
      "exact closed-form critically damped trajectory; matched times agree across frame rates up to floating rounding",
      "maxSpeed projection (finite >= 0) reports every affected sample index; negative maxSpeed requests the uncapped trajectory",
      "settledStep is the first sample inside both declared tolerances, or -1 with settled false when never reached",
    ],
    "linear",
    "1 + O(steps) closed-form samples for steps <= 16384",
    "frozen spring-trajectory record",
    {
      from: "start position",
      to: "target position",
      velocity0: "initial velocity",
      smoothTime: "convergence time constant",
      dt: "fixed time step in seconds",
      steps: "sample count minus one",
      response: "dimensionless natural-frequency multiplier (1 = Unity SmoothDamp)",
      maxSpeed: "velocity/displacement cap; negative = uncapped",
    },
    {
      from: ["finite"],
      to: ["finite"],
      velocity0: ["finite"],
      smoothTime: ["finite, > 0"],
      dt: ["finite, > 0"],
      steps: ["integer in [0, 16384]"],
      response: ["finite, > 0"],
      maxSpeed: ["finite; >= 0 caps, negative uncapped"],
    },
    "Animation easing/trajectory source for Graphics; Maths owns the numerical trajectory only."
  ),
  "maths.gamut_map_oklch": overlay(
    ["mapping", "converter"],
    [
      "L and h are preserved exactly; only chroma shrinks (bisection bracket <= 1e-6 in chroma)",
      "in-gamut inputs pass through untouched (chromaScale 1, iterations 0); never rewrites an in-gamut colour",
      "the mapped colour is inside the sRGB cube up to 2e-6 channel tolerance (the measured conversion noise floor)",
    ],
    "constant",
    "1 + O(iterations <= 32) bounded bisection",
    "frozen gamut-map record with 8-bit hex",
    { L: "OKLab lightness", C: "OKLCH chroma", h: "hue in degrees" },
    { L: ["finite, in [0, 1]"], C: ["finite, in [0, 2]"], h: ["finite, normalised to [0, 360)"] },
    "Pure colour maths for Graphics palettes; supersedes naive RGB clamping which distorts hue."
  ),
  "maths.gamut_is_in_srgb": overlay(
    ["mapping", "oracle"],
    [
      "honest membership predicate with 2e-6 channel tolerance (the measured conversion noise floor); refuses rather than clamping",
      "membership is symmetric: a colour is out of gamut when ANY channel escapes [0, 1], never averaged or silently clamped",
    ],
    "constant",
    "1",
    "one boolean",
    { L: "OKLab lightness", C: "OKLCH chroma", h: "hue in degrees" },
    { L: ["finite, in [0, 1]"], C: ["finite, in [0, 2]"], h: ["finite"] },
    "Pairs with maths.gamut_map_oklch; check before rendering to avoid silent clipping."
  ),
  "maths.gamut_oklch_srgb": overlay(
    ["converter"],
    [
      "unclamped conversion: out-of-gamut channels leave [0, 1] on purpose as the gamut signal",
      "validated first: non-finite or out-of-domain L/C/h refuse before any matrix runs",
    ],
    "constant",
    "1",
    "one {r, g, b} record (unclamped)",
    { L: "OKLab lightness", C: "OKLCH chroma", h: "hue in degrees" },
    { L: ["finite, in [0, 1]"], C: ["finite, in [0, 2]"], h: ["finite"] },
    "Raw conversion; use maths.gamut_map_oklch when an in-gamut result is required."
  ),
});

/* ---------------------------------------------------------------------------
 * Layer C docs and executable examples for the callable surface.
 * ------------------------------------------------------------------------- */

export const MATHS_CALLABLE_EXAMPLES: readonly ExecutableExample[] = Object.freeze([
  {
    title: "Timing-distribution median via the canonical quantile",
    source: `on go(step_idx: num) -> { state: num, actions: list<action> } {
  let q = maths.stats_quantile([12, 18, 21, 30, 36], 0.5)
  { state: q, actions: [] }
}`,
    libraries: ["baby.maths"],
    capabilities: [],
    event: "go",
    payload: 42,
    expectedStatus: "valid",
  },
  {
    title: "Honest gamut probe for an out-of-gamut OKLCH colour",
    source: `on go(step_idx: num) -> { state: bool, actions: list<action> } {
  let ok = maths.gamut_is_in_srgb(0.7, 0.4, 30)
  { state: ok, actions: [] }
}`,
    libraries: ["baby.maths"],
    capabilities: [],
    event: "go",
    payload: 42,
    expectedStatus: "valid",
  },
]);

export const MATHS_CALLABLE_DOCS: readonly ExtendedDoc[] = Object.freeze([
  {
    symbolId: "baby.maths#maths.stats_quantile",
    explanation:
      "The canonical timing-distribution quantile: type-7 linear interpolation over a bounded sample, matching summarize median/Q1/Q3 exactly. Measurement convention for Sound/Connect: summarise processing-time distributions with this plus maths.stats_percentiles, and always report browser-estimated latency (baseLatency/outputLatency) separately from physically measured loopback latency — never merge the two into one number.",
    examples: Object.freeze([MATHS_CALLABLE_EXAMPLES[0]!]),
    compositionNotes:
      "Batch form is maths.stats_percentiles (one shared sort); full descriptive context comes from maths.stats_summarize. All three describe a sample only, never a distributional claim.",
    diagnosticsHints: Object.freeze([
      "RANGE: q must be in [0, 1]; use maths.stats_percentiles for several probabilities at once.",
      "NON_FINITE/EMPTY: values must be finite and non-empty (1..65536 entries); encode refused regions as null before calling.",
    ]),
  },
  {
    symbolId: "baby.maths#maths.gamut_map_oklch",
    explanation:
      "Bounded OKLCH gamut mapping by chroma bisection at constant lightness and hue: the result keeps L and h exactly and reports how much chroma was removed (chromaScale), whether the input was already in gamut (wasInGamut) and the bisection cost (iterations). This replaces naive RGB clamping, which silently shifts hue for saturated colours.",
    examples: Object.freeze([MATHS_CALLABLE_EXAMPLES[1]!]),
    compositionNotes:
      "Probe first with maths.gamut_is_in_srgb; convert raw with maths.gamut_oklch_srgb when out-of-gamut channels are the desired signal. Graphics palette work can call these directly instead of clamping.",
    diagnosticsHints: Object.freeze([
      "RANGE: L in [0, 1] and C in [0, 2]; h is accepted as any finite degree value and normalised to [0, 360).",
      "NON_FINITE: L, C and h must all be finite; a refused input computes nothing.",
    ]),
  },
]);
