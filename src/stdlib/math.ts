import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM } from "../core/types.js";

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
  ],
};
