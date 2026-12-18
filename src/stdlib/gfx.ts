import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_BOOL, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../core/types.js";

const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
const TYPE_MAT2D = typeRecord({ a: TYPE_NUM, b: TYPE_NUM, c: TYPE_NUM, d: TYPE_NUM, tx: TYPE_NUM, ty: TYPE_NUM });
const TYPE_SEG = typeRecord({ x1: TYPE_NUM, y1: TYPE_NUM, x2: TYPE_NUM, y2: TYPE_NUM });
const TYPE_CMD = typeRecord({ kind: TYPE_TEXT, val: TYPE_NUM });
const TYPE_EDT_GRID = typeRecord({
  width: TYPE_NUM,
  height: TYPE_NUM,
  dist2: typeList(typeList(TYPE_NUM)),
});

const MAX_BEZIER_COORD = 1e7;
const MIN_BEZIER_TOL = 1e-4;
const MAX_BEZIER_TOL = 1e6;
const EMBEDDED_MAX_BEZIER_SEGMENTS = 2048;
const MAX_BEZIER_DEPTH = 24;
const EMBEDDED_MAX_EDT_CELLS = 16384; // Conservative embedded cap (e.g. 128x128)

function assertBezierPt(pRaw: unknown, label: string): { x: number; y: number } {
  const p = pRaw as { x: number; y: number };
  const x = assertFinite(p.x, `${label}.x`);
  const y = assertFinite(p.y, `${label}.y`);
  if (Math.abs(x) > MAX_BEZIER_COORD || Math.abs(y) > MAX_BEZIER_COORD) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} coordinates exceed ${MAX_BEZIER_COORD}`);
  }
  return { x, y };
}

function distPointToSeg(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function dt1d(f: Float64Array, n: number, out: Float64Array): void {
  const INF = Number.POSITIVE_INFINITY;
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k]!;
      s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]!) {
        k -= 1;
        if (k < 0) {
          k = 0;
          break;
        }
        continue;
      }
      break;
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k += 1;
    const p = v[k]!;
    const dq = q - p;
    out[q] = dq * dq + f[p]!;
  }
}

function assertFinite(v: number, label: string): number {
  if (!Number.isFinite(v)) {
    throw new DataBoundaryError("NON_FINITE_NUMBER", `${label}: non-finite number (${String(v)})`);
  }
  return v === 0 ? 0 : v;
}

const MAX_ANGLE_MAG = 67108864; // 2^26 policy from SIMON-MATH-002

function assertAngle(theta: number, label: string): number {
  const f = assertFinite(theta, label);
  if (Math.abs(f) > MAX_ANGLE_MAG) {
    throw new DataBoundaryError("ANGLE_OUT_OF_DOMAIN", `${label}: |angle| (${Math.abs(f)}) exceeds 2^26 domain limit`);
  }
  return f;
}

function mkPt(x: number, y: number) {
  return Object.freeze(Object.assign(Object.create(null), {
    x: assertFinite(x, "gfx.pt.x"),
    y: assertFinite(y, "gfx.pt.y"),
  }));
}

function mkMat(a: number, b: number, c: number, d: number, tx: number, ty: number) {
  return Object.freeze(Object.assign(Object.create(null), {
    a: assertFinite(a, "gfx.mat.a"),
    b: assertFinite(b, "gfx.mat.b"),
    c: assertFinite(c, "gfx.mat.c"),
    d: assertFinite(d, "gfx.mat.d"),
    tx: assertFinite(tx, "gfx.mat.tx"),
    ty: assertFinite(ty, "gfx.mat.ty"),
  }));
}

export const STD_GFX: PureLibrary = {
  id: "std.gfx",
  version: "1",
  functions: [
    {
      name: "gfx.mat_id",
      library: "std.gfx",
      version: "1",
      params: [],
      returnType: TYPE_MAT2D,
      summary: "2x3 identity affine matrix",
      impl: () => mkMat(1, 0, 0, 1, 0, 0),
    },
    {
      name: "gfx.mat_translate",
      library: "std.gfx",
      version: "1",
      params: [{ name: "tx", type: TYPE_NUM }, { name: "ty", type: TYPE_NUM }],
      returnType: TYPE_MAT2D,
      summary: "2x3 translation matrix",
      impl: ([tx, ty]) => mkMat(1, 0, 0, 1, tx as number, ty as number),
    },
    {
      name: "gfx.mat_scale",
      library: "std.gfx",
      version: "1",
      params: [{ name: "sx", type: TYPE_NUM }, { name: "sy", type: TYPE_NUM }],
      returnType: TYPE_MAT2D,
      summary: "2x3 scale matrix",
      impl: ([sx, sy]) => mkMat(sx as number, 0, 0, sy as number, 0, 0),
    },
    {
      name: "gfx.mat_rotate",
      library: "std.gfx",
      version: "1",
      params: [{ name: "deg", type: TYPE_NUM }],
      returnType: TYPE_MAT2D,
      summary: "2x3 rotation matrix (degrees)",
      impl: ([deg]) => {
        const degChecked = assertAngle(deg as number, "gfx.mat_rotate.deg");
        const rad = assertFinite((degChecked * Math.PI) / 180, "gfx.mat_rotate.rad");
        const c = assertFinite(Math.cos(rad), "gfx.mat_rotate.cos");
        const s = assertFinite(Math.sin(rad), "gfx.mat_rotate.sin");
        return mkMat(c, s, -s, c, 0, 0);
      },
    },
    {
      name: "gfx.mat_mul",
      library: "std.gfx",
      version: "1",
      params: [{ name: "m1", type: TYPE_MAT2D }, { name: "m2", type: TYPE_MAT2D }],
      returnType: TYPE_MAT2D,
      summary: "Compose two 2x3 affine matrices (m1 * m2)",
      impl: ([m1Raw, m2Raw]) => {
        const m1 = m1Raw as { a: number; b: number; c: number; d: number; tx: number; ty: number };
        const m2 = m2Raw as { a: number; b: number; c: number; d: number; tx: number; ty: number };
        return mkMat(
          m1.a * m2.a + m1.c * m2.b,
          m1.b * m2.a + m1.d * m2.b,
          m1.a * m2.c + m1.c * m2.d,
          m1.b * m2.c + m1.d * m2.d,
          m1.a * m2.tx + m1.c * m2.ty + m1.tx,
          m1.b * m2.tx + m1.d * m2.ty + m1.ty
        );
      },
    },
    {
      name: "gfx.mat_inv",
      library: "std.gfx",
      version: "1",
      params: [{ name: "m", type: TYPE_MAT2D }],
      returnType: TYPE_MAT2D,
      summary: "Inverse of 2x3 affine matrix (fails on singular matrix)",
      impl: ([mRaw]) => {
        const m = mRaw as { a: number; b: number; c: number; d: number; tx: number; ty: number };
        const det = assertFinite(m.a * m.d - m.b * m.c, "gfx.mat_inv.det");
        if (Math.abs(det) < 1e-12) {
          throw new DataBoundaryError("SINGULAR_MATRIX", "Cannot invert singular 2x3 matrix");
        }
        const invDet = assertFinite(1 / det, "gfx.mat_inv.invDet");
        const a = m.d * invDet;
        const b = -m.b * invDet;
        const c = -m.c * invDet;
        const d = m.a * invDet;
        return mkMat(a, b, c, d, -(a * m.tx + c * m.ty), -(b * m.tx + d * m.ty));
      },
    },
    {
      name: "gfx.apply_pt",
      library: "std.gfx",
      version: "1",
      params: [{ name: "m", type: TYPE_MAT2D }, { name: "pt", type: TYPE_PT }],
      returnType: TYPE_PT,
      summary: "Transform 2D point by 2x3 affine matrix",
      impl: ([mRaw, ptRaw]) => {
        const m = mRaw as { a: number; b: number; c: number; d: number; tx: number; ty: number };
        const pt = ptRaw as { x: number; y: number };
        return mkPt(m.a * pt.x + m.c * pt.y + m.tx, m.b * pt.x + m.d * pt.y + m.ty);
      },
    },
    {
      name: "gfx.turtle_path",
      library: "std.gfx",
      version: "1",
      params: [{ name: "cmds", type: typeList(TYPE_CMD) }, { name: "m", type: TYPE_MAT2D }],
      returnType: typeList(TYPE_SEG),
      summary: "Pure turtle fold over { kind: \"fwd\"|\"turn\"|\"pen\", val } transformed by matrix m",
      impl: ([cmdsRaw, mRaw], ctx) => {
        const cmds = cmdsRaw as readonly { kind: string; val: number }[];
        const m = mRaw as { a: number; b: number; c: number; d: number; tx: number; ty: number };
        let x = 0, y = 0, heading = 0, pen = true;
        const segs: unknown[] = [];
        for (const cmd of cmds) {
          ctx.burnFuel(1);
          if (cmd.kind === "fwd") {
            const rad = assertFinite((heading * Math.PI) / 180, "gfx.turtle_path.rad");
            const nx = assertFinite(x + cmd.val * Math.cos(rad), "gfx.turtle_path.nx");
            const ny = assertFinite(y + cmd.val * Math.sin(rad), "gfx.turtle_path.ny");
            if (pen) {
              if (segs.length >= ctx.limits.maxListLength) {
                throw new DataBoundaryError("LIST_TOO_LONG", "gfx.turtle_path exceeded maxListLength");
              }
              if (segs.length + 2 > ctx.limits.maxAllocations) {
                throw new DataBoundaryError("ALLOCATION_LIMIT", "gfx.turtle_path exceeded maxAllocations");
              }
              const x1 = assertFinite(m.a * x + m.c * y + m.tx, "gfx.turtle_path.x1");
              const y1 = assertFinite(m.b * x + m.d * y + m.ty, "gfx.turtle_path.y1");
              const x2 = assertFinite(m.a * nx + m.c * ny + m.tx, "gfx.turtle_path.x2");
              const y2 = assertFinite(m.b * nx + m.d * ny + m.ty, "gfx.turtle_path.y2");
              segs.push(Object.freeze(Object.assign(Object.create(null), { x1, y1, x2, y2 })));
            }
            x = nx; y = ny;
          } else if (cmd.kind === "turn") {
            heading = assertFinite((heading + cmd.val) % 360, "gfx.turtle_path.heading");
          } else if (cmd.kind === "pen") {
            pen = cmd.val !== 0;
          } else {
            throw new DataBoundaryError("INVALID_ARGUMENT", `Unknown turtle command kind '${cmd.kind}'`);
          }
        }
        return Object.freeze(segs as import("../core/types.js").SimonValue[]);
      },
    },
    {
      name: "gfx.bezier_pts",
      library: "std.gfx",
      version: "1",
      params: [
        { name: "p0", type: TYPE_PT },
        { name: "p1", type: TYPE_PT },
        { name: "p2", type: TYPE_PT },
        { name: "p3", type: TYPE_PT },
        { name: "steps", type: TYPE_NUM },
      ],
      returnType: typeList(TYPE_PT),
      summary: "Sample cubic Bezier curve via de Casteljau (1 <= steps <= 512)",
      impl: ([p0r, p1r, p2r, p3r, stepsRaw], ctx) => {
        const p0 = p0r as { x: number; y: number };
        const p1 = p1r as { x: number; y: number };
        const p2 = p2r as { x: number; y: number };
        const p3 = p3r as { x: number; y: number };
        const steps = stepsRaw as number;
        if (!Number.isInteger(steps) || steps < 1 || steps > 512) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.bezier_pts steps must be integer in [1, 512], got ${steps}`);
        }
        if (steps + 1 > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", `gfx.bezier_pts output (${steps + 1}) exceeds maxListLength`);
        }
        if (steps + 2 > ctx.limits.maxAllocations) {
          throw new DataBoundaryError("ALLOCATION_LIMIT", `gfx.bezier_pts allocations (${steps + 2}) exceed maxAllocations`);
        }
        const pts: ReturnType<typeof mkPt>[] = [];
        for (let i = 0; i <= steps; i++) {
          ctx.burnFuel(1);
          const t = i / steps;
          const u = 1 - t;
          const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
          const y = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
          pts.push(mkPt(x, y));
        }
        return Object.freeze(pts);
      },
    },
    {
      name: "gfx.hsl_hex",
      library: "std.gfx",
      version: "1",
      params: [{ name: "h", type: TYPE_NUM }, { name: "s", type: TYPE_NUM }, { name: "l", type: TYPE_NUM }],
      returnType: TYPE_TEXT,
      summary: "Convert HSL (h in [0,360), s/l in [0,1]) to #rrggbb hex string",
      impl: ([hRaw, sRaw, lRaw]) => {
        const h = (((hRaw as number) % 360) + 360) % 360;
        const s = Math.min(Math.max(sRaw as number, 0), 1);
        const l = Math.min(Math.max(lRaw as number, 0), 1);
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        const m = l - c / 2;
        const [r1, g1, b1] =
          h < 60 ? [c, x, 0] :
          h < 120 ? [x, c, 0] :
          h < 180 ? [0, c, x] :
          h < 240 ? [0, x, c] :
          h < 300 ? [x, 0, c] : [c, 0, x];
        const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
        return `#${hex(r1)}${hex(g1)}${hex(b1)}`;
      },
    },
    {
      name: "gfx.sd_circle",
      library: "std.gfx",
      version: "1",
      params: [{ name: "px", type: TYPE_NUM }, { name: "py", type: TYPE_NUM }, { name: "r", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "2D signed distance to circle of radius r >= 0 centered at origin",
      impl: ([pxRaw, pyRaw, rRaw]) => {
        const px = assertFinite(pxRaw as number, "gfx.sd_circle.px");
        const py = assertFinite(pyRaw as number, "gfx.sd_circle.py");
        const r = assertFinite(rRaw as number, "gfx.sd_circle.r");
        if (r < 0) throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.sd_circle requires r >= 0, got ${r}`);
        return assertFinite(Math.hypot(px, py) - r, "gfx.sd_circle");
      },
    },
    {
      name: "gfx.sd_box",
      library: "std.gfx",
      version: "1",
      params: [
        { name: "px", type: TYPE_NUM },
        { name: "py", type: TYPE_NUM },
        { name: "hx", type: TYPE_NUM },
        { name: "hy", type: TYPE_NUM },
      ],
      returnType: TYPE_NUM,
      summary: "2D signed distance to axis-aligned box with half-extents (hx, hy) >= 0",
      impl: ([pxRaw, pyRaw, hxRaw, hyRaw]) => {
        const px = assertFinite(pxRaw as number, "gfx.sd_box.px");
        const py = assertFinite(pyRaw as number, "gfx.sd_box.py");
        const hx = assertFinite(hxRaw as number, "gfx.sd_box.hx");
        const hy = assertFinite(hyRaw as number, "gfx.sd_box.hy");
        if (hx < 0 || hy < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.sd_box requires hx >= 0 and hy >= 0, got (${hx}, ${hy})`);
        }
        const dx = Math.abs(px) - hx;
        const dy = Math.abs(py) - hy;
        return assertFinite(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0), "gfx.sd_box");
      },
    },
    {
      name: "gfx.smin",
      library: "std.gfx",
      version: "1",
      params: [{ name: "a", type: TYPE_NUM }, { name: "b", type: TYPE_NUM }, { name: "k", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Polynomial smooth minimum of two signed distances with smoothing k > 0",
      impl: ([aRaw, bRaw, kRaw]) => {
        const a = assertFinite(aRaw as number, "gfx.smin.a");
        const b = assertFinite(bRaw as number, "gfx.smin.b");
        const k = assertFinite(kRaw as number, "gfx.smin.k");
        if (k <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.smin requires k > 0, got ${k}`);
        const h = Math.min(Math.max(0.5 + (0.5 * (b - a)) / k, 0), 1);
        return assertFinite(b * (1 - h) + a * h - k * h * (1 - h), "gfx.smin");
      },
    },
    {
      name: "gfx.bezier_path",
      library: "std.gfx",
      version: "1",
      params: [
        { name: "p0", type: TYPE_PT },
        { name: "p1", type: TYPE_PT },
        { name: "p2", type: TYPE_PT },
        { name: "p3", type: TYPE_PT },
        { name: "tol", type: TYPE_NUM },
      ],
      returnType: typeList(TYPE_PT),
      summary: "Adaptive tolerance-controlled cubic Bezier flattening via strict convex-hull segment bound",
      impl: ([p0r, p1r, p2r, p3r, tolRaw], ctx) => {
        const p0 = assertBezierPt(p0r, "gfx.bezier_path.p0");
        const p1 = assertBezierPt(p1r, "gfx.bezier_path.p1");
        const p2 = assertBezierPt(p2r, "gfx.bezier_path.p2");
        const p3 = assertBezierPt(p3r, "gfx.bezier_path.p3");
        const tol = assertFinite(tolRaw as number, "gfx.bezier_path.tol");
        if (tol < MIN_BEZIER_TOL || tol > MAX_BEZIER_TOL) {
          throw new DataBoundaryError(
            "INVALID_ARGUMENT",
            `gfx.bezier_path tolerance must be in [${MIN_BEZIER_TOL}, ${MAX_BEZIER_TOL}], got ${tol}`
          );
        }
        const maxSegs = Math.min(EMBEDDED_MAX_BEZIER_SEGMENTS, Math.max(1, ctx.limits.maxListLength - 1));
        ctx.alloc(1);
        const pts: ReturnType<typeof mkPt>[] = [mkPt(p0.x, p0.y)];

        const recurse = (
          a: { x: number; y: number },
          b: { x: number; y: number },
          c: { x: number; y: number },
          d: { x: number; y: number },
          depth: number
        ): void => {
          ctx.burnFuel(1);
          const d1 = distPointToSeg(b, a, d);
          const d2 = distPointToSeg(c, a, d);
          const bound = Math.max(d1, d2);
          if (bound <= tol) {
            if (pts.length > maxSegs) {
              throw new DataBoundaryError(
                "SEGMENT_BUDGET",
                `gfx.bezier_path exceeded segment cap (${maxSegs})`
              );
            }
            ctx.alloc(1);
            pts.push(mkPt(d.x, d.y));
            return;
          }
          if (depth >= MAX_BEZIER_DEPTH) {
            throw new DataBoundaryError(
              "SEGMENT_BUDGET",
              `gfx.bezier_path exceeded max subdivision depth (${MAX_BEZIER_DEPTH}) before meeting tolerance ${tol}`
            );
          }
          const q0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const q1 = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
          const q2 = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
          const r0 = { x: (q0.x + q1.x) / 2, y: (q0.y + q1.y) / 2 };
          const r1 = { x: (q1.x + q2.x) / 2, y: (q1.y + q2.y) / 2 };
          const s = { x: (r0.x + r1.x) / 2, y: (r0.y + r1.y) / 2 };
          recurse(a, q0, r0, s, depth + 1);
          recurse(s, r1, q2, d, depth + 1);
        };

        recurse(p0, p1, p2, p3, 0);
        return Object.freeze(pts);
      },
    },
    {
      name: "gfx.edt_mask",
      library: "std.gfx",
      version: "1",
      params: [{ name: "rows", type: typeList(typeList(TYPE_BOOL)) }],
      returnType: TYPE_EDT_GRID,
      summary: "Exact unsigned squared Euclidean distance transform over a bounded 2D boolean seed mask (NOT signed SDF)",
      impl: ([rowsRaw], ctx) => {
        const rows = rowsRaw as readonly (readonly boolean[])[];
        const height = rows.length;
        if (height < 1) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_mask requires at least 1 row");
        }
        const width = rows[0]!.length;
        if (width < 1) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_mask requires at least 1 column");
        }
        if (width > ctx.limits.maxListLength || height > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", "gfx.edt_mask dimensions exceed maxListLength");
        }
        const cells = width * height;
        if (cells > EMBEDDED_MAX_EDT_CELLS) {
          throw new DataBoundaryError(
            "GRID_TOO_LARGE",
            `gfx.edt_mask cell count (${cells}) exceeds embedded cap (${EMBEDDED_MAX_EDT_CELLS}); use host edt-atlas for larger grids`
          );
        }
        for (let y = 0; y < height; y++) {
          if (rows[y]!.length !== width) {
            throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.edt_mask requires rectangular rows (row ${y} length ${rows[y]!.length} != ${width})`);
          }
        }
        ctx.alloc(cells + height + 1);
        ctx.burnFuel(cells);

        const INF = (width + height) * (width + height) + 1;
        const f = new Float64Array(cells);
        let anySeed = false;
        for (let y = 0; y < height; y++) {
          const row = rows[y]!;
          for (let x = 0; x < width; x++) {
            const cell = row[x];
            if (cell === true) {
              anySeed = true;
              f[y * width + x] = 0;
            } else if (cell === false) {
              f[y * width + x] = INF;
            } else {
              throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_mask requires boolean mask cells");
            }
          }
        }
        if (!anySeed) {
          throw new DataBoundaryError("GRID_EMPTY", "gfx.edt_mask requires at least one true seed cell");
        }

        const col = new Float64Array(Math.max(width, height));
        const out = new Float64Array(Math.max(width, height));
        for (let x = 0; x < width; x++) {
          for (let y = 0; y < height; y++) col[y] = f[y * width + x]!;
          dt1d(col, height, out);
          for (let y = 0; y < height; y++) f[y * width + x] = out[y]!;
        }
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) col[x] = f[y * width + x]!;
          dt1d(col, width, out);
          for (let x = 0; x < width; x++) f[y * width + x] = out[x]!;
        }

        const dist2Rows: readonly number[][] = [];
        const mutableRows: (readonly number[])[] = [];
        for (let y = 0; y < height; y++) {
          const row: number[] = [];
          for (let x = 0; x < width; x++) {
            const v = f[y * width + x]!;
            row.push(v === 0 ? 0 : v);
          }
          mutableRows.push(Object.freeze(row));
        }
        void dist2Rows;
        return Object.freeze(
          Object.assign(Object.create(null), {
            width,
            height,
            dist2: Object.freeze(mutableRows),
          })
        );
      },
    },
    {
      name: "gfx.edt_sample",
      library: "std.gfx",
      version: "1",
      params: [
        { name: "grid", type: TYPE_EDT_GRID },
        { name: "x", type: TYPE_NUM },
        { name: "y", type: TYPE_NUM },
      ],
      returnType: TYPE_NUM,
      summary: "Sample exact unsigned squared Euclidean distance at integer (x, y) in an EDT grid",
      impl: ([gridRaw, xRaw, yRaw], ctx) => {
        const g = gridRaw as { width: number; height: number; dist2: readonly (readonly number[])[] };
        const width = g.width;
        const height = g.height;
        const x = xRaw as number;
        const y = yRaw as number;
        if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || g.dist2.length !== height) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_sample received invalid EDT grid");
        }
        if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_sample requires integer coordinates");
        }
        if (x < 0 || x >= width || y < 0 || y >= height) {
          throw new DataBoundaryError("INDEX_OUT_OF_BOUNDS", `gfx.edt_sample (${x}, ${y}) out of bounds for ${width}x${height}`);
        }
        const row = g.dist2[y]!;
        if (row.length !== width) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_sample received non-rectangular EDT grid");
        }
        ctx.burnFuel(1);
        const v = assertFinite(row[x]!, "gfx.edt_sample");
        if (v < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.edt_sample encountered negative distance");
        }
        return v;
      },
    },
  ],
};
