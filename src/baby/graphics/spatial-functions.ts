import {
  type PureFnContract,
  typeRecord,
  typeList,
  TYPE_NUM,
} from "../../core/types.js";
import {
  qr,
  solve,
  nullSpace,
  dot,
  multiply,
  check,
  type V,
} from "../maths/spatial.js";
import { factorSquare } from "../maths/euclidean.js";
import { camera, clipBall } from "./spatial.js";
import { cross3 } from "../maths/vecmat.js";
const vector = typeList(TYPE_NUM),
  matrix = typeList(vector);
const num = (name: string) => ({ name, type: TYPE_NUM });
const vec = (name: string) => ({ name, type: vector });
const mat = (name: string) => ({ name, type: matrix });
const base = { library: "std.print", version: "1" };
const rows = (a: readonly V[]) =>
  Object.freeze(a.map((r) => Object.freeze([...r])));
function small(a: readonly V[]) {
  check(
    a.length > 0 &&
      a.length <= 12 &&
      a.every((r) => r.length > 0 && r.length <= 12),
  );
  return a;
}
export const spatialFunctions: PureFnContract[] = [
  {
    ...base,
    name: "print.project3",
    summary:
      "Project xyz. Yaw and tilt in degrees. Focal zero selects orthographic projection.",
    params: [
      vec("xyz"),
      ...["yaw", "tilt", "zoom", "focal", "cx", "cy"].map(num),
    ],
    returnType: typeRecord({ x: TYPE_NUM, y: TYPE_NUM, depth: TYPE_NUM }),
    impl: ([p, ...args], ctx) => {
      ctx.burnFuel(48);
      ctx.alloc(1);
      const [yaw, tilt, zoom, focal, cx, cy] = args as number[];
      return Object.freeze(
        camera({
          yaw: (yaw! * Math.PI) / 180,
          tilt: (tilt! * Math.PI) / 180,
          zoom,
          focal: focal === 0 ? Infinity : focal,
          cx,
          cy,
        })(p as V),
      );
    },
  },
  {
    ...base,
    name: "print.dot",
    summary: "Euclidean inner product, up to 64 coordinates.",
    params: [vec("a"), vec("b")],
    returnType: TYPE_NUM,
    impl: ([a, b], ctx) => {
      ctx.burnFuel(128);
      return dot(a as V, b as V);
    },
  },
  {
    ...base,
    name: "print.cross",
    summary: "3D cross product.",
    params: [vec("a"), vec("b")],
    returnType: vector,
    impl: ([a, b], ctx) => {
      ctx.burnFuel(24);
      ctx.alloc(1);
      return cross3(a as V, b as V);
    },
  },
  {
    ...base,
    name: "print.clip_ball",
    summary:
      "Clip an infinite line to an origin-centred ball. Empty on a miss.",
    params: [vec("point"), vec("direction"), num("radius")],
    returnType: matrix,
    impl: ([p, d, r], ctx) => {
      ctx.burnFuel(800);
      ctx.alloc(3);
      return rows(clipBall(p as V, d as V, r as number));
    },
  },
  {
    ...base,
    name: "print.qr",
    summary:
      "Thin QR with reorthogonalisation. Q is a list of columns. Up to 12 by 12.",
    params: [mat("a"), num("tolerance")],
    returnType: typeRecord({ q: matrix, r: matrix, rank: TYPE_NUM }),
    impl: ([a, t], ctx) => {
      ctx.burnFuel(16000);
      ctx.alloc(27);
      const { q, r, rank } = qr(small(a as V[]), t as number);
      return Object.freeze({ q: rows(q), r: rows(r), rank });
    },
  },
  {
    ...base,
    name: "print.null_space",
    summary: "Orthonormal right kernel basis. Up to 12 by 12.",
    params: [mat("a"), num("tolerance")],
    returnType: matrix,
    impl: ([a, t], ctx) => {
      ctx.burnFuel(16000);
      ctx.alloc(13);
      return rows(nullSpace(small(a as V[]), t as number));
    },
  },
  {
    ...base,
    name: "print.solve",
    summary: "Full-column-rank least squares with residual. Up to 12 by 12.",
    params: [mat("a"), vec("b"), num("tolerance")],
    returnType: typeRecord({ x: vector, residual: TYPE_NUM }),
    impl: ([a, b, t], ctx) => {
      ctx.burnFuel(18000);
      ctx.alloc(2);
      const { x, residual } = solve(small(a as V[]), b as V, t as number);
      return Object.freeze({ x: Object.freeze(x), residual });
    },
  },
  {
    ...base,
    name: "print.matrix_product",
    summary: "Row-major matrix product. Up to 12 by 12.",
    params: [mat("a"), mat("b")],
    returnType: matrix,
    impl: ([a, b], ctx) => {
      ctx.burnFuel(4000);
      ctx.alloc(13);
      return rows(multiply(small(a as V[]), small(b as V[])));
    },
  },
  {
    ...base,
    name: "print.factor_square",
    summary:
      "Determinant and inverse. Empty inverse at numerical singularity. Up to 12 by 12.",
    params: [mat("a"), num("tolerance")],
    returnType: typeRecord({ determinant: TYPE_NUM, inverse: matrix }),
    impl: ([a, t], ctx) => {
      ctx.burnFuel(12000);
      ctx.alloc(14);
      const { determinant, inverse } = factorSquare(
        small(a as V[]),
        t as number,
      );
      return Object.freeze({ determinant, inverse: rows(inverse ?? []) });
    },
  },
];
