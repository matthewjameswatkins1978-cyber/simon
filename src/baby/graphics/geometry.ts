/*
 * Simon Baby Graphics — GEOMETRY personality: constructivism, Bauhaus,
 * geometric composition and symmetry.
 *
 * Two curated recipes:
 *   gfx.geometry_bauhaus  — constructivist composition: primary shapes on a
 *                           proportioned grid with deliberate asymmetry and
 *                           diagonal tension (tension param, 0 = calm grid,
 *                           1 = dynamic off-balance).
 *   gfx.geometry_wallpaper — wallpaper-group symmetry motif: an input motif
 *                            polygon tiled under p4m (square, 8 mirrors/rots)
 *                            or p6m (hexagonal, 12) group operations.
 *
 * Pure, deterministic, bounded. Clean-room MIT (wallpaper group operations:
 * classical crystallographic group theory, no code copied).
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
} from "../../core/types.js";
import { assertHex, assertFinite, freezeRec } from "./color.js";
import { hash2, mulberry32, assertSeed, assertCount } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
  freezePts,
} from "./element.js";

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function assertPos(v: unknown, label: string, max: number): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,${max}], got ${n}`);
  }
  return n;
}

interface Pt2 { x: number; y: number }

function rotatePt(p: Pt2, cx: number, cy: number, deg: number): Pt2 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const dx = p.x - cx, dy = p.y - cy;
  return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
}

export const GEOMETRY_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.geometry_bauhaus",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "palette", type: typeList(TYPE_TEXT) },
      { name: "tension", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Bauhaus/constructivist composition: circle, rect, triangle and bars on a thirds-grid with seeded placement; tension in [0,1] pushes elements off-balance along a diagonal",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const width = assertPos(args[0], "gfx.geometry_bauhaus.width", 10000);
      const height = assertPos(args[1], "gfx.geometry_bauhaus.height", 10000);
      const palRaw = args[2];
      if (!Array.isArray(palRaw) || palRaw.length < 2 || palRaw.length > 8) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.geometry_bauhaus.palette must be 2..8 hex colours");
      }
      const palette = palRaw.map((h, i) => assertHex(h, `gfx.geometry_bauhaus.palette[${i}]`));
      const tension = clamp01(assertFinite(args[3], "gfx.geometry_bauhaus.tension"));
      const seed = assertSeed(args[4], "gfx.geometry_bauhaus.seed");

      const rng = mulberry32(seed);
      const elements: unknown[] = [];
      // thirds grid, biased along a diagonal as tension rises
      const thirds = [0.18, 0.5, 0.82];
      const shapeCount = 5 + Math.round(tension * 3);
      for (let i = 0; i < shapeCount; i++) {
        const gx = thirds[Math.floor(hash2(i, 1, seed) * 3)]!;
        const gy = thirds[Math.floor(hash2(i, 2, seed) * 3)]!;
        // diagonal drift for tension
        const drift = tension * 0.16 * ((i % 2 === 0 ? 1 : -1));
        const x = width * clamp01(gx + drift * (gy - 0.5) * 2 + (rng() - 0.5) * 0.04);
        const y = height * clamp01(gy - drift * (gx - 0.5) * 2 + (rng() - 0.5) * 0.04);
        const col = palette[i % palette.length]!;
        const kind = hash2(i, 3, seed);
        const s = Math.min(width, height) * (0.12 + hash2(i, 4, seed) * 0.18);
        if (kind < 0.34) {
          elements.push(mkEl({ shape: "circle", cx: x, cy: y, r: s / 2, fill: col, opacity: 0.92 }));
        } else if (kind < 0.62) {
          elements.push(mkEl({
            shape: "polygon",
            points: freezePts([
              { x, y: y - s / 2 },
              { x: x + s / 2, y: y + s / 2 },
              { x: x - s / 2, y: y + s / 2 },
            ]),
            fill: col, opacity: 0.92,
          }));
        } else {
          elements.push(mkEl({
            shape: "rect", x: x - s / 2, y: y - s / 2, width: s, height: s * (0.5 + hash2(i, 9, seed) * 0.8),
            fill: col, opacity: 0.92,
          }));
        }
      }
      // one strong diagonal bar: constructivist vector of movement
      const barAngle = -20 - tension * 35;
      const br = (barAngle * Math.PI) / 180;
      const bx = width * 0.5, by = height * 0.5;
      elements.push(mkEl({
        shape: "line",
        x1: bx - (Math.cos(br) * width) / 2.4, y1: by - (Math.sin(br) * width) / 2.4,
        x2: bx + (Math.cos(br) * width) / 2.4, y2: by + (Math.sin(br) * width) / 2.4,
        strokeWidth: Math.min(width, height) * 0.02 * (1 + tension),
        stroke: palette[palette.length - 1]!, opacity: 0.85,
      }));
      assertElementCount(elements.length, "gfx.geometry_bauhaus");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.geometry_wallpaper",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "motif", type: typeList(TYPE_PT) },
      { name: "lattice", type: TYPE_TEXT },
      { name: "cellSize", type: TYPE_NUM },
      { name: "reps", type: TYPE_NUM },
      { name: "hex", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Wallpaper symmetry: tile the motif polygon under group p4m (8 square symmetries) or p6m (12 hexagonal); reps in [1,6]; seeded micro-rotation gives hand-set tile character",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const motif = ptsFrom(args[0], "gfx.geometry_wallpaper.motif", 3, 12);
      const lattice = args[1];
      const cellSize = assertPos(args[2], "gfx.geometry_wallpaper.cellSize", 10000);
      const reps = assertCount(args[3], "gfx.geometry_wallpaper.reps", 6);
      const hex = assertHex(args[4], "gfx.geometry_wallpaper.hex");
      const seed = assertSeed(args[5], "gfx.geometry_wallpaper.seed");
      if (lattice !== "p4m" && lattice !== "p6m") {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.geometry_wallpaper.lattice must be 'p4m' or 'p6m', got '${String(lattice)}'`);
      }
      if (reps < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.geometry_wallpaper.reps must be >= 1");
      }

      const elements: unknown[] = [];
      const isP4m = lattice === "p4m";
      const cellCount = reps * reps;
      // motif is expressed relative to cell origin
      const unitMotif: Pt2[] = motif.map((p) => ({ x: p.x, y: p.y }));
      // operations about cell centre: p4m = 4 rotations x mirror; p6m = 6 rotations x mirror
      const rots = isP4m ? [0, 90, 180, 270] : [0, 60, 120, 180, 240, 300];

      for (let gy = 0; gy < reps; gy++) {
        for (let gx = 0; gx < reps; gx++) {
          const cx = isP4m ? gx * cellSize : gx * cellSize + (gy % 2 === 1 ? cellSize / 2 : 0);
          const cy = isP4m ? gy * cellSize : gy * cellSize * 0.866;
          const wobble = (hash2(gx, gy, seed) - 0.5) * 2.4; // hand-set tiles
          for (const rot of rots) {
            for (const mirror of [false, true]) {
              const pts = unitMotif.map((p) => {
                let q = mirror ? { x: -p.x, y: p.y } : p;
                q = rotatePt(q, 0, 0, rot + wobble);
                return { x: cx + q.x, y: cy + q.y };
              });
              elements.push(mkEl({
                shape: "polygon",
                points: freezePts(pts),
                fill: hex,
                opacity: 0.82 + hash2(gx * 31 + gy, rot, seed) * 0.18,
              }));
              if (elements.length > 490) break;
            }
            if (elements.length > 490) break;
          }
          if (elements.length > 490) break;
        }
      }
      assertElementCount(elements.length, "gfx.geometry_wallpaper");
      return mkScene("#f7f3ea", elements);
    },
  },
  {
    name: "gfx.geometry_opart",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "cx", type: TYPE_NUM },
      { name: "cy", type: TYPE_NUM },
      { name: "radius", type: TYPE_NUM },
      { name: "rings", type: TYPE_NUM },
      { name: "warp", type: TYPE_NUM },
      { name: "lobes", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Op-art rings (1960s optical art): nested rings whose radii warp sinusoidally per lobe and per ring - the progressive phase shift vibrates the eye; warp in [0,1], lobes sets the wave count",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const cx = assertFinite(args[0], "gfx.geometry_opart.cx");
      const cy = assertFinite(args[1], "gfx.geometry_opart.cy");
      const radius = assertPos(args[2], "gfx.geometry_opart.radius", 10000);
      const rings = assertCount(args[3], "gfx.geometry_opart.rings", 30);
      const warp = clamp01(assertFinite(args[4], "gfx.geometry_opart.warp"));
      const lobes = assertCount(args[5], "gfx.geometry_opart.lobes", 24);
      const seed = assertSeed(args[6], "gfx.geometry_opart.seed");
      if (rings < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.geometry_opart.rings must be >= 1");
      }
      if (lobes < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.geometry_opart.lobes must be >= 1");
      }
      const elements: unknown[] = [];
      for (let i = 1; i <= rings; i++) {
        const frac = i / rings;
        const points: Array<{ x: number; y: number }> = [];
        const N = 96;
        for (let k = 0; k <= N; k++) {
          const t = (k / N) * Math.PI * 2;
          const wave = Math.sin(lobes * t + i * 0.62 + hash2(i, 3, seed) * 0.8);
          const r = radius * frac * (1 + warp * 0.16 * wave);
          points.push(freezeRec({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r }));
        }
        elements.push(mkEl({
          shape: "polyline", points: Object.freeze(points),
          stroke: "#191410", strokeWidth: 1.3, opacity: 0.88,
        }));
      }
      assertElementCount(elements.length, "gfx.geometry_opart");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.geometry_goldenspiral",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "cx", type: TYPE_NUM },
      { name: "cy", type: TYPE_NUM },
      { name: "size", type: TYPE_NUM },
      { name: "squares", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Golden spiral: the Fibonacci square subdivision with its quarter-circle spiral - the classical mathematical form drawn as construction squares plus the arc through them",
impl: (args: readonly SimonValue[]): SimonValue => {
      const cx = assertFinite(args[0], "gfx.geometry_goldenspiral.cx");
      const cy = assertFinite(args[1], "gfx.geometry_goldenspiral.cy");
      const size = assertPos(args[2], "gfx.geometry_goldenspiral.size", 10000);
      const squares = assertCount(args[3], "gfx.geometry_goldenspiral.squares", 12);
      const seed = assertSeed(args[4], "gfx.geometry_goldenspiral.seed");
      if (squares < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.geometry_goldenspiral.squares must be >= 2");
      }
      // Fibonacci side sequence (bounded), scaled to fit `size`
      const fib = [1, 1];
      while (fib.length < squares + 2) fib.push(fib[fib.length - 1]! + fib[fib.length - 2]!);
      const unit = size / fib[squares + 1]!;
      const elements: unknown[] = [];
      // true golden spiral: logarithmic spiral, r(theta) = a * phi^(2*theta/pi)
      const PHI = 1.618033988749895;
      const turns = Math.min(6, 0.6 + squares * 0.32);
      const r0 = size * 0.055;
      const b = (2 * Math.log(PHI)) / Math.PI;
      const points: Array<{ x: number; y: number }> = [];
      const N = 240;
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * turns * 2 * Math.PI;
        const r = r0 * Math.exp(b * t) * (1 + (hash2(i, 3, seed) - 0.5) * 0.006);
        points.push(freezeRec({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r }));
      }
      elements.push(mkEl({ shape: "polyline", points: Object.freeze(points), stroke: "#7a4a12", strokeWidth: 1.8, opacity: 0.9 }));
      // golden-ratio construction squares anchored at the centre
      let s = r0 * 2.6;
      for (let i = 0; i < squares; i++) {
        elements.push(mkEl({
          shape: "rect", x: cx - s / 2, y: cy - s / 2, width: s, height: s,
          fill: "none", stroke: "#8a7d68", strokeWidth: 0.8, opacity: 0.5,
        }));
        s *= PHI * 0.62;
      }
      assertElementCount(elements.length, "gfx.geometry_goldenspiral");
      return mkScene("#f6f1e7", elements);
    },
  },
]);

