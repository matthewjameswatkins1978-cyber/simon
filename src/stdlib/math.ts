import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM, typeList, typeRecord } from "../core/types.js";

const TYPE_PHASE_STATE = typeRecord({ x: TYPE_NUM, v: TYPE_NUM });
const TYPE_OSC_STATE = typeRecord({
  x: TYPE_NUM,
  y: TYPE_NUM,
  a: TYPE_NUM,
  b: TYPE_NUM,
  wd: TYPE_NUM,
  gamma: TYPE_NUM,
  r0: TYPE_NUM,
});
const MAX_OSC_ANGLE = 67108864; // 2^26 angle domain policy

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
    {
      name: "math.osc_bake",
      library: "std.math",
      version: "1",
      params: [
        { name: "omega0", type: TYPE_NUM },
        { name: "gamma", type: TYPE_NUM },
        { name: "dt", type: TYPE_NUM },
        { name: "x0", type: TYPE_NUM },
        { name: "v0", type: TYPE_NUM },
      ],
      returnType: TYPE_OSC_STATE,
      summary: "Bake closed-form rotation/spiral step coefficients for x'' = -omega0^2*x - 2*gamma*x' (0 <= gamma < omega0)",
      impl: ([omega0Raw, gammaRaw, dtRaw, x0Raw, v0Raw], ctx) => {
        const omega0 = assertFiniteNum(omega0Raw as number, "math.osc_bake.omega0");
        const gamma = assertFiniteNum(gammaRaw as number, "math.osc_bake.gamma");
        const dt = assertFiniteNum(dtRaw as number, "math.osc_bake.dt");
        const x0 = assertFiniteNum(x0Raw as number, "math.osc_bake.x0");
        const v0 = assertFiniteNum(v0Raw as number, "math.osc_bake.v0");
        if (omega0 <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `math.osc_bake requires omega0 > 0, got ${omega0}`);
        }
        if (gamma < 0 || gamma >= omega0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `math.osc_bake requires 0 <= gamma < omega0, got gamma=${gamma}, omega0=${omega0}`);
        }
        if (dt <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `math.osc_bake requires dt > 0, got ${dt}`);
        }
        if (omega0 * dt > MAX_OSC_ANGLE) {
          throw new DataBoundaryError("ANGLE_OUT_OF_DOMAIN", `math.osc_bake omega0*dt (${omega0 * dt}) exceeds 2^26 domain limit`);
        }
        ctx.burnFuel(2);
        ctx.alloc(1);
        const wd = assertFiniteNum(Math.sqrt(omega0 * omega0 - gamma * gamma), "math.osc_bake.wd");
        const th = assertFiniteNum(wd * dt, "math.osc_bake.th");
        const m = assertFiniteNum(Math.exp(-gamma * dt), "math.osc_bake.m");
        const a = assertFiniteNum(m * Math.cos(th), "math.osc_bake.a");
        const b = assertFiniteNum(m * Math.sin(th), "math.osc_bake.b");
        const y = assertFiniteNum((v0 + gamma * x0) / wd, "math.osc_bake.y");
        const r0 = assertFiniteNum(Math.hypot(x0, y), "math.osc_bake.r0");
        return Object.freeze(Object.assign(Object.create(null), { x: x0, y, a, b, wd, gamma, r0 }));
      },
    },
    {
      name: "math.osc_step",
      library: "std.math",
      version: "1",
      params: [{ name: "state", type: TYPE_OSC_STATE }],
      returnType: TYPE_OSC_STATE,
      summary: "Advance baked oscillator state by one closed-form step without per-step trigonometry",
      impl: ([stRaw], ctx) => {
        const st = stRaw as { x: number; y: number; a: number; b: number; wd: number; gamma: number; r0: number };
        const x = assertFiniteNum(st.x, "math.osc_step.x");
        const y = assertFiniteNum(st.y, "math.osc_step.y");
        const a = assertFiniteNum(st.a, "math.osc_step.a");
        const b = assertFiniteNum(st.b, "math.osc_step.b");
        const wd = assertFiniteNum(st.wd, "math.osc_step.wd");
        const gamma = assertFiniteNum(st.gamma, "math.osc_step.gamma");
        const r0 = assertFiniteNum(st.r0, "math.osc_step.r0");
        if (wd <= 0 || gamma < 0 || r0 < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "math.osc_step received invalid oscillator coefficients");
        }
        ctx.burnFuel(1);
        ctx.alloc(1);
        const nx = assertFiniteNum(a * x + b * y, "math.osc_step.nx");
        const ny = assertFiniteNum(-b * x + a * y, "math.osc_step.ny");
        return Object.freeze(Object.assign(Object.create(null), { x: nx, y: ny, a, b, wd, gamma, r0 }));
      },
    },
    {
      name: "math.osc_velocity",
      library: "std.math",
      version: "1",
      params: [{ name: "state", type: TYPE_OSC_STATE }],
      returnType: TYPE_NUM,
      summary: "Recover instantaneous velocity v = wd * y - gamma * x from baked oscillator state",
      impl: ([stRaw], ctx) => {
        const st = stRaw as { x: number; y: number; wd: number; gamma: number };
        const x = assertFiniteNum(st.x, "math.osc_velocity.x");
        const y = assertFiniteNum(st.y, "math.osc_velocity.y");
        const wd = assertFiniteNum(st.wd, "math.osc_velocity.wd");
        const gamma = assertFiniteNum(st.gamma, "math.osc_velocity.gamma");
        if (wd <= 0 || gamma < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "math.osc_velocity received invalid oscillator coefficients");
        }
        ctx.burnFuel(1);
        return assertFiniteNum(wd * y - gamma * x, "math.osc_velocity");
      },
    },
    {
      name: "math.osc_renorm",
      library: "std.math",
      version: "1",
      params: [{ name: "state", type: TYPE_OSC_STATE }],
      returnType: TYPE_OSC_STATE,
      summary: "Rescale undamped oscillator state (gamma == 0) back toward initial radius r0",
      impl: ([stRaw], ctx) => {
        const st = stRaw as { x: number; y: number; a: number; b: number; wd: number; gamma: number; r0: number };
        const x = assertFiniteNum(st.x, "math.osc_renorm.x");
        const y = assertFiniteNum(st.y, "math.osc_renorm.y");
        const a = assertFiniteNum(st.a, "math.osc_renorm.a");
        const b = assertFiniteNum(st.b, "math.osc_renorm.b");
        const wd = assertFiniteNum(st.wd, "math.osc_renorm.wd");
        const gamma = assertFiniteNum(st.gamma, "math.osc_renorm.gamma");
        const r0 = assertFiniteNum(st.r0, "math.osc_renorm.r0");
        if (gamma !== 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "math.osc_renorm applies only to undamped oscillators (gamma == 0)");
        }
        if (wd <= 0 || r0 < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "math.osc_renorm received invalid oscillator coefficients");
        }
        ctx.burnFuel(2);
        ctx.alloc(1);
        const r = Math.hypot(x, y);
        let nx = x;
        let ny = y;
        if (r0 > 0 && Number.isFinite(r) && r > 0) {
          const sc = r0 / r;
          nx = assertFiniteNum(x * sc, "math.osc_renorm.nx");
          ny = assertFiniteNum(y * sc, "math.osc_renorm.ny");
        }
        return Object.freeze(Object.assign(Object.create(null), { x: nx, y: ny, a, b, wd, gamma, r0 }));
      },
    },
    {
      name: "math.sum_compensated",
      library: "std.math",
      version: "1",
      params: [{ name: "xs", type: typeList(TYPE_NUM) }],
      returnType: TYPE_NUM,
      summary: "Neumaier (1974) compensated summation preserving low-order rounding terms",
      impl: ([xsRaw], ctx) => {
        const xs = xsRaw as readonly number[];
        let s = 0;
        let c = 0;
        for (let i = 0; i < xs.length; i++) {
          ctx.burnFuel(1);
          const v = assertFiniteNum(xs[i]!, "math.sum_compensated.item");
          const t = s + v;
          if (!Number.isFinite(t)) {
            throw new DataBoundaryError("NON_FINITE_NUMBER", "math.sum_compensated overflowed finite range");
          }
          if (Math.abs(s) >= Math.abs(v)) {
            c += (s - t) + v;
          } else {
            c += (v - t) + s;
          }
          s = t;
        }
        return assertFiniteNum(s + c, "math.sum_compensated");
      },
    },
  ],
};
