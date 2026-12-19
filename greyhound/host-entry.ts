import { admitExhibitDescriptor, GreyhoundExhibitDescriptor, GreyhoundHostPolicy } from "../src/greyhound/descriptor.js";
import { decodeStrictUtf8, fetchPinnedBytes } from "../src/greyhound/fetch.js";
import { createExclusiveLeaseManager, GreyhoundPlayerHandle } from "../src/greyhound/player-core.js";
import {
  GREYHOUND_PROTOCOL_VERSION,
  GreyhoundPlayerState,
  HostInitMessage,
  HostPortCommand,
  validateFrameEvent,
} from "../src/greyhound/protocol.js";

export interface GreyhoundMountOptions {
  readonly baseUrl?: string;
  readonly frameUrl: string;
  readonly policy?: Partial<GreyhoundHostPolicy>;
  readonly onStateChange?: (state: GreyhoundPlayerState) => void;
}

const defaultLeaseManager = createExclusiveLeaseManager();
let nextIncarnation = 1;

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function mount(
  container: HTMLElement,
  rawDescriptor: unknown,
  options: GreyhoundMountOptions
): GreyhoundPlayerHandle {
  const admitted = admitExhibitDescriptor(rawDescriptor, options.policy);
  if (!admitted.ok) {
    throw new Error(`GREYHOUND_DESCRIPTOR_REFUSED (${admitted.code}): ${admitted.message}`);
  }
  const descriptor: GreyhoundExhibitDescriptor = admitted.admitted.descriptor;
  const effectivePolicy = admitted.admitted.effectivePolicy;
  const incarnation = nextIncarnation++;
  const baseUrl = options.baseUrl ?? window.location.href;
  const resolvedFrameUrl = new URL(options.frameUrl, baseUrl);
  const frameOrigin = resolvedFrameUrl.origin;
  const isDistinctOrigin = frameOrigin !== window.location.origin && frameOrigin !== "null";

  let state: GreyhoundPlayerState = "poster";
  let playheadSec = 0;
  let lastError: string | null = null;
  let disposed = false;
  let abortController: AbortController | null = null;
  let iframe: HTMLIFrameElement | null = null;
  let stagingHost: HTMLElement | null = null;
  let port: MessagePort | null = null;
  let observer: IntersectionObserver | null = null;
  let seq = 0;
  let loadPromise: Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string }> | null = null;

  function setState(next: GreyhoundPlayerState): void {
    state = next;
    options.onStateChange?.(state);
  }

  function sendCommand(cmd: Omit<HostPortCommand, "protocolVersion" | "incarnation" | "seq">): boolean {
    if (!port || disposed) return false;
    try {
      port.postMessage({
        ...cmd,
        protocolVersion: GREYHOUND_PROTOCOL_VERSION,
        incarnation,
        seq: seq++,
      });
      return true;
    } catch {
      return false;
    }
  }

  function cleanupFailedActivation(errorText?: string): void {
    abortController?.abort();
    abortController = null;
    observer?.disconnect();
    observer = null;
    port?.close();
    port = null;
    iframe?.remove();
    iframe = null;
    stagingHost?.remove();
    stagingHost = null;
    defaultLeaseManager.release(`${descriptor.id}:${incarnation}`);
    if (!disposed) {
      renderPoster(errorText);
    }
  }

  function renderPoster(errorText?: string): void {
    container.replaceChildren();
    const figure = document.createElement("figure");
    figure.className = "gh-poster";
    figure.style.margin = "0";
    figure.style.position = "relative";

    const img = document.createElement("img");
    img.src = new URL(descriptor.poster.path, baseUrl).href;
    img.alt = descriptor.poster.alt;
    img.width = descriptor.poster.width;
    img.height = descriptor.poster.height;
    img.style.display = "block";
    img.style.width = "100%";
    img.style.height = "auto";
    img.style.aspectRatio = `${descriptor.poster.width} / ${descriptor.poster.height}`;

    const caption = document.createElement("figcaption");
    caption.textContent = `${descriptor.title} — ${descriptor.description}`;

    const activateBtn = document.createElement("button");
    activateBtn.type = "button";
    activateBtn.className = "gh-activate-btn";
    activateBtn.textContent = errorText ? "Retry Exhibit" : "Load & Play Exhibit";
    activateBtn.setAttribute("aria-label", `Load and play ${descriptor.title}`);
    activateBtn.addEventListener("click", () => {
      void handle.play();
    });

    figure.appendChild(img);
    figure.appendChild(caption);
    if (errorText) {
      const errEl = document.createElement("p");
      errEl.className = "gh-error";
      errEl.setAttribute("role", "alert");
      errEl.textContent = `Could not activate exhibit (${errorText}).`;
      figure.appendChild(errEl);
    }
    figure.appendChild(activateBtn);
    container.appendChild(figure);
  }

  renderPoster();

  const handle: GreyhoundPlayerHandle = {
    id: descriptor.id,
    incarnation,
    state: () => state,

    async load() {
      if (disposed) return { ok: false, code: "PLAYER_DISPOSED", message: "Player is disposed" };
      if (state === "ready" || state === "playing" || state === "paused") return { ok: true };
      if (loadPromise) return loadPromise;

      defaultLeaseManager.acquire({ id: `${descriptor.id}:${incarnation}`, dispose: () => handle.dispose() });
      setState("loading");
      abortController = new AbortController();

      loadPromise = (async () => {
        try {
          const fetched = await fetchPinnedBytes({
            baseUrl,
            relativePath: descriptor.cartridge.path,
            expectedSha256: descriptor.cartridge.rawSha256,
            maxBytes: Math.min(descriptor.cartridge.bytes, effectivePolicy.maxCartridgeBytes),
            allowedMimeTypes: ["application/json", "text/plain"],
            signal: abortController!.signal,
          });
          if (disposed) return { ok: false, code: "PLAYER_DISPOSED", message: "Disposed during fetch" };
          if (!fetched.ok) {
            setState("refused");
            lastError = `${fetched.code}: ${fetched.message}`;
            cleanupFailedActivation(fetched.code);
            return { ok: false, code: fetched.code, message: fetched.message };
          }
          const decoded = decodeStrictUtf8(fetched.bytes);
          if (!decoded.ok) {
            setState("refused");
            lastError = `${decoded.code}: ${decoded.message}`;
            cleanupFailedActivation(decoded.code);
            return { ok: false, code: decoded.code, message: decoded.message };
          }

          let workerSource: string | undefined;
          const frame = document.createElement("iframe");
          frame.title = descriptor.title;
          frame.style.width = "100%";
          frame.style.aspectRatio = `${descriptor.presentation.width} / ${descriptor.presentation.height}`;
          frame.style.border = "0";
          frame.style.display = "block";

          if (isDistinctOrigin) {
            const frameUrlWithOrigin = new URL(resolvedFrameUrl.href);
            frameUrlWithOrigin.searchParams.set("parentOrigin", window.location.origin);
            frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
            frame.src = frameUrlWithOrigin.href;
          } else {
            // Profile B: Opaque sandbox (no allow-same-origin) + self-contained srcdoc + Blob worker
            const frameScriptUrl = new URL("../greyhound-frame.js", resolvedFrameUrl.href).href;
            const workerScriptUrl = new URL("../greyhound-worker.js", resolvedFrameUrl.href).href;
            const [frameRes, workerRes] = await Promise.all([
              fetch(frameScriptUrl, { credentials: "omit", redirect: "error", signal: abortController!.signal }),
              fetch(workerScriptUrl, { credentials: "omit", redirect: "error", signal: abortController!.signal }),
            ]);
            if (!frameRes.ok || !workerRes.ok) {
              setState("failed");
              lastError = "FRAME_BUNDLE_FETCH_FAILED";
              cleanupFailedActivation(lastError);
              return { ok: false, code: "FRAME_BUNDLE_FETCH_FAILED", message: "Failed to load isolated player bundle" };
            }
            const [frameCode, workerCode] = await Promise.all([frameRes.text(), workerRes.text()]);
            workerSource = workerCode;
            const safeFrameCode = frameCode.replace(/<\/script/gi, "<\\/script");
            frame.setAttribute("sandbox", "allow-scripts");
            frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';" /><title>Greyhound Player Frame</title><style>:root{color-scheme:dark;font-family:system-ui,-apple-system,sans-serif;}body{margin:0;padding:10px;background:#111318;color:#e8ecf2;}.gh-shell{display:flex;flex-direction:column;gap:10px;max-width:720px;margin:0 auto;}#scene-host{width:100%;background:#111318;border-radius:6px;overflow:hidden;}#scene-host svg{display:block;width:100%;height:auto;}.gh-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}button{background:#1f2430;color:#e8ecf2;border:1px solid #394256;border-radius:4px;padding:6px 12px;cursor:pointer;font-size:13px;}button:hover:not(:disabled){background:#2a3142;}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #f4b942;outline-offset:2px;}button:disabled{opacity:.45;cursor:not-allowed;}#controls-host{display:flex;flex-wrap:wrap;gap:12px;align-items:center;}.gh-control{display:inline-flex;align-items:center;gap:6px;font-size:13px;}#status-text{margin:0;font-size:12px;color:#a7b1c2;font-family:ui-monospace,monospace;}</style></head><body><main class="gh-shell"><div id="scene-host"></div><div class="gh-toolbar" role="toolbar" aria-label="Player transport"><button id="btn-play" type="button">Play</button><button id="btn-stop" type="button">Stop</button><button id="btn-reset" type="button">Reset</button><button id="btn-step" type="button">Step</button><span id="audio-controls" hidden style="display:inline-flex;gap:8px;align-items:center;"><button id="btn-mute" type="button" aria-pressed="false">Mute</button><label class="gh-control"><span>Vol</span><input id="input-volume" type="range" min="0" max="1" step="0.05" value="0.85" aria-label="Volume" /></label><button id="btn-retry-audio" type="button" hidden>Retry Audio</button></span></div><div id="controls-host" aria-label="Exhibit controls"></div><p id="status-text" aria-live="polite">initializing…</p></main><script type="module">${safeFrameCode}</script></body></html>`;
          }

          iframe = frame;
          frame.style.position = "absolute";
          frame.style.width = "0";
          frame.style.height = "0";
          frame.style.opacity = "0";
          frame.style.pointerEvents = "none";
          frame.style.overflow = "hidden";

          await new Promise<void>((resolve, reject) => {
            const loadTimer = setTimeout(() => {
              reject(new Error("IFRAME_LOAD_TIMEOUT"));
            }, 5000);
            const onLoad = () => {
              clearTimeout(loadTimer);
              resolve();
            };
            const onErr = () => {
              clearTimeout(loadTimer);
              reject(new Error("IFRAME_LOAD_ERROR"));
            };
            frame.addEventListener("load", onLoad, { once: true });
            frame.addEventListener("error", onErr, { once: true });
            container.appendChild(frame);
          });
          if (disposed || !frame.contentWindow) {
            cleanupFailedActivation("PLAYER_DISPOSED");
            return { ok: false, code: "PLAYER_DISPOSED", message: "Disposed during iframe mount" };
          }

          const channel = new MessageChannel();
          port = channel.port1;
          const readyPromise = new Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string }>((resolve) => {
            const timer = setTimeout(() => {
              resolve({ ok: false, code: "FRAME_HANDSHAKE_TIMEOUT", message: "Frame did not become ready in time" });
            }, 5000);
            port!.onmessage = (ev: MessageEvent) => {
              if (disposed) return;
              if (!validateFrameEvent(ev.data, incarnation)) return;
              if (ev.data.type === "state") {
                playheadSec = ev.data.playheadSec;
                setState(ev.data.state);
                if (ev.data.state === "ready") {
                  clearTimeout(timer);
                  resolve({ ok: true });
                }
              } else if (ev.data.type === "refused" || ev.data.type === "error") {
                lastError = `${ev.data.code}: ${ev.data.message}`;
                clearTimeout(timer);
                resolve({ ok: false, code: ev.data.code, message: ev.data.message });
              }
            };
            port!.start();
          });

          const initMsg: HostInitMessage = {
            type: "greyhound:init",
            protocolVersion: GREYHOUND_PROTOCOL_VERSION,
            incarnation,
            nonce: randomNonce(),
            descriptor,
            cartridgeJson: decoded.text,
            ...(workerSource ? { workerSource } : {}),
          };
          const transferables: Transferable[] = [channel.port2];
          if (descriptor.preparedMedia && descriptor.preparedMedia.length > 0) {
            const mediaPayloads: { id: string; kind: "audio" | "image" | "data"; mimeType: string; buffer: ArrayBuffer }[] = [];
            for (const entry of descriptor.preparedMedia) {
              const mediaRes = await fetchPinnedBytes({
                baseUrl,
                relativePath: entry.path,
                expectedSha256: entry.sha256,
                maxBytes: Math.min(entry.bytes, effectivePolicy.maxPreparedMediaBytes),
                allowedMimeTypes: [entry.mimeType],
                signal: abortController!.signal,
              });
              if (disposed) {
                cleanupFailedActivation("PLAYER_DISPOSED");
                return { ok: false, code: "PLAYER_DISPOSED", message: "Disposed during media fetch" };
              }
              if (!mediaRes.ok) {
                setState("refused");
                lastError = `${mediaRes.code}: ${mediaRes.message}`;
                cleanupFailedActivation(mediaRes.code);
                return { ok: false, code: mediaRes.code, message: mediaRes.message };
              }
              const exactBuf = mediaRes.bytes.buffer.slice(
                mediaRes.bytes.byteOffset,
                mediaRes.bytes.byteOffset + mediaRes.bytes.byteLength
              ) as ArrayBuffer;
              mediaPayloads.push({
                id: entry.id,
                kind: entry.kind,
                mimeType: entry.mimeType,
                buffer: exactBuf,
              });
              transferables.push(exactBuf);
            }
            (initMsg as { preparedMedia?: typeof mediaPayloads }).preparedMedia = mediaPayloads;
          }
          const targetOrigin = isDistinctOrigin ? frameOrigin : "*";
          frame.contentWindow.postMessage(initMsg, targetOrigin, transferables);

          const readyRes = await readyPromise;
          if (!readyRes.ok) {
            setState("failed");
            lastError = `${readyRes.code}: ${readyRes.message}`;
            cleanupFailedActivation(readyRes.code);
            return readyRes;
          }

          if (disposed) {
            cleanupFailedActivation("PLAYER_DISPOSED");
            return { ok: false, code: "PLAYER_DISPOSED", message: "Disposed during handshake" };
          }

          // Handshake succeeded: remove poster and reveal live isolated iframe in-place (never reparent iframe)
          for (const child of Array.from(container.children)) {
            if (child !== frame) child.remove();
          }
          frame.style.position = "";
          frame.style.width = "100%";
          frame.style.height = "";
          frame.style.opacity = "";
          frame.style.pointerEvents = "";
          frame.style.overflow = "";

          if (typeof IntersectionObserver === "function") {
            observer = new IntersectionObserver((entries) => {
              const visible = entries.some((e) => e.isIntersecting);
              sendCommand({ type: "visibility", hidden: !visible });
            });
            observer.observe(container);
          }

          return readyRes;
        } catch (e) {
          if (!disposed) {
            setState("failed");
            lastError = e instanceof Error ? e.message : String(e);
            cleanupFailedActivation(lastError);
          }
          return { ok: false, code: "PLAYER_LOAD_FAILED", message: lastError ?? "Load failed" };
        } finally {
          loadPromise = null;
        }
      })();

      return loadPromise;
    },

    async play() {
      const loaded = await handle.load();
      if (!loaded.ok) return loaded;
      sendCommand({ type: "play" });
      return { ok: true };
    },

    pause() {
      return sendCommand({ type: "pause" })
        ? { ok: true }
        : { ok: false, code: "PLAYER_NOT_READY", message: "Player not active" };
    },

    stop() {
      return sendCommand({ type: "stop" })
        ? { ok: true }
        : { ok: false, code: "PLAYER_NOT_READY", message: "Player not active" };
    },

    reset() {
      return sendCommand({ type: "reset" })
        ? { ok: true }
        : { ok: false, code: "PLAYER_NOT_READY", message: "Player not active" };
    },

    seek(tSec: number) {
      if (!Number.isFinite(tSec) || tSec < 0) {
        return { ok: false, code: "SEEK_INVALID", message: "Invalid seek time" };
      }
      return sendCommand({ type: "seek", tSec })
        ? { ok: true }
        : { ok: false, code: "PLAYER_NOT_READY", message: "Player not active" };
    },

    setControl(id: string, value: number | boolean | string) {
      return sendCommand({ type: "control", id, value })
        ? { ok: true }
        : { ok: false, code: "PLAYER_NOT_READY", message: "Player not active" };
    },

    status: () => ({ state, playheadSec, lastError }),

    dispose() {
      if (disposed) return { ok: true as const, alreadyDisposed: true };
      sendCommand({ type: "dispose" });
      disposed = true;
      abortController?.abort();
      observer?.disconnect();
      observer = null;
      port?.close();
      port = null;
      stagingHost?.remove();
      stagingHost = null;
      iframe?.remove();
      iframe = null;
      defaultLeaseManager.release(`${descriptor.id}:${incarnation}`);
      setState("disposed");
      container.replaceChildren();
      return { ok: true as const };
    },
  };

  return handle;
}
