/*
 * embed.js — SIMON-GRAPHICS-003 accessible embed lifecycle
 * (research prototype, zero dependencies).
 *
 * One embed = one independent, disposable view over a shared clock:
 *   - accessible group: role="group" + aria-label + tabindex=0, descriptive
 *     caption, aria-live="polite" status line;
 *   - transport controls (play/pause toggle, stop, reset, step back/forward)
 *     with aria-labels and disabled states derived from clock state;
 *   - keyboard: Space/K toggle, S stop, R reset, arrows step (stepping pauses
 *     first so scrubbing is deterministic);
 *   - prefers-reduced-motion: honoured via injected matchMedia (never read
 *     from ambient global); reduced users get manual stepping, no autoplay;
 *   - responsive graphics: validated scenes render into a width=100% +
 *     viewBox SVG (safe-dom), so one render scales to any container;
 *   - lifecycle: mount() builds, dispose() is idempotent and disposes
 *     listeners, resize observer and clock subscription; NO callback fires
 *     after dispose (asserted by test). Multiple embeds are fully independent.
 *
 * Host time is injected (`hostTime`), never ambient. Rendering goes through
 * safe-dom (fail-closed): a refused scene leaves the previous frame intact and
 * reports the refusal in the status line.
 */
import { renderSceneDom } from './safe-dom.js';

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

export function createEmbed(options) {
  const o = options || {};
  if (!o.container || typeof o.container.replaceChildren !== 'function') return err('EMBED_CONTAINER');
  if (!o.doc || typeof o.doc.createElementNS !== 'function') return err('EMBED_DOCUMENT');
  if (!o.clock || typeof o.clock.attach !== 'function') return err('EMBED_CLOCK');
  if (typeof o.sceneAt !== 'function') return err('EMBED_SCENE_PROVIDER');
  if (typeof o.hostTime !== 'function') return err('EMBED_HOST_TIME');
  if (typeof o.label !== 'string' || o.label.length === 0 || o.label.length > 200) return err('EMBED_LABEL');

  const doc = o.doc;
  const container = o.container;
  const id = o.id !== undefined ? String(o.id) : 'embed';
  const disposers = [];
  let disposed = false;
  let mounted = false;
  let lastFrame = null;
  let lastRefusal = null;

  const reducedMotion = typeof o.matchMedia === 'function'
    ? !!o.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

  function listen(el, type, fn) {
    const wrapped = (ev) => {
      if (disposed) return;
      fn(ev);
    };
    el.addEventListener(type, wrapped);
    disposers.push(() => el.removeEventListener(type, wrapped));
  }

  function fmtRat(r) {
    return r.d === 1 ? String(r.n) : r.n + '/' + r.d;
  }

  const api = {
    id,
    reducedMotion,
    state: () => (disposed ? 'disposed' : o.clock.state()),
    lastRefusal: () => lastRefusal,

    mount() {
      if (disposed) return err('EMBED_DISPOSED');
      if (mounted) return err('EMBED_ALREADY_MOUNTED');

      container.setAttribute('role', 'group');
      container.setAttribute('aria-label', o.label);
      container.setAttribute('tabindex', '0');

      const sceneHost = doc.createElement('div');
      sceneHost.setAttribute('class', 'scene-host');

      const caption = doc.createElement('figure');
      caption.setAttribute('class', 'embed-caption');
      const desc = doc.createElement('figcaption');
      desc.appendChild(doc.createTextNode(
        (o.description || o.label) + (reducedMotion ? ' — reduced motion: manual stepping' : '')
      ));
      const status = doc.createElement('p');
      status.setAttribute('aria-live', 'polite');
      status.setAttribute('class', 'embed-status');
      status.appendChild(doc.createTextNode('state: ready'));
      caption.appendChild(desc);
      caption.appendChild(status);

      const toolbar = doc.createElement('div');
      toolbar.setAttribute('role', 'toolbar');
      toolbar.setAttribute('aria-label', 'Transport controls');

      const mkButton = (name, labelText) => {
        const b = doc.createElement('button');
        b.setAttribute('type', 'button');
        b.setAttribute('name', name);
        b.setAttribute('aria-label', labelText);
        b.appendChild(doc.createTextNode(labelText));
        toolbar.appendChild(b);
        return b;
      };
      const btnPlay = mkButton('play-pause', 'Play');
      const btnStop = mkButton('stop', 'Stop');
      const btnReset = mkButton('reset', 'Reset');
      const btnBack = mkButton('step-back', 'Step back');
      const btnFwd = mkButton('step-forward', 'Step forward');

      container.replaceChildren(sceneHost, caption, toolbar);

      const render = (tRat) => {
        const scene = o.sceneAt(tRat);
        const res = renderSceneDom(sceneHost, scene, doc);
        if (!res.ok) {
          lastRefusal = res.error;
          return res;
        }
        lastRefusal = null;
        return res;
      };

      const setStatus = () => {
        const st = o.clock.state();
        const frame = lastFrame;
        const text = frame
          ? 'state: ' + st + ' · frame ' + (frame.frameIndex + 1) + '/' + o.clock.frameCount +
            ' · t = ' + fmtRat(frame.t) + (frame.finished ? ' (finished)' : '')
          : 'state: ' + st;
        status.replaceChildren(doc.createTextNode(text + (lastRefusal ? ' · REFUSED: ' + lastRefusal.code : '')));
        btnPlay.setAttribute('aria-pressed', st === 'running' ? 'true' : 'false');
        btnPlay.replaceChildren(doc.createTextNode(st === 'running' ? 'Pause' : 'Play'));
        const terminal = st === 'finished' || st === 'cancelled' || st === 'disposed';
        btnStop.disabled = terminal;
        btnPlay.disabled = st === 'disposed';
      };

      const toggle = () => {
        const st = o.clock.state();
        if (st === 'running') {
          o.clock.pause();
        } else if (st === 'ready' || st === 'paused') {
          o.clock.play(o.hostTime());
        }
        setStatus();
      };
      const stop = () => { o.clock.stop(); setStatus(); };
      const reset = () => {
        o.clock.reset();
        lastFrame = null;
        render(null);
        setStatus();
      };
      const step = (delta) => {
        const st = o.clock.state();
        if (st === 'running') o.clock.pause();
        const base = lastFrame ? lastFrame.frameIndex : 0;
        const target = Math.min(Math.max(base + delta, 0), o.clock.frameCount - 1);
        const res = o.clock.seek(target);
        if (res.ok) {
          lastFrame = res.frame;
          render(res.frame.t);
        }
        setStatus();
      };

      listen(btnPlay, 'click', toggle);
      listen(btnStop, 'click', stop);
      listen(btnReset, 'click', reset);
      listen(btnBack, 'click', () => step(-1));
      listen(btnFwd, 'click', () => step(1));
      listen(container, 'keydown', (ev) => {
        const k = ev.key;
        if (k === ' ' || k === 'Spacebar' || k === 'k' || k === 'K') {
          ev.preventDefault && ev.preventDefault();
          toggle();
        } else if (k === 's' || k === 'S') {
          stop();
        } else if (k === 'r' || k === 'R') {
          reset();
        } else if (k === 'ArrowLeft') {
          step(-1);
        } else if (k === 'ArrowRight') {
          step(1);
        }
      });

      const sub = o.clock.attach({
        id: 'embed:' + id,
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

      if (typeof o.observeResize === 'function') {
        const disposeResize = o.observeResize(container, () => {
          if (disposed) return;
          render(lastFrame ? lastFrame.t : null);
        });
        if (typeof disposeResize === 'function') disposers.push(disposeResize);
      }

      render(null);
      setStatus();
      mounted = true;
      return { ok: true, id };
    },

    dispose() {
      if (disposed) return { ok: true, id, alreadyDisposed: true };
      disposed = true;
      for (const d of disposers.splice(0)) {
        try { d(); } catch (e) { /* disposal must never throw */ }
      }
      container.replaceChildren();
      return { ok: true, id };
    },
  };

  return { ok: true, embed: Object.freeze(api) };
}
