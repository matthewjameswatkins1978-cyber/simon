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

declare const __GREYHOUND_FRAME_SHA256__: string | undefined;
declare const __GREYHOUND_FRAME_BYTES__: number | undefined;
declare const __GREYHOUND_WORKER_SHA256__: string | undefined;
declare const __GREYHOUND_WORKER_BYTES__: number | undefined;

const PINNED_FRAME_SHA256 = typeof __GREYHOUND_FRAME_SHA256__ === "string" ? __GREYHOUND_FRAME_SHA256__ : "";
const PINNED_FRAME_BYTES = typeof __GREYHOUND_FRAME_BYTES__ === "number" ? __GREYHOUND_FRAME_BYTES__ : 0;
const PINNED_WORKER_SHA256 = typeof __GREYHOUND_WORKER_SHA256__ === "string" ? __GREYHOUND_WORKER_SHA256__ : "";
const PINNED_WORKER_BYTES = typeof __GREYHOUND_WORKER_BYTES__ === "number" ? __GREYHOUND_WORKER_BYTES__ : 0;

const JS_MIME_TYPES = ["application/javascript", "text/javascript"] as const;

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

  let state: GreyhoundPlayerState = "poster";
  let playheadSec = 0;
  let lastError: string | null = null;
  let disposed = false;
  let abortController: AbortController | null = null;
  let iframe: HTMLIFrameElement | null = null;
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
    caption.style.marginTop = "0.75rem";
    caption.style.fontSize = "0.95rem";
    caption.style.lineHeight = "1.5";
    caption.textContent = `${descriptor.title} — ${descriptor.description} (${descriptor.attribution.author} · ${descriptor.attribution.license})`;

    const actionsRow = document.createElement("div");
    actionsRow.className = "gh-poster-actions";
    actionsRow.style.marginTop = "0.75rem";
    actionsRow.style.display = "flex";
    actionsRow.style.flexWrap = "wrap";
    actionsRow.style.gap = "0.75rem";
    actionsRow.style.alignItems = "center";

    const activateBtn = document.createElement("button");
    activateBtn.type = "button";
    activateBtn.className = "gh-activate-btn";
    activateBtn.setAttribute("data-greyhound-activate", "");
    activateBtn.textContent = errorText ? "Retry Exhibit" : "Load & Play Exhibit";
    activateBtn.setAttribute("aria-label", `Load and play ${descriptor.title}`);
    activateBtn.style.background = "#181a1f";
    activateBtn.style.color = "#f4b942";
    activateBtn.style.border = "1px solid #394256";
    activateBtn.style.borderRadius = "4px";
    activateBtn.style.padding = "0.5rem 1rem";
    activateBtn.style.fontWeight = "600";
    activateBtn.style.cursor = "pointer";
    activateBtn.addEventListener("click", () => {
      void handle.play();
    });
    actionsRow.appendChild(activateBtn);

    if (descriptor.fallback.mediaPath) {
      const fallbackLink = document.createElement("a");
      fallbackLink.className = "gh-fallback-link";
      fallbackLink.href = new URL(descriptor.fallback.mediaPath, baseUrl).href;
      fallbackLink.style.fontSize = "0.85rem";
      fallbackLink.style.textDecoration = "underline";
      fallbackLink.textContent = "Static audio fallback (WAV)";
      actionsRow.appendChild(fallbackLink);
    }

    figure.appendChild(img);
    figure.appendChild(caption);
    if (errorText) {
      const errEl = document.createElement("p");
      errEl.className = "gh-error";
      errEl.setAttribute("role", "alert");
      errEl.style.marginTop = "0.5rem";
      errEl.style.fontSize = "0.875rem";
      errEl.textContent = `Could not activate exhibit (${errorText}). ${descriptor.fallback.summary}`;
      figure.appendChild(errEl);
    }
    figure.appendChild(actionsRow);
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
          // Greyhound 0.1 exclusively admits Profile B: same-origin fetch of pinned bundles into an opaque sandbox="allow-scripts" srcdoc frame.
          if (frameOrigin !== window.location.origin || frameOrigin === "null") {
            setState("refused");
            lastError = "PROFILE_UNQUALIFIED_ORIGIN: Distinct frame origins are disabled in Greyhound 0.1; use Profile B opaque sandbox";
            cleanupFailedActivation("PROFILE_UNQUALIFIED_ORIGIN");
            return { ok: false, code: "PROFILE_UNQUALIFIED_ORIGIN", message: lastError };
          }
          if (!PINNED_FRAME_SHA256 || PINNED_FRAME_BYTES <= 0 || !PINNED_WORKER_SHA256 || PINNED_WORKER_BYTES <= 0) {
            setState("failed");
            lastError = "FRAME_PIN_MISSING: Host bundle missing build-time frame/worker pins";
            cleanupFailedActivation("FRAME_PIN_MISSING");
            return { ok: false, code: "FRAME_PIN_MISSING", message: lastError };
          }

          const playerRootUrl = new URL("../", resolvedFrameUrl.href).href;

          const [cartFetched, frameFetched, workerFetched] = await Promise.all([
            fetchPinnedBytes({
              baseUrl,
              relativePath: descriptor.cartridge.path,
              expectedSha256: descriptor.cartridge.rawSha256,
              maxBytes: Math.min(descriptor.cartridge.bytes, effectivePolicy.maxCartridgeBytes),
              allowedMimeTypes: ["application/json", "text/plain"],
              signal: abortController!.signal,
            }),
            fetchPinnedBytes({
              baseUrl: playerRootUrl,
              relativePath: "greyhound-frame.js",
              expectedSha256: PINNED_FRAME_SHA256,
              maxBytes: PINNED_FRAME_BYTES,
              allowedMimeTypes: JS_MIME_TYPES,
              signal: abortController!.signal,
            }),
            fetchPinnedBytes({
              baseUrl: playerRootUrl,
              relativePath: "greyhound-worker.js",
              expectedSha256: PINNED_WORKER_SHA256,
              maxBytes: PINNED_WORKER_BYTES,
              allowedMimeTypes: JS_MIME_TYPES,
              signal: abortController!.signal,
            }),
          ]);

          if (disposed) return { ok: false, code: "PLAYER_DISPOSED", message: "Disposed during fetch" };

          for (const res of [cartFetched, frameFetched, workerFetched]) {
            if (!res.ok) {
              setState("refused");
              lastError = `${res.code}: ${res.message}`;
              cleanupFailedActivation(res.code);
              return { ok: false, code: res.code, message: res.message };
            }
          }
          if (!cartFetched.ok || !frameFetched.ok || !workerFetched.ok) {
            return { ok: false, code: "FETCH_FAILED", message: "Asset verification failed" };
          }

          const [cartDecoded, frameDecoded, workerDecoded] = [
            decodeStrictUtf8(cartFetched.bytes),
            decodeStrictUtf8(frameFetched.bytes),
            decodeStrictUtf8(workerFetched.bytes),
          ];
          for (const dec of [cartDecoded, frameDecoded, workerDecoded]) {
            if (!dec.ok) {
              setState("refused");
              lastError = `${dec.code}: ${dec.message}`;
              cleanupFailedActivation(dec.code);
              return { ok: false, code: dec.code, message: dec.message };
            }
          }
          if (!cartDecoded.ok || !frameDecoded.ok || !workerDecoded.ok) {
            return { ok: false, code: "INVALID_UTF8", message: "UTF-8 decode failed" };
          }

          const workerSource = workerDecoded.text;
          const safeFrameCode = frameDecoded.text.replace(/<\/script/gi, "<\\/script");

          const frame = document.createElement("iframe");
          frame.title = descriptor.title;
          frame.style.width = "100%";
          frame.style.aspectRatio = `${descriptor.presentation.width} / ${descriptor.presentation.height}`;
          frame.style.border = "0";
          frame.style.display = "block";
          frame.setAttribute("sandbox", "allow-scripts");
          frame.setAttribute("allow", "autoplay");
          frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';" /><title>Greyhound Player Frame</title><style>:root{color-scheme:dark;font-family:system-ui,-apple-system,sans-serif;}body{margin:0;padding:10px;background:#111318;color:#e8ecf2;}.gh-shell{display:flex;flex-direction:column;gap:10px;max-width:720px;margin:0 auto;}#scene-host{width:100%;background:#111318;border-radius:6px;overflow:hidden;}#scene-host svg{display:block;width:100%;height:auto;}.gh-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}button{background:#1f2430;color:#e8ecf2;border:1px solid #394256;border-radius:4px;padding:6px 12px;cursor:pointer;font-size:13px;}button:hover:not(:disabled){background:#2a3142;}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #f4b942;outline-offset:2px;}button:disabled{opacity:.45;cursor:not-allowed;}#controls-host{display:flex;flex-wrap:wrap;gap:12px;align-items:center;}.gh-control{display:inline-flex;align-items:center;gap:6px;font-size:13px;}#status-text{margin:0;font-size:12px;color:#a7b1c2;font-family:ui-monospace,monospace;}</style></head><body><main class="gh-shell"><div id="scene-host"></div><div class="gh-toolbar" role="toolbar" aria-label="Player transport"><button id="btn-play" type="button">Play</button><button id="btn-stop" type="button">Stop</button><button id="btn-reset" type="button">Reset</button><button id="btn-step" type="button">Step</button><span id="audio-controls" hidden style="display:inline-flex;gap:8px;align-items:center;"><button id="btn-mute" type="button" aria-pressed="false">Mute</button><label class="gh-control"><span>Vol</span><input id="input-volume" type="range" min="0" max="1" step="0.05" value="0.85" aria-label="Volume" /></label><button id="btn-retry-audio" type="button" hidden>Retry Audio</button></span></div><div id="controls-host" aria-label="Exhibit controls"></div><p id="status-text" aria-live="polite">initializing…</p></main><script type="module">${safeFrameCode}</script></body></html>`;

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
            cartridgeJson: cartDecoded.text,
            workerSource,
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
          frame.contentWindow.postMessage(initMsg, "*", transferables);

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
