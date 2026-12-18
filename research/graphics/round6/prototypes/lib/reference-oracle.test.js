/*
 * reference-oracle.test.js — SIMON-GRAPHICS-006 DIFFERENTIAL evidence: the
 * cartridge verifier vs the independent naive oracle (second implementation,
 * own canonicaliser) across good and tampered documents.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { packCartridge, verifyCartridge, canonical } from './cartridge.js';
import { naiveVerify, naiveCanonical } from '../testing/cartridge-oracle.js';

const hasher = { sha256Hex: (text) => Promise.resolve(createHash('sha256').update(text, 'utf8').digest('hex')) };

async function packedFixture() {
  const util = 'fn helper(x: num) -> num { x + 1 }\n';
  const spec = {
    meta: { id: 'demo/oracle-v1', title: 'Oracle fixture' },
    files: {
      'main.simon': 'on compose(e) -> list<action> { [] }\n',
      'lib/util.simon': util,
      'assets/scene.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    },
    sourceEntry: 'main.simon',
    modules: [{ path: 'lib/util.simon', version: '0.1', sha256: await hasher.sha256Hex(util) }],
    state: { hue: 1 },
    seed: 1,
    assets: [{ path: 'assets/scene.svg', kind: 'svg' }],
    presentation: { title: 'Oracle', aspect: '1:1', theme: 'dark' },
    author: 'lane',
    license: 'MIT',
    capabilities: { requests: ['gfx.segment'], notes: '' },
    resources: { maxFuel: 1000 },
  };
  const p = await packCartridge(spec, hasher);
  assert.equal(p.ok, true);
  return p.cartridge;
}

test('oracle: canonicalisers agree exactly (independent implementations)', () => {
  const sample = { z: 3, a: [1, { q: 2, b: 'x' }], m: { k: null, j: true } };
  assert.equal(canonical(sample), naiveCanonical(sample));
  assert.equal(canonical({ b: 1, a: 2 }), naiveCanonical({ a: 2, b: 1 }));
});

test('oracle: good cartridge — both verifiers agree on acceptance and digest', async () => {
  const c = await packedFixture();
  const lib = await verifyCartridge(c, hasher);
  const oracle = await naiveVerify(c, hasher.sha256Hex);
  assert.equal(lib.ok, true);
  assert.equal(oracle.ok, true, JSON.stringify(oracle.problems));
  assert.equal(lib.report.digest, oracle.digest, 'independent digest computation agrees');
});

test('oracle: tampered cartridges — both verifiers agree on refusal (differential)', async () => {
  const c = await packedFixture();
  const mutations = [
    (d) => { d.entries['main.simon'].data += '// tampered'; }, // hash mismatch
    (d) => { d.grants = ['*']; }, // authority smuggling
    (d) => { d.assets[0].kind = 'html'; }, // executable asset kind
    (d) => { d.modules[0].sha256 = 'c'.repeat(64); }, // module hash mismatch
    (d) => { d.integrity.digest = 'd'.repeat(64); }, // digest tamper
    (d) => { d.resources.maxFuel = 1; d.resources.maxNotes = 1; d.resources.maxNotesPerTick = 64; }, // resources re-signed below
    (d) => { d.version = '0.2'; }, // version gate
    (d) => { const e = d.entries['main.simon']; delete d.entries['main.simon']; d.entries['./x.simon'] = e; }, // path discipline
  ];
  for (const mutate of mutations) {
    const doc = JSON.parse(JSON.stringify(c));
    mutate(doc);
    const lib = await verifyCartridge(doc, hasher);
    const oracle = await naiveVerify(doc, hasher.sha256Hex);
    assert.equal(lib.ok, false, 'library must refuse');
    assert.equal(oracle.ok, false, 'oracle must refuse the same document');
  }
});

test('oracle: per-fault code agreement on single-fault fixtures', async () => {
  const c = await packedFixture();
  const singleFaults = [
    ['UNKNOWN_KEY:grants', (d) => { d.grants = []; }],
    ['HASH_MISMATCH:main.simon', (d) => { d.entries['main.simon'].data += 'x'; d.entries['main.simon'].bytes += 1; }],
    ['MODULE_HASH_MISMATCH:lib/util.simon', (d) => { d.modules[0].sha256 = 'e'.repeat(64); }],
    ['DIGEST_MISMATCH', (d) => { d.integrity.digest = 'a'.repeat(64); }],
  ];
  for (const [expected, mutate] of singleFaults) {
    const doc = JSON.parse(JSON.stringify(c));
    mutate(doc);
    const lib = await verifyCartridge(doc, hasher);
    const oracle = await naiveVerify(doc, hasher.sha256Hex);
    assert.equal(lib.error.code, expected);
    assert.ok(oracle.problems.includes(expected), 'oracle reports the same fault: ' + JSON.stringify(oracle.problems));
  }
});
