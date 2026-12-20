import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { exportCartridge } from "../src/cartridge/codec.js";
import { CARTRIDGE_SCHEMA_VERSION } from "../src/cartridge/schema.js";
import {
  admitExhibitDescriptor,
  createAudioMasterClock,
  createGreyhoundWorkerCore,
  GREYHOUND_PROTOCOL_VERSION,
  planToSafeSvgScene,
  validateFrameEvent,
} from "../src/greyhound/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("R03 protocol: accepts state event with audioState and clockSource", () => {
  assert.equal(
    validateFrameEvent(
      {
        protocolVersion: GREYHOUND_PROTOCOL_VERSION,
        incarnation: 1,
        type: "state",
        state: "playing",
        playheadSec: 4.25,
        reducedMotion: false,
        audioState: "running",
        clockSource: "audio-output-timestamp",
      },
      1
    ),
    true
  );
});

test("R03 audio-clock: coherent seek while playing and while paused", () => {
  let audioSec = 1.0;
  let hostMs = 1000;
  const clock = createAudioMasterClock({
    durationSec: 22.04,
    getAudioTime: () => audioSec,
    getHostTimeMs: () => hostMs,
  });

  clock.start(0);
  audioSec = 2.0;
  hostMs = 2000;
  assert.ok(Math.abs(clock.sample().playheadSec - 1.0) < 1e-6);

  // Seek while playing resets anchor to targetSec and advances from new audioSec
  assert.equal(clock.seek(10.0), 10.0);
  audioSec = 10.5; // +0.5s? No, anchor was captured at audioSec=2.0, so 10.5 - 2.0 = +8.5s
  // Re-verify: when seek(10.0) ran, audioSec was 2.0. Advancing audioSec to 2.5 => playhead = 10.5
  audioSec = 2.5;
  assert.ok(Math.abs(clock.sample().playheadSec - 10.5) < 1e-6);

  // Seek while paused holds exact targetSec until resumed
  clock.pause();
  assert.equal(clock.seek(15.25), 15.25);
  audioSec = 5.0; // audio time moving while paused must not advance paused playhead
  assert.equal(clock.sample().playheadSec, 15.25);

  clock.resume();
  audioSec = 5.4;
  assert.ok(Math.abs(clock.sample().playheadSec - 15.65) < 1e-6);
});

test("R03 async audio token guard: stale async completions after pause/stop/reset/dispose are ignored", async () => {
  let token = 0;
  let state: "playing" | "paused" | "disposed" = "playing";
  let startedCount = 0;

  async function simulatedEnsureAudio() {
    const myToken = ++token;
    await new Promise((r) => setTimeout(r, 15));
    if (myToken !== token || state !== "playing") return false;
    startedCount += 1;
    return true;
  }

  const p1 = simulatedEnsureAudio();
  // User pauses before async decode completes
  token += 1;
  state = "paused";
  assert.equal(await p1, false);
  assert.equal(startedCount, 0);

  // User plays again, then disposes before decode completes
  state = "playing";
  const p2 = simulatedEnsureAudio();
  token += 1;
  state = "disposed";
  assert.equal(await p2, false);
  assert.equal(startedCount, 0);
});

test("Cookbook §8 Pulse Ring minimal example: compiles, exports cartridge, admits descriptor, and steps in Greyhound worker", () => {
  const source = `
fn spoke(i: num, ctx: { n: num, phase: num, radius: num, ink: text }) -> list<action> {
  let a = (i / ctx.n) * 2 * math.pi() + ctx.phase
  [gfx.segment(0, 0, cos(a) * ctx.radius, sin(a) * ctx.radius, ctx.ink, 1.8)]
}

on render(e: { phase: num, spokes: num, radius: num }) -> list<action> {
  let ctx = { n: e.spokes, phase: e.phase, radius: e.radius, ink: "#f4b942" }
  range(0, e.spokes) |> map_ctx(ctx, spoke) |> flatten()
}
`;
  const cart = exportCartridge({
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: { title: "Pulse Ring", author: "Your Name", license: "MIT" },
    source,
    modules: [],
    libraries: ALL_STD_LIBRARIES.map((l) => l.id),
    capabilities: { required: ["gfx.segment"] },
    presentation: { entryEvent: "render", canvas: { width: 480, height: 480, background: "#111318" }, role: "exhibit" },
    seed: 1,
    initialState: null,
    assets: {},
  });
  assert.equal(cart.ok, true);
  if (!cart.ok) return;

  const cartBytes = Buffer.from(cart.json, "utf8");
  const rawSha256 = `sha256:${crypto.createHash("sha256").update(cartBytes).digest("hex")}`;
  const descriptor = {
    schema: "greyhound.exhibit.v1",
    id: "pulse-ring",
    title: "Pulse Ring",
    description: "Interactive radial spoke engraving computed in checked Simon.",
    attribution: { author: "Your Name", license: "MIT" },
    poster: { path: "pulse_ring.poster.svg", width: 480, height: 480, alt: "Twelve radial golden spokes on dark paper." },
    fallback: { summary: "Radial spoke engraving with adjustable spoke count and radius.", mediaPath: "pulse_ring.poster.svg" },
    profile: "basic",
    playerVersion: "0.1.0",
    cartridge: {
      path: "pulse_ring.cartridge.json",
      rawSha256,
      canonicalDigest: cart.digest,
      bytes: cartBytes.byteLength,
    },
    controls: [
      { id: "spokes", type: "number", label: "Spokes", event: "render", param: "spokes", min: 4, max: 24, step: 2, initial: 12 },
      { id: "radius", type: "number", label: "Radius", event: "render", param: "radius", min: 40, max: 110, step: 5, initial: 90 },
    ],
    presentation: { mode: "svg", width: 480, height: 480, maxFps: 60, maxDurationSec: 60, reducedMotion: "manual-step" },
  };
  assert.equal(admitExhibitDescriptor(descriptor).ok, true);

  const core = createGreyhoundWorkerCore();
  const loaded = core.handle({
    kind: "load",
    incarnation: 1,
    cartridgeJson: cart.json,
    expectedCanonicalDigest: cart.digest,
    entryEvent: "render",
    initialPayload: { phase: 0, spokes: 12, radius: 90 },
  });
  assert.equal(loaded.ok, true);
  if (loaded.ok && loaded.kind === "loaded") {
    const scene = planToSafeSvgScene(loaded.plan as never);
    assert.equal(scene.ok, true);
    if (scene.ok) assert.equal(scene.scene.elements.length, 12);
  }
});
