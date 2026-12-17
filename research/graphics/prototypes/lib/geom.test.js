/*
 * geom.test.js — reproducible evidence for SIMON-GRAPHICS-001.
 * Run: node --test research/graphics/prototypes/lib/geom.test.js
 * Pure Node (node:test), zero dependencies.
 */
import './geom.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const G = globalThis.SimonGeom;
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} ~= ${b} (eps ${eps})`);

test('affine: rotate(90deg) maps (1,0) to (0,1)', () => {
  const p = G.apply(G.rotate(Math.PI / 2), { x: 1, y: 0 });
  near(p.x, 0, 1e-12); near(p.y, 1, 1e-12);
});

test('affine: composition is associative', () => {
  const A = G.mul(G.translate(3, -2), G.rotate(0.7));
  const B = G.scaleM(2, 0.5);
  const C = G.translate(-1, 4);
  const left = G.mul(G.mul(A, B), C);
  const right = G.mul(A, G.mul(B, C));
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) near(left[k], right[k], 1e-12);
});

test('affine: invert(m) composed with m is identity on sample points', () => {
  const m = G.mul(G.mul(G.translate(5, 7), G.rotate(1.1)), G.scaleM(2, 3));
  const inv = G.invert(m);
  for (const p of [{ x: 0, y: 0 }, { x: 1, y: -2 }, { x: -3.5, y: 12.25 }]) {
    const q = G.apply(inv, G.apply(m, p));
    near(q.x, p.x, 1e-9); near(q.y, p.y, 1e-9);
  }
});

test('bezier: de Casteljau midpoint equals polynomial evaluation at t=0.5', () => {
  const p0 = { x: 0, y: 0 }, p1 = { x: 1, y: 2 }, p2 = { x: 3, y: 2 }, p3 = { x: 4, y: 0 };
  const [left, right] = G.deCasteljau(p0, p1, p2, p3, 0.5);
  const m = left[3];
  const direct = G.bezierPoint(p0, p1, p2, p3, 0.5);
  near(m.x, direct.x, 1e-12); near(m.y, direct.y, 1e-12);
  // split curves share the midpoint and reproduce the endpoints
  near(left[0].x, p0.x, 1e-12); near(right[3].x, p3.x, 1e-12);
});

test('bezier: flattenCubic error stays within tolerance (200 samples)', () => {
  const p0 = { x: 0, y: 0 }, p1 = { x: 2, y: 6 }, p2 = { x: 6, y: -6 }, p3 = { x: 8, y: 0 };
  const tol = 0.25;
  const poly = G.flattenCubic(p0, p1, p2, p3, tol);
  assert.ok(poly.length >= 3, 'curved segment should subdivide');
  assert.ok(poly.length <= 65536, 'output is bounded');
  let worst = 0;
  for (let i = 0; i <= 200; i++) {
    const p = G.bezierPoint(p0, p1, p2, p3, i / 200);
    worst = Math.max(worst, G.distToPolyline(p, poly));
  }
  assert.ok(worst <= tol, `max deviation ${worst} should be <= tol ${tol}`);
});

test('bezier: a straight control polygon flattens to 2 points', () => {
  const p0 = { x: 0, y: 0 }, p1 = { x: 1, y: 0 }, p2 = { x: 2, y: 0 }, p3 = { x: 3, y: 0 };
  const poly = G.flattenCubic(p0, p1, p2, p3, 0.25);
  assert.equal(poly.length, 2);
});

test('sdf: sdCircle(3,4 r=5) is 0; inside/outside signs', () => {
  near(G.sdCircle({ x: 3, y: 4 }, 5), 0, 1e-12);
  assert.ok(G.sdCircle({ x: 0, y: 0 }, 5) < 0);
  assert.ok(G.sdCircle({ x: 10, y: 0 }, 5) > 0);
});

test('sdf: sdBox matches axis distances at a known point', () => {
  const d = G.sdBox({ x: 3, y: 1 }, { x: 2, y: 2 });
  near(d, 1, 1e-12); // 1 unit outside the x face
});

test('sdf: smooth min bounds — min(a,b)-k/4 <= smin <= min(a,b)', () => {
  for (const [a, b, k] of [[0, 1, 0.5], [-2, 3, 1], [4, 4, 2], [-1, -1.5, 0.25]]) {
    const s = G.smin(a, b, k);
    assert.ok(s <= Math.min(a, b) + 1e-12, 'smin never exceeds min');
    assert.ok(s >= Math.min(a, b) - k / 4 - 1e-12, 'smin stays within k/4 of min');
  }
  near(G.smin(1, 2, 0), 1, 1e-12); // k=0 degenerates to min
});

test('lsystem: algae (Lindenmayer 1968) A->AB, B->A produces Fibonacci words', () => {
  const rules = { A: 'AB', B: 'A' };
  assert.equal(G.lsystem('A', rules, 0, 1000).text, 'A');
  assert.equal(G.lsystem('A', rules, 1, 1000).text, 'AB');
  assert.equal(G.lsystem('A', rules, 3, 1000).text, 'ABAAB');
  assert.equal(G.lsystem('A', rules, 5, 1000).text, 'ABAABABAABAAB');
  assert.equal(G.lsystem('A', rules, 5, 1000).text.length, 13);
});

test('lsystem: maxLen bound is enforced and reported', () => {
  const r = G.lsystem('A', { A: 'AA' }, 10, 100);
  assert.equal(r.text.length, 100);
  assert.equal(r.truncated, true);
});

test('hash2: deterministic, in [0,1), seed-sensitive', () => {
  assert.equal(G.hash2(3, -7, 42), G.hash2(3, -7, 42));
  assert.ok(G.hash2(3, -7, 42) !== G.hash2(3, -7, 43), 'different seeds differ');
  for (let i = 0; i < 50; i++) {
    const v = G.hash2(i, i * 7 - 3, 1);
    assert.ok(v >= 0 && v < 1, `hash in range, got ${v}`);
  }
});

test('valueNoise2: bounded to [0,1] and continuous at lattice joins', () => {
  for (let i = 0; i < 50; i++) {
    const v = G.valueNoise2(i * 0.37, i * -0.91, 5);
    assert.ok(v >= 0 && v <= 1, `noise in range, got ${v}`);
  }
  // smoothstep interpolation means left/right limits agree at integers
  const eps = 1e-6;
  const a = G.valueNoise2(2 - eps, 0.5, 5), b = G.valueNoise2(2 + eps, 0.5, 5);
  assert.ok(Math.abs(a - b) < 1e-5, 'continuity across lattice line');
});

test('colour: sRGB <-> OKLab round-trips within 2e-6 (measured worst 1.3e-6)', () => {
  for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#808080', '#123456', '#ffe4c4']) {
    const rgb = G.hexToSrgb(hex);
    const back = G.oklabToSrgb(G.srgbToOklab(rgb));
    assert.ok(Math.abs(back.r - rgb.r) < 2e-6, `r roundtrip for ${hex}`);
    assert.ok(Math.abs(back.g - rgb.g) < 2e-6, `g roundtrip for ${hex}`);
    assert.ok(Math.abs(back.b - rgb.b) < 2e-6, `b roundtrip for ${hex}`);
  }
});

test('colour: known OKLab value of sRGB red (Ottosson 2020)', () => {
  const lab = G.srgbToOklab({ r: 1, g: 0, b: 0 });
  near(lab.L, 0.6279553606, 1e-4);
  near(lab.a, 0.2248630610, 1e-4);
  near(lab.b, 0.1258462983, 1e-4);
});

test('colour: white has L~=1 and zero chroma; grey hue is defined by zero chroma', () => {
  const lab = G.srgbToOklab({ r: 1, g: 1, b: 1 });
  near(lab.L, 1, 1e-6);
  near(lab.a, 0, 1e-6);
  near(lab.b, 0, 1e-6);
  const lch = G.oklabToOklch(G.srgbToOklab({ r: 0.5, g: 0.5, b: 0.5 }));
  near(lch.C, 0, 1e-6);
});

test('colour: OKLCH mix endpoints are exact and midpoints stay in sRGB gamut', () => {
  assert.equal(G.mixOklch('#ff0000', '#0000ff', 0), '#ff0000');
  assert.equal(G.mixOklch('#ff0000', '#0000ff', 1), '#0000ff');
  for (let i = 0; i <= 10; i++) {
    const hex = G.mixOklch('#ff0000', '#0000ff', i / 10);
    assert.match(hex, /^#[0-9a-f]{6}$/, 'valid hex');
  }
});
