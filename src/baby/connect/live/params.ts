/**
 * Simon Baby Connect — discoverable typed parameters and virtual controls
 * (SIMON-CONNECT-PERFORMANCE-002).
 *
 * A bounded registry of typed, semantic parameters ("sound.cutoff", 
 * "graphics.brightness", "lighting.master") plus dynamic virtual control
 * definitions (knobs, faders, buttons, pads) that can be bound to them. The
 * registry is the discovery surface conversational patching asks: "what can
 * I control, in what unit, over what range, and what happens on disconnect?"
 *
 * Composes with `UniversalControllerRouter` (cv.ts): binding validation
 * happens against registry facts; one controller can drive many compatible
 * parameters; disconnect behaviour is explicit per parameter.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { LiveContractError } from "./errors.js";
import type { ControllerParamMapping, ResponseCurve } from "./cv.js";

export type ParamKind = "continuous" | "momentary" | "toggle" | "enum";

export type ParamDisconnectPolicy = "hold-last" | "safe-default";

export interface ParamSpec {
  /** Stable id, e.g. "sound.cutoff". */
  readonly id: string;
  readonly label: string;
  readonly kind: ParamKind;
  /** SI-style or semantic unit: "Hz", "dB", "normalized", "beats", "none". */
  readonly unit: string;
  /** Bounds in unit space; mandatory for continuous/enum kinds. */
  readonly min?: number;
  readonly max?: number;
  /** Enum labels for kind === "enum". */
  readonly choices?: readonly string[];
  readonly defaultValue: number;
  /** Applied on controller disconnect when policy === "safe-default". */
  readonly disconnectPolicy: ParamDisconnectPolicy;
  /** Concrete suggestion for the connected curve family (advisory, not enforced). */
  readonly suggestedCurve?: ResponseCurve;
  /** Short human/agent-readable description for conversational discovery. */
  readonly description?: string;
}

export type VirtualControlKind = "knob" | "fader" | "button" | "pad" | "encoder";

/** A software-defined control surface widget (no hardware implied). */
export interface VirtualControl {
  readonly id: string;
  readonly label: string;
  readonly kind: VirtualControlKind;
  /** Parameter this control drives, e.g. "sound.cutoff". */
  readonly paramId: string;
  /** Initial normalized position [0,1]. */
  readonly initialNormalized: number;
}

export interface ParamRegistrySnapshot {
  readonly schema: "simon.connect.param-registry.v1";
  readonly params: readonly ParamSpec[];
  readonly controls: readonly VirtualControl[];
}

export const PARAM_LIMITS = Object.freeze({
  maxParams: 256,
  maxChoices: 32,
  maxVirtualControls: 128,
  maxLabelLength: 120,
  maxDescriptionLength: 400,
});

export function validateParamSpec(spec: ParamSpec): { readonly ok: true } | { readonly ok: false; readonly errors: readonly string[] } {
  const errors: string[] = [];
  if (!spec.id || !/^[\w.:-]+$/.test(spec.id)) errors.push("param id must be non-empty and word-like");
  if (!spec.label || spec.label.length > PARAM_LIMITS.maxLabelLength) errors.push("label required (<=120 chars)");
  if (!Number.isFinite(spec.defaultValue)) errors.push("defaultValue must be finite");
  if (spec.description && spec.description.length > PARAM_LIMITS.maxDescriptionLength) errors.push("description too long");
  if ((spec.kind === "continuous" || spec.kind === "enum") && (spec.min === undefined || spec.max === undefined)) {
    errors.push(`kind '${spec.kind}' requires min and max`);
  }
  if (spec.min !== undefined && spec.max !== undefined) {
    if (!Number.isFinite(spec.min) || !Number.isFinite(spec.max) || spec.min >= spec.max) errors.push("min/max must be finite with min < max");
    if (spec.defaultValue < spec.min || spec.defaultValue > spec.max) errors.push("defaultValue must lie inside [min, max]");
  }
  if (spec.kind === "enum") {
    if (!spec.choices || spec.choices.length < 2 || spec.choices.length > PARAM_LIMITS.maxChoices) errors.push("enum needs 2..32 choices");
    else if (!Number.isInteger(spec.defaultValue) || spec.defaultValue < 0 || spec.defaultValue >= spec.choices.length) {
      errors.push("enum defaultValue must be an integer index into choices");
    }
  }
  if (spec.kind === "toggle" && spec.defaultValue !== 0 && spec.defaultValue !== 1) errors.push("toggle defaultValue must be 0 or 1");
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/** Normalize a raw unit-space value into [0,1] over the parameter's range. */
export function normalizedParamValue(spec: ParamSpec, value: number): number {
  if (spec.min === undefined || spec.max === undefined) {
    // Unranged parameters are treated as already normalized.
    const v = value;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  const span = spec.max - spec.min;
  const t = (value - spec.min) / (span === 0 ? 1 : span);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Denormalize [0,1] back into unit space for a ranged parameter. */
export function denormalizedParamValue(spec: ParamSpec, normalized: number): number {
  if (spec.min === undefined || spec.max === undefined) {
    const v = normalized;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return spec.min + (spec.max - spec.min) * (normalized < 0 ? 0 : normalized > 1 ? 1 : normalized);
}

/**
 * A discoverable parameter record: spec plus live value as last set by any
 * source (virtual control, controller mapping, fallback default).
 */
export interface ParamRecord {
  readonly spec: ParamSpec;
  /** Last applied value in unit space. */
  readonly value: number;
  readonly appliedBy: "default" | "virtual-control" | "controller-mapping" | "host";
}

/**
 * Typed parameter registry with dynamic virtual control definitions.
 * Registration validates specs; assignment clamps into the declared range;
 * disconnect policy resolution is a pure query the host applies.
 */
export class ParamRegistry {
  private readonly params = new Map<string, ParamRecord>();
  private readonly controls = new Map<string, VirtualControl>();

  /** Register (or replace with identical-or-changed spec) one parameter. */
  register(spec: ParamSpec, appliedBy: ParamRecord["appliedBy"] = "default"): ParamRecord {
    const checked = validateParamSpec(spec);
    if (!checked.ok) throw new LiveContractError("INVALID_PARAM", `param '${spec.id}': ${checked.errors.join("; ")}`);
    if (!this.params.has(spec.id) && this.params.size >= PARAM_LIMITS.maxParams) {
      throw new LiveContractError("PARAM_BUDGET", `parameter budget (${PARAM_LIMITS.maxParams}) reached`);
    }
    const record: ParamRecord = { spec: { ...spec }, value: spec.defaultValue, appliedBy };
    this.params.set(spec.id, record);
    return record;
  }

  /** Remove a parameter and its dependent virtual controls. Returns control ids removed. */
  unregister(id: string): readonly string[] {
    const removed: string[] = [];
    if (this.params.delete(id)) {
      for (const [controlId, c] of [...this.controls]) {
        if (c.paramId === id) {
          this.controls.delete(controlId);
          removed.push(controlId);
        }
      }
    }
    return removed;
  }

  has(id: string): boolean {
    return this.params.has(id);
  }

  get(id: string): ParamRecord | undefined {
    return this.params.get(id);
  }

  require(id: string): ParamRecord {
    const p = this.params.get(id);
    if (!p) throw new LiveContractError("UNKNOWN_PARAM", `no registered parameter '${id}'`);
    return p;
  }

  list(): readonly ParamRecord[] {
    return [...this.params.values()].sort((a, b) => (a.spec.id < b.spec.id ? -1 : 1));
  }

  /** Discoverability query for conversational patching: filter by substring, optional kind. */
  discover(query?: string, kind?: ParamKind): readonly ParamRecord[] {
    return this.list().filter((p) => {
      if (kind && p.spec.kind !== kind) return false;
      if (!query) return true;
      const q = query.toLowerCase();
      return p.spec.id.toLowerCase().includes(q) || p.spec.label.toLowerCase().includes(q) || (p.spec.description ?? "").toLowerCase().includes(q);
    });
  }

  /** Define (or redefine) a dynamic virtual control bound to a parameter. */
  defineControl(control: Omit<VirtualControl, "initialNormalized"> & { readonly initialNormalized?: number }): VirtualControl {
    const p = this.require(control.paramId);
    if (this.controls.size >= PARAM_LIMITS.maxVirtualControls && !this.controls.has(control.id)) {
      throw new LiveContractError("CONTROL_BUDGET", `virtual control budget (${PARAM_LIMITS.maxVirtualControls}) reached`);
    }
    if (!control.id || !control.label) throw new LiveContractError("INVALID_CONTROL", "virtual control id and label required");
    const initial = control.initialNormalized ?? normalizedParamValue(p.spec, p.value);
    const defined: VirtualControl = { ...control, initialNormalized: initial < 0 ? 0 : initial > 1 ? 1 : initial };
    this.controls.set(control.id, defined);
    return defined;
  }

  removeControl(id: string): boolean {
    return this.controls.delete(id);
  }

  listControls(): readonly VirtualControl[] {
    return [...this.controls.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  /**
   * Move a virtual control: clamps into the bound parameter's range and records the applier.
   * Non-finite input is refused with zero effects (NaN never reaches state).
   */
  moveControl(controlId: string, normalized: number): { readonly controlId: string; readonly paramId: string; readonly value: number; readonly unit: string } | null {
    const c = this.controls.get(controlId);
    if (!c) return null;
    if (!Number.isFinite(normalized)) return null;
    const p = this.require(c.paramId);
    const n = normalized < 0 ? 0 : normalized > 1 ? 1 : normalized;
    const value = denormalizedParamValue(p.spec, n);
    this.params.set(c.paramId, { ...p, value, appliedBy: "virtual-control" });
    return { controlId, paramId: c.paramId, value, unit: p.spec.unit };
  }

  /** Host/automation write path (bypasses controls). */
  apply(id: string, value: number, appliedBy: ParamRecord["appliedBy"] = "host"): number {
    const p = this.require(id);
    // R-registry admission (TerraBat witness): refusals are structured and zero-effect.
    if (!Number.isFinite(value)) throw new LiveContractError("NOT_FINITE", `param '${id}': value must be finite`);
    const spec = p.spec;
    if (spec.kind === "toggle" && value !== 0 && value !== 1) {
      throw new LiveContractError("TOGGLE_VALUE", `param '${id}': toggle requires 0 or 1`);
    }
    if (spec.kind === "enum") {
      if (!Number.isInteger(value) || value < 0 || value > (spec.choices?.length ?? 1) - 1) {
        throw new LiveContractError("ENUM_INDEX", `param '${id}': enum requires integer choice index 0..${(spec.choices?.length ?? 1) - 1}`);
      }
      this.params.set(id, { ...p, value, appliedBy });
      return value;
    }
    const n = normalizedParamValue(spec, value);
    const clamped = denormalizedParamValue(p.spec, n);
    this.params.set(id, { ...p, value: clamped, appliedBy });
    return clamped;
  }

  /**
   * Disconnect-safe values per parameter. "hold-last" keeps the last applied
   * value; "safe-default" reverts to the declared default. Both recorded
   * with appliedBy = "host" so provenance is preserved.
   */
  safeDisconnectValues(): Readonly<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const p of this.params.values()) {
      if (p.spec.disconnectPolicy === "hold-last") {
        out[p.spec.id] = p.value;
      } else {
        this.params.set(p.spec.id, { ...p, value: p.spec.defaultValue, appliedBy: "host" });
        out[p.spec.id] = p.spec.defaultValue;
      }
    }
    return out;
  }

  /**
   * Validate a controller mapping target against this registry; returns the
   * adornment needed by cv.ts's ControllerParamMapping (range rescaled to the
   * parameter's unit space, suggested curve).
   */
  controllerMappingFor(paramId: string, bindingId: string): ControllerParamMapping & { readonly unit: string; readonly outMin: number; readonly outMax: number; readonly curve: ResponseCurve } {
    const p = this.require(paramId);
    const curve: ResponseCurve = p.spec.suggestedCurve ?? "linear";
    return {
      id: `${bindingId}:${paramId}`,
      target: paramId,
      outMin: p.spec.min ?? 0,
      outMax: p.spec.max ?? 1,
      unit: p.spec.unit,
      curve,
    };
  }

  /** Persistable, deterministically ordered snapshot (re-registering validates). */
  exportSnapshot(): ParamRegistrySnapshot {
    const params = [...this.params.values()].map((p) => p.spec).sort((a, b) => (a.id < b.id ? -1 : 1));
    const controls = [...this.controls.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    return { schema: "simon.connect.param-registry.v1", params, controls };
  }

  /** Rebuild a registry from a snapshot; invalid specs or ranges are refused, never coerced. */
  static fromSnapshot(snapshot: ParamRegistrySnapshot): { readonly ok: true; readonly registry: ParamRegistry } | { readonly ok: false; readonly error: string } {
    if (!snapshot || snapshot.schema !== "simon.connect.param-registry.v1") {
      return { ok: false, error: "snapshot schema must be simon.connect.param-registry.v1" };
    }
    const registry = new ParamRegistry();
    if (Array.isArray(snapshot.params)) {
      for (const spec of snapshot.params) {
        try {
          registry.register({ ...spec });
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      }
    }
    if (Array.isArray(snapshot.controls)) {
      for (const c of snapshot.controls) {
        try {
          registry.defineControl({ ...c });
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      }
    } else if (snapshot.controls !== undefined && !Array.isArray(snapshot.controls)) {
      return { ok: false, error: "controls must be an array when present" };
    }
    return { ok: true, registry };
  }

  get stats(): { readonly params: number; readonly controls: number } {
    return { params: this.params.size, controls: this.controls.size };
  }
}
