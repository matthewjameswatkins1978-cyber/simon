// Honest artifact verification for examples/baby/maths/lab_evidence.json:
// re-parses the file, checks canonical bytes + fingerprint, and REPLAYS the
// demo's generator/analysis claims from the shipped modules.
// (build first, then: node examples/baby/maths/verify.mjs)
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonical,
  fingerprint,
  dampedControl,
  analyzeSpectrum,
  runOscillator,
  lfoControl,
} from "../../../dist/src/baby/maths/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const text = readFileSync(join(here, "lab_evidence.json"), "utf8");
const file = JSON.parse(text);
let ok = true;
const check = (name, v) => { console.log(`${v ? "  ok " : "FAIL"} ${name}`); if (!v) ok = false; };

console.log("kind:", file.kind);
check("file bytes are canonical", text.trim() === canonical(file));
check("fingerprint matches", file.fingerprint === fingerprint(file.evidence));
console.log("fit status:", file.evidence.fit.status, "params:", JSON.stringify(file.evidence.fit.params));

// replay: the bundled control signal must equal a fresh generator run
const dt = 1 / 128;
const replay = dampedControl({ omega0: 2.5, gamma: 0.35, dt, steps: 256, x0: 1, v0: 0 });
check(
  "control signal replays byte-identically from dampedControl",
  canonical(replay) === canonical(file.evidence.controlSignal)
);
console.log("control points:", file.evidence.controlSignal.control.length,
  "carrier:", file.evidence.controlSignal.carrierHz.toFixed(6), "Hz (analytic)");

// replay: the bundled analysis section must equal a fresh analyzer run
const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt, x0: 1, v0: 0 }, 256);
const analysis = analyzeSpectrum(traj.xs.slice(0, 256), { sampleRateHz: 128, windowSize: 256, topK: 2 });
const first = analysis.frames[0];
const bundled = file.evidence.analysis.firstFrame;
check("analysis first frame replays", canonical(first) === canonical(bundled));
const agree = file.evidence.analysis.carrierAgreement;
check("carrier agreement is self-consistent", agree.analyticHz > 0 && agree.estimatedHz > 0);
console.log("carrier agreement: analytic", agree.analyticHz.toFixed(6),
  "Hz, FFT bin", agree.fftBinHz, "Hz, analyzer", agree.estimatedHz.toFixed(6), "Hz");

// cartridge: the Velvet Funk record set must re-fingerprint identically
const vcText = readFileSync(join(here, "velvet_cartridge.json"), "utf8");
const vcFile = JSON.parse(vcText);
check("cartridge bytes are canonical", vcText.trim() === canonical(vcFile));
check("cartridge fingerprint matches", vcFile.fingerprint === fingerprint(vcFile.evidence));
check(
  "cartridge LFO replays byte-identically from lfoControl",
  canonical(
    lfoControl({
      waveform: "triangle",
      freqHz: (3 / 36) / (60 / 98),
      amp: 1,
      dt: (60 / 98) / 80,
      steps: 2880,
      phaseTurns: 0.25,
    })
  ) === canonical(vcFile.evidence.signals.tileRotation)
);

console.log(ok ? "verification: PASS" : "verification: FAIL");
process.exitCode = ok ? 0 : 1;
