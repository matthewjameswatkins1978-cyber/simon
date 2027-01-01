import { spatialFunctions } from "./spatial-functions.js";
import {
  type PureFnContract,
  typeRecord,
  typeList,
  TYPE_NUM,
} from "../../core/types.js";
import { clebsch } from "../maths/clebsch.js";
import type { V } from "../maths/spatial.js";
const point = typeRecord({ x: TYPE_NUM, y: TYPE_NUM, z: TYPE_NUM });
const segment = typeRecord({ a: point, b: point, f: TYPE_NUM });
const pt = (p: V) => Object.freeze({ x: p[0]!, y: p[1]!, z: p[2]! });
export const artFunctions: PureFnContract[] = [
  ...spatialFunctions,
  {
    name: "print.clebsch_lines",
    library: "std.print",
    version: "1",
    params: [],
    summary:
      "Construct the 27 clipped Clebsch lines in the Club 27 unit ball, with family 0, 1 or 2.",
    returnType: typeList(segment),
    impl: (_, ctx) => {
      ctx.burnFuel(80000);
      ctx.alloc(82);
      return Object.freeze(
        clebsch(false).segments.map(({ a, b, f }) =>
          Object.freeze({ a: pt(a), b: pt(b), f }),
        ),
      );
    },
  },
  {
    name: "print.clebsch_sections",
    library: "std.print",
    version: "1",
    params: [],
    summary:
      "Slice the Clebsch cubic on 21 planes, 111 by 111 samples each. Return 43 unit-ball paths.",
    returnType: typeList(typeList(point)),
    impl: (_, ctx) => {
      ctx.burnFuel(1120000);
      ctx.alloc(732);
      const { curves } = clebsch();
      if (curves.length !== 43) throw Error("Unexpected Clebsch contour count");
      return Object.freeze(curves.map((path) => Object.freeze(path.map(pt))));
    },
  },
];
