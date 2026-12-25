/**
 * SIMON-CONNECT-LIVE-001 — working vertical slice demonstration.
 *
 * A clearly labelled virtual MIDI controller drives the Connect live session,
 * produces musical events through Baby Sound (SMF MIDI + rendered WAV) and
 * controls a visual parameter through Baby Graphics (beat keyframe + Bauhaus
 * SVG). Also shows the same controller coherently driving a lighting fixture.
 *
 * Run after `npm run build`:
 *   node examples/baby/connect/live/vertical-slice.mjs [--wav]
 */

import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeRat } from "../../../../dist/src/core/rational.js";
import { encodeMidi, buildScore } from "../../../../dist/src/baby/sound/groovebox.js";
import { renderBabyScore } from "../../../../dist/src/host/baby-sound-render.js";
import { runLiveVerticalSlice, driveVirtualControllerDemo } from "../../../../dist/src/baby/connect/live/vertical-slice.js";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "out");
await fs.mkdir(outDir, { recursive: true });
const writeWav = process.argv.includes("--wav");

const result = await runLiveVerticalSlice({
  title: "SIMON Live Vertical Slice — virtual controller → Sound + Graphics (+ Lighting)",
  tempoBpm: makeRat(120, 1),
  sampleRate: 48000,
  fps: 24,
  renderAudio: true,
  drive: driveVirtualControllerDemo,
});

if (!result.ok) {
  console.error("vertical slice failed", result);
  process.exit(1);
}

const midi = encodeMidi(result.sound.score, 480);
await fs.writeFile(join(outDir, "vertical-slice.mid"), midi);
await fs.writeFile(join(outDir, "vertical-slice.svg"), result.graphics.svg);
if (writeWav) {
  const score = buildScore(result.sound.pattern, "12-edo", makeRat(120, 1));
  const rendered = renderBabyScore(score, {
    allowedCapabilities: new Set(["audio.render_wav"]),
    maxActions: 16,
    maxPayloadBytes: 1_048_576,
  }, { sampleRate: 48000, maxSeconds: 10 });
  await fs.writeFile(join(outDir, "vertical-slice.wav"), rendered.wav);
}

const summary = {
  title: result.title,
  controller: result.controller,
  midi: result.midi,
  clock: result.clock,
  sound: {
    events: result.sound.score.events.length,
    midiBytes: result.sound.midiBytes,
    midiSha256: result.sound.midiSha256,
    wavBytes: result.sound.wavBytes,
    wavSha256: result.sound.wavSha256,
    audioFrames: result.sound.audioFrames,
    peak: result.sound.peak,
    rms: result.sound.rms,
  },
  graphics: {
    tension: result.graphics.tension,
    keyframeValue: result.graphics.keyframeValue,
    svgBytes: result.graphics.svg.length,
    svgSha256: result.graphics.svgSha256,
  },
  mapped: result.mapped,
  lighting: result.lighting,
};
console.log(JSON.stringify(summary, null, 2));
await fs.writeFile(join(here, "evidence", "vertical-slice-result.json"), JSON.stringify(summary, null, 2) + "\n").catch(async () => {
  await fs.mkdir(join(here, "evidence"), { recursive: true });
  await fs.writeFile(join(here, "evidence", "vertical-slice-result.json"), JSON.stringify(summary, null, 2) + "\n");
});
console.log(`\nArtifacts: ${join(outDir, "vertical-slice.mid")}, ${join(outDir, "vertical-slice.svg")}${writeWav ? ", " + join(outDir, "vertical-slice.wav") : ""}`);
console.log("Real hardware: NONE. Transport is the clearly labelled in-process virtual MIDI endpoint.");
