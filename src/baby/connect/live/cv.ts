/**
 * Simon Baby Connect — control voltage, physical hardware, and universal
 * controller mapping.
 *
 * CV semantics are explicit and fail closed: pitch scaling, calibration curves,
 * voltage ranges, channel assignment, safe idle values, clipping/refusal policies.
 * Ordinary audio interfaces are NEVER assumed DC-coupled.
 *
 * Physical controllers (MIDI/OSC/HID/serial/pedals/encoders/faders) map a
 * source + signal type to one or more artistic parameters with curves,
 * relative/absolute modes, soft takeover, smoothing/slew limiting, units and
 * saved maps.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { LiveContractError } from "./errors.js";

// ---------------------------------------------------------------------------
// CV interface
// ---------------------------------------------------------------------------

export type CvSignalKind = "pitch" | "gate" | "trigger" | "clock" | "modulation" | "sensor";

export interface CalibrationPoint {
  readonly volts: number;
  readonly value: number;
}

export interface CalibrationCurve {
  readonly kind: "linear" | "piecewise";
  /** For linear: value = offset + scale * volts. */
  readonly offset?: number;
  readonly scale?: number;
  /** For piecewise: ascending voltage points (bounded to 64). */
  readonly points?: readonly CalibrationPoint[];
}

export interface CvChannelSpec {
  readonly id: string;
  readonly kind: CvSignalKind;
  readonly channel: number; // physical output/input channel index
  readonly minVolts: number;
  readonly maxVolts: number;
  /** Voltage written when idle/disconnected (must be within range). */
  readonly safeIdleVolts: number;
  /** Pitch scaling convention, e.g. voltsPerOctave = 1 (1V/oct), referenceMidi 69 = 0V. */
  readonly pitchScaling?: { readonly voltsPerOctave: number; readonly referenceMidi: number; readonly referenceVolts: number };
  readonly calibration: CalibrationCurve;
  readonly clipPolicy: "clamp" | "refuse";
  readonly unit?: string;
}

export interface CvDeviceInfo {
  readonly id: string;
  readonly name: string;
  readonly kind: "dc-coupled-interface" | "eurorack" | "sensor-interface" | "simulated";
  readonly channels: readonly CvChannelSpec[];
  readonly hardwareVerified: boolean;
}

export const CV_LIMITS = Object.freeze({
  minVolts: -10,
  maxVolts: 10,
  maxChannels: 32,
  maxCalibrationPoints: 64,
});

export function validateCvSpec(spec: CvChannelSpec): void {
  if (!spec.id) throw new LiveContractError("INVALID_CV", "CV channel id required");
  if (!Number.isInteger(spec.channel) || spec.channel < 0 || spec.channel >= CV_LIMITS.maxChannels) {
    throw new LiveContractError("INVALID_CV", `channel must be 0..${CV_LIMITS.maxChannels - 1}`);
  }
  if (!Number.isFinite(spec.minVolts) || !Number.isFinite(spec.maxVolts) || spec.minVolts < CV_LIMITS.minVolts || spec.maxVolts > CV_LIMITS.maxVolts || spec.minVolts >= spec.maxVolts) {
    throw new LiveContractError("INVALID_CV", `voltage range [${spec.minVolts}, ${spec.maxVolts}] invalid (bounds ±${CV_LIMITS.maxVolts})`);
  }
  if (!Number.isFinite(spec.safeIdleVolts) || spec.safeIdleVolts < spec.minVolts || spec.safeIdleVolts > spec.maxVolts) {
    throw new LiveContractError("INVALID_CV", "safeIdleVolts must lie inside the channel voltage range");
  }
  if (spec.calibration.kind === "piecewise") {
    const pts = spec.calibration.points;
    if (!pts || pts.length < 2 || pts.length > CV_LIMITS.maxCalibrationPoints) {
      throw new LiveContractError("INVALID_CALIBRATION", `piecewise calibration needs 2..${CV_LIMITS.maxCalibrationPoints} points`);
    }
    for (let i = 0; i < pts.length; i++) {
      if (!Number.isFinite(pts[i]!.volts) || !Number.isFinite(pts[i]!.value)) throw new LiveContractError("INVALID_CALIBRATION", "non-finite calibration point");
      if (i > 0 && pts[i]!.volts <= pts[i - 1]!.volts) throw new LiveContractError("INVALID_CALIBRATION", "calibration points must have ascending volts");
    }
  } else if (!Number.isFinite(spec.calibration.offset ?? 0) || !Number.isFinite(spec.calibration.scale ?? 1)) {
    throw new LiveContractError("INVALID_CALIBRATION", "linear calibration scale/offset must be finite");
  }
  if (spec.pitchScaling && (!(spec.pitchScaling.voltsPerOctave > 0) || !Number.isFinite(spec.pitchScaling.referenceVolts))) {
    throw new LiveContractError("INVALID_CV", "pitchScaling requires positive voltsPerOctave and finite referenceVolts");
  }
}

export function calibrationValueAtVolts(curve: CalibrationCurve, volts: number): number {
  if (!Number.isFinite(volts)) throw new LiveContractError("INVALID_CV", "volts must be finite");
  if (curve.kind === "linear") return (curve.offset ?? 0) + (curve.scale ?? 1) * volts;
  const pts = curve.points!;
  if (volts <= pts[0]!.volts) return pts[0]!.value;
  const last = pts[pts.length - 1]!;
  if (volts >= last.volts) return last.value;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (volts >= a.volts && volts <= b.volts) {
      const t = (volts - a.volts) / (b.volts - a.volts);
      return a.value + (b.value - a.value) * t;
    }
  }
  return last.value;
}

/** Convert a MIDI note to pitch CV volts using explicit scaling/calibration. */
export function midiNoteToPitchVolts(spec: CvChannelSpec, midiNote: number): number {
  if (!Number.isFinite(midiNote)) throw new LiveContractError("INVALID_CV", "midiNote must be finite");
  const scaling = spec.pitchScaling ?? { voltsPerOctave: 1, referenceMidi: 69, referenceVolts: 0 };
  const volts = scaling.referenceVolts + ((midiNote - scaling.referenceMidi) / 12) * scaling.voltsPerOctave;
  return applyVoltagePolicy(spec, volts);
}

/** Convert pitch CV volts back to MIDI note (for CV input / sensor calibration). */
export function pitchVoltsToMidiNote(spec: CvChannelSpec, volts: number): number {
  const scaling = spec.pitchScaling ?? { voltsPerOctave: 1, referenceMidi: 69, referenceVolts: 0 };
  return scaling.referenceMidi + ((volts - scaling.referenceVolts) / scaling.voltsPerOctave) * 12;
}

export function applyVoltagePolicy(spec: CvChannelSpec, volts: number): number {
  if (!Number.isFinite(volts)) throw new LiveContractError("INVALID_CV", "voltage must be finite");
  if (volts < spec.minVolts || volts > spec.maxVolts) {
    if (spec.clipPolicy === "refuse") {
      throw new LiveContractError("CV_RANGE_REFUSED", `voltage ${volts.toFixed(4)}V outside [${spec.minVolts}, ${spec.maxVolts}]V on ${spec.id} (policy: refuse)`);
    }
    return volts < spec.minVolts ? spec.minVolts : spec.maxVolts;
  }
  return volts;
}

export interface CvBackend {
  readonly kind: CvDeviceInfo["kind"];
  writeVolts(channel: number, volts: number): Promise<{ readonly ok: boolean; readonly error?: string }>;
  readVolts(channel: number): Promise<number>;
  close?(): Promise<void>;
}

/** Clearly labelled simulated CV backend for tests/fixtures. */
export class SimulatedCvBackend implements CvBackend {
  readonly kind = "simulated" as const;
  private readonly outputs = new Map<number, number>();
  private readonly inputs = new Map<number, number>();
  readonly writes: { channel: number; volts: number }[] = [];

  async writeVolts(channel: number, volts: number): Promise<{ readonly ok: boolean; readonly error?: string }> {
    if (!Number.isFinite(volts) || volts < CV_LIMITS.minVolts || volts > CV_LIMITS.maxVolts) {
      return { ok: false, error: `voltage ${String(volts)} outside ±${CV_LIMITS.maxVolts}V hardware guard` };
    }
    this.outputs.set(channel, volts);
    this.writes.push({ channel, volts });
    return { ok: true };
  }

  async readVolts(channel: number): Promise<number> {
    return this.inputs.get(channel) ?? 0;
  }

  setInput(channel: number, volts: number): void {
    this.inputs.set(channel, volts);
  }

  output(channel: number): number {
    return this.outputs.get(channel) ?? 0;
  }

  async close(): Promise<void> {
    this.outputs.clear();
  }
}

export class CvInterface {
  readonly device: CvDeviceInfo;
  private readonly backend: CvBackend;
  private readonly specs: Map<string, CvChannelSpec>;
  private connected = true;
  private writes = 0;
  private refusals = 0;
  private readonly lastError: string | null = null;

  constructor(device: CvDeviceInfo, backend: CvBackend) {
    if (device.channels.length > CV_LIMITS.maxChannels) throw new LiveContractError("INVALID_CV", "too many CV channels");
    for (const spec of device.channels) validateCvSpec(spec);
    this.device = device;
    this.backend = backend;
    this.specs = new Map(device.channels.map((c) => [c.id, c]));
  }

  channel(id: string): CvChannelSpec {
    const spec = this.specs.get(id);
    if (!spec) throw new LiveContractError("UNKNOWN_CV_CHANNEL", `no CV channel '${id}'`);
    return spec;
  }

  async write(id: string, volts: number): Promise<{ readonly ok: boolean; readonly error?: string }> {
    const spec = this.channel(id);
    if (!this.connected) {
      this.refusals += 1;
      return { ok: false, error: "CV device disconnected; output refused" };
    }
    let bounded: number;
    try {
      bounded = applyVoltagePolicy(spec, volts);
    } catch (err) {
      this.refusals += 1;
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    const r = await this.backend.writeVolts(spec.channel, bounded);
    if (!r.ok) {
      this.refusals += 1;
      return r;
    }
    this.writes += 1;
    return { ok: true };
  }

  /** Safe idle: write safeIdleVolts on every channel when disconnecting. */
  async safeIdleAll(): Promise<{ readonly ok: boolean; readonly errors: readonly string[] }> {
    const errors: string[] = [];
    for (const spec of this.device.channels) {
      const r = await this.backend.writeVolts(spec.channel, spec.safeIdleVolts);
      if (!r.ok) errors.push(`${spec.id}: ${r.error ?? "write failed"}`);
    }
    this.connected = false;
    return { ok: errors.length === 0, errors };
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    await this.safeIdleAll();
  }

  get stats(): { readonly connected: boolean; readonly writes: number; readonly refusals: number; readonly lastError: string | null; readonly hardwareVerified: boolean } {
    return { connected: this.connected, writes: this.writes, refusals: this.refusals, lastError: this.lastError, hardwareVerified: this.device.hardwareVerified };
  }
}

// ---------------------------------------------------------------------------
// Universal controller mapping
// ---------------------------------------------------------------------------

export type ControllerSourceKind = "midi_cc" | "midi_note" | "midi_pitchbend" | "osc" | "hid" | "serial" | "pedal";

export interface ControllerSource {
  readonly kind: ControllerSourceKind;
  /** For MIDI: channel + controller/note. For OSC: address. For HID/serial: id. */
  readonly channel?: number;
  readonly number?: number;
  readonly address?: string;
  readonly id?: string;
}

export type ResponseCurve = "linear" | "exp" | "log" | "scurve";

export interface ControllerParamMapping {
  readonly id: string;
  /** Artistic parameter identity, e.g. "sound.cutoff" | "graphics.brightness" | "lighting.master". */
  readonly target: string;
  readonly outMin: number;
  readonly outMax: number;
  readonly unit: string;
  readonly curve: ResponseCurve;
  /** Depth in [0,1] bounds the contribution; used by bipolar controls. */
  readonly depth?: number;
  /** Invert the normalized input (1 - x) before curve and out-range application. */
  readonly invert?: boolean;
}

export interface ControllerBinding {
  readonly id: string;
  readonly source: ControllerSource;
  /** Absolute controls report a position; relative controls report deltas. */
  readonly mode: "absolute" | "relative";
  /** Adjustable sensitivity multiplier for relative mode / deadband in absolute mode. */
  readonly sensitivity: number;
  /** [0,1] response deadband/hysteresis around the center. */
  readonly deadband?: number;
  /** Soft takeover prevents parameter jumps until input crosses the current target value. */
  readonly softTakeover?: boolean;
  /** Smoothing/slew limiting in ms (0 = off). */
  readonly smoothingMs: number;
  /** Maximum change per second in normalized units for slew limiting. */
  readonly maxRatePerSec: number;
  readonly mappings: readonly ControllerParamMapping[];
  readonly feedback?: { readonly kind: "led" | "display" | "motor"; readonly source?: string };
}

export interface ControllerMapDocument {
  readonly schema: "simon.connect.controller-map.v1";
  readonly name: string;
  readonly bindings: readonly ControllerBinding[];
  readonly createdAt?: string;
}

export interface ControllerInputEvent {
  readonly source: ControllerSource;
  /** Normalized [0,1] for absolute, or signed delta for relative. */
  readonly value: number;
  readonly hostMs?: number;
}

export interface MappedParamValue {
  readonly bindingId: string;
  readonly target: string;
  readonly value: number;
  readonly unit: string;
  readonly normalized: number;
}

export interface ControllerRuntimeState {
  /** Last smoothed normalized value per binding. */
  readonly value: number;
  /** Target values for soft takeover (per target). */
  readonly targetValues: Readonly<Record<string, number>>;
  readonly lastHostMs: number;
  /** Whether soft takeover is currently latched (engaged). */
  readonly engaged: boolean;
  readonly lastInput: number;
}

export function controllerSourceKey(source: ControllerSource): string {
  return [source.kind, source.channel ?? "", source.number ?? "", source.address ?? "", source.id ?? ""].join(":");
}

export function applyResponseCurve(curve: ResponseCurve, x: number): number {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  switch (curve) {
    case "linear":
      return t;
    case "exp":
      return t * t;
    case "log":
      return Math.sqrt(t);
    case "scurve":
      return t * t * (3 - 2 * t);
  }
}

export function validateControllerMap(doc: ControllerMapDocument): { readonly ok: true } | { readonly ok: false; readonly errors: readonly string[] } {
  const errors: string[] = [];
  if (doc.schema !== "simon.connect.controller-map.v1") errors.push("schema must be simon.connect.controller-map.v1");
  if (!doc.name) errors.push("name required");
  if (!Array.isArray(doc.bindings) || doc.bindings.length === 0 || doc.bindings.length > 256) errors.push("bindings must contain 1..256 entries");
  const ids = new Set<string>();
  for (const b of doc.bindings) {
    if (!b.id) errors.push("binding id required");
    if (ids.has(b.id)) errors.push(`duplicate binding id '${b.id}'`);
    ids.add(b.id);
    if (!(b.sensitivity > 0) || !Number.isFinite(b.sensitivity)) errors.push(`binding '${b.id}': sensitivity must be positive finite`);
    if (!(b.maxRatePerSec > 0) || !Number.isFinite(b.maxRatePerSec)) errors.push(`binding '${b.id}': maxRatePerSec must be positive finite`);
    if (!Number.isFinite(b.smoothingMs) || b.smoothingMs < 0) errors.push(`binding '${b.id}': smoothingMs must be >= 0`);
    if (!Array.isArray(b.mappings) || b.mappings.length === 0 || b.mappings.length > 16) errors.push(`binding '${b.id}': mappings must contain 1..16 entries`);
    for (const m of b.mappings) {
      if (!m.target) errors.push(`binding '${b.id}': mapping target required`);
      if (!Number.isFinite(m.outMin) || !Number.isFinite(m.outMax)) errors.push(`binding '${b.id}': mapping bounds must be finite`);
      if (m.outMax < m.outMin) errors.push(`binding '${b.id}': outMax < outMin`);
      if (m.invert !== undefined && typeof m.invert !== "boolean") errors.push(`binding '${b.id}': invert must be boolean`);
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/**
 * Universal controller router: learns/matches physical controls, converts
 * absolute/relative input to one or more coherent artistic parameters with
 * response curves, soft takeover, smoothing and slew limiting, and reports the
 * feedback value to send back to a display/LED/motorized control.
 */
export class UniversalControllerRouter {
  private map: ControllerMapDocument;
  private readonly states = new Map<string, ControllerRuntimeState>();
  private readonly bySource = new Map<string, ControllerBinding[]>();
  private learned: ControllerSource | null = null;

  constructor(map: ControllerMapDocument) {
    const checked = validateControllerMap(map);
    if (!checked.ok) throw new LiveContractError("INVALID_CONTROLLER_MAP", checked.errors.join("; "));
    this.map = map;
    for (const b of map.bindings) {
      const key = controllerSourceKey(b.source);
      const list = this.bySource.get(key) ?? [];
      list.push(b);
      this.bySource.set(key, list);
    }
  }

  get document(): ControllerMapDocument {
    return this.map;
  }

  /** MIDI/OSC learn: arm discovery of the next control moved. */
  beginLearn(): void {
    this.learned = null;
  }

  /** Observe a control movement; if learning, capture it as the learned source. */
  observeForLearn(event: ControllerInputEvent): ControllerSource | null {
    if (!Number.isFinite(event.value)) return this.learned;
    this.learned = event.source;
    return this.learned;
  }

  get learnedSource(): ControllerSource | null {
    return this.learned;
  }

  /** Bind a learned source to one or more artistic parameters. */
  assignLearned(binding: Omit<ControllerBinding, "source">, source?: ControllerSource): { readonly ok: true; readonly document: ControllerMapDocument } | { readonly ok: false; readonly error: string } {
    const src = source ?? this.learned;
    if (!src) return { ok: false, error: "no learned control source; move a control first" };
    const next: ControllerMapDocument = {
      ...this.map,
      bindings: [...this.map.bindings.filter((b) => b.id !== binding.id), { ...binding, source: src }],
    };
    const checked = validateControllerMap(next);
    if (!checked.ok) return { ok: false, error: checked.errors.join("; ") };
    this.map = next;
    this.reindex();
    return { ok: true, document: next };
  }

  private reindex(): void {
    this.bySource.clear();
    for (const b of this.map.bindings) {
      const key = controllerSourceKey(b.source);
      const list = this.bySource.get(key) ?? [];
      list.push(b);
      this.bySource.set(key, list);
    }
  }

  /** Process one control event; emits mapped parameter values for all bound targets. */
  handleInput(event: ControllerInputEvent): readonly MappedParamValue[] {
    if (!Number.isFinite(event.value)) return [];
    const bindings = this.bySource.get(controllerSourceKey(event.source)) ?? [];
    const outputs: MappedParamValue[] = [];
    for (const binding of bindings) {
      const stateKey = binding.id;
      const prev = this.states.get(stateKey);
      const now = event.hostMs ?? 0;
      const dtMs = prev && event.hostMs !== undefined ? Math.max(0, now - prev.lastHostMs) : 0;
      let raw: number;
      if (binding.mode === "relative") {
        const base = prev?.value ?? 0.5;
        raw = base + event.value * binding.sensitivity;
      } else {
        raw = event.value;
      }
      raw = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      // Slew limiting before smoothing.
      if (prev && dtMs > 0) {
        const maxDelta = (binding.maxRatePerSec * dtMs) / 1000;
        if (raw > prev.value + maxDelta) raw = prev.value + maxDelta;
        else if (raw < prev.value - maxDelta) raw = prev.value - maxDelta;
      }
      let smoothed = raw;
      if (prev && binding.smoothingMs > 0 && dtMs > 0) {
        const alpha = 1 - Math.exp(-dtMs / binding.smoothingMs);
        smoothed = prev.value + (raw - prev.value) * alpha;
      }
      let engaged = prev?.engaged ?? !binding.softTakeover;
      const targetValues: Record<string, number> = { ...(prev?.targetValues ?? {}) };
      if (binding.softTakeover && !engaged) {
        // Engage only when the incoming control crosses an existing mapped target.
        let crossed = true;
        for (const m of binding.mappings) {
          const existing = targetValues[m.target];
          if (existing !== undefined) {
            const existingNorm = (existing - m.outMin) / (m.outMax - m.outMin || 1);
            if (Math.abs(smoothed - existingNorm) > 0.05) crossed = false;
          }
        }
        engaged = crossed;
      }
      const deadband = binding.deadband ?? 0;
      for (const m of binding.mappings) {
        if (deadband > 0 && Math.abs(smoothed - 0.5) < deadband && binding.mode === "absolute") continue;
        const curved = applyResponseCurve(m.curve, m.invert ? 1 - smoothed : smoothed);
        const depth = m.depth ?? 1;
        const value = m.outMin + (m.outMax - m.outMin) * curved * depth;
        outputs.push({ bindingId: binding.id, target: m.target, value, unit: m.unit, normalized: smoothed });
        targetValues[m.target] = value;
      }
      this.states.set(stateKey, { value: smoothed, targetValues, lastHostMs: now, engaged, lastInput: event.value });
    }
    return outputs;
  }

  /** Bidirectional feedback payload for LED/display/motorized controls (optional host send). */
  feedbackFor(bindingId: string): { readonly bindingId: string; readonly normalized: number; readonly feedbackKind: string } | null {
    const binding = this.map.bindings.find((b) => b.id === bindingId);
    const state = this.states.get(bindingId);
    if (!binding?.feedback || !state) return null;
    return { bindingId, normalized: state.value, feedbackKind: binding.feedback.kind };
  }

  exportMap(): string {
    return JSON.stringify(this.map);
  }

  static importMap(json: string): UniversalControllerRouter {
    const parsed = JSON.parse(json) as ControllerMapDocument;
    return new UniversalControllerRouter(parsed);
  }
}
