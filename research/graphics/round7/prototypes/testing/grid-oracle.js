/*
 * grid-oracle.js — TEST SUPPORT: the INDEPENDENT brute-force reference for
 * sdf.js (not a prototype mechanism).
 *
 * Naive O(cells · seeds) minimum over squared distances — the measuring
 * stick. Deliberately dumb and obviously correct.
 */
export function bruteForceSquaredEDT(width, height, seed) {
  const seeds = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (seed(x, y) === true) seeds.push([x, y]);
    }
  }
  const out = new Float64Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let best = Number.POSITIVE_INFINITY;
      for (const [sx, sy] of seeds) {
        const d = (x - sx) * (x - sx) + (y - sy) * (y - sy);
        if (d < best) best = d;
      }
      out[y * width + x] = best;
    }
  }
  return out;
}
