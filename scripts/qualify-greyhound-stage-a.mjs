import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const DIST_DIR = path.resolve("greyhound/dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".css": "text/css; charset=utf-8",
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
  const p50 = s[Math.floor(0.5 * (s.length - 1))];
  const p95 = s[Math.floor(0.95 * (s.length - 1))];
  const max = s[s.length - 1];
  return { count: s.length, p50: Number(p50.toFixed(2)), p95: Number(p95.toFixed(2)), max: Number(max.toFixed(2)) };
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

async function main() {
  const requestsOnHost = [];
  const hostServer = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    requestsOnHost.push(urlPath);
    if (urlPath === "/qualify.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><html><body>
        <div id="mount"></div>
        <script type="module">
          import { mount } from "/greyhound-host.js";
          window.__greyhoundMount = mount;
        </script>
      </body></html>`);
      return;
    }
    const rel = urlPath === "/" ? "preview/index.html" : urlPath.replace(/^\/+/, "");
    serveFile(res, path.resolve(DIST_DIR, rel));
  });

  const frameCsp =
    "default-src 'none'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";
  const frameServer = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const rel = urlPath === "/" ? "frame/index.html" : urlPath.replace(/^\/+/, "");
    serveFile(res, path.resolve(DIST_DIR, rel), {
      "Content-Security-Policy": frameCsp,
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
  });

  await new Promise((r) => hostServer.listen(0, "127.0.0.1", r));
  await new Promise((r) => frameServer.listen(0, "127.0.0.1", r));
  const hostPort = hostServer.address().port;
  const framePort = frameServer.address().port;
  const hostOrigin = `http://127.0.0.1:${hostPort}`;
  const frameOrigin = `http://127.0.0.1:${framePort}`;

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-chrome-"));
  const debugPort = 9222 + Math.floor(Math.random() * 1000);
  const chrome = spawn(
    CHROME_PATH,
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
    if (!versionInfo) throw new Error("Chrome CDP did not start in time");

    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

    // 1. Idle check on preview/index.html
    requestsOnHost.length = 0;
    await cdp.send("Page.navigate", { url: `${hostOrigin}/preview/index.html` });
    await new Promise((r) => setTimeout(r, 400));
    const idleCheck = await cdp.send("Runtime.evaluate", {
      expression: `({ iframes: document.querySelectorAll('iframe').length, posterImg: document.querySelectorAll('img').length })`,
      returnByValue: true,
    });
    const idleCartridgeRequests = requestsOnHost.filter((u) => u.includes("cartridge") || u.includes("greyhound-host") || u.includes("greyhound-frame")).length;

    // 2. Qualify live exhibit + isolation on /qualify.html
    await cdp.send("Page.navigate", { url: `${hostOrigin}/qualify.html` });
    await new Promise((r) => setTimeout(r, 300));
    const desc = JSON.parse(fs.readFileSync(path.join(DIST_DIR, "exhibits/harmonic_orbit/harmonic_orbit.exhibit.json"), "utf8"));
    const adjustedDesc = {
      ...desc,
      poster: { ...desc.poster, path: "exhibits/harmonic_orbit/harmonic_orbit.poster.svg" },
      fallback: { ...desc.fallback, mediaPath: "exhibits/harmonic_orbit/harmonic_orbit.poster.svg" },
      cartridge: { ...desc.cartridge, path: "exhibits/harmonic_orbit/harmonic_orbit.cartridge.json" },
    };

    const liveRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const el = document.getElementById('mount');
        const h = window.__greyhoundMount(el, ${JSON.stringify(adjustedDesc)}, {
          baseUrl: ${JSON.stringify(hostOrigin + "/")},
          frameUrl: ${JSON.stringify(frameOrigin + "/frame/index.html")}
        });
        const t0 = performance.now();
        const r = await h.load();
        const loadMs = performance.now() - t0;
        const iframe = el.querySelector('iframe');
        window.__activeHandle = h;
        return { ok: r.ok, state: h.state(), loadMs, sandbox: iframe?.getAttribute('sandbox'), src: iframe?.src };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    // Check iframe execution context via Runtime.executionContextCreated or OOPIF target
    await new Promise((r) => setTimeout(r, 150));
    const frameTree = await cdp.send("Page.getFrameTree");
    const childFrame = frameTree.frameTree.childFrames?.[0]?.frame;
    const frameCtxEvt = cdp.events.find(
      (e) =>
        e.method === "Runtime.executionContextCreated" &&
        e.params?.context?.origin === frameOrigin &&
        e.params?.context?.auxData?.isDefault === true
    );
    const attachedEvt = cdp.events.find(
      (e) => e.method === "Target.attachedToTarget" && e.params?.targetInfo?.url?.startsWith(frameOrigin)
    );
    let isolationEvidence = {
      foundChildFrame: Boolean(childFrame),
      childFrameSecurityOrigin: childFrame?.securityOrigin ?? null,
      foundExecutionContext: Boolean(frameCtxEvt || attachedEvt),
    };
    const evalExpr = `(async () => {
      let parentBlocked = false;
      try { void window.parent.document.title; } catch { parentBlocked = true; }
      let evalBlocked = false;
      try { window.eval('1+1'); } catch { evalBlocked = true; }
      let fetchBlocked = false;
      try { await fetch(${JSON.stringify(hostOrigin + "/exhibits/harmonic_orbit/harmonic_orbit.cartridge.json")}); } catch { fetchBlocked = true; }
      const svgLines = document.querySelectorAll('#scene-host svg line').length;
      const beforeSvg = document.getElementById('scene-host')?.innerHTML || '';
      const range = document.querySelector('#controls-host input[type="range"]');
      if (range) {
        range.value = '5';
        range.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 80));
      }
      const afterSvg = document.getElementById('scene-host')?.innerHTML || '';
      return {
        origin: window.location.origin,
        parentBlocked,
        evalBlocked,
        fetchBlocked,
        svgLines,
        controlChangedSvg: beforeSvg !== afterSvg && afterSvg.includes('<line')
      };
    })()`;
    if (frameCtxEvt) {
      const iso = await cdp.send("Runtime.evaluate", {
        expression: evalExpr,
        contextId: frameCtxEvt.params.context.id,
        awaitPromise: true,
        returnByValue: true,
        allowUnsafeEvalBlockedByCSP: true,
      });
      isolationEvidence = { ...isolationEvidence, ...(iso.result?.value ?? { evalError: iso.exceptionDetails?.text }) };
    } else if (attachedEvt) {
      const sid = attachedEvt.params.sessionId;
      await cdp.send("Runtime.enable", {}, sid);
      const iso = await cdp.send(
        "Runtime.evaluate",
        { expression: evalExpr, awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: true },
        sid
      );
      isolationEvidence = { ...isolationEvidence, ...(iso.result?.value ?? { evalError: iso.exceptionDetails?.text }) };
    }

    // 3. 50 mount/dispose cycles
    const cyclesRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        if (window.__activeHandle) window.__activeHandle.dispose();
        const el = document.getElementById('mount');
        for (let i = 0; i < 50; i++) {
          const h = window.__greyhoundMount(el, ${JSON.stringify(adjustedDesc)}, {
            baseUrl: ${JSON.stringify(hostOrigin + "/")},
            frameUrl: ${JSON.stringify(frameOrigin + "/frame/index.html")}
          });
          await h.load();
          h.dispose();
        }
        return { remainingIframes: document.querySelectorAll('iframe').length };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    // 4. 30 warm + 30 cold starts under 4x CPU throttling
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    const warmTimes = [];
    let warmFailures = 0;
    for (let i = 0; i < 30; i++) {
      const r = await cdp.send("Runtime.evaluate", {
        expression: `(async () => {
          const el = document.getElementById('mount');
          const h = window.__greyhoundMount(el, ${JSON.stringify(adjustedDesc)}, {
            baseUrl: ${JSON.stringify(hostOrigin + "/")},
            frameUrl: ${JSON.stringify(frameOrigin + "/frame/index.html")}
          });
          const t0 = performance.now();
          const res = await h.load();
          const dt = performance.now() - t0;
          h.dispose();
          return { ok: res.ok, dt };
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.result.value.ok) warmTimes.push(r.result.value.dt);
      else warmFailures++;
    }

    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 100,
      downloadThroughput: (10 * 1024 * 1024) / 8,
      uploadThroughput: (10 * 1024 * 1024) / 8,
    });

    const coldTimes = [];
    let coldFailures = 0;
    for (let i = 0; i < 30; i++) {
      const r = await cdp.send("Runtime.evaluate", {
        expression: `(async () => {
          const el = document.getElementById('mount');
          const h = window.__greyhoundMount(el, ${JSON.stringify(adjustedDesc)}, {
            baseUrl: ${JSON.stringify(hostOrigin + "/")},
            frameUrl: ${JSON.stringify(frameOrigin + "/frame/index.html")}
          });
          const t0 = performance.now();
          const res = await h.load();
          const dt = performance.now() - t0;
          h.dispose();
          return { ok: res.ok, dt };
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.result.value.ok) coldTimes.push(r.result.value.dt);
      else coldFailures++;
    }

    const report = {
      browser: versionInfo.Browser,
      userAgent: versionInfo["User-Agent"],
      os: `${os.platform()} ${os.release()}`,
      throttle: { cpuRate: 4, coldNetwork: "10 Mbit/s, 100ms RTT, cache disabled" },
      idle: {
        iframes: idleCheck.result.value.iframes,
        posterImages: idleCheck.result.value.posterImg,
        eagerCartridgeOrPlayerRequests: idleCartridgeRequests,
      },
      liveExhibit: liveRes.result.value,
      isolation: isolationEvidence,
      lifecycle50Cycles: cyclesRes.result.value,
      warmStarts30: { ...stats(warmTimes), failures: warmFailures },
      coldStarts30: { ...stats(coldTimes), failures: coldFailures },
    };

    fs.writeFileSync(path.join(DIST_DIR, "stage-a-qualification.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    cdp?.close();
    chrome.kill();
    hostServer.close();
    frameServer.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup lock on Windows
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
