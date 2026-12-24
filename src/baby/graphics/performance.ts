/*
 * Simon Baby Graphics — Connect PERFORMANCE-002 structural adapter.
 *
 * Connect owns the authoritative clock and console intent. Graphics owns the
 * visible result: a frozen frame is held without stopping musical time, and
 * blackout scales only the rendered SVG output, never scene state.
 *
 * Sampled pose commands are deliberately not pointer authority. Each command
 * carries an exact rational beat, a scene/gesture id, normalised position,
 * pressure and a momentary phase. Dynamic ParamSpec-shaped entries expose the
 * same values to Connect's registry/discovery/cue/controller machinery.
 *
 * No Connect imports, clocks, timers or schedulers. Clean-room MIT;
 * browser + Node pure.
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
import { assertCanonicalRat, cmpRat, RatValue, subRat } from "../../core/rational.js";
import { TYPE_RAT } from "../shared/contracts.js";
import { fmt } from "./svg.js";

export const GRAPHICS_PERFORMANCE_CONTRACT = "baby.graphics.performance_controls.v1";
export const GRAPHICS_POSE_COMMAND_CONTRACT = "baby.graphics.pose_command.v1";
export const CONNECT_PARAM_REGISTRY_SCHEMA = "simon.connect.param-registry.v1";
export const MAX_POSE_COMMANDS = 4096;
export const MAX_POSE_STREAMS = 32;
export const MAX_PERFORMANCE_JSON_CHARS = 1_000_000;
export const MAX_PERFORMANCE_SVG_CHARS = 400_000;

export interface GraphicsPerformanceControls {
  readonly contract: typeof GRAPHICS_PERFORMANCE_CONTRACT;
  readonly visualFrozen: boolean;
  readonly blackoutLevel: number;
  readonly stopAllMediaIssued: number;
  readonly holding: boolean;
}

export interface GraphicsVisualFrame {
  /** Blackout-applied output; safe to send to a display surface. */
  readonly svg: string;
  /** Raw, unblackouted frame to feed back as heldSvg on the next call. */
  readonly heldSvg: string;
  readonly frozen: boolean;
  readonly blackoutLevel: number;
}

export type GraphicsPosePhase = "start" | "move" | "end" | "cancel";

export interface GraphicsPoseCommand {
  readonly contract: typeof GRAPHICS_POSE_COMMAND_CONTRACT;
  readonly id: string;
  readonly beat: RatValue;
  readonly x: number;
  readonly y: number;
  readonly pressure: number;
  readonly phase: GraphicsPosePhase;
}

export interface GraphicsPoseSample {
  readonly id: string;
  readonly beat: RatValue;
  readonly x: number;
  readonly y: number;
  readonly pressure: number;
  readonly phase: GraphicsPosePhase;
  readonly ageBeats: number;
  readonly active: boolean;
}

/** Structurally compatible with Connect ParamSpec (no Connect import). */
export interface GraphicsPoseParamSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: "continuous" | "momentary";
  readonly unit: "normalized";
  readonly min: 0;
  readonly max: 1;
  readonly defaultValue: number;
  readonly disconnectPolicy: "safe-default";
  readonly description: string;
}

export interface GraphicsParamRegistrySnapshot {
  readonly schema: typeof CONNECT_PARAM_REGISTRY_SCHEMA;
  readonly params: readonly GraphicsPoseParamSpec[];
  readonly controls: readonly GraphicsPoseVirtualControl[];
}

export interface GraphicsPoseVirtualControl {
  readonly id: string;
  readonly label: string;
  readonly kind: "knob" | "fader" | "button" | "pad" | "encoder";
  readonly paramId: string;
  readonly initialNormalized: number;
}

const PHASES: readonly GraphicsPosePhase[] = Object.freeze(["start", "move", "end", "cancel"]);
const PHASE_VALUE: Readonly<Record<GraphicsPosePhase, number>> = Object.freeze({
  start: 0,
  move: 0.25,
  end: 0.5,
  cancel: 0.75,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function finite01(raw: unknown, label: string): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 1) {
    return fail("INVALID_ARGUMENT", `${label} must be a finite number in [0,1]`);
  }
  return raw as number;
}

function needBool(raw: unknown, label: string): boolean {
  if (typeof raw !== "boolean") return fail("INVALID_ARGUMENT", `${label} must be boolean`);
  return raw as boolean;
}

function needBeat(raw: unknown, label: string): RatValue {
  const beat = assertCanonicalRat(raw);
  if (beat.n < 0) return fail("INVALID_ARGUMENT", `${label} must be non-negative`);
  return beat;
}

function parseJson(raw: unknown, label: string): unknown {
  if (typeof raw !== "string") return fail("INVALID_ARGUMENT", `${label} must be JSON text`);
  if (raw.length === 0 || raw.length > MAX_PERFORMANCE_JSON_CHARS) {
    return fail("SIZE_LIMIT", `${label} must contain 1..${MAX_PERFORMANCE_JSON_CHARS} characters`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    return fail("INVALID_JSON", `${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function validateSvg(raw: unknown, label: string): string {
  if (typeof raw !== "string") return fail("INVALID_ARGUMENT", `${label} must be SVG text`);
  if (raw.length === 0 || raw.length > MAX_PERFORMANCE_SVG_CHARS) {
    return fail("SIZE_LIMIT", `${label} exceeds the performance SVG budget`);
  }
  if (!raw.startsWith("<svg") || !raw.endsWith("</svg>")) {
    return fail("INVALID_ARGUMENT", `${label} must be a complete <svg>...</svg> document`);
  }
  return raw;
}

function validSceneId(raw: unknown): string {
  if (typeof raw !== "string" || !/^[A-Za-z0-9_.:-]{1,64}$/.test(raw)) {
    return fail("INVALID_ARGUMENT", "sceneId must be 1..64 word/dot/colon/hyphen characters");
  }
  return raw as string;
}

/** Validate Connect ConsoleStateSnapshot structurally (blackoutLevel spelling is authoritative). */
export function importPerformanceControls(raw: unknown): GraphicsPerformanceControls {
  const value = typeof raw === "string" ? parseJson(raw, "performance controls") : raw;
  if (!isRecord(value)) return fail("INVALID_ARGUMENT", "performance controls must be an object");
  const obj = value as Record<string, unknown>;
  const stop = obj.stopAllMediaIssued ?? 0;
  if (typeof stop !== "number" || !Number.isInteger(stop) || stop < 0 || stop > 1_000_000_000) {
    return fail("INVALID_ARGUMENT", "stopAllMediaIssued must be an integer in [0,1e9]");
  }
  return Object.freeze({
    contract: GRAPHICS_PERFORMANCE_CONTRACT,
    visualFrozen: needBool(obj.visualFrozen, "visualFrozen"),
    blackoutLevel: finite01(obj.blackoutLevel, "blackoutLevel"),
    stopAllMediaIssued: stop,
    holding: obj.holding === undefined ? false : needBool(obj.holding, "holding"),
  });
}

/**
 * Apply blackout as an editable top-level SVG group. Scene geometry and state
 * are untouched; level 0 returns the original SVG byte-for-byte.
 */
export function blackoutSvg(svgRaw: unknown, levelRaw: unknown): string {
  const svg = validateSvg(svgRaw, "blackoutSvg.svg");
  const level = finite01(levelRaw, "blackoutSvg.level");
  if (level === 0) return svg;
  const openEnd = svg.indexOf(">");
  if (openEnd < 0 || openEnd > 4096) return fail("INVALID_ARGUMENT", "blackoutSvg could not find the SVG root tag");
  const open = svg.slice(0, openEnd + 1);
  const body = svg.slice(openEnd + 1, -"</svg>".length);
  return `${open}<g data-visual-blackout="${fmt(level)}" opacity="${fmt(1 - level)}">${body}</g></svg>`;
}

/**
 * Pure frame-state transition. `heldSvg` is raw previous output. While frozen,
 * the same raw frame is retained; Connect's beats may advance independently.
 * Feed the returned `heldSvg` back on the next call.
 */
export function resolveVisualFrame(
  liveSvgRaw: unknown,
  heldSvgRaw: unknown,
  controls: GraphicsPerformanceControls,
): GraphicsVisualFrame {
  const live = validateSvg(liveSvgRaw, "resolveVisualFrame.liveSvg");
  if (typeof heldSvgRaw !== "string") {
    return fail("INVALID_ARGUMENT", "resolveVisualFrame.heldSvg must be SVG text (empty string when none)");
  }
  if (heldSvgRaw.length > MAX_PERFORMANCE_SVG_CHARS) {
    return fail("SIZE_LIMIT", "resolveVisualFrame.heldSvg exceeds the performance SVG budget");
  }
  const held = heldSvgRaw === "" ? "" : validateSvg(heldSvgRaw, "resolveVisualFrame.heldSvg");
  const frozen = controls.visualFrozen;
  const retained = frozen ? (held === "" ? live : held) : live;
  return Object.freeze({
    svg: blackoutSvg(retained, controls.blackoutLevel),
    heldSvg: retained,
    frozen,
    blackoutLevel: controls.blackoutLevel,
  });
}

function needPhase(raw: unknown, label: string): GraphicsPosePhase {
  if (typeof raw !== "string" || !PHASES.includes(raw as GraphicsPosePhase)) {
    return fail("INVALID_ARGUMENT", `${label} must be one of ${PHASES.join(", ")}`);
  }
  return raw as GraphicsPosePhase;
}

export function normalizePoseCommands(raw: unknown): readonly GraphicsPoseCommand[] {
  const value = typeof raw === "string" ? parseJson(raw, "pose commands") : raw;
  if (!Array.isArray(value)) return fail("INVALID_ARGUMENT", "pose commands must be an array");
  if (value.length > MAX_POSE_COMMANDS) {
    return fail("SIZE_LIMIT", `pose commands exceed ${MAX_POSE_COMMANDS}`);
  }
  return Object.freeze(value.map((entry, index) => {
    if (!isRecord(entry)) return fail("INVALID_ARGUMENT", `poseCommands[${index}] must be an object`);
    const command = entry as Record<string, unknown>;
    const id = validSceneId(command.id);
    const beat = needBeat(command.beat, `poseCommands[${index}].beat`);
    const x = finite01(command.x, `poseCommands[${index}].x`);
    const y = finite01(command.y, `poseCommands[${index}].y`);
    const pressure = finite01(command.pressure, `poseCommands[${index}].pressure`);
    const phase = needPhase(command.phase, `poseCommands[${index}].phase`);
    return Object.freeze({ contract: GRAPHICS_POSE_COMMAND_CONTRACT, id, beat, x, y, pressure, phase });
  }));
}

/** Latest command per id at or before an exact rational beat; no pointer state. */
export function samplePoseCommands(
  commandsRaw: unknown,
  atBeatRaw: unknown,
): readonly GraphicsPoseSample[] {
  const commands = normalizePoseCommands(commandsRaw);
  const atBeat = needBeat(atBeatRaw, "samplePoseCommands.beat");
  const latest = new Map<string, { command: GraphicsPoseCommand; order: number }>();
  for (let i = 0; i < commands.length; i++) {
    const command = commands[i]!;
    if (cmpRat(command.beat, atBeat) > 0) continue;
    const previous = latest.get(command.id);
    if (previous === undefined || cmpRat(command.beat, previous.command.beat) >= 0) {
      latest.set(command.id, { command, order: i });
    }
  }
  if (latest.size > MAX_POSE_STREAMS) {
    return fail("SIZE_LIMIT", `sampled pose streams exceed ${MAX_POSE_STREAMS}`);
  }
  const samples = [...latest.entries()].map(([id, entry]) => {
    const { command, order } = entry;
    const age = subRat(atBeat, command.beat);
    const ageBeats = age.n / age.d;
    if (!Number.isFinite(ageBeats)) return fail("NON_FINITE", "pose sample age is not finite");
    return Object.freeze({
      id,
      beat: command.beat,
      x: command.x,
      y: command.y,
      pressure: command.pressure,
      phase: command.phase,
      ageBeats,
      active: command.phase === "start" || command.phase === "move",
      order,
    });
  });
  samples.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.order - b.order));
  return Object.freeze(samples.map(({ order: _order, ...sample }) => Object.freeze(sample)));
}

export function posePhaseValue(phase: GraphicsPosePhase): number {
  return PHASE_VALUE[phase];
}

function paramSpec(
  sceneId: string,
  field: "x" | "y" | "pressure" | "phase",
  kind: "continuous" | "momentary",
  defaultValue: number,
  description: string,
): GraphicsPoseParamSpec {
  return Object.freeze({
    id: `pose.${sceneId}.${field}`,
    label: `${sceneId} ${field}`,
    kind,
    unit: "normalized",
    min: 0,
    max: 1,
    defaultValue,
    disconnectPolicy: "safe-default",
    description,
  });
}

/** Dynamic, discoverable controls for one scene; beat stays on Connect's clock. */
export function poseParamSpecs(sceneIdRaw: unknown): readonly GraphicsPoseParamSpec[] {
  const sceneId = validSceneId(sceneIdRaw);
  return Object.freeze([
    paramSpec(
      sceneId,
      "x",
      "continuous",
      0.5,
      "Normalized scene horizontal axis: 0=left, 0.5=centre, 1=right. Sampled at the current exact beat; not raw pointer authority.",
    ),
    paramSpec(
      sceneId,
      "y",
      "continuous",
      0.5,
      "Normalized scene vertical axis: 0=top, 0.5=centre, 1=bottom. Sampled at the current exact beat; not raw pointer authority.",
    ),
    paramSpec(
      sceneId,
      "pressure",
      "continuous",
      0,
      "Stylus force/envelope scale in [0,1]. Graphics stroke width uses an 8% hairline at 0 and full width at 1; this is not audio velocity.",
    ),
    paramSpec(
      sceneId,
      "phase",
      "momentary",
      0,
      "Momentary gesture phase read at the current beat (not latched): 0=start, 0.25=move, 0.5=end, 0.75=cancel; values wrap in [0,1).",
    ),
  ]);
}

/** Connect param-registry.v1 envelope for registration/fromSnapshot interop. */
export function poseParamRegistrySnapshot(sceneIdRaw: unknown): GraphicsParamRegistrySnapshot {
  return Object.freeze({ schema: CONNECT_PARAM_REGISTRY_SCHEMA, params: poseParamSpecs(sceneIdRaw), controls: Object.freeze([]) });
}

/**
 * Parameter values for cue actions/controller discovery. x/y/pressure hold the
 * latest sampled command for the scene; phase is momentary and non-latching,
 * returning its mapped value only when a command lands on the query beat.
 */
export function poseParamValues(
  sceneIdRaw: unknown,
  commandsRaw: unknown,
  atBeatRaw: unknown,
): readonly { readonly id: string; readonly value: number }[] {
  const sceneId = validSceneId(sceneIdRaw);
  const atBeat = needBeat(atBeatRaw, "poseParamValues.beat");
  const samples = samplePoseCommands(commandsRaw, atBeat);
  const sample = samples.find((candidate) => candidate.id === sceneId);
  const x = sample?.x ?? 0.5;
  const y = sample?.y ?? 0.5;
  const pressure = sample?.pressure ?? 0;
  const phase = sample !== undefined && cmpRat(sample.beat, atBeat) === 0
    ? posePhaseValue(sample.phase)
    : 0;
  return Object.freeze([
    Object.freeze({ id: `pose.${sceneId}.pressure`, value: pressure }),
    Object.freeze({ id: `pose.${sceneId}.phase`, value: phase }),
    Object.freeze({ id: `pose.${sceneId}.x`, value: x }),
    Object.freeze({ id: `pose.${sceneId}.y`, value: y }),
  ]);
}

export const TYPE_GRAPHICS_PERFORMANCE_CONTROLS = typeRecord({
  contract: TYPE_TEXT,
  visualFrozen: TYPE_BOOL,
  blackoutLevel: TYPE_NUM,
  stopAllMediaIssued: TYPE_NUM,
  holding: TYPE_BOOL,
});

export const TYPE_GRAPHICS_VISUAL_FRAME = typeRecord({
  svg: TYPE_TEXT,
  heldSvg: TYPE_TEXT,
  frozen: TYPE_BOOL,
  blackoutLevel: TYPE_NUM,
});

export const TYPE_GRAPHICS_POSE_COMMAND = typeRecord({
  contract: TYPE_TEXT,
  id: TYPE_TEXT,
  beat: TYPE_RAT,
  x: TYPE_NUM,
  y: TYPE_NUM,
  pressure: TYPE_NUM,
  phase: TYPE_TEXT,
});

export const TYPE_GRAPHICS_POSE_SAMPLE = typeRecord({
  id: TYPE_TEXT,
  beat: TYPE_RAT,
  x: TYPE_NUM,
  y: TYPE_NUM,
  pressure: TYPE_NUM,
  phase: TYPE_TEXT,
  ageBeats: TYPE_NUM,
  active: TYPE_BOOL,
});

export const TYPE_GRAPHICS_POSE_PARAM = typeRecord({
  id: TYPE_TEXT,
  label: TYPE_TEXT,
  kind: TYPE_TEXT,
  unit: TYPE_TEXT,
  min: TYPE_NUM,
  max: TYPE_NUM,
  defaultValue: TYPE_NUM,
  disconnectPolicy: TYPE_TEXT,
  description: TYPE_TEXT,
});

const TYPE_GRAPHICS_POSE_CONTROL = typeRecord({
  id: TYPE_TEXT,
  label: TYPE_TEXT,
  kind: TYPE_TEXT,
  paramId: TYPE_TEXT,
  initialNormalized: TYPE_NUM,
});

const TYPE_GRAPHICS_PARAM_REGISTRY = typeRecord({
  schema: TYPE_TEXT,
  params: typeList(TYPE_GRAPHICS_POSE_PARAM),
  controls: typeList(TYPE_GRAPHICS_POSE_CONTROL),
});

const TYPE_PARAM_VALUE = typeRecord({ id: TYPE_TEXT, value: TYPE_NUM });

export const PERFORMANCE_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.performance_controls_from_json",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "json", type: TYPE_TEXT }],
    returnType: TYPE_GRAPHICS_PERFORMANCE_CONTROLS,
    summary:
      "Validate Connect ConsoleStateSnapshot JSON structurally; preserves visualFrozen/blackoutLevel intent without importing Connect",
    impl: (args: readonly SimonValue[]): SimonValue =>
      importPerformanceControls(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.visual_blackout",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "svg", type: TYPE_TEXT },
      { name: "level", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Apply output-only blackout as an editable SVG group; level 0 preserves the original SVG byte-for-byte",
    impl: (args: readonly SimonValue[]): SimonValue => blackoutSvg(args[0], args[1]),
  },
  {
    name: "gfx.visual_performance_frame",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "liveSvg", type: TYPE_TEXT },
      { name: "heldSvg", type: TYPE_TEXT },
      { name: "controlsJson", type: TYPE_TEXT },
    ],
    returnType: TYPE_GRAPHICS_VISUAL_FRAME,
    summary:
      "Resolve Connect freeze/blackout against raw live/held SVG; clock and music continue while the held frame remains unchanged",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const controls = importPerformanceControls(args[2]);
      return resolveVisualFrame(args[0], args[1], controls) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.pose_commands_sample",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "commands", type: typeList(TYPE_GRAPHICS_POSE_COMMAND) },
      { name: "beat", type: TYPE_RAT },
    ],
    returnType: typeList(TYPE_GRAPHICS_POSE_SAMPLE),
    summary:
      "Sample the latest bounded Graphics-owned pose command per scene at an exact rational beat; no raw pointer authority",
    impl: (args: readonly SimonValue[]): SimonValue =>
      samplePoseCommands(args[0], args[1]) as unknown as SimonValue,
  },
  {
    name: "gfx.pose_param_specs",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "sceneId", type: TYPE_TEXT }],
    returnType: typeList(TYPE_GRAPHICS_POSE_PARAM),
    summary:
      "Dynamic pose.<sceneId>.x/y/pressure/phase ParamSpec entries in [0,1] for Connect discovery and mapping",
    impl: (args: readonly SimonValue[]): SimonValue =>
      poseParamSpecs(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.pose_param_snapshot",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "sceneId", type: TYPE_TEXT }],
    returnType: TYPE_GRAPHICS_PARAM_REGISTRY,
    summary:
      "Connect param-registry.v1 envelope containing the scene's sampled-pose controls, ready for registration/fromSnapshot",
    impl: (args: readonly SimonValue[]): SimonValue =>
      poseParamRegistrySnapshot(args[0]) as unknown as SimonValue,
  },
  {
    name: "gfx.pose_param_values",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "sceneId", type: TYPE_TEXT },
      { name: "commands", type: typeList(TYPE_GRAPHICS_POSE_COMMAND) },
      { name: "beat", type: TYPE_RAT },
    ],
    returnType: typeList(TYPE_PARAM_VALUE),
    summary:
      "Resolve pose parameter values at the current exact beat; x/y/pressure sample and phase returns a non-latching momentary pulse",
    impl: (args: readonly SimonValue[]): SimonValue =>
      poseParamValues(args[0], args[1], args[2]) as unknown as SimonValue,
  },
]);