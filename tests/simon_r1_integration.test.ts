import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { DataBoundaryError } from "../src/core/data.js";
import { DEFAULT_LIMITS } from "../src/core/types.js";
import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { run } from "../src/host/minimal.js";
import { createConnectHost } from "../src/host/baby-connect-capabilities.js";
import { validateLiveEnvelope, LIVE_ENVELOPE_SCHEMA } from "../src/baby/connect/live/live-envelope.js";
import {
  BABY_CONNECT_ADAPTERS,
  BABY_CONNECT_LIBRARY,
  envelopeRecordToEvent,
} from "../src/baby/connect/library.js";
import { validateRealtimeEvent } from "../src/host/baby-sound-realtime-envelope.js";
import { createIntegratedBabyEcosystem } from "../src/baby/registry.js";
import { BABY_GRAPHICS_LIBRARY } from "../src/baby/graphics/index.js";

const baseEnvelope = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: LIVE_ENVELOPE_SCHEMA,
  seq: 1,
  onsetSample: 0,
  kind: "parameter",
  channel: 0,
  sourceId: "review",
  target: "sound.pan",
  value: -1,
  ...overrides,
});

const TIMEBASE = { tempoBpm: { n: 120, d: 1 }, meter: { num: 4, den: 4, beatUnit: "quarter" as const }, ppq: 480, sampleRate: 48000, fps: 24 };

type ParamSpec = {
  readonly name: string;
  readonly type: {
    readonly kind: string;
    readonly item?: ParamSpec["type"];
    readonly fields?: Record<string, ParamSpec["type"]>;
  };
  readonly min?: number;
  readonly max?: number;
  readonly integer?: boolean;
};

function literalFor(type: ParamSpec["type"], param: ParamSpec): string {
  switch (type.kind) {
    case "text":
      return "\"x\"";
    case "bool":
      return "true";
    case "num": {
      if (typeof param.min === "number" && typeof param.max === "number") {
        let v = Math.round((param.min + param.max) / 2);
        if (!param.integer) v = Number(((param.min + param.max) / 2).toFixed(3));
        return String(v);
      }
      return typeof param.min === "number" ? String(param.min) : "1";
    }
    case "list":
      return "[]";
    case "record": {
      const fields = Object.entries(type.fields ?? {});
      const body = fields.map(([name, fieldType]) => `${name}: ${literalFor(fieldType, { name: fieldType.kind, type: fieldType })}`).join(", ");
      return `{ ${body} }`;
    }
    default:
      return "0";
  }
}

const simonLiteral = (value: unknown): string =>
  typeof value === "string" ? JSON.stringify(value) : typeof value === "number" || typeof value === "boolean" ? String(value) : "0";

test("R1-F01: every advertised Connect host action uses a SIMON-parseable one-dot callable and plans an action", () => {
  const caps = BABY_CONNECT_ADAPTERS.capabilities;
  assert.ok(caps.size > 0, "Connect advertises host capabilities");
  const failures: string[] = [];
  for (const [name, cap] of caps) {
    if (!/^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z0-9_]+$/.test(name)) {
      failures.push(`${name}: not a one-dot SIMON callable name`);
      continue;
    }
    const params = ((cap as unknown as { parameters?: readonly ParamSpec[] }).parameters ?? []);
    const args = params.map((param) => literalFor(param.type, param)).join(", ");
    const source = `on go() -> list<action> {\n  [${name}(${args})]\n}`;
    const checked = check(source, { manifest: BABY_CONNECT_ADAPTERS });
    if (checked.status !== "valid") {
      failures.push(`${name}: check ${checked.status} ${JSON.stringify(checked.diagnostics).slice(0, 200)}`);
      continue;
    }
    const planned = plan(checked, "go", null, null);
    if (planned.ok !== true || planned.actions.length !== 1) {
      failures.push(`${name}: plan not ok/${planned.ok === true ? planned.actions.length : "error"}`);
    }
  }
  assert.deepEqual(failures, [], `advertised Connect actions parse/plan failures: ${failures.join(" | ")}`);
});

test("R1-F01: real Connect grant-checked check->plan->run causes state change, denies unchanged, labels unavailable devices", () => {
  const envelopeRecord = {
    schema: LIVE_ENVELOPE_SCHEMA,
    seq: 7,
    onsetSample: 0,
    kind: "parameter",
    channel: 0,
    sourceId: "review",
    has_offset: false,
    offsetInBlock: 0,
    has_key: false,
    key: 0,
    has_value: true,
    value: -1,
    has_target: true,
    target: "sound.pan",
    has_arrival_order: false,
    arrivalOrder: 0,
    has_id: false,
    id: "",
    has_stale_frames: false,
    staleAfterFrames: 0,
    has_priority: true,
    priority: -3,
    has_epoch: false,
    epoch: 0,
  };
  const recLiteral = `{ ${Object.entries(envelopeRecord).map(([key, value]) => `${key}: ${simonLiteral(value)}`).join(", ")} }`;
  const src = `on go() -> { state: num, actions: list<action> } {
    { state: 0, actions: [connect.clock_set_tempo(120), connect.envelope_dispatch(${recLiteral})] }
  }`;
  const checked = check(src, { manifest: BABY_CONNECT_ADAPTERS });
  assert.equal(checked.status, "valid", `check diagnostics: ${JSON.stringify(checked.diagnostics)}`);
  const planned = plan(checked, "go", null, null);
  assert.equal(planned.ok, true);
  if (!planned.ok) return;

  const host = createConnectHost({ timebase: TIMEBASE });
  const allowed = run({ ok: true, actions: planned.actions }, host.manifest, host.grants, host.executors);
  assert.equal(allowed.status, "ok");
  assert.equal(allowed.executedCount, 2);
  assert.deepEqual({ n: host.clock.liveTempoBpm!.n, d: host.clock.liveTempoBpm!.d }, { n: 120, d: 1 });
  assert.equal(host.dispatches.length, 1);
  assert.deepEqual({ accepted: host.dispatches[0]!.accepted, reason: host.dispatches[0]!.reason }, { accepted: true, reason: "" });

  const deniedHost = createConnectHost({ timebase: TIMEBASE });
  const noGrants = { allowedCapabilities: new Set<string>(), allowedEffects: new Set<string>(), maxActions: 256, maxPayloadBytes: 65536 };
  const denied = run({ ok: true, actions: planned.actions }, deniedHost.manifest, noGrants, deniedHost.executors);
  assert.equal(denied.status, "denied");
  assert.equal(denied.executedCount, 0);
  assert.equal(deniedHost.clock.liveTempoBpm, null, "denied tempo change has no effect");
  assert.equal(deniedHost.dispatches.length, 0, "denied dispatch has no admission effect");

  const midiChecked = check(`on go() -> list<action> { [connect.midi_open("port", 65535)] }`, { manifest: BABY_CONNECT_ADAPTERS });
  assert.equal(midiChecked.status, "valid");
  const midiPlanned = plan(midiChecked, "go", null, null);
  assert.equal(midiPlanned.ok, true);
  if (midiPlanned.ok) {
    const midi = run({ ok: true, actions: midiPlanned.actions }, host.manifest, host.grants, host.executors);
    assert.equal(midi.executedCount, 1);
    const result = midi.results[0] as { ok: boolean; code: string };
    assert.equal(result.ok, false);
    assert.equal(result.code, "DEVICE_UNAVAILABLE");
  }

  // Structured executor refusal for a state-gated action: capture start without a playing transport.
  const captureChecked = check(`on go() -> list<action> { [connect.capture_start(1)] }`, { manifest: BABY_CONNECT_ADAPTERS });
  assert.equal(captureChecked.status, "valid");
  const capturePlanned = plan(captureChecked, "go", null, null);
  assert.equal(capturePlanned.ok, true);
  if (capturePlanned.ok) {
    const capture = run({ ok: true, actions: capturePlanned.actions }, host.manifest, host.grants, host.executors);
    assert.equal(capture.executedCount, 1);
    const result = capture.results[0] as { ok: boolean; code: string };
    assert.equal(result.ok, false);
    assert.equal(result.code, "WRONG_STATE");
  }
});

test("R1-F02: Connect canonical admission and Sound consumer admission agree on the shared envelope corpus", () => {
  const fixturePath = path.join(process.cwd(), "tests", "fixtures", "live-envelope-v1-fixture.json");
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as { envelopes: unknown[] };
  const cases: { label: string; envelope: Record<string, unknown> }[] = [
    { label: "base signed parameter value -1", envelope: baseEnvelope() },
    { label: "empty sourceId", envelope: baseEnvelope({ sourceId: "" }) },
    { label: "long sourceId", envelope: baseEnvelope({ sourceId: "s".repeat(1024) }) },
    { label: "wrong-typed sourceId", envelope: baseEnvelope({ sourceId: 7 }) },
    { label: "negative staleAfterFrames", envelope: baseEnvelope({ staleAfterFrames: -1 }) },
    { label: "huge priority", envelope: baseEnvelope({ priority: 1e12 }) },
    { label: "long id", envelope: baseEnvelope({ id: "x".repeat(1024) }) },
    { label: "signed priority and arrivalOrder", envelope: baseEnvelope({ priority: -3, arrivalOrder: -2 }) },
    { label: "zero staleAfterFrames", envelope: baseEnvelope({ staleAfterFrames: 0 }) },
    { label: "epoch 0", envelope: baseEnvelope({ epoch: 0 }) },
    { label: "bad schema", envelope: baseEnvelope({ schema: "other" }) },
    { label: "negative seq", envelope: baseEnvelope({ seq: -1 }) },
    { label: "negative onsetSample", envelope: baseEnvelope({ onsetSample: -1 }) },
    { label: "channel out of range", envelope: baseEnvelope({ channel: 16 }) },
    { label: "negative offsetInBlock", envelope: baseEnvelope({ offsetInBlock: -1 }) },
    { label: "offsetInBlock boundary", envelope: baseEnvelope({ offsetInBlock: 8192 }) },
    { label: "offsetInBlock over limit", envelope: baseEnvelope({ offsetInBlock: 8193 }) },
    { label: "unknown kind", envelope: baseEnvelope({ kind: "wobble" }) },
    { label: "pitchBend upper valid", envelope: baseEnvelope({ kind: "pitchBend", target: undefined, value: 16383 }) },
    { label: "pitchBend over max", envelope: baseEnvelope({ kind: "pitchBend", target: undefined, value: 16384 }) },
    { label: "pitchBend with key", envelope: baseEnvelope({ kind: "pitchBend", target: undefined, key: 60, value: 100 }) },
    { label: "polyPressure key boundary", envelope: baseEnvelope({ kind: "polyPressure", target: undefined, key: 127, value: 100 }) },
    { label: "polyPressure key out of range", envelope: baseEnvelope({ kind: "polyPressure", target: undefined, key: 128, value: 100 }) },
    { label: "mute value 2", envelope: baseEnvelope({ kind: "mute", target: undefined, value: 2 }) },
    { label: "mute valid 1", envelope: baseEnvelope({ kind: "mute", target: undefined, value: 1 }) },
    { label: "empty target", envelope: baseEnvelope({ target: "" }) },
    { label: "long target", envelope: baseEnvelope({ target: "t".repeat(257) }) },
    { label: "key-addressed parameter", envelope: baseEnvelope({ target: undefined, key: 60, value: 0.5 }) },
  ];
  fixture.envelopes.forEach((env, index) => {
    cases.push({ label: `fixture[${index}]`, envelope: env as Record<string, unknown> });
  });

  const mismatches: string[] = [];
  for (const { label, envelope } of cases) {
    const connectError = validateLiveEnvelope(envelope as never);
    const soundError = validateRealtimeEvent(envelope);
    if ((connectError === null) !== (soundError === null)) {
      mismatches.push(`${label}: connect=${connectError ?? "valid"} sound=${soundError ?? "valid"}`);
    }
  }
  assert.deepEqual(mismatches, [], `admission parity mismatches: ${mismatches.join(" | ")}`);
  assert.equal(validateLiveEnvelope(baseEnvelope() as never), null, "base signed parameter envelope is canonically valid");
  assert.equal(validateRealtimeEvent(baseEnvelope()), null, "base signed parameter envelope is Sound-admitted");
});

test("R1-F03: explicit-presence envelope record projection is lossless for signed values, absences and SIMON callability", () => {
  const fullPresent = {
    schema: LIVE_ENVELOPE_SCHEMA,
    seq: 7,
    onsetSample: 0,
    kind: "parameter",
    channel: 0,
    sourceId: "review",
    has_offset: true,
    offsetInBlock: 0,
    has_key: false,
    key: 0,
    has_value: true,
    value: -1,
    has_target: true,
    target: "sound.pan",
    has_arrival_order: true,
    arrivalOrder: -2,
    has_id: true,
    id: "env-1",
    has_stale_frames: true,
    staleAfterFrames: 0,
    has_priority: true,
    priority: -3,
    has_epoch: true,
    epoch: 0,
  };
  const projected = envelopeRecordToEvent(fullPresent);
  assert.equal(projected.reject, null);
  assert.equal(projected.event.value, -1, "signed parameter value -1 is preserved, not dropped as absent sentinel");
  assert.equal(projected.event.priority, -3, "signed priority preserved");
  assert.equal(projected.event.arrivalOrder, -2, "signed arrivalOrder preserved");
  assert.equal(projected.event.offsetInBlock, 0);
  assert.equal(projected.event.id, "env-1");
  assert.equal(projected.event.staleAfterFrames, 0);
  assert.equal(projected.event.epoch, 0);
  assert.equal(validateLiveEnvelope(projected.event), null);
  assert.equal(validateRealtimeEvent(projected.event), null);

  const absentOptional = {
    ...fullPresent,
    has_offset: false,
    has_arrival_order: false,
    has_id: false,
    has_stale_frames: false,
    has_priority: false,
    has_epoch: false,
  };
  const projectedAbsent = envelopeRecordToEvent(absentOptional);
  assert.equal(projectedAbsent.reject, null);
  assert.equal(projectedAbsent.event.offsetInBlock, undefined);
  assert.equal(projectedAbsent.event.arrivalOrder, undefined);
  assert.equal(projectedAbsent.event.id, undefined);
  assert.equal(projectedAbsent.event.staleAfterFrames, undefined);
  assert.equal(projectedAbsent.event.priority, undefined);
  assert.equal(projectedAbsent.event.epoch, undefined);
  assert.equal(projectedAbsent.event.value, -1);
  assert.equal(validateLiveEnvelope(projectedAbsent.event), null);
  assert.equal(validateRealtimeEvent(projectedAbsent.event), null);

  const recLiteral = `{ ${Object.entries(fullPresent).map(([key, value]) => `${key}: ${simonLiteral(value)}`).join(", ")} }`;
  const checked = check(
    `on go() -> { state: { ok: bool, error: text }, actions: list<action> } { { state: connect.envelope_check(${recLiteral}), actions: [] } }`,
    { manifest: REFERENCE_MANIFEST, libraries: [BABY_CONNECT_LIBRARY] }
  );
  assert.equal(checked.status, "valid", `check diagnostics: ${JSON.stringify(checked.diagnostics)}`);
  const planned = plan(checked, "go", null, null);
  assert.equal(planned.ok, true);
  if (planned.ok) assert.deepEqual(planned.state, { ok: true, error: "" });
});
test("R1 integration: interpreter fuel/allocation exhaustion is structured; prefreeze material ops discover/invoke/refuse", () => {
  const fuelSrc = `
fn noop(x: num) -> num { x + 1 }
on run_big() -> { state: num, actions: list<action> } {
  { state: len(map(range(0, 500), noop)), actions: [] }
}`;
  const checked = check(fuelSrc, { manifest: REFERENCE_MANIFEST });
  assert.equal(checked.status, "valid");
  const lowFuel = plan(checked, "run_big", null, null, { maxFuel: 100 });
  assert.equal(lowFuel.ok, false);
  if (!lowFuel.ok) assert.equal(lowFuel.error.code, "FUEL_EXHAUSTED");
  const lowAlloc = plan(checked, "run_big", null, null, { maxAllocations: 1 });
  assert.equal(lowAlloc.ok, false);
  if (!lowAlloc.ok) assert.equal(lowAlloc.error.code, "ALLOCATION_LIMIT");

  const eco = createIntegratedBabyEcosystem();
  for (const name of ["gfx.material_controls", "gfx.material_field_create", "gfx.material_step", "gfx.material_checkpoint_export", "gfx.material_checkpoint_import"]) {
    const entry = eco.ecosystem.entries.find((e) => e.moduleId === "baby.graphics" && e.name === name);
    assert.ok(entry, `${name} discoverable in shared catalogue`);
    assert.match(entry.signature, /->/);
    assert.equal(entry.authority.requiresGrant, false);
  }
  const materialFn = (name: string) => {
    const f = BABY_GRAPHICS_LIBRARY.functions.find((candidate) => candidate.name === name);
    assert.ok(f, `missing callable ${name}`);
    return f!;
  };
  const controls = materialFn("gfx.material_controls").impl([], ctxFor());
  assert.equal(Array.isArray(controls) && controls.length, 5);
  const create = materialFn("gfx.material_field_create");
  const field = create.impl([8, 6, 11, 0.5], ctxFor()) as { width: number; height: number; density: number[] };
  assert.equal(field.width, 8);
  assert.equal(field.height, 6);
  assert.equal(field.density.length, 48);
  assert.throws(
    () => create.impl([41, 8, 1, 0.5], ctxFor()),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT"
  );
  assert.throws(
    () => create.impl([40, 40, 1, 0.5], ctxFor()),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "SIZE_LIMIT"
  );
});

function ctxFor() {
  return { burnFuel: () => {}, alloc: () => {}, limits: { ...DEFAULT_LIMITS } };
}
