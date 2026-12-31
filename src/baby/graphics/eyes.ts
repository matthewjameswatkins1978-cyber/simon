/*
 * Simon Baby Graphics — Artificial Eyes.
 *
 * Gives AI agents useful information about their artwork without reducing
 * visual quality to a single score: geometry (bboxes, overlaps), palette and
 * colour distribution, contrast and text legibility, edge density, negative
 * space, visual weight by quadrant, symmetry and likely focal areas — each
 * reported separately with explicit precision labels, plus warnings and
 * uncertainty notes. Descriptors are observations, not aesthetic mandates.
 *
 * Clean-room MIT; deterministic; bounded (O(n^2) bbox overlaps, n <= 500).
 */
import { DataBoundaryError } from "../../core/data.js";
import { PureFnContract, SimonValue, TYPE_NUM, TYPE_TEXT, typeList } from "../../core/types.js";
import { TYPE_ANALYSIS_METRIC, TYPE_ANALYSIS_REPORT } from "../shared/contracts.js";
import { assertFinite, freezeRec, relativeLuminance } from "./color.js";
import { TYPE_SCENE } from "./element.js";

// Single source of truth: the closed simon.baby.v1 shapes from the shared
// delta (SIMON-BABY-INTEGRATE-001). Structural equality with the previous
// local derivation is pinned by tests.
export const TYPE_METRIC = TYPE_ANALYSIS_METRIC;
export const TYPE_ANALYSIS = TYPE_ANALYSIS_REPORT;

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

interface ElRec {
  shape: string;
  x: number; y: number;
  x1: number; y1: number; x2: number; y2: number;
  cx: number; cy: number; r: number;
  width: number; height: number;
  strokeWidth: number; size: number; opacity: number;
  fill: string; stroke: string; content: string;
  points: ReadonlyArray<{ x: number; y: number }>;
}

interface SceneRec {
  kind: string;
  background: string;
  elements: ReadonlyArray<Record<string, unknown>>;
}

export interface BBox { x1: number; y1: number; x2: number; y2: number }

export function elBox(e: ElRec): BBox {
  if (e.shape === "line") {
    return {
      x1: Math.min(e.x1, e.x2), y1: Math.min(e.y1, e.y2),
      x2: Math.max(e.x1, e.x2), y2: Math.max(e.y1, e.y2),
    };
  }
  if (e.shape === "circle") {
    return { x1: e.cx - e.r, y1: e.cy - e.r, x2: e.cx + e.r, y2: e.cy + e.r };
  }
  if (e.shape === "polygon" || e.shape === "polyline") {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const p of e.points) {
      if (p.x < x1) x1 = p.x;
      if (p.y < y1) y1 = p.y;
      if (p.x > x2) x2 = p.x;
      if (p.y > y2) y2 = p.y;
    }
    return { x1, y1, x2, y2 };
  }
  // rect + text (text: approximated by its baseline box)
  const w = e.shape === "text" ? e.content.length * e.size * 0.55 : e.width;
  const h = e.shape === "text" ? e.size : e.height;
  return { x1: e.x, y1: e.y - (e.shape === "text" ? e.size * 0.8 : 0), x2: e.x + w, y2: e.y + (e.shape === "text" ? e.size * 0.2 : h) };
}

function boxArea(b: BBox): number {
  return Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
}

function intersects(a: BBox, b: BBox): boolean {
  return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
}

function elWeight(e: ElRec): number {
  // geometric visual weight proxy: ink laid down (documented as approximate)
  if (e.shape === "line") {
    return Math.hypot(e.x2 - e.x1, e.y2 - e.y1) * e.strokeWidth * e.opacity;
  }
  if (e.shape === "circle") {
    return Math.PI * e.r * e.r * (e.fill !== "none" ? 1 : 0) * e.opacity + 2 * Math.PI * e.r * e.strokeWidth * (e.stroke !== "none" ? 1 : 0) * e.opacity;
  }
  return boxArea(elBox(e)) * (e.fill !== "none" ? 1 : 0.05) * e.opacity;
}

function contrastOf(fg: string, bg: string): number {
  const la = relativeLuminance(fg), lb = relativeLuminance(bg);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export const EYES_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.analyse_scene",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "subjectId", type: TYPE_TEXT },
    ],
    returnType: TYPE_ANALYSIS,
    summary:
      "Artificial Eyes: bounded structural and visual analysis (bboxes, overlaps, palette, contrast, legibility, edge density, negative space, quadrant weights, symmetry, focal area) as separate labelled metrics — never a single quality score",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as SceneRec;
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.analyse_scene.scene must be a graphic_scene");
      }
      const subjectId = args[1];
      if (typeof subjectId !== "string" || subjectId.length === 0 || subjectId.length > 64) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.analyse_scene.subjectId must be 1..64 chars");
      }
      const els = scene.elements.map((e) => e as unknown as ElRec);
      const n = els.length;

      // scene extent
      let sx1 = Infinity, sy1 = Infinity, sx2 = -Infinity, sy2 = -Infinity;
      for (const e of els) {
        const b = elBox(e);
        if (b.x1 < sx1) sx1 = b.x1;
        if (b.y1 < sy1) sy1 = b.y1;
        if (b.x2 > sx2) sx2 = b.x2;
        if (b.y2 > sy2) sy2 = b.y2;
      }
      const empty = n === 0;
      const sceneW = empty ? 0 : sx2 - sx1;
      const sceneH = empty ? 0 : sy2 - sy1;
      const sceneArea = sceneW * sceneH;

      // palette + contrast + legibility
      const colours = new Set<string>();
      let contrastMin = Infinity;
      let textCount = 0;
      let minTextSize = Infinity;
      let contrastFailures = 0;
      for (const e of els) {
        if (e.fill !== "none" && HEX_RE.test(e.fill)) colours.add(e.fill.toLowerCase());
        if (e.stroke !== "none" && HEX_RE.test(e.stroke)) colours.add(e.stroke.toLowerCase());
        if (e.shape === "text") {
          textCount += 1;
          minTextSize = Math.min(minTextSize, e.size);
          const bg = HEX_RE.test(scene.background) ? scene.background : "#ffffff";
          const c = contrastOf(HEX_RE.test(e.fill) ? e.fill : "#000000", bg);
          contrastMin = Math.min(contrastMin, c);
          // WCAG large text (>= 24px) needs 3:1; body text needs 4.5:1
          const needed = e.size >= 24 ? 3 : 4.5;
          if (c < needed) contrastFailures += 1;
        }
      }

      // coverage, edge density, quadrant weights
      let covered = 0;
      let strokeLen = 0;
      const qWeight = [0, 0, 0, 0]; // Q1 top-left, Q2 top-right, Q3 bottom-left, Q4 bottom-right
      const centroids: Array<{ x: number; y: number; weight: number }> = [];
      const GRID = 32;
      const occupancy = new Uint8Array(GRID * GRID);
      for (const e of els) {
        const b = elBox(e);
        // 32x32 occupancy grid over bboxes: overlaps do not double count
        // (the sleeve front exposed bbox-sum saturation on dense tilings)
        const gx1 = Math.max(0, Math.floor(((b.x1 - sx1) / Math.max(1e-9, sceneW)) * GRID));
        const gx2 = Math.min(GRID - 1, Math.floor(((b.x2 - sx1) / Math.max(1e-9, sceneW)) * GRID));
        const gy1 = Math.max(0, Math.floor(((b.y1 - sy1) / Math.max(1e-9, sceneH)) * GRID));
        const gy2 = Math.min(GRID - 1, Math.floor(((b.y2 - sy1) / Math.max(1e-9, sceneH)) * GRID));
        for (let gy = gy1; gy <= gy2; gy++) {
          for (let gx = gx1; gx <= gx2; gx++) occupancy[gy * GRID + gx] = 1;
        }
        if (e.shape === "line") strokeLen += Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
        const cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2;
        centroids.push({ x: cx, y: cy, weight: elWeight(e) });
        const qx = cx < sx1 + sceneW / 2 ? 0 : 1;
        const qy = cy < sy1 + sceneH / 2 ? 0 : 1;
        qWeight[qy * 2 + qx] = (qWeight[qy * 2 + qx] ?? 0) + elWeight(e);
      }
      let coveredCells = 0;
      for (let i = 0; i < occupancy.length; i++) coveredCells += occupancy[i]!;
      const coverage = empty ? 0 : coveredCells / (GRID * GRID);
      const edgeDensity = empty ? 0 : strokeLen / Math.max(1e-9, sceneArea);
      const totalWeight = (qWeight[0] ?? 0) + (qWeight[1] ?? 0) + (qWeight[2] ?? 0) + (qWeight[3] ?? 0);
      const normQ = qWeight.map((w) => (totalWeight > 0 ? w / totalWeight : 0));
      let focalQuadrant = 1;
      for (let i = 1; i < 4; i++) if (qWeight[i]! > qWeight[focalQuadrant - 1]!) focalQuadrant = i + 1;

      // centroid-mirror symmetry about the vertical axis, over WEIGHT-SIGNIFICANT
      // elements only: regular texture marks mirror-match and drowned the major
      // masses (abstraction-01 read 0.93 on deliberate asymmetry)
      let symmetry = 0;
      if (!empty && sceneW > 0) {
        const maxW = Math.max(...centroids.map((c) => c.weight));
        const significant = centroids.filter((c) => c.weight >= maxW * 0.05 && maxW > 0);
        const pool = significant.length > 0 ? significant : centroids;
        let miss = 0;
        for (const c of pool) {
          const mirrorX = 2 * (sx1 + sceneW / 2) - c.x;
          let best = Infinity;
          for (const d of pool) {
            const dist = Math.hypot(d.x - mirrorX, d.y - c.y);
            if (dist < best) best = dist;
          }
          miss += Math.min(1, best / sceneW);
        }
        symmetry = 1 - miss / pool.length;
      }

      // bbox overlap pairs, plus text-aware obstruction metrics (P5:
      // composition problems must be discoverable, e.g. the quiet-machine
      // footer/body collision was only caught by eye)
      let overlapPairs = 0;
      let textOverlapPairs = 0;
      let textObstructions = 0;
      const boxes = els.map(elBox);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          if (!intersects(boxes[i]!, boxes[j]!)) continue;
          overlapPairs += 1;
          const ti = els[i]!.shape === "text", tj = els[j]!.shape === "text";
          if (ti && tj) textOverlapPairs += 1;
          else if ((ti || tj) && els[ti ? j : i]!.shape !== "line" && els[ti ? j : i]!.opacity > 0.3) {
            // text crossed by a solid non-text form
            textObstructions += 1;
          } else if (ti || tj) {
            // text crossed by stroked linework (rules, body mass)
            textObstructions += 1;
          }
        }
      }

      const m = (name: string, value: number, unit: string, precision: string): SimonValue =>
        freezeRec({ name, value: Number.isFinite(value) ? value : 0, unit, precision }) as unknown as SimonValue;

      const metrics: SimonValue[] = [
        m("elementCount", n, "count", "exact"),
        m("bboxWidth", sceneW, "px", "exact"),
        m("bboxHeight", sceneH, "px", "exact"),
        m("uniqueColours", colours.size, "count", "exact"),
        m("textCount", textCount, "count", "exact"),
        m("minTextSize", textCount > 0 ? minTextSize : 0, "px", "exact"),
        m("contrastMin", textCount > 0 ? Math.round(contrastMin * 100) / 100 : 0, "ratio", "exact"),
        m("contrastFailures", contrastFailures, "count", "exact"),
        m("coverageRatio", Math.round(coverage * 1000) / 1000, "ratio", "approximate"),
        m("negativeSpace", Math.round((1 - coverage) * 1000) / 1000, "ratio", "approximate"),
        m("edgeDensity", Math.round(edgeDensity * 10000) / 10000, "ratio", "approximate"),
        m("overlapPairs", overlapPairs, "count", "exact"),
        m("textOverlapPairs", textOverlapPairs, "count", "approximate"),
        m("textObstructions", textObstructions, "count", "approximate"),
        m("symmetryScore", Math.round(symmetry * 1000) / 1000, "ratio", "approximate"),
        m("weightQ1", Math.round(normQ[0]! * 1000) / 1000, "ratio", "approximate"),
        m("weightQ2", Math.round(normQ[1]! * 1000) / 1000, "ratio", "approximate"),
        m("weightQ3", Math.round(normQ[2]! * 1000) / 1000, "ratio", "approximate"),
        m("weightQ4", Math.round(normQ[3]! * 1000) / 1000, "ratio", "approximate"),
        m("focalQuadrant", focalQuadrant, "index", "estimated"),
      ];

      const descriptors: string[] = [];
      descriptors.push(coverage < 0.25 ? "sparse" : coverage > 0.75 ? "dense" : "mid-density");
      if (textCount > 0) descriptors.push(contrastFailures === 0 ? "text-legible" : "text-contrast-risk");
      if (symmetry > 0.85) descriptors.push("near-symmetric");
      else if (symmetry < 0.4) descriptors.push("asymmetric");
      if (Math.max(...normQ) > 0.45) descriptors.push("weight-concentrated");
      if (empty) descriptors.push("empty-scene");

      const warnings: string[] = [];
      if (textCount > 0 && minTextSize < 12) warnings.push(`smallest text is ${Math.round(minTextSize)}px; below the 12px legibility floor`);
      if (contrastFailures > 0) warnings.push(`${contrastFailures} text element(s) below WCAG AA 4.5:1 against the background`);
      if (overlapPairs > n && n > 0) warnings.push("bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions");
      if (textOverlapPairs > 0) warnings.push(`${textOverlapPairs} text pair(s) collide; move one of them`);
      if (textObstructions > 0) warnings.push(`text is crossed by ${textObstructions} other element(s); check legibility`);

      const uncertainty: string[] = [
        "visual weight is a geometric ink proxy (area x opacity); colour salience is not modelled",
        "coverage comes from a 32x32 occupancy grid over axis-aligned bounding boxes (approximate shapes; overlaps do not double count)",
        "symmetry compares element centroids only (mirror about the vertical axis)",
        "text metrics approximate glyph mass from character count and size",
      ];

      return freezeRec({
        subjectId,
        framework: "graphics",
        kind: "structure",
        metrics: Object.freeze(metrics),
        descriptors: Object.freeze(descriptors),
        warnings: Object.freeze(warnings),
        uncertainty: Object.freeze(uncertainty),
      }) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.clipped_indices",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "canvasWidth", type: TYPE_NUM },
      { name: "canvasHeight", type: TYPE_NUM },
    ],
    returnType: typeList(TYPE_NUM),
    summary:
      "Artificial Eyes clipping check: indices of elements whose bounding box extends beyond the [0..width]x[0..height] export canvas (silent crop detector); empty list when everything is inside",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as SceneRec;
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.clipped_indices.scene must be a graphic_scene");
      }
      const w = assertFinite(args[1], "gfx.clipped_indices.canvasWidth");
      const h = assertFinite(args[2], "gfx.clipped_indices.canvasHeight");
      if (w <= 0 || w > 100000 || h <= 0 || h > 100000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.clipped_indices canvas must be in (0,100000], got ${w}x${h}`);
      }
      const out: number[] = [];
      scene.elements.forEach((elRaw, i) => {
        const b = elBox(elRaw as unknown as ElRec);
        if (b.x1 < -0.5 || b.y1 < -0.5 || b.x2 > w + 0.5 || b.y2 > h + 0.5) out.push(i);
      });
      return Object.freeze(out);
    },
  },
]);
