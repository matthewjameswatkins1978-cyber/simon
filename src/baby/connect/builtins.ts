/**
 * Simon Baby Connect — built-in patchbay components and the explicit adapter catalog.
 *
 * Built-ins are ordinary `ConnectComponentContract` records (combiners, bounded
 * feedback, adapters). They are pure declarations: no authority is granted by any
 * declaration here; host capabilities stay host-decided.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { sha256Hex } from "../../core/hash.js";
import {
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
  type SimonType,
} from "../../core/types.js";
import {
  TYPE_MEDIA_HANDLE_REF,
  TYPE_RAT,
  type PortSpec,
  type SignalKind,
  type SignalRate,
  type SignalUnit,
} from "../shared/index.js";
import { TYPE_CONNECT_SCENE } from "./scene-type.js";
import type { AdapterCatalogEntry, ConnectComponentContract, ParamValue } from "./types.js";

/** Provisional closed event shape (see docs note on shared wire-shape delta). */
export const TYPE_CONNECT_EVENT: SimonType = typeRecord({
  time: TYPE_RAT,
  kind: TYPE_TEXT,
  value: TYPE_NUM,
  priority: TYPE_NUM,
});

export const BUILTIN_IMPL_VERSION = "baby.connect.implementation.v1";

/** Deterministic per-component implementation digest from a versioned manifest id. */
export function builtinImplementationDigest(componentId: string): string {
  return `sha256:${sha256Hex(`${BUILTIN_IMPL_VERSION}:${componentId}`)}`;
}

function port(spec: {
  name: string;
  direction: "in" | "out";
  simonType: SimonType;
  signalKind: SignalKind;
  rate: SignalRate;
  unit: SignalUnit;
  range?: { min: number; max: number; clamp?: boolean };
  cardinality?: "single" | "list" | "stream_ref";
  required?: boolean;
  defaultValue?: ParamValue;
  modulatable?: boolean;
  numericRateHz?: number;
}): PortSpec {
  return Object.freeze({
    name: spec.name,
    direction: spec.direction,
    simonType: spec.simonType,
    signalKind: spec.signalKind,
    rate: spec.rate,
    numericRateHz: spec.numericRateHz,
    unit: spec.unit,
    range: spec.range,
    cardinality: spec.cardinality ?? "single",
    required: spec.required ?? false,
    defaultValue: spec.defaultValue,
    modulatable: spec.modulatable,
  });
}

function component(p: {
  componentId: string;
  purpose: string;
  inputs: readonly PortSpec[];
  outputs: readonly PortSpec[];
  stateful?: boolean;
  adapterId?: string;
  sanitizes?: boolean;
  privilegedInputPorts?: readonly string[];
  requiredCapability?: string;
  semanticControls?: ConnectComponentContract["semanticControls"];
  status?: ConnectComponentContract["status"];
}): ConnectComponentContract {
  return Object.freeze({
    componentId: p.componentId,
    version: "0.1.0",
    implementationDigest: builtinImplementationDigest(p.componentId),
    framework: "connect",
    purpose: p.purpose,
    status: p.status ?? "experimental",
    inputs: p.inputs,
    outputs: p.outputs,
    semanticControls: p.semanticControls ?? [],
    stateful: p.stateful ?? false,
    seedPolicy: "none",
    adapterId: p.adapterId,
    sanitizes: p.sanitizes,
    privilegedInputPorts: p.privilegedInputPorts,
    requiredCapability: p.requiredCapability,
  });
}

// ---------------------------------------------------------------------------
// Built-in graph components (explicit combiners + bounded feedback)
// ---------------------------------------------------------------------------

const EVENT_LIST = typeList(TYPE_CONNECT_EVENT);

export const MERGE_EVENTS = component({
  componentId: "baby.connect.merge_events",
  purpose: "Deterministic N-way event merge (chained 2-in combiners; tie-break (timeRat, portIndex, seqIndex))",
  inputs: [
    port({ name: "a", direction: "in", simonType: TYPE_CONNECT_EVENT, signalKind: "event", rate: "event", unit: "none", required: true }),
    port({ name: "b", direction: "in", simonType: TYPE_CONNECT_EVENT, signalKind: "event", rate: "event", unit: "none", required: true }),
  ],
  outputs: [port({ name: "out", direction: "out", simonType: EVENT_LIST, signalKind: "event", rate: "event", unit: "none", cardinality: "list" })],
});

export const MIX_SCALAR = component({
  componentId: "baby.connect.mix_scalar",
  purpose: "Weighted scalar sum with explicit clamp",
  inputs: [
    port({ name: "a", direction: "in", simonType: TYPE_NUM, signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1 }, required: true }),
    port({ name: "b", direction: "in", simonType: TYPE_NUM, signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1 }, required: true }),
  ],
  outputs: [port({ name: "out", direction: "out", simonType: TYPE_NUM, signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1, clamp: true } })],
  semanticControls: [
    {
      control: "balance",
      meaning: "Relative weight of the two scalar inputs in the summed output",
      range: { min: 0, max: 1 },
      defaultValue: 0.5,
      targets: [
        { param: "gainA", curve: "linear", outMin: 1, outMax: 0 },
        { param: "gainB", curve: "linear", outMin: 0, outMax: 1 },
      ],
    },
  ],
});

export const COMPOSE_SCENE = component({
  componentId: "baby.connect.compose_scene",
  purpose: "Explicit z-order composition of two vector scenes",
  inputs: [
    port({ name: "under", direction: "in", simonType: TYPE_CONNECT_SCENE, signalKind: "graphic_scene", rate: "static", unit: "none", required: true }),
    port({ name: "over", direction: "in", simonType: TYPE_CONNECT_SCENE, signalKind: "graphic_scene", rate: "static", unit: "none", required: true }),
  ],
  outputs: [port({ name: "out", direction: "out", simonType: TYPE_CONNECT_SCENE, signalKind: "graphic_scene", rate: "static", unit: "none" })],
});

export const DELAY = component({
  componentId: "baby.connect.delay",
  purpose: "Explicit bounded feedback delay (delaySteps >= 1, clamped outRange)",
  inputs: [port({ name: "in", direction: "in", simonType: TYPE_NUM, signalKind: "control", rate: "control", unit: "none", required: true, modulatable: true })],
  outputs: [port({ name: "out", direction: "out", simonType: TYPE_NUM, signalKind: "control", rate: "control", unit: "none" })],
  stateful: true,
});

export const STATE = component({
  componentId: "baby.connect.state",
  purpose: "Explicit bounded feedback state cell (delaySteps >= 1, clamped outRange)",
  inputs: [port({ name: "in", direction: "in", simonType: TYPE_NUM, signalKind: "control", rate: "control", unit: "none", required: true, modulatable: true })],
  outputs: [port({ name: "out", direction: "out", simonType: TYPE_NUM, signalKind: "control", rate: "control", unit: "none" })],
  stateful: true,
});

export const BUILTIN_GRAPH_COMPONENTS: readonly ConnectComponentContract[] = Object.freeze([
  MERGE_EVENTS,
  MIX_SCALAR,
  COMPOSE_SCENE,
  DELAY,
  STATE,
]);

// ---------------------------------------------------------------------------
// Explicit adapter catalog (units, rates, types, signal kinds)
// ---------------------------------------------------------------------------

interface AdapterSide {
  readonly simonType: SimonType;
  readonly signalKind: SignalKind;
  readonly rate: SignalRate;
  readonly unit: SignalUnit;
  readonly numericRateHz?: number;
  readonly range?: { min: number; max: number; clamp?: boolean };
  readonly cardinality?: "single" | "list" | "stream_ref";
}

function adapter(
  adapterId: string,
  purpose: string,
  from: AdapterSide,
  to: AdapterSide,
  extra?: { sanitizes?: boolean; requiredCapability?: string }
): AdapterCatalogEntry {
  const spec = Object.freeze({
    adapterId,
    inputType: from.simonType,
    outputType: to.simonType,
    fromSignalKind: from.signalKind,
    toSignalKind: to.signalKind,
    fromRate: from.rate,
    toRate: to.rate,
    fromUnit: from.unit,
    toUnit: to.unit,
    bounded: true,
  });
  const comp = component({
    componentId: `baby.connect.adapter.${adapterId}`,
    purpose,
    inputs: [
      port({
        name: "in",
        direction: "in",
        simonType: from.simonType,
        signalKind: from.signalKind,
        rate: from.rate,
        unit: from.unit,
        numericRateHz: from.numericRateHz,
        range: from.range,
        cardinality: from.cardinality,
        required: true,
      }),
    ],
    outputs: [
      port({
        name: "out",
        direction: "out",
        simonType: to.simonType,
        signalKind: to.signalKind,
        rate: to.rate,
        unit: to.unit,
        numericRateHz: to.numericRateHz,
        range: to.range,
        cardinality: to.cardinality,
      }),
    ],
    adapterId,
    sanitizes: extra?.sanitizes,
    requiredCapability: extra?.requiredCapability,
  });
  return Object.freeze({ spec, component: comp });
}

const NUM = TYPE_NUM;

/** Provisional control-signal wire type (mirrors baby.maths.control-signal.v1). */
export const TYPE_CONTROL_SIGNAL_POINT: SimonType = typeRecord({
  t: TYPE_NUM,
  x: TYPE_NUM,
  envelope: TYPE_NUM,
});
export const TYPE_CONTROL_SIGNAL_V1: SimonType = typeRecord({
  carrierHz: TYPE_NUM,
  control: typeList(TYPE_CONTROL_SIGNAL_POINT),
});

export const ADAPTER_CATALOG: readonly AdapterCatalogEntry[] = Object.freeze([
  adapter("event_to_trigger", "Impulse trigger per event record", { simonType: TYPE_CONNECT_EVENT, signalKind: "event", rate: "event", unit: "none" }, { simonType: NUM, signalKind: "trigger", rate: "event", unit: "norm" }),
  adapter(
    "event_times_to_trigger",
    "Bridge declared event times (list of beat timestamps) to step-aligned triggers: impulse when a beat time falls in [step*beatsPerStep, (step+1)*beatsPerStep)",
    { simonType: typeList(TYPE_NUM), signalKind: "event", rate: "event", unit: "beat", cardinality: "list" },
    { simonType: NUM, signalKind: "trigger", rate: "event", unit: "norm" }
  ),
  adapter(
    "trigger_to_envelope",
    "Bounded frame-rate envelope from trigger impulses (the shared event->frame bridge)",
    { simonType: NUM, signalKind: "trigger", rate: "event", unit: "norm" },
    { simonType: NUM, signalKind: "control", rate: "frame", unit: "norm", numericRateHz: 24, range: { min: 0, max: 1 } }
  ),
  adapter("audio_envelope_follow", "Host-side envelope follower over an audio handle", { simonType: TYPE_MEDIA_HANDLE_REF, signalKind: "audio_ref", rate: "audio", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "norm", numericRateHz: 1000 }, { requiredCapability: "audio.render_wav" }),
  adapter("scalar_to_control", "Identity rate bridge scalar -> control", { simonType: NUM, signalKind: "scalar", rate: "static", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }),
  adapter("sample_and_hold", "Hold last control value at the destination rate", { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "audio", unit: "none" }),
  adapter("linear_interp", "Linear resampling between declared numeric control rates", { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }),
  adapter("quantize_to_frame", "Quantize control values to animation frames", { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "frame", unit: "none" }),
  adapter("resample_control", "Explicit numeric-rate change for control signals", { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }),
  adapter("midi_to_hz", "MIDI note number -> Hz (A4=440)", { simonType: NUM, signalKind: "control", rate: "control", unit: "midi" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "hz" }),
  adapter("hz_to_midi", "Hz -> MIDI note number (A4=440)", { simonType: NUM, signalKind: "control", rate: "control", unit: "hz" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "midi" }),
  adapter("deg_to_rad", "Degrees -> radians", { simonType: NUM, signalKind: "control", rate: "control", unit: "deg" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "rad" }),
  adapter("rad_to_deg", "Radians -> degrees", { simonType: NUM, signalKind: "control", rate: "control", unit: "rad" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "deg" }),
  adapter("beat_to_sec", "Beats -> seconds at the patch timebase tempo", { simonType: NUM, signalKind: "control", rate: "control", unit: "beat" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "sec" }),
  adapter("sec_to_beat", "Seconds -> beats at the patch timebase tempo", { simonType: NUM, signalKind: "control", rate: "control", unit: "sec" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "beat" }),
  adapter("bipolar_to_norm", "Bipolar [-1,1] -> norm [0,1] (declared output range [0,1])", { simonType: NUM, signalKind: "control", rate: "control", unit: "bipolar" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "norm", range: { min: 0, max: 1 } }),
  adapter("range_map_clamp", "Explicit bounded range map with clamp", { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }, { simonType: NUM, signalKind: "control", rate: "control", unit: "none" }),
  adapter("wrap_list", "Wrap a single value into a one-element list", { simonType: NUM, signalKind: "scalar", rate: "static", unit: "none" }, { simonType: typeList(NUM), signalKind: "scalar", rate: "static", unit: "none", cardinality: "list" }),
  adapter("sanitize_data", "Explicit sanitiser: clears taint on structured data", { simonType: TYPE_TEXT, signalKind: "data", rate: "event", unit: "none" }, { simonType: TYPE_TEXT, signalKind: "data", rate: "event", unit: "none" }, { sanitizes: true }),
  adapter(
    "control_signal_to_control",
    "Bridge baby.maths.control-signal.v1 (carrierHz + per-step {t, x, envelope}) to a control-rate numeric output: x * envelope * gain at each step",
    { simonType: TYPE_CONTROL_SIGNAL_V1, signalKind: "data", rate: "static", unit: "none", cardinality: "single" },
    { simonType: NUM, signalKind: "control", rate: "control", unit: "norm", numericRateHz: 24, range: { min: -1, max: 1 } }
  ),
]);

export const ADAPTER_BY_ID: ReadonlyMap<string, AdapterCatalogEntry> = new Map(
  ADAPTER_CATALOG.map((e) => [e.spec.adapterId, e])
);

export const ALL_BUILTIN_COMPONENTS: readonly ConnectComponentContract[] = Object.freeze([
  ...BUILTIN_GRAPH_COMPONENTS,
  ...ADAPTER_CATALOG.map((e) => e.component),
]);

/** Manifest digest over the complete built-in id set (inspection identity). */
export const CONNECT_BUILTIN_MANIFEST_DIGEST = `sha256:${sha256Hex(
  ALL_BUILTIN_COMPONENTS.map((c) => c.componentId).sort().join("\n")
)}`;
