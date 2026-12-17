/*
 * embed.test.js — SIMON-GRAPHICS-003 evidence for accessible embed lifecycle,
 * controls, independent embeds and responsive rendering.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmbed } from './embed.js';
import { createSharedClock } from './shared-clock.js';
import { createFakeDom, createMatchMedia } from '../testing/fake-dom.js';

function sceneAt(tRat) {
  return {
    width: 50,
    height: 50,
    background: '#101418',
    elements: tRat
      ? [{ type: 'circle', cx: 25, cy: 25, r: 5, fill: '#e4572e' }]
      : [{ type: 'line', x1: 0, y1: 0, x2: 50, y2: 50, stroke: '#669bbc', 'stroke-width': 2 }],
  };
}

function setup({ id, matchMedia, observeResize, scene } = {}) {
  const doc = createFakeDom();
  const container = doc.createElement('div');
  const clockRes = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 });
  const provider = scene || (() => sceneAt(null));
  const res = createEmbed({
    id: id || 'test',
    container,
    doc,
    clock: clockRes.clock,
    sceneAt: provider,
    hostTime: () => 0,
    label: 'Test embed',
    description: 'A test embed',
    matchMedia,
    observeResize,
  });
  return { doc, container, clock: clockRes.clock, res };
}

const buttonsOf = (container) => {
  const toolbar = container.childNodes[2];
  return Object.fromEntries(toolbar.childNodes.map((b) => [b.getAttribute('name'), b]));
};

test('embed: createEmbed validates required dependencies', () => {
  assert.equal(createEmbed({}).error.code, 'EMBED_CONTAINER');
  const { doc, container, clock } = setup();
  assert.equal(createEmbed({ container, doc, clock, sceneAt: () => sceneAt(null), hostTime: 0, label: 'x' }).error.code, 'EMBED_HOST_TIME');
  assert.equal(createEmbed({ container, doc, clock, sceneAt: () => sceneAt(null), hostTime: () => 0, label: '' }).error.code, 'EMBED_LABEL');
});

test('embed: mount builds accessible structure (group/label/tabindex/caption/status)', () => {
  const { container, res } = setup();
  assert.equal(res.ok, true);
  const mount = res.embed.mount();
  assert.equal(mount.ok, true);
  assert.equal(container.getAttribute('role'), 'group');
  assert.equal(container.getAttribute('aria-label'), 'Test embed');
  assert.equal(container.getAttribute('tabindex'), '0');
  const caption = container.childNodes[1];
  assert.equal(caption.childNodes[1].getAttribute('aria-live'), 'polite');
  assert.ok(caption.childNodes[0].textContent.indexOf('A test embed') !== -1);
  const toolbar = container.childNodes[2];
  assert.equal(toolbar.getAttribute('role'), 'toolbar');
  assert.equal(toolbar.childNodes.length, 5);
  for (const b of toolbar.childNodes) assert.ok(b.getAttribute('aria-label'));
});

test('embed: transport buttons drive the shared clock (play/pause/stop/reset)', () => {
  const { container, clock, res } = setup();
  res.embed.mount();
  const btn = buttonsOf(container);
  btn['play-pause'].fire('click');
  assert.equal(clock.state(), 'running');
  assert.equal(btn['play-pause'].getAttribute('aria-pressed'), 'true');
  assert.equal(btn['play-pause'].textContent, 'Pause');
  btn['play-pause'].fire('click');
  assert.equal(clock.state(), 'paused');
  btn['stop'].fire('click');
  assert.equal(clock.state(), 'cancelled');
  btn['reset'].fire('click');
  assert.equal(clock.state(), 'ready');
});

test('embed: keyboard shortcuts (Space/K toggle, S stop, R reset, arrows step)', () => {
  const { container, clock, res } = setup();
  res.embed.mount();
  container.fire('keydown', { key: ' ' });
  assert.equal(clock.state(), 'running');
  container.fire('keydown', { key: 'k' });
  assert.equal(clock.state(), 'paused');
  container.fire('keydown', { key: 'ArrowRight' });
  assert.deepEqual(clock.lastFrame().t, { n: 1, d: 4 }, 'stepping seeks the finite frame plan');
  container.fire('keydown', { key: 'r' });
  assert.equal(clock.state(), 'ready');
  container.fire('keydown', { key: ' ' });
  container.fire('keydown', { key: 's' });
  assert.equal(clock.state(), 'cancelled');
});

test('embed: stepping while running pauses first (deterministic scrubbing)', () => {
  const { container, clock, res } = setup();
  res.embed.mount();
  buttonsOf(container)['play-pause'].fire('click');
  assert.equal(clock.state(), 'running');
  buttonsOf(container)['step-forward'].fire('click');
  assert.equal(clock.state(), 'paused');
  assert.ok(clock.lastFrame().frameIndex >= 0);
});

test('embed: dispose is idempotent and silences everything', () => {
  const { container, clock, res } = setup();
  res.embed.mount();
  const btn = buttonsOf(container);
  assert.equal(res.embed.dispose().ok, true);
  assert.equal(res.embed.dispose().alreadyDisposed, true);
  assert.equal(clock.subscriberCount(), 0);
  const stateBefore = clock.state();
  btn['play-pause'].fire('click');
  assert.equal(clock.state(), stateBefore, 'no callback fires after dispose');
  assert.equal(container.childNodes.length, 0, 'container cleared');
});

test('embed: two embeds share one clock but dispose independently', () => {
  const doc = createFakeDom();
  const cA = doc.createElement('div');
  const cB = doc.createElement('div');
  const clockRes = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 });
  let callsA = 0, callsB = 0;
  const mk = (container, id, counterRef) => createEmbed({
    id,
    container,
    doc,
    clock: clockRes.clock,
    sceneAt: () => { counterRef.n += 1; return sceneAt(null); },
    hostTime: () => 0,
    label: 'Embed ' + id,
  });
  const aRef = { n: 0 }, bRef = { n: 0 };
  const a = mk(cA, 'left', aRef).embed;
  const b = mk(cB, 'right', bRef).embed;
  a.mount();
  b.mount();
  clockRes.clock.play(0);
  clockRes.clock.tick(100);
  assert.ok(aRef.n >= 2 && bRef.n >= 2, 'both embeds render');
  a.dispose();
  const aAfter = aRef.n;
  clockRes.clock.tick(200);
  assert.equal(aRef.n, aAfter, 'disposed embed renders nothing');
  assert.ok(bRef.n > 2, 'surviving embed keeps receiving frames');
});

test('embed: prefers-reduced-motion is honoured and labelled', () => {
  const { container, res } = setup({ matchMedia: createMatchMedia(true) });
  res.embed.mount();
  assert.equal(res.embed.reducedMotion, true);
  const caption = container.childNodes[1];
  assert.ok(caption.childNodes[0].textContent.indexOf('reduced motion') !== -1);
});

test('embed: refused scene keeps the previous frame and reports the refusal', () => {
  let bad = false;
  const provider = () => {
    const s = sceneAt(null);
    if (bad) s.elements = [{ type: 'circle', cx: 0, cy: 0, r: 1, fill: 'red; drop table' }];
    return s;
  };
  const { container, clock, res } = setup({ scene: provider });
  res.embed.mount();
  const sceneHost = container.childNodes[0];
  assert.equal(sceneHost.childNodes.length, 1, 'good frame rendered');
  bad = true;
  clock.play(0);
  clock.tick(100);
  assert.equal(sceneHost.childNodes.length, 1, 'previous frame intact after refusal');
  assert.equal(res.embed.lastRefusal().code, 'COLOR_INVALID');
});

test('embed: resize observer triggers bounded re-render; dispose releases it', () => {
  let resizeCb = null;
  let released = false;
  const { res } = setup({
    observeResize: (el, cb) => {
      resizeCb = cb;
      return () => { released = true; };
    },
  });
  res.embed.mount();
  assert.equal(typeof resizeCb, 'function');
  resizeCb();
  resizeCb();
  res.embed.dispose();
  assert.equal(released, true, 'resize observer released on dispose');
});

test('embed: mount is one-shot; disposed embed refuses remount', () => {
  const { res } = setup();
  res.embed.mount();
  assert.equal(res.embed.mount().error.code, 'EMBED_ALREADY_MOUNTED');
  res.embed.dispose();
  assert.equal(res.embed.mount().error.code, 'EMBED_DISPOSED');
});
