/*
 * simon-genuine.test.js — SIMON-GRAPHICS-003 evidence for GENUINE Simon usage.
 *
 * The bundle under ../vendor is the real Simon core + stdlib + exhibit host
 * compiled from src/ at a470c61 (Lucy-verified foundation), extracted via
 * `git archive` (see vendor/PROVENANCE.json). These tests exercise the actual
 * check -> plan -> run pipeline on the byte-exact exhibit program
 * (fixtures/exhibit-cross-media.simon, blob f9ec8808 == a470c61:examples/…).
 *
 * SCOPE LABEL: Simon-P pattern additions (metered rat literals, hold, timed
 * values, …) are NOT in this bundle — they were unimplemented in any committed
 * foundation at commissioning time. Anything pattern-shaped in round3 demos is
 * round2 prototype data (labelled mockup), not Simon-P.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, plan, run, createExhibitHost, ALL_STD_LIBRARIES, describe } from '../vendor/simon-bundle.js';

const SOURCE = readFileSync(new URL('../fixtures/exhibit-cross-media.simon', import.meta.url), 'utf8');
const CONFIG = { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: '12-edo', seed: 42 };

function pipeline(source, config) {
  const host = createExhibitHost();
  const checked = check(source, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  if (checked.status !== 'valid') return { host, checked, planned: null, outcome: null };
  const planned = plan(checked, 'compose', config, null);
  if (!planned.ok) return { host, checked, planned, outcome: null };
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  return { host, checked, planned, outcome };
}

test('genuine simon: bundle exposes the real pipeline surface and provenance', () => {
  for (const fn of [check, plan, run, createExhibitHost, describe]) assert.equal(typeof fn, 'function');
  assert.ok(Array.isArray(ALL_STD_LIBRARIES) && ALL_STD_LIBRARIES.length > 0);
  const bundle = readFileSync(new URL('../vendor/simon-bundle.js', import.meta.url), 'utf8');
  assert.ok(bundle.indexOf('a470c61c83a75af0ee17cce4e0e03974058cca86') !== -1, 'provenance banner pinned to the foundation commit');
});

test('genuine simon: check accepts the exhibit program; plan+run produce cross-media actions', () => {
  const { host, checked, planned, outcome } = pipeline(SOURCE, CONFIG);
  assert.equal(checked.status, 'valid');
  assert.equal(planned.ok, true);
  assert.equal(outcome.status, 'ok');
  assert.ok(host.segments.length > 0, 'turtle segments emitted');
  assert.ok(host.keyframes.length > 0, 'animation keyframes emitted');
  assert.ok(host.keyframes.every((k) => Number.isFinite(k.x) && Number.isFinite(k.y)), 'finite keyframe geometry');
});

test('genuine simon: the run is deterministic (same input, identical output)', () => {
  const a = pipeline(SOURCE, CONFIG);
  const b = pipeline(SOURCE, CONFIG);
  assert.equal(a.host.segments.length, b.host.segments.length);
  assert.equal(a.host.keyframes.length, b.host.keyframes.length);
  assert.equal(a.host.toSvg(), b.host.toSvg(), 'identical SVG bytes across runs');
});

test('genuine simon: config transforms change only the plan input (rotate/reverse)', () => {
  const base = pipeline(SOURCE, CONFIG);
  const rotated = pipeline(SOURCE, { ...CONFIG, rotate_k: 2, reverse_pat: true });
  assert.notEqual(base.host.toSvg(), rotated.host.toSvg(), 'transform reaches the picture');
  assert.equal(base.host.keyframes.length, rotated.host.keyframes.length, 'same action count');
});

test('genuine simon: broken source is refused with diagnostics, zero actions', () => {
  const broken = SOURCE.replace('fn pulse_to_cmd', 'fn pulse_to_cmd(');
  const { host, checked } = pipeline(broken, CONFIG);
  assert.notEqual(checked.status, 'valid');
  assert.ok(Array.isArray(checked.diagnostics) && checked.diagnostics.length > 0, 'diagnostics reported');
  assert.equal(host.segments.length, 0);
  assert.equal(host.keyframes.length, 0);
});

test('genuine simon: invalid config fails the plan boundary cleanly (no side effects)', () => {
  const { checked, planned, outcome } = pipeline(SOURCE, { ...CONFIG, hits: -3 });
  assert.equal(checked.status, 'valid');
  assert.equal(planned.ok, false, 'plan refuses bad config before any execution');
  assert.equal(outcome, null);
  assert.ok(planned.error && planned.error.code, 'structured refusal: ' + JSON.stringify(planned.error));
});

test('genuine simon: describe() yields the compact AI-first surface', () => {
  const host = createExhibitHost();
  const d = describe({ limits: {}, manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  assert.equal(typeof d, 'string');
  assert.ok(d.length > 0 && d.indexOf('->') !== -1, 'capability signatures present');
});
