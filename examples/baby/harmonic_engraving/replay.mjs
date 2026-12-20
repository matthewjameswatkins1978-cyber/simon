/**
 * SIMON-BABY-INTEGRATE-003 — Fresh-Process Portable Replay CLI
 *
 * Reads a saved Harmonic Engraving cartridge JSON file and renders audio +
 * graphics strictly from the cartridge state, params, and loaded graph.
 *
 * Usage:
 *   node examples/baby/harmonic_engraving/replay.mjs [cartridge-path]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderHarmonicEngravingFromCartridge } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const cartPath = process.argv[2] ?? path.join(here, "out", "harmonic_engraving.cartridge.json");
const rawJson = fs.readFileSync(cartPath, "utf8");

const replayed = renderHarmonicEngravingFromCartridge(rawJson);

console.log(
  JSON.stringify(
    {
      ok: replayed.ok,
      seed: replayed.seed,
      steps: replayed.steps,
      traceHash: replayed.traceHash,
      wavSha256: replayed.media.wavSha256,
      midiSha256: replayed.media.midiSha256,
      heroSvgSha256: replayed.media.heroSvgSha256,
      pngSha256: replayed.media.pngSha256,
      samplingMode: replayed.media.samplingMode,
      storyboardFrames: replayed.media.storyboardFrames.map((f) => ({
        frameIndex: f.frameIndex,
        sha256: f.sha256,
      })),
      pins: replayed.pins,
    },
    null,
    2
  )
);
