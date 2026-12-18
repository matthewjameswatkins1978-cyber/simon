/*
 * cartridge.test.js — SIMON-GRAPHICS-006 evidence for the portable cartridge
 * format: pack/verify roundtrip, canonical integrity, and the fail-closed
 * hostile-fixture table (each expected code derived BY HAND from the rules).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  packCartridge, verifyCartridge, canonical,
  FORMAT, FORMAT_VERSION, MAX_ENTRY_BYTES,
} from './cartridge.js';

const hasher = { sha256Hex: (text) => Promise.resolve(createHash('sha256').update(text, 'utf8').digest('hex')) };

const goodSpec = () => ({
  meta: { id: 'demo/motif-v1', title: 'Motif demo' },
  files: {
    'main.simon': '// cartridge demo\non compose(e) -> list<action> { [] }\n',
    'lib/util.simon': 'fn helper(x: num) -> num { x + 1 }\n',
    'assets/scene.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    'assets/notes.json': '{"beats": 8}',
  },
  sourceEntry: 'main.simon',
  modules: [{ path: 'lib/util.simon', version: '0.1', sha256: 'computed' }],
  state: { hue: 42, label: 'demo', nested: [1, 2, 3] },
  seed: 7,
  assets: [
    { path: 'assets/scene.svg', kind: 'svg' },
    { path: 'assets/notes.json', kind: 'json' },
  ],
  presentation: { title: 'Motif', description: 'A small motif', aspect: '1:1', theme: 'dark', interactive: true, autoplay: false },
  author: 'SIMON-GRAPHICS-006 lane',
  license: 'MIT',
  capabilities: { requests: ['gfx.segment', 'music.tone'], notes: 'geometry + notes' },
  resources: { maxFuel: 50000, maxNotes: 256, maxFrames: 240 },
});

async function packOrFail() {
  const spec = goodSpec();
  spec.modules[0].sha256 = await hasher.sha256Hex(spec.files['lib/util.simon']);
  const res = await packCartridge(spec, hasher);
  assert.equal(res.ok, true, JSON.stringify(res.error || {}));
  return res.cartridge;
}

test('cartridge: pack → verify roundtrip with full report', async () => {
  const c = await packOrFail();
  const v = await verifyCartridge(c, hasher);
  assert.equal(v.ok, true, JSON.stringify(v.error || {}));
  assert.equal(v.report.entries, 4);
  assert.equal(v.report.modules, 1);
  assert.equal(v.report.assets, 2);
  assert.deepEqual(v.report.requests, ['gfx.segment', 'music.tone']);
  assert.deepEqual(v.report.resources, { maxFuel: 50000, maxNotes: 256, maxFrames: 240 });
  assert.match(v.report.digest, /^[0-9a-f]{64}$/);
});

test('cartridge: canonical digest is stable and key-order independent', async () => {
  const a = await packOrFail();
  const b = await packOrFail();
  assert.equal(a.integrity.digest, b.integrity.digest, 'same spec → same digest');
  const shuffled = JSON.parse(JSON.stringify(a));
  // re-serialise with reversed key order at the top level
  const reordered = {};
  for (const k of Object.keys(shuffled).reverse()) reordered[k] = shuffled[k];
  const v = await verifyCartridge(reordered, hasher);
  assert.equal(v.ok, true, 'key order never affects verification');
  assert.equal(canonical({ x: 1, a: [3, { z: 0, y: 1 }] }), canonical({ a: [3, { y: 1, z: 0 }], x: 1 }));
});

test('cartridge: hostile fixture table — every probe refused with its hand-derived code', async () => {
  const c = await packOrFail();
  const mutate = (fn) => {
    const copy = JSON.parse(JSON.stringify(c));
    fn(copy);
    return copy;
  };
  const cases = [
    ['UNKNOWN_KEY:grants', mutate((d) => { d.grants = ['*']; })], // authority smuggling
    ['UNKNOWN_KEY:permissions', mutate((d) => { d.permissions = { net: true }; })],
    ['HASH_MISMATCH:main.simon', mutate((d) => { d.entries['main.simon'].data += '// tampered\n'; d.entries['main.simon'].bytes = new TextEncoder().encode(d.entries['main.simon'].data).length; })],
    ['MISSING_ENTRY:lib/absent.simon', mutate((d) => { d.modules.push({ path: 'lib/absent.simon', version: '0.1', sha256: 'a'.repeat(64) }); })],
    ['MODULE_HASH_MISMATCH:lib/util.simon', mutate((d) => { d.modules[0].sha256 = 'b'.repeat(64); })],
    ['ASSET_KIND_NOT_ALLOWED', mutate((d) => { d.assets[0].kind = 'js'; })], // executable assets refused
    ['PATH_INVALID', mutate((d) => { const e = d.entries['main.simon']; delete d.entries['main.simon']; d.entries['../evil.simon'] = e; d.source.entry = '../evil.simon'; })],
    ['VERSION_UNSUPPORTED', mutate((d) => { d.version = '9.9'; })],
    ['CAPABILITY_NOT_REQUESTABLE:net.fetch', mutate((d) => { d.capabilities.requests.push('net.fetch'); })],
    ['RESOURCE_OUT_OF_BOUNDS:maxFuel', mutate((d) => { d.resources.maxFuel = 99999999; })],
    ['RESOURCE_UNKNOWN:niceLevel', mutate((d) => { d.resources.niceLevel = 11; })],
    ['ASSET_BYTES_MISMATCH', mutate((d) => { d.assets[1].bytes = 999; })],
    ['STATE_INVALID', mutate((d) => { let s = 1; for (let i = 0; i < 9; i++) s = [s]; d.state = s; })],
    ['ENTRY_BYTES_MISMATCH', mutate((d) => { d.entries['assets/notes.json'].bytes = 3; })],
    ['DIGEST_MISMATCH', mutate((d) => { d.integrity.digest = 'f'.repeat(64); })],
    ['PRESENTATION_UNKNOWN:onclick', mutate((d) => { d.presentation.onclick = 'alert(1)'; })],
    ['ENTRY_TOO_LARGE', mutate((d) => {
      const big = 'x'.repeat(MAX_ENTRY_BYTES + 1);
      d.entries['big.txt'] = { encoding: 'utf8', data: big, bytes: big.length, sha256: 'computed-below' };
    })],
  ];
  for (const [expected, doc] of cases) {
    if (expected === 'ENTRY_TOO_LARGE') {
      doc.entries['big.txt'].sha256 = await hasher.sha256Hex(doc.entries['big.txt'].data);
    }
    const v = await verifyCartridge(doc, hasher);
    assert.equal(v.ok, false, 'should refuse: ' + expected);
    assert.equal(v.error.code, expected);
  }
});

test('cartridge: pack refuses bad specs fail-closed', async () => {
  assert.equal((await packCartridge(null, hasher)).error.code, 'SPEC_SHAPE');
  assert.equal((await packCartridge(goodSpec(), {})).error.code, 'SPEC_NO_HASHER');
  assert.equal((await packCartridge({ ...goodSpec(), meta: { id: '../x' } }, hasher)).error.code, 'META_ID_INVALID');
  assert.equal((await packCartridge({ ...goodSpec(), files: {} }, hasher)).error.code, 'ENTRY_COUNT');
  assert.equal((await packCartridge({ ...goodSpec(), sourceEntry: 'nope.simon' }, hasher)).error.code, 'SOURCE_MISSING');
  const oversize = goodSpec();
  oversize.files['big.txt'] = 'y'.repeat(MAX_ENTRY_BYTES + 1);
  assert.equal((await packCartridge(oversize, hasher)).error.code, 'ENTRY_TOO_LARGE');
});

test('cartridge: format/version constants are pinned', () => {
  assert.equal(FORMAT, 'simon-cartridge');
  assert.equal(FORMAT_VERSION, '0.1');
});
