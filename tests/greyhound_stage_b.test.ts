import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { exportCartridge } from "../src/cartridge/codec.js";
import { CARTRIDGE_SCHEMA_VERSION } from "../src/cartridge/schema.js";
import {
  admitExhibitDescriptor,
  createAudioMasterClock,
  createGreyhoundWorkerCore,
  MusicalCue,
  planToSafeSvgScene,
  sampleCueFrame,
} from "../src/greyhound/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("Stage B audio-clock: audio-master playhead, outputTimestamp vs fallback, pause/resume/seek/reset, and skew", () => {
  let audioSec = 10.0;
  let hostMs = 1000;
  let useTs = true;

  const clock = createAudioMasterClock({
    durationSec: 22.04,
    getAudioTime: () => audioSec,
    getOutputTimestamp: () => (useTs ? { contextTime: audioSec - 0.01, performanceTime: hostMs } : null),
    getHostTimeMs: () => hostMs,
  });

  assert.equal(clock.state(), "ready");
  clock.start(0);
  assert.equal(clock.state(), "playing");

  audioSec = 11.5;
  hostMs = 2500;
  const s1 = clock.sample(1.52);
  assert.equal(s1.clockSource, "audio-output-timestamp");
  assert.ok(Math.abs(s1.playheadSec - 1.49) < 0.02);
  assert.ok(s1.signedSkewMs > 0);

  useTs = false;
  const s2 = clock.sample(1.5);
  assert.equal(s2.clockSource, "audio-context-time");
  assert.ok(Math.abs(s2.playheadSec - 1.5) < 1e-6);

  const pausedAt = clock.pause();
  assert.equal(clock.state(), "paused");
  assert.ok(Math.abs(pausedAt - 1.5) < 1e-6);

  const seeked = clock.seek(5.0);
  assert.equal(seeked, 5.0);
  clock.resume();
  audioSec = 12.0; // +0.5s after resume
  const s3 = clock.sample(5.5);
  assert.ok(Math.abs(s3.playheadSec - 5.5) < 1e-6);
  assert.equal(s3.signedSkewMs, 0);

  clock.reset();
  assert.equal(clock.state(), "ready");
  assert.equal(clock.sample().playheadSec, 0);
});

test("Stage B sampleCueFrame: handles simultaneous cues across all parts without loss and tracks sections", () => {
  const cues: MusicalCue[] = [
    { tSec: 0.0, durSec: 0.2, part: "bass", pitch: -22, velocity: 1.0, section: "A" },
    { tSec: 0.0, durSec: 0.15, part: "kick", pitch: 0, velocity: 0.95, section: "A" },
    { tSec: 0.0, durSec: 0.1, part: "hihat", pitch: 0, velocity: 0.7, section: "A" },
    { tSec: 0.0, durSec: 0.5, part: "keys", pitch: 4, velocity: 0.6, section: "A" },
    { tSec: 10.0, durSec: 0.3, part: "lead", pitch: 12, velocity: 0.9, section: "B" },
    { tSec: 20.0, durSec: 0.1, part: "snare", pitch: 0, velocity: 1.0, section: "fill" },
  ];

  const f0 = sampleCueFrame(cues, 0.02, 98);
  assert.equal(f0.section, "A");
  assert.equal(f0.bass_pitch, -22);
  assert.ok(f0.bass_vel > 0.8);
  assert.ok(f0.kick > 0.8);
  assert.ok(f0.hihat > 0.5);
  assert.ok(f0.chord_energy > 0.1);

  const fB = sampleCueFrame(cues, 10.05, 98);
  assert.equal(fB.section, "B");
  assert.equal(fB.lead_pitch, 12);
  assert.ok(fB.lead_vel > 0.7);

  const fFill = sampleCueFrame(cues, 20.02, 98);
  assert.equal(fFill.section, "fill");
  assert.ok(fFill.snare > 0.8);
});

test("Stage B velvet_funk_engraving: loads once, renders all sections, and reflects density/palette controls", () => {
  const simonSource = fs.readFileSync("examples/greyhound/velvet_funk/velvet_funk_engraving.simon", "utf8");
  const exported = exportCartridge({
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: { title: "Velvet Funk", author: "Simon", license: "MIT" },
    source: simonSource,
    modules: [],
    libraries: ALL_STD_LIBRARIES.map((l) => l.id),
    capabilities: { required: ["gfx.segment", "anim.keyframe"] },
    presentation: { entryEvent: "render", role: "exhibit" },
    seed: 77,
    initialState: null,
    assets: {},
  });
  assert.equal(exported.ok, true);
  if (!exported.ok) return;

  const basePayload = {
    t_sec: 1.0,
    beat: 1.633,
    section: "A",
    bass_pitch: -22,
    bass_vel: 0.85,
    kick: 0.7,
    snare: 0.4,
    hihat: 0.6,
    lead_pitch: 7,
    lead_vel: 0.75,
    chord_energy: 0.4,
    rms_energy: 0.62,
    spectral_brightness: 0.48,
    density: 2,
    palette: "toolglass-warm",
  };

  const core = createGreyhoundWorkerCore();
  const loaded = core.handle({
    kind: "load",
    incarnation: 1,
    cartridgeJson: exported.json,
    expectedCanonicalDigest: exported.digest,
    entryEvent: "render",
    initialPayload: basePayload,
  });
  assert.equal(loaded.ok, true);
  if (!loaded.ok || loaded.kind !== "loaded") return;

  const sceneWarm = planToSafeSvgScene(loaded.plan as never);
  assert.equal(sceneWarm.ok, true);

  // Change palette and density -> deterministic checked Simon change
  const stepped = core.handle({
    kind: "step",
    incarnation: 1,
    event: "render",
    payload: { ...basePayload, section: "fill", density: 3, palette: "cobalt-ink" },
  });
  assert.equal(stepped.ok, true);
  if (!stepped.ok || stepped.kind !== "stepped") return;
  const sceneCobalt = planToSafeSvgScene(stepped.plan as never);
  assert.equal(sceneCobalt.ok, true);
  if (sceneWarm.ok && sceneCobalt.ok) {
    assert.notDeepEqual(sceneWarm.scene.elements, sceneCobalt.scene.elements);
    assert.ok(sceneCobalt.scene.elements.length > sceneWarm.scene.elements.length);
  }

  // Spectral brightness & RMS energy modulate engraving geometry deterministically
  const stepBright = core.handle({
    kind: "step",
    incarnation: 1,
    event: "render",
    payload: { ...basePayload, rms_energy: 0.95, spectral_brightness: 0.92 },
  });
  assert.equal(stepBright.ok, true);
  if (stepBright.ok && stepBright.kind === "stepped" && sceneWarm.ok) {
    const sceneBright = planToSafeSvgScene(stepBright.plan as never);
    assert.equal(sceneBright.ok, true);
    if (sceneBright.ok) {
      assert.notDeepEqual(sceneWarm.scene.elements, sceneBright.scene.elements);
    }
  }
});

test("Stage B descriptor: admits canonical velvet_funk.exhibit.json fixture and enforces audio bounds", () => {
  // Tracked, provenance-pinned descriptor generated by scripts/build-greyhound.mjs; the strict
  // generated-artifact equality gate lives in scripts/greyhound-descriptor-gate.mjs.
  const raw = JSON.parse(fs.readFileSync("tests/fixtures/velvet_funk.exhibit.json", "utf8"));
  const ok = admitExhibitDescriptor(raw);
  assert.equal(ok.ok, true);

  const tooLongAudio = {
    ...raw,
    preparedMedia: raw.preparedMedia.map((m: Record<string, unknown>) =>
      m.kind === "audio" ? { ...m, durationSec: 45 } : m
    ),
  };
  assert.equal(admitExhibitDescriptor(tooLongAudio).ok, false);

  const tooLargeDecoded = {
    ...raw,
    preparedMedia: raw.preparedMedia.map((m: Record<string, unknown>) =>
      m.kind === "audio" ? { ...m, decodedBytes: 20 * 1024 * 1024 } : m
    ),
  };
  assert.equal(admitExhibitDescriptor(tooLargeDecoded).ok, false);
});
