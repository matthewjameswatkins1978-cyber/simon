/**
 * baby.connect — framework contribution, subpatch reuse and
 * recording/replay tests (SIMON-BABY-CONNECT-001 increment 4).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { TYPE_NUM } from "../src/core/types.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { STD_TIME } from "../src/stdlib/time.js";
import {
  validateCreativeComponentContract,
  type PortSpec,
  type Timebase,
} from "../src/baby/shared/index.js";
import {
  BABY_CONNECT_CONTRIBUTION,
  BABY_CONNECT_MANIFEST_DIGEST,
  ALL_BUILTIN_COMPONENTS,
  connectRegistry,
} from "../src/baby/connect/index.js";
import { envelopeCheckValue, TYPE_ENVELOPE_RECORD } from "../src/baby/connect/library.js";
import { BABY_CONNECT_ADAPTERS } from "../src/baby/connect/library.js";
import { LIVE_ENVELOPE_SCHEMA, type LiveEnvelopeEvent } from "../src/baby/connect/live/live-envelope.js";
import { DEFAULT_LIMITS, type PureFnContext, type SimonType, type SimonValue } from "../src/core/types.js";
import { defineSubpatch, composeSubpatch } from "../src/baby/connect/subpatch.js";
import {
  fingerprintRequest,
  recordExecution,
  verifyReplay,
  RECORDING_SCHEMA,
} from "../src/baby/connect/record.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
import type { ConnectComponentContract, ConnectNode, PatchGraph } from "../src/baby/connect/types.js";
import { BABY_CONNECT_LIBRARY } from "../src/baby/connect/library.js";
import { createConnectHost, BoundedReceiptLog, type ConnectActionResult } from "../src/host/baby-connect-capabilities.js";
import { run } from "../src/host/runner.js";
import type { HostGrants } from "../src/host/runner.js";

const TIMEBASE: Timebase = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};

function port(spec: Partial<PortSpec> & { name: string; direction: "in" | "out" }): PortSpec {
  return {
    simonType: TYPE_NUM,
    signalKind: "control",
    rate: "control",
    unit: "none",
    cardinality: "single",
    required: false,
    ...spec,
  } as PortSpec;
}

function component(
  componentId: string,
  inputs: readonly PortSpec[],
  outputs: readonly PortSpec[],
  extra: Partial<ConnectComponentContract> = {}
): ConnectComponentContract {
  return {
    componentId,
    version: "0.1.0",
    implementationDigest: "sha256:3333333333333333333333333333333333333333333333333333333333333333",
    framework: "connect",
    purpose: "test fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
    ...extra,
  };
}

function node(id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode {
  return { id, componentId, kind: "processor", params: {}, ...extra };
}

const SRC = component("baby.connect.test_src", [], [port({ name: "out", direction: "out", unit: "none" })]);
const DST = component("baby.connect.test_dst", [port({ name: "in", direction: "in", unit: "none" })], []);
const REG = connectRegistry([SRC, DST]);
const SRC_KERNEL: NodeKernel = () => new Map<string, SignalValue>([["out", 60]]);
const DST_KERNEL: NodeKernel = (inputs) => new Map<string, SignalValue>([["out", inputs.get("in") ?? null]]);

// ---------------------------------------------------------------------------
// Framework contribution
// ---------------------------------------------------------------------------

test("BABY_CONNECT_CONTRIBUTION registers every built-in as a validated overlay", () => {
  const contribution = BABY_CONNECT_CONTRIBUTION;
  assert.equal(contribution.framework, "connect");
  assert.equal(contribution.pureLibraries.length, 1, "finite Connect ops projected through the shared pipeline (SIMON-02-INTEGRATE-001); no competing registry");
  assert.equal(contribution.pureLibraries[0]!.id, "baby.connect");
  assert.ok(contribution.capabilities && contribution.capabilities.capabilities.size >= 5, "granted host adapters projected as host-scoped capability entries");
  assert.equal(Object.keys(contribution.overlays).length, ALL_BUILTIN_COMPONENTS.length);
  assert.equal(ALL_BUILTIN_COMPONENTS.length, 25, "5 graph components + 20 adapters");
  assert.equal(typeof BABY_CONNECT_MANIFEST_DIGEST, "string");
  assert.match(BABY_CONNECT_MANIFEST_DIGEST, /^sha256:[0-9a-f]{64}$/);

  for (const contract of ALL_BUILTIN_COMPONENTS) {
    const overlay = contribution.overlays[contract.componentId];
    assert.ok(overlay, `missing overlay for ${contract.componentId}`);
    assert.deepEqual(overlay.creative, contract);
    const errors = validateCreativeComponentContract(contract);
    assert.deepEqual(errors, [], `contract ${contract.componentId} invalid: ${errors.join("; ")}`);
    assert.ok(overlay.failureCodes && overlay.failureCodes.length > 10);
  }
});

test("baby.connect@1 projection: pure ops are finite, refusals structured, capabilities host-scoped", () => {
  const lib = BABY_CONNECT_LIBRARY;
  assert.equal(lib.id, "baby.connect");
  assert.equal(lib.version, "1");
  assert.ok(lib.functions.length >= 4, "four finite pure ops");
  const ctx = (used: { fuel: number; alloc: number }): PureFnContext => ({
    burnFuel: (n) => void (used.fuel += n ?? 1),
    alloc: (n) => void (used.alloc += n ?? 1),
    limits: DEFAULT_LIMITS,
  });
  const used = { fuel: 0, alloc: 0 };
  const byName = (name: string) => lib.functions.find((f) => f.name === name)!;
  // envelope_priority: canonical ladder + structured refusal
  const prio = byName("connect.envelope_priority");
  assert.deepEqual(prio.impl(["mute"], ctx(used)), { ok: true, priority: 0, error: "" });
  assert.deepEqual(prio.impl(["noteOff"], ctx(used)), { ok: true, priority: 2, error: "" });
  const badKind = prio.impl(["wobble"], ctx(used)) as { ok: boolean; error: string };
  assert.equal(badKind.ok, false);
  assert.match(badKind.error, /unknown kind 'wobble'/);
  const mute = { schema: LIVE_ENVELOPE_SCHEMA, seq: 11, onsetSample: 0, kind: "mute", channel: 0, sourceId: "console", has_value: true, value: 1 } as unknown as LiveEnvelopeEvent;
  const okReport = envelopeCheckValue(mute, ctx(used)) as { ok: boolean; error: string };
  assert.equal(okReport.ok, true, `canonical presence-form mute must pass: ${okReport.error}`);
  const badMute = { ...mute, value: 2 } as unknown as LiveEnvelopeEvent;
  const badReport = envelopeCheckValue(badMute, ctx(used)) as { ok: boolean; error: string };
  assert.equal(badReport.ok, false);
  assert.match(badReport.error, /value 0 \(unmute\) or 1 \(mute\)/);
  assert.equal((envelopeCheckValue("nope", ctx(used)) as { ok: boolean }).ok, false); // non-record structured refusal
  // burns fuel: the impls are accountable pure functions, not free decorations
  const before = used.fuel;
  prio.impl(["mute"], ctx(used));
  assert.ok(used.fuel > before);
  // envelope_stale mirrors contract staleness rule
  const stale = byName("connect.envelope_stale");
  assert.equal(stale.impl([0, 4801, 4800], ctx(used)), true);
  assert.equal(stale.impl([0, 4800, 4800], ctx(used)), false);
  assert.equal(stale.impl([0, Number.NaN, 4800], ctx(used)), true);
  // mask_frame bounds
  const mask = byName("connect.mask_frame");
  assert.deepEqual(mask.impl([0, 128], ctx(used)), { ok: true, error: "" });
  assert.equal((mask.impl([128, 128], ctx(used)) as { ok: boolean }).ok, false);
  assert.ok(used.fuel > 0, "fuel charged");
  // canonical record type carries the final v1 field names only
  const fields = Object.keys((TYPE_ENVELOPE_RECORD as Extract<SimonType, { kind: "record" }>).fields);
  for (const f of ["schema", "seq", "onsetSample", "kind", "channel", "sourceId", "priority", "epoch"]) assert.ok(fields.includes(f), `field ${f}`);
  // capability entries: host-scoped grants with explicit params/units, result action
  const caps = BABY_CONNECT_CONTRIBUTION.capabilities!.capabilities;
  for (const [name, c] of caps) {
    assert.equal(c.result, "action");
    assert.match(c.effect, /^live\./);
    assert.ok(c.version === "1");
    // R1-F01: one namespace separator only (grammar-compatible names).
    assert.equal((name.match(/\./g) ?? []).length, 1, `capability name ${name} must be one-dot`);
    assert.ok(name.startsWith("connect."));
    void c;
  }
});

test("R1-F01/F03: connect.* actions check, plan and run with grants; deny without grants; lossless envelope dispatch", () => {
  const envelopeRecord = `{ schema: "simon.connect.live-envelope.v1", seq: 7, onsetSample: 0, kind: "parameter", channel: 0, sourceId: "review", has_offset: false, offsetInBlock: 0, has_key: false, key: 0, has_value: true, value: -1, has_target: true, target: "sound.pan", has_arrival_order: false, arrivalOrder: 0, has_id: false, id: "", has_stale_frames: false, staleAfterFrames: 0, has_priority: true, priority: -3, has_epoch: false, epoch: 0 }`;
  const src = `on go() -> { state: num, actions: list<action> } {
  { state: 0, actions: [connect.clock_set_tempo(120), connect.envelope_dispatch(${envelopeRecord})] }
}`;
  const checked = check(src, { manifest: BABY_CONNECT_ADAPTERS });
  assert.equal(checked.diagnostics.length, 0, `SIMON check must accept one-dot names: ${JSON.stringify(checked.diagnostics)}`);
  // plan and execute the REAL actions on the wired host (grants on -> state changes)
  const host = createConnectHost({ timebase: { tempoBpm: { n: 120, d: 1 }, meter: { num: 4, den: 4, beatUnit: "quarter" as const }, ppq: 480, sampleRate: 48000, fps: 24 } });
  assert.equal(checked.status, "valid");
  const planned = plan(checked, "go");
  assert.ok(planned.ok, `plan must succeed: ${JSON.stringify((planned as { error?: unknown }).error)}`);
  const runOk = run({ ok: true, actions: planned.actions }, host.manifest, host.grants, host.executors);
  assert.equal(runOk.status, "ok");
  assert.equal(runOk.executedCount, 2);
  // actual state change: live tempo override applied, envelope admitted (dispatch log)
  assert.deepEqual({ bpm: host.clock.liveTempoBpm!.n, dd: host.clock.liveTempoBpm!.d }, { bpm: 120, dd: 1 });
  assert.equal(host.dispatches.length, 1, "one dispatch attempt logged");
  assert.deepEqual({ accepted1: host.dispatches[0]!.accepted, reason1: host.dispatches[0]!.reason }, { accepted1: true, reason1: "" });
  // deny path: revoked grants -> zero effects, unchanged state
  const hostDenied = createConnectHost({ timebase: { tempoBpm: { n: 120, d: 1 }, meter: { num: 4, den: 4, beatUnit: "quarter" as const }, ppq: 480, sampleRate: 48000, fps: 24 } });
  const noGrants: HostGrants = { allowedCapabilities: new Set(), allowedEffects: new Set(), maxActions: 256, maxPayloadBytes: 65536 };
  const runDenied = run({ ok: true, actions: planned.actions }, hostDenied.manifest, noGrants, hostDenied.executors);
  assert.equal(runDenied.status, "denied");
  assert.equal(runDenied.executedCount, 0);
  assert.equal(hostDenied.clock.liveTempoBpm, null); // tempo unchanged
  assert.equal(hostDenied.dispatches.length, 0); // no admission attempts
});

test("R2-F01: capture_start honours requested count-in bars (1 vs 4 distinct starts), bounded fixture with recovery", () => {
  const TB = { tempoBpm: { n: 120, d: 1 }, meter: { num: 4, den: 4, beatUnit: "quarter" as const }, ppq: 480, sampleRate: 48000, fps: 24 };
  const host = createConnectHost({ timebase: TB });
  host.clock.start(0);
  const r1 = host.executors["connect.capture_start"]!([1]) as ConnectActionResult;
  assert.equal(r1.ok, true, r1.message);
  assert.match(r1.message, /1 bars; recording starts at beat 4\/1/);
  assert.equal(host.capture.captureState, "counting_in");
  // tick through the count-in with an authoritative bounded clock advance: 1 bar @ 120bpm, 4/4 = 2s = 2000 hostMs
  const reached = host.capture.tick(host.clock.snapshot(2000));
  assert.equal(reached.state, "recording");
  assert.equal(reached.recordingStarted, true);
  const stop = host.executors["connect.capture_stop"]!([]) as ConnectActionResult;
  assert.equal(stop.ok, true, stop.message);
  host.capture.resetToIdle();
  assert.equal(host.capture.captureState, "idle");
  assert.equal(host.capture.list().length, 1);
  const r4 = host.executors["connect.capture_start"]!([4]) as ConnectActionResult;
  assert.equal(r4.ok, true, r4.message);
  // 4 bars -> distinct start: 16/1 quarter-beats ahead
  assert.match(r4.message, /4 bars; recording starts at beat 16\/1/);
  const tick4 = host.capture.tick(host.clock.snapshot(2000)); // still inside count-in
  assert.notEqual(tick4.state, "recording");
  const dup = host.executors["connect.capture_start"]!([2]) as ConnectActionResult;
  assert.equal(dup.ok, false);
  assert.equal(dup.code, "WRONG_STATE");
  assert.equal(host.capture.list().length, 1); // no second take while busy
  host.capture.cancel();
});

test("R2-F02: receipt retention is bounded under sustained load including refusals; monotonic seq; explicit drain", () => {
  const log = new BoundedReceiptLog(8);
  const accepted = () => log.add({ accepted: true, reason: "" });
  const refused = () => log.add({ accepted: false, reason: "stale_seq" });
  for (let i = 0; i < 30; i++) { accepted(); refused(); } // 60 attempts, mixed outcomes
  assert.equal(log.total, 60, "monotonic counter survives overflow window");
  assert.equal(log.all.length, 8, "retention is strictly bounded");
  assert.equal(log.overflowDropped, 52, "dropped oldest counted, not lost silently");
  const seqs = log.all.map((r) => r.seq);
  assert.deepEqual(seqs, seqs.slice().sort((a, b) => a - b), "retained receipts remain in monotonic order");
  assert.equal(log.all[0]!.seq, 52); // oldest retained is the (60-8)th
  const drained = log.drain();
  assert.equal(drained.retained.length, 8);
  assert.equal(drained.overflowDropped, 52);
  assert.equal(drained.totalIssued, 60);
  assert.equal(log.all.length, 0);
  assert.equal(log.overflowDropped, 0); // counters cleared with the window
  // refusal path alone also bounded: sustained refusals never grow the window
  for (let i = 0; i < 25; i++) refused();
  assert.equal(log.all.length, 8);
  assert.equal(log.total, 85);
});

test("contribution Layer C examples are executable Simon sources, not concepts", () => {
  const stdById = new Map([[STD_TIME.id, STD_TIME]]);
  for (const example of BABY_CONNECT_CONTRIBUTION.examples) {
    const libraries = example.libraries.map((id) => {
      const lib = stdById.get(id);
      assert.ok(lib, `example declares unknown library '${id}'`);
      return lib!;
    });
    const result = check(example.source, { manifest: REFERENCE_MANIFEST, libraries });
    assert.equal(result.status, example.expectedStatus, `example '${example.title}' status ${result.status}`);
    assert.equal(typeof example.event, "string");
  }
  assert.equal(STD_TIME.id, "std.time");

  for (const doc of BABY_CONNECT_CONTRIBUTION.docs) {
    assert.ok(doc.explanation.length > 40);
    assert.ok(doc.examples.length >= 1);
    assert.ok(doc.diagnosticsHints && doc.diagnosticsHints.length >= 1);
  }
});

// ---------------------------------------------------------------------------
// Reusable subpatches
// ---------------------------------------------------------------------------

test("subpatches compose into parent patches with deterministic namespaced ids", () => {
  const subgraph: PatchGraph = {
    nodes: [node("conv", "baby.connect.adapter.midi_to_hz")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const defined = defineSubpatch(
    { id: "gain", graph: subgraph, inputs: ["conv.in"], outputs: ["conv.out"] },
    REG
  );
  assert.equal(defined.ok, true, JSON.stringify(defined));
  if (!defined.ok) return;

  const parent: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 5,
  };
  const composed = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: { "conv.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "conv.out": { toNode: "dst", toPort: "in" } },
    },
    REG
  );
  assert.equal(composed.ok, true, JSON.stringify(composed));
  if (!composed.ok) return;
  assert.ok(composed.graph.nodes.some((n) => n.id === "gain.conv"));
  assert.ok(composed.graph.wires.some((w) => w.id === "gain.in_conv_in"));

  // The composed graph executes deterministically with the adapter semantics.
  const request: ExecuteRequest = {
    graph: composed.graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([
      ["baby.connect.test_src", SRC_KERNEL],
      ["baby.connect.test_dst", DST_KERNEL],
    ]),
    steps: 1,
  };
  const run = executePatch(request);
  assert.ok(run.ok, JSON.stringify(run));
  if (run.ok) {
    const hz = run.outputs["dst.out"];
    assert.ok(typeof hz === "number");
    assert.ok(Math.abs((hz as number) - 440 * Math.pow(2, (60 - 69) / 12)) < 1e-9);
  }

  // A second instance needs a distinct id; the same id collides deterministically.
  const again = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: { "conv.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "conv.out": { toNode: "dst", toPort: "in" } },
    },
    REG
  );
  assert.deepEqual(again, composed, "composition must be deterministic");

  const parentWithInstance = composed.ok ? composed.graph : parent;
  const collision = composeSubpatch(
    parentWithInstance,
    defined.subpatch,
    {
      inputs: { "conv.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "conv.out": { toNode: "dst", toPort: "in" } },
    },
    REG
  );
  assert.equal(collision.ok, false);
  if (!collision.ok) {
    assert.ok(collision.diagnostics.some((d) => d.code === "DUPLICATE_NODE"));
  }
});

test("subpatch definition and composition refuse malformed boundaries", () => {
  const subgraph: PatchGraph = {
    nodes: [node("conv", "baby.connect.adapter.midi_to_hz")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const badKey = defineSubpatch({ id: "gain", graph: subgraph, inputs: ["conv.nope"], outputs: ["conv.out"] }, REG);
  assert.equal(badKey.ok, false);
  if (!badKey.ok) assert.ok(badKey.diagnostics.some((d) => d.code === "UNKNOWN_PORT"));

  const overlapping = defineSubpatch({ id: "gain", graph: subgraph, inputs: ["conv.out"], outputs: ["conv.out"] }, REG);
  assert.equal(overlapping.ok, false);
  if (!overlapping.ok) assert.ok(overlapping.diagnostics.some((d) => d.code === "INVALID_REQUEST"));

  const dottedId = defineSubpatch({ id: "ga.in", graph: subgraph, inputs: ["conv.in"], outputs: ["conv.out"] }, REG);
  assert.equal(dottedId.ok, false);
  if (!dottedId.ok) assert.ok(dottedId.diagnostics.some((d) => d.code === "INVALID_REQUEST"));

  const defined = defineSubpatch({ id: "gain", graph: subgraph, inputs: ["conv.in"], outputs: ["conv.out"] }, REG);
  assert.ok(defined.ok);
  if (!defined.ok) return;
  const parent: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const unknownBoundary = composeSubpatch(
    parent,
    defined.subpatch,
    { inputs: { "conv.nope": { fromNode: "src", fromPort: "out" } } },
    REG
  );
  assert.equal(unknownBoundary.ok, false);
  if (!unknownBoundary.ok) assert.ok(unknownBoundary.diagnostics.some((d) => d.code === "UNKNOWN_PORT"));
});

// ---------------------------------------------------------------------------
// Recording and deterministic replay
// ---------------------------------------------------------------------------

test("recordings capture outcomes and replay verification is anti-ABA", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 7,
  };
  const request: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([
      ["baby.connect.test_src", SRC_KERNEL],
      ["baby.connect.test_dst", DST_KERNEL],
    ]),
    steps: 3,
  };
  const result = executePatch(request);
  assert.ok(result.ok);
  if (!result.ok) return;

  const recording = recordExecution(request, result);
  assert.ok(recording);
  assert.equal(recording.schema, RECORDING_SCHEMA);
  assert.equal(recording.traceHash, result.traceHash);
  assert.equal(recording.requestFingerprint, fingerprintRequest(request));

  // Exact replay verifies.
  assert.deepEqual(verifyReplay(recording, request), { ok: true });

  // A different request is refused as a mismatch (not silently compared).
  const different: ExecuteRequest = { ...request, steps: 4 };
  const mismatch = verifyReplay(recording, different);
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, "RECORDING_MISMATCH");

  // Tampered recorded trace cannot verify against the real execution.
  const tampered = { ...recording, traceHash: "sha256:0000000000000000000000000000000000000000000000000000000000000000" };
  const drift = verifyReplay(tampered, request);
  assert.equal(drift.ok, false);
  if (!drift.ok) assert.equal(drift.code, "REPLAY_FAILED");

  // Failed executions are never recorded as successes.
  const failed: ExecuteRequest = { ...request, steps: -1 };
  const failedResult = executePatch(failed);
  assert.equal(failedResult.ok, false);
  assert.equal(recordExecution(failed, failedResult), null);
});

test("recordings never carry authority: grants and host kernels are outside the fingerprint", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const kernels = new Map<string, NodeKernel>([
    ["baby.connect.test_src", SRC_KERNEL],
    ["baby.connect.test_dst", DST_KERNEL],
  ]);
  const a: ExecuteRequest = { graph, registry: REG, kernels, steps: 1, grants: [] };
  const b: ExecuteRequest = { graph, registry: REG, kernels, steps: 1, grants: ["audio.render_wav"] };
  assert.equal(fingerprintRequest(a), fingerprintRequest(b), "grants must not affect the data fingerprint");
  const runA = executePatch(a);
  const runB = executePatch(b);
  assert.ok(runA.ok && runB.ok);
  if (runA.ok && runB.ok) assert.equal(runA.traceHash, runB.traceHash);
});

test("contribution Layer C examples execute with expected results", () => {
  const stdById = new Map([[STD_TIME.id, STD_TIME]]);
  for (const example of BABY_CONNECT_CONTRIBUTION.examples) {
    const libraries = example.libraries.map((id) => stdById.get(id)!);
    const checked = check(example.source, { manifest: REFERENCE_MANIFEST, libraries });
    assert.equal(checked.status, "valid", `example '${example.title}' must compile`);
    const planResult = plan(checked, example.event!, null, 0);
    assert.equal(planResult.ok, true, `example '${example.title}' must plan`);
    if (planResult.ok) {
      assert.equal(typeof planResult.state, "number", `example '${example.title}' must return a numeric state`);
    }
  }
});