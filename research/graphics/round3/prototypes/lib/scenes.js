/*
 * scenes.js — SIMON-GRAPHICS-003 scene descriptors for demos/evidence
 * (research prototype, zero dependencies).
 *
 * Scene builders are PURE functions of (pattern data, time) returning Round 2
 * scene descriptors (consumed by SimonTimed.buildSvg / safe-dom). No DOM, no
 * clock, no randomness (seed is a value). `motifScene` is reused from Round 2
 * (imported, not copied); `ribbonScene` is the new second view: the same
 * pattern drawn as a timeline ribbon — one pattern, two independent views of
 * the same exact onsets.
 */
import '../../../round2/prototypes/lib/timed.js';

const R = globalThis.SimonTimed;

export const motifScene = (pattern, seed, tRat) => R.motifScene(pattern, seed, tRat);

/*
 * ribbonScene(pattern, tRatOrNull) -> scene: bars at exact onsets along a
 * timeline, playhead at t (exact rational time enters only as data).
 */
export function ribbonScene(pattern, tRat) {
  const W = 640, H = 160, PAD = 40;
  const total = R.ratToNumber(pattern.total) || 1;
  const usable = W - 2 * PAD;
  const elements = [];
  elements.push({ type: 'line', x1: PAD, y1: H / 2, x2: W - PAD, y2: H / 2, stroke: '#669bbc', 'stroke-width': 2 });
  for (let i = 0; i < pattern.segments.length; i++) {
    const onset = R.ratToNumber(pattern.onsets[i]);
    const span = R.ratToNumber(pattern.segments[i].duration);
    const v = pattern.segments[i].value;
    const h = 16 + (Number.isFinite(v.length) ? v.length : 20) * 1.2;
    const x = PAD + (onset / total) * usable;
    const w = Math.max(2, (span / total) * usable * 0.82);
    const col = R.PALETTE[(i + 2) % R.PALETTE.length];
    elements.push({
      type: 'polyline',
      points: [{ x, y: H / 2 - h }, { x, y: H / 2 + h }],
      stroke: col,
      'stroke-width': w > 12 ? 12 : w,
    });
  }
  if (tRat) {
    const tN = Math.min(R.ratToNumber(tRat), total);
    const x = PAD + (tN / total) * usable;
    elements.push({ type: 'line', x1: x, y1: 12, x2: x, y2: H - 12, stroke: '#ffffff', 'stroke-width': 2 });
    elements.push({ type: 'circle', cx: x, cy: 12, r: 4, fill: '#ffffff' });
  }
  return { width: W, height: H, background: '#101418', elements };
}

/*
 * segmentsScene(segments, tRatOrNull) -> scene for genuine Simon host output:
 * {x1,y1,x2,y2,color,width} segments + keyframe dots, with a playhead.
 * This is how the SIMON-004 exhibit host output reaches the Round 3 renderer.
 */
export function segmentsScene(segments, keyframes, tRat, opts) {
  const size = (opts && opts.size) || 480;
  const half = size / 2;
  const scale = (opts && opts.scale) || (half - 24) / 120;
  const elements = [];
  for (const s of segments) {
    if (typeof s.x1 !== 'number' || !Number.isFinite(s.x1)) continue;
    elements.push({
      type: 'line',
      x1: half + s.x1 * scale, y1: half + s.y1 * scale,
      x2: half + s.x2 * scale, y2: half + s.y2 * scale,
      stroke: typeof s.color === 'string' ? s.color : '#669bbc',
      'stroke-width': typeof s.width === 'number' ? s.width : 2,
    });
  }
  for (const kf of keyframes) {
    elements.push({
      type: 'circle',
      cx: half + kf.x * scale, cy: half + kf.y * scale,
      r: 2.5 * (Number.isFinite(kf.scale) ? kf.scale : 1),
      fill: typeof kf.color === 'string' ? kf.color : '#e4572e',
    });
  }
  return { width: size, height: size, background: '#101418', elements };
}
