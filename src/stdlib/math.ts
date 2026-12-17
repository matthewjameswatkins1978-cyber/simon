import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM, typeRecord } from "../core/types.js";

const TYPE_PHASE_STATE = typeRecord({ x: TYPE_NUM, v: TYPE_NUM });

function assertFiniteNum(v: number, label: string): number {
  if (!Number.isFinite(v)) {
    throw new DataBoundaryError("NON_FINITE_NUMBER", `${label} produced non-finite result`);
  }
  return v === 0 ? 0 : v;
}

export const STD_MATH: PureLibrary = {
  id: "std.math",
  version: "1",
  functions: [
    {
      name: "math.pi",
      library: "std.math",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Pi constant",
      impl: () => Math.PI,
    },
    {
      name: "math.tau",
      library: "std.math",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Tau constant (2 * pi)",
      impl: () => 2 * Math.PI,
    },
    {
      name: "math.mod",
      library: "std.math",
      version: "1",
      params: [{ name: "x", type: TYPE_NUM }, { name: "m", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Non-negative mathematical modulo for positive integer m",
      impl: ([xRaw, mRaw]) => {
        const x = xRaw as number;
        const m = mRaw as number;
        if (!Number.isSafeInteger(m) || m <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `math.mod requires positive safe integer modulus, got ${m}`);
        }
        const r = ((x % m) + m) % m;
        if (!Number.isFinite(r)) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", "math.mod produced non-finite result");
        }
        return r === 0 ? 0 : r;
      },
    },
    {
      name: "math.lerp",
      library: "std.math",
      version: "1",
      params: [{ name: "a", type: TYPE_NUM }, { name: "b", type: TYPE_NUM }, { name: "t", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Linear interpolation a + (b - a) * t",
      impl: ([a, b, t]) => {
        const res = (a as number) + ((b as number) - (a as number)) * (t as number);
        if (!Number.isFinite(res)) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", "math.lerp produced non-finite result");
        }
        return res === 0 ? 0 : res;
      },
    },
    {
      name: "math.atan2",
      library: "std.math",
      version: "1",
      params: [{ name: "y", type: TYPE_NUM }, { name: "x", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Two-argument arctangent in radians",
      impl: ([y, x]) => {
        const res = Math.atan2(y as number, x as number);
        return res === 0 ? 0 : res;
      },
    },
    {
      name: "math.step_symplectic_euler",
      library: "std.math",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "v", type: TYPE_NUM },
        { name: "a", type: TYPE_NUM },
        { name: "dt", type: TYPE_NUM },
      ],
      returnType: TYPE_PHASE_STATE,
      summary: "One symplectic Euler step: nv = v + a*dt, nx = x + nv*dt",
      impl: ([xRaw, vRaw, aRaw, dtRaw], ctx) => {
        const x = assertFiniteNum(xRaw as number, "math.step_symplectic_euler.x");
        const v = assertFiniteNum(vRaw as number, "math.step_symplectic_euler.v");
        const a = assertFiniteNum(aRaw as number, "math.step_symplectic_euler.a");
        const dt = assertFiniteNum(dtRaw as number, "math.step_symplectic_euler.dt");
        ctx.alloc(1);
        const nv = assertFiniteNum(v + a * dt, "math.step_symplectic_euler.nv");
        const nx = assertFiniteNum(x + nv * dt, "math.step_symplectic_euler.nx");
        return Object.freeze(Object.assign(Object.create(null), { x: nx, v: nv }));
      },
    },
    {
      name: "math.step_verlet_harmonic",
      library: "std.math",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "v", type: TYPE_NUM },
        { name: "k", type: TYPE_NUM },
        { name: "dt", type: TYPE_NUM },
      ],
      returnType: TYPE_PHASE_STATE,
      summary: "One velocity-Verlet step for harmonic oscillator x'' = -k*x",
      impl: ([xRaw, vRaw, kRaw, dtRaw], ctx) => {
        const x = assertFiniteNum(xRaw as number, "math.step_verlet_harmonic.x");
        const v = assertFiniteNum(vRaw as number, "math.step_verlet_harmonic.v");
        const k = assertFiniteNum(kRaw as number, "math.step_verlet_harmonic.k");
        const dt = assertFiniteNum(dtRaw as number, "math.step_verlet_harmonic.dt");
        ctx.alloc(1);
        const a0 = assertFiniteNum(-k * x, "math.step_verlet_harmonic.a0");
        const nx = assertFiniteNum(x + v * dt + 0.5 * a0 * dt * dt, "math.step_verlet_harmonic.nx");
        const a1 = assertFiniteNum(-k * nx, "math.step_verlet_harmonic.a1");
        const nv = assertFiniteNum(v + 0.5 * (a0 + a1) * dt, "math.step_verlet_harmonic.nv");
        return Object.freeze(Object.assign(Object.create(null), { x: nx, v: nv }));
      },
    },
  ],
};
