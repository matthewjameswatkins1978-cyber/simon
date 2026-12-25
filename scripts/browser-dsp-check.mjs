/**
 * Actual browser-host smoke qualification for SIMON-SOUND-REUSE-001.
 * Bundles src/host/baby-sound-dsp.ts for the browser with esbuild, runs it in
 * headless Chrome/Edge, and prints the observed JSON result.
 * Usage: node scripts/browser-dsp-check.mjs
 */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const browser = candidates.find((p) => existsSync(p));
if (!browser) {
  console.error("No Chrome/Edge found; set CHROME_PATH to run the browser check.");
  process.exit(2);
}

const repo = resolve(process.cwd());
const dir = mkdtempSync(join(tmpdir(), "simon-dsp-browser-"));
try {
  const entry = join(dir, "entry.ts");
  writeFileSync(entry, `
import {
  createEffect, createEffectsRack, createOscillatorBank, createGranularProcessor,
} from ${JSON.stringify(join(repo, "src/host/baby-sound-dsp.ts").replace(/\\/g, "/"))};

const sr = 16000;
const frames = 512;
const input = new Float32Array(frames);
for (let i = 0; i < frames; i++) input[i] = Math.sin(2 * Math.PI * 250 * i / sr) * 0.3;
const result: Record<string, unknown> = { userAgent: navigator.userAgent, effects: {}, finite: true };
function runEffect(type: string) {
  const t0 = performance.now();
  const fx = createEffect({ type } as never);
  fx.prepare(sr, 512);
  const l = Float32Array.from(input); const r = Float32Array.from(input);
  for (let pos = 0; pos + 128 <= frames; pos += 128) fx.process(l.subarray(pos, pos + 128), r.subarray(pos, pos + 128), 128);
  let peak = 0; let finite = true;
  for (let i = 0; i < frames; i++) { if (!Number.isFinite(l[i])) finite = false; peak = Math.max(peak, Math.abs(l[i])); }
  if (!finite) result.finite = false;
  return { ms: Math.round((performance.now() - t0) * 1000) / 1000, peak: Math.round(peak * 10000) / 10000, finite, memoryBytes: fx.getState().memoryBytes };
}
for (const t of ["svf", "chorus", "phaser", "reverb", "dynamics", "leslie", "tape"]) (result.effects as Record<string, unknown>)[t] = runEffect(t);

const rack = createEffectsRack({ sampleRate: sr, maxBlockFrames: 512, inserts: { ch: [{ type: "svf" }, { type: "delay", params: { timeMs: 5 } }] }, sends: { hall: { chain: [{ type: "reverb" }] } }, master: [{ type: "dynamics" }] });
const rl = Float32Array.from(input); const rr = Float32Array.from(input); const wl = new Float32Array(frames); const wr = new Float32Array(frames);
rack.processFull("ch", { left: rl, right: rr, frames });
rack.processSend("hall", { left: rl, right: rr, frames }, { left: wl, right: wr, frames });
let rackPeak = 0;
for (let i = 0; i < frames; i++) { if (!Number.isFinite(rl[i]) || !Number.isFinite(wl[i])) result.finite = false; rackPeak = Math.max(rackPeak, Math.abs(rl[i]), Math.abs(wl[i])); }
result.rack = { peak: Math.round(rackPeak * 10000) / 10000, effects: rack.getState().effectCount, memoryBytes: rack.getState().memoryBytes };

const bank = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 128, seed: 3, slots: [{ type: "analog" }, { type: "fm" }, { type: "wavetable", wavetable: "saw" }] });
const ol = new Float32Array(frames); const or = new Float32Array(frames); const al = new Float32Array(frames); const ar = new Float32Array(frames);
const t0 = performance.now();
for (let pos = 0; pos + 128 <= frames; pos += 128) bank.renderBlock(220, { left: ol.subarray(pos, pos + 128), right: or.subarray(pos, pos + 128) }, 128, { left: al.subarray(pos, pos + 128), right: ar.subarray(pos, pos + 128) });
let oscPeak = 0;
for (let i = 0; i < frames; i++) { if (!Number.isFinite(ol[i]) || !Number.isFinite(al[i])) result.finite = false; oscPeak = Math.max(oscPeak, Math.abs(ol[i]), Math.abs(al[i])); }
result.oscillators = { ms: Math.round((performance.now() - t0) * 1000) / 1000, peak: Math.round(oscPeak * 10000) / 10000, memoryBytes: bank.getState().memoryBytes };

const gp = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 128, bufferSeconds: 0.25, seed: 4 });
const src = new Float32Array(4000); for (let i = 0; i < src.length; i++) src[i] = Math.sin(2 * Math.PI * 220 * i / sr) * 0.5;
gp.loadSource(src); gp.setFrozen(true); gp.setParameter("density", 20);
const gl = new Float32Array(frames); const gr = new Float32Array(frames);
const tg = performance.now();
for (let pos = 0; pos + 128 <= frames; pos += 128) gp.process(gl.subarray(pos, pos + 128), gr.subarray(pos, pos + 128), 128);
let gPeak = 0;
for (let i = 0; i < frames; i++) { if (!Number.isFinite(gl[i]) || !Number.isFinite(gr[i])) result.finite = false; gPeak = Math.max(gPeak, Math.abs(gl[i]), Math.abs(gr[i])); }
result.granular = { ms: Math.round((performance.now() - tg) * 1000) / 1000, peak: Math.round(gPeak * 10000) / 10000, memoryBytes: gp.getState().memoryBytes };
result.contract = "simon.sound.reuse.browser-check.v1";
document.getElementById("result")!.textContent = JSON.stringify(result);
`);
  const out = await build({ entryPoints: [entry], bundle: true, format: "iife", platform: "browser", write: false });
  const code = out.outputFiles[0].text;
  const errorHook = `window.onerror=function(m,s,l,c,e){var el=document.getElementById('result'); if(el) el.textContent=JSON.stringify({error:String(m),source:String(s),line:l,col:c,stack:e&&e.stack});return false;};`;
  const html = `<!doctype html><html><body><pre id="result">PENDING</pre><script>${errorHook}</script><script>${code.replace(/<\/script>/g, "<\\/script>")}</script></body></html>`;
  const htmlPath = join(dir, "index.html");
  writeFileSync(htmlPath, html);
  const dom = execFileSync(browser, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--allow-file-access-from-files",
    "--virtual-time-budget=5000", "--dump-dom", `file:///${htmlPath.replace(/\\/g, "/")}`,
  ], { encoding: "utf8", timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
  const m = /<pre id="result">([\s\S]*?)<\/pre>/.exec(dom);
  if (!m) {
    console.error("Could not find result element in browser DOM output.");
    console.error(dom.slice(0, 1000));
    process.exit(1);
  }
  const parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  console.log(JSON.stringify(parsed, null, 2));
  if (parsed.finite !== true) process.exit(1);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
