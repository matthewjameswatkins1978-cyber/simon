/*
 * Simon Baby Graphics — bounded explicit-state 2D material field
 * (SIMON-GRAPHICS-PREFREEZE-001).
 *
 * Economical advection/diffusion approximation for artistic liquid light:
 * semi-Lagrangian scalar advection, damped velocity, 5-point diffusion,
 * seeded agitation and Gaussian gesture injection on a fixed bounded grid.
 * This is a designed visual medium, not a physically accurate solver.
 *
 * Temporal seam: persistent trails (one-pole feedback using Maths expSmooth),
 * explicit bounded field history, reset, and deterministic JSON
 * checkpoint/restore. The host/Connect owns clocks and frame timing; every
 * operation is pure and caller-driven. Rendering returns ordinary editable
 * graphic_scene records (<=500 elements) so no large grid enters std.scene.
 *
 * References (concepts only, clean-room MIT implementation):
 * - Jos Stam, Stable Fluids / Real-Time Fluid Dynamics for Games (advection/
 *   diffusion tradeoffs; no code copied).
 * - Gray–Scott / Pearson reaction-diffusion held as optional follow-up.
 *
 * Browser + Node pure; zero runtime dependencies.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  PureFnContext,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import {
  assertFinite,
  clamp01,
  freezeRec,
  hexToRgb,
  oklabToRgb,
  rgbToHex,
  rgbToOklab,
} from "./color.js";
import { assertSeed, hash2, valueNoise2 } from "./noise.js";
import { TYPE_SCENE, mkEl, mkScene } from "./element.js";
import { expSmooth } from "../maths/signal.js";

export const GRAPHICS_MATERIAL_FIELD_CONTRACT = "baby.graphics.material_field.v1";
export const GRAPHICS_MATERIAL_TRAILS_CONTRACT = "baby.graphics.material_trails.v1";
export const GRAPHICS_MATERIAL_HISTORY_CONTRACT = "baby.graphics.material_history.v1";
export const GRAPHICS_MATERIAL_CHECKPOINT_CONTRACT = "baby.graphics.material_checkpoint.v1";
export const GRAPHICS_MATERIAL_CONTROLS_CONTRACT = "baby.graphics.material_controls.v1";

export const MAX_MATERIAL_DIM = 40;
export const MIN_MATERIAL_DIM = 4;
export const MAX_MATERIAL_CELLS = 1024;
export const MAX_MATERIAL_HISTORY_FRAMES = 4;
export const MAX_MATERIAL_GESTURES = 32;
export const MAX_MATERIAL_JSON_CHARS = 4_000_000;
export const MATERIAL_DENSITY_MAX = 2;
export const MATERIAL_HEAT_MAX = 2;
export const MATERIAL_FLOW_MAX = 4;
export const MATERIAL_SAMPLE_BUDGET = 400;

const FLOW_DIR_X = Math.cos((25 * Math.PI) / 180);
const FLOW_DIR_Y = Math.sin((25 * Math.PI) / 180);

const MATERIAL_STYLES = Object.freeze({
  laminar: Object.freeze({ bg: "#041f26", deep: "#06343a", mid: "#2bc7b5", glow: "#eff7e6" }),
  plume: Object.freeze({ bg: "#130f2b", deep: "#251744", mid: "#d24b8a", glow: "#ffd27a" }),
  caustic: Object.freeze({ bg: "#051a2d", deep: "#082c45", mid: "#64e0ff", glow: "#e7ffb0" }),
} as const);
export type MaterialStyle = keyof typeof MATERIAL_STYLES;

export interface MaterialControlDescriptor {
  readonly contract: typeof GRAPHICS_MATERIAL_CONTROLS_CONTRACT;
  readonly name: string;
  readonly field: string;
  readonly label: string;
  readonly unit: "normalized";
  readonly min: 0;
  readonly max: 1;
  readonly defaultValue: number;
  readonly outputMin: number;
  readonly outputMax: number;
  readonly outputUnit: string;
  readonly description: string;
}

export const MATERIAL_CONTROL_DESCRIPTORS: readonly MaterialControlDescriptor[] = Object.freeze([
  Object.freeze({
    contract: GRAPHICS_MATERIAL_CONTROLS_CONTRACT,
    name: "Heat", field: "heat", label: "Heat / buoyancy",
    unit: "normalized", min: 0, max: 1, defaultValue: 0.35,
    outputMin: 0, outputMax: 1.2, outputUnit: "cells/step^2",
    description: "Upward buoyancy acceleration gain: flowY -= (heat * 1.2) * (heatField * 0.5); heatField is clamped [0,2]. Higher values lift warm pigment.",
  }),
  Object.freeze({
    contract: GRAPHICS_MATERIAL_CONTROLS_CONTRACT,
    name: "Viscosity", field: "viscosity", label: "Viscosity / damping",
    unit: "normalized", min: 0, max: 1, defaultValue: 0.45,
    outputMin: 0.02, outputMax: 0.26, outputUnit: "damping/step",
    description: "Velocity damping per step: factor = 1 - (0.02 + 0.24 * viscosity); higher viscosity calms flow and softens gestures.",
  }),
  Object.freeze({
    contract: GRAPHICS_MATERIAL_CONTROLS_CONTRACT,
    name: "Diffusion", field: "diffusion", label: "Scalar diffusion",
    unit: "normalized", min: 0, max: 1, defaultValue: 0.45,
    outputMin: 0, outputMax: 0.18, outputUnit: "5-point Laplacian coefficient/step",
    description: "Explicit 5-point diffusion coefficient alpha = diffusion * 0.18 (bounded below 2D stability limit 0.25) applied to density and heat; flow uses 0.5 * alpha.",
  }),
  Object.freeze({
    contract: GRAPHICS_MATERIAL_CONTROLS_CONTRACT,
    name: "Agitation", field: "agitation", label: "Agitation / seeded stirring",
    unit: "normalized", min: 0, max: 1, defaultValue: 0.25,
    outputMin: 0, outputMax: 1.2, outputUnit: "cells/step^2",
    description: "Smooth deterministic body force amplitude from value noise at cell scale 0.22 with seed offset step*131; no random state and no strobing.",
  }),
  Object.freeze({
    contract: GRAPHICS_MATERIAL_CONTROLS_CONTRACT,
    name: "Flow", field: "flow", label: "Uniform flow bias",
    unit: "normalized", min: 0, max: 1, defaultValue: 0.25,
    outputMin: 0, outputMax: 0.8, outputUnit: "cells/step",
    description: "Uniform advection drift vector flow * 0.8 * (cos 25deg, sin 25deg) cells/step used during semi-Lagrangian advection.",
  }),
]);

interface MaterialFieldRec {
  readonly contract: typeof GRAPHICS_MATERIAL_FIELD_CONTRACT;
  readonly version: number;
  readonly width: number;
  readonly height: number;
  readonly step: number;
  readonly seed: number;
  readonly density: readonly number[];
  readonly heat: readonly number[];
  readonly flowX: readonly number[];
  readonly flowY: readonly number[];
}

interface MaterialTrailsRec {
  readonly contract: typeof GRAPHICS_MATERIAL_TRAILS_CONTRACT;
  readonly width: number;
  readonly height: number;
  readonly values: readonly number[];
}

interface MaterialHistoryRec {
  readonly contract: typeof GRAPHICS_MATERIAL_HISTORY_CONTRACT;
  readonly width: number;
  readonly height: number;
  readonly maxFrames: number;
  readonly count: number;
  readonly frames: readonly MaterialFieldRec[];
}

interface MaterialCheckpointRec {
  readonly contract: typeof GRAPHICS_MATERIAL_CHECKPOINT_CONTRACT;
  readonly field: MaterialFieldRec;
  readonly trails: MaterialTrailsRec;
  readonly history: MaterialHistoryRec;
}

interface MaterialControlsRec {
  readonly heat: number;
  readonly viscosity: number;
  readonly diffusion: number;
  readonly agitation: number;
  readonly flow: number;
}

interface MaterialGestureRec {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly ink: number;
  readonly heat: number;
  readonly force: number;
}

function fail(code: string, message: string): never {
  throw new DataBoundaryError(code, message);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function assertDim(raw: unknown, label: string): number {
  const n = assertFinite(raw, label);
  if (!Number.isInteger(n) || n < MIN_MATERIAL_DIM || n > MAX_MATERIAL_DIM) {
    fail("INVALID_ARGUMENT", `${label} must be an integer in [${MIN_MATERIAL_DIM},${MAX_MATERIAL_DIM}], got ${n}`);
  }
  return n;
}

function assertGrid(widthRaw: unknown, heightRaw: unknown, label: string): { width: number; height: number; cells: number } {
  const width = assertDim(widthRaw, `${label}.width`);
  const height = assertDim(heightRaw, `${label}.height`);
  const cells = width * height;
  if (cells > MAX_MATERIAL_CELLS) {
    fail("SIZE_LIMIT", `${label} grid ${width}x${height} has ${cells} cells, above ${MAX_MATERIAL_CELLS}`);
  }
  return { width, height, cells };
}

function assert01(raw: unknown, label: string): number {
  const n = assertFinite(raw, label);
  if (n < 0 || n > 1) fail("INVALID_ARGUMENT", `${label} must be a finite number in [0,1], got ${n}`);
  return n;
}

function assertRange(raw: unknown, label: string, min: number, max: number): number {
  const n = assertFinite(raw, label);
  if (n < min || n > max) fail("INVALID_ARGUMENT", `${label} must be in [${min},${max}], got ${n}`);
  return n;
}

function assertNumberArray(raw: unknown, length: number, label: string, min: number, max: number): readonly number[] {
  if (!Array.isArray(raw)) fail("INVALID_ARGUMENT", `${label} must be a list of ${length} numbers`);
  if (raw.length !== length) {
    fail("INVALID_ARGUMENT", `${label} must have exactly ${length} cells, got ${raw.length}`);
  }
  const out = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    const v = raw[i];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
      fail("INVALID_ARGUMENT", `${label}[${i}] must be finite in [${min},${max}], got ${String(v)}`);
    }
    out[i] = v as number;
  }
  return Object.freeze(out);
}

function assertField(raw: unknown, label: string): MaterialFieldRec {
  if (!isRecord(raw)) fail("INVALID_ARGUMENT", `${label} must be a material field record`);
  const f = raw as Record<string, unknown>;
  if (f.contract !== GRAPHICS_MATERIAL_FIELD_CONTRACT) {
    fail("INVALID_ARGUMENT", `${label}.contract must be '${GRAPHICS_MATERIAL_FIELD_CONTRACT}'`);
  }
  if (f.version !== 1) fail("INVALID_ARGUMENT", `${label}.version must be 1`);
  const { width, height, cells } = assertGrid(f.width, f.height, label);
  const step = f.step;
  if (!Number.isSafeInteger(step) || (step as number) < 0) {
    fail("INVALID_ARGUMENT", `${label}.step must be a non-negative safe integer`);
  }
  const seed = assertSeed(f.seed, `${label}.seed`);
  const density = assertNumberArray(f.density, cells, `${label}.density`, 0, MATERIAL_DENSITY_MAX);
  const heat = assertNumberArray(f.heat, cells, `${label}.heat`, 0, MATERIAL_HEAT_MAX);
  const flowX = assertNumberArray(f.flowX, cells, `${label}.flowX`, -MATERIAL_FLOW_MAX, MATERIAL_FLOW_MAX);
  const flowY = assertNumberArray(f.flowY, cells, `${label}.flowY`, -MATERIAL_FLOW_MAX, MATERIAL_FLOW_MAX);
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_FIELD_CONTRACT,
    version: 1,
    width,
    height,
    step: step as number,
    seed,
    density,
    heat,
    flowX,
    flowY,
  });
}

function makeField(
  width: number,
  height: number,
  step: number,
  seed: number,
  density: readonly number[],
  heat: readonly number[],
  flowX: readonly number[],
  flowY: readonly number[],
): MaterialFieldRec {
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_FIELD_CONTRACT,
    version: 1,
    width,
    height,
    step,
    seed,
    density: Object.freeze(density.slice()),
    heat: Object.freeze(heat.slice()),
    flowX: Object.freeze(flowX.slice()),
    flowY: Object.freeze(flowY.slice()),
  });
}

function assertTrails(raw: unknown, label: string): MaterialTrailsRec {
  if (!isRecord(raw)) fail("INVALID_ARGUMENT", `${label} must be a material trails record`);
  const t = raw as Record<string, unknown>;
  if (t.contract !== GRAPHICS_MATERIAL_TRAILS_CONTRACT) {
    fail("INVALID_ARGUMENT", `${label}.contract must be '${GRAPHICS_MATERIAL_TRAILS_CONTRACT}'`);
  }
  const { width, height, cells } = assertGrid(t.width, t.height, label);
  const values = assertNumberArray(t.values, cells, `${label}.values`, 0, MATERIAL_DENSITY_MAX);
  return Object.freeze({ contract: GRAPHICS_MATERIAL_TRAILS_CONTRACT, width, height, values });
}

function assertHistory(raw: unknown, label: string): MaterialHistoryRec {
  if (!isRecord(raw)) fail("INVALID_ARGUMENT", `${label} must be a material history record`);
  const h = raw as Record<string, unknown>;
  if (h.contract !== GRAPHICS_MATERIAL_HISTORY_CONTRACT) {
    fail("INVALID_ARGUMENT", `${label}.contract must be '${GRAPHICS_MATERIAL_HISTORY_CONTRACT}'`);
  }
  const { width, height } = assertGrid(h.width, h.height, label);
  const maxFrames = h.maxFrames;
  if (!Number.isInteger(maxFrames) || (maxFrames as number) < 1 || (maxFrames as number) > MAX_MATERIAL_HISTORY_FRAMES) {
    fail("INVALID_ARGUMENT", `${label}.maxFrames must be an integer in [1,${MAX_MATERIAL_HISTORY_FRAMES}]`);
  }
  const count = h.count;
  if (!Number.isSafeInteger(count) || (count as number) < 0) {
    fail("INVALID_ARGUMENT", `${label}.count must be a non-negative safe integer`);
  }
  if (!Array.isArray(h.frames)) fail("INVALID_ARGUMENT", `${label}.frames must be a list of field records`);
  if (h.frames.length > (maxFrames as number)) {
    fail("INVALID_ARGUMENT", `${label}.frames exceeds its maxFrames ${String(maxFrames)}`);
  }
  for (let i = 0; i < h.frames.length; i++) {
    if (!(i in h.frames)) fail("INVALID_ARGUMENT", `${label}.frames[${i}] must not be a sparse hole; history frames must be dense`);
  }
  const frames = h.frames.map((frame, i) => {
    const field = assertField(frame, `${label}.frames[${i}]`);
    if (field.width !== width || field.height !== height) {
      fail("INVALID_ARGUMENT", `${label}.frames[${i}] dimensions must match history ${width}x${height}`);
    }
    return field;
  });
  if ((count as number) < frames.length) {
    fail("INVALID_ARGUMENT", `${label}.count must be >= frames.length (${frames.length}) for monotonic total pushes, got ${String(count)}`);
  }
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_HISTORY_CONTRACT,
    width,
    height,
    maxFrames: maxFrames as number,
    count: count as number,
    frames: Object.freeze(frames),
  });
}

function assertCheckpoint(raw: unknown, label: string): MaterialCheckpointRec {
  if (!isRecord(raw)) fail("INVALID_ARGUMENT", `${label} must be a material checkpoint record`);
  const c = raw as Record<string, unknown>;
  if (c.contract !== GRAPHICS_MATERIAL_CHECKPOINT_CONTRACT) {
    fail("INVALID_ARGUMENT", `${label}.contract must be '${GRAPHICS_MATERIAL_CHECKPOINT_CONTRACT}'`);
  }
  const field = assertField(c.field, `${label}.field`);
  const trails = assertTrails(c.trails, `${label}.trails`);
  const history = assertHistory(c.history, `${label}.history`);
  if (trails.width !== field.width || trails.height !== field.height || history.width !== field.width || history.height !== field.height) {
    fail("INVALID_ARGUMENT", `${label}: field, trails and history must share the same grid dimensions`);
  }
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_CHECKPOINT_CONTRACT,
    field,
    trails,
    history,
  });
}

function parseControls(raw: unknown, label: string): MaterialControlsRec {
  if (!isRecord(raw)) fail("INVALID_ARGUMENT", `${label} must be a record {heat,viscosity,diffusion,agitation,flow}`);
  const obj = raw as Record<string, unknown>;
  return Object.freeze({
    heat: assert01(obj.heat, `${label}.heat`),
    viscosity: assert01(obj.viscosity, `${label}.viscosity`),
    diffusion: assert01(obj.diffusion, `${label}.diffusion`),
    agitation: assert01(obj.agitation, `${label}.agitation`),
    flow: assert01(obj.flow, `${label}.flow`),
  });
}

function parseGestures(raw: unknown, label: string): readonly MaterialGestureRec[] {
  if (!Array.isArray(raw)) fail("INVALID_ARGUMENT", `${label} must be a list of gesture records`);
  if (raw.length > MAX_MATERIAL_GESTURES) {
    fail("SIZE_LIMIT", `${label} exceeds ${MAX_MATERIAL_GESTURES} gestures`);
  }
  for (let i = 0; i < raw.length; i++) {
    if (!(i in raw)) fail("INVALID_ARGUMENT", `${label}[${i}] must not be a sparse hole; gestures must be dense records`);
  }
  return Object.freeze(raw.map((entry, i) => {
    if (!isRecord(entry)) fail("INVALID_ARGUMENT", `${label}[${i}] must be a gesture record`);
    const g = entry as Record<string, unknown>;
    return Object.freeze({
      x: assert01(g.x, `${label}[${i}].x`),
      y: assert01(g.y, `${label}[${i}].y`),
      radius: assertRange(g.radius, `${label}[${i}].radius`, 0.01, 0.5),
      ink: assert01(g.ink, `${label}[${i}].ink`),
      heat: assert01(g.heat, `${label}[${i}].heat`),
      force: assert01(g.force, `${label}[${i}].force`),
    });
  }));
}

function parseStyle(raw: unknown, label: string): MaterialStyle {
  // Explicit own-enum check: inherited object names (constructor, toString, __proto__) must fail closed.
  if (raw !== "laminar" && raw !== "plume" && raw !== "caustic") {
    fail("INVALID_ARGUMENT", `${label} must be one of laminar, plume, caustic`);
  }
  return raw;
}

function parseSceneDims(widthRaw: unknown, heightRaw: unknown): { width: number; height: number } {
  const width = assertFinite(widthRaw, "gfx.material_render.width");
  const height = assertFinite(heightRaw, "gfx.material_render.height");
  if (width <= 0 || width > 100000) fail("INVALID_ARGUMENT", `gfx.material_render.width must be in (0,100000], got ${width}`);
  if (height <= 0 || height > 100000) fail("INVALID_ARGUMENT", `gfx.material_render.height must be in (0,100000], got ${height}`);
  return { width, height };
}

function sampleStride(width: number, height: number): number {
  let stride = Math.max(1, Math.ceil(Math.sqrt((width * height) / MATERIAL_SAMPLE_BUDGET)));
  while (Math.ceil(width / stride) * Math.ceil(height / stride) > MATERIAL_SAMPLE_BUDGET) stride++;
  return stride;
}

export function materialFieldCreate(
  widthRaw: unknown,
  heightRaw: unknown,
  seedRaw: unknown,
  heatRaw: unknown,
): MaterialFieldRec {
  const label = "gfx.material_field_create";
  const { width, height, cells } = assertGrid(widthRaw, heightRaw, label);
  const seed = assertSeed(seedRaw, `${label}.seed`);
  const heatInput = assert01(heatRaw, `${label}.heat`);
  const density = new Array<number>(cells).fill(0);
  const heat = new Array<number>(cells).fill(0);
  const flowX = new Array<number>(cells).fill(0);
  const flowY = new Array<number>(cells).fill(0);
  // Three seeded soft pigment pools; deterministic centres/radii/weights.
  const pools = [0, 1, 2].map((n) => ({
    cx: hash2(n, 11, seed) * (width - 1),
    cy: hash2(n, 17, seed) * (height - 1),
    sigma: Math.max(0.8, Math.min(width, height) * (0.18 + hash2(n, 23, seed) * 0.16)),
    weight: 0.65 + hash2(n, 29, seed) * 0.55,
  }));
  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      const i = gy * width + gx;
      let d = 0;
      let swirlX = 0;
      let swirlY = 0;
      for (const pool of pools) {
        const dx = gx - pool.cx;
        const dy = gy - pool.cy;
        const f = Math.exp(-(dx * dx + dy * dy) / (2 * pool.sigma * pool.sigma));
        d += pool.weight * f;
        const r = Math.hypot(dx, dy) + 1e-6;
        const s = 0.18 * f;
        swirlX += (-dy / r) * s;
        swirlY += (dx / r) * s;
      }
      density[i] = Math.min(MATERIAL_DENSITY_MAX, d);
      heat[i] = Math.min(MATERIAL_HEAT_MAX, d * heatInput * 1.5);
      flowX[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, swirlX));
      flowY[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, swirlY));
    }
  }
  return makeField(width, height, 0, seed, density, heat, flowX, flowY);
}

export function materialStep(
  fieldRaw: unknown,
  controlsRaw: unknown,
  gesturesRaw: unknown,
): MaterialFieldRec {
  const label = "gfx.material_step";
  const field = assertField(fieldRaw, `${label}.field`);
  const controls = parseControls(controlsRaw, `${label}.controls`);
  const gestures = parseGestures(gesturesRaw, `${label}.gestures`);
  const { width, height } = field;
  const cells = width * height;
  const density = field.density.slice();
  const heat = field.heat.slice();
  const flowX = field.flowX.slice();
  const flowY = field.flowY.slice();

  // 1) Gesture source injection (Gaussian brush + tangential force).
  for (const g of gestures) {
    const cx = g.x * (width - 1);
    const cy = g.y * (height - 1);
    const sigma = Math.max(0.8, g.radius * Math.min(width, height));
    const reach = Math.ceil(sigma * 3);
    const x0 = Math.max(0, Math.floor(cx) - reach);
    const x1 = Math.min(width - 1, Math.ceil(cx) + reach);
    const y0 = Math.max(0, Math.floor(cy) - reach);
    const y1 = Math.min(height - 1, Math.ceil(cy) + reach);
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        const dx = gx - cx;
        const dy = gy - cy;
        const f = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
        if (f < 1e-4) continue;
        const i = gy * width + gx;
        density[i] = Math.min(MATERIAL_DENSITY_MAX, density[i]! + g.ink * 1.2 * f);
        heat[i] = Math.min(MATERIAL_HEAT_MAX, heat[i]! + g.heat * 0.8 * f);
        if (g.force > 0) {
          const r = Math.hypot(dx, dy) + 1e-6;
          const kick = g.force * 1.5 * f;
          flowX[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, flowX[i]! + (-dy / r) * kick));
          flowY[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, flowY[i]! + (dx / r) * kick));
        }
      }
    }
  }

  // 2) Forces: buoyancy, seeded agitation and viscosity damping.
  const heatGain = controls.heat * 1.2;
  const damping = Math.min(0.98, 0.02 + 0.24 * controls.viscosity);
  const dampingFactor = 1 - damping;
  const agitationAmp = controls.agitation * 1.2;
  const agitationSeed = field.seed + field.step * 131;
  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      const i = gy * width + gx;
      let vx = flowX[i]!;
      let vy = flowY[i]!;
      vy -= heatGain * (heat[i]! * 0.5);
      if (agitationAmp > 0) {
        vx += (valueNoise2(gx * 0.22, gy * 0.22, agitationSeed) - 0.5) * 2 * agitationAmp;
        vy += (valueNoise2(gx * 0.22, gy * 0.22, agitationSeed + 7919) - 0.5) * 2 * agitationAmp;
      }
      vx *= dampingFactor;
      vy *= dampingFactor;
      flowX[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, vx));
      flowY[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, vy));
    }
  }

  // 3) Semi-Lagrangian advection of density/heat with velocity + uniform flow bias.
  const driftX = controls.flow * 0.8 * FLOW_DIR_X;
  const driftY = controls.flow * 0.8 * FLOW_DIR_Y;
  const advDensity = new Array<number>(cells).fill(0);
  const advHeat = new Array<number>(cells).fill(0);
  const sample = (arr: readonly number[], fx: number, fy: number): number => {
    const cx = Math.max(0, Math.min(width - 1, fx));
    const cy = Math.max(0, Math.min(height - 1, fy));
    const x0 = Math.floor(cx), y0 = Math.floor(cy);
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const tx = cx - x0, ty = cy - y0;
    const a = arr[y0 * width + x0]! * (1 - tx) + arr[y0 * width + x1]! * tx;
    const b = arr[y1 * width + x0]! * (1 - tx) + arr[y1 * width + x1]! * tx;
    return a * (1 - ty) + b * ty;
  };
  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      const i = gy * width + gx;
      const sx = gx - (flowX[i]! + driftX);
      const sy = gy - (flowY[i]! + driftY);
      advDensity[i] = sample(density, sx, sy);
      advHeat[i] = Math.min(MATERIAL_HEAT_MAX, sample(heat, sx, sy) * 0.995);
    }
  }

  // 4) Explicit 5-point diffusion (coefficient bounded <= 0.18 < 0.25 stability limit).
  const alpha = controls.diffusion * 0.18;
  const nextDensity = new Array<number>(cells);
  const nextHeat = new Array<number>(cells);
  const nextFlowX = new Array<number>(cells);
  const nextFlowY = new Array<number>(cells);
  const lap = (arr: readonly number[], gx: number, gy: number): number => {
    const c = arr[gy * width + gx]!;
    const l = arr[gy * width + Math.max(0, gx - 1)]!;
    const r = arr[gy * width + Math.min(width - 1, gx + 1)]!;
    const u = arr[Math.max(0, gy - 1) * width + gx]!;
    const d = arr[Math.min(height - 1, gy + 1) * width + gx]!;
    return l + r + u + d - 4 * c;
  };
  const flowAlpha = alpha * 0.5;
  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      const i = gy * width + gx;
      nextDensity[i] = Math.min(MATERIAL_DENSITY_MAX, Math.max(0, advDensity[i]! * 0.999 + alpha * lap(advDensity, gx, gy)));
      nextHeat[i] = Math.min(MATERIAL_HEAT_MAX, Math.max(0, advHeat[i]! + alpha * lap(advHeat, gx, gy)));
      nextFlowX[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, flowX[i]! + flowAlpha * lap(flowX, gx, gy)));
      nextFlowY[i] = Math.max(-MATERIAL_FLOW_MAX, Math.min(MATERIAL_FLOW_MAX, flowY[i]! + flowAlpha * lap(flowY, gx, gy)));
    }
  }
  const nextStep = field.step + 1;
  if (!Number.isSafeInteger(nextStep)) fail("SIZE_LIMIT", `${label}.step exceeded safe integer range`);
  return makeField(width, height, nextStep, field.seed, nextDensity, nextHeat, nextFlowX, nextFlowY);
}

export function materialTrailsCreate(fieldRaw: unknown): MaterialTrailsRec {
  const label = "gfx.material_trails_create";
  const field = assertField(fieldRaw, `${label}.field`);
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_TRAILS_CONTRACT,
    width: field.width,
    height: field.height,
    values: Object.freeze(new Array<number>(field.width * field.height).fill(0)),
  });
}

export function materialTrailsStep(trailsRaw: unknown, fieldRaw: unknown, persistenceRaw: unknown): MaterialTrailsRec {
  const label = "gfx.material_trails_step";
  const trails = assertTrails(trailsRaw, `${label}.trails`);
  const field = assertField(fieldRaw, `${label}.field`);
  if (trails.width !== field.width || trails.height !== field.height) {
    fail("INVALID_ARGUMENT", `${label}.field dimensions must match trails ${trails.width}x${trails.height}`);
  }
  const persistence = assertFinite(persistenceRaw, `${label}.persistence`);
  if (persistence < 0 || persistence > 0.99) {
    fail("INVALID_ARGUMENT", `${label}.persistence must be in [0,0.99], got ${persistence}`);
  }
  const alpha = 1 - persistence;
  const cells = trails.width * trails.height;
  const next = new Array<number>(cells);
  for (let i = 0; i < cells; i++) {
    // Reuse Maths one-pole filter semantics: alpha*density + (1-alpha)*previous.
    const smoothed = expSmooth([trails.values[i]!, field.density[i]!], alpha)[1]!;
    next[i] = Math.min(MATERIAL_DENSITY_MAX, Math.max(0, smoothed));
  }
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_TRAILS_CONTRACT,
    width: trails.width,
    height: trails.height,
    values: Object.freeze(next),
  });
}

export function materialTrailsReset(trailsRaw: unknown): MaterialTrailsRec {
  const label = "gfx.material_trails_reset";
  const trails = assertTrails(trailsRaw, `${label}.trails`);
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_TRAILS_CONTRACT,
    width: trails.width,
    height: trails.height,
    values: Object.freeze(new Array<number>(trails.width * trails.height).fill(0)),
  });
}

export function materialHistoryCreate(fieldRaw: unknown, maxFramesRaw: unknown): MaterialHistoryRec {
  const label = "gfx.material_history_create";
  const field = assertField(fieldRaw, `${label}.field`);
  const maxFrames = assertFinite(maxFramesRaw, `${label}.maxFrames`);
  if (!Number.isInteger(maxFrames) || maxFrames < 1 || maxFrames > MAX_MATERIAL_HISTORY_FRAMES) {
    fail("INVALID_ARGUMENT", `${label}.maxFrames must be an integer in [1,${MAX_MATERIAL_HISTORY_FRAMES}], got ${maxFrames}`);
  }
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_HISTORY_CONTRACT,
    width: field.width,
    height: field.height,
    maxFrames,
    count: 0,
    frames: Object.freeze([]),
  });
}

export function materialHistoryPush(historyRaw: unknown, fieldRaw: unknown): MaterialHistoryRec {
  const label = "gfx.material_history_push";
  const history = assertHistory(historyRaw, `${label}.history`);
  const field = assertField(fieldRaw, `${label}.field`);
  if (field.width !== history.width || field.height !== history.height) {
    fail("INVALID_ARGUMENT", `${label}.field dimensions must match history ${history.width}x${history.height}`);
  }
  if (history.count >= Number.MAX_SAFE_INTEGER) fail("SIZE_LIMIT", `${label}.history count exhausted safe integer range`);
  const frames = history.frames.concat([field]);
  while (frames.length > history.maxFrames) frames.shift();
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_HISTORY_CONTRACT,
    width: history.width,
    height: history.height,
    maxFrames: history.maxFrames,
    count: history.count + 1,
    frames: Object.freeze(frames),
  });
}

export function materialHistoryReset(historyRaw: unknown): MaterialHistoryRec {
  const label = "gfx.material_history_reset";
  const history = assertHistory(historyRaw, `${label}.history`);
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_HISTORY_CONTRACT,
    width: history.width,
    height: history.height,
    maxFrames: history.maxFrames,
    count: 0,
    frames: Object.freeze([]),
  });
}

export function materialControls(): readonly MaterialControlDescriptor[] {
  return MATERIAL_CONTROL_DESCRIPTORS;
}

function mixHex(a: string, b: string, tRaw: number): string {
  const t = clamp01(tRaw);
  const la = rgbToOklab(hexToRgb(a));
  const lb = rgbToOklab(hexToRgb(b));
  const rgb = oklabToRgb({
    L: la.L + (lb.L - la.L) * t,
    a: la.a + (lb.a - la.a) * t,
    b: la.b + (lb.b - la.b) * t,
  });
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

function paletteTone(style: MaterialStyle, energyRaw: number): string {
  const pal = MATERIAL_STYLES[style];
  const e = clamp01(energyRaw);
  return e < 0.5
    ? mixHex(pal.deep, pal.mid, e * 2)
    : mixHex(pal.mid, pal.glow, (e - 0.5) * 2);
}

export function materialLiquidLight(
  fieldRaw: unknown,
  styleRaw: unknown,
  widthRaw: unknown,
  heightRaw: unknown,
): SimonValue {
  const field = assertField(fieldRaw, "gfx.material_liquid_light.field");
  const style = parseStyle(styleRaw, "gfx.material_liquid_light.style");
  const { width, height } = parseSceneDims(widthRaw, heightRaw);
  const stride = sampleStride(field.width, field.height);
  const cellW = width / field.width;
  const cellH = height / field.height;
  const elements: unknown[] = [];
  for (let gy = 0; gy < field.height; gy += stride) {
    for (let gx = 0; gx < field.width; gx += stride) {
      const i = gy * field.width + gx;
      const energy = clamp01(
        (field.density[i]! / MATERIAL_DENSITY_MAX) * 0.65 +
        (field.heat[i]! / MATERIAL_HEAT_MAX) * 0.25 +
        Math.min(1, Math.hypot(field.flowX[i]!, field.flowY[i]!) / MATERIAL_FLOW_MAX) * 0.10,
      );
      const r = Math.max(0.5, Math.min(cellW, cellH) * 0.55 * (0.45 + energy * 0.9));
      elements.push(mkEl({
        shape: "circle",
        cx: (gx + 0.5) * cellW,
        cy: (gy + 0.5) * cellH,
        r,
        fill: paletteTone(style, energy),
        stroke: "none",
        opacity: 0.08 + 0.78 * energy,
      }));
    }
  }
  return mkScene(MATERIAL_STYLES[style].bg, elements);
}

export function materialTrailsScene(
  trailsRaw: unknown,
  fieldRaw: unknown,
  styleRaw: unknown,
  widthRaw: unknown,
  heightRaw: unknown,
): SimonValue {
  const trails = assertTrails(trailsRaw, "gfx.material_trails_scene.trails");
  const field = assertField(fieldRaw, "gfx.material_trails_scene.field");
  if (trails.width !== field.width || trails.height !== field.height) {
    fail("INVALID_ARGUMENT", "gfx.material_trails_scene.field dimensions must match trails");
  }
  const style = parseStyle(styleRaw, "gfx.material_trails_scene.style");
  const { width, height } = parseSceneDims(widthRaw, heightRaw);
  const stride = sampleStride(field.width, field.height);
  const cellW = width / field.width;
  const cellH = height / field.height;
  const elements: unknown[] = [];
  for (let gy = 0; gy < field.height; gy += stride) {
    for (let gx = 0; gx < field.width; gx += stride) {
      const i = gy * field.width + gx;
      const energy = clamp01(trails.values[i]! / MATERIAL_DENSITY_MAX);
      if (energy < 0.01) continue;
      elements.push(mkEl({
        shape: "circle",
        cx: (gx + 0.5) * cellW,
        cy: (gy + 0.5) * cellH,
        r: Math.max(0.5, Math.min(cellW, cellH) * 1.05 * (0.5 + energy * 0.8)),
        fill: mixHex(MATERIAL_STYLES[style].deep, MATERIAL_STYLES[style].glow, energy),
        stroke: "none",
        opacity: 0.04 + 0.34 * energy,
      }));
    }
  }
  return mkScene("none", elements);
}

export function materialCheckpointCreate(fieldRaw: unknown, trailsRaw: unknown, historyRaw: unknown): MaterialCheckpointRec {
  const label = "gfx.material_checkpoint_create";
  const field = assertField(fieldRaw, `${label}.field`);
  const trails = assertTrails(trailsRaw, `${label}.trails`);
  const history = assertHistory(historyRaw, `${label}.history`);
  if (trails.width !== field.width || trails.height !== field.height || history.width !== field.width || history.height !== field.height) {
    fail("INVALID_ARGUMENT", `${label}: field, trails and history must share the same grid dimensions`);
  }
  return Object.freeze({
    contract: GRAPHICS_MATERIAL_CHECKPOINT_CONTRACT,
    field,
    trails,
    history,
  });
}

export function materialCheckpointExport(checkpointRaw: unknown): string {
  return JSON.stringify(assertCheckpoint(checkpointRaw, "gfx.material_checkpoint_export.checkpoint"));
}

export function materialCheckpointImport(jsonRaw: unknown): SimonValue {
  const label = "gfx.material_checkpoint_import";
  if (typeof jsonRaw !== "string") fail("INVALID_ARGUMENT", `${label}.json must be text`);
  if (jsonRaw.length === 0 || jsonRaw.length > MAX_MATERIAL_JSON_CHARS) {
    fail("SIZE_LIMIT", `${label}.json must contain 1..${MAX_MATERIAL_JSON_CHARS} characters`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonRaw);
  } catch (error) {
    fail("INVALID_JSON", `${label}.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return assertCheckpoint(parsed, `${label}.state`) as unknown as SimonValue;
}

const TYPE_MATERIAL_FIELD = typeRecord({
  contract: TYPE_TEXT,
  version: TYPE_NUM,
  width: TYPE_NUM,
  height: TYPE_NUM,
  step: TYPE_NUM,
  seed: TYPE_NUM,
  density: typeList(TYPE_NUM),
  heat: typeList(TYPE_NUM),
  flowX: typeList(TYPE_NUM),
  flowY: typeList(TYPE_NUM),
});
const TYPE_MATERIAL_TRAILS = typeRecord({
  contract: TYPE_TEXT,
  width: TYPE_NUM,
  height: TYPE_NUM,
  values: typeList(TYPE_NUM),
});
const TYPE_MATERIAL_HISTORY = typeRecord({
  contract: TYPE_TEXT,
  width: TYPE_NUM,
  height: TYPE_NUM,
  maxFrames: TYPE_NUM,
  count: TYPE_NUM,
  frames: typeList(TYPE_MATERIAL_FIELD),
});
const TYPE_MATERIAL_CONTROLS = typeRecord({
  heat: TYPE_NUM,
  viscosity: TYPE_NUM,
  diffusion: TYPE_NUM,
  agitation: TYPE_NUM,
  flow: TYPE_NUM,
});
const TYPE_MATERIAL_GESTURE = typeRecord({
  x: TYPE_NUM,
  y: TYPE_NUM,
  radius: TYPE_NUM,
  ink: TYPE_NUM,
  heat: TYPE_NUM,
  force: TYPE_NUM,
});
const TYPE_MATERIAL_CONTROL_DESCRIPTOR = typeRecord({
  contract: TYPE_TEXT,
  name: TYPE_TEXT,
  field: TYPE_TEXT,
  label: TYPE_TEXT,
  unit: TYPE_TEXT,
  min: TYPE_NUM,
  max: TYPE_NUM,
  defaultValue: TYPE_NUM,
  outputMin: TYPE_NUM,
  outputMax: TYPE_NUM,
  outputUnit: TYPE_TEXT,
  description: TYPE_TEXT,
});
const TYPE_MATERIAL_CHECKPOINT = typeRecord({
  contract: TYPE_TEXT,
  field: TYPE_MATERIAL_FIELD,
  trails: TYPE_MATERIAL_TRAILS,
  history: TYPE_MATERIAL_HISTORY,
});

function meterMaterialWork(name: string, result: unknown, ctx: PureFnContext): void {
  if (!ctx || typeof ctx.burnFuel !== "function" || typeof ctx.alloc !== "function") return;
  let fuel = 1;
  let alloc = 1;
  if (Array.isArray(result)) {
    fuel = 1 + result.length;
    alloc = 1 + result.length;
  } else if (isRecord(result)) {
    const r = result as Record<string, unknown>;
    if (Array.isArray(r.density)) {
      const cells = r.density.length;
      const factor = name === "gfx.material_step" ? 6 : 3;
      fuel = 2 + cells * factor;
      alloc = 4 + cells * 4;
    } else if (Array.isArray(r.values)) {
      const cells = r.values.length;
      const factor = name === "gfx.material_trails_step" ? 3 : 1;
      fuel = 2 + cells * factor;
      alloc = 2 + cells;
    } else if (Array.isArray(r.frames) && typeof r.maxFrames === "number") {
      const cells = (r.width as number) * (r.height as number);
      const frames = r.frames.length;
      fuel = 2 + cells * 4 * (1 + frames);
      alloc = 2 + cells * 4 + frames;
    } else if (Array.isArray(r.elements)) {
      const n = r.elements.length;
      fuel = 2 + n;
      alloc = 1 + n;
    } else if (isRecord(r.field) && isRecord(r.trails) && isRecord(r.history)) {
      const f = r.field;
      const cells = (f.width as number) * (f.height as number);
      const history = r.history as Record<string, unknown>;
      const frames = Array.isArray(history.frames) ? history.frames.length : 0;
      fuel = 3 + cells * 4 * (2 + frames);
      alloc = 2 + cells * 4 + frames;
    }
  } else if (typeof result === "string") {
    fuel = 2 + Math.ceil(result.length / 64);
    alloc = 1 + Math.ceil(result.length / 1024);
  }
  ctx.burnFuel(Math.max(1, Math.ceil(fuel)));
  ctx.alloc(Math.max(0, Math.ceil(alloc)));
}

function meterMaterialFn(fn: PureFnContract): PureFnContract {
  return Object.freeze({
    ...fn,
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const result = fn.impl(args, ctx);
      meterMaterialWork(fn.name, result, ctx);
      return result;
    },
  });
}

const RAW_MATERIAL_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.material_controls",
    library: "baby.graphics",
    version: "1",
    params: [],
    returnType: typeList(TYPE_MATERIAL_CONTROL_DESCRIPTOR),
    summary:
      "Machine-readable semantic control definitions for the material field: Heat, Viscosity, Diffusion, Agitation and Flow with normalized ranges, defaults and actual output mappings/units",
    impl: (): SimonValue => materialControls() as unknown as SimonValue,
  },
  {
    name: "gfx.material_field_create",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
      { name: "heat", type: TYPE_NUM },
    ],
    returnType: TYPE_MATERIAL_FIELD,
    summary:
      "Create a deterministic bounded 2D material field (density, heat, flow) with seeded soft pigment pools; grid dims 4..40 and <=1024 cells",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialFieldCreate(args[0], args[1], args[2], args[3]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_step",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "field", type: TYPE_MATERIAL_FIELD },
      { name: "controls", type: TYPE_MATERIAL_CONTROLS },
      { name: "gestures", type: typeList(TYPE_MATERIAL_GESTURE) },
    ],
    returnType: TYPE_MATERIAL_FIELD,
    summary:
      "One bounded material step: gesture injection, buoyancy/agitation/viscosity, semi-Lagrangian advection with uniform flow bias and explicit 5-point diffusion; deterministic explicit state with elapsed step counter",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialStep(args[0], args[1], args[2]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_liquid_light",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "field", type: TYPE_MATERIAL_FIELD },
      { name: "style", type: TYPE_TEXT },
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Silent liquid-light recipe: render a material field as <=400 editable luminous circles in one of three OKLab palettes (laminar, plume, caustic); smooth opacity, no strobe defaults",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialLiquidLight(args[0], args[1], args[2], args[3]),
  },
  {
    name: "gfx.material_trails_create",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "field", type: TYPE_MATERIAL_FIELD }],
    returnType: TYPE_MATERIAL_TRAILS,
    summary:
      "Create zeroed persistent-trail state matching a material field grid for feedback/decay composition",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialTrailsCreate(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_trails_step",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "trails", type: TYPE_MATERIAL_TRAILS },
      { name: "field", type: TYPE_MATERIAL_FIELD },
      { name: "persistence", type: TYPE_NUM },
    ],
    returnType: TYPE_MATERIAL_TRAILS,
    summary:
      "Advance persistent trails one frame with one-pole decay (Maths expSmooth semantics): persistence in [0,0.99], bounded and deterministic",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialTrailsStep(args[0], args[1], args[2]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_trails_reset",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "trails", type: TYPE_MATERIAL_TRAILS }],
    returnType: TYPE_MATERIAL_TRAILS,
    summary: "Clear persistent trails to zero on the same bounded grid (explicit reset)",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialTrailsReset(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_history_create",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "field", type: TYPE_MATERIAL_FIELD },
      { name: "maxFrames", type: TYPE_NUM },
    ],
    returnType: TYPE_MATERIAL_HISTORY,
    summary:
      "Create empty bounded material-frame history for a field grid; maxFrames integer 1..4",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialHistoryCreate(args[0], args[1]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_history_push",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "history", type: TYPE_MATERIAL_HISTORY },
      { name: "field", type: TYPE_MATERIAL_FIELD },
    ],
    returnType: TYPE_MATERIAL_HISTORY,
    summary:
      "Push a field snapshot into bounded history (oldest evicted above maxFrames) with monotonic total count; pure and deterministic",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialHistoryPush(args[0], args[1]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_history_reset",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "history", type: TYPE_MATERIAL_HISTORY }],
    returnType: TYPE_MATERIAL_HISTORY,
    summary: "Clear material history frames and count while keeping grid dimensions and maxFrames",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialHistoryReset(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_trails_scene",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "trails", type: TYPE_MATERIAL_TRAILS },
      { name: "field", type: TYPE_MATERIAL_FIELD },
      { name: "style", type: TYPE_TEXT },
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Render persistent trails as a transparent editable layer (<=400 circles) for compositing with liquid-light scenes via gfx.svg_composite/scene_opacity",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialTrailsScene(args[0], args[1], args[2], args[3], args[4]),
  },
  {
    name: "gfx.material_checkpoint_create",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "field", type: TYPE_MATERIAL_FIELD },
      { name: "trails", type: TYPE_MATERIAL_TRAILS },
      { name: "history", type: TYPE_MATERIAL_HISTORY },
    ],
    returnType: TYPE_MATERIAL_CHECKPOINT,
    summary:
      "Bundle field, trails and history on the same grid into one explicit deterministic checkpoint state record",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialCheckpointCreate(args[0], args[1], args[2]) as unknown as SimonValue,
  },
  {
    name: "gfx.material_checkpoint_export",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "checkpoint", type: TYPE_MATERIAL_CHECKPOINT }],
    returnType: TYPE_TEXT,
    summary: "Deterministic canonical JSON checkpoint export for bundled material field, trails and history state",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialCheckpointExport(args[0]),
  },
  {
    name: "gfx.material_checkpoint_import",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "json", type: TYPE_TEXT }],
    returnType: TYPE_MATERIAL_CHECKPOINT,
    summary:
      "Validate and restore a bundled material checkpoint from JSON text; rejects malformed, non-finite, oversize or out-of-range state deterministically",
    impl: (args: readonly SimonValue[]): SimonValue =>
      materialCheckpointImport(args[0]),
  },
]);

export const MATERIAL_FUNCTIONS: readonly PureFnContract[] = Object.freeze(
  RAW_MATERIAL_FUNCTIONS.map(meterMaterialFn),
);
