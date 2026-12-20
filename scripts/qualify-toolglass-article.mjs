import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const pagesArg = process.argv.find((a) => a.startsWith("--pages-dir="));
const PAGES_DIR = path.resolve(pagesArg ? pagesArg.split("=")[1] : "f:/Projects/toolglass-final-qual/dist/pages");
const OUT_JSON = path.resolve("greyhound/dist/toolglass-article-qualification.json");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".mid": "audio/midi",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".rsc": "text/x-component; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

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

async function clickSelectorWithMouse(cdp, selector) {
  const boxRes = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), width: r.width, height: r.height };
    })()`,
    returnByValue: true,
  });
  const box = boxRes.result?.value;
  assert.ok(box && box.width > 0 && box.height > 0, `Element '${selector}' not visible for mouse click`);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
}

async function qualifyExportedArticle(browserName, exePath, origin, serverControl) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `tg-art-${browserName}-`));
  const debugPort = 9600 + Math.floor(Math.random() * 350);
  // Note: Do NOT pass --autoplay-policy=no-user-gesture-required here!
  // We verify that real reader click/keyboard gesture genuinely unlocks WebAudio!
  const proc = spawn(
    exePath,
    [
      "--headless=new",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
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
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const frameTree = await cdp.send("Page.getFrameTree");
    const mainFrameId = frameTree.frameTree.frame.id;

    // --- PHASE 1: Idle Magazine Article Verification (Before Reader Interaction) ---
    serverControl.tamperWorker = false;
    serverControl.requestedPaths.length = 0;

    await cdp.send("Page.navigate", { url: `${origin}/articles/velvet-funk/` });
    // Wait for hydration & 458 B loader script
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const checkLoader = await cdp.send("Runtime.evaluate", {
        expression: `Boolean(document.querySelector('script[data-greyhound-loader]'))`,
        returnByValue: true,
      });
      if (checkLoader.result?.value && serverControl.requestedPaths.some((p) => p.endsWith("greyhound-loader.js"))) {
        await new Promise((r) => setTimeout(r, 250));
        break;
      }
    }

    const idleRequests = [...serverControl.requestedPaths];
    const idleDom = await cdp.send("Runtime.evaluate", {
      expression: `({
        hasSiteHeader: Boolean(document.querySelector('header.site-header')),
        hasMainNav: Boolean(document.querySelector('nav[aria-label="Main navigation"]')),
        articleH1: document.querySelector('h1')?.textContent?.trim() ?? '',
        hasArticleProse: Boolean(document.querySelector('article h2')),
        iframeCount: document.querySelectorAll('iframe').length,
        posterLoaded: Boolean(document.querySelector('#greyhound-velvet-funk img')?.complete),
        activateBtnText: document.querySelector('[data-greyhound-activate]')?.textContent?.trim() ?? '',
        fallbackWavHref: document.querySelector('a.gh-fallback-link')?.getAttribute('href') ?? '',
        downloadHrefs: Array.from(document.querySelectorAll('[aria-label="Velvet Funk downloadable exhibits"] a')).map(a => a.getAttribute('href')),
        desktopScrollWidth: document.documentElement.scrollWidth,
        desktopInnerWidth: window.innerWidth,
      })`,
      returnByValue: true,
    });
    const idle = idleDom.result.value;

    assert.equal(idle.hasSiteHeader, true, `${browserName}: Toolglass magazine header missing`);
    assert.equal(idle.hasMainNav, true, `${browserName}: Toolglass main navigation missing`);
    assert.ok(idle.articleH1.includes("Velvet Funk"), `${browserName}: article H1 mismatch`);
    assert.equal(idle.hasArticleProse, true, `${browserName}: surrounding article prose missing`);
    assert.equal(idle.iframeCount, 0, `${browserName}: 0 iframes allowed before activation`);
    assert.equal(idle.posterLoaded, true, `${browserName}: static poster SVG must load eagerly`);
    assert.ok(idle.fallbackWavHref.endsWith("velvet_funk.wav"), `${browserName}: WAV fallback link missing`);
    assert.equal(idle.downloadHrefs.length, 4, `${browserName}: expected 4 downloadable exhibit links (WAV, MID, SVG, MP4)`);
    assert.ok(idle.desktopScrollWidth <= idle.desktopInnerWidth, `${browserName}: desktop horizontal overflow`);

    // Assert zero eager player/cartridge/media fetches before reader click
    assert.ok(idleRequests.some((p) => p.endsWith("/greyhound/0.1.0/greyhound-loader.js")), `${browserName}: loader script not requested`);
    for (const forbidden of ["greyhound-host.js", "greyhound-frame.js", "greyhound-worker.js", ".cartridge.json", ".cues.json", "velvet_funk.wav"]) {
      assert.equal(
        idleRequests.some((p) => p.includes(forbidden)),
        false,
        `${browserName}: forbidden eager request '${forbidden}' occurred before reader interaction!`
      );
    }

    // Verify all 4 downloadable fallback artifacts return HTTP 200
    for (const href of idle.downloadHrefs) {
      const r = await fetch(new URL(href, origin).href, { method: "HEAD" });
      assert.equal(r.status, 200, `${browserName}: downloadable artifact '${href}' returned HTTP ${r.status}`);
    }

    // --- PHASE 2: Real Reader Mouse Click Activation ---
    cdp.events.length = 0;
    await clickSelectorWithMouse(cdp, "[data-greyhound-activate]");

    // Poll until live iframe mounts and enters playing state
    let activeHostCheck = null;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const snap = await cdp.send("Runtime.evaluate", {
        expression: `(() => {
          const f = document.querySelector('#greyhound-velvet-funk iframe');
          if (!f || f.style.opacity === '0') return null;
          return {
            iframeCount: document.querySelectorAll('iframe').length,
            sandbox: f.getAttribute('sandbox'),
            hasSrcdoc: Boolean(f.getAttribute('srcdoc')),
            posterCount: document.querySelectorAll('#greyhound-velvet-funk img').length,
          };
        })()`,
        returnByValue: true,
      });
      if (snap.result?.value) {
        activeHostCheck = snap.result.value;
        break;
      }
    }
    assert.ok(activeHostCheck, `${browserName}: real mouse click did not mount live player iframe`);
    assert.equal(activeHostCheck.iframeCount, 1, `${browserName}: expected 1 iframe`);
    assert.equal(activeHostCheck.sandbox, "allow-scripts", `${browserName}: sandbox must be allow-scripts only`);
    assert.equal(activeHostCheck.hasSrcdoc, true, `${browserName}: Profile B srcdoc must be used`);
    assert.equal(activeHostCheck.posterCount, 0, `${browserName}: poster replaced in-place by live player`);

    await new Promise((r) => setTimeout(r, 350));
    const opaqueCtx = cdp.events.find(
      (e) =>
        e.method === "Runtime.executionContextCreated" &&
        e.params?.context?.auxData?.isDefault === true &&
        (e.sessionId || (e.params?.context?.auxData?.frameId && e.params?.context?.auxData?.frameId !== mainFrameId))
    );
    assert.ok(opaqueCtx, `${browserName}: opaque iframe execution context not found`);
    const sid = opaqueCtx.sessionId;
    const cid = opaqueCtx.params.context.id;

    // Sample live SVG geometry at t1 and t2 to prove real-time Simon animation + running WebAudio
    const sample1Res = await cdp.send(
      "Runtime.evaluate",
      {
        expression: `(() => {
          let parentBlocked = false;
          try { void window.parent.document.title; } catch { parentBlocked = true; }
          let storageBlocked = false;
          try { void window.localStorage.getItem('x'); } catch { storageBlocked = true; }
          const lines = Array.from(document.querySelectorAll('#scene-host svg line'));
          const geomSig = lines.slice(0, 12).map(l => l.getAttribute('x1') + ',' + l.getAttribute('y1') + ',' + l.getAttribute('stroke')).join('|');
          return {
            origin: window.location.origin,
            parentBlocked,
            storageBlocked,
            svgLines: lines.length,
            geomSig,
            diag: window.__greyhoundDiagnostics,
          };
        })()`,
        contextId: cid,
        returnByValue: true,
        allowUnsafeEvalBlockedByCSP: true,
      },
      sid
    );
    const s1 = sample1Res.result.value;
    await new Promise((r) => setTimeout(r, 380));
    const sample2Res = await cdp.send(
      "Runtime.evaluate",
      {
        expression: `(() => {
          const lines = Array.from(document.querySelectorAll('#scene-host svg line'));
          const geomSig = lines.slice(0, 12).map(l => l.getAttribute('x1') + ',' + l.getAttribute('y1') + ',' + l.getAttribute('stroke')).join('|');
          return { svgLines: lines.length, geomSig, diag: window.__greyhoundDiagnostics };
        })()`,
        contextId: cid,
        returnByValue: true,
        allowUnsafeEvalBlockedByCSP: true,
      },
      sid
    );
    const s2 = sample2Res.result.value;

    assert.equal(s1.origin, "null", `${browserName}: frame origin must be "null"`);
    assert.equal(s1.parentBlocked, true, `${browserName}: parent DOM must be isolated`);
    assert.equal(s1.storageBlocked, true, `${browserName}: storage must be isolated`);
    assert.equal(s1.diag?.workerMode, "blob", `${browserName}: classic Blob worker required`);
    assert.equal(s1.diag?.state, "playing", `${browserName}: player must be playing`);
    assert.equal(s1.diag?.audioState, "running", `${browserName}: real reader click must start WebAudio (got ${s1.diag?.audioState})`);
    assert.ok(s1.svgLines >= 55 && s2.svgLines >= 55, `${browserName}: expected >= 55 SVG lines`);
    assert.ok(s2.diag.playheadSec > s1.diag.playheadSec, `${browserName}: audio-master playhead must advance`);
    assert.notEqual(s1.geomSig, s2.geomSig, `${browserName}: checked Simon SVG geometry must animate over time`);

    // --- PHASE 3: Interactive Controls, Pause/Reset/Resume inside Frame ---
    const controlsRes = await cdp.send(
      "Runtime.evaluate",
      {
        expression: `(async () => {
          // Pause via toolbar button click
          document.getElementById('btn-play').click();
          await new Promise(r => setTimeout(r, 100));
          const pausedState = window.__greyhoundDiagnostics?.state;
          const linesAtDensity2 = document.querySelectorAll('#scene-host svg line').length;

          // Adjust Engraving Density -> 3 and Ink Palette -> cobalt-ink
          const rangeInput = document.querySelector('#controls-host input[type="range"]');
          rangeInput.value = '3';
          rangeInput.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise(r => setTimeout(r, 120));

          const selectEl = document.querySelector('#controls-host select');
          selectEl.value = 'cobalt-ink';
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(r => setTimeout(r, 120));

          const linesAtDensity3 = document.querySelectorAll('#scene-host svg line').length;
          const strokes = Array.from(document.querySelectorAll('#scene-host svg line')).map(l => l.getAttribute('stroke'));
          const hasCobaltStroke = strokes.includes('#4e8df5') || strokes.includes('#7ab3ff');

          // Keyboard step & reset
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
          await new Promise(r => setTimeout(r, 120));
          const steppedPlayhead = window.__greyhoundDiagnostics?.playheadSec ?? 0;

          document.getElementById('btn-reset').click();
          await new Promise(r => setTimeout(r, 150));
          const resetState = window.__greyhoundDiagnostics?.state;
          const resetPlayhead = window.__greyhoundDiagnostics?.playheadSec;

          // Resume playback
          document.getElementById('btn-play').click();
          await new Promise(r => setTimeout(r, 220));
          const resumedDiag = window.__greyhoundDiagnostics;

          return {
            pausedState,
            linesAtDensity2,
            linesAtDensity3,
            hasCobaltStroke,
            steppedPlayhead,
            resetState,
            resetPlayhead,
            resumedState: resumedDiag?.state,
            resumedAudio: resumedDiag?.audioState,
          };
        })()`,
        contextId: cid,
        awaitPromise: true,
        returnByValue: true,
        allowUnsafeEvalBlockedByCSP: true,
      },
      sid
    );
    const ctrl = controlsRes.result.value;
    assert.equal(ctrl.pausedState, "paused", `${browserName}: pause button failed`);
    assert.ok(ctrl.linesAtDensity3 > ctrl.linesAtDensity2, `${browserName}: density control must increase Simon SVG segments (${ctrl.linesAtDensity2} -> ${ctrl.linesAtDensity3})`);
    assert.equal(ctrl.hasCobaltStroke, true, `${browserName}: palette control must switch Simon SVG ink to cobalt-ink`);
    assert.equal(ctrl.resetState, "ready", `${browserName}: reset button must return state to ready`);
    assert.equal(ctrl.resetPlayhead, 0, `${browserName}: reset button must return playhead to 0`);
    assert.equal(ctrl.resumedState, "playing", `${browserName}: resume play failed`);
    assert.equal(ctrl.resumedAudio, "running", `${browserName}: resumed WebAudio must be running`);

    // Mobile responsive check on live active magazine article (375x812)
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await new Promise((r) => setTimeout(r, 120));
    const mobileRes = await cdp.send("Runtime.evaluate", {
      expression: `({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        headerIntact: Boolean(document.querySelector('header.site-header')),
        proseIntact: Boolean(document.querySelector('article p')),
      })`,
      returnByValue: true,
    });
    const mob = mobileRes.result.value;
    assert.ok(mob.scrollWidth <= mob.innerWidth, `${browserName}: mobile overflow on magazine article (${mob.scrollWidth} > ${mob.innerWidth})`);
    assert.equal(mob.headerIntact && mob.proseIntact, true, `${browserName}: surrounding magazine content disturbed`);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    // --- PHASE 4: Keyboard Activation + Tampered Bundle Failure Fallback + Live Retry Recovery ---
    serverControl.tamperWorker = true;
    serverControl.requestedPaths.length = 0;
    await cdp.send("Page.navigate", { url: `${origin}/articles/velvet-funk/` });
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 150));
      if (serverControl.requestedPaths.some((p) => p.endsWith("greyhound-loader.js"))) {
        await new Promise((r) => setTimeout(r, 250));
        break;
      }
    }

    // Focus activate button and activate via real Keyboard Space/Enter key sequence in Chromium CDP
    await cdp.send("Runtime.evaluate", {
      expression: `(() => { const b = document.querySelector('[data-greyhound-activate]'); b?.scrollIntoView(); b?.focus(); return document.activeElement === b; })()`,
      returnByValue: true,
    });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
    await cdp.send("Input.dispatchKeyEvent", { type: "char", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });

    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const hasAlert = await cdp.send("Runtime.evaluate", {
        expression: `Boolean(document.querySelector('#greyhound-velvet-funk [role="alert"]'))`,
        returnByValue: true,
      });
      if (hasAlert.result?.value) break;
    }
    const failDomRes = await cdp.send("Runtime.evaluate", {
      expression: `({
        iframesAfterFail: document.querySelectorAll('iframe').length,
        posterRestored: document.querySelectorAll('#greyhound-velvet-funk img').length === 1,
        fallbackLinkPresent: document.querySelectorAll('#greyhound-velvet-funk a.gh-fallback-link').length === 1,
        alertText: document.querySelector('#greyhound-velvet-funk [role="alert"]')?.textContent ?? '',
        retryBtnText: document.querySelector('#greyhound-velvet-funk [data-greyhound-activate]')?.textContent ?? '',
        downloadsStillPresent: document.querySelectorAll('[aria-label="Velvet Funk downloadable exhibits"] a').length === 4,
      })`,
      returnByValue: true,
    });
    const failDom = failDomRes.result.value;
    assert.equal(failDom.iframesAfterFail, 0, `${browserName}: 0 iframes after tampered bundle`);
    assert.equal(failDom.posterRestored, true, `${browserName}: poster must remain visible after failure`);
    assert.equal(failDom.fallbackLinkPresent, true, `${browserName}: WAV fallback link must remain accessible after failure`);
    assert.ok(failDom.alertText.includes("FETCH_HASH_MISMATCH"), `${browserName}: expected FETCH_HASH_MISMATCH alert (got '${failDom.alertText}')`);
    assert.equal(failDom.retryBtnText, "Retry Exhibit", `${browserName}: expected Retry Exhibit button`);
    assert.equal(failDom.downloadsStillPresent, true, `${browserName}: article download links must remain intact`);

    // Restore untampered worker and click Retry Exhibit with real mouse click
    serverControl.tamperWorker = false;
    await clickSelectorWithMouse(cdp, "#greyhound-velvet-funk [data-greyhound-activate]");
    let retryLive = false;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const rSnap = await cdp.send("Runtime.evaluate", {
        expression: `(() => { const f = document.querySelector('#greyhound-velvet-funk iframe'); return Boolean(f && f.style.opacity !== '0'); })()`,
        returnByValue: true,
      });
      if (rSnap.result?.value) {
        retryLive = true;
        break;
      }
    }
    assert.equal(retryLive, true, `${browserName}: Retry Exhibit must recover to revealed live iframe`);

    return {
      browser: versionInfo.Browser,
      os: `${os.platform()} ${os.release()}`,
      articleRoute: "/articles/velvet-funk/",
      idleZeroExecutionVerified: true,
      idleRequestsCount: idleRequests.length,
      realMouseActivation: {
        sandbox: activeHostCheck.sandbox,
        origin: s1.origin,
        workerMode: s1.diag.workerMode,
        audioState: s1.diag.audioState,
        clockSource: s1.diag.clockSource,
        svgLinesInitial: s1.svgLines,
        playheadAdvancementSec: [Number(s1.diag.playheadSec.toFixed(3)), Number(s2.diag.playheadSec.toFixed(3))],
        geometryAnimated: s1.geomSig !== s2.geomSig,
      },
      interactiveControlsAndTransport: ctrl,
      responsiveNoOverflow: {
        desktop1280: idle.desktopScrollWidth <= idle.desktopInnerWidth,
        mobile375: mob.scrollWidth <= mob.innerWidth,
      },
      keyboardFailureFallbackAndRetry: {
        tamperedAlert: failDom.alertText,
        posterAndFallbackPreserved: failDom.posterRestored && failDom.fallbackLinkPresent && failDom.downloadsStillPresent,
        recoveredOnRetry: retryLive,
      },
    };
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
  assert.ok(fs.existsSync(path.join(PAGES_DIR, "articles/velvet-funk/index.html")), `Exported article not found in ${PAGES_DIR}`);

  const serverControl = {
    tamperWorker: false,
    requestedPaths: [],
  };

  const server = http.createServer((req, res) => {
    const rawPath = decodeURIComponent((req.url || "/").split("?")[0]);
    serverControl.requestedPaths.push(rawPath);

    if (serverControl.tamperWorker && rawPath === "/greyhound/0.1.0/greyhound-worker.js") {
      const orig = fs.readFileSync(path.join(PAGES_DIR, "greyhound/0.1.0/greyhound-worker.js"));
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

    let rel = rawPath.replace(/^\/+/, "");
    let full = path.resolve(PAGES_DIR, rel);
    if (!full.startsWith(PAGES_DIR)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      full = path.join(full, "index.html");
    } else if (!fs.existsSync(full) && fs.existsSync(full + ".html")) {
      full = full + ".html";
    }
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(full);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(full).pipe(res);
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  try {
    const chrome = await qualifyExportedArticle("chrome", CHROME_PATH, origin, serverControl);
    const edge = fs.existsSync(EDGE_PATH)
      ? await qualifyExportedArticle("edge", EDGE_PATH, origin, serverControl)
      : { status: "UNQUALIFIED_UNAVAILABLE" };

    const manifest = JSON.parse(fs.readFileSync(path.join(PAGES_DIR, "greyhound/0.1.0/manifest.json"), "utf8"));
    const descriptor = JSON.parse(fs.readFileSync(path.join(PAGES_DIR, "greyhound/exhibits/velvet-funk/velvet_funk.exhibit.json"), "utf8"));

    const summary = {
      qualifiedAt: new Date().toISOString(),
      exportedPagesRoot: PAGES_DIR,
      qualifiedProfile: "Profile B (opaque sandbox=allow-scripts srcdoc + classic Blob worker + SHA-256 pinned bundles)",
      pinnedAssets: {
        playerVersion: manifest.version,
        loaderSha256: manifest.artifacts["greyhound-loader.js"].sha256,
        loaderGzipBytes: manifest.artifacts["greyhound-loader.js"].gzipBytes,
        hostSha256: manifest.artifacts["greyhound-host.js"].sha256,
        frameSha256: manifest.artifacts["greyhound-frame.js"].sha256,
        workerSha256: manifest.artifacts["greyhound-worker.js"].sha256,
        activePlayerGzipBytes: manifest.totals.activeBasicGzipBytes,
        cartridgeRawSha256: descriptor.cartridge.rawSha256,
        cartridgeCanonicalDigest: descriptor.cartridge.canonicalDigest,
        preparedMedia: descriptor.preparedMedia.map((m) => ({ id: m.id, path: m.path, bytes: m.bytes, sha256: m.sha256 })),
      },
      chrome,
      edge,
      unqualifiedPlatforms: [
        "Firefox desktop (not installed on qualification host)",
        "Safari desktop (macOS unavailable on Windows qualification host)",
        "Android Chrome physical hardware (only mobile viewport emulation tested)",
        "iOS Safari physical hardware (unavailable)",
      ],
    };

    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
