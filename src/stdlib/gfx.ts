import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_BOOL, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../core/types.js";

const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
const TYPE_MAT2D = typeRecord({ a: TYPE_NUM, b: TYPE_NUM, c: TYPE_NUM, d: TYPE_NUM, tx: TYPE_NUM, ty: TYPE_NUM });
const TYPE_SEG = typeRecord({ x1: TYPE_NUM, y1: TYPE_NUM, x2: TYPE_NUM, y2: TYPE_NUM });
const TYPE_CMD = typeRecord({ kind: TYPE_TEXT, val: TYPE_NUM });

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
  ],
};
void TYPE_BOOL;
