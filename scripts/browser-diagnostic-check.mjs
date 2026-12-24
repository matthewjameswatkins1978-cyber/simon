/**
 * Genuine browser qualification of the diagnostic realtime host
 * (exhibit/realtime.html + realtime.bundle.js + realtime-worklet.bundle.js).
 * Serves the exhibit directory over localhost, drives headless Chrome via CDP,
 * activates audio from the UI button, plays notes, changes patch/controls/mute/
 * panic and reports observed DOM/telemetry state.
 * Usage: node scripts/browser-diagnostic-check.mjs
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, extname } from "node:path";

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].filter(Boolean);
const browser = candidates.find((p) => existsSync(p));
if (!browser) { console.error("No Chrome/Edge found; set CHROME_PATH."); process.exit(2); }
const root = resolve("exhibit");
if (!existsSync(join(root, "realtime.bundle.js")) || !existsSync(join(root, "realtime-worklet.bundle.js"))) {
  console.error("Run node scripts/build-realtime-host.mjs first.");
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), "simon-diagnostic-check-"));
const profile = join(dir, "profile"); mkdirSync(profile, { recursive: true });
let server = null; let chrome = null;
try {
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
  server = createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];
    const file = join(root, url === "/" ? "realtime.html" : url.replace(/^\/+/, ""));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const pageUrl = `http://127.0.0.1:${server.address().port}/realtime.html`;
  chrome = spawn(browser, ["--headless=new", "--disable-gpu", "--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  let wsUrl = null; let buf = "";
  chrome.stderr.on("data", (d) => { buf += d.toString(); const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf); if (m) wsUrl = m[1]; });
  const t0 = Date.now();
  while (!wsUrl && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100));
  if (!wsUrl) { console.error("No CDP endpoint"); process.exit(1); }
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = rej; });
  let id = 1; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p(m); } };
  const cdp = (method, params = {}, sessionId) => new Promise((resolveCdp, rejectCdp) => {
    const reqId = id++;
    const timer = setTimeout(() => { pending.delete(reqId); rejectCdp(new Error(`CDP timeout ${method}`)); }, 30000);
    pending.set(reqId, (m) => { clearTimeout(timer); if (m.error) rejectCdp(new Error(`${method}: ${m.error.message}`)); else resolveCdp(m.result); });
    ws.send(JSON.stringify({ id: reqId, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await cdp("Target.createTarget", { url: pageUrl });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Runtime.enable", {}, sessionId);
  const evalJs = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description ?? ""));
    return r.result?.value;
  };
  const waitFor = async (expression, timeoutMs = 15000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const v = await evalJs(expression);
      if (v) return v;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`timeout waiting for ${expression}`);
  };
  // wait for diagnostic module wiring
  await waitFor("Boolean(window.__realtimeDiagnostic)");
  await evalJs("document.getElementById('activate').click(); true");
  await waitFor("window.__realtimeDiagnostic.isReady()", 15000);
  // allow telemetry
  await new Promise((r) => setTimeout(r, 500));
  const controlsAfterActivate = await evalJs("document.querySelectorAll('#controlsHost .ctrl').length");
  const patchOptions = await evalJs("document.getElementById('patchSelect').options.length");
  // play a note through UI
  await evalJs("document.getElementById('noteInput').value='60'; document.getElementById('noteOnBtn').click(); true");
  await waitFor("(window.__realtimeDiagnostic.getLastTelemetry()?.activeVoices ?? 0) >= 1", 10000);
  const noteState = await evalJs("JSON.stringify({ active: window.__realtimeDiagnostic.getLastTelemetry()?.activeVoices, peak: window.__realtimeDiagnostic.getLastTelemetry()?.meters.peakLeft, status: document.getElementById('statusGrid').innerText, badge: document.getElementById('stateBadge').textContent })");
  // change patch + offset note + fx patch + mute + master slider
  await evalJs("const s=document.getElementById('patchSelect'); s.value='fm_synth'; s.dispatchEvent(new Event('change')); true");
  await new Promise((r) => setTimeout(r, 120));
  await evalJs("document.getElementById('offsetNoteBtn').click(); true");
  await new Promise((r) => setTimeout(r, 350));
  await evalJs("const fx=document.getElementById('fxPatchSelect'); fx.value='bright_clean'; fx.dispatchEvent(new Event('change')); true");
  await evalJs("const g=document.getElementById('masterGain'); g.value='0.6'; g.dispatchEvent(new Event('input')); true");
  await evalJs("document.getElementById('muteBtn').click(); true");
  await new Promise((r) => setTimeout(r, 300));
  const muted = await evalJs("JSON.stringify({ muted: window.__realtimeDiagnostic.getLastTelemetry()?.muted, gain: window.__realtimeDiagnostic.getHost()?.getControl ? null : null, masterVal: document.getElementById('masterGainVal').textContent, logLen: document.getElementById('log').textContent.length })");
  await evalJs("document.getElementById('muteBtn').click(); true");
  await new Promise((r) => setTimeout(r, 200));
  await evalJs("document.getElementById('noteOffBtn').click(); true");
  await evalJs("document.getElementById('panicBtn').click(); true");
  await new Promise((r) => setTimeout(r, 300));
  const bridge = await evalJs("JSON.stringify({ bridge: Boolean(window.__simonRealtimeBridge), contract: window.__simonRealtimeBridge?.contract, connectBadge: document.getElementById('connectBadge').textContent, latencyNote: document.getElementById('latencyNote').textContent })");
  const finalState = await evalJs("JSON.stringify({ telemetry: window.__realtimeDiagnostic.getLastTelemetry(), status: document.getElementById('stateBadge').textContent, logTail: document.getElementById('log').textContent.split('\\n').slice(-6) })");
  const result = {
    contract: "simon.sound.realtime.diagnostic-browser-check.v1",
    userAgent: await evalJs("navigator.userAgent"),
    url: pageUrl,
    ok: true,
    controlsAfterActivate,
    patchOptions,
    noteState: JSON.parse(noteState),
    mutedState: JSON.parse(muted),
    bridgeState: JSON.parse(bridge),
    finalState: JSON.parse(finalState),
  };
  console.log(JSON.stringify(result, null, 2));
  try { await cdp("Browser.close"); } catch { /* ignore */ }
} catch (err) {
  console.error("Diagnostic browser check failed:", err);
  process.exitCode = 1;
} finally {
  try { chrome?.kill(); } catch { /* ignore */ }
  try { server?.close(); } catch { /* ignore */ }
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}
