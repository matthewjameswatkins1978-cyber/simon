#!/usr/bin/env node
/**
 * SIMON 0.2 comparative benchmark — reproducible per-checkout measurements.
 *
 * Run from a built checkout:  node scripts/bench-baseline.mjs [--out file.json]
 * Uses existing dist build, existing fixture workloads/examples and oracles.
 * Complements (does not replace) `npm run bench` and `scripts/qualify-suite.mjs`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outPath = outIdx >= 0 ? args[outIdx + 1] : null;

const WARMUP = 3;
const SAMPLES = 7;

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
function stats(samplesMs) {
  return {
    n: samplesMs.length,
    warmup: WARMUP,
    medianMs: Number(median(samplesMs).toFixed(4)),
    minMs: Number(Math.min(...samplesMs).toFixed(4)),
    maxMs: Number(Math.max(...samplesMs).toFixed(4)),
    samplesMs: samplesMs.map((v) => Number(v.toFixed(4))),
  };
}
function timed(fn, samples = SAMPLES) {
  for (let i = 0; i < WARMUP; i++) fn();
  const out = [];
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now();
    fn();
    out.push(performance.now() - t0);
  }
  return stats(out);
}

function git(argsList) {
  const r = spawnSync("git", argsList, { cwd: root, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

function measureColdImport(entryRel) {
  const entryAbs = path.join(root, entryRel);
  if (!fs.existsSync(entryAbs)) return null;
  const url = pathToFileURL(entryAbs).href;
  const code = `const t=performance.now(); await import(${JSON.stringify(url)}); console.log(JSON.stringify({ms:performance.now()-t}));`;
  const samples = [];
  for (let i = 0; i < WARMUP + SAMPLES; i++) {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: root, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`cold import failed for ${entryRel}: ${r.stderr}`);
    const line = r.stdout.trim().split("\n").pop();
    const parsed = JSON.parse(line);
    if (i >= WARMUP) samples.push(parsed.ms);
  }
  return stats(samples);
}

const core = await import(pathToFileURL(path.join(root, "dist/src/core/index.js")).href);
const host = await import(pathToFileURL(path.join(root, "dist/src/host/index.js")).href);
const oracles = await import(pathToFileURL(path.join(root, "dist/benchmarks/oracles.js")).href);
const { check, plan, describe } = core;
const { REFERENCE_MANIFEST, createCombinedReferenceHost, run } = host;

const fixtures = [
  { id: "W1", file: "examples/w1_turtle_star.simon", event: "draw", payload: { steps: oracles.W1_STEPS }, state: null },
  { id: "W2", file: "examples/w2_music_pattern.simon", event: "render", payload: oracles.W2_INPUT, state: null },
  { id: "W3", file: "examples/w3_stateful_counter.simon", event: "click", payload: oracles.W3_EVENTS[0], state: oracles.W3_INITIAL_STATE },
  { id: "W4", file: "examples/w4_physics_oscillator.simon", event: "simulate", payload: oracles.W4_EVENT, state: oracles.W4_INITIAL_STATE },
  { id: "W5", file: "examples/w5_data_transform.simon", event: "summarize", payload: oracles.W5_EVENT, state: null },
];

const hostBundle = createCombinedReferenceHost();
const fixtureTimings = [];
for (const fx of fixtures) {
  const src = fs.readFileSync(path.join(root, fx.file), "utf8");
  const checkTiming = timed(() => {
    const r = check(src, { manifest: REFERENCE_MANIFEST });
    if (r.status !== "valid") throw new Error(`${fx.id} check not valid: ${JSON.stringify(r.diagnostics)}`);
  });
  const checked = check(src, { manifest: REFERENCE_MANIFEST });
  const planResult = plan(checked, fx.event, fx.payload, fx.state);
  if (planResult.ok !== true) throw new Error(`${fx.id} plan not ok: ${JSON.stringify(planResult)}`);
  const planTiming = timed(() => {
    const r = plan(checked, fx.event, fx.payload, fx.state);
    if (r.ok !== true) throw new Error(`${fx.id} plan not ok`);
  });
  const precomputedPlans = Array.from({ length: WARMUP + SAMPLES }, () => plan(checked, fx.event, fx.payload, fx.state));
  const hostSamples = [];
  for (let i = 0; i < precomputedPlans.length; i++) {
    const t0 = performance.now();
    const outcome = run(precomputedPlans[i], hostBundle.manifest, hostBundle.grants, hostBundle.executors);
    const ms = performance.now() - t0;
    if (outcome.status !== "ok" || outcome.executedCount !== outcome.totalActions) throw new Error(`${fx.id} host run not ok: ${JSON.stringify(outcome).slice(0, 300)}`);
    if (i >= WARMUP) hostSamples.push(ms);
  }
  fixtureTimings.push({
    id: fx.id,
    file: fx.file,
    check: checkTiming,
    plan: planTiming,
    hostRun: stats(hostSamples),
    fuelUsed: planResult.metrics.fuelUsed,
  });
}

const describeTiming = timed(() => {
  const text = describe({ manifest: REFERENCE_MANIFEST });
  if (typeof text !== "string" || text.length === 0) throw new Error("describe returned empty");
});
const describeChars = describe({ manifest: REFERENCE_MANIFEST }).length;

const registryEntry = path.join(root, "dist/src/baby/registry.js");
let discovery = null;
if (fs.existsSync(registryEntry)) {
  const reg = await import(pathToFileURL(registryEntry).href);
  const ecosystem = reg.createIntegratedBabyEcosystem();
  const catalogueTiming = timed(() => {
    const r = reg.createIntegratedBabyEcosystem();
    if (r.ecosystem.entries.length === 0) throw new Error("empty baby catalogue");
  });
  discovery = {
    allFrameworkRegistry: {
      entry: "dist/src/baby/registry.js",
      coldImport: measureColdImport("dist/src/baby/registry.js"),
      catalogueBuild: catalogueTiming,
      counts: {
        modules: ecosystem.ecosystem.modules.length,
        entries: ecosystem.ecosystem.entries.length,
        contracts: ecosystem.ecosystem.contracts.size,
        docs: ecosystem.docs.size,
      },
      catalogueJsonChars: JSON.stringify(ecosystem.ecosystem).length,
    },
  };
}

const registrationEntry = path.join(root, "dist/src/baby/registration.js");
if (fs.existsSync(registrationEntry)) {
  const registration = await import(pathToFileURL(registrationEntry).href);
  const { createDefaultEcosystem } = await import(pathToFileURL(path.join(root, "dist/src/library/registry.js")).href);
  const maths = await import(pathToFileURL(path.join(root, "dist/src/baby/maths/index.js")).href);
  const selected = registration.registerBabyContributions(createDefaultEcosystem(), [maths.BABY_MATHS_CONTRIBUTION]);
  const selectedTiming = timed(() => {
    const r = registration.registerBabyContributions(createDefaultEcosystem(), [maths.BABY_MATHS_CONTRIBUTION]);
    if (r.ecosystem.entries.length === 0) throw new Error("empty selected catalogue");
  });
  discovery = {
    ...(discovery ?? {}),
    selectedRegistration: {
      entry: "dist/src/baby/registration.js",
      coldImport: measureColdImport("dist/src/baby/registration.js"),
      catalogueBuildWithMathsOnly: selectedTiming,
      counts: {
        modules: selected.ecosystem.modules.length,
        entries: selected.ecosystem.entries.length,
        contracts: selected.ecosystem.contracts.size,
        docs: selected.docs.size,
      },
      catalogueJsonChars: JSON.stringify(selected.ecosystem).length,
    },
  };
}

const coldEntries = {
  embedded: measureColdImport("dist/src/embedded.js"),
  runtime: measureColdImport("dist/src/runtime.js"),
  runtimeHost: measureColdImport("dist/src/runtime-host.js"),
  coreHost: measureColdImport("dist/src/core-host.js"),
  authoringDefault: measureColdImport("dist/src/index.js"),
  registrationOnly: fs.existsSync(registrationEntry) ? measureColdImport("dist/src/baby/registration.js") : null,
};

const cpu = os.cpus()[0]?.model ?? "unknown";
const report = {
  schema: "simon.bench.baseline.v0.2",
  generatedAt: new Date().toISOString(),
  checkout: {
    root,
    headSha: git(["rev-parse", "HEAD"]),
    branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
    trackedClean: git(["status", "--porcelain", "--untracked-files=no"]) === "",
    untrackedNote: "Untracked harness/evidence files may be present in the isolated measurement checkout; tracked source files are unmodified.",
  },
  environment: {
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    cpuModel: cpu,
    cpuCount: os.cpus().length,
    totalMemGiB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    node: process.version,
    v8: process.versions.v8,
    flags: { warmup: WARMUP, samplesPerMeasurement: SAMPLES },
    concurrencyNote:
      "Measured on the shared Windows host while other Pi agent sessions were running; not a quiet-machine or isolated container. Spread (min/max) is reported; compare like-for-like medians, not inflated precision.",
    scopeNote:
      "In-process warm timings use performance.now(); cold import timings spawn a fresh Node process per sample and therefore include process startup. No physical MIDI/audio latency or A/V playback is claimed.",
  },
  coldImportMs: coldEntries,
  discovery,
  coreTimings: {
    describe: { timing: describeTiming, chars: describeChars },
    fixtures: fixtureTimings,
  },
};

const json = JSON.stringify(report, null, 2);
if (outPath) fs.writeFileSync(path.resolve(root, outPath), json + "\n");
else console.log(json);
