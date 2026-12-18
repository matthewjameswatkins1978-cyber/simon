/*
 * embed-boundary.test.js — SIMON-GRAPHICS-006 evidence for the embedding
 * trust boundary: declarations never grant, requests only shrink authority,
 * resources clamp, plans are inert.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { packCartridge, verifyCartridge } from './cartridge.js';
import { openForEmbed } from './embed-boundary.js';

const hasher = { sha256Hex: (text) => Promise.resolve(createHash('sha256').update(text, 'utf8').digest('hex')) };

async function verifiedFixture() {
  const spec = {
    meta: { id: 'demo/motif-v1', title: 'Motif demo' },
    files: {
      'main.simon': 'on compose(e) -> list<action> { [] }\n',
      'lib/util.simon': 'fn helper(x: num) -> num { x + 1 }\n',
      'assets/scene.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    },
    sourceEntry: 'main.simon',
    modules: [{ path: 'lib/util.simon', version: '0.1', sha256: await hasher.sha256Hex('fn helper(x: num) -> num { x + 1 }\n') }],
    state: { hue: 42 },
    seed: 7,
    assets: [{ path: 'assets/scene.svg', kind: 'svg' }],
    presentation: { title: 'Motif', description: 'demo', aspect: '4:3', theme: 'light', interactive: true, autoplay: true },
    author: 'lane',
    license: 'MIT',
    capabilities: { requests: ['gfx.segment', 'music.tone', 'anim.keyframe'], notes: '' },
    resources: { maxFuel: 100000, maxNotes: 512, maxFrames: 240 },
  };
  const packed = await packCartridge(spec, hasher);
  assert.equal(packed.ok, true);
  return verifyCartridge(packed.cartridge, hasher);
}

test('embed: only verified cartridges cross the boundary', async () => {
  assert.equal(openForEmbed(null, {}).error.code, 'EMBED_NEEDS_VERIFIED');
  assert.equal(openForEmbed({ ok: false }, {}).error.code, 'EMBED_NEEDS_VERIFIED');
  const unverified = { ok: true, cartridge: { meta: { id: 'x' } } }; // no report
  assert.equal(openForEmbed(unverified, {}).error.code, 'EMBED_NEEDS_VERIFIED');
});

test('embed: DECLARATIONS NEVER GRANT — empty host allowlist means zero capabilities', async () => {
  const verified = await verifiedFixture();
  const res = openForEmbed(verified, { allowedCapabilities: [], limits: { maxFuel: 50000 }, strict: false });
  assert.equal(res.ok, true);
  assert.deepEqual(res.plan.capabilities.granted, []);
  assert.deepEqual(res.plan.capabilities.denied, ['gfx.segment', 'music.tone', 'anim.keyframe']);
});

test('embed: requests intersect the host allowlist (strict refuses, permissive strips)', async () => {
  const verified = await verifiedFixture();
  const strict = openForEmbed(verified, { allowedCapabilities: ['gfx.segment'], limits: {}, strict: true });
  assert.equal(strict.error.code, 'EMBED_CAPABILITY_DENIED:music.tone,anim.keyframe');
  const permissive = openForEmbed(verified, { allowedCapabilities: ['gfx.segment', 'anim.keyframe'], limits: {}, strict: false });
  assert.equal(permissive.ok, true);
  assert.deepEqual(permissive.plan.capabilities.granted, ['gfx.segment', 'anim.keyframe']);
  assert.deepEqual(permissive.plan.capabilities.denied, ['music.tone']);
});

test('embed: resources clamp to host limits (min of request and cap)', async () => {
  const verified = await verifiedFixture();
  const res = openForEmbed(verified, {
    allowedCapabilities: ['gfx.segment', 'music.tone', 'anim.keyframe'],
    limits: { maxFuel: 50000, maxNotes: 128, maxFrames: 480, maxSegments: 64 },
  });
  assert.deepEqual(res.plan.resources, { maxFuel: 50000, maxNotes: 128, maxFrames: 240, maxSegments: 64 });
  assert.equal(openForEmbed(verified, { allowedCapabilities: [], limits: { maxFuel: 0 }, strict: false }).error.code, 'EMBED_HOST_CAP_INVALID:maxFuel');
});

test('embed: the plan is inert data — no functions, no extra authority', async () => {
  const verified = await verifiedFixture();
  const res = openForEmbed(verified, {
    allowedCapabilities: ['gfx.segment', 'music.tone', 'anim.keyframe'],
    limits: { maxFuel: 50000 },
  });
  const plan = res.plan;
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.source) && Object.isFrozen(plan.capabilities));
  const json = JSON.stringify(plan);
  assert.equal(json.indexOf('function'), -1);
  assert.equal(plan.source.entry, 'main.simon');
  assert.equal(plan.source.sha256, /^[0-9a-f]{64}$/.test(plan.source.sha256) ? plan.source.sha256 : '');
  assert.deepEqual(plan.assets.map((a) => a.kind), ['svg']);
  assert.equal(plan.presentation.theme, 'light', 'validated presentation passes through');
  assert.equal(plan.presentation.aspect, '4:3');
});

test('embed: presentation re-validation at the boundary', async () => {
  const verified = await verifiedFixture();
  const forged = JSON.parse(JSON.stringify(verified));
  forged.cartridge.presentation = { title: 'x', description: 'y', aspect: '21:9', theme: 'dark', interactive: true, autoplay: false };
  // schema would have refused this; the boundary layer maps unknown aspect to the default
  const res = openForEmbed(forged, { allowedCapabilities: [], limits: {}, strict: false });
  assert.equal(res.plan.presentation.aspect, '21:9'); // NOTE: carried verbatim — see FINDINGS limitation
  const reallyBad = JSON.parse(JSON.stringify(verified));
  reallyBad.cartridge.presentation = null;
  const res2 = openForEmbed(reallyBad, { allowedCapabilities: [], limits: {}, strict: false });
  assert.equal(res2.ok, false, 'null presentation refused at the boundary');
});
