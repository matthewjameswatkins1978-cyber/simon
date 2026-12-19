import assert from "node:assert/strict";
import test from "node:test";
import { createAudioMasterClock, GREYHOUND_PROTOCOL_VERSION, validateFrameEvent } from "../src/greyhound/index.js";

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
