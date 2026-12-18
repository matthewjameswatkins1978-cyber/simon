/*
 * emit-artifacts.mjs — SIMON-GRAPHICS-006 deterministic evidence generator.
 *
 * Packs the GENUINE Simon exhibit source (round-3 fixture, byte-exact copy of
 * a470c61:examples/exhibit_cross_media.simon) into a portable cartridge and
 * writes:
 *   round6/evidence/sample-cartridge.json — the packed cartridge (deterministic;
 *     same spec + same bytes = same digest on every host)
 *   round6/evidence/cartridge-facts.json  — structural facts + the digest the
 *     browser measurement cross-checks against crypto.subtle (independent
 *     hash implementation) and the naive oracle (independent verifier).
 *
 * Usage: node research/graphics/round6/prototypes/emit-artifacts.mjs
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { packCartridge, verifyCartridge, canonical } from './lib/cartridge.js';
import { naiveVerify } from './testing/cartridge-oracle.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', 'evidence'); // round6/evidence
fs.mkdirSync(outDir, { recursive: true });
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const hasher = { sha256Hex: (text) => Promise.resolve(sha(text)) };
const write = (name, content) => {
  fs.writeFileSync(path.join(outDir, name), content, 'utf8');
  console.log(name + '  sha256:' + sha(content).slice(0, 16) + '…');
};

const simonSource = fs.readFileSync(
  path.resolve(here, '..', '..', 'round3', 'prototypes', 'fixtures', 'exhibit-cross-media.simon'),
  'utf8'
);
const utilSource = 'fn clamp(x: num, lo: num, hi: num) -> num { if x < lo { lo } else { if x > hi { hi } else { x } } }\n';
const sceneSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#101418"/></svg>\n';

const spec = {
  meta: { id: 'simon/exhibit-cross-media', title: 'SIMON-004 cross-media exhibit' },
  files: {
    'main.simon': simonSource,
    'lib/util.simon': utilSource,
    'assets/scene.svg': sceneSvg,
  },
  sourceEntry: 'main.simon',
  modules: [{ path: 'lib/util.simon', version: '0.1', sha256: await hasher.sha256Hex(utilSource) }],
  state: { hits: 5, steps: 8, rotate_k: 0 },
  seed: 42,
  assets: [{ path: 'assets/scene.svg', kind: 'svg' }],
  presentation: {
    title: 'Cross-media exhibit',
    description: 'One Euclidean pulse pattern driving motif, notes and animation.',
    aspect: '1:1',
    theme: 'dark',
    interactive: true,
    autoplay: false,
  },
  author: 'SIMON-004 exhibit (genuine source, a470c61 blob f9ec8808)',
  license: 'MIT',
  capabilities: { requests: ['gfx.segment', 'music.tone', 'anim.keyframe'], notes: 'genuine SIMON-004 action set' },
  resources: { maxFuel: 200000, maxNotes: 256, maxFrames: 240, maxSegments: 512 },
};

const packed = await packCartridge(spec, hasher);
if (!packed.ok) throw new Error('pack failed: ' + JSON.stringify(packed.error));
const verified = await verifyCartridge(packed.cartridge, hasher);
if (!verified.ok) throw new Error('verify failed: ' + JSON.stringify(verified.error));
const oracle = await naiveVerify(packed.cartridge, hasher.sha256Hex);
if (!oracle.ok) throw new Error('oracle disagreed: ' + JSON.stringify(oracle.problems));

const sample = JSON.stringify(packed.cartridge, null, 2) + '\n';
write('sample-cartridge.json', sample);
write('cartridge-facts.json', JSON.stringify({
  format: 'simon-cartridge/0.1',
  source: 'genuine SIMON-004 exhibit source (round-3 fixture; blob f9ec8808 == a470c61:examples/exhibit_cross_media.simon)',
  digest: verified.report.digest,
  naiveOracleDigest: oracle.digest,
  oracleAgreement: oracle.digest === verified.report.digest,
  entries: verified.report.entries,
  rawBytes: Buffer.byteLength(simonSource) + Buffer.byteLength(utilSource) + Buffer.byteLength(sceneSvg),
  cartridgeBytes: Buffer.byteLength(sample),
  note: 'digest computed with node:crypto; the browser measurement recomputes with crypto.subtle (independent implementation)',
}, null, 2) + '\n');

console.log('all artifacts byte-stable (fixed spec, injected hasher).');
