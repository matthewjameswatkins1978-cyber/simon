import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const browserCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => typeof p === "string" && p.length > 0);
const browserAvailable = browserCandidates.some((p) => existsSync(p));

test("realtime browser: genuine AudioContext + AudioWorklet live qualification (headless Chrome/Edge)", { skip: !browserAvailable }, () => {
  const out = execFileSync(process.execPath, ["scripts/browser-realtime-check.mjs", "--seconds=1", "--voices=8", "--uiLoad=false"], {
    encoding: "utf8", timeout: 90_000, maxBuffer: 8 * 1024 * 1024,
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
