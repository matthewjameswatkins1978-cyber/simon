/**
 * Simon Baby Sound — AI-first realtime control discovery and authorized host
 * capability API (SIMON-SOUND-REALTIME-003).
 *
 * Every meaningful instrument/effect/rack/granular/master parameter is
 * discoverable with path, group, kind, unit, range, current value, default and
 * smoothing, and can be read/changed safely through the same engine contract
 * used by live events and human controls. Host access is grant-checked.
 */

import { BabySoundError } from "../baby/sound/presets.js";
import { TYPE_BOOL, TYPE_NUM, TYPE_TEXT, type CapabilityContract } from "../core/types.js";
import { createManifest } from "./registry.js";
import type { CapabilityExecutor, HostGrants } from "./runner.js";
import type {
  ControlChangeResult,
  ControlDescriptor,
  RealtimeEngine,
  RealtimeEngineState,
} from "./baby-sound-realtime-engine.js";
import { describeRealtimeEventContract } from "./baby-sound-realtime-envelope.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };

export const REALTIME_CONTROL_CAPABILITY_NAMES = Object.freeze({
  list: "realtime.list_controls",
  describe: "realtime.describe_control",
  get: "realtime.get_control",
  set: "realtime.set_control",
  setNumber: "realtime.set_number",
  setBoolean: "realtime.set_boolean",
  setEnum: "realtime.set_enum",
  panic: "realtime.panic",
  mute: "realtime.mute",
  patch: "realtime.patch",
  fxPatch: "realtime.fx_patch",
  state: "realtime.get_state",
  contract: "realtime.get_contract",
});

export const REALTIME_CONTROL_CAPABILITIES: readonly CapabilityContract[] = Object.freeze([
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.list, version: "1", effect: "sound_realtime",
    description: "List all machine-readable realtime controls with paths, ranges, units and current values",
    parameters: [], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.describe, version: "1", effect: "sound_realtime",
    description: "Describe one realtime control (range, unit, kind, current value, smoothing)",
    parameters: [{ name: "path", type: TYPE_TEXT, maxLength: 128 }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.get, version: "1", effect: "sound_realtime",
    description: "Read the current value of one realtime control",
    parameters: [{ name: "path", type: TYPE_TEXT, maxLength: 128 }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.set, version: "1", effect: "control",
    description: "Safely set a realtime control (number, boolean or enum text; range-clamped and validated)",
    parameters: [
      { name: "path", type: TYPE_TEXT, maxLength: 128 },
      { name: "numberValue", type: TYPE_NUM },
      { name: "textValue", type: TYPE_TEXT, maxLength: 128 },
      { name: "booleanValue", type: TYPE_BOOL },
    ],
    result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.setNumber, version: "1", effect: "control",
    description: "Set a numeric realtime control (clamped to declared range)",
    parameters: [{ name: "path", type: TYPE_TEXT, maxLength: 128 }, { name: "value", type: TYPE_NUM }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.setBoolean, version: "1", effect: "control",
    description: "Set a boolean realtime control",
    parameters: [{ name: "path", type: TYPE_TEXT, maxLength: 128 }, { name: "value", type: TYPE_BOOL }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.setEnum, version: "1", effect: "control",
    description: "Set an enum realtime control",
    parameters: [{ name: "path", type: TYPE_TEXT, maxLength: 128 }, { name: "value", type: TYPE_TEXT, maxLength: 128 }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.panic, version: "1", effect: "control",
    description: "Emergency panic: fast-fade all voices and clear pending events",
    parameters: [], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.mute, version: "1", effect: "control",
    description: "Set click-free master mute",
    parameters: [{ name: "muted", type: TYPE_BOOL }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.patch, version: "1", effect: "control",
    description: "Safe instrument patch change (new notes use patch; active voices release naturally)",
    parameters: [{ name: "patchId", type: TYPE_TEXT, maxLength: 64 }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.fxPatch, version: "1", effect: "control",
    description: "Safe live effects patch change (smoothed parameters; no processor restart)",
    parameters: [{ name: "patchId", type: TYPE_TEXT, maxLength: 64 }], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.state, version: "1", effect: "sound_realtime",
    description: "Read engine state: meters, active/muted/suspended, queue/safety stats, counts and timing",
    parameters: [], result: "action",
  },
  {
    name: REALTIME_CONTROL_CAPABILITY_NAMES.contract, version: "1", effect: "sound_realtime",
    description: "Describe the canonical live event envelope contract: fields, units, ranges, limits, priority ladder and safety semantics",
    parameters: [], result: "action",
  },
]);

export const REALTIME_CONTROL_MANIFEST = createManifest(REALTIME_CONTROL_CAPABILITIES);

export interface RealtimeControlHost {
  listControls(): readonly ControlDescriptor[];
  describeControl(path: string): ControlDescriptor;
  getControl(path: string): number | boolean | string;
  setControl(path: string, value: number | boolean | string): ControlChangeResult;
  panic(): void;
  setMuted(muted: boolean): void;
  applyPatch(patchId: string): void;
  applyFxPatch(name: string): void;
  getEngineState(): RealtimeEngineState;
  getContract(): Record<string, unknown>;
  readonly actionsUsed: number;
}

/**
 * Authorized host API for AI/human control. Requires explicit HostGrants
 * entries (allowedCapabilities) and honours maxActions; all calls route through
 * the exact same RealtimeEngine control contract as live events.
 */
export function createRealtimeControlHost(engine: RealtimeEngine, grants: HostGrants): RealtimeControlHost {
  if (!engine) bad("INVALID_ARGUMENT", "engine required");
  if (!grants || !(grants.allowedCapabilities instanceof Set)) bad("INVALID_ARGUMENT", "HostGrants.allowedCapabilities required");
  if (grants.allowedEffects && !grants.allowedEffects.has("sound_realtime") && !grants.allowedEffects.has("control")) {
    bad("UNAUTHORIZED_CAPABILITY", "grants.allowedEffects does not include sound_realtime/control");
  }
  let actionsUsed = 0;
  const requireCap = (name: string): void => {
    // Canonical manifest effect per capability (SIMON runner semantics): granting a
    // capability is not enough when its declared effect is not in allowedEffects.
    const contract = REALTIME_CONTROL_MANIFEST.capabilities.get(name);
    if (!grants.allowedCapabilities.has(name)) bad("UNAUTHORIZED_CAPABILITY", `capability '${name}' is not granted`);
    const effect = contract?.effect;
    if (grants.allowedEffects && effect !== undefined && !grants.allowedEffects.has(effect)) {
      bad("UNAUTHORIZED_CAPABILITY", `effect '${effect}' required by capability '${name}' is not granted`);
    }
    actionsUsed++;
    if (actionsUsed > grants.maxActions) bad("ACTION_LIMIT", `granted maxActions (${grants.maxActions}) exceeded`);
  };
  return {
    get actionsUsed() { return actionsUsed; },
    listControls(): readonly ControlDescriptor[] {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.list);
      return engine.listControls();
    },
    describeControl(path: string): ControlDescriptor {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.describe);
      return engine.describeControl(path);
    },
    getControl(path: string): number | boolean | string {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.get);
      return engine.getControl(path);
    },
    setControl(path: string, value: number | boolean | string): ControlChangeResult {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.set);
      return engine.setControl(path, value);
    },
    panic(): void {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.panic);
      engine.panic();
    },
    setMuted(muted: boolean): void {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.mute);
      engine.setMuted(muted);
    },
    applyPatch(patchId: string): void {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.patch);
      engine.applyPatch(patchId);
    },
    applyFxPatch(name: string): void {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.fxPatch);
      engine.applyFxPatch(name);
    },
    getEngineState(): RealtimeEngineState {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.state);
      return engine.getState();
    },
    getContract(): Record<string, unknown> {
      requireCap(REALTIME_CONTROL_CAPABILITY_NAMES.contract);
      return describeRealtimeEventContract();
    },
  };
}

/** Executors suitable for wiring into the SIMON host runner with REALTIME_CONTROL_MANIFEST. */
export function createRealtimeCapabilityExecutors(engine: RealtimeEngine): Readonly<Record<string, CapabilityExecutor>> {
  const str = (v: unknown, name: string): string => {
    if (typeof v !== "string") bad("INVALID_ARGUMENT", `${name} must be text`);
    return v as string;
  };
  const num = (v: unknown): number => {
    if (typeof v !== "number" || !Number.isFinite(v)) bad("INVALID_ARGUMENT", "value must be finite number");
    return v as number;
  };
  const bool = (v: unknown): boolean => {
    if (typeof v !== "boolean") bad("INVALID_ARGUMENT", "value must be boolean");
    return v as boolean;
  };
  return Object.freeze({
    [REALTIME_CONTROL_CAPABILITY_NAMES.list]: () => ({ controls: engine.listControls() }),
    [REALTIME_CONTROL_CAPABILITY_NAMES.describe]: (args) => engine.describeControl(str(args[0], "path")),
    [REALTIME_CONTROL_CAPABILITY_NAMES.get]: (args) => ({ value: engine.getControl(str(args[0], "path")) }),
    [REALTIME_CONTROL_CAPABILITY_NAMES.set]: (args) => {
      const path = str(args[0], "path");
      if (args[1] !== undefined) return engine.setControl(path, num(args[1]));
      if (args[2] !== undefined) return engine.setControl(path, str(args[2], "textValue"));
      if (args[3] !== undefined) return engine.setControl(path, bool(args[3]));
      bad("INVALID_ARGUMENT", "set requires numberValue, textValue or booleanValue");
    },
    [REALTIME_CONTROL_CAPABILITY_NAMES.setNumber]: (args) => engine.setControl(str(args[0], "path"), num(args[1])),
    [REALTIME_CONTROL_CAPABILITY_NAMES.setBoolean]: (args) => engine.setControl(str(args[0], "path"), bool(args[1])),
    [REALTIME_CONTROL_CAPABILITY_NAMES.setEnum]: (args) => engine.setControl(str(args[0], "path"), str(args[1], "value")),
    [REALTIME_CONTROL_CAPABILITY_NAMES.panic]: () => { engine.panic(); return { ok: true }; },
    [REALTIME_CONTROL_CAPABILITY_NAMES.mute]: (args) => { engine.setMuted(bool(args[0])); return { ok: true, muted: bool(args[0]) }; },
    [REALTIME_CONTROL_CAPABILITY_NAMES.patch]: (args) => { engine.applyPatch(str(args[0], "patchId")); return { ok: true, patch: engine.getControl("instrument.patch") }; },
    [REALTIME_CONTROL_CAPABILITY_NAMES.fxPatch]: (args) => { engine.applyFxPatch(str(args[0], "patchId")); return { ok: true }; },
    [REALTIME_CONTROL_CAPABILITY_NAMES.state]: () => engine.getState(),
    [REALTIME_CONTROL_CAPABILITY_NAMES.contract]: () => describeRealtimeEventContract(),
  });
}
