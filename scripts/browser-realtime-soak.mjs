/**
 * Wall-clock live browser AudioWorklet soak (SIMON-02-SOUND-REPAIR).
 *
 * Runs Sound's real AudioWorkletProcessor in Headless Chrome for N wall-clock
 * seconds under continuous note/parameter load, periodic safety bursts,
 * explicit mute/suspend/resume and optional UI load, using Connect's actual
 * live-envelope producer when the sibling Connect checkout is available.
 * Reports the worklet's timing distribution/deadline misses, queue/safety
 * stats, audio-seconds processed vs wall time, and browser-estimated latency
 * (physical hardware latency remains unmeasured).
 *
 * Usage: node scripts/browser-realtime-soak.mjs [--seconds=900] [--voices=6] [--uiLoad=true] [--connect=true]
 */
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

const args = new Map(process.argv.slice(2).map((a) => {
  const i = a.indexOf("=");
  return i >= 0 ? [a.slice(0, i).replace(/^--/, ""), a.slice(i + 1)] : [a.replace(/^--/, ""), "true"];
}));
const seconds = Number(args.get("seconds") ?? 900);
if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 3600) { console.error("--seconds must be in (0, 3600]"); process.exit(2); }
const voices = Math.max(1, Math.min(24, Number(args.get("voices") ?? 6)));
const uiLoad = String(args.get("uiLoad") ?? "true") !== "false";
const useConnect = String(args.get("connect") ?? "true") !== "false";
const repo = resolve(process.cwd());
const connectDir = resolve(args.get("connect-dir") ?? process.env.CONNECT_DIR ?? join(repo, "..", "simon-baby-connect"));
const connectEntry = join(connectDir, "src", "baby", "connect", "live", "live-envelope.ts");
const connectAvailable = useConnect && existsSync(connectEntry);

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
].filter(Boolean);
const browser = candidates.find((p) => existsSync(p));
if (!browser) { console.error("No Chrome/Edge found; set CHROME_PATH."); process.exit(2); }

const dir = mkdtempSync(join(tmpdir(), "simon-realtime-soak-"));
const profile = join(dir, "profile");
mkdirSync(profile, { recursive: true });
let server = null; let chrome = null; let ws = null;

try {
  const workletOut = await build({
    entryPoints: [join(repo, "src", "host", "baby-sound-realtime-worklet.ts")],
    bundle: true, format: "esm", platform: "browser", write: false, target: "es2022",
  });
  writeFileSync(join(dir, "worklet.js"), workletOut.outputFiles[0].text);
  const entry = join(dir, "entry.ts");
  const connectImport = connectAvailable
    ? `import { LiveEnvelopeSequencer, makeLiveEnvelope, validateLiveEnvelope, LIVE_ENVELOPE_SCHEMA } from ${JSON.stringify(connectEntry.replace(/\\/g, "/"))};`
    : `const validateLiveEnvelope = (_e: unknown) => null; const LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1"; class LiveEnvelopeSequencer { private last = -1; next() { return ++this.last; } get lastIssued() { return this.last; } } const makeLiveEnvelope = (s: Record<string, unknown>, seq: number, o: Record<string, unknown> = {}) => ({ schema: LIVE_ENVELOPE_SCHEMA, seq, priority: 0, ...s, ...(o.epoch !== undefined ? { epoch: o.epoch } : {}), ...(o.staleAfterFrames !== undefined ? { staleAfterFrames: o.staleAfterFrames } : {}) });`;
  writeFileSync(entry, `
import { createBrowserRealtimeHost } from ${JSON.stringify(join(repo, "src", "host", "baby-sound-realtime-browser.ts").replace(/\\/g, "/"))};
${connectImport}
const result: Record<string, unknown> = { soakSeconds: ${seconds}, voices: ${voices}, uiLoad: ${uiLoad}, connectProducer: ${connectAvailable} };
window.addEventListener("error", (e) => { result.windowError = String(e.message); });
window.addEventListener("unhandledrejection", (e) => { result.unhandled = String(e.reason); });
(async () => {
  try {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const host = createBrowserRealtimeHost({
      workletUrl: new URL("./worklet.js", location.href).href,
      audioContextOptions: { latencyHint: "interactive" } as never,
      engineConfig: {
        maxVoices: ${Math.max(8, voices)}, maxBlockFrames: 512, patchId: "house_synth",
        effects: {
          inserts: [{ type: "svf", params: { freqHz: 2200, resonance: 0.25 } }],
          sends: { hall: { chain: [{ type: "reverb", params: { decay: 0.55 } }], returnMix: 0.3 } },
          master: [{ type: "tape", params: { drive: 0.45, soften: 0.5, tone: 0.6, output: 0.5 } }, { type: "dynamics", params: { threshold: 0.7, ratio: 0.4, output: 0.1, limiter: 1 } }],
        },
        granular: { enabled: false, bufferSeconds: 0.5, seed: 5 },
      },
      telemetryIntervalBlocks: 0, warmupBlocks: 32,
    });
    await host.start();
    result.contextState = host.state;
    result.sampleRate = host.sampleRate;
    result.schema = LIVE_ENVELOPE_SCHEMA;
    const state0 = await host.getState();
    const sr = host.sampleRate ?? 48000;
    const tSync = performance.now();
    const fSync = state0.currentFrame;
    const seq = new LiveEnvelopeSequencer();
    const epoch = 1;
    const source = "soak-connect-producer";
    let producerInvalid = 0;
    let sent = 0;
    const estFrame = () => Math.round(fSync + ((performance.now() - tSync) / 1000) * sr);
    const lead = () => estFrame() + Math.round(sr * 0.06);
    const mint = (s: Record<string, unknown>, at: number) => {
      const env = makeLiveEnvelope({ id: "s" + seq.lastIssued, channel: 0, sourceId: source, kind: "noteOn", key: 60, value: 100, onsetSample: at, ...s } as never, seq.next(), { epoch, staleAfterFrames: 4800 });
      if (validateLiveEnvelope(env as never) !== null) producerInvalid++;
      sent++;
      return env;
    };
    let running = true;
    let uiFrames = 0;
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256; document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const uiLoop = () => { if (!running) return; uiFrames++; if (ctx) { ctx.fillStyle = "hsl(" + (uiFrames % 360) + " 70% 45%)"; ctx.fillRect(0, 0, 256, 256); ctx.beginPath(); for (let j = 0; j < 48; j++) { const a = (j / 48) * Math.PI * 2 + uiFrames * 0.02; ctx.lineTo(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90); } ctx.stroke(); } if (${uiLoad}) requestAnimationFrame(uiLoop); };
    if (${uiLoad}) requestAnimationFrame(uiLoop);
    let noteCounter = 0;
    let phase = 0;
    let lastMute = false;
    const dim = (n: number) => (n % 128);
    const heavyBursts: number[] = [];
    // Steady event load: every 150 ms a note pair, periodic controls, mute/suspend/resume, bursts.
    const interval = setInterval(() => {
      if (!running) return;
      phase++;
      const base = lead();
      const key = 36 + ((noteCounter++ * 5) % 48);
      host.enqueueEvent(mint({ id: "on" + noteCounter, kind: "noteOn", key, value: 80 + ((noteCounter * 7) % 48), onsetSample: base }, base));
      host.enqueueEvent(mint({ id: "off" + noteCounter, kind: "noteOff", key, value: 0, onsetSample: base + Math.round(sr * 0.35) }, base + Math.round(sr * 0.35)));
      if (phase % 10 === 0) {
        const at = lead();
        host.enqueueEvent(mint({ id: "cc1" + phase, kind: "controlChange", key: 1, value: dim(phase * 9), onsetSample: at }, at));
        host.enqueueEvent(mint({ id: "cc74" + phase, kind: "controlChange", key: 74, value: 68 + (phase % 60), onsetSample: at }, at));
        host.enqueueEvent(mint({ id: "pb" + phase, kind: "pitchBend", key: undefined, value: 4096 + dim(phase * 31) * 64, onsetSample: at }, at));
      }
      if (phase % 80 === 0) {
        const at = lead();
        lastMute = !lastMute;
        host.enqueueEvent(mint({ id: "mute" + phase, kind: "mute", key: undefined, value: lastMute ? 1 : 0, onsetSample: at }, at));
      }
      if (phase % 160 === 0) {
        const at = lead();
        host.enqueueEvent(mint({ id: "cc64a" + phase, kind: "controlChange", key: 64, value: 127, onsetSample: at }, at));
        host.enqueueEvent(mint({ id: "cc64b" + phase, kind: "controlChange", key: 64, value: 0, onsetSample: at + Math.round(sr * 0.8) }, at + Math.round(sr * 0.8)));
      }
      if (phase % 240 === 0) {
        const at = lead();
        host.enqueueEvent(mint({ id: "sus" + phase, kind: "suspend", key: undefined, value: undefined, onsetSample: at }, at));
        host.enqueueEvent(mint({ id: "res" + phase, kind: "resume", key: undefined, value: undefined, onsetSample: at + Math.round(sr * 0.25) }, at + Math.round(sr * 0.25)));
      }
      if (phase % 400 === 0) {
        // Adversarial safety burst: 300 normal noteOns (exceeds normal region on a 512 queue)
        // followed by reserved-capacity safety noteOffs; bounded batch size 100 per message.
        const at = lead() + Math.round(sr * 0.2);
        // 6 x 100 = 600 normal events with fresh Connect seqs: exceeds the 448-event normal region on a 512 queue.
        for (let b = 0; b < 6; b++) {
          const batch: unknown[] = [];
          for (let i = 0; i < 100; i++) batch.push(mint({ id: "burst" + phase + "_" + b + "_" + i, kind: "noteOn", key: 30 + (i % 60), value: 70, onsetSample: at }, at));
          host.enqueueEvents(batch);
        }
        const safetyOffs: unknown[] = [];
        for (let i = 0; i < 12; i++) safetyOffs.push(mint({ id: "safetyOff" + phase + "_" + i, kind: "noteOff", key: 30 + i, value: 0, onsetSample: at }, at));
        host.enqueueEvents(safetyOffs);
        host.enqueueEvent(mint({ id: "safetyPanic" + phase, kind: "panic", key: undefined, value: undefined, onsetSample: at + Math.round(sr * 0.5) }, at + Math.round(sr * 0.5)));
        heavyBursts.push(phase);
      }
    }, 150);
    const durationMs = ${seconds} * 1000;
    result.startedAt = new Date().toISOString();
    await sleep(durationMs);
    running = false;
    clearInterval(interval);
    await sleep(1200);
    const stats = await host.getStats();
    const stateEnd = await host.getState();
    result.wallMs = Math.round(performance.now() - tSync);
    result.sentEnvelopes = sent;
    result.producerInvalid = producerInvalid;
    result.uiFrames = uiFrames;
    result.heavyBursts = heavyBursts;
    result.audioFramesProcessed = stateEnd.currentFrame - state0.currentFrame;
    result.audioSecondsProcessed = (stateEnd.currentFrame - state0.currentFrame) / sr;
    result.finalState = { activeVoices: stateEnd.activeVoices, tailVoices: stateEnd.tailVoices, muted: stateEnd.muted, suspended: stateEnd.suspended, counts: stateEnd.counts, queue: stateEnd.queue, meters: stateEnd.meters };
    result.stats = stats;
    result.latency = host.getLatencyReport();
    await host.stop();
    result.stopped = !host.started;
    result.ok = producerInvalid === 0 && (stateEnd.currentFrame - state0.currentFrame) > 0 && result.audioSecondsProcessed > ${seconds} * 0.9;
    (window as unknown as { __result: unknown }).__result = result;
  } catch (e) {
    result.error = String(e) + " " + (e && (e as Error).stack ? (e as Error).stack : "");
    result.ok = false;
    (window as unknown as { __result: unknown }).__result = result;
  }
})();
`);
  const pageOut = await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "browser", write: false, target: "es2022" });
  writeFileSync(join(dir, "page.js"), pageOut.outputFiles[0].text);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><title>simon realtime soak</title></head><body><pre id="result">RUNNING</pre><script type="module" src="./page.js"></script></body></html>`);
  const mime = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
  server = createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];
    const file = join(dir, url === "/" ? "index.html" : url.replace(/^\/+/, ""));
    if (!file.startsWith(dir) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((res) => server.listen(0, "127.0.0.1", res));
  const port = server.address().port;
  const pageUrl = `http://127.0.0.1:${port}/index.html`;
  chrome = spawn(browser, ["--headless=new", "--disable-gpu", "--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  let wsUrl = null; let stderrBuf = "";
  chrome.stderr.on("data", (d) => { stderrBuf += d.toString(); const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf); if (m) wsUrl = m[1]; });
  const waitStart = Date.now();
  while (!wsUrl && Date.now() - waitStart < 15000) await new Promise((r) => setTimeout(r, 100));
  if (!wsUrl) { console.error("Chrome did not report CDP endpoint", stderrBuf.slice(0, 800)); process.exit(1); }
  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = (e) => rej(e); });
  let nextId = 1; const pending = new Map();
  ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p.resolve(msg); } };
  const cdp = (method, params = {}, sessionId) => new Promise((resolveCdp, rejectCdp) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); rejectCdp(new Error(`CDP timeout ${method}`)); }, 120000);
    pending.set(id, { resolve: (m) => { clearTimeout(timer); if (m.error) rejectCdp(new Error(`${method}: ${m.error.message}`)); else resolveCdp(m.result); } });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await cdp("Target.createTarget", { url: pageUrl });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Runtime.enable", {}, sessionId);
  const maxWait = seconds * 1000 + 45000;
  const pollStart = Date.now();
  let resultJson = null;
  while (Date.now() - pollStart < maxWait) {
    const ev = await cdp("Runtime.evaluate", { expression: "(window).__result ? JSON.stringify((window).__result) : null", returnByValue: true }, sessionId);
    if (ev.result && typeof ev.result.value === "string") { resultJson = ev.result.value; break; }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!resultJson) { console.error("Timed out waiting for soak result"); process.exitCode = 1; }
  else {
    const result = JSON.parse(resultJson);
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    if (!result.ok) process.exitCode = 1;
  }
  try { ws.send(JSON.stringify({ id: nextId++, method: "Browser.close", params: {} })); } catch { /* ignore */ }
} catch (err) {
  console.error("Realtime soak failed:", err);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { chrome?.kill("SIGKILL"); } catch { /* ignore */ }
  try { server?.close(); } catch { /* ignore */ }
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}
process.exit(process.exitCode ?? 0);
