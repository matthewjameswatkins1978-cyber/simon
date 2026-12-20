/*
 * generate.mjs — reproducible generator for the eight original visual studies
 * in research/graphics/lost-languages/experiments/evidence/.
 *
 * Run from the repository root:
 *   node research/graphics/lost-languages/experiments/generate.mjs
 *
 * Deterministic: no wall clock, no ambient randomness, no network. Writes SVG,
 * PNG and measurements.json. Zero third-party dependencies (node:zlib only for
 * the study-05 PNG frames).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import zlib from 'node:zlib';
import {
  TAU, hash2, valueNoise2, lissajous, harmonicOrbit, maxOrbitClosureError,
  lsystem, turtlePath, jitterPoint, oklchHex, euclid, lfsr8Sequence,
  lfsr8Period, feedbackStep, clamp,
} from './lib/lost.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'evidence');
mkdirSync(OUT, { recursive: true });

const measure = {};
const write = (name, text) => writeFileSync(join(OUT, name), text);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svgHead = (w, h, bg = '#0e1116') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${bg}"/>`;
const label = (x, y, text, opts = {}) =>
  `<text x="${x}" y="${y}" fill="${opts.fill || '#8b98a8'}" font-family="${opts.mono ? 'ui-monospace,Menlo,Consolas,monospace' : 'Georgia,serif'}" font-size="${opts.size || 14}"${opts.anchor ? ` text-anchor="${opts.anchor}"` : ''}>${esc(text)}</text>`;

/* ============================================================
 * 01 Harmonic Machinery — differential rotation / harmonic orbits
 * ============================================================ */
{
  const W = 1200, H = 800;
  const panels = [
    { t: 0.08, label: 't = 0.08' }, { t: 0.22, label: 't = 0.22' }, { t: 0.40, label: 't = 0.40' },
    { t: 0.61, label: 't = 0.61' }, { t: 0.79, label: 't = 0.79' }, { t: 0.95, label: 't = 0.95' },
  ];
  const cols = 3, rows = 2, pw = 380, ph = 330, ox = 20, oy = 78, gap = 10;
  let s = svgHead(W, H);
  s += label(34, 42, '01 · HARMONIC MACHINERY', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, 'Seven rotors at whole-number frequencies 1..7, joined in order — a pure orbit of the harmonic series.', { size: 13 });
  for (let p = 0; p < panels.length; p++) {
    const cx = ox + (p % cols) * (pw + gap) + pw / 2;
    const cy = oy + Math.floor(p / cols) * (ph + gap) + ph / 2 + 8;
    const R = 128;
    s += `<rect x="${ox + (p % cols) * (pw + gap)}" y="${oy + Math.floor(p / cols) * (ph + gap)}" width="${pw}" height="${ph}" fill="#11161d" stroke="#1d2835"/>`;
    for (let k = 1; k <= 7; k++) {
      const rr = (R * k) / 7;
      s += `<circle cx="${cx}" cy="${cy}" r="${rr.toFixed(2)}" fill="none" stroke="#1c2733" stroke-width="1"/>`;
    }
    const pts = harmonicOrbit(7, panels[p].t);
    const screen = pts.map((pt) => ({ x: cx + pt.x * (R * pt.k) / 7, y: cy + pt.y * (R * pt.k) / 7, k: pt.k }));
    const d = screen.map((q, i) => `${i === 0 ? 'M' : 'L'}${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join(' ') + ' Z';
    s += `<path d="${d}" fill="none" stroke="#d7a84a" stroke-width="1.2" opacity="0.85"/>`;
    for (const q of screen) {
      const hue = 205 + q.k * 18;
      s += `<circle cx="${q.x.toFixed(2)}" cy="${q.y.toFixed(2)}" r="${(2.2 + q.k * 0.55).toFixed(2)}" fill="${oklchHex(0.78, 0.16, hue)}"/>`;
    }
    s += `<circle cx="${cx}" cy="${cy}" r="2.5" fill="#f1e7d0"/>`;
    s += label(ox + (p % cols) * (pw + gap) + 12, oy + Math.floor(p / cols) * (ph + gap) + 22, panels[p].label, { mono: true, size: 12 });
  }
  s += label(34, H - 14, 'x_k(t) = cos(k t + phi_k),  y_k(t) = sin(k t + phi_k),  k = 1..7  ·  period T = 2π / base; closure error < 1e-12', { mono: true, size: 12 });
  s += '</svg>';
  write('01-harmonic-machinery.svg', s);
  measure.study01 = {
    rotors: 7,
    period: TAU,
    maxClosureError: maxOrbitClosureError(7, 1, 0),
    lissajous32ClosureError: (() => { const a = lissajous(3, 2, 0.5, 0), b = lissajous(3, 2, 0.5, TAU); return Math.hypot(a.x - b.x, a.y - b.y); })(),
  };
}

/* ============================================================
 * 02 The Electronic Garden — L-system + bounded organic growth
 * ============================================================ */
{
  const W = 1200, H = 760;
  let s = svgHead(W, H);
  s += label(34, 42, '02 · THE ELECTRONIC GARDEN', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, 'Left: deterministic L-system rewriting (Lindenmayer) interpreted by a turtle. Right: seeded bounded branching growth.', { size: 13 });
  s += `<rect x="20" y="84" width="570" height="620" fill="#0f141a" stroke="#1d2835"/><rect x="610" y="84" width="570" height="620" fill="#0f141a" stroke="#1d2835"/>`;

  // Left: L-system plant, fitted to the panel.
  const plant = lsystem('F', { F: 'FF+[+F-F-F]-[-F+F+F]' }, 3, 8192);
  const tp = turtlePath(plant.string, { step: 1, angleDeg: 22.5, startX: 0, startY: 0, headingDeg: -90 });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const g of tp.segments) {
    minX = Math.min(minX, g.x1, g.x2); maxX = Math.max(maxX, g.x1, g.x2);
    minY = Math.min(minY, g.y1, g.y2); maxY = Math.max(maxY, g.y1, g.y2);
  }
  const pad = 36;
  const sc = Math.min((570 - pad * 2) / (maxX - minX), (620 - pad * 2) / (maxY - minY));
  const px = (x) => 20 + pad + (x - minX) * sc + ((570 - pad * 2) - (maxX - minX) * sc) / 2;
  const py = (y) => 84 + pad + (y - minY) * sc + ((620 - pad * 2) - (maxY - minY) * sc) / 2;
  for (let i = 0; i < tp.segments.length; i++) {
    const g = tp.segments[i];
    const col = oklchHex(0.74, 0.13, 125 + (i % 37) * 0.9);
    s += `<line x1="${px(g.x1).toFixed(2)}" y1="${py(g.y1).toFixed(2)}" x2="${px(g.x2).toFixed(2)}" y2="${py(g.y2).toFixed(2)}" stroke="${col}" stroke-width="${(0.55 + 0.35 * Math.sin(i * 1.7) ** 2).toFixed(2)}" stroke-linecap="round"/>`;
  }
  s += label(36, 724, `axiom F · 1 rule · 3 rewrites · ${tp.segments.length} segments`, { mono: true, size: 12 });

  // Right: bounded seeded growth model (Kawaguchi-inspired branch surplus, original).
  const branches = [{ x: 895, y: 690, a: -Math.PI / 2, len: 122, d: 0 }];
  const segs = [];
  let budget = 900;
  for (let head = 0; head < branches.length && segs.length < budget; head++) {
    const b = branches[head];
    if (b.d > 8 || b.len < 3.2) continue;
    const n = 2 + (hash2(b.d, head, 91) > 0.78 ? 1 : 0);
    for (let j = 0; j < n && segs.length < budget; j++) {
      const r1 = hash2(head * 3 + j, b.d, 17);
      const r2 = hash2(head * 5 + j, b.d, 53);
      const turn = (r1 - 0.5) * 0.95;
      const a2 = b.a + turn + (j - (n - 1) / 2) * 0.42;
      const len2 = b.len * (0.70 + 0.10 * r2);
      const x2 = b.x + Math.cos(a2) * len2;
      const y2 = b.y + Math.sin(a2) * len2;
      segs.push({ x1: b.x, y1: b.y, x2, y2, d: b.d });
      if (x2 > 625 && x2 < 1175 && y2 > 100 && y2 < 700) {
        branches.push({ x: x2, y: y2, a: a2, len: len2, d: b.d + 1 });
      }
    }
  }
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i];
    const w = 0.7 + (6 - g.d) * 0.42;
    const col = oklchHex(0.62 + g.d * 0.035, 0.14, 45 + g.d * 42);
    s += `<line x1="${g.x1.toFixed(2)}" y1="${g.y1.toFixed(2)}" x2="${g.x2.toFixed(2)}" y2="${g.y2.toFixed(2)}" stroke="${col}" stroke-width="${w.toFixed(2)}" stroke-linecap="round"/>`;
    s += `<circle cx="${g.x2.toFixed(2)}" cy="${g.y2.toFixed(2)}" r="${(1.1 + (6 - g.d) * 0.32).toFixed(2)}" fill="${col}" opacity="0.65"/>`;
  }
  s += label(626, 724, `seeded growth model · seed 17 · depth <= 8 · ${segs.length} bounded segments`, { mono: true, size: 12 });
  s += '</svg>';
  write('02-electronic-garden.svg', s);
  measure.study02 = {
    lsystemStringLength: plant.string.length,
    lsystemSegments: tp.segments.length,
    lsystemTruncated: plant.truncated,
    growthSegments: segs.length,
    growthBudget: budget,
  };
}

/* ============================================================
 * 03 Controlled Disorder — bounded stochastic lattice perturbation
 * ============================================================ */
{
  const W = 1200, H = 760;
  let s = svgHead(W, H);
  s += label(34, 42, '03 · CONTROLLED DISORDER', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, 'A grid whose rows pass gradually from exact order into bounded stochastic variation (seeded hash, hard amplitude limit).', { size: 13 });
  s += `<rect x="20" y="84" width="570" height="620" fill="#0f141a" stroke="#1d2835"/><rect x="610" y="84" width="570" height="620" fill="#0f141a" stroke="#1d2835"/>`;
  s += label(36, 116, 'ORDER', { mono: true, size: 12, fill: '#6f8499' });
  s += label(626, 116, 'BOUNDED DISORDER  (row-dependent amplitude)', { mono: true, size: 12, fill: '#6f8499' });

  const cols = 11, rows = 9;
  let maxDisp = 0;
  for (let panel = 0; panel < 2; panel++) {
    const x0 = panel === 0 ? 20 : 610;
    const cellW = 50, cellH = 62;
    const gx = x0 + 25, gy = 140;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const frac = r / (rows - 1);
        const amp = panel === 0 ? 0 : 12 * frac * frac;
        const px = gx + c * cellW + cellW / 2;
        const py = gy + r * cellH + cellH / 2;
        const j = jitterPoint(c, r, amp, 137);
        maxDisp = Math.max(maxDisp, Math.abs(j.dx), Math.abs(j.dy));
        const rot = panel === 0 ? 0 : (hash2(c * 3, r * 7, 137) - 0.5) * 40 * frac;
        const sz = 23 + (panel === 0 ? 0 : (hash2(c, r, 311) - 0.5) * 9 * frac);
        const hue = 200 + c * 9 + r * 2;
        const col = oklchHex(0.64 + frac * 0.12, 0.15, hue);
        const fill = panel === 0 ? '#16212c' : oklchHex(0.34 + 0.18 * (1 - frac), 0.09, hue);
        s += `<g transform="translate(${(px + j.dx).toFixed(2)} ${(py + j.dy).toFixed(2)}) rotate(${rot.toFixed(2)})"><rect x="${(-sz / 2).toFixed(2)}" y="${(-sz / 2).toFixed(2)}" width="${sz.toFixed(2)}" height="${sz.toFixed(2)}" fill="${fill}" stroke="${col}" stroke-width="1.05"/></g>`;
      }
    }
  }
  s += label(36, 724, `seed 137 · max displacement observed ${maxDisp.toFixed(3)} px <= configured 12 px`, { mono: true, size: 12 });
  s += label(626, 724, 'row r: amplitude a(r) = 12 * (r/8)^2, rotation <= 20*(r/8)°, size ±4.5*(r/8) px', { mono: true, size: 12 });
  s += '</svg>';
  write('03-controlled-disorder.svg', s);
  measure.study03 = { grid: [cols, rows], configuredMaxAmp: 12, maxDisplacement: maxDisp };
}

/* ============================================================
 * 04 Chromatic Counterpoint — independent colour & geometry timelines
 * ============================================================ */
{
  const W = 1200, H = 760;
  const frames = 8, fw = 270, fh = 270;
  let s = svgHead(W, H);
  s += label(34, 42, '04 · CHROMATIC COUNTERPOINT', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, 'Geometry turns on a 3-cycle of the shared beat while colour turns on an independent 2-cycle — related, not merged.', { size: 13 });
  for (let i = 0; i < frames; i++) {
    const t = i / frames;
    const fx = 24 + (i % 4) * (fw + 18);
    const fy = 96 + Math.floor(i / 4) * (fh + 38);
    const geoPhase = (3 * t) % 1;
    const colPhase = (2 * t) % 1;
    const bg = oklchHex(0.16 + 0.05 * Math.cos(TAU * colPhase), 0.035, 250 + 60 * Math.sin(TAU * colPhase));
    s += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="${bg}" stroke="#24303d"/>`;
    const cx = fx + fw / 2, cy = fy + fh / 2 - 8;
    const n = 7;
    for (let k = 0; k < 4; k++) {
      const r = 92 - k * 21;
      const rot = TAU * geoPhase * (k % 2 === 0 ? 1 : -0.75) + k * 0.4;
      const pts = [];
      for (let j = 0; j < n; j++) {
        const a = rot + (j / n) * TAU;
        const rr = r * (1 + 0.12 * Math.sin(TAU * (2 * t) + j));
        pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
      }
      const hue = (280 + 140 * colPhase + k * 30 + 360) % 360;
      const stroke = oklchHex(0.72 + 0.06 * Math.sin(TAU * t), 0.15, hue);
      s += `<polygon points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="${(2.1 - k * 0.28).toFixed(2)}" opacity="0.95"/>`;
    }
    s += `<circle cx="${cx}" cy="${cy}" r="${(10 + 8 * Math.sin(TAU * 2 * t) ** 2).toFixed(2)}" fill="${oklchHex(0.72, 0.16, 60 + 140 * colPhase)}"/>`;
    // shared beat ruler + euclid(5,8) hits
    const eh = euclid(5, 8);
    for (let b = 0; b < 8; b++) {
      const bx = fx + 20 + b * ((fw - 40) / 7);
      const on = eh[b];
      s += `<circle cx="${bx.toFixed(2)}" cy="${fy + fh - 18}" r="${on ? 4.2 : 2.2}" fill="${on ? '#f1e7d0' : '#405162'}"/>`;
    }
    s += label(fx + 10, fy + 20, `beat ${i}/8  geo ${geoPhase.toFixed(2)}  col ${colPhase.toFixed(2)}`, { mono: true, size: 11 });
  }
  s += label(24, H - 16, 'shared rational clock (8 beats) · geometry period 3, colour period 2, Euclidean onset ruler (5 of 8) · independent voices, one timebase', { mono: true, size: 12 });
  s += '</svg>';
  write('04-chromatic-counterpoint.svg', s);
  measure.study04 = { frames, geometryCycle: 3, colourCycle: 2, onsetRuler: euclid(5, 8) };
}

/* ============================================================
 * 05 The Persistent Image — raster feedback / accumulation
 * ============================================================ */
{
  // Minimal PNG writer (RGB, filter 0) using node:zlib.
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
    return Buffer.concat([len, td, crc]);
  };
  const encodePng = (w, h, rgb) => {
    const raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) {
      raw[y * (w * 3 + 1)] = 0;
      rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
    ]);
  };

  const W = 200, H = 150;
  let buf = new Float64Array(W * H);
  const frames = [];
  const total = 180;
  for (let f = 1; f <= total; f++) {
    const tt = (f / total) * TAU;
    const p1 = lissajous(3, 2, 0.4, tt);
    const p2 = lissajous(2, 5, 1.1, tt + 0.8);
    const x1 = W / 2 + p1.x * W * 0.28, y1 = H / 2 + p1.y * H * 0.28;
    const x2 = W / 2 + p2.x * W * 0.22, y2 = H / 2 + p2.y * H * 0.24;
    buf = feedbackStep(buf, W, H, {
      angle: 0.035, scale: 0.966, dx: 0.35, dy: 0.18, decay: 0.952,
      impulse: (x, y) => {
        const d1 = (x - x1) ** 2 + (y - y1) ** 2;
        const d2 = (x - x2) ** 2 + (y - y2) ** 2;
        return 0.85 * Math.exp(-d1 / 5.5) + 0.5 * Math.exp(-d2 / 9);
      },
    });
    if (f === 45 || f === 100 || f === 180) frames.push({ f, copy: Float64Array.from(buf) });
  }
  let maxV = 0, minV = Infinity, sum = 0;
  for (const v of buf) { maxV = Math.max(maxV, v); minV = Math.min(minV, v); sum += v; }
  const toRgb = (arr) => {
    const rgb = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      const v = clamp(arr[i] / 1.25, 0, 1);
      const glow = Math.pow(v, 0.72);
      const L = 0.06 + 0.86 * glow;
      const C = 0.19 * glow * (1 - 0.45 * glow);
      const hue = 235 - 190 * glow;
      const hex = oklchHex(L, C, hue).slice(1);
      rgb[i * 3] = parseInt(hex.slice(0, 2), 16);
      rgb[i * 3 + 1] = parseInt(hex.slice(2, 4), 16);
      rgb[i * 3 + 2] = parseInt(hex.slice(4, 6), 16);
    }
    return rgb;
  };
  const pngPaths = [];
  let contact = svgHead(3 * 420 + 40, 420, '#0e1116');
  contact += label(20, 38, '05 · THE PERSISTENT IMAGE', { size: 22, fill: '#f1e7d0' });
  contact += label(20, 60, 'Framebuffer feedback: rotate · scale · decay · add — accumulated light with visual memory.', { size: 13 });
  frames.forEach((fr, i) => {
    const png = encodePng(W, H, toRgb(fr.copy));
    const name = `05-persistent-${String(fr.f).padStart(3, '0')}.png`;
    writeFileSync(join(OUT, name), png);
    pngPaths.push(name);
    const x = 20 + i * 420, y = 90;
    contact += `<image x="${x}" y="${y}" width="300" height="225" href="data:image/png;base64,${png.toString('base64')}" style="image-rendering:pixelated;border:1px solid #24303d"/>`;
    contact += label(x + 4, y + 252, `frame ${fr.f}/${total}`, { mono: true, size: 12 });
  });
  contact += label(20, 404, 'affine feedback: p\' = M p · decay 0.952 · rotation 0.035 rad/frame · scale 0.966 · two Lissajous impulses', { mono: true, size: 12 });
  contact += '</svg>';
  write('05-persistent-image.svg', contact);
  measure.study05 = {
    width: W, height: H, frames: total, decay: 0.952, rotationRad: 0.035, scale: 0.966,
    finalMin: minV, finalMax: maxV, finalMean: sum / (W * H), pngs: pngPaths,
  };
}

/* ============================================================
 * 06 Invisible Choreography — instructions for movement / space
 * ============================================================ */
{
  const W = 1200, H = 760;
  const performers = [
    { id: 'A', ax: 3, bx: 2, r: 0.36, phase: 0.0, euclid: [3, 8], hue: 25 },
    { id: 'B', ax: 2, bx: 3, r: 0.27, phase: 1.1, euclid: [5, 8], hue: 95 },
    { id: 'C', ax: 1, bx: 4, r: 0.18, phase: 2.4, euclid: [2, 5], hue: 175 },
    { id: 'D', ax: 4, bx: 1, r: 0.44, phase: 0.5, euclid: [7, 12], hue: 265 },
  ];
  const beats = 48;
  let s = svgHead(W, H);
  s += label(34, 42, '06 · INVISIBLE CHOREOGRAPHY', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, 'Four performers on one stage, each following a different integer Lissajous ratio — an instruction score for movement and light.', { size: 13 });
  const stageX = 40, stageY = 96, stageW = 700, stageH = 590;
  s += `<rect x="${stageX}" y="${stageY}" width="${stageW}" height="${stageH}" fill="#0f141a" stroke="#1d2835"/>`;
  for (let i = 1; i < 8; i++) s += `<line x1="${stageX + (stageW * i) / 8}" y1="${stageY}" x2="${stageX + (stageW * i) / 8}" y2="${stageY + stageH}" stroke="#17212c"/>`;
  for (let i = 1; i < 6; i++) s += `<line x1="${stageX}" y1="${stageY + (stageH * i) / 6}" x2="${stageX + stageW}" y2="${stageY + (stageH * i) / 6}" stroke="#17212c"/>`;
  const cx = stageX + stageW / 2, cy = stageY + stageH / 2;
  const score = { title: 'Invisible Choreography 06', stage: { width: stageW, height: stageH, origin: 'centre' }, beats, performers: [] };
  for (const p of performers) {
    const pathPts = [];
    for (let i = 0; i <= 240; i++) {
      const t = (i / 240) * TAU;
      const x = cx + Math.sin(p.ax * t + p.phase) * stageW * 0.5 * p.r;
      const y = cy + Math.sin(p.bx * t) * stageH * 0.5 * p.r;
      pathPts.push([x, y]);
    }
    const d = pathPts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const col = oklchHex(0.75, 0.15, p.hue);
    s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.5" opacity="0.78"/>`;
    const hits = euclid(p.euclid[0], p.euclid[1]);
    for (let b = 0; b < beats; b++) {
      const hit = hits[b % hits.length];
      if (!hit) continue;
      const t = (b / beats) * TAU;
      const x = cx + Math.sin(p.ax * t + p.phase) * stageW * 0.5 * p.r;
      const y = cy + Math.sin(p.bx * t) * stageH * 0.5 * p.r;
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${2.5 + p.hue / 120}" fill="${col}" opacity="0.95"/>`;
    }
    const startT = 0;
    const sx = cx + Math.sin(p.phase) * stageW * 0.5 * p.r;
    const sy = cy;
    s += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7" fill="none" stroke="${col}" stroke-width="1.5"/>`;
    s += label(sx + 10, sy - 8, p.id, { fill: col, mono: true, size: 13 });
    const samples = [];
    for (let b = 0; b <= 8; b++) {
      const t = ((b * beats) / 8 / beats) * TAU;
      samples.push({
        beat: (b * beats) / 8,
        x: +(Math.sin(p.ax * t + p.phase) * 0.5 * p.r).toFixed(4),
        y: +(Math.sin(p.bx * t) * 0.5 * p.r).toFixed(4),
        active: hits[(b * beats / 8) % hits.length],
      });
    }
    score.performers.push({
      id: p.id, motion: { x: `sin(${p.ax} t + ${p.phase}) * 0.5 * ${p.r}`, y: `sin(${p.bx} t) * 0.5 * ${p.r}` },
      euclid: { hits: p.euclid[0], steps: p.euclid[1] }, colour: col, samples,
    });
  }
  // Timeline strip
  const tx = 770, tw = 390;
  s += `<rect x="${tx}" y="96" width="${tw}" height="590" fill="#0f141a" stroke="#1d2835"/>`;
  s += label(tx + 16, 122, 'ONSET INSTRUCTIONS (48 beats)', { mono: true, size: 12, fill: '#6f8499' });
  performers.forEach((p, idx) => {
    const y = 160 + idx * 122;
    const col = oklchHex(0.75, 0.15, p.hue);
    s += label(tx + 16, y - 10, `${p.id} · ${p.ax}:${p.bx} Lissajous · Euclid ${p.euclid[0]}/${p.euclid[1]}`, { mono: true, size: 11, fill: col });
    const hits = euclid(p.euclid[0], p.euclid[1]);
    for (let b = 0; b < beats; b++) {
      const on = hits[b % hits.length];
      const bx = tx + 16 + (b / (beats - 1)) * (tw - 32);
      s += `<rect x="${bx.toFixed(1)}" y="${y + 4}" width="4.5" height="${on ? 34 : 10}" fill="${on ? col : '#233140'}" opacity="${on ? 0.95 : 0.7}"/>`;
    }
    const sx = tx + 16;
    const sy = y + 66;
    for (let seg = 0; seg < 16; seg++) {
      const x = sx + (seg / 15) * (tw - 32);
      const yv = Math.sin((seg / 15) * TAU * p.bx);
      s += `<circle cx="${x.toFixed(1)}" cy="${(sy - yv * 16).toFixed(1)}" r="1.8" fill="${col}" opacity="0.75"/>`;
    }
  });
  s += label(40, H - 16, 'Coordinates relative to stage centre; sample JSON for physical movement / lighting available beside this SVG.', { mono: true, size: 12 });
  s += '</svg>';
  write('06-invisible-choreography.svg', s);
  write('06-choreography.json', JSON.stringify(score, null, 2));
  measure.study06 = { performers: performers.length, beats, euclidRulers: performers.map((p) => p.euclid) };
}

/* ============================================================
 * 07 Painted Mathematics — hybrid painted surface + exact geometry
 * ============================================================ */
{
  const W = 1200, H = 800;
  let s = svgHead(W, H, '#17130f');
  s += `<defs><radialGradient id="glow" cx="42%" cy="44%" r="72%"><stop offset="0%" stop-color="#4a3a28" stop-opacity="0.55"/><stop offset="100%" stop-color="#17130f" stop-opacity="0"/></radialGradient></defs>`;
  s += `<rect width="${W}" height="${H}" fill="url(#glow)"/>`;
  // Painted wash: deterministic layered translucent pigment strokes (value-noise driven).
  let strokeCount = 0;
  for (let i = 0; i < 900; i++) {
    const u = hash2(i, 1, 501), v = hash2(i, 2, 501), w = hash2(i, 3, 501);
    const x = 90 + u * (W - 180), y = 120 + v * (H - 220);
    const len = 40 + w * 170;
    const ang = valueNoise2(x * 0.004, y * 0.004, 77) * Math.PI * 2 + (hash2(i, 4, 501) - 0.5) * 0.7;
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    const layerMix = valueNoise2(x * 0.005, y * 0.005, 12);
    const hue = 32 + layerMix * 80 + (hash2(i, 5, 501) - 0.5) * 28;
    const col = oklchHex(0.42 + 0.34 * hash2(i, 6, 501), 0.10 + 0.08 * layerMix, hue);
    const sw = 5 + 20 * hash2(i, 7, 501);
    s += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" opacity="${(0.045 + 0.09 * hash2(i, 8, 501)).toFixed(3)}"/>`;
    strokeCount++;
  }
  // Paper fibre flecks.
  for (let i = 0; i < 1400; i++) {
    const x = hash2(i, 11, 733) * W, y = hash2(i, 12, 733) * H;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.5 + hash2(i, 13, 733) * 1.4).toFixed(2)}" fill="#f0e2c8" opacity="${(0.05 + 0.2 * hash2(i, 14, 733)).toFixed(3)}"/>`;
  }
  // Exact procedural geometry: guilloche/epitrochoid rosette + plotter rays.
  const cx = W * 0.5, cy = H * 0.5 + 8;
  const R = 238, r = 58, d = 120;
  for (let layer = 0; layer < 4; layer++) {
    const scale = 1 - layer * 0.13;
    const pts = [];
    const steps = 720;
    const kR = (260 * scale);
    const kr = (86 * scale);
    const kd = (44 + layer * 26) * scale;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * TAU;
      const x = cx + (kR - kr) * Math.cos(t) + kd * Math.cos(((kR - kr) / kr) * t);
      const y = cy + (kR - kr) * Math.sin(t) + kd * Math.sin(((kR - kr) / kr) * t);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const col = oklchHex(0.82 - layer * 0.06, 0.12, 190 + layer * 34);
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="${(1.9 - layer * 0.3).toFixed(2)}" opacity="${(0.72 - layer * 0.1).toFixed(2)}"/>`;
  }
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU + 0.02;
    const r1 = 40 + (i % 5) * 22;
    const r2 = 300 + 24 * Math.sin(i * 1.7);
    s += `<line x1="${(cx + Math.cos(a) * r1).toFixed(1)}" y1="${(cy + Math.sin(a) * r1).toFixed(1)}" x2="${(cx + Math.cos(a) * r2).toFixed(1)}" y2="${(cy + Math.sin(a) * r2).toFixed(1)}" stroke="#f4ead5" stroke-width="0.55" opacity="0.3"/>`;
  }
  // SDF-like contour rings over the painted ground.
  for (let k = 1; k <= 5; k++) {
    const rr = 70 + k * 34;
    s += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="${oklchHex(0.78, 0.14, 45 + k * 22)}" stroke-width="1.1" stroke-dasharray="${4 + k} ${7 + k * 2}" opacity="0.55"/>`;
  }
  s += label(34, 42, '07 · PAINTED MATHEMATICS', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, `${strokeCount} seeded translucent pigment strokes + paper fibre under exact epitrochoid geometry and plotter rays.`, { size: 13, fill: '#c9b99e' });
  s += label(34, H - 16, 'painted ground: deterministic value-noise strokes · geometry: exact parametric epitrochoid (four nested layers) + 72 rays', { mono: true, size: 12, fill: '#b9a88d' });
  s += '</svg>';
  write('07-painted-mathematics.svg', s);
  measure.study07 = { pigmentStrokes: strokeCount, paperFlecks: 1400, epitrochoidLayers: 4, rays: 72 };
}

/* ============================================================
 * 08 Galois Counterpoint — shared finite-field structure (Bonačić-inspired)
 * ============================================================ */
{
  const W = 1200, H = 800;
  const seq = lfsr8Sequence(1, 255);
  const period = lfsr8Period(1);
  let s = svgHead(W, H);
  s += label(34, 42, '08 · GALOIS COUNTERPOINT', { size: 24, fill: '#f1e7d0' });
  s += label(34, 64, 'One maximal-length 8-bit LFSR (x^8+x^6+x^5+x^4+1, period 255) drives both an image lattice and a note sequence.', { size: 13 });
  // Left panel: 255 states as 15 rows x 17 columns of 8-bit columns.
  const px0 = 30, py0 = 100, cellW = 32, cellH = 32;
  s += `<rect x="20" y="84" width="580" height="640" fill="#0f141a" stroke="#1d2835"/>`;
  for (let i = 0; i < 255; i++) {
    const col = i % 17, row = Math.floor(i / 17);
    const state = seq[i];
    const x = px0 + col * cellW, y = py0 + row * cellH;
    for (let bit = 0; bit < 8; bit++) {
      const on = (state >> bit) & 1;
      if (on) {
        const hue = 190 + bit * 18 + row * 2;
        s += `<rect x="${x + bit * 3.5}" y="${y}" width="3" height="26" fill="${oklchHex(0.72, 0.14, hue)}" opacity="0.92"/>`;
      }
    }
  }
  s += label(30, 714, `state #1..255 laid out 17 x 15 · 8 bits shown as vertical columns`, { mono: true, size: 12 });
  // Right panel: first 48 states interpreted as notes on a pentatonic set, with Euclid(5,8) rhythm.
  s += `<rect x="620" y="84" width="560" height="640" fill="#0f141a" stroke="#1d2835"/>`;
  s += label(636, 112, 'SAME STATES → PITCH (state mod 12 → pentatonic) · Euclid(5,8) onset', { mono: true, size: 11, fill: '#6f8499' });
  const pent = [0, 3, 5, 7, 10];
  const rhythm = euclid(5, 8);
  const noteRows = [];
  const notes = [];
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const state = seq[i % seq.length];
    const deg = state % pent.length + Math.floor((state % 24) / 8) * 5;
    const pitch = pent[deg % 5] + 12 * Math.floor(deg / 5);
    const on = rhythm[i % rhythm.length];
    const hue = 200 + ((state >> 4) & 15) * 9;
    const col = oklchHex(0.74, 0.15, hue);
    noteRows.push({ i, state, degree: deg, pitch, onset: on, hue });
    if (on) {
      const x = 648 + i * ((504 / (steps - 1)));
      const y = 620 - (pitch / 34) * 420;
      s += `<rect x="${(x - 3).toFixed(1)}" y="${y.toFixed(1)}" width="8" height="${(12 + (state & 7) * 2).toFixed(1)}" rx="2" fill="${col}" opacity="0.95"/>`;
      notes.push({ step: i, pitch, state, hue });
    }
  }
  for (let p = 0; p < 5; p++) {
    const y = 640 - p * 12 - 220;
    s += `<line x1="636" y1="${y}" x2="1160" y2="${y}" stroke="#17212c" stroke-width="1"/>`;
  }
  s += label(636, 690, `${notes.length} onsets in 48 steps · period ${period} states = 3 x 5 x 17 · state #1..255 all distinct`, { mono: true, size: 12 });
  s += label(636, 712, 'observable law, not random accident: the same bit-stream is the image and the score', { mono: true, size: 12 });
  s += label(30, H - 16, 'Bonačić (1969–71) coupled Galois-field pattern generators to sound oscillators; this is an original bounded study of that shared-structure principle.', { mono: true, size: 12 });
  s += '</svg>';
  write('08-galois-counterpoint.svg', s);
  write('08-galois-counterpoint.json', JSON.stringify({
    polynomial: 'x^8 + x^6 + x^5 + x^4 + 1', tapsHex: '0xB8', seed: 1,
    period, distinctStates: new Set(seq).size, sequence: seq,
    first16States: seq.slice(0, 16), notes,
  }, null, 2));
  measure.study08 = { period, distinctStates: new Set(seq).size, steps, notes: notes.length, firstStates: seq.slice(0, 8) };
}

write('measurements.json', JSON.stringify(measure, null, 2));
console.log('Generated studies:', Object.keys(measure).length);
console.log(JSON.stringify(measure.study01));
console.log(JSON.stringify(measure.study05));
console.log(JSON.stringify(measure.study08));
