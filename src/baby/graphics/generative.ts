/*
 * Simon Baby Graphics — bounded generative distribution and motion consumers.
 *
 * Graphics supplies artistic policy and editable scene construction. Maths
 * supplies the canonical deterministic engines: Poisson-disc sampling and
 * critically-damped spring trajectories. No private duplicate algorithms.
 *
 * Clean-room MIT; browser + Node pure. No runtime dependencies.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { samplePoissonDisc2D } from "../maths/poisson.js";
import { springTrajectory } from "../maths/spring.js";
import { assertFinite, assertHex } from "./color.js";
import { MAX_ELEMENTS, TYPE_SCENE, mkEl, mkScene } from "./element.js";

export const MAX_GRAPHICS_POISSON_POINTS = 4096;
export const MAX_GRAPHICS_POISSON_ATTEMPTS = 1_000_000;

export const TYPE_POISSON_POINT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
export const TYPE_POISSON_RESULT = typeRecord({
  points: typeList(TYPE_POISSON_POINT),
  accepted: TYPE_NUM,
  attempts: TYPE_NUM,
  exhausted: TYPE_BOOL,
});
export const TYPE_SPRING_TRAJECTORY = typeRecord({
  xs: typeList(TYPE_NUM),
  vs: typeList(TYPE_NUM),
  dt: TYPE_NUM,
  steps: TYPE_NUM,
  settledStep: TYPE_NUM,
  precision: TYPE_TEXT,
  method: TYPE_TEXT,
  clamped: TYPE_BOOL,
  clampedCount: TYPE_NUM,
  clampedSteps: typeList(TYPE_NUM),
  positionTolerance: TYPE_NUM,
  velocityTolerance: TYPE_NUM,
});

function bounded(value: unknown, label: string, min: number, max: number): number {
  const n = assertFinite(value, label);
  if (n < min || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in [${min},${max}], got ${n}`);
  }
  return n;
}

function integer(value: unknown, label: string, min: number, max: number): number {
  const n = bounded(value, label, min, max);
  if (!Number.isInteger(n)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be an integer, got ${n}`);
  }
  return n;
}

function bool(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a boolean`);
  }
  return value;
}

function poisson(
  widthRaw: unknown,
  heightRaw: unknown,
  minDistanceRaw: unknown,
  seedRaw: unknown,
  maxPointsRaw: unknown,
  maxAttemptsRaw: unknown,
  toroidalRaw: unknown,
  label: string,
) {
  return samplePoissonDisc2D({
    width: bounded(widthRaw, `${label}.width`, 0.000001, 4096),
    height: bounded(heightRaw, `${label}.height`, 0.000001, 4096),
    minDistance: bounded(minDistanceRaw, `${label}.minDistance`, 0.000001, 8192),
    seed: integer(seedRaw, `${label}.seed`, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    maxPoints: integer(maxPointsRaw, `${label}.maxPoints`, 1, MAX_GRAPHICS_POISSON_POINTS),
    maxAttempts: integer(maxAttemptsRaw, `${label}.maxAttempts`, 1, MAX_GRAPHICS_POISSON_ATTEMPTS),
    toroidal: bool(toroidalRaw, `${label}.toroidal`),
  });
}

export const GENERATIVE_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.poisson_disc",
    library: "baby.graphics",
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
      "Consume Maths' deterministic bounded Poisson-disc sampling; returns points, accepted, attempts and honest exhaustion without a private Graphics sampler",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const result = poisson(args[0], args[1], args[2], args[3], args[4], args[5], args[6], "gfx.poisson_disc");
      return Object.freeze({
        points: Object.freeze(result.points.map((p) => Object.freeze({ x: p.x, y: p.y }))),
        accepted: result.accepted,
        attempts: result.attempts,
        exhausted: result.exhausted,
      }) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.poisson_stipple_scene",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "minDistance", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
      { name: "maxPoints", type: TYPE_NUM },
      { name: "maxAttempts", type: TYPE_NUM },
      { name: "toroidal", type: TYPE_BOOL },
      { name: "radius", type: TYPE_NUM },
      { name: "fill", type: TYPE_TEXT },
      { name: "opacity", type: TYPE_NUM },
      { name: "background", type: TYPE_TEXT },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Editable stipple scene from Maths Poisson-disc points; refuses rather than truncating above the 500-element scene cap",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const maxPoints = integer(args[4], "gfx.poisson_stipple_scene.maxPoints", 1, MAX_ELEMENTS);
      const result = poisson(args[0], args[1], args[2], args[3], maxPoints, args[5], args[6], "gfx.poisson_stipple_scene");
      if (result.accepted > MAX_ELEMENTS) {
        throw new DataBoundaryError(
          "INVALID_ARGUMENT",
          `gfx.poisson_stipple_scene would emit ${result.accepted} elements; cap is ${MAX_ELEMENTS}`,
        );
      }
      const radius = bounded(args[7], "gfx.poisson_stipple_scene.radius", 0.05, 256);
      const fill = assertHex(args[8], "gfx.poisson_stipple_scene.fill");
      const opacity = bounded(args[9], "gfx.poisson_stipple_scene.opacity", 0, 1);
      const bg = args[10] === "none" ? "none" : assertHex(args[10], "gfx.poisson_stipple_scene.background");
      return mkScene(bg, result.points.map((p) => mkEl({
        shape: "circle",
        cx: p.x,
        cy: p.y,
        r: radius,
        fill,
        stroke: "none",
        opacity,
      })));
    },
  },
  {
    name: "gfx.spring_trajectory",
    library: "baby.graphics",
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
    returnType: TYPE_SPRING_TRAJECTORY,
    summary:
      "Consume Maths' exact fixed-dt critically-damped spring; response scales omega; maxSpeed<0 disables the cap; unsettled is represented by settledStep=-1",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const maxSpeedRaw = assertFinite(args[7], "gfx.spring_trajectory.maxSpeed");
      const trajectory = springTrajectory({
        from: assertFinite(args[0], "gfx.spring_trajectory.from"),
        to: assertFinite(args[1], "gfx.spring_trajectory.to"),
        velocity0: assertFinite(args[2], "gfx.spring_trajectory.velocity0"),
        smoothTime: bounded(args[3], "gfx.spring_trajectory.smoothTime", 0.000001, 1_000_000),
        dt: bounded(args[4], "gfx.spring_trajectory.dt", 0.000000001, 1_000_000),
        steps: integer(args[5], "gfx.spring_trajectory.steps", 0, 16_384),
        response: bounded(args[6], "gfx.spring_trajectory.response", 0.000001, 1_000_000),
        ...(maxSpeedRaw < 0 ? {} : { maxSpeed: maxSpeedRaw }),
      });
      return Object.freeze({
        xs: trajectory.xs,
        vs: trajectory.vs,
        dt: trajectory.dt,
        steps: trajectory.steps,
        settledStep: trajectory.settledStep ?? -1,
        precision: trajectory.precision,
        method: trajectory.method,
        clamped: trajectory.clamped,
        clampedCount: trajectory.clampedCount,
        clampedSteps: trajectory.clampedSteps,
        positionTolerance: trajectory.positionTolerance,
        velocityTolerance: trajectory.velocityTolerance,
      }) as unknown as SimonValue;
    },
  },
]);