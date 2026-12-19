/**
 * SIMON-BABY-INTEGRATE-004 — Velvet Funk Fresh-Process Portable Replay CLI
 *
 * Reads a saved Velvet Funk cartridge JSON file and renders audio + hero
 * artwork strictly from the persisted cartridge state and loaded graph.
 *
 * Usage:
 *   node examples/baby/velvet_funk/replay.mjs [cartridge-path]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderVelvetFunkFromCartridge } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const cartPath = process.argv[2] ?? path.join(here, "out", "velvet_funk.cartridge.json");
const rawJson = fs.readFileSync(cartPath, "utf8");

const replayed = renderVelvetFunkFromCartridge(rawJson, { renderPreviewFrames: false });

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
      measuredTiming: replayed.media.measuredTiming,
      pins: replayed.pins,
    },
    null,
    2
  )
);
