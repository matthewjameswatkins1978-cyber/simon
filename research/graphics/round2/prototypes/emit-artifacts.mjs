/*
 * emit-artifacts.mjs — SIMON-GRAPHICS-002 deterministic evidence generator.
 * Run: node research/graphics/round2/prototypes/emit-artifacts.mjs
 *
 * Writes round2/evidence/ from the SAME lib + fixture the tests and demos use
 * (single authoritative source, the F04 repair requirement). Fully
 * deterministic: no clock, no randomness — identical output every run.
 */
import './lib/timed.js';
import '../fixtures/timeline-fixture.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const T = globalThis.SimonTimed;
const F = globalThis.SIMON_R2_FIXTURE;
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'evidence');
mkdirSync(outDir, { recursive: true });

const base = T.makePattern(F.segments);
if (!base.ok) throw new Error('fixture refused: ' + base.error.code);
const rot = T.rotateLeft(base.pattern, 2);
const rev = T.reverse(base.pattern);
if (!rot.ok || !rev.ok) throw new Error('transform refused');

const frozenT = T.rat(1, 1); // 1 s into the 9/4 s pattern

const files = [
  ['motif-baseline.svg', T.motifScene(base.pattern, F.seed, null)],
  ['motif-rotate-left2.svg', T.motifScene(rot.pattern, F.seed, null)],
  ['motif-reverse.svg', T.motifScene(rev.pattern, F.seed, null)],
  ['motif-frame-t1.svg', T.motifScene(base.pattern, F.seed, frozenT)],
];
for (const [name, scene] of files) {
  const r = T.buildSvg(scene);
  if (!r.ok) throw new Error(name + ' refused: ' + r.error.code);
  writeFileSync(join(outDir, name), r.svg + '\n');
}

let floatSum = 0;
for (let i = 0; i < 10; i++) floatSum += 0.1;
let ratSum = T.rat(0, 1);
for (let i = 0; i < 10; i++) ratSum = T.ratAdd(ratSum, T.rat(1, 10));

const trace = {
  fixture: F.name,
  generator: 'prototypes/emit-artifacts.mjs (deterministic, no clock)',
  seed: F.seed,
  fps: F.fps,
  total: { exact: F.expected.total, decimal: T.ratToNumber(base.pattern.total) },
  onsets: base.pattern.onsets.map((t, i) => ({
    segment: i, exact: { n: t.n, d: t.d }, decimal: T.ratToNumber(t),
  })),
  rotateLeft2Onsets: rot.pattern.onsets.map((t, i) => ({
    segment: i, exact: { n: t.n, d: t.d }, decimal: T.ratToNumber(t),
  })),
  reverseOnsets: rev.pattern.onsets.map((t, i) => ({
    segment: i, exact: { n: t.n, d: t.d }, decimal: T.ratToNumber(t),
  })),
  framePlanSample: [0, 1, 2, 27].map(k => {
    const open = T.openPlayback({ total: base.pattern.total, fps: F.fps });
    const t = open.session.framePlan[Math.min(k, open.frameCount - 1)];
    open.session.cancel();
    return { frame: k, exact: { n: t.n, d: t.d }, decimal: T.ratToNumber(t) };
  }),
  floatDriftEvidence: {
    note: 'ten float tenths vs ten rational tenths',
    floatSum: floatSum,
    floatEqualsOne: floatSum === 1,
    rationalSum: T.ratToString(ratSum),
  },
};
writeFileSync(join(outDir, 'timeline-trace.json'), JSON.stringify(trace, null, 2) + '\n');
console.log('wrote', files.length, 'SVGs + timeline-trace.json to', outDir);
