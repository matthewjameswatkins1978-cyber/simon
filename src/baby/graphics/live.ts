/*
 * Simon Baby Graphics — live typed named parameter bindings
 * (SIMON-02-GRAPHICS-FINAL, Wave 1).
 *
 * Connect owns the clock, transport, capture and ParamRegistry. Graphics owns
 * the visible result: a stateless, pure, per-frame binding from typed named
 * normalized parameters (Connect ParamSpec v1 ids) onto editable scene fields.
 * Static named edits stay in edit.ts (gfx.edit_element); live modulation is
 * separate and never regenerates a recipe or mutates a scene in place.
 *
 * Compatibility contract (structural, no Connect import):
 *   - `gfx.live_param_snapshot` emits Connect's `simon.connect.param-registry.v1`
 *     envelope (params only; controls empty) for a scene's bindable fields.
 *   - `gfx.live_envelope_values` validates Connect's
 *     `simon.connect.live-envelope.v1` parameter events (named target form),
 *     orders them with Connect's comparator and keeps the latest value per
 *     target.
 *   - `gfx.live_scene_apply` / `gfx.live_frame` apply those values to a copied
 *     scene and render freeze/blackout output with the existing performance
 *     surface.
 *
 * Bindable fields:
 *   graphics.element.<index>.opacity  normalized [0,1]  -> opacity [0,1]
 *   graphics.element.<index>.radius   normalized [0,1]  -> circle r [0,max]
 *                                     (max = max(1000, base radius) px)
 *
 * Clean-room MIT; zero runtime dependencies; browser + Node pure.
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
import { assertFinite, freezeRec } from "./color.js";
import { MAX_ELEMENTS, TYPE_SCENE } from "./element.js";
import { sceneBody, wrapSvg } from "./svg.js";
import {
  CONNECT_PARAM_REGISTRY_SCHEMA,
  MAX_PERFORMANCE_SVG_CHARS,
  importPerformanceControls,
  resolveVisualFrame,
} from "./performance.js";

export const GRAPHICS_LIVE_BINDINGS_CONTRACT = "baby.graphics.live_bindings.v1";
export const GRAPHICS_LIVE_FRAME_CONTRACT = "baby.graphics.live_frame.v1";
export const LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1";
/**
 * Canonical Connect live-envelope v1 admission limits (R1-F02 parity).
 * Mirrors Connect LIVE_ENVELOPE_LIMITS and Sound REALTIME_EVENT_LIMITS; kept
 * local to preserve the no-Connect-import structural adapter boundary.
 */
export const LIVE_ENVELOPE_LIMITS = Object.freeze({
  maxSourceIdLength: 128,
  maxIdLength: 128,
  maxPriorityMagnitude: 1e6,
  maxBlockFrames: 8192,
  maxStaleAfterFrames: 480000,
} as const);
export const MAX_LIVE_BINDINGS = MAX_ELEMENTS * 2;
export const MAX_LIVE_VALUES = MAX_ELEMENTS * 2;
export const MAX_LIVE_ENVELOPE_EVENTS = 4096;
export const MAX_LIVE_JSON_CHARS = 1_000_000;
const MAX_SVG_DIM = 100000;
const RADIUS_FLOOR_PX = 1000;

export type GraphicsLiveField = "radius" | "opacity";

export interface GraphicsLiveBindingTarget {
  readonly kind: "element";
  readonly index: number;
  readonly field: GraphicsLiveField;
}

export interface GraphicsLiveOutputRange {
  readonly min: number;
  readonly max: number;
  readonly unit: "normalized" | "px";
}

export interface GraphicsLiveBinding {
  readonly contract: typeof GRAPHICS_LIVE_BINDINGS_CONTRACT;
  readonly id: string;
  readonly label: string;
  readonly kind: "continuous";
  readonly unit: "normalized";
  readonly min: 0;
  readonly max: 1;
  readonly defaultValue: number;
  readonly disconnectPolicy: "safe-default";
  readonly description: string;
  readonly mode: "live";
  readonly target: GraphicsLiveBindingTarget;
  readonly outputRange: GraphicsLiveOutputRange;
  readonly baseValue: number;
  readonly staticEditOp: "gfx.edit_element";
}

/** Structurally compatible with Connect ParamSpec (simon.connect.param-registry.v1). */
export interface GraphicsLiveParamSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: "continuous";
  readonly unit: "normalized";
  readonly min: 0;
  readonly max: 1;
  readonly defaultValue: number;
  readonly disconnectPolicy: "safe-default";
  readonly description: string;
  readonly suggestedCurve: "linear";
}

export interface GraphicsLiveParamSnapshots {
  readonly schema: typeof CONNECT_PARAM_REGISTRY_SCHEMA;
  readonly params: readonly GraphicsLiveParamSpec[];
  readonly controls: readonly never[];
}

export interface GraphicsLiveParamValue {
  readonly id: string;
  readonly value: number;
}

export interface GraphicsLiveFrame {
  readonly contract: typeof GRAPHICS_LIVE_FRAME_CONTRACT;
  readonly liveScene: SimonValue;
  readonly svg: string;
  readonly heldSvg: string;
  readonly frozen: boolean;
  readonly blackoutLevel: number;
  readonly applied: readonly GraphicsLiveParamValue[];
}

interface SceneRaw {
  readonly kind: string;
  readonly background: string;
  readonly elements: readonly Record<string, unknown>[];
}

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function assertSceneRaw(raw: unknown, label: string): SceneRaw {
  const scene = raw as Partial<SceneRaw> | null | undefined;
  if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
    return fail("INVALID_ARGUMENT", `${label} must be a graphic_scene`);
  }
  if (scene.elements.length > MAX_ELEMENTS) {
    return fail("INVALID_ARGUMENT", `${label} exceeds the ${MAX_ELEMENTS} element cap`);
  }
  if (typeof scene.background !== "string" ||
      (scene.background !== "none" && !/^#[0-9a-fA-F]{6}$/.test(scene.background))) {
    return fail("INVALID_ARGUMENT", `${label}.background must be #rrggbb or "none"`);
  }
  scene.elements.forEach((el, index) => {
    if (!isRecord(el) || typeof el.shape !== "string") {
      fail("INVALID_ARGUMENT", `${label}.elements[${index}] must be a scene element record`);
    }
    const opacity = (el as Record<string, unknown>).opacity;
    if (typeof opacity !== "number" || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
      fail("INVALID_ARGUMENT", `${label}.elements[${index}].opacity must be a finite number in [0,1]`);
    }
    if ((el as Record<string, unknown>).shape === "circle") {
      const r = (el as Record<string, unknown>).r;
      if (typeof r !== "number" || !Number.isFinite(r) || r < 0 || r > MAX_SVG_DIM) {
        fail("INVALID_ARGUMENT", `${label}.elements[${index}].r must be a finite radius in [0,${MAX_SVG_DIM}]`);
      }
    }
  });
  return scene as SceneRaw;
}

function radiusCeiling(baseRadius: number): number {
  return Math.max(RADIUS_FLOOR_PX, Math.ceil(baseRadius));
}

function bindingFor(
  index: number,
  field: GraphicsLiveField,
  baseValue: number,
  outputRange: GraphicsLiveOutputRange,
): GraphicsLiveBinding {
  const max = outputRange.max;
  const defaultValue = max === outputRange.min
    ? outputRange.min
    : (baseValue - outputRange.min) / (max - outputRange.min);
  const id = `graphics.element.${index}.${field}`;
  const description = field === "radius"
    ? `Continuous live radius of scene element ${index} (circle): normalized [0,1] maps linearly to px [${outputRange.min},${outputRange.max}]. Absolute stateless per-frame binding; static field edits use gfx.edit_element.`
    : `Continuous live opacity of scene element ${index}: normalized [0,1] maps linearly to opacity [0,1]. Absolute stateless per-frame binding; static field edits use gfx.edit_element.`;
  return Object.freeze({
    contract: GRAPHICS_LIVE_BINDINGS_CONTRACT,
    id,
    label: `Element ${index} ${field}`,
    kind: "continuous" as const,
    unit: "normalized" as const,
    min: 0 as const,
    max: 1 as const,
    defaultValue: Math.max(0, Math.min(1, defaultValue)),
    disconnectPolicy: "safe-default" as const,
    description,
    mode: "live" as const,
    target: Object.freeze({ kind: "element" as const, index, field }),
    outputRange: Object.freeze({ ...outputRange }),
    baseValue,
    staticEditOp: "gfx.edit_element" as const,
  });
}

/** Machine-readable catalogue of live-bindable named parameters for one scene. */
export function liveBindings(sceneRaw: unknown, label = "gfx.live_bindings.scene"): readonly GraphicsLiveBinding[] {
  const scene = assertSceneRaw(sceneRaw, label);
  const bindings: GraphicsLiveBinding[] = [];
  scene.elements.forEach((el, index) => {
    const baseOpacity = el.opacity as number;
    bindings.push(bindingFor(index, "opacity", baseOpacity, {
      min: 0, max: 1, unit: "normalized",
    }));
    if (el.shape === "circle") {
      const baseRadius = el.r as number;
      bindings.push(bindingFor(index, "radius", baseRadius, {
        min: 0, max: radiusCeiling(baseRadius), unit: "px",
      }));
    }
  });
  if (bindings.length > MAX_LIVE_BINDINGS) {
    return fail("SIZE_LIMIT", `live bindings exceed ${MAX_LIVE_BINDINGS}`);
  }
  return Object.freeze(bindings);
}

/** Connect param-registry.v1 envelope for a scene's live named parameters. */
export function liveParamSnapshot(sceneRaw: unknown): GraphicsLiveParamSnapshots {
  const bindings = liveBindings(sceneRaw, "gfx.live_param_snapshot.scene");
  const params = bindings.map((b): GraphicsLiveParamSpec => Object.freeze({
    id: b.id,
    label: b.label,
    kind: "continuous",
    unit: "normalized",
    min: 0,
    max: 1,
    defaultValue: b.defaultValue,
    disconnectPolicy: "safe-default",
    description: b.description,
    suggestedCurve: "linear",
  }));
  return Object.freeze({
    schema: CONNECT_PARAM_REGISTRY_SCHEMA,
    params: Object.freeze(params),
    controls: Object.freeze([]) as readonly never[],
  });
}

function normalizeValues(raw: unknown, bindings: readonly GraphicsLiveBinding[], label: string): readonly GraphicsLiveParamValue[] {
  if (!Array.isArray(raw)) return fail("INVALID_ARGUMENT", `${label}.values must be a list of {id, value}`);
  if (raw.length > MAX_LIVE_VALUES) {
    return fail("SIZE_LIMIT", `${label}.values exceeds ${MAX_LIVE_VALUES} entries`);
  }
  const byId = new Map<string, GraphicsLiveBinding>();
  for (const binding of bindings) byId.set(binding.id, binding);
  const latest = new Map<string, number>();
  raw.forEach((entry, index) => {
    if (!isRecord(entry)) {
      fail("INVALID_ARGUMENT", `${label}.values[${index}] must be a record {id, value}`);
    }
    const obj = entry as Record<string, unknown>;
    const id = obj.id;
    if (typeof id !== "string" || id.length === 0 || id.length > 128) {
      fail("INVALID_ARGUMENT", `${label}.values[${index}].id must be a 1..128 character parameter id`);
    }
    const binding = byId.get(id as string);
    if (!binding) {
      fail(
        "INVALID_ARGUMENT",
        `${label}.values[${index}].id '${String(id)}' is not a live binding of this scene; call gfx.live_bindings(scene) for exact ids`,
      );
    }
    const value = obj.value;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
      fail(
        "INVALID_ARGUMENT",
        `${label}.values[${index}].value must be a finite number in [0,1] for '${String(id)}', got ${String(value)}`,
      );
    }
    // Later entries win deterministically for a repeated id.
    latest.set(id as string, value as number);
  });
  return Object.freeze([...latest.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id, value]) => Object.freeze({ id, value })));
}

function bindingMap(bindings: readonly GraphicsLiveBinding[]): ReadonlyMap<string, GraphicsLiveBinding> {
  const map = new Map<string, GraphicsLiveBinding>();
  for (const binding of bindings) map.set(binding.id, binding);
  return map;
}

function applyLiveParams(
  sceneRaw: unknown,
  valuesRaw: unknown,
  label: string,
): { readonly scene: SimonValue; readonly applied: readonly GraphicsLiveParamValue[] } {
  const scene = assertSceneRaw(sceneRaw, `${label}.scene`);
  const bindings = liveBindings(sceneRaw, `${label}.scene`);
  const byId = bindingMap(bindings);
  const applied = normalizeValues(valuesRaw, bindings, label);
  if (applied.length === 0) {
    return {
      scene: freezeRec({ kind: "scene", background: scene.background, elements: Object.freeze(scene.elements.slice()) }) as unknown as SimonValue,
      applied,
    };
  }
  const valueById = new Map(applied.map((entry) => [entry.id, entry.value]));
  const elements = scene.elements.map((el, index) => {
    const opacityValue = valueById.get(`graphics.element.${index}.opacity`);
    const radiusValue = valueById.get(`graphics.element.${index}.radius`);
    if (opacityValue === undefined && radiusValue === undefined) return el;
    let next: Record<string, unknown> = { ...el };
    if (opacityValue !== undefined) next = { ...next, opacity: opacityValue };
    if (radiusValue !== undefined) {
      const binding = byId.get(`graphics.element.${index}.radius`)!;
      const { min, max } = binding.outputRange;
      next = { ...next, r: min + radiusValue * (max - min) };
    }
    return freezeRec(next);
  });
  return {
    scene: freezeRec({ kind: "scene", background: scene.background, elements: Object.freeze(elements) }) as unknown as SimonValue,
    applied,
  };
}

/** Apply typed normalized live parameter values to a copied scene (stateless per-frame result). */
export function applyLiveScene(sceneRaw: unknown, valuesRaw: unknown): SimonValue {
  return applyLiveParams(sceneRaw, valuesRaw, "gfx.live_scene_apply").scene;
}

function parseJsonEvents(raw: unknown, label: string): unknown[] {
  if (typeof raw !== "string") return fail("INVALID_ARGUMENT", `${label} must be JSON text`);
  if (raw.length === 0 || raw.length > MAX_LIVE_JSON_CHARS) {
    return fail("SIZE_LIMIT", `${label} must contain 1..${MAX_LIVE_JSON_CHARS} characters`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return fail("INVALID_JSON", `${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!Array.isArray(parsed)) return fail("INVALID_ARGUMENT", `${label} must be a JSON array of populated envelope events`);
  if (parsed.length > MAX_LIVE_ENVELOPE_EVENTS) {
    return fail("SIZE_LIMIT", `${label} exceeds ${MAX_LIVE_ENVELOPE_EVENTS} events`);
  }
  return parsed;
}

interface EnvelopeParamEntry {
  readonly offset: number;
  readonly priority: number;
  readonly seq: number;
  readonly arrivalOrder: number | undefined;
  readonly epoch: number | undefined;
  readonly id: string;
  readonly value: number;
}

function compareEnvelopeParams(a: EnvelopeParamEntry, b: EnvelopeParamEntry): number {
  // Mirrors Connect simon.connect.live-envelope.v1 compareLiveEnvelopes.
  if (a.offset !== b.offset) return a.offset - b.offset;
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.seq !== b.seq) return a.seq - b.seq;
  if (a.arrivalOrder !== undefined && b.arrivalOrder !== undefined && a.arrivalOrder !== b.arrivalOrder) {
    return a.arrivalOrder - b.arrivalOrder;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Extract latest normalized values per named target from Connect live-envelope
 * v1 JSON (kind "parameter" with string target). Non-parameter kinds and
 * key-addressed parameter events are ignored. Deterministic Connect ordering.
 */
export function liveEnvelopeValues(eventsRaw: unknown): readonly GraphicsLiveParamValue[] {
  const label = "gfx.live_envelope_values.events";
  const events = parseJsonEvents(eventsRaw, label);
  const entries: EnvelopeParamEntry[] = [];
  let maxEpoch: number | undefined;
  let sawLegacy = false;
  events.forEach((raw, index) => {
    if (!isRecord(raw)) {
      fail("INVALID_ARGUMENT", `${label}[${index}] must be an envelope record`);
    }
    const ev = raw as Record<string, unknown>;
    if (ev.schema !== LIVE_ENVELOPE_SCHEMA) {
      fail("INVALID_ARGUMENT", `${label}[${index}].schema must be '${LIVE_ENVELOPE_SCHEMA}'`);
    }
    if (typeof ev.kind !== "string") {
      fail("INVALID_ARGUMENT", `${label}[${index}].kind must be text`);
    }
    if (ev.kind !== "parameter") return; // other valid Connect kinds are ignored
    if (ev.target === undefined) {
      if (ev.key !== undefined) return; // key-addressed parameter events are not named bindings
      fail("INVALID_ARGUMENT", `${label}[${index}].target is required for named parameter events`);
    }
    if (typeof ev.target !== "string" || ev.target.length === 0 || ev.target.length > 256) {
      fail("INVALID_ARGUMENT", `${label}[${index}].target must be a 1..256 character parameter id`);
    }
    if (ev.key !== undefined) {
      fail("INVALID_ARGUMENT", `${label}[${index}].key must be absent when target is present`);
    }
    if (typeof ev.value !== "number" || !Number.isFinite(ev.value)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].value must be finite for parameter target '${String(ev.target)}'`);
    }
    if (!Number.isSafeInteger(ev.seq) || (ev.seq as number) < 0) {
      fail("INVALID_ARGUMENT", `${label}[${index}].seq must be a non-negative safe integer`);
    }
    if (!Number.isSafeInteger(ev.onsetSample) || (ev.onsetSample as number) < 0) {
      fail("INVALID_ARGUMENT", `${label}[${index}].onsetSample must be a non-negative safe integer`);
    }
    if (!Number.isInteger(ev.channel) || (ev.channel as number) < 0 || (ev.channel as number) > 15) {
      fail("INVALID_ARGUMENT", `${label}[${index}].channel must be an integer in [0,15]`);
    }
    if (ev.offsetInBlock !== undefined &&
        (!Number.isSafeInteger(ev.offsetInBlock) || (ev.offsetInBlock as number) < 0 ||
         (ev.offsetInBlock as number) > LIVE_ENVELOPE_LIMITS.maxBlockFrames)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].offsetInBlock must be a non-negative safe integer <= ${LIVE_ENVELOPE_LIMITS.maxBlockFrames}`);
    }
    if (ev.staleAfterFrames !== undefined &&
        (!Number.isSafeInteger(ev.staleAfterFrames) || (ev.staleAfterFrames as number) < 0 ||
         (ev.staleAfterFrames as number) > LIVE_ENVELOPE_LIMITS.maxStaleAfterFrames)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].staleAfterFrames must be a non-negative safe integer <= ${LIVE_ENVELOPE_LIMITS.maxStaleAfterFrames}`);
    }
    if (ev.priority !== undefined &&
        (typeof ev.priority !== "number" || !Number.isFinite(ev.priority) ||
         Math.abs(ev.priority as number) > LIVE_ENVELOPE_LIMITS.maxPriorityMagnitude)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].priority must be finite with magnitude <= ${LIVE_ENVELOPE_LIMITS.maxPriorityMagnitude}`);
    }
    if (ev.arrivalOrder !== undefined && !Number.isSafeInteger(ev.arrivalOrder)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].arrivalOrder must be a safe integer when present`);
    }
    if (typeof ev.sourceId !== "string" || ev.sourceId.length === 0 ||
        ev.sourceId.length > LIVE_ENVELOPE_LIMITS.maxSourceIdLength) {
      fail("INVALID_ARGUMENT", `${label}[${index}].sourceId must be a non-empty string of at most ${LIVE_ENVELOPE_LIMITS.maxSourceIdLength} characters`);
    }
    if (ev.id !== undefined &&
        (typeof ev.id !== "string" || ev.id.length > LIVE_ENVELOPE_LIMITS.maxIdLength)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].id must be a string of at most ${LIVE_ENVELOPE_LIMITS.maxIdLength} characters`);
    }
    if (ev.epoch !== undefined && (!Number.isSafeInteger(ev.epoch) || (ev.epoch as number) < 0)) {
      fail("INVALID_ARGUMENT", `${label}[${index}].epoch must be a non-negative safe integer when present`);
    }
    // Connect v1 epochs are transport-session identities: a higher epoch is a
    // fresh session and resets sequence watermarks. Match LiveEnvelopeSourceGate
    // by treating explicit-epoch events below the batch maximum as stale; do not
    // guess an order between legacy (epoch-absent) and explicit-epoch sessions.
    const epoch = ev.epoch as number | undefined;
    if (epoch === undefined) {
      sawLegacy = true;
    } else {
      maxEpoch = maxEpoch === undefined ? epoch : Math.max(maxEpoch, epoch);
    }
    if (sawLegacy && maxEpoch !== undefined) {
      fail("INVALID_ARGUMENT", `${label}[${index}] mixes legacy epoch-absent and explicit-epoch parameter events; filter with Connect LiveEnvelopeSourceGate first`);
    }
    entries.push({
      offset: (ev.offsetInBlock as number | undefined) ?? 0,
      priority: (ev.priority as number | undefined) ?? 0,
      seq: ev.seq as number,
      arrivalOrder: ev.arrivalOrder as number | undefined,
      epoch,
      id: ev.target as string,
      value: ev.value as number,
    });
  });
  const accepted = maxEpoch === undefined
    ? entries
    : entries.filter((entry) => entry.epoch === maxEpoch);
  accepted.sort(compareEnvelopeParams);
  const latest = new Map<string, number>();
  for (const entry of accepted) latest.set(entry.id, entry.value);
  if (latest.size > MAX_LIVE_VALUES) {
    return fail("SIZE_LIMIT", `${label} resolves to ${latest.size} unique targets, above ${MAX_LIVE_VALUES}`);
  }
  return Object.freeze([...latest.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id, value]) => Object.freeze({ id, value })));
}

function assertDimension(raw: unknown, label: string): number {
  const n = assertFinite(raw, label);
  if (n <= 0 || n > MAX_SVG_DIM) {
    fail("INVALID_ARGUMENT", `${label} must be in (0,${MAX_SVG_DIM}], got ${n}`);
  }
  return n;
}

/**
 * One complete per-frame live step: bind typed named values to the scene,
 * render deterministic SVG, then resolve Connect freeze/blackout against the
 * previously held raw frame. Pure and stateless: same inputs = same frame.
 */
export function liveFrame(
  sceneRaw: unknown,
  valuesRaw: unknown,
  widthRaw: unknown,
  heightRaw: unknown,
  heldSvgRaw: unknown,
  controlsRaw: unknown,
): GraphicsLiveFrame {
  const label = "gfx.live_frame";
  const { scene, applied } = applyLiveParams(sceneRaw, valuesRaw, label);
  const width = assertDimension(widthRaw, `${label}.width`);
  const height = assertDimension(heightRaw, `${label}.height`);
  const liveScene = scene as unknown as SceneRaw;
  const rendered = wrapSvg(
    width,
    height,
    sceneBody(liveScene, width, height),
    MAX_PERFORMANCE_SVG_CHARS,
  );
  // Performance frame validation expects a complete <svg>...</svg> with no trailing newline.
  const liveSvg = rendered.endsWith("\n") ? rendered.slice(0, -1) : rendered;
  const controls = importPerformanceControls(controlsRaw);
  const frame = resolveVisualFrame(liveSvg, heldSvgRaw, controls);
  return Object.freeze({
    contract: GRAPHICS_LIVE_FRAME_CONTRACT,
    liveScene: scene,
    svg: frame.svg,
    heldSvg: frame.heldSvg,
    frozen: frame.frozen,
    blackoutLevel: frame.blackoutLevel,
    applied,
  });
}

export const TYPE_LIVE_BINDING_TARGET = typeRecord({
  kind: TYPE_TEXT,
  index: TYPE_NUM,
  field: TYPE_TEXT,
});

export const TYPE_LIVE_OUTPUT_RANGE = typeRecord({
  min: TYPE_NUM,
  max: TYPE_NUM,
  unit: TYPE_TEXT,
});

export const TYPE_LIVE_BINDING = typeRecord({
  contract: TYPE_TEXT,
  id: TYPE_TEXT,
  label: TYPE_TEXT,
  kind: TYPE_TEXT,
  unit: TYPE_TEXT,
  min: TYPE_NUM,
  max: TYPE_NUM,
  defaultValue: TYPE_NUM,
  disconnectPolicy: TYPE_TEXT,
  description: TYPE_TEXT,
  mode: TYPE_TEXT,
  target: TYPE_LIVE_BINDING_TARGET,
  outputRange: TYPE_LIVE_OUTPUT_RANGE,
  baseValue: TYPE_NUM,
  staticEditOp: TYPE_TEXT,
});

export const TYPE_LIVE_PARAM_SPEC = typeRecord({
  id: TYPE_TEXT,
  label: TYPE_TEXT,
  kind: TYPE_TEXT,
  unit: TYPE_TEXT,
  min: TYPE_NUM,
  max: TYPE_NUM,
  defaultValue: TYPE_NUM,
  disconnectPolicy: TYPE_TEXT,
  description: TYPE_TEXT,
  suggestedCurve: TYPE_TEXT,
});

const TYPE_LIVE_VIRTUAL_CONTROL = typeRecord({
  id: TYPE_TEXT,
  label: TYPE_TEXT,
  kind: TYPE_TEXT,
  paramId: TYPE_TEXT,
  initialNormalized: TYPE_NUM,
});

export const TYPE_LIVE_PARAM_SNAPSHOT = typeRecord({
  schema: TYPE_TEXT,
  params: typeList(TYPE_LIVE_PARAM_SPEC),
  controls: typeList(TYPE_LIVE_VIRTUAL_CONTROL),
});

export const TYPE_LIVE_PARAM_VALUE = typeRecord({
  id: TYPE_TEXT,
  value: TYPE_NUM,
});

export const TYPE_LIVE_FRAME = typeRecord({
  contract: TYPE_TEXT,
  liveScene: TYPE_SCENE,
  svg: TYPE_TEXT,
  heldSvg: TYPE_TEXT,
  frozen: TYPE_BOOL,
  blackoutLevel: TYPE_NUM,
  applied: typeList(TYPE_LIVE_PARAM_VALUE),
});

export const LIVE_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.live_bindings",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "scene", type: TYPE_SCENE }],
    returnType: typeList(TYPE_LIVE_BINDING),
    summary:
      "Machine-readable catalogue of typed live-bindable named parameters for a scene (element opacity, circle radius); normalized [0,1] with explicit output ranges and static-edit separation",
    impl: (args: readonly SimonValue[]): SimonValue =>
      liveBindings(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.live_param_snapshot",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "scene", type: TYPE_SCENE }],
    returnType: TYPE_LIVE_PARAM_SNAPSHOT,
    summary:
      "Connect param-registry.v1 envelope (params only) for a scene's live typed named parameters, ready for Connect registration/discovery",
    impl: (args: readonly SimonValue[]): SimonValue =>
      liveParamSnapshot(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.live_scene_apply",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "values", type: typeList(TYPE_LIVE_PARAM_VALUE) },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Stateless per-frame live binding: apply typed normalized {id,value} updates to a copied scene (absolute opacity/radius); never mutates the input or regenerates a recipe",
    impl: (args: readonly SimonValue[]): SimonValue =>
      applyLiveScene(args[0], args[1]),
  },
  {
    name: "gfx.live_envelope_values",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "events", type: TYPE_TEXT }],
    returnType: typeList(TYPE_LIVE_PARAM_VALUE),
    summary:
      "Validate Connect live-envelope v1 JSON (kind parameter with named target), keep the highest transport epoch (stale lower epochs dropped), and return latest normalized values per target in Connect's deterministic comparator order",
    impl: (args: readonly SimonValue[]): SimonValue =>
      liveEnvelopeValues(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.live_frame",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "values", type: typeList(TYPE_LIVE_PARAM_VALUE) },
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "heldSvg", type: TYPE_TEXT },
      { name: "controlsJson", type: TYPE_TEXT },
    ],
    returnType: TYPE_LIVE_FRAME,
    summary:
      "Complete per-frame live step: apply typed named values, render deterministic SVG, then resolve Connect visualFrozen/blackout against held raw output; deterministic replay/restore",
    impl: (args: readonly SimonValue[]): SimonValue =>
      liveFrame(args[0], args[1], args[2], args[3], args[4], args[5]) as unknown as SimonValue,
  },
]);
