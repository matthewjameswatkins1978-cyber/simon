/**
 * SIMON-CONSOLIDATE-001 — The Expressive Machine Fresh-Process Portable Replay CLI
 *
 * Usage:
 *   node examples/baby/expressive_machine/replay.mjs [cartridge-path]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderExpressiveMachineFromCartridge } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const cartPath = process.argv[2] ?? path.join(here, "out", "expressive_machine.cartridge.json");
const rawJson = fs.readFileSync(cartPath, "utf8");

const replayed = renderExpressiveMachineFromCartridge(rawJson);

console.log(
  JSON.stringify(
    {
      ok: replayed.ok,
      seed: replayed.seed,
      steps: replayed.steps,
      traceHash: replayed.traceHash,
      wavSha256: replayed.media.wavSha256,
      midiSha256: replayed.media.midiSha256,
      mcfSha256: replayed.media.mcfSha256,
      heroSvgSha256: replayed.media.heroSvgSha256,
      pngSha256: replayed.media.pngSha256,
      measuredTiming: replayed.media.measuredTiming,
      pins: replayed.pins,
    },
    null,
    2
  )
);
