import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";

// Explicit CHROME_PATH overrides discovery (used by CI to force a known
// browser or to verify unavailable/broken prerequisite behavior). Default
// candidates are probed operationally, not merely by file existence: a Linux
// wrapper script whose real binary is missing must not be treated as a browser.
const explicitBrowserPath = process.env.CHROME_PATH;
const browserCandidates = (explicitBrowserPath
  ? [explicitBrowserPath]
  : [
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
    ]).filter((p): p is string => typeof p === "string" && p.length > 0);

type BrowserProbe = { readonly path: string; readonly ok: boolean; readonly reason: string };
function probeBrowser(candidate: string): BrowserProbe {
  if (!existsSync(candidate)) return { path: candidate, ok: false, reason: "missing file" };
  const probe = spawnSync(candidate, ["--version"], { encoding: "utf8", timeout: 15_000 });
  if (probe.error) return { path: candidate, ok: false, reason: probe.error.message };
  const version = `${probe.stdout ?? ""} ${probe.stderr ?? ""}`.trim();
  if (probe.status !== 0) {
    return { path: candidate, ok: false, reason: `--version exited ${probe.status}${version ? `: ${version.slice(0, 120)}` : ""}` };
  }
  if (!/(Chrome|Chromium|Microsoft Edge|Edg)[/ ]?\d+\.\d+/i.test(version)) {
    return { path: candidate, ok: false, reason: `unexpected --version output: ${version.slice(0, 120) || "(empty)"}` };
  }
  return { path: candidate, ok: true, reason: version };
}

const browserProbes = browserCandidates.map(probeBrowser);
const operationalBrowser = browserProbes.find((probe) => probe.ok);
const strictBrowserGate = process.env.SIMON_STRICT_BROWSER === "1";
const unavailableBrowserReason = `no operational Chrome/Chromium/Edge browser (${browserProbes
  .map((probe) => `${probe.path}: ${probe.reason}`)
  .join("; ")})`;

test("realtime browser: genuine AudioContext + AudioWorklet live qualification (headless Chrome/Edge)", {
  skip: operationalBrowser ? false : strictBrowserGate ? false : `${unavailableBrowserReason}; set CHROME_PATH or SIMON_STRICT_BROWSER=1 to require a genuine browser`,
}, () => {
  assert.ok(operationalBrowser, `strict browser gate failed: ${unavailableBrowserReason}`);
  const out = execFileSync(process.execPath, ["scripts/browser-realtime-check.mjs", "--seconds=1", "--voices=8", "--uiLoad=false"], {
    encoding: "utf8", timeout: 90_000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, CHROME_PATH: operationalBrowser.path },
  });
  const result = JSON.parse(out) as Record<string, any>;
  assert.equal(result.ok, true, `browser check failed: ${String(result.error ?? "")}`);
  assert.equal(result.windowError, undefined);
  assert.equal(result.contextState, "running");
  assert.ok(result.sampleRate >= 8_000 && result.sampleRate <= 96_000);
  assert.equal(result.engineSampleRate, result.sampleRate, "engine uses actual AudioContext/device sample rate");
  assert.equal(result.contextState, "running");
  assert.ok(result.controlCount > 100, `controls discovered: ${result.controlCount}`);
  assert.equal(result.complex4.activeVoices, 4, "4 complex stereo voices live");
  assert.equal(result.simple8.activeVoices, 8, "8 simpler voices live");
  assert.ok(result.complex4.meters.peakLeft > 0.001 || result.complex4.meters.rmsLeft > 0.001, "live audio meters non-zero");
  assert.equal(result.complex4.meters.clippedSamples, 0);
  assert.ok(result.complex4.stats.totalBlocks > 10, "AudioWorklet process() ran live");
  assert.equal(result.complex4.stats.renderQuantumFrames, 128);
  assert.ok(result.complex4.stats.deadlineMs > 2 && result.complex4.stats.deadlineMs < 3);
  assert.equal(result.latency.physicalMeasured, false);
  assert.ok(result.latency.browserEstimated.apiSources.includes("AudioContext.baseLatency"));
  assert.ok(result.latency.browserEstimated.renderQuantumFrames === 128);
  assert.equal(result.suspendResume.suspended, true);
  assert.equal(result.suspendResume.resumed, false);
  assert.equal(result.stopped, true);
});
