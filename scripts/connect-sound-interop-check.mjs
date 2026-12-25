/**
 * Cross-branch Connect → Sound live-envelope interoperability check
 * (SIMON-02-SOUND-REPAIR).
 *
 * Imports the ACTUAL Connect producer module (live-envelope.ts) from the
 * sibling checkout (CONNECT_DIR or ../simon-baby-connect), mints envelopes with
 * makeLiveEnvelope + LiveEnvelopeSequencer, validates them with Connect's
 * validateLiveEnvelope and drives:
 *   1. Sound's RealtimeEventQueue ordering + safety reservation (Node), and
 *   2. Sound's real AudioWorklet in Headless Chrome (browser, default on)
 * through the shared producer→worklet event path.
 *
 * Usage:
 *   node scripts/connect-sound-interop-check.mjs [--browser=true|false] [--emit-fixture=path]
 */
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const args = new Map(process.argv.slice(2).map((a) => {
  const i = a.indexOf("=");
  return i >= 0 ? [a.slice(0, i).replace(/^--/, ""), a.slice(i + 1)] : [a.replace(/^--/, ""), "true"];
}));
const runBrowser = String(args.get("browser") ?? "true") !== "false";
const emitFixture = args.get("emit-fixture") ?? null;
const useWorktreeProducer = String(args.get("producer") ?? "committed") === "worktree";
const repo = resolve(process.cwd());
const connectDir = resolve(args.get("connect-dir") ?? process.env.CONNECT_DIR ?? join(repo, "..", "simon-baby-connect"));
const connectEntry = join(connectDir, "src", "baby", "connect", "live", "live-envelope.ts");
if (!existsSync(connectEntry)) {
  console.error(`Connect live-envelope producer not found at ${connectEntry}; set CONNECT_DIR.`);
  process.exit(2);
}
const gitText = (cwd, gitArgs) => {
  try { return execFileSync("git", ["-C", cwd, ...gitArgs], { encoding: "utf8" }).trim(); } catch { return ""; }
};
const connectSha = gitText(connectDir, ["rev-parse", "HEAD"]);
const connectWorktreeDirty = gitText(connectDir, ["status", "--porcelain"]).length > 0;
const soundSha = gitText(repo, ["rev-parse", "HEAD"]);
const soundDirty = gitText(repo, ["status", "--porcelain"]).length > 0;

// Load the ACTUAL Connect producer source at the pinned commit: prefer the
// committed git blob (git show <sha>:path) so unrelated worktree edits in the
// sibling checkout can never leak into the verification, falling back to the
// worktree file only when git is unavailable.
let producerContents = null;
let usedCommittedBlob = false;
if (useWorktreeProducer) {
  producerContents = readFileSync(connectEntry, "utf8");
} else {
  try {
    producerContents = execFileSync("git", ["-C", connectDir, "show", `${connectSha}:src/baby/connect/live/live-envelope.ts`], { encoding: "utf8" });
    usedCommittedBlob = true;
  } catch { producerContents = readFileSync(connectEntry, "utf8"); }
}
const producerDir = mkdtempSync(join(tmpdir(), "simon-connect-producer-"));
const producerPath = join(producerDir, "live-envelope.ts");
writeFileSync(producerPath, producerContents);
const connectDirty = usedCommittedBlob ? false : connectWorktreeDirty;

// Bundle the pinned Connect producer module (esbuild in-memory).
const connectBuilt = await build({
  entryPoints: [producerPath], bundle: true, format: "esm", platform: "neutral",
  write: false, target: "es2022",
});
const connectCode = connectBuilt.outputFiles[0].text;
const connect = await import("data:text/javascript;base64," + Buffer.from(connectCode).toString("base64"));

const soundEvents = await import(pathToFileURL(join(repo, "dist", "src", "host", "baby-sound-realtime-events.js")).href);
const soundEngine = await import(pathToFileURL(join(repo, "dist", "src", "host", "baby-sound-realtime-engine.js")).href);
const { RealtimeEventQueue, LIVE_ENVELOPE_SCHEMA, validateRealtimeEvent } = soundEvents;
const { createRealtimeEngine } = soundEngine;

if (connect.LIVE_ENVELOPE_SCHEMA !== LIVE_ENVELOPE_SCHEMA) {
  console.error(`Schema mismatch: Connect=${connect.LIVE_ENVELOPE_SCHEMA} Sound=${LIVE_ENVELOPE_SCHEMA}`);
  process.exit(1);
}

const SOURCE = "connect-producer";
const seq = new connect.LiveEnvelopeSequencer();
const mintSources = [
  { id: "n1", kind: "noteOn", channel: 0, key: 60, value: 110, onsetSample: 0, offsetInBlock: 0, sourceId: SOURCE },
  { id: "cc1", kind: "controlChange", channel: 0, key: 64, value: 127, onsetSample: 1, offsetInBlock: 1, sourceId: SOURCE },
  { id: "n1off", kind: "noteOff", channel: 0, key: 60, value: 0, onsetSample: 2, offsetInBlock: 2, sourceId: SOURCE },
  { id: "n2", kind: "noteOn", channel: 0, key: 64, value: 100, onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "pb", kind: "pitchBend", channel: 0, value: 8192, onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "cp", kind: "channelPressure", channel: 0, key: 60, value: 127, onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "pp", kind: "polyPressure", channel: 0, key: 60, value: 16383, onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "pc", kind: "programChange", channel: 0, value: 1, onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "param", kind: "parameter", channel: 0, value: 0.5, target: "master.gain", onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "paramKey", kind: "parameter", channel: 0, key: 1, value: 64, onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "patch", kind: "patchChange", channel: 0, target: "fm_synth", onsetSample: 128, offsetInBlock: 0, sourceId: SOURCE },
  { id: "mute1", kind: "mute", channel: 0, value: 1, onsetSample: 256, offsetInBlock: 0, sourceId: SOURCE },
  { id: "mute0", kind: "mute", channel: 0, value: 0, onsetSample: 384, offsetInBlock: 0, sourceId: SOURCE },
  { id: "sus", kind: "suspend", channel: 0, onsetSample: 512, offsetInBlock: 0, sourceId: SOURCE },
  { id: "res", kind: "resume", channel: 0, onsetSample: 640, offsetInBlock: 0, sourceId: SOURCE },
  { id: "panic", kind: "panic", channel: 0, onsetSample: 768, offsetInBlock: 0, sourceId: SOURCE },
];
const minted = mintSources.map((s) => connect.makeLiveEnvelope(s, seq.next(), { epoch: 2, staleAfterFrames: 4800 }));
const producerInvalid = [];
for (const e of minted) {
  const err = connect.validateLiveEnvelope(e);
  if (err !== null) producerInvalid.push({ id: e.id, error: err });
}
const soundValid = [];
for (const e of minted) {
  const err = validateRealtimeEvent(e);
  if (err !== null) soundValid.push({ id: e.id, error: err });
}
const result = {
  contract: "simon.sound.connect-interop.v1",
  connectSha, connectWorktreeDirty, connectDirty, soundSha, soundDirty,
  producerModule: "src/baby/connect/live/live-envelope.ts",
  producerSource: usedCommittedBlob ? "git-show committed blob at connectSha" : (useWorktreeProducer ? "worktree file (local pre-commit check)" : "worktree file fallback"),
  producerPath,
  schema: connect.LIVE_ENVELOPE_SCHEMA,
  mintedCount: minted.length,
  producerInvalid,
  soundValidationErrors: soundValid,
  checks: {},
  ok: false,
};

// --- Node: identical same-offset batch ordering vs Connect compareLiveEnvelopes ---
{
  const batchSeq = new connect.LiveEnvelopeSequencer();
  const defs = [
    { id: "a", kind: "noteOn", channel: 0, key: 60, value: 100 },
    { id: "b", kind: "parameter", channel: 0, key: 1, value: 32 },
    { id: "c", kind: "noteOff", channel: 0, key: 60, value: 0 },
    { id: "d", kind: "panic", channel: 0 },
    { id: "e", kind: "controlChange", channel: 0, key: 1, value: 64 },
  ];
  const batch = defs.map((d) => connect.makeLiveEnvelope({ ...d, onsetSample: 0, offsetInBlock: 0, sourceId: "order" }, batchSeq.next(), { epoch: 1 }));
  const q = new RealtimeEventQueue();
  const enqueueErrors = [];
  for (const e of batch) {
    const r = q.enqueue(e);
    if (!r.accepted) enqueueErrors.push({ id: e.id, reason: r.reason, detail: r.detail });
  }
  q.beginBlock(0, 128);
  const got = [];
  let slot;
  while ((slot = q.nextDue()) !== null) got.push(`${slot.kind}:${slot.seq}:${slot.id}`);
  const expected = [...batch].sort(connect.compareLiveEnvelopes).map((e) => `${e.kind}:${e.seq}:${e.id}`);
  result.checks.nodeOrdering = { ok: enqueueErrors.length === 0 && JSON.stringify(got) === JSON.stringify(expected), got, expected, enqueueErrors };
  result.checks.nodeOrderingNote = "Sound queue order matches Connect compareLiveEnvelopes for the same-offset batch";
}

// --- Node: replay into Sound engine (audio finite, safety reservations) ---
{
  const engine = createRealtimeEngine({ sampleRate: 48_000, maxBlockFrames: 256, maxVoices: 8, patchId: "house_synth", latePolicy: "drop" });
  for (const e of minted) engine.enqueueEvent(e);
  const l = new Float32Array(1024), r = new Float32Array(1024);
  let peak = 0;
  for (let pos = 0; pos < 1024; pos += 128) {
    engine.process(l.subarray(pos, pos + 256), r.subarray(pos, pos + 256), 128);
    for (let i = pos; i < pos + 128; i++) peak = Math.max(peak, Math.abs(l[i]));
  }
  const st = engine.getState();
  result.checks.nodeEngine = {
    ok: st.counts.noteOns >= 1 && Number.isFinite(peak) && peak > 0.001 && st.queue.rejectedInvalid === 0,
    noteOns: st.counts.noteOns,
    peak,
    queue: st.queue,
  };
  if (!Number.isFinite(peak) || peak <= 0.001) result.checks.nodeEngine.ok = false;

  // Reserved safety capacity under a normal burst.
  const q = new RealtimeEventQueue({ capacity: 8, safetyReserve: 2 });
  const bseq = new connect.LiveEnvelopeSequencer();
  for (let i = 0; i < 6; i++) q.enqueue(connect.makeLiveEnvelope({ id: `bn${i}`, kind: "noteOn", channel: 0, key: 48 + i, value: 90, onsetSample: 0, sourceId: "burst" }, bseq.next(), { epoch: 1 }));
  const full = q.enqueue(connect.makeLiveEnvelope({ id: "bn-full", kind: "noteOn", channel: 0, key: 70, value: 90, onsetSample: 0, sourceId: "burst" }, bseq.next(), { epoch: 1 }));
  const off1 = q.enqueue(connect.makeLiveEnvelope({ id: "bo1", kind: "noteOff", channel: 0, key: 48, value: 0, onsetSample: 0, sourceId: "burst" }, bseq.next(), { epoch: 1 }));
  const off2 = q.enqueue(connect.makeLiveEnvelope({ id: "bo2", kind: "noteOff", channel: 0, key: 49, value: 0, onsetSample: 0, sourceId: "burst" }, bseq.next(), { epoch: 1 }));
  result.checks.nodeSafetyReserve = {
    ok: full.accepted === false && off1.accepted === true && off2.accepted === true && q.stats().acceptedSafety === 2,
    normalOverflowRejected: full.reason,
    safetyAccepted: [off1.accepted, off2.accepted],
    stats: q.stats(),
  };
}

// --- Node: mute explicit state + epoch gate through Sound engine ---
{
  const engine = createRealtimeEngine({ sampleRate: 48_000, maxBlockFrames: 128, maxVoices: 4, patchId: "house_synth" });
  const m1 = connect.makeLiveEnvelope({ id: "m1", kind: "mute", channel: 0, value: 1, onsetSample: 0, sourceId: "mute" }, 1, { epoch: 1 });
  const m0 = connect.makeLiveEnvelope({ id: "m0", kind: "mute", channel: 0, value: 0, onsetSample: 128, sourceId: "mute" }, 2, { epoch: 1 });
  engine.enqueueEvent(m1);
  const l = new Float32Array(128), r = new Float32Array(128);
  engine.process(l, r, 128);
  const mutedAfter1 = engine.getState().muted;
  engine.enqueueEvent(m0);
  engine.process(l, r, 128);
  const mutedAfter0 = engine.getState().muted;
  const staleEpoch = engine.enqueueEvent({ ...m0, id: "old", seq: 3, epoch: 0 });
  result.checks.nodeMuteEpoch = {
    ok: mutedAfter1 === true && mutedAfter0 === false && staleEpoch.accepted === false && staleEpoch.reason === "stale_epoch",
    mutedAfter1, mutedAfter0, staleEpoch,
  };
}

// --- Node: source-gate parity with Connect LiveEnvelopeSourceGate (epoch + LRU + refusal reasons) ---
if (typeof connect.LiveEnvelopeSourceGate === "function") {
  const gate = new connect.LiveEnvelopeSourceGate(2);
  const q = new RealtimeEventQueue({ capacity: 32, maxSources: 2 });
  const mk = (id, src, seqv, epoch) => connect.makeLiveEnvelope(
    { id, kind: "noteOn", channel: 0, key: 60, value: 100, onsetSample: 0, sourceId: src },
    seqv,
    epoch === undefined ? {} : { epoch },
  );
  const vector = [
    ["a1", "a", 1, 1], ["b1", "b", 1, 1], ["a2", "a", 2, 1], ["c1", "c", 1, 1],
    ["b1-again", "b", 1, 1], ["b1-replay", "b", 1, 1], ["b1-noepoch-replay", "b", 1, undefined],
    ["a9", "a", 9, 1], ["d1-epoch2", "d", 1, 2], ["a1-epoch1-stale", "a", 1, 1],
  ];
  const steps = [];
  let parity = true;
  for (const [id, src, seqv, epoch] of vector) {
    const ev = mk(id, src, seqv, epoch);
    const gateReason = gate.check(ev);
    const soundRes = q.enqueue(ev);
    const soundReason = soundRes.accepted ? null : soundRes.reason;
    const match = gateReason === soundReason;
    if (!match) parity = false;
    steps.push({ id, gateReason, soundReason, match });
  }
  const trackedMatch = gate.trackedSources === q.stats().activeSources;
  const lastMatch = gate.lastSeq("d") === q.lastSeq("d") && gate.lastSeq("a") === q.lastSeq("a") && gate.epoch === q.epoch;
  const evictionsMatch = q.stats().sourceEvictions === 3;
  result.checks.nodeGateParity = {
    ok: parity && trackedMatch && lastMatch && evictionsMatch,
    connectGate: "LiveEnvelopeSourceGate(capacity=2)",
    steps,
    trackedSources: { gate: gate.trackedSources, sound: q.stats().activeSources, match: trackedMatch },
    lastSeq: { gateD: gate.lastSeq("d"), soundD: q.lastSeq("d"), gateA: gate.lastSeq("a"), soundA: q.lastSeq("a"), match: lastMatch },
    epoch: { gate: gate.epoch, sound: q.epoch },
    sourceEvictions: q.stats().sourceEvictions,
    evictionsMatch,
  };
} else {
  result.checks.nodeGateParity = { ok: false, skipped: true, reason: "Connect LiveEnvelopeSourceGate not exported by this producer pin" };
}

// --- Node: canonical admission parity (Connect validateLiveEnvelope vs Sound validateRealtimeEvent) ---
{
  const base = { schema: connect.LIVE_ENVELOPE_SCHEMA, seq: 1, onsetSample: 0, kind: "parameter", channel: 0, sourceId: "review", target: "sound.pan", value: -1, priority: 0 };
  const cases = [
    ["base", {}],
    ["sourceId-empty", { sourceId: "" }],
    ["sourceId-128", { sourceId: "s".repeat(128) }],
    ["sourceId-129", { sourceId: "s".repeat(129) }],
    ["sourceId-number", { sourceId: 5 }],
    ["sourceId-missing", { sourceId: undefined }],
    ["stale-neg", { staleAfterFrames: -1 }],
    ["stale-0", { staleAfterFrames: 0 }],
    ["stale-max", { staleAfterFrames: 480000 }],
    ["stale-over", { staleAfterFrames: 480001 }],
    ["stale-float", { staleAfterFrames: 1.5 }],
    ["stale-string", { staleAfterFrames: "10" }],
    ["priority-1e12", { priority: 1e12 }],
    ["priority-max", { priority: 1e6 }],
    ["priority-neg-max", { priority: -1e6 }],
    ["priority-over", { priority: 1000001 }],
    ["priority-nan", { priority: Number.NaN }],
    ["priority-inf", { priority: Number.POSITIVE_INFINITY }],
    ["priority-string", { priority: "1" }],
    ["id-1024", { id: "x".repeat(1024) }],
    ["id-128", { id: "x".repeat(128) }],
    ["id-129", { id: "x".repeat(129) }],
    ["id-number", { id: 7 }],
    ["offset-8192", { offsetInBlock: 8192 }],
    ["offset-8193", { offsetInBlock: 8193 }],
    ["offset-neg", { offsetInBlock: -1 }],
    ["offset-float", { offsetInBlock: 1.5 }],
    ["offset-string", { offsetInBlock: "5" }],
    ["channel-0", { channel: 0 }],
    ["channel-15", { channel: 15 }],
    ["channel-neg", { channel: -1 }],
    ["channel-16", { channel: 16 }],
    ["channel-float", { channel: 1.5 }],
    ["channel-string", { channel: "0" }],
    ["channel-missing", { channel: undefined }],
    ["seq-0", { seq: 0 }],
    ["seq-max", { seq: Number.MAX_SAFE_INTEGER }],
    ["seq-neg", { seq: -1 }],
    ["seq-float", { seq: 1.5 }],
    ["seq-over-max", { seq: Number.MAX_SAFE_INTEGER + 1 }],
    ["seq-missing", { seq: undefined }],
    ["onset-neg", { onsetSample: -1 }],
    ["onset-float", { onsetSample: 1.5 }],
    ["epoch-0", { epoch: 0 }],
    ["epoch-neg", { epoch: -1 }],
    ["epoch-float", { epoch: 1.5 }],
    ["arrival-float", { arrivalOrder: 1.5 }],
    ["arrival-ok", { arrivalOrder: 3 }],
    ["target-empty", { target: "" }],
    ["target-256", { target: "t".repeat(256) }],
    ["target-257", { target: "t".repeat(257) }],
    ["target-number", { target: 5 }],
    ["schema-v2", { schema: "simon.connect.live-envelope.v2" }],
    ["noteOn-ok", { kind: "noteOn", target: undefined, key: 60, value: 100 }],
    ["noteOn-key0", { kind: "noteOn", target: undefined, key: 0, value: 0 }],
    ["noteOn-key127", { kind: "noteOn", target: undefined, key: 127, value: 127 }],
    ["noteOn-key128", { kind: "noteOn", target: undefined, key: 128, value: 100 }],
    ["noteOn-key-neg", { kind: "noteOn", target: undefined, key: -1, value: 100 }],
    ["noteOn-key-float", { kind: "noteOn", target: undefined, key: 1.5, value: 100 }],
    ["noteOn-val128", { kind: "noteOn", target: undefined, key: 60, value: 128 }],
    ["noteOn-val-neg", { kind: "noteOn", target: undefined, key: 60, value: -1 }],
    ["noteOn-val-string", { kind: "noteOn", target: undefined, key: 60, value: "100" }],
    ["pitchBend-ok", { kind: "pitchBend", target: undefined, key: undefined, value: 16383 }],
    ["pitchBend-zero", { kind: "pitchBend", target: undefined, key: undefined, value: 0 }],
    ["pitchBend-over", { kind: "pitchBend", target: undefined, key: undefined, value: 16384 }],
    ["pitchBend-neg", { kind: "pitchBend", target: undefined, key: undefined, value: -1 }],
    ["pitchBend-key300", { kind: "pitchBend", target: undefined, key: 300, value: 8192 }],
    ["pitchBend-keystring", { kind: "pitchBend", target: undefined, key: "ignored", value: 8192 }],
    ["poly-ok", { kind: "polyPressure", target: undefined, key: 60, value: 16383 }],
    ["poly-over", { kind: "polyPressure", target: undefined, key: 60, value: 16384 }],
    ["poly-missing-key", { kind: "polyPressure", target: undefined, key: undefined, value: 100 }],
    ["program-ok", { kind: "programChange", target: undefined, key: undefined, value: 127 }],
    ["program-key", { kind: "programChange", target: undefined, key: 0, value: 127 }],
    ["program-over", { kind: "programChange", target: undefined, key: undefined, value: 128 }],
    ["patch-ok", { kind: "patchChange", target: "fm_synth", key: undefined, value: undefined }],
    ["patch-missing", { kind: "patchChange", target: undefined, key: undefined, value: undefined }],
    ["patch-value", { kind: "patchChange", target: "fm_synth", key: undefined, value: 1 }],
    ["patch-key", { kind: "patchChange", target: "fm_synth", key: 1, value: undefined }],
    ["mute-1", { kind: "mute", target: undefined, key: undefined, value: 1 }],
    ["mute-0", { kind: "mute", target: undefined, key: undefined, value: 0 }],
    ["mute-2", { kind: "mute", target: undefined, key: undefined, value: 2 }],
    ["mute-missing", { kind: "mute", target: undefined, key: undefined, value: undefined }],
    ["mute-key", { kind: "mute", target: undefined, key: 0, value: 1 }],
    ["panic-ok", { kind: "panic", target: undefined, key: undefined, value: undefined }],
    ["panic-value", { kind: "panic", target: undefined, key: undefined, value: 1 }],
    ["panic-key", { kind: "panic", target: undefined, key: 1, value: undefined }],
    ["suspend-ok", { kind: "suspend", target: undefined, key: undefined, value: undefined }],
    ["resume-ok", { kind: "resume", target: undefined, key: undefined, value: undefined }],
    ["param-key-ok", { kind: "parameter", target: undefined, key: 1, value: 0.5 }],
    ["param-target-key", { kind: "parameter", target: "sound.pan", key: 1, value: -1 }],
    ["param-target-nan", { kind: "parameter", target: "sound.pan", key: undefined, value: Number.NaN }],
    ["param-target-inf", { kind: "parameter", target: "sound.pan", key: undefined, value: Number.POSITIVE_INFINITY }],
    ["param-missing-both", { kind: "parameter", target: undefined, key: undefined, value: 0.5 }],
    ["bogus-kind", { kind: "bogus" }],
  ];
  const checkPair = (id, ev) => {
    let connectErr = null;
    try { connectErr = connect.validateLiveEnvelope(ev); } catch (err) { connectErr = `throw:${err instanceof Error ? err.message : String(err)}`; }
    const soundErr = validateRealtimeEvent(ev);
    const connectAccepted = connectErr === null || connectErr === undefined;
    const soundAccepted = soundErr === null;
    if (connectAccepted !== soundAccepted) mismatches.push({ id, connectErr, soundErr });
    return connectAccepted;
  };
  const mismatches = [];
  let accepted = 0; let rejected = 0; let vectorSize = 0;
  for (const [id, patch] of cases) {
    vectorSize++;
    if (checkPair(id, { ...base, ...patch })) accepted++; else rejected++;
  }
  // Non-object / typed raw inputs must be refused consistently by both validators.
  for (const [id, raw] of [["raw-null", null], ["raw-undefined", undefined], ["raw-array", []], ["raw-string", "nope"], ["raw-number", 5]]) {
    vectorSize++;
    if (checkPair(id, raw)) accepted++; else rejected++;
  }
  result.checks.nodeAdmissionParity = {
    ok: mismatches.length === 0,
    vectorSize, accepted, rejected, mismatches,
    note: "Boolean admission parity for canonical envelopes carrying schema; schema-absent objects take Sound's documented legacy path only.",
  };
}

// --- Node: committed canonical admission vectors (valid + refused) accepted by both Connect and Sound ---
{
  const fixturePath = join(repo, "tests", "fixtures", "connect-admission-r1-vectors.json");
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  const mismatches = [];
  let accepts = 0; let rejects = 0;
  const checkExpected = (id, ev, expected) => {
    let connectErr = null;
    try { connectErr = connect.validateLiveEnvelope(ev); } catch (err) { connectErr = `throw:${err instanceof Error ? err.message : String(err)}`; }
    const soundErr = validateRealtimeEvent(ev);
    const connectAccepted = connectErr === null || connectErr === undefined;
    const soundAccepted = soundErr === null;
    const wantAccepted = expected === "accept";
    if (wantAccepted) accepts++; else rejects++;
    if (connectAccepted !== wantAccepted || soundAccepted !== wantAccepted || connectAccepted !== soundAccepted) {
      mismatches.push({ id, expected, connectErr, soundErr });
    }
  };
  for (const v of fixture.vectors) {
    const ev = { ...fixture.base };
    for (const k of v.remove) delete ev[k];
    Object.assign(ev, v.set);
    checkExpected(v.id, ev, v.expected);
  }
  for (const v of fixture.rawVectors) checkExpected(v.id, v.value, v.expected);
  result.checks.nodeAdmissionFixture = {
    ok: mismatches.length === 0 && fixture.vectors.length >= 60,
    fixture: "tests/fixtures/connect-admission-r1-vectors.json",
    connectPin: fixture.connectFinalPin,
    vectorCount: fixture.vectors.length + fixture.rawVectors.length,
    accepts, rejects, mismatches,
  };
}

// --- Node: canonical arrivalOrder comparator parity vs Connect compareLiveEnvelopes ---
{
  const mk = (id, value, sourceId, arrivalOrder) => ({
    schema: connect.LIVE_ENVELOPE_SCHEMA, seq: 1, onsetSample: 0, offsetInBlock: 0, priority: 1,
    kind: "parameter", channel: 0, target: "sound.pan", value, id, sourceId,
    ...(arrivalOrder !== undefined ? { arrivalOrder } : {}),
  });
  const pairs = [
    ["terrabat-repro", [mk("last", 0.8, "b", 20), mk("first", 0.3, "a", 10)]],
    ["signed", [mk("pos", 0.8, "b", 10), mk("neg", 0.3, "a", -5)]],
    ["equal-arrival-id", [mk("b", 0.5, "b", 5), mk("a", 0.5, "a", 5)]],
    ["one-missing-arrival-id", [mk("b", 0.5, "b", 5), mk("a", 0.5, "a")]],
    ["reverse-admitted", [mk("first", 0.3, "a", 10), mk("last", 0.8, "b", 20)]],
  ];
  const cases = [];
  let allOk = true;
  for (const [id, envelopes] of pairs) {
    const expected = [...envelopes].sort(connect.compareLiveEnvelopes).map((e) => `${e.id}:${e.value}`);
    const q = new RealtimeEventQueue();
    const rejects = [];
    for (const ev of envelopes) {
      const r = q.enqueue(ev);
      if (!r.accepted) rejects.push({ id: ev.id, reason: r.reason, detail: r.detail });
    }
    q.beginBlock(0, 128);
    const got = [];
    let slot;
    while ((slot = q.nextDue()) !== null) got.push(`${slot.id}:${slot.value}`);
    const match = rejects.length === 0 && JSON.stringify(got) === JSON.stringify(expected);
    if (!match) allOk = false;
    cases.push({ id, expected, got, match, rejects });
  }
  result.checks.nodeArrivalOrderParity = { ok: allOk, cases };
}

// --- Emit committed fixture (only if requested) ---
if (emitFixture) {
  const fixture = {
    contract: "simon.sound.connect-live-envelope.fixture.v1",
    schema: connect.LIVE_ENVELOPE_SCHEMA,
    provenance: {
      producer: "matthewjameswatkins1978-cyber/simon baby/connect-001",
      producerModule: "src/baby/connect/live/live-envelope.ts",
      producerSha: connectSha,
      producerSource: usedCommittedBlob ? "git-show committed blob at producerSha" : "worktree file",
      producerWorktreeDirty: connectDirty,
      generatedBy: "scripts/connect-sound-interop-check.mjs --emit-fixture",
    },
    envelopes: minted,
  };
  const fixturePath = resolve(repo, emitFixture);
  mkdirSync(dirname(fixturePath), { recursive: true });
  writeFileSync(fixturePath, JSON.stringify(fixture, null, 2) + "\n");
  result.fixturePath = fixturePath;
}

// --- Browser: actual Connect producer → Sound AudioWorklet ---
if (runBrowser) {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const browser = candidates.find((p) => existsSync(p));
  if (!browser) {
    result.checks.browser = { ok: false, skipped: true, reason: "No Chrome/Edge found; set CHROME_PATH." };
  } else {
    const dir = mkdtempSync(join(tmpdir(), "simon-connect-interop-"));
    const profile = join(dir, "profile");
    mkdirSync(profile, { recursive: true });
    let server = null; let chrome = null; let ws = null;
    try {
      const workletOut = await build({
        entryPoints: [join(repo, "src", "host", "baby-sound-realtime-worklet.ts")],
        bundle: true, format: "esm", platform: "browser", write: false, target: "es2022",
      });
      writeFileSync(join(dir, "worklet.js"), workletOut.outputFiles[0].text);
      const entry = join(dir, "entry.ts");
      writeFileSync(entry, `
import { createBrowserRealtimeHost } from ${JSON.stringify(join(repo, "src", "host", "baby-sound-realtime-browser.ts").replace(/\\\\/g, "/"))};
import {
  LIVE_ENVELOPE_SCHEMA, LiveEnvelopeSequencer, makeLiveEnvelope, validateLiveEnvelope, compareLiveEnvelopes,
} from ${JSON.stringify(producerPath.replace(/\\\\/g, "/"))};
const result: Record<string, unknown> = { stages: [] as string[] };
window.addEventListener("error", (e) => { result.windowError = String(e.message); });
window.addEventListener("unhandledrejection", (e) => { result.unhandled = String(e.reason); });
(async () => {
  try {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const host = createBrowserRealtimeHost({
      workletUrl: new URL("./worklet.js", location.href).href,
      audioContextOptions: { latencyHint: "interactive" } as never,
      engineConfig: { maxVoices: 8, maxBlockFrames: 512, patchId: "house_synth", queueCapacity: 32, safetyReserve: 8 },
      telemetryIntervalBlocks: 0, warmupBlocks: 16,
    });
    await host.start();
    const seq = new LiveEnvelopeSequencer();
    const source = "browser-connect-producer";
    const mint = (s: Record<string, unknown>, epoch = 2) => makeLiveEnvelope({
      id: "x", kind: "noteOn", channel: 0, key: 60, value: 100, onsetSample: 0, sourceId: source, ...s,
    } as never, seq.next(), { epoch });
    const sampleRate = host.sampleRate ?? 48000;
    const lead = Math.round(sampleRate * 0.2); // 200 ms ahead: future onset is never "late"
    const snaps: Record<string, unknown> = {};
    const snap = async (label: string) => { const st = await host.getState(); snaps[label] = { accepted: st.queue.accepted, invalid: st.queue.rejectedInvalid, overflow: st.queue.overflowDropped, safety: st.queue.acceptedSafety }; };
    const s0 = await host.getState();
    const base = s0.currentFrame + lead;
    const envelopes = [
      mint({ id: "n1", kind: "noteOn", key: 60, value: 115, onsetSample: base }),
      mint({ id: "n2", kind: "noteOn", key: 64, value: 100, onsetSample: base }),
      mint({ id: "p1", kind: "parameter", key: undefined, value: 0.5, target: "engine.modulation", onsetSample: base }),
      mint({ id: "pb1", kind: "pitchBend", key: undefined, value: 8192, onsetSample: base }),
      mint({ id: "cp1", kind: "channelPressure", key: 60, value: 100, onsetSample: base }),
    ];
    const producerInvalid = envelopes.map((e: unknown) => validateLiveEnvelope(e as never)).filter((x: unknown) => x !== null);
    const sortedExpected = [...envelopes].sort(compareLiveEnvelopes).map((e: { kind: string; seq: number }) => e.kind + ":" + e.seq);
    host.enqueueEvents(envelopes);
    await sleep(500);
    const state1 = await host.getState();
    const peak1 = state1.meters.peakLeft + state1.meters.peakRight;
    // explicit mute 1 then 0 via producer envelopes (future onset avoids ordinary late policy)
    const wait = Math.max(350, Math.round((lead / sampleRate) * 1000) + 250);
    const at = async () => (await host.getState()).currentFrame + lead;
    host.enqueueEvent(mint({ id: "mute1", kind: "mute", key: undefined, value: 1, onsetSample: await at() }));
    await sleep(wait);
    const muted1 = (await host.getState()).muted;
    host.enqueueEvent(mint({ id: "mute0", kind: "mute", key: undefined, value: 0, onsetSample: await at() }));
    await sleep(wait);
    await snap("mute0");
    const muted0 = (await host.getState()).muted;
    // suspend / resume via producer envelopes
    host.enqueueEvent(mint({ id: "sus", kind: "suspend", key: undefined, value: undefined, onsetSample: await at() }));
    await sleep(wait);
    const suspended = (await host.getState()).suspended;
    host.enqueueEvent(mint({ id: "res", kind: "resume", key: undefined, value: undefined, onsetSample: await at() }));
    await sleep(wait);
    await snap("resume");
    const resumed = (await host.getState()).suspended;
    // safety reservation: panic, then 28 normal noteOns (normal cap 24) + safety noteOffs beyond reserve
    host.enqueueEvent(mint({ id: "panic", kind: "panic", key: undefined, value: undefined, onsetSample: await at() }));
    await sleep(wait);
    await snap("panic");
    const batchBase = await at();
    const batch: unknown[] = [];
    for (let i = 0; i < 28; i++) batch.push(mint({ id: "bn" + i, kind: "noteOn", key: 48 + (i % 20), value: 90, onsetSample: batchBase }));
    host.enqueueEvents(batch);
    const offBase = await at();
    host.enqueueEvents([
      mint({ id: "bo1", kind: "noteOff", key: 48, value: 0, onsetSample: offBase }),
      mint({ id: "bo2", kind: "noteOff", key: 49, value: 0, onsetSample: offBase }),
    ]);
    await sleep(wait + 150);
    await snap("safety");
    result.snaps = snaps;
    const state2 = await host.getState();
    result.producerEnvelopeCount = envelopes.length;
    result.producerInvalid = producerInvalid;
    result.sortedExpected = sortedExpected;
    result.schema = LIVE_ENVELOPE_SCHEMA;
    result.state1 = { activeVoices: state1.activeVoices, peak: peak1, counts: state1.counts, queue: state1.queue };
    result.mute = { muted1, muted0 };
    result.suspendResume = { suspended, resumed };
    result.safety = { accepted: state2.queue.accepted, acceptedSafety: state2.queue.acceptedSafety, rejectedInvalid: state2.queue.rejectedInvalid, overflowDropped: state2.queue.overflowDropped, pending: state2.queue.pending };
    result.ok = producerInvalid.length === 0 && state1.counts.noteOns >= 2 && peak1 > 0.001 && muted1 === true && muted0 === false && suspended === true && resumed === false && state2.queue.acceptedSafety >= 2 && state2.queue.rejectedInvalid === 0 && state1.counts.droppedEvents === 0;
    await host.stop();
  } catch (e) {
    result.error = String(e) + " " + (e && (e as Error).stack ? (e as Error).stack : "");
    result.ok = false;
  }
  (window as unknown as { __result: unknown }).__result = result;
})();
`);
      const pageOut = await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "browser", write: false, target: "es2022" });
      writeFileSync(join(dir, "page.js"), pageOut.outputFiles[0].text);
      writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><title>connect-sound interop</title></head><body><pre id="result">RUNNING</pre><script type="module" src="./page.js"></script></body></html>`);
      const mime = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
      server = createServer((req, res) => {
        const url = (req.url || "/").split("?")[0];
        const file = join(dir, url === "/" ? "index.html" : url.replace(/^\/+/, ""));
        if (!file.startsWith(dir) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
        res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
        res.end(readFileSync(file));
      });
      await new Promise((res) => server.listen(0, "127.0.0.1", res));
      const port = server.address().port;
      const pageUrl = `http://127.0.0.1:${port}/index.html`;
      chrome = spawn(browser, ["--headless=new", "--disable-gpu", "--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
      let wsUrl = null; let stderrBuf = "";
      chrome.stderr.on("data", (d) => { stderrBuf += d.toString(); const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf); if (m) wsUrl = m[1]; });
      const waitStart = Date.now();
      while (!wsUrl && Date.now() - waitStart < 15000) await new Promise((r) => setTimeout(r, 100));
      if (!wsUrl) throw new Error("Chrome did not report CDP endpoint: " + stderrBuf.slice(0, 500));
      ws = new WebSocket(wsUrl);
      await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = (e) => rej(e); });
      let nextId = 1; const pending = new Map();
      ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p.resolve(msg); } };
      const cdp = (method, params = {}, sessionId) => new Promise((resolveCdp, rejectCdp) => {
        const id = nextId++;
        const timer = setTimeout(() => { pending.delete(id); rejectCdp(new Error(`CDP timeout ${method}`)); }, 30000);
        pending.set(id, { resolve: (m) => { clearTimeout(timer); if (m.error) rejectCdp(new Error(`${method}: ${m.error.message}`)); else resolveCdp(m.result); } });
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      });
      const { targetId } = await cdp("Target.createTarget", { url: pageUrl });
      const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
      await cdp("Runtime.enable", {}, sessionId);
      const pollStart = Date.now();
      let pageResult = null;
      while (Date.now() - pollStart < 30000) {
        const ev = await cdp("Runtime.evaluate", { expression: "(window).__result ? JSON.stringify((window).__result) : null", returnByValue: true }, sessionId);
        if (ev.result && typeof ev.result.value === "string") { pageResult = JSON.parse(ev.result.value); break; }
        await new Promise((r) => setTimeout(r, 200));
      }
      result.checks.browser = pageResult ?? { ok: false, error: "timed out waiting for browser result" };
      try { ws.send(JSON.stringify({ id: nextId++, method: "Browser.close", params: {} })); } catch { /* ignore */ }
    } catch (err) {
      result.checks.browser = { ok: false, error: String(err) };
    } finally {
      try { ws?.close(); } catch { /* ignore */ }
      try { chrome?.kill("SIGKILL"); } catch { /* ignore */ }
      try { server?.close(); } catch { /* ignore */ }
      try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}

result.ok = producerInvalid.length === 0 && soundValid.length === 0 &&
  !!result.checks.nodeOrdering?.ok && !!result.checks.nodeEngine?.ok && !!result.checks.nodeSafetyReserve?.ok &&
  !!result.checks.nodeMuteEpoch?.ok && !!result.checks.nodeGateParity?.ok && !!result.checks.nodeAdmissionParity?.ok &&
  !!result.checks.nodeAdmissionFixture?.ok && !!result.checks.nodeArrivalOrderParity?.ok && (result.checks.browser?.ok === true);
console.log(JSON.stringify(result, null, 2));
try { rmSync(producerDir, { recursive: true, force: true }); } catch { /* ignore */ }
process.exit(result.ok ? 0 : 1);
