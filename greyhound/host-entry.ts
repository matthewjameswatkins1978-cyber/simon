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

  function renderPoster(): void {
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
    activateBtn.textContent = "Load & Play Exhibit";
    activateBtn.setAttribute("aria-label", `Load and play ${descriptor.title}`);
    activateBtn.addEventListener("click", () => {
      void handle.play();
    });

    figure.appendChild(img);
    figure.appendChild(caption);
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
            return { ok: false, code: fetched.code, message: fetched.message };
          }
          const decoded = decodeStrictUtf8(fetched.bytes);
          if (!decoded.ok) {
            setState("refused");
            lastError = `${decoded.code}: ${decoded.message}`;
            return { ok: false, code: decoded.code, message: decoded.message };
          }

          const frameUrlWithOrigin = new URL(resolvedFrameUrl.href);
          frameUrlWithOrigin.searchParams.set("parentOrigin", window.location.origin);

          const frame = document.createElement("iframe");
          frame.title = descriptor.title;
          frame.setAttribute(
            "sandbox",
            isDistinctOrigin ? "allow-scripts allow-same-origin" : "allow-scripts"
          );
          frame.style.width = "100%";
          frame.style.aspectRatio = `${descriptor.presentation.width} / ${descriptor.presentation.height}`;
          frame.style.border = "0";
          frame.style.display = "block";
          frame.src = frameUrlWithOrigin.href;
          iframe = frame;

          await new Promise<void>((resolve, reject) => {
            const onLoad = () => resolve();
            const onErr = () => reject(new Error("Iframe failed to load"));
            frame.addEventListener("load", onLoad, { once: true });
            frame.addEventListener("error", onErr, { once: true });
            container.replaceChildren(frame);
          });
          if (disposed || !frame.contentWindow) {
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
              if (disposed) return { ok: false, code: "PLAYER_DISPOSED", message: "Disposed during media fetch" };
              if (!mediaRes.ok) {
                setState("refused");
                lastError = `${mediaRes.code}: ${mediaRes.message}`;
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

          if (typeof IntersectionObserver === "function") {
            observer = new IntersectionObserver((entries) => {
              const visible = entries.some((e) => e.isIntersecting);
              sendCommand({ type: "visibility", hidden: !visible });
            });
            observer.observe(container);
          }

          return await readyPromise;
        } catch (e) {
          if (!disposed) {
            setState("failed");
            lastError = e instanceof Error ? e.message : String(e);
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
      disposed = true;
      abortController?.abort();
      sendCommand({ type: "dispose" });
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
