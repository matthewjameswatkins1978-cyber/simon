/*
 * emit-artifacts.mjs — SIMON-GRAPHICS-003 deterministic evidence generator.
 *
 * Writes (no clock, no randomness — byte-stable across runs):
 *   round3/evidence/motif-t0.svg, motif-t1.svg      — motif at exact times
 *   round3/evidence/ribbon-t0.svg, ribbon-t1.svg    — timeline ribbon view
 *   round3/evidence/shared-clock-trace.json         — finite shared-clock trace
 *                                                      (exact rationals; run twice
 *                                                      inside one process to prove
 *                                                      deterministic restart)
 *   round3/evidence/simon-genuine-run.json          — genuine Simon pipeline record
 *   round3/evidence/safe-dom-serialised.json        — hostile-probe outcome record
 *
 * Usage: node research/graphics/round3/prototypes/emit-artifacts.mjs
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import '../../round2/prototypes/lib/timed.js';
import '../../round2/fixtures/timeline-fixture.js';
import { createSharedClock } from './lib/shared-clock.js';
import { renderSceneDom, serializeNode } from './lib/safe-dom.js';
import { motifScene, ribbonScene, segmentsScene } from './lib/scenes.js';
import { createFakeDom } from './testing/fake-dom.js';
import { check, plan, run, createExhibitHost, ALL_STD_LIBRARIES } from './vendor/simon-bundle.js';

const R = globalThis.SimonTimed;
const FIXTURE = globalThis.SIMON_R2_FIXTURE;
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', 'evidence'); // round3/evidence
fs.mkdirSync(outDir, { recursive: true });

const sha = (s) => createHash('sha256').update(s).digest('hex');
const write = (name, content) => {
  fs.writeFileSync(path.join(outDir, name), content, 'utf8');
  console.log(name + '  sha256:' + sha(content).slice(0, 16) + '…');
};

// ---------- patterns (round2 fixture reused read-only) ----------
const pattern = R.makePattern(FIXTURE.segments).pattern;

// ---------- 1. scene SVGs at exact times ----------
const T0 = R.rat(0, 1);
const T1 = R.rat(5, 4);
write('motif-t0.svg', R.buildSvg(motifScene(pattern, FIXTURE.seed, T0)).svg + '\n');
write('motif-t1.svg', R.buildSvg(motifScene(pattern, FIXTURE.seed, T1)).svg + '\n');
write('ribbon-t0.svg', R.buildSvg(ribbonScene(pattern, T0)).svg + '\n');
write('ribbon-t1.svg', R.buildSvg(ribbonScene(pattern, T1)).svg + '\n');

// ---------- 2. finite shared-clock trace (deterministic restart proven) ----------
function traceRun(hostMsSeq) {
  const clock = createSharedClock({ total: FIXTURE.expected.total, fps: FIXTURE.fps }).clock;
  const events = [];
  clock.attach({
    id: 'trace',
    onFrame: (f) => events.push({ type: 'frame', i: f.frameIndex, t: R.ratToString(f.t), finished: f.finished }),
    onState: (s) => events.push({ type: 'state', s }),
  });
  clock.play(hostMsSeq[0]);
  for (const ms of hostMsSeq) {
    const r = clock.tick(ms);
    if (r.ok && r.finished) break;
  }
  return events;
}
const ticks = [0, 42, 84, 126, 168, 252, 336, 500, 700, 900, 1100, 1300, 1500, 1800, 2100, 2400, 2700, 3000];
const runA = traceRun(ticks);
const runB = traceRun(ticks);
const trace = {
  fixture: FIXTURE.name,
  total: FIXTURE.expected.total,
  fps: FIXTURE.fps,
  frameCount: createSharedClock({ total: FIXTURE.expected.total, fps: FIXTURE.fps }).clock.frameCount,
  hostMs: ticks,
  runA,
  runB,
  deterministicRestart: JSON.stringify(runA) === JSON.stringify(runB),
  exactOnsets: pattern.onsets.map(R.ratToString),
};
write('shared-clock-trace.json', JSON.stringify(trace, null, 2) + '\n');

// ---------- 3. genuine Simon pipeline record ----------
const SOURCE = fs.readFileSync(path.join(here, 'fixtures', 'exhibit-cross-media.simon'), 'utf8');
const CONFIG = { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: '12-edo', seed: 42 };
function simonRun(cfg) {
  const host = createExhibitHost();
  const checked = check(SOURCE, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  const planned = plan(checked, 'compose', cfg, null);
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  return {
    status: outcome.status,
    segments: host.segments.length,
    keyframes: host.keyframes.length,
    svgSha256: sha(host.toSvg()),
    svgBytes: host.toSvg().length,
  };
}
const base = simonRun(CONFIG);
const rotated = simonRun({ ...CONFIG, rotate_k: 2, reverse_pat: true });
write('simon-genuine-run.json', JSON.stringify({
  sourceCommit: 'a470c61c83a75af0ee17cce4e0e03974058cca86',
  sourceBlob: 'f9ec88085e600f18ae519bab94614bcfc0df328b',
  bundle: JSON.parse(fs.readFileSync(path.join(here, 'vendor', 'PROVENANCE.json'), 'utf8')),
  base,
  rotated,
  note: 'GENUINE Simon check/plan/run. Simon-P additions unimplemented in this foundation (labelled mockup elsewhere).',
}, null, 2) + '\n');

// ---------- 4. safe-DOM probe record (evidence of refusal/escape behaviour) ----------
const doc = createFakeDom();
const container = doc.createElement('div');
const probes = [
  { name: 'attr-smuggle', scene: { width: 10, height: 10, background: '#101418', elements: [{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, stroke: '#e4572e', 'stroke-width': 2, onclick: 'a" b="c' }] } },
  { name: 'script-label', scene: { width: 10, height: 10, background: '#101418', elements: [{ type: 'text', x: 1, y: 2, content: '<script>alert(1)</script>', fill: '#ffffff', 'font-size': 8 }] } },
  { name: 'raw-d-smuggle', scene: { width: 10, height: 10, background: '#101418', elements: [{ type: 'path', d: 'M0 0', stroke: '#e4572e', 'stroke-width': 2 }] } },
  { name: 'valid', scene: { width: 10, height: 10, background: '#101418', elements: [{ type: 'circle', cx: 5, cy: 5, r: 3, fill: '#669bbc' }] } },
];
const probeResults = probes.map((p) => {
  container.replaceChildren();
  const res = renderSceneDom(container, p.scene, doc);
  return {
    probe: p.name,
    outcome: res.ok ? 'accepted' : 'refused:' + res.error.code,
    containerTouched: container.childNodes.length > 0,
    serialised: res.ok ? serializeNode(res.root) : null,
  };
});
write('safe-dom-serialised.json', JSON.stringify({ probes: probeResults }, null, 2) + '\n');

console.log('all artifacts byte-stable (no clock, no randomness in this generator).');
