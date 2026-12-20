import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU, hash2, valueNoise2, lissajous, harmonicOrbit, maxOrbitClosureError,
  lsystem, turtlePath, jitterPoint, oklchToSrgb, oklchHex, euclid,
  lfsr8Period, lfsr8Sequence, feedbackStep,
} from './lost.js';

test('hash2 is deterministic and in [0,1)', () => {
  const a = hash2(3, 7, 11);
  assert.equal(a, hash2(3, 7, 11));
  assert.ok(a >= 0 && a < 1);
  assert.notEqual(a, hash2(3, 7, 12));
});

test('valueNoise2 is deterministic, bounded and continuous across lattice', () => {
  const n = valueNoise2(2.5, 1.25, 4);
  assert.equal(n, valueNoise2(2.5, 1.25, 4));
  assert.ok(n >= 0 && n <= 1);
  const left = valueNoise2(2.999999, 1.3, 4);
  const right = valueNoise2(3.000001, 1.3, 4);
  assert.ok(Math.abs(left - right) < 1e-5);
});

test('Lissajous with integer frequency ratio closes after 2pi', () => {
  for (const [a, b] of [[1, 2], [3, 2], [5, 4]]) {
    const p0 = lissajous(a, b, 0.7, 0);
    const pT = lissajous(a, b, 0.7, TAU);
    assert.ok(Math.hypot(p0.x - pT.x, p0.y - pT.y) < 1e-12);
  }
});

test('harmonic orbit closes exactly (to float precision) at common period', () => {
  assert.ok(maxOrbitClosureError(7, 1, 0.3) < 1e-12);
  const pts = harmonicOrbit(7, 0.5);
  assert.equal(pts.length, 7);
  assert.ok(Math.abs(pts[0].x - Math.cos(0.5)) < 1e-15);
});

test('L-system rewriting reproduces Fibonacci (algae) words and enforces cap', () => {
  const rules = { A: 'AB', B: 'A' };
  const words = [1, 2, 3, 4, 5].map((n) => lsystem('A', rules, n).string);
  assert.deepEqual(words, ['AB', 'ABA', 'ABAAB', 'ABAABABA', 'ABAABABAABAAB']);
  const capped = lsystem('A', { A: 'AA', B: 'B' }, 12, 64);
  assert.equal(capped.string.length, 64);
  assert.equal(capped.truncated, true);
});

test('turtle path emits segments and balances branches', () => {
  const res = turtlePath('F[+F]F[-F]F', { step: 10, angleDeg: 45, headingDeg: 0 });
  assert.equal(res.segments.length, 5);
  assert.ok(Math.abs(res.end.x - 30) < 1e-9);
  assert.ok(Math.abs(res.end.y) < 1e-9);
});

test('jitter is bounded by amp and deterministic', () => {
  for (let x = 0; x < 20; x++) {
    for (let y = 0; y < 20; y++) {
      const p = jitterPoint(x, y, 3.5, 42);
      assert.ok(Math.abs(p.x - x) <= 3.5 + 1e-12);
      assert.ok(Math.abs(p.y - y) <= 3.5 + 1e-12);
      assert.deepEqual(p, jitterPoint(x, y, 3.5, 42));
    }
  }
});

test('OKLCH converts red to near #ff0000 and clamps into gamut', () => {
  const rgb = oklchToSrgb(0.62796, 0.25768, 29.23);
  assert.ok(rgb.r > 0.98 && rgb.g < 0.05 && rgb.b < 0.05, JSON.stringify(rgb));
  assert.equal(oklchHex(0.62796, 0.25768, 29.23), '#ff0000');
  assert.match(oklchHex(1.5, 0.3, 200), /^#[0-9a-f]{6}$/);
});

test('Euclid rhythm produces hits in steps', () => {
  assert.equal(euclid(3, 8).filter(Boolean).length, 3);
  assert.equal(euclid(0, 8).filter(Boolean).length, 0);
  assert.equal(euclid(8, 8).every(Boolean), true);
});

test('8-bit LFSR has maximal period 255 and depends on seed', () => {
  assert.equal(lfsr8Period(1), 255);
  assert.equal(lfsr8Period(0x5a), 255);
  const seq = lfsr8Sequence(1, 255);
  assert.equal(new Set(seq).size, 255);
  assert.notDeepEqual(seq.slice(0, 8), lfsr8Sequence(2, 8));
});

test('feedback step is linear, bounded under decay<1 and deterministic', () => {
  const w = 24, h = 16;
  let buf = new Float64Array(w * h);
  const impulse = (x, y) => Math.exp(-((x - w / 2) ** 2 + (y - h / 2) ** 2) / 18);
  for (let i = 0; i < 40; i++) buf = feedbackStep(buf, w, h, { impulse });
  let max = 0;
  for (const v of buf) max = Math.max(max, v);
  assert.ok(max < 20, `max=${max}`);
  assert.ok(buf.some((v) => v > 0.1));
  let buf2 = new Float64Array(w * h);
  for (let i = 0; i < 40; i++) buf2 = feedbackStep(buf2, w, h, { impulse });
  assert.deepEqual(Array.from(buf), Array.from(buf2));
});
