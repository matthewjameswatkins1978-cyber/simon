/**
 * SIMON-CONSOLIDATE-001 — Velvet Funk Revision B Fresh-Process Portable Replay CLI
 *
 * Usage:
 *   node examples/baby/velvet_funk_revb/replay.mjs [cartridge-path]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderVelvetFunkRevBFromCartridge } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const cartPath = process.argv[2] ?? path.join(here, "out", "velvet_funk_revb.cartridge.json");
const rawJson = fs.readFileSync(cartPath, "utf8");

const replayed = renderVelvetFunkRevBFromCartridge(rawJson, { renderPreviewFrames: false });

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
