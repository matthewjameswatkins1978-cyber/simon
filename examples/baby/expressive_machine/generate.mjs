/**
 * SIMON-CONSOLIDATE-001 — The Expressive Machine Artifact Generator
 *
 * Deterministic (seed = 2026). Run after `npm run build`:
 *   node examples/baby/expressive_machine/generate.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runExpressiveMachinePipeline } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
fs.mkdirSync(outDir, { recursive: true });

const result = runExpressiveMachinePipeline({ seed: 2026 });

const wavPath = path.join(outDir, "expressive_machine.wav");
const midiPath = path.join(outDir, "expressive_machine.mid");
const mcfPath = path.join(outDir, "expressive_machine.mcf");
const svgPath = path.join(outDir, "expressive_machine_hero.svg");
const pngPath = path.join(outDir, "expressive_machine_hero.png");
const cartPath = path.join(outDir, "expressive_machine.cartridge.json");
const analysisPath = path.join(outDir, "analysis_bundle.json");

fs.writeFileSync(wavPath, result.media.wav);
fs.writeFileSync(midiPath, result.media.midi);
fs.writeFileSync(mcfPath, result.media.mcf);
fs.writeFileSync(svgPath, result.media.heroSvg, "utf8");
fs.writeFileSync(pngPath, result.media.heroPng);
fs.writeFileSync(cartPath, JSON.stringify(result.cartridge, null, 2), "utf8");

fs.writeFileSync(
  analysisPath,
  JSON.stringify(
    {
      seed: result.seed,
      steps: result.steps,
      connectTraceHash: result.connectTraceHash,
      reopenedTraceHash: result.reopenedTraceHash,
      reloadMediaMatches: result.reloadMediaMatches,
      umpMessageCount: result.media.umpMessageCount,
      beatSamplesCount: result.media.beatSamplesCount,
      measuredTiming: result.media.measuredTiming,
      hostHandles: result.hostHandles,
      discovery: result.discovery,
      reports: result.reports,
      harmonyEars: result.media.harmonyEars,
      spectralSummary: result.media.spectralSummary,
    },
    null,
    2
  ),
  "utf8"
);

console.log(
  JSON.stringify(
    {
      ok: true,
      seed: result.seed,
      connectTraceHash: result.connectTraceHash,
      reopenedTraceHash: result.reopenedTraceHash,
      reloadMediaMatches: result.reloadMediaMatches,
      umpMessageCount: result.media.umpMessageCount,
      beatSamplesCount: result.media.beatSamplesCount,
      measuredTiming: result.media.measuredTiming,
      artifacts: {
        wav: { bytes: result.media.wav.length, sha256: result.media.wavSha256 },
        midi: { bytes: result.media.midi.length, sha256: result.media.midiSha256 },
        mcf: { bytes: result.media.mcf.length, sha256: result.media.mcfSha256 },
        heroSvg: { bytes: Buffer.byteLength(result.media.heroSvg, "utf8"), sha256: result.media.heroSvgSha256 },
        heroPng: { bytes: result.media.heroPng.length, sha256: result.media.pngSha256 },
      },
    },
    null,
    2
  )
);
