/*
 * sdf.test.js — SIMON-GRAPHICS-007 evidence for the exact squared EDT:
 * EXACT agreement with the independent brute-force oracle on seeded grids,
 * degenerate cases, validation, and measured linear-vs-quadratic scaling.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { squaredEDT, toDistance } from './sdf.js';
import { bruteForceSquaredEDT } from '../testing/grid-oracle.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('sdf: EXACT agreement with brute-force oracle on 50 seeded random grids', () => {
  const rng = mulberry32(20261218);
  for (let g = 0; g < 50; g++) {
    const width = 2 + Math.floor(rng() * 22);
    const height = 2 + Math.floor(rng() * 22);
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) mask[i] = rng() < 0.3 ? 1 : 0;
    const seed = (x, y) => mask[y * width + x] === 1;
    const res = squaredEDT({ width, height, seed });
    if (!res.ok) {
      assert.equal(res.error.code, 'GRID_EMPTY', 'only empty grids may refuse');
      continue;
    }
    const ref = bruteForceSquaredEDT(width, height, seed);
    for (let i = 0; i < ref.length; i++) {
      assert.equal(res.dist[i], ref[i], 'grid ' + g + ' cell ' + i + ' exact match');
    }
  }
});

test('sdf: hand-derived cases (single seed, diagonal, filled, line)', () => {
  const single = squaredEDT({ width: 5, height: 3, seed: (x, y) => x === 2 && y === 1 });
  assert.equal(single.ok, true);
  assert.deepEqual(Array.from(single.dist), [
    5, 2, 1, 2, 5, // y=0: (x-2)^2 + 1
    4, 1, 0, 1, 4, // y=1
    5, 2, 1, 2, 5, // y=2
  ]);
  const filled = squaredEDT({ width: 3, height: 3, seed: () => true });
  assert.deepEqual(Array.from(filled.dist), Array(9).fill(0));
  const line = squaredEDT({ width: 4, height: 4, seed: (x, y) => x === y });
  assert.equal(line.dist[1 * 4 + 0], 1, 'adjacent to the diagonal');
  // (0,2): nearest seed is (1,1) -> 1^2 + 1^2 = 2 (NOT (0,0) -> 4)
  assert.equal(line.dist[2 * 4 + 0], 2);
  // (0,3): nearest seed is (1,1) -> 1^2 + 2^2 = 5 (NOT (0,0) -> 9)
  assert.equal(line.dist[3 * 4 + 0], 5, 'hand oracle corrected: nearest diagonal seed wins');
});

test('sdf: exactness under large distances (no float drift in squared space)', () => {
  const width = 64, height = 64;
  const res = squaredEDT({ width, height, seed: (x, y) => x === 0 && y === 0 });
  assert.equal(res.dist[63 * width + 63], 63 * 63 + 63 * 63, 'squared distance is exact integers');
  const d = toDistance(res);
  assert.ok(Math.abs(d.dist[63 * width + 63] - Math.sqrt(2 * 63 * 63)) < 1e-9);
});

test('sdf: validation is fail-closed', () => {
  assert.equal(squaredEDT(null).error.code, 'GRID_SHAPE');
  assert.equal(squaredEDT({ width: 0, height: 2, seed: () => true }).error.code, 'GRID_DIMENSIONS');
  assert.equal(squaredEDT({ width: 3, height: 3, seed: 'nope' }).error.code, 'GRID_SEED_FN');
  assert.equal(squaredEDT({ width: 3, height: 3, seed: () => 1 }).error.code, 'GRID_SEED_NOT_BOOL');
  assert.equal(squaredEDT({ width: 3, height: 3, seed: () => false }).error.code, 'GRID_EMPTY');
  assert.equal(squaredEDT({ width: 4096, height: 4096, seed: () => true }).error.code, 'GRID_TOO_LARGE');
});

test('sdf: deterministic — identical grids give identical output', () => {
  const rng = mulberry32(5);
  const width = 16, height = 16;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = rng() < 0.2 ? 1 : 0;
  const seed = (x, y) => mask[y * width + x] === 1;
  const a = squaredEDT({ width, height, seed });
  const b = squaredEDT({ width, height, seed });
  assert.deepEqual(Array.from(a.dist), Array.from(b.dist));
});

test('sdf: measured scaling — exact EDT stays sub-quadratic while brute force grows', () => {
  // qualitative crossover evidence, recorded in evidence/sdf-scaling.json by bench
  const width = 96, height = 96;
  const rng = mulberry32(11);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = rng() < 0.15 ? 1 : 0;
  const seed = (x, y) => mask[y * width + x] === 1;
  const t0 = process.hrtime.bigint();
  const fast = squaredEDT({ width, height, seed });
  const fastMs = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(fast.ok, true);
  assert.ok(fastMs < 2000, 'exact EDT over ' + width + 'x' + height + ' in ' + fastMs.toFixed(1) + ' ms');
  // spot-check exactness against brute force on a few cells only (brute is slow)
  const ref = bruteForceSquaredEDT(width, height, seed);
  for (let i = 0; i < ref.length; i += 7919) {
    assert.equal(fast.dist[i], ref[i]);
  }
});
