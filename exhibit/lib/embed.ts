import { RatValue } from "../../src/core/rational.js";
import { DomContainerLike, DomDocumentLike, DomNodeLike, renderSceneDom, SvgSceneDescriptor } from "./safe-dom.js";
import { ClockFrame, SharedClock } from "./shared-clock.js";

export interface EmbedDomNode extends DomNodeLike {
  disabled?: boolean;
  addEventListener(type: string, fn: (ev: unknown) => void): void;
  removeEventListener(type: string, fn: (ev: unknown) => void): void;
}

export interface EmbedDocumentLike extends DomDocumentLike {
  createElement(tag: string): EmbedDomNode;
}

export interface EmbedContainerLike extends DomContainerLike {
  setAttribute(name: string, value: string): void;
  addEventListener(type: string, fn: (ev: unknown) => void): void;
  removeEventListener(type: string, fn: (ev: unknown) => void): void;
}

export interface EmbedInstance {
  readonly id: string;
  readonly reducedMotion: boolean;
  readonly state: () => string;
  readonly lastRefusal: () => { readonly code: string; readonly message: string } | null;
  readonly mount: () => { readonly ok: true; readonly id: string } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };
  readonly dispose: () => { readonly ok: true; readonly id: string; readonly alreadyDisposed?: boolean };
}

function err(code: string, message?: string): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  return { ok: false, error: { code, message: message ?? code } };
}

export function createEmbed(options: {
  readonly container: EmbedContainerLike;
  readonly doc: EmbedDocumentLike;
  readonly clock: SharedClock;
  readonly sceneAt: (t: RatValue | null) => SvgSceneDescriptor;
  readonly hostTime: () => number;
  readonly label: string;
  readonly description?: string;
  readonly id?: string;
  readonly matchMedia?: (query: string) => { readonly matches: boolean };
  readonly observeResize?: (el: EmbedContainerLike, cb: () => void) => (() => void) | void;
}):
  | { readonly ok: true; readonly embed: EmbedInstance }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  if (!options.container || typeof options.container.replaceChildren !== "function") return err("EMBED_CONTAINER");
  if (!options.doc || typeof options.doc.createElementNS !== "function") return err("EMBED_DOCUMENT");
  if (!options.clock || typeof options.clock.attach !== "function") return err("EMBED_CLOCK");
  if (typeof options.sceneAt !== "function") return err("EMBED_SCENE_PROVIDER");
  if (typeof options.hostTime !== "function") return err("EMBED_HOST_TIME");
  if (typeof options.label !== "string" || options.label.length === 0 || options.label.length > 200) return err("EMBED_LABEL");

  const doc = options.doc;
  const container = options.container;
  const id = options.id !== undefined ? String(options.id) : "embed";
  const disposers: (() => void)[] = [];
  let disposed = false;
  let mounted = false;
  let lastFrame: ClockFrame | null = null;
  let lastRefusal: { readonly code: string; readonly message: string } | null = null;

  const reducedMotion =
    typeof options.matchMedia === "function" ? Boolean(options.matchMedia("(prefers-reduced-motion: reduce)").matches) : false;

  function listen(
    el: { addEventListener: (t: string, fn: (ev: unknown) => void) => void; removeEventListener: (t: string, fn: (ev: unknown) => void) => void },
    type: string,
    fn: (ev: unknown) => void
  ): void {
    const wrapped = (ev: unknown) => {
      if (disposed) return;
      fn(ev);
    };
    el.addEventListener(type, wrapped);
    disposers.push(() => el.removeEventListener(type, wrapped));
  }

  function fmtRat(r: RatValue): string {
    return r.d === 1 ? String(r.n) : `${r.n}/${r.d}`;
  }

  const embed: EmbedInstance = {
    id,
    reducedMotion,
    state: () => (disposed ? "disposed" : options.clock.state()),
    lastRefusal: () => lastRefusal,

    mount() {
      if (disposed) return err("EMBED_DISPOSED");
      if (mounted) return err("EMBED_ALREADY_MOUNTED");

      container.setAttribute("role", "group");
      container.setAttribute("aria-label", options.label);
      container.setAttribute("tabindex", "0");

      const sceneHost = doc.createElement("div") as unknown as DomContainerLike & DomNodeLike;
      sceneHost.setAttribute("class", "scene-host");

      const caption = doc.createElement("figure");
      caption.setAttribute("class", "embed-caption");
      const desc = doc.createElement("figcaption");
      desc.appendChild(doc.createTextNode((options.description ?? options.label) + (reducedMotion ? " — reduced motion: manual stepping" : "")));
      const status = doc.createElement("p");
      status.setAttribute("aria-live", "polite");
      status.setAttribute("class", "embed-status");
      status.appendChild(doc.createTextNode("state: ready"));
      caption.appendChild(desc);
      caption.appendChild(status);

      const toolbar = doc.createElement("div");
      toolbar.setAttribute("role", "toolbar");
      toolbar.setAttribute("aria-label", "Transport controls");

      const mkButton = (name: string, labelText: string): EmbedDomNode => {
        const b = doc.createElement("button");
        b.setAttribute("type", "button");
        b.setAttribute("name", name);
        b.setAttribute("aria-label", labelText);
        b.appendChild(doc.createTextNode(labelText));
        toolbar.appendChild(b);
        return b;
      };

      const btnPlay = mkButton("play-pause", "Play");
      const btnStop = mkButton("stop", "Stop");
      const btnReset = mkButton("reset", "Reset");
      const btnBack = mkButton("step-back", "Step back");
      const btnFwd = mkButton("step-forward", "Step forward");

      container.replaceChildren(sceneHost, caption, toolbar);

      const render = (tRat: RatValue | null) => {
        const scene = options.sceneAt(tRat);
        const res = renderSceneDom(sceneHost, scene, doc);
        if (!res.ok) {
          lastRefusal = res.error;
          return res;
        }
        lastRefusal = null;
        return res;
      };

      const setStatus = () => {
        const st: string = disposed ? "disposed" : options.clock.state();
        const frame = lastFrame;
        const text = frame
          ? `state: ${st} · frame ${frame.frameIndex + 1}/${options.clock.frameCount} · t = ${fmtRat(frame.t)}${frame.finished ? " (finished)" : ""}`
          : `state: ${st}`;
        (status as unknown as DomContainerLike).replaceChildren(
          doc.createTextNode(text + (lastRefusal ? ` · REFUSED: ${lastRefusal.code}` : ""))
        );
        btnPlay.setAttribute("aria-pressed", st === "running" ? "true" : "false");
        (btnPlay as unknown as DomContainerLike).replaceChildren(doc.createTextNode(st === "running" ? "Pause" : "Play"));
        const terminal = st === "finished" || st === "cancelled" || st === "disposed";
        btnStop.disabled = terminal;
        btnPlay.disabled = st === "disposed";
      };

      const toggle = () => {
        const st = options.clock.state();
        if (st === "running") options.clock.pause();
        else if (st === "ready" || st === "paused") options.clock.play(options.hostTime());
        setStatus();
      };
      const stop = () => {
        options.clock.stop();
        setStatus();
      };
      const reset = () => {
        options.clock.reset();
        lastFrame = null;
        render(null);
        setStatus();
      };
      const step = (delta: number) => {
        const st = options.clock.state();
        if (st === "running") options.clock.pause();
        const base = lastFrame ? lastFrame.frameIndex : 0;
        const target = Math.min(Math.max(base + delta, 0), options.clock.frameCount - 1);
        const res = options.clock.seek(target);
        if (res.ok) {
          lastFrame = res.frame;
          render(res.frame.t);
        }
        setStatus();
      };

      listen(btnPlay, "click", toggle);
      listen(btnStop, "click", stop);
      listen(btnReset, "click", reset);
      listen(btnBack, "click", () => step(-1));
      listen(btnFwd, "click", () => step(1));
      listen(container, "keydown", (ev) => {
        const kev = ev as { readonly key?: string; preventDefault?: () => void };
        const k = kev.key;
        if (k === " " || k === "Spacebar" || k === "k" || k === "K") {
          kev.preventDefault?.();
          toggle();
        } else if (k === "s" || k === "S") stop();
        else if (k === "r" || k === "R") reset();
        else if (k === "ArrowLeft") step(-1);
        else if (k === "ArrowRight") step(1);
      });

      const sub = options.clock.attach({
        id: `embed:${id}`,
        onFrame(frame) {
          lastFrame = frame;
          render(frame.t);
          setStatus();
        },
        onState() {
          setStatus();
        },
      });
      if (!sub.ok) {
        disposers.splice(0).forEach((d) => d());
        container.replaceChildren();
        return sub;
      }
      disposers.push(() => sub.handle.detach());

      if (typeof options.observeResize === "function") {
        const disposeResize = options.observeResize(container, () => {
          if (disposed) return;
          render(lastFrame ? lastFrame.t : null);
        });
        if (typeof disposeResize === "function") disposers.push(disposeResize);
      }

      render(null);
      setStatus();
      mounted = true;
      return { ok: true, id };
    },

    dispose() {
      if (disposed) return { ok: true as const, id, alreadyDisposed: true };
      disposed = true;
      for (const d of disposers.splice(0)) {
        try {
          d();
        } catch {
          // disposal must never throw
        }
      }
      container.replaceChildren();
      return { ok: true as const, id };
    },
  };

  return { ok: true, embed: Object.freeze(embed) };
}
