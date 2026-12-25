/**
 * Genuine live AudioContext + AudioWorklet qualification for
 * SIMON-SOUND-REALTIME-003. Bundles the worklet and browser host, serves them
 * over localhost, drives Headless Chrome via DevTools Protocol (no external
 * dependency), and prints the observed JSON result.
 *
 * Usage: node scripts/browser-realtime-check.mjs [--seconds=5] [--sampleRate=48000] [--voices=8]
 */
import { build } from "esbuild";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, extname } from "node:path";

const args = new Map(process.argv.slice(2).map((a) => {
  const i = a.indexOf("=");
  return i >= 0 ? [a.slice(0, i).replace(/^--/, ""), a.slice(i + 1)] : [a.replace(/^--/, ""), "true"];
}));
const seconds = Number(args.get("seconds") ?? 5);
const uiLoad = String(args.get("uiLoad") ?? "true") !== "false";
const requestedRate = args.get("sampleRate") ? Number(args.get("sampleRate")) : undefined;
const maxVoices = Number(args.get("voices") ?? 12);
if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 900) {
  console.error("--seconds must be in (0, 900]");
  process.exit(2);
}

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
  console.error("No Chrome/Edge found; set CHROME_PATH.");
  process.exit(2);
}
const repo = resolve(process.cwd());
const dir = mkdtempSync(join(tmpdir(), "simon-realtime-check-"));
const profile = join(dir, "profile");
mkdirSync(profile, { recursive: true });
let server = null;
let chrome = null;
let ws = null;
try {
  // Build worklet + browser page against source (browser ESM).
  const workletOut = await build({
    entryPoints: [join(repo, "src/host/baby-sound-realtime-worklet.ts")],
    bundle: true, format: "esm", platform: "browser", write: false, target: "es2022",
  });
  writeFileSync(join(dir, "worklet.js"), workletOut.outputFiles[0].text);
  const entry = join(dir, "entry.ts");
  writeFileSync(entry, `
import { createBrowserRealtimeHost } from ${JSON.stringify(join(repo, "src/host/baby-sound-realtime-browser.ts").replace(/\\/g, "/"))};
const result: Record<string, unknown> = { startedAt: new Date().toISOString(), stages: [] };
const stage = (s: string) => { (result.stages as string[]).push(s); };
window.addEventListener("error", (e) => { result.windowError = String(e.message); });
window.addEventListener("unhandledrejection", (e) => { result.unhandled = String(e.reason); });
(async () => {
  try {
    stage("create");
    const acOptions: Record<string, unknown> = { latencyHint: "interactive" };
    ${requestedRate ? `acOptions.sampleRate = ${Number(requestedRate)};` : ""}
    const host = createBrowserRealtimeHost({
      workletUrl: new URL("./worklet.js", location.href).href,
      audioContextOptions: acOptions as never,
      engineConfig: {
        maxVoices: ${maxVoices}, maxBlockFrames: 512, patchId: "house_synth",
        effects: {
          inserts: [{ type: "svf", params: { freqHz: 2200, resonance: 0.25 } }],
          sends: { hall: { chain: [{ type: "reverb", params: { decay: 0.55 } }], returnMix: 0.3 } },
          master: [{ type: "tape", params: { drive: 0.45, soften: 0.5, tone: 0.6, output: 0.5 } }, { type: "dynamics", params: { threshold: 0.7, ratio: 0.4, output: 0.1, limiter: 1 } }],
        },
        granular: { enabled: false, bufferSeconds: 0.5, seed: 5 },
      },
      telemetryIntervalBlocks: 0,
      warmupBlocks: 32,
    });
    let telemetryCount = 0;
    let lastTelemetry: unknown = null;
    host.onTelemetry((t) => { telemetryCount++; lastTelemetry = t; });
    stage("start");
    await host.start();
    const state0 = await host.getState();
    result.contextState = host.state;
    result.sampleRate = host.sampleRate;
    result.engineSampleRate = state0.sampleRate;
    result.maxBlockFrames = state0.maxBlockFrames;
    result.latency = host.getLatencyReport();
    const controls = await host.listControls();
    result.controlCount = controls.length;
    result.describe = await host.describeControl("fx.master.0.tape.drive");
    result.setGain = await host.setControl("master.gain", 0.7);
    stage("events");
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await sleep(200);
    let seq = 1;
    const t0 = performance.now();
    // Phase 1: 4 complex stereo voices + live effects rack
    await host.panic();
    await host.resetStats();
    for (let i = 0; i < 4; i++) host.enqueueEvent({ kind: "noteOn", seq: seq++, channel: 0, key: 60 + i * 4, value: 110, sourceId: "browser-check" });
    await sleep(${Math.max(300, Math.round(seconds * 1000 * 0.4))});
    const statsComplex = await host.getStats();
    const stateComplex = await host.getState();
    result.complex4 = { framesElapsed: stateComplex.currentFrame - state0.currentFrame, activeVoices: stateComplex.activeVoices, tailVoices: stateComplex.tailVoices, meters: stateComplex.meters, queue: stateComplex.queue, counts: stateComplex.counts, stats: statsComplex };
    // Phase 2: 8 simpler voices (bass patch, one active slot)
    await host.panic();
    await host.setPatch("bass_synth");
    await host.setControl("synth.slot1.enabled", false);
    await sleep(120);
    await host.resetStats();
    for (let i = 0; i < 8; i++) host.enqueueEvent({ kind: "noteOn", seq: seq++, channel: 0, key: 36 + i, value: 100, sourceId: "browser-check" });
    await sleep(${Math.max(250, Math.round(seconds * 1000 * 0.2))});
    const statsSimple = await host.getStats();
    const stateSimple = await host.getState();
    result.simple8 = { activeVoices: stateSimple.activeVoices, meters: stateSimple.meters, counts: stateSimple.counts, stats: statsSimple };
    // Phase 3: concurrent graphics/interface activity on the main browser thread
    ${uiLoad ? `stage("ui-load");
    await host.panic();
    await host.setPatch("house_synth");
    await host.setControl("synth.slot1.enabled", true);
    await sleep(120);
    let uiRunning = true; let uiFrames = 0; let uiDomUpdates = 0;
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256; document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const uiLoop = () => {
      if (!uiRunning) return;
      uiFrames++;
      for (let k = 0; k < 4000; k++) { const x = Math.sin(k * 0.01 + uiFrames); if (x > 2) uiDomUpdates++; }
      if (ctx) { ctx.fillStyle = \`hsl(\${uiFrames % 360} 70% 45%)\`; ctx.fillRect(0, 0, 256, 256); ctx.strokeStyle = "#fff"; ctx.beginPath(); for (let j = 0; j < 64; j++) { const a = (j / 64) * Math.PI * 2 + uiFrames * 0.02; const r = 100 + 20 * Math.sin(j * 0.4 + uiFrames * 0.05); ctx.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } ctx.stroke(); }
      requestAnimationFrame(uiLoop);
    };
    requestAnimationFrame(uiLoop);
    const uiInterval = setInterval(() => { uiDomUpdates++; document.getElementById("result")!.textContent = "UI-ACTIVE " + uiFrames + " " + uiDomUpdates; }, 4);
    await host.resetStats();
    for (let i = 0; i < 4; i++) host.enqueueEvent({ kind: "noteOn", seq: seq++, channel: 0, key: 48 + i * 4, value: 105, sourceId: "browser-check" });
    await sleep(${Math.max(400, Math.round(seconds * 1000 * 0.3))});
    uiRunning = false; clearInterval(uiInterval); canvas.remove();
    const statsUi = await host.getStats();
    const stateUi = await host.getState();
    result.uiLoad = { uiAnimationFrames: uiFrames, uiDomUpdates, activeVoices: stateUi.activeVoices, meters: stateUi.meters, stats: statsUi };` : ""}
    stage("controls");
    const bypass = await host.setControl("fx.master.0.tape.bypass", true);
    const patch2 = await host.applyFxPatch("warm_room");
    await host.setMuted(true);
    await new Promise((r) => setTimeout(r, 150));
    const stateMuted = await host.getState();
    result.muted = stateMuted.muted;
    await host.setMuted(false);
    await host.panic();
    await host.suspend();
    await new Promise((r) => setTimeout(r, 100));
    const stateSuspended = await host.getState();
    await host.resume();
    await new Promise((r) => setTimeout(r, 100));
    const stateResumed = await host.getState();
    result.suspendResume = { suspendedMuted: stateMuted.muted, suspended: stateSuspended.suspended, resumed: stateResumed.suspended };
    result.bypass = bypass;
    result.fxPatch = patch2;
    stage("stats");
    const stats = await host.getStats();
    const elapsedWallMs = performance.now() - t0;
    result.wallMs = Math.round(elapsedWallMs);
    result.stats = stats;
    result.telemetry = { count: telemetryCount, last: lastTelemetry };
    const stateEnd = await host.getState();
    result.finalFrame = stateEnd.currentFrame;
    result.audioSecondsProcessedEstimate = (stateEnd.currentFrame - state0.currentFrame) / (host.sampleRate || 1);
    await host.stop();
    result.stopped = !host.started;
    result.ok = true;
  } catch (e) {
    result.error = String(e) + " " + (e && (e as Error).stack ? (e as Error).stack : "");
    result.ok = false;
  }
  (window as unknown as { __result: unknown }).__result = result;
})();
`);
  const pageOut = await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "browser", write: false, target: "es2022" });
  writeFileSync(join(dir, "page.js"), pageOut.outputFiles[0].text);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><title>simon realtime qualification</title></head><body><pre id="result">RUNNING</pre><script type="module" src="./page.js"></script></body></html>`);
  // Serve over localhost
  const mime = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
  server = createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];
    const file = join(dir, url === "/" ? "index.html" : url.replace(/^\/+/, ""));
    if (!file.startsWith(dir) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const port = server.address().port;
  const pageUrl = `http://127.0.0.1:${port}/index.html`;
  // Launch Chrome with CDP on ephemeral port
  chrome = spawn(browser, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--autoplay-policy=no-user-gesture-required",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let wsUrl = null;
  let stderrBuf = "";
  chrome.stderr.on("data", (d) => {
    stderrBuf += d.toString();
    const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf);
    if (m) wsUrl = m[1];
  });
  const waitStart = Date.now();
  while (!wsUrl && Date.now() - waitStart < 15000) await new Promise((r) => setTimeout(r, 100));
  if (!wsUrl) { console.error("Chrome did not report CDP endpoint", stderrBuf.slice(0, 1000)); process.exit(1); }
  // CDP client
  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = (e) => rej(e); });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p.resolve(msg); }
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolveCdp, rejectCdp) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); rejectCdp(new Error(`CDP timeout ${method}`)); }, 30000);
    pending.set(id, { resolve: (m) => { clearTimeout(timer); if (m.error) rejectCdp(new Error(`${method}: ${m.error.message}`)); else resolveCdp(m.result); } });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await cdp("Target.createTarget", { url: pageUrl });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Runtime.enable", {}, sessionId);
  const consoleErrors = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params?.exceptionDetails?.text ?? "exception");
    if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") consoleErrors.push(JSON.stringify(msg.params.args));
  });
  const maxWait = Math.max(20000, seconds * 1000 + 15000);
  const pollStart = Date.now();
  let resultJson = null;
  let lastStatus = "";
  while (Date.now() - pollStart < maxWait) {
    const ev = await cdp("Runtime.evaluate", { expression: "(window).__result ? JSON.stringify((window).__result) : null", returnByValue: true }, sessionId);
    if (ev.result && typeof ev.result.value === "string") { resultJson = ev.result.value; break; }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (consoleErrors.length) console.error("Console/runtime errors:", consoleErrors.slice(0, 10));
  if (!resultJson) {
    const pre = await cdp("Runtime.evaluate", { expression: "document.getElementById('result')?.textContent", returnByValue: true }, sessionId);
    console.error("Timed out waiting for browser result. DOM:", pre?.result?.value ?? "", lastStatus);
    process.exit(1);
  }
  const result = JSON.parse(resultJson);
  await new Promise((resolveWrite) => process.stdout.write(JSON.stringify(result, null, 2) + "\n", () => resolveWrite()));
  if (!result.ok || result.windowError || result.unhandled) process.exitCode = 1;
  try { ws.send(JSON.stringify({ id: nextId++, method: "Browser.close", params: {} })); } catch { /* ignore */ }
} catch (err) {
  console.error("Realtime browser check failed:", err);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { chrome?.kill("SIGKILL"); } catch { /* ignore */ }
  try { server?.close(); } catch { /* ignore */ }
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  void execFileSync;
}
process.exit(process.exitCode ?? 0);
