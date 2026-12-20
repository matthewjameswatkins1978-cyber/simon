import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const DIST_DIR = path.resolve("greyhound/dist");

const soakArg = process.argv.find((a) => a.startsWith("--soak-sec="));
const SOAK_SEC = soakArg ? Number(soakArg.split("=")[1]) : 300;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
};

function serveFile(res, filePath, extraHeaders = {}) {
  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  fs.createReadStream(filePath).pipe(res);
}

function stats(arr) {
  if (arr.length === 0) return { count: 0, p50: 0, p95: 0, max: 0 };
  const s = [...arr].sort((a, b) => a - b);
  return {
    count: s.length,
    p50: Number(s[Math.floor(0.5 * (s.length - 1))].toFixed(2)),
    p95: Number(s[Math.floor(0.95 * (s.length - 1))].toFixed(2)),
    max: Number(s[s.length - 1].toFixed(2)),
  };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(e);
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        }
      } else {
        if (msg.method === "Target.attachedToTarget" && msg.params?.sessionId) {
          void this.send("Runtime.enable", {}, msg.params.sessionId).catch(() => {});
        }
        this.events.push(msg);
      }
    };
  }
  async send(method, params = {}, sessionId) {
    await this.ready;
    const id = this.nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() {
    this.ws.close();
  }
}

function assertBrowserQualification(report, expectSoak) {
  const b = report.browser;
  // 1. Failure, fallback preservation, and retry
  assert.equal(report.r03ActivationFailureAndRetry.failOk, false, `${b}: tampered cartridge must fail`);
  assert.equal(report.r03ActivationFailureAndRetry.failCode, "FETCH_HASH_MISMATCH", `${b}: expected FETCH_HASH_MISMATCH`);
  assert.equal(report.r03ActivationFailureAndRetry.hasPosterAfterFail, true, `${b}: poster must be restored on failure`);
  assert.equal(report.r03ActivationFailureAndRetry.hasFallbackLinkAfterFail, true, `${b}: fallback media link must remain accessible`);
  assert.equal(report.r03ActivationFailureAndRetry.iframesAfterFail, 0, `${b}: 0 iframes after failure`);
  assert.equal(report.r03ActivationFailureAndRetry.hasRetryBtn, true, `${b}: Retry Exhibit button must render`);
  assert.equal(report.r03ActivationFailureAndRetry.retryOk, true, `${b}: retry with valid descriptor must succeed`);
  assert.equal(report.r03ActivationFailureAndRetry.iframesAfterDispose, 0, `${b}: 0 iframes after dispose`);

  // 2. Tampered worker/frame bundle pin enforcement, byte-cap enforcement & distinct-origin refusal
  assert.equal(report.r03TamperedBundleFallback.tamperedWorkerOk, false, `${b}: tampered worker bundle must fail closed`);
  assert.equal(report.r03TamperedBundleFallback.tamperedWorkerCode, "FETCH_HASH_MISMATCH", `${b}: tampered worker hash mismatch`);
  assert.equal(report.r03TamperedBundleFallback.oversizeWorkerOk, false, `${b}: oversize worker bundle must fail closed`);
  assert.equal(report.r03TamperedBundleFallback.oversizeWorkerCode, "FETCH_TOO_LARGE", `${b}: oversize worker byte cap`);
  assert.equal(report.r03TamperedBundleFallback.iframesAfterTamper, 0, `${b}: 0 iframes after tampered worker`);
  assert.equal(report.r03TamperedBundleFallback.hasFallbackAfterTamper, true, `${b}: fallback link preserved after tampered worker`);
  assert.equal(report.r03TamperedBundleFallback.distinctOriginOk, false, `${b}: distinct origin Profile A must be refused in 0.1`);
  assert.equal(report.r03TamperedBundleFallback.distinctOriginCode, "PROFILE_UNQUALIFIED_ORIGIN", `${b}: PROFILE_UNQUALIFIED_ORIGIN`);

  // 3. Profile B opaque sandbox + Blob worker + running WebAudio
  assert.equal(report.r02ProfileB.ok, true, `${b}: Profile B play must succeed`);
  assert.equal(report.r02ProfileB.sandbox, "allow-scripts", `${b}: sandbox must be allow-scripts only`);
  assert.equal(report.r02ProfileB.hasSrcdoc, true, `${b}: Profile B must use srcdoc`);
  assert.equal(report.r02ProfileB.foundOpaqueContext, true, `${b}: must attach to opaque frame context`);
  assert.equal(report.r02ProfileB.origin, "null", `${b}: iframe origin must be "null"`);
  assert.equal(report.r02ProfileB.parentBlocked, true, `${b}: parent DOM access must throw`);
  assert.equal(report.r02ProfileB.storageBlocked, true, `${b}: localStorage access must throw`);
  assert.equal(report.r02ProfileB.fetchBlocked, true, `${b}: network fetch inside frame must be blocked by CSP`);
  assert.ok(report.r02ProfileB.svgLines >= 50, `${b}: live Simon SVG lines must render (got ${report.r02ProfileB.svgLines})`);
  assert.equal(report.r02ProfileB.diag?.workerMode, "blob", `${b}: workerMode must be "blob"`);
  assert.equal(report.r02ProfileB.diag?.audioState, "running", `${b}: WebAudio AudioContext must be "running"`);

  // 4. Coherent seek & transport
  assert.equal(report.r03SeekAndTransport.pausedStatus.state, "paused", `${b}: pause state`);
  assert.equal(report.r03SeekAndTransport.seekStatus.playheadSec, 10.5, `${b}: coherent seek to 10.5s`);
  assert.equal(report.r03SeekAndTransport.resumedStatus.state, "playing", `${b}: resume state`);
  assert.equal(report.r03SeekAndTransport.resetStatus.state, "ready", `${b}: reset state`);
  assert.equal(report.r03SeekAndTransport.resetStatus.playheadSec, 0, `${b}: reset playhead 0`);

  // 5. Responsive, keyboard, reduced-motion
  assert.ok(
    report.r05MobileViewport.scrollWidth <= report.r05MobileViewport.innerWidth,
    `${b}: mobile horizontal overflow (${report.r05MobileViewport.scrollWidth} > ${report.r05MobileViewport.innerWidth})`
  );
  assert.equal(report.r05Keyboard.afterStep, 0.25, `${b}: keyboard ArrowRight step`);
  assert.equal(report.r05Keyboard.afterReset, 0, `${b}: keyboard 'r' reset`);
  assert.equal(report.r05ReducedMotion, true, `${b}: prefers-reduced-motion media query inside opaque frame`);

  // 6. Soak assertions
  if (expectSoak) {
    assert.ok(report.r04SoakRun, `${b}: soak report missing`);
    assert.ok(report.r04SoakRun.softwareClockSkewMs.count >= Math.max(1, Math.floor(SOAK_SEC * 0.8)), `${b}: soak sample count`);
    assert.ok(report.r04SoakRun.audioStates.includes("running"), `${b}: soak audioState must include running`);
    if (SOAK_SEC >= 60) {
      const expectedMinPlays = Math.floor(SOAK_SEC / 25);
      const expectedMaxPlays = Math.ceil(SOAK_SEC / 20);
      assert.ok(
        report.r04SoakRun.completedFullPlays >= expectedMinPlays && report.r04SoakRun.completedFullPlays <= expectedMaxPlays,
        `${b}: completedFullPlays (${report.r04SoakRun.completedFullPlays}) outside physical 22.04s range [${expectedMinPlays}, ${expectedMaxPlays}]`
      );
    }
  }
}

async function qualifyBrowser(browserName, exePath, hostOrigin, distinctOrigin, runSoak) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `gh-rel-${browserName}-`));
  const debugPort = 9400 + Math.floor(Math.random() * 500);
  const proc = spawn(
    exePath,
    [
      "--headless=new",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--autoplay-policy=no-user-gesture-required",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let cdp;
  try {
    let versionInfo;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
        if (r.ok) {
          versionInfo = await r.json();
          break;
        }
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    if (!versionInfo) throw new Error(`${browserName} CDP did not start`);

    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    const frameTree = await cdp.send("Page.getFrameTree");
    const mainFrameId = frameTree.frameTree.frame.id;

    const vfDesc = JSON.parse(fs.readFileSync(path.join(DIST_DIR, "exhibits/velvet_funk/velvet_funk.exhibit.json"), "utf8"));
    const hoDesc = JSON.parse(fs.readFileSync(path.join(DIST_DIR, "exhibits/harmonic_orbit/harmonic_orbit.exhibit.json"), "utf8"));
    const vfBase = `${hostOrigin}/exhibits/velvet_funk/velvet_funk.exhibit.json`;
    const hoBase = `${hostOrigin}/exhibits/harmonic_orbit/harmonic_orbit.exhibit.json`;

    await cdp.send("Page.navigate", { url: `${hostOrigin}/qualify-release.html` });
    await new Promise((r) => setTimeout(r, 300));

    // 1. R03 Activation Failure, Fallback Link Preservation & Retry (Profile B)
    const badVfDesc = { ...vfDesc, cartridge: { ...vfDesc.cartridge, rawSha256: "sha256:" + "0".repeat(64) } };
    const failureRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const el = document.getElementById('mount');
        const h1 = window.__greyhoundMount(el, ${JSON.stringify(badVfDesc)}, {
          baseUrl: ${JSON.stringify(vfBase)},
          frameUrl: ${JSON.stringify(hostOrigin + "/frame/index.html")}
        });
        const failR = await h1.load();
        const hasPosterAfterFail = el.querySelectorAll('img').length === 1;
        const hasFallbackLinkAfterFail = el.querySelectorAll('a.gh-fallback-link').length === 1;
        const iframesAfterFail = el.querySelectorAll('iframe').length;
        const hasRetryBtn = el.textContent.includes('Retry Exhibit');
        // Retry with valid descriptor
        const h2 = window.__greyhoundMount(el, ${JSON.stringify(hoDesc)}, {
          baseUrl: ${JSON.stringify(hoBase)},
          frameUrl: ${JSON.stringify(hostOrigin + "/frame/index.html")}
        });
        const okR = await h2.load();
        const iframesAfterRetry = el.querySelectorAll('iframe').length;
        h2.dispose();
        const iframesAfterDispose = el.querySelectorAll('iframe').length;
        return { failOk: failR.ok, failCode: failR.code, hasPosterAfterFail, hasFallbackLinkAfterFail, iframesAfterFail, hasRetryBtn, retryOk: okR.ok, iframesAfterRetry, iframesAfterDispose };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    // 1b. R03 Tampered Frame/Worker Pin Enforcement & Unqualified Distinct-Origin Refusal
    const bundlePinRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const el = document.getElementById('mount');
        const hTamper = window.__greyhoundMount(el, ${JSON.stringify(vfDesc)}, {
          baseUrl: ${JSON.stringify(vfBase)},
          frameUrl: ${JSON.stringify(hostOrigin + "/tampered/frame/index.html")}
        });
        const rTamper = await hTamper.load();
        const iframesAfterTamper = el.querySelectorAll('iframe').length;
        const hasFallbackAfterTamper = el.querySelectorAll('a.gh-fallback-link').length === 1;

        const hOversize = window.__greyhoundMount(el, ${JSON.stringify(vfDesc)}, {
          baseUrl: ${JSON.stringify(vfBase)},
          frameUrl: ${JSON.stringify(hostOrigin + "/oversize/frame/index.html")}
        });
        const rOversize = await hOversize.load();

        const hDistinct = window.__greyhoundMount(el, ${JSON.stringify(vfDesc)}, {
          baseUrl: ${JSON.stringify(vfBase)},
          frameUrl: ${JSON.stringify(distinctOrigin + "/frame/index.html")}
        });
        const rDistinct = await hDistinct.load();
        return {
          tamperedWorkerOk: rTamper.ok,
          tamperedWorkerCode: rTamper.code,
          oversizeWorkerOk: rOversize.ok,
          oversizeWorkerCode: rOversize.code,
          iframesAfterTamper,
          hasFallbackAfterTamper,
          distinctOriginOk: rDistinct.ok,
          distinctOriginCode: rDistinct.code,
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    // 2. R02 Profile B (Same-origin Opaque Sandbox + Classic Blob Worker) on Velvet Funk
    cdp.events.length = 0;
    const profileBRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const el = document.getElementById('mount');
        const h = window.__greyhoundMount(el, ${JSON.stringify(vfDesc)}, {
          baseUrl: ${JSON.stringify(vfBase)},
          frameUrl: ${JSON.stringify(hostOrigin + "/frame/index.html")}
        });
        const r = await h.play();
        await new Promise(res => setTimeout(res, 400));
        const iframe = el.querySelector('iframe');
        window.__activeH = h;
        return { ok: r.ok, sandbox: iframe?.getAttribute('sandbox'), hasSrcdoc: Boolean(iframe?.getAttribute('srcdoc')), statusPlay: h.status() };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    await new Promise((r) => setTimeout(r, 200));
    const opaqueCtx = cdp.events.find(
      (e) =>
        e.method === "Runtime.executionContextCreated" &&
        e.params?.context?.auxData?.isDefault === true &&
        (e.sessionId || (e.params?.context?.auxData?.frameId && e.params?.context?.auxData?.frameId !== mainFrameId))
    );
    const opaqueSessionId = opaqueCtx?.sessionId;
    let profileBFrameCheck = { foundOpaqueContext: Boolean(opaqueCtx) };
    if (opaqueCtx) {
      const iso = await cdp.send(
        "Runtime.evaluate",
        {
          expression: `(async () => {
            let parentBlocked = false;
            try { void window.parent.document.title; } catch { parentBlocked = true; }
            let storageBlocked = false;
            try { void window.localStorage.getItem('x'); } catch { storageBlocked = true; }
            let fetchBlocked = false;
            try { await fetch(${JSON.stringify(vfBase)}); } catch { fetchBlocked = true; }
            const svgLines = document.querySelectorAll('#scene-host svg line').length;
            return {
              origin: window.location.origin,
              parentBlocked,
              storageBlocked,
              fetchBlocked,
              svgLines,
              diag: window.__greyhoundDiagnostics
            };
          })()`,
          contextId: opaqueCtx.params.context.id,
          awaitPromise: true,
          returnByValue: true,
          allowUnsafeEvalBlockedByCSP: true,
        },
        opaqueSessionId
      );
      profileBFrameCheck = { ...profileBFrameCheck, ...(iso.result?.value ?? { evalError: iso.exceptionDetails?.text }) };
    }

    // 3. R03 Coherent Seek + Pause/Resume + Reset
    const seekRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const h = window.__activeH;
        h.pause();
        await new Promise(r => setTimeout(r, 80));
        const pausedStatus = h.status();
        h.seek(10.5);
        await new Promise(r => setTimeout(r, 150));
        const seekStatus = h.status();
        await h.play();
        await new Promise(r => setTimeout(r, 300));
        const resumedStatus = h.status();
        h.reset();
        await new Promise(r => setTimeout(r, 150));
        const resetStatus = h.status();
        return { pausedStatus, seekStatus, resumedStatus, resetStatus };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    // 4. R05 Responsive desktop & mobile + Reduced Motion + Keyboard
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await new Promise((r) => setTimeout(r, 100));
    const mobileOverflow = await cdp.send("Runtime.evaluate", {
      expression: `({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })`,
      returnByValue: true,
    });
    await cdp.send("Emulation.clearDeviceMetricsOverride");

    let keyboardCheck = {};
    if (opaqueCtx) {
      const kb = await cdp.send(
        "Runtime.evaluate",
        {
          expression: `(async () => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
            await new Promise(r => setTimeout(r, 120));
            const afterStep = window.__greyhoundDiagnostics?.playheadSec ?? 0;
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
            await new Promise(r => setTimeout(r, 120));
            const afterReset = window.__greyhoundDiagnostics?.playheadSec ?? -1;
            return { afterStep, afterReset };
          })()`,
          contextId: opaqueCtx.params.context.id,
          awaitPromise: true,
          returnByValue: true,
          allowUnsafeEvalBlockedByCSP: true,
        },
        opaqueSessionId
      );
      keyboardCheck = kb.result?.value ?? {};
    }

    // 5. R04 Admitted Playback Soak Run (Chrome only) — true end-of-clip cycle accounting
    let soakReport = null;
    if (runSoak && opaqueCtx) {
      await cdp.send("Runtime.evaluate", {
        expression: `(async () => { await window.__activeH.play(); })()`,
        awaitPromise: true,
      });
      const skewSamples = [];
      let maxDropped = 0;
      let completedFullPlays = 0;
      let maxPlayheadObserved = 0;
      const clockSources = new Set();
      const audioStates = new Set();
      const tStart = Date.now();
      while (Date.now() - tStart < SOAK_SEC * 1000) {
        await new Promise((r) => setTimeout(r, 1000));
        const snap = await cdp.send(
          "Runtime.evaluate",
          {
            expression: `window.__greyhoundDiagnostics`,
            contextId: opaqueCtx.params.context.id,
            returnByValue: true,
            allowUnsafeEvalBlockedByCSP: true,
          },
          opaqueSessionId
        );
        const d = snap.result?.value;
        if (d) {
          if (typeof d.lastSkewMs === "number") skewSamples.push(Math.abs(d.lastSkewMs));
          if (typeof d.droppedFrames === "number" && d.droppedFrames > maxDropped) maxDropped = d.droppedFrames;
          if (typeof d.playheadSec === "number" && d.playheadSec > maxPlayheadObserved) maxPlayheadObserved = d.playheadSec;
          if (d.clockSource) clockSources.add(d.clockSource);
          if (d.audioState) audioStates.add(d.audioState);
          if (d.state === "ready") {
            completedFullPlays += 1;
            await cdp.send("Runtime.evaluate", { expression: `window.__activeH.play()`, awaitPromise: true });
          }
        }
      }
      soakReport = {
        durationSec: SOAK_SEC,
        clipDurationSec: 22.0408125,
        completedFullPlays,
        maxPlayheadObservedSec: Number(maxPlayheadObserved.toFixed(3)),
        softwareClockSkewMs: stats(skewSamples),
        renderSchedulingMaxDroppedFrames: maxDropped,
        physicalOutputLatencyMs: "UNMEASURED_NO_LOOPBACK_HARDWARE",
        clockSources: [...clockSources],
        audioStates: [...audioStates],
      };
    }

    await cdp.send("Runtime.evaluate", { expression: `window.__activeH?.dispose()` });

    // Reduced-motion emulation check
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    cdp.events.length = 0;
    await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const el = document.getElementById('mount');
        const h = window.__greyhoundMount(el, ${JSON.stringify(hoDesc)}, {
          baseUrl: ${JSON.stringify(hoBase)},
          frameUrl: ${JSON.stringify(hostOrigin + "/frame/index.html")}
        });
        await h.load();
        window.__rmH = h;
      })()`,
      awaitPromise: true,
    });
    await new Promise((r) => setTimeout(r, 150));
    const rmCtx = cdp.events.find(
      (e) =>
        e.method === "Runtime.executionContextCreated" &&
        e.params?.context?.auxData?.isDefault === true &&
        (e.sessionId || (e.params?.context?.auxData?.frameId && e.params?.context?.auxData?.frameId !== mainFrameId))
    );
    let reducedMotionVerified = false;
    if (rmCtx) {
      if (rmCtx.sessionId) {
        await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, rmCtx.sessionId);
      }
      const rm = await cdp.send(
        "Runtime.evaluate",
        {
          expression: `window.matchMedia('(prefers-reduced-motion: reduce)').matches`,
          contextId: rmCtx.params.context.id,
          returnByValue: true,
          allowUnsafeEvalBlockedByCSP: true,
        },
        rmCtx.sessionId
      );
      reducedMotionVerified = Boolean(rm.result?.value);
    }
    await cdp.send("Runtime.evaluate", { expression: `window.__rmH?.dispose()` });

    const browserReport = {
      browser: versionInfo.Browser,
      os: `${os.platform()} ${os.release()}`,
      r03ActivationFailureAndRetry: failureRes.result.value,
      r03TamperedBundleFallback: bundlePinRes.result.value,
      r02ProfileB: { ...profileBRes.result.value, ...profileBFrameCheck },
      r03SeekAndTransport: seekRes.result.value,
      r05MobileViewport: mobileOverflow.result.value,
      r05Keyboard: keyboardCheck,
      r05ReducedMotion: reducedMotionVerified,
      ...(soakReport ? { r04SoakRun: soakReport } : {}),
    };

    assertBrowserQualification(browserReport, runSoak);
    return browserReport;
  } finally {
    cdp?.close();
    proc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function main() {
  const hostServer = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    if (urlPath === "/qualify-release.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>
        <div id="mount"></div>
        <script type="module">
          import { mount } from "/greyhound-host.js";
          window.__greyhoundMount = mount;
        </script>
      </body></html>`);
      return;
    }
    if (urlPath === "/tampered/greyhound-frame.js" || urlPath === "/oversize/greyhound-frame.js") {
      serveFile(res, path.resolve(DIST_DIR, "greyhound-frame.js"));
      return;
    }
    if (urlPath === "/tampered/greyhound-worker.js") {
      const orig = fs.readFileSync(path.resolve(DIST_DIR, "greyhound-worker.js"));
      const mutated = Buffer.from(orig);
      mutated[mutated.length - 1] = mutated[mutated.length - 1] === 0x20 ? 0x0a : 0x20;
      res.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      res.end(mutated);
      return;
    }
    if (urlPath === "/oversize/greyhound-worker.js") {
      const orig = fs.readFileSync(path.resolve(DIST_DIR, "greyhound-worker.js"), "utf8");
      res.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      res.end(orig + "\n/*oversize*/");
      return;
    }
    const rel = urlPath === "/" ? "preview/velvet-funk.html" : urlPath.replace(/^\/+/, "");
    serveFile(res, path.resolve(DIST_DIR, rel));
  });

  const distinctServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<!doctype html><title>Unqualified Distinct Origin</title>");
  });

  await new Promise((r) => hostServer.listen(0, "127.0.0.1", r));
  await new Promise((r) => distinctServer.listen(0, "127.0.0.1", r));
  const hostOrigin = `http://127.0.0.1:${hostServer.address().port}`;
  const distinctOrigin = `http://127.0.0.1:${distinctServer.address().port}`;

  try {
    const chromeReport = await qualifyBrowser("chrome", CHROME_PATH, hostOrigin, distinctOrigin, true);
    const edgeReport = fs.existsSync(EDGE_PATH)
      ? await qualifyBrowser("edge", EDGE_PATH, hostOrigin, distinctOrigin, false)
      : { status: "UNQUALIFIED_UNAVAILABLE" };

    const report = {
      soakSecRequested: SOAK_SEC,
      qualifiedProfile: "Profile B (same-origin pinned fetch + opaque sandbox=allow-scripts srcdoc + classic Blob worker)",
      chrome: chromeReport,
      edge: edgeReport,
      unqualifiedPlatforms: [
        "Firefox desktop (not installed on qualification host)",
        "Safari desktop (macOS unavailable on Windows qualification host)",
        "Android Chrome physical hardware (only mobile viewport emulation tested)",
        "iOS Safari physical hardware (unavailable)",
      ],
    };
    fs.writeFileSync(path.join(DIST_DIR, "release-qualification.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    hostServer.close();
    distinctServer.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
