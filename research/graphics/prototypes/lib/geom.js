/*
 * SimonGeom — reference mechanisms for SIMON-GRAPHICS-001 (research lane).
 *
 * Plain script: loadable as a browser <script src="geom.js"> (file:// safe,
 * no module/CORS requirements) and importable from Node as a side-effect ES
 * module (`import './geom.js'` then `globalThis.SimonGeom`).
 *
 * Every function is pure and deterministic. All loops are bounded. Shapes of
 * values mirror what Simon core values can express: records of finite nums,
 * lists, no closures, no ambient randomness (seeds are explicit arguments).
 *
 * Status: EXPERIMENTAL reference implementation, not Simon core.
 */
(function (g) {
  'use strict';

  const G = {};

  /* ---------------- vectors ---------------- */

  G.v = (x, y) => ({ x: x, y: y });
  G.add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  G.sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  G.scale = (a, s) => ({ x: a.x * s, y: a.y * s });
  G.dot = (a, b) => a.x * b.x + a.y * b.y;
  G.len = (a) => Math.sqrt(a.x * a.x + a.y * a.y);
  G.norm = (a) => {
    const l = G.len(a);
    return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
  };

  /* ------------- affine 2x3 matrices -------------
   * Record {a,b,c,d,e,f} maps (x,y) -> (a*x + c*y + e, b*x + d*y + f).
   * The same shape as SVG/CSS matrix(), so serialisation is trivial.
   */

  G.ident = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  G.translate = (tx, ty) => ({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty });
  G.rotate = (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return { a: c, b: s, c: -s, d: c, e: 0, f: 0 };
  };
  G.scaleM = (sx, sy) => ({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });

  /* mul(m, n) = m ∘ n : apply n first, then m. */
  G.mul = (m, n) => ({
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  });

  G.apply = (m, p) => ({
    x: m.a * p.x + m.c * p.y + m.e,
    y: m.b * p.x + m.d * p.y + m.f,
  });

  G.invert = (m) => {
    const det = m.a * m.d - m.b * m.c;
    const ia = m.d / det, ib = -m.b / det, ic = -m.c / det, id = m.a / det;
    return {
      a: ia, b: ib, c: ic, d: id,
      e: -(ia * m.e + ic * m.f),
      f: -(ib * m.e + id * m.f),
    };
  };

  /* ---------------- cubic Bezier ---------------- */

  G.bezierPoint = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    return {
      x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
      y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y,
    };
  };

  /* De Casteljau split at t: returns the two sub-curves as 4-point lists. */
  G.deCasteljau = (p0, p1, p2, p3, t) => {
    const lerp = (a, b) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const a = lerp(p0, p1), b = lerp(p1, p2), c = lerp(p2, p3);
    const d = lerp(a, b), e = lerp(b, c);
    const m = lerp(d, e);
    return [[p0, a, d, m], [m, e, c, p3]];
  };

  /* Adaptive flattening to a polyline, tolerance in user units.
   * Iterative (explicit stack) and bounded: max 2^16 output points. */
  G.flattenCubic = (p0, p1, p2, p3, tol) => {
    const t2 = tol * tol;
    const out = [p0];
    const stack = [[p0, p1, p2, p3, 0]];
    while (stack.length > 0 && out.length < 65536) {
      const cur = stack.pop();
      const [q0, q1, q2, q3, depth] = cur;
      const dx = q3.x - q0.x, dy = q3.y - q0.y;
      const d1 = Math.abs((q1.x - q3.x) * dy - (q1.y - q3.y) * dx);
      const d2 = Math.abs((q2.x - q3.x) * dy - (q2.y - q3.y) * dx);
      const dd = d1 + d2;
      if (depth >= 18 || dd * dd <= t2 * (dx * dx + dy * dy) || (dx === 0 && dy === 0 && dd === 0)) {
        out.push(q3);
      } else {
        const [left, right] = G.deCasteljau(q0, q1, q2, q3, 0.5);
        stack.push(right);
        stack.push(left);
      }
    }
    return out;
  };

  /* Distance from point p to a polyline (for tests / SDF-ish uses). */
  G.distToPolyline = (p, poly) => {
    let best = Infinity;
    for (let i = 0; i + 1 < poly.length; i++) {
      const d = G.distToSegment(p, poly[i], poly[i + 1]);
      if (d < best) best = d;
    }
    return best;
  };

  /* ---------------- signed distance fields ---------------- */

  G.clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  G.clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

  G.sdCircle = (p, r) => G.len(p) - r;

  G.sdBox = (p, half) => {
    const qx = Math.abs(p.x) - half.x;
    const qy = Math.abs(p.y) - half.y;
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0);
  };

  G.distToSegment = (p, a, b) => {
    const pa = G.sub(p, a), ba = G.sub(b, a);
    const bb = G.dot(ba, ba);
    const h = bb === 0 ? 0 : G.clamp(G.dot(pa, ba) / bb, 0, 1);
    return G.len(G.sub(pa, G.scale(ba, h)));
  };

  G.sdSegment = (p, a, b) => G.distToSegment(p, a, b);

  /* Polynomial smooth minimum (Quilez). smin <= min(a,b) always. */
  G.smin = (a, b, k) => {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };
  G.smax = (a, b, k) => -G.smin(-a, -b, k);

  /* Repeat a coordinate with period s, centred on 0: nearest periodic copy. */
  G.repeat1 = (x, s) => x - s * Math.round(x / s);

  /* ---------------- L-systems (parallel rewriting) ---------------- */

  /* rules: { 'A': 'AB', ... } — missing keys map to themselves.
   * maxLen caps the string (deterministic bound, truncation is reported). */
  G.lsystem = (axiom, rules, iters, maxLen) => {
    let s = String(axiom);
    let truncated = false;
    for (let i = 0; i < iters; i++) {
      let next = '';
      for (let j = 0; j < s.length; j++) {
        const ch = s[j];
        next += Object.prototype.hasOwnProperty.call(rules, ch) ? rules[ch] : ch;
        if (next.length >= maxLen) { next = next.slice(0, maxLen); truncated = true; break; }
      }
      s = next;
      if (truncated) break;
    }
    return { text: s, truncated: truncated };
  };

  /* ---------------- deterministic hash / noise ---------------- */

  /* Integer hash -> [0,1). Same inputs always give the same output. */
  G.hash2 = (x, y, seed) => {
    let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h / 4294967296;
  };

  /* Smooth value noise on a unit lattice, output [0,1]. */
  G.valueNoise2 = (x, y, seed) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const n00 = G.hash2(xi, yi, seed), n10 = G.hash2(xi + 1, yi, seed);
    const n01 = G.hash2(xi, yi + 1, seed), n11 = G.hash2(xi + 1, yi + 1, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  /* ---------------- colour: sRGB <-> linear <-> OKLab/OKLCH ----------------
   * Matrices from Bjorn Ottosson, "OKLab" (2020), public domain. */

  G.srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  G.linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

  /* {r,g,b} in 0..1 sRGB -> {L,a,b} OKLab */
  G.srgbToOklab = (rgb) => {
    const r = G.srgbToLinear(rgb.r), gg = G.srgbToLinear(rgb.g), b = G.srgbToLinear(rgb.b);
    const l = 0.4122214708 * r + 0.5363325363 * gg + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * gg + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * gg + 0.6299787005 * b;
    const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
    return {
      L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
      a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
      b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    };
  };

  G.oklabToSrgb = (lab) => {
    const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
    const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
    const s_ = lab.L - 0.0894841775 * lab.a - 1.2914855480 * lab.b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    return {
      r: G.linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      g: G.linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      b: G.linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    };
  };

  G.oklabToOklch = (lab) => {
    const C = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
    let h = Math.atan2(lab.b, lab.a) * 180 / Math.PI;
    if (h < 0) h += 360;
    return { L: lab.L, C: C, h: h };
  };

  G.oklchToOklab = (lch) => ({
    L: lch.L,
    a: lch.C * Math.cos(lch.h * Math.PI / 180),
    b: lch.C * Math.sin(lch.h * Math.PI / 180),
  });

  G.srgbToHex = (rgb) => {
    const q = (v) => {
      const n = Math.round(G.clamp01(v) * 255);
      return (n < 16 ? '0' : '') + n.toString(16);
    };
    return '#' + q(rgb.r) + q(rgb.g) + q(rgb.b);
  };

  G.hexToSrgb = (hex) => {
    const h = hex.replace('#', '');
    return {
      r: parseInt(h.slice(0, 2), 16) / 255,
      g: parseInt(h.slice(2, 4), 16) / 255,
      b: parseInt(h.slice(4, 6), 16) / 255,
    };
  };

  /* Linear interpolation in OKLCH (shortest hue arc), result clamped to sRGB. */
  G.mixOklch = (hexA, hexB, t) => {
    const A = G.oklabToOklch(G.srgbToOklab(G.hexToSrgb(hexA)));
    const B = G.oklabToOklch(G.srgbToOklab(G.hexToSrgb(hexB)));
    let dh = B.h - A.h;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    const M = { L: A.L + (B.L - A.L) * t, C: A.C + (B.C - A.C) * t, h: (A.h + dh * t + 360) % 360 };
    return G.srgbToHex(G.oklabToSrgb(G.oklchToOklab(M)));
  };

  g.SimonGeom = G;
})(typeof globalThis !== 'undefined' ? globalThis : window);
