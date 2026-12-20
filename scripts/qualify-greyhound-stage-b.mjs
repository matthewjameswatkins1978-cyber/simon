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
    if (urlPath === "/qualify-vf.html") {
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
    const rel = urlPath === "/" ? "preview/velvet-funk.html" : urlPath.replace(/^\/+/, "");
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
  const hostOrigin = `http://127.0.0.1:${hostServer.address().port}`;
  const frameOrigin = `http://127.0.0.1:${frameServer.address().port}`;

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-vf-chrome-"));
  const debugPort = 9322 + Math.floor(Math.random() * 1000);
  const chrome = spawn(
    CHROME_PATH,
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
    if (!versionInfo) throw new Error("Chrome CDP did not start in time");

    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");

    // 1. Idle check on preview/velvet-funk.html
    requestsOnHost.length = 0;
    await cdp.send("Page.navigate", { url: `${hostOrigin}/preview/velvet-funk.html` });
    await new Promise((r) => setTimeout(r, 400));
    const idleCheck = await cdp.send("Runtime.evaluate", {
      expression: `({ iframes: document.querySelectorAll('iframe').length, posterImages: document.querySelectorAll('img').length })`,
      returnByValue: true,
    });
    const eagerMediaOrPlayer = requestsOnHost.filter(
      (u) => u.includes(".wav") || u.includes("cues") || u.includes("cartridge") || u.includes("greyhound-host")
    ).length;

    // 2. Live Velvet Funk mount, play, control change, and timing
    await cdp.send("Page.navigate", { url: `${hostOrigin}/qualify-vf.html` });
    await new Promise((r) => setTimeout(r, 300));
    const adjustedDesc = JSON.parse(fs.readFileSync(path.join(DIST_DIR, "exhibits/velvet_funk/velvet_funk.exhibit.json"), "utf8"));
    const exhibitBaseUrl = `${hostOrigin}/exhibits/velvet_funk/velvet_funk.exhibit.json`;

    const liveRes = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const el = document.getElementById('mount');
        const h = window.__greyhoundMount(el, ${JSON.stringify(adjustedDesc)}, {
          baseUrl: ${JSON.stringify(exhibitBaseUrl)},
          frameUrl: ${JSON.stringify(frameOrigin + "/frame/index.html")}
        });
        const r = await h.play();
        await new Promise(res => setTimeout(res, 600));
        const statusDuringPlay = h.status();
        h.pause();
        const statusAfterPause = h.status();
        h.reset();
        await new Promise(res => setTimeout(res, 150));
        const statusAfterReset = h.status();
        window.__vfHandle = h;
        return { ok: r.ok, statusDuringPlay, statusAfterPause, statusAfterReset };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    await new Promise((r) => setTimeout(r, 150));
    const frameCtxEvt = cdp.events.find(
      (e) =>
        e.method === "Runtime.executionContextCreated" &&
        e.params?.context?.origin === frameOrigin &&
        e.params?.context?.auxData?.isDefault === true
    );
    let inFrameCheck = { foundExecutionContext: Boolean(frameCtxEvt) };
    if (frameCtxEvt) {
      const iso = await cdp.send("Runtime.evaluate", {
        expression: `(async () => {
          const svgLines = document.querySelectorAll('#scene-host svg line').length;
          const beforeSvg = document.getElementById('scene-host')?.innerHTML || '';
          const select = document.querySelector('#controls-host select');
          if (select) {
            select.value = 'cobalt-ink';
            select.dispatchEvent(new Event('change', { bubbles: true }));
            await new Promise(r => setTimeout(r, 100));
          }
          const afterSvg = document.getElementById('scene-host')?.innerHTML || '';
          return { svgLines, paletteChangedSvg: beforeSvg !== afterSvg && afterSvg.includes('#4e8df5') };
        })()`,
        contextId: frameCtxEvt.params.context.id,
        awaitPromise: true,
        returnByValue: true,
        allowUnsafeEvalBlockedByCSP: true,
      });
      inFrameCheck = { ...inFrameCheck, ...(iso.result?.value ?? { evalError: iso.exceptionDetails?.text }) };
    }

    // 3. 30 warm starts under 4x CPU throttling (clean dispose between)
    await cdp.send("Runtime.evaluate", { expression: `window.__vfHandle?.dispose()` });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const warmTimes = [];
    let warmFailures = 0;
    for (let i = 0; i < 30; i++) {
      const r = await cdp.send("Runtime.evaluate", {
        expression: `(async () => {
          const el = document.getElementById('mount');
          const h = window.__greyhoundMount(el, ${JSON.stringify(adjustedDesc)}, {
            baseUrl: ${JSON.stringify(exhibitBaseUrl)},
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

    const report = {
      browser: versionInfo.Browser,
      os: `${os.platform()} ${os.release()}`,
      throttle: { cpuRate: 4 },
      idle: { ...idleCheck.result.value, eagerMediaOrPlayer },
      livePlayback: liveRes.result.value,
      inFrame: inFrameCheck,
      warmStarts30: { ...stats(warmTimes), failures: warmFailures },
    };

    fs.writeFileSync(path.join(DIST_DIR, "stage-b-qualification.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    cdp?.close();
    chrome.kill();
    hostServer.close();
    frameServer.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
