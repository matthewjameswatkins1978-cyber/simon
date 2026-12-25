// SIMON-02-MATHS-FINAL tests: the SIMON-callable surface over the canonical
// maths families (BABY_MATHS_LIBRARY). Evidence:
//   1. every wrapper's output agrees exactly with the direct engine call;
//   2. refusal probes: unknown operation, wrong type and out-of-range all
//      refuse with the shared failure codes (Mummy's reuse-audit requirement);
//   3. closed return records expose the documented fields and stay frozen;
//   4. replay is deterministic.
// No clock, transport or host capability is touched anywhere in this surface.
import test from "node:test";
import assert from "node:assert/strict";

import { DataBoundaryError } from "../src/core/data.js";
import { check } from "../src/core/checker.js";
import { DEFAULT_LIMITS, type PureFnContext, type SimonValue } from "../src/core/types.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import {
  BABY_MATHS_LIBRARY,
  MATHS_CALLABLE_OVERLAYS,
  MATHS_FUNCTIONS,
} from "../src/baby/maths/callables.js";
import { MATHS_FAILURE_CODES } from "../src/baby/maths/failures.js";
import { gamutMapOklch, isInSrgbGamut, oklchToSrgb, srgbToOklch } from "../src/baby/maths/gamut.js";
import { resamplePolyline } from "../src/baby/maths/curves.js";
import { orient2d, polygonAreaAndWinding, pointInPolygon, removeDegenerateEdges } from "../src/baby/maths/predicates.js";
import { samplePoissonDisc2D } from "../src/baby/maths/poisson.js";
import { springTrajectory } from "../src/baby/maths/spring.js";
import { histogram, percentiles, quantile, sampleUniform, summarize } from "../src/baby/maths/stats.js";

// Permissive metering ctx: the L-suite checks value agreement, so budget
// accounting is a no-op here; M1-M6 in baby_maths_metering.test.ts cover it.
const ctx: PureFnContext = {
  burnFuel: () => {},
  alloc: () => {},
  limits: DEFAULT_LIMITS,
};

function call(name: string, args: SimonValue[]): SimonValue {
  const fn = MATHS_FUNCTIONS.find((f) => f.name === name);
  assert.ok(fn, `missing ${name}`);
  return fn!.impl(args, ctx);
}

function expectRefusal(fn: () => unknown, code: string, label: string): void {
  try {
    fn();
    assert.fail(`${label}: expected refusal ${code}`);
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `${label}: unexpected error kind ${String(e)}`);
    assert.equal((e as unknown as { code: string }).code, code, `${label}: refusal code`);
  }
}

function expectAnyRefusal(fn: () => unknown, label: string): void {
  try {
    fn();
    assert.fail(`${label}: expected a refusal`);
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `${label}: unexpected error kind ${String(e)}`);
    const code = (e as unknown as { code: string }).code;
    assert.ok(typeof code === "string" && code.length > 0, `${label}: refusal carries a code`);
  }
}

const p = (x: number, y: number): SimonValue => ({ x, y }) as SimonValue;

test("L1: library identity, unique namespaced names, per-callable overlays", () => {
  assert.equal(BABY_MATHS_LIBRARY.id, "baby.maths");
  assert.equal(BABY_MATHS_LIBRARY.version, "1");
  assert.ok(Object.isFrozen(BABY_MATHS_LIBRARY), "library frozen");
  assert.ok(Object.isFrozen(MATHS_FUNCTIONS), "functions frozen");
  const names = new Set<string>();
  for (const fn of MATHS_FUNCTIONS) {
    assert.ok(fn.name.startsWith("maths."), `namespaced name: ${fn.name}`);
    assert.ok(!names.has(fn.name), `duplicate name: ${fn.name}`);
    names.add(fn.name);
    assert.equal(fn.library, "baby.maths", `${fn.name} library`);
    assert.equal(fn.version, "1", `${fn.name} version`);
    const overlay = MATHS_CALLABLE_OVERLAYS[fn.name];
    assert.ok(overlay, `overlay for ${fn.name}`);
    assert.ok((overlay.guarantees ?? []).length >= 2, `${fn.name} guarantees`);
    assert.deepEqual(overlay.failureCodes, [...MATHS_FAILURE_CODES], `${fn.name} failure codes`);
    for (const prm of fn.params) {
      assert.ok(/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(prm.name), `${fn.name}.${prm.name} valid identifier`);
    }
  }
});

test("L2: wrappers agree exactly with the direct engine calls", () => {
  // stats
  const vals = [3, 1, 4, 1, 5, 9, 2, 6];
  assert.deepEqual(call("maths.stats_summarize", [vals]), summarize(vals), "summarize");
  assert.equal(call("maths.stats_quantile", [vals, 0.5]), quantile(vals, 0.5), "quantile");
  assert.deepEqual(
    call("maths.stats_percentiles", [vals, [0.5, 0.9]]),
    percentiles(vals, [0.5, 0.9]),
    "percentiles"
  );
  assert.deepEqual(call("maths.stats_histogram", [vals, 4, 0, 10]), histogram(vals, 4, 0, 10), "histogram");
  assert.deepEqual(
    call("maths.stats_sample_uniform", [42, 5, 0, 1]),
    sampleUniform(42, 5, 0, 1),
    "sampleUniform"
  );
  // curves
  const pts = [p(0, 0), p(10, 0), p(10, 10)];
  assert.deepEqual(
    call("maths.curves_resample", [pts, false, 5, 0]),
    resamplePolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      { closed: false, count: 5, startOffset: 0, includeTangents: true }
    ),
    "resamplePolyline"
  );
  // predicates
  assert.deepEqual(
    call("maths.predicates_orient2d", [p(0, 0), p(1, 0), p(0, 1), 1e-9]),
    orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, 1e-9),
    "orient2d"
  );
  assert.deepEqual(
    call("maths.predicates_polygon_area", [pts, 1e-9]),
    polygonAreaAndWinding(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      1e-9
    ),
    "polygonAreaAndWinding"
  );
  assert.deepEqual(
    call("maths.predicates_point_in_polygon", [p(5, 2), pts, 1e-9]),
    pointInPolygon(
      { x: 5, y: 2 },
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      1e-9
    ),
    "pointInPolygon"
  );
  assert.deepEqual(
    call("maths.predicates_remove_degenerate_edges", [[p(0, 0), p(0, 0), p(1, 0)], 1e-6, false]),
    removeDegenerateEdges(
      [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      { tol: 1e-6, closed: false }
    ),
    "removeDegenerateEdges"
  );
  // poisson
  assert.deepEqual(
    call("maths.poisson_disc_sample", [10, 10, 2, 7, 50, 5000, false]),
    samplePoissonDisc2D({
      width: 10,
      height: 10,
      minDistance: 2,
      seed: 7,
      maxPoints: 50,
      maxAttempts: 5000,
      toroidal: false,
    }),
    "samplePoissonDisc2D"
  );
  // gamut
  const g = gamutMapOklch({ L: 0.7, C: 2, h: 30 });
  const via = call("maths.gamut_map_oklch", [0.7, 2, 30]) as Record<string, SimonValue>;
  assert.equal(via.mappedL, g.mapped.L, "mappedL");
  assert.equal(via.mappedC, g.mapped.C, "mappedC");
  assert.equal(via.mappedH, g.mapped.h, "mappedH");
  assert.equal(via.hex, g.hex, "hex");
  assert.equal(via.wasInGamut, g.wasInGamut, "wasInGamut");
  assert.equal(via.chromaScale, g.chromaScale, "chromaScale");
  assert.equal(
    call("maths.gamut_is_in_srgb", [0.7, 0.1, 30]),
    isInSrgbGamut({ L: 0.7, C: 0.1, h: 30 }),
    "isInSrgbGamut"
  );
  const rgb = oklchToSrgb({ L: 0.7, C: 0.1, h: 30 });
  const rgbVia = call("maths.gamut_oklch_srgb", [0.7, 0.1, 30]) as Record<string, SimonValue>;
  assert.equal(rgbVia.r, rgb.r, "r");
  assert.equal(rgbVia.g, rgb.g, "g");
  assert.equal(rgbVia.b, rgb.b, "b");
});

test("L3: spring wrapper maps settledStep null to -1 with the settled flag", () => {
  // A fast-moving, far target with many steps: unsettled within window is
  // easy to reach with a huge smoothTime; the mapping must be honest.
  const out = call("maths.spring_trajectory", [0, 100, 0, 100, 0.1, 3, 1, -1]) as Record<string, SimonValue>;
  const direct = springTrajectory({
    from: 0,
    to: 100,
    velocity0: 0,
    smoothTime: 100,
    dt: 0.1,
    steps: 3,
    response: 1,
  });
  assert.deepEqual(out.xs, direct.xs, "xs");
  assert.deepEqual(out.vs, direct.vs, "vs");
  assert.equal(out.settled, direct.settledStep !== null, "settled flag");
  assert.equal(out.settledStep, direct.settledStep === null ? -1 : direct.settledStep, "settledStep mapping");
  // A plainly settled case keeps the real index.
  const quick = call("maths.spring_trajectory", [0, 1, 0, 0.2, 0.05, 400, 1, -1]) as Record<string, SimonValue>;
  const quickDirect = springTrajectory({
    from: 0,
    to: 1,
    velocity0: 0,
    smoothTime: 0.2,
    dt: 0.05,
    steps: 400,
    response: 1,
  });
  assert.equal(quickDirect.settledStep !== null, true, "quick spring settles in the engine");
  assert.equal(quick.settled, true, "quick spring settled flag");
  assert.equal(quick.settledStep, quickDirect.settledStep, "quick spring settledStep passthrough");
});

test("L4: refusal probes — unknown, wrong type, out-of-range, non-finite", () => {
  // unknown operation is simply absent from the registry
  assert.equal(
    MATHS_FUNCTIONS.find((f) => f.name === "maths.nonexistent_op"),
    undefined,
    "unknown op is not registered"
  );
  // wrong types at the marshalling boundary
  expectRefusal(() => call("maths.stats_quantile", ["oops", 0.5]), "BAD_INPUT", "text where list expected");
  expectRefusal(() => call("maths.stats_quantile", [[1, 2, 3], "0.5" as unknown as SimonValue]), "BAD_INPUT", "text where number expected");
  expectRefusal(() => call("maths.curves_resample", [[p(0, 0), p(1, 0)], "yes" as unknown as SimonValue, 3, 0]), "BAD_INPUT", "text where bool expected");
  expectRefusal(() => call("maths.predicates_orient2d", [1 as unknown as SimonValue, p(1, 0), p(0, 1), 1e-9]), "BAD_INPUT", "number where point expected");
  // out-of-range
  expectRefusal(() => call("maths.stats_quantile", [[1, 2, 3], 1.5]), "RANGE", "q above 1");
  expectRefusal(() => call("maths.stats_quantile", [[1, 2, 3], -0.1]), "RANGE", "q below 0");
  expectRefusal(() => call("maths.gamut_map_oklch", [1.5, 0.1, 0]), "RANGE", "L above 1");
  expectRefusal(() => call("maths.gamut_map_oklch", [0.5, -0.1, 0]), "RANGE", "negative chroma");
  expectRefusal(() => call("maths.gamut_oklch_srgb", [0.5, 3, 0]), "RANGE", "chroma above cap");
  // non-finite
  expectRefusal(() => call("maths.stats_summarize", [[1, NaN]]), "NON_FINITE", "NaN sample");
  expectRefusal(() => call("maths.gamut_map_oklch", [NaN, 0.1, 0]), "NON_FINITE", "NaN L");
  // engine-level bound refusals propagate as structured refusals
  // (exact code varies by engine: BAD_COUNT/RANGE/... all shared codes)
  expectAnyRefusal(() => call("maths.poisson_disc_sample", [10, 10, 2, 7, 0, 100, false]), "maxPoints below 1");
  expectAnyRefusal(() => call("maths.predicates_polygon_area", [[p(0, 0), p(1, 0)], 1e-9]), "polygon with < 3 vertices");
});

test("L5: unknown operation and wrong-typed calls are refused at the SIMON checker level", () => {
  const unknown = check(
    `on go(step_idx: num) -> { state: num, actions: list<action> } {\n  { state: maths.nonexistent_op(1), actions: [] }\n}`,
    { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] }
  );
  assert.equal(unknown.status !== "valid", true, "unknown callable refused by checker");
  const wrongType = check(
    `on go(step_idx: num) -> { state: num, actions: list<action> } {\n  { state: maths.stats_quantile("oops", 0.5), actions: [] }\n}`,
    { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] }
  );
  assert.equal(wrongType.status !== "valid", true, "wrong-typed call refused by checker");
  // and a correct call is accepted
  const good = check(
    `on go(step_idx: num) -> { state: num, actions: list<action> } {\n  let q = maths.stats_quantile([12, 18, 21, 30, 36], 0.5)\n  { state: q, actions: [] }\n}`,
    { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] }
  );
  assert.equal(good.status, "valid", "correct call accepted by checker");
});

test("L6: closed return records expose documented fields and replay deterministically", () => {
  const s1 = call("maths.stats_summarize", [[3, 1, 4]]) as Record<string, SimonValue>;
  const s2 = call("maths.stats_summarize", [[3, 1, 4]]) as Record<string, SimonValue>;
  assert.deepEqual(s1, s2, "summarize replays identically");
  assert.ok(Object.isFrozen(s1), "summary record frozen");
  for (const k of ["kind", "count", "min", "max", "mean", "median", "variance", "stdDev", "q1", "q3", "method"]) {
    assert.ok(k in s1, `summary exposes ${k}`);
  }
  const p1 = call("maths.poisson_disc_sample", [10, 10, 2, 7, 50, 5000, true]) as Record<string, SimonValue>;
  const p2 = call("maths.poisson_disc_sample", [10, 10, 2, 7, 50, 5000, true]) as Record<string, SimonValue>;
  assert.deepEqual(p1, p2, "poisson replays identically (seeded)");
  assert.ok(Object.isFrozen(p1), "poisson record frozen");
  for (const k of ["points", "accepted", "attempts", "exhausted"]) {
    assert.ok(k in p1, `poisson result exposes ${k}`);
  }
  assert.ok(Array.isArray(p1.points), "poisson points is a list");
  const g1 = call("maths.gamut_map_oklch", [0.7, 2, 30]) as Record<string, SimonValue>;
  const g2 = call("maths.gamut_map_oklch", [0.7, 2, 30]) as Record<string, SimonValue>;
  assert.deepEqual(g1, g2, "gamut map replays identically");
  for (const k of ["kind", "requestedL", "requestedC", "requestedH", "mappedL", "mappedC", "mappedH", "r", "g", "b", "hex", "wasInGamut", "chromaScale", "iterations", "method", "precision"]) {
    assert.ok(k in g1, `gamut map exposes ${k}`);
  }
  const srgb = srgbToOklch({ r: 1, g: 0, b: 0 });
  assert.ok(Math.abs(srgb.L - 0.627955) < 1e-5, "srgbToOklch reachable through the module surface");
});
