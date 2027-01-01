import test from "node:test";
import assert from "node:assert/strict";
import {
  solve,
  qr,
  transpose,
  multiply,
  nullSpace,
  root,
  adaptive,
  dot,
} from "../src/baby/maths/spatial.js";
import {
  marchingCubes,
  marchingSquares,
  sphere,
} from "../src/baby/maths/implicit.js";
import {
  camera,
  clipPlane,
  clipBall,
  wireframe,
} from "../src/baby/graphics/spatial.js";
import { clipFaceBall, plot, grid } from "../src/baby/graphics/plot.js";
import { clebsch } from "../src/baby/maths/clebsch.js";
test("QR reconstruction, rank deficiency and least squares", () => {
  const a = [
      [1, 2],
      [2, 1],
      [1, 0],
    ],
    { q, r } = qr(a);
  multiply(transpose(q), r).forEach((row, i) =>
    row.forEach((v, j) => assert.ok(Math.abs(v - a[i]![j]!) < 1e-12)),
  );
  assert.ok(solve(a, [5, 4, 1]).residual < 1e-12);
  assert.equal(
    qr([
      [1, 2],
      [2, 4],
    ]).rank,
    1,
  );
  assert.throws(() =>
    solve(
      [
        [1, 2],
        [2, 4],
      ],
      [0, 0],
    ),
  );
  assert.equal(nullSpace([[1, 2, 3]]).length, 2);
  assert.throws(() => qr([[1], [2, 3]]));
});
test("root and adaptive sampling report failures", () => {
  assert.ok(Math.abs(root((x) => x * x - 2, 0, 2).x - Math.SQRT2) < 1e-9);
  assert.throws(() => root((x) => x * x + 1, -1, 1));
  assert.ok(adaptive((t) => [t, t * t], 0, 1).length > 4);
});
test("bounded zero sets", () => {
  const f = sphere([0, 0, 0], 0.73);
  const paths = marchingSquares(f, (x, y) => [2 * x - 1, 2 * y - 1, 0], 32);
  assert.equal(paths.length, 1);
  const mesh = marchingCubes(f, 12);
  assert.ok(mesh.length > 100);
  assert.ok(mesh.flat().every((p) => Math.abs(f(p)) < 0.01));
  assert.throws(() => marchingCubes(f, 49));
});
test("projection, clipping and optional layers", () => {
  assert.equal(camera({ focal: 4 })([1, 0, 2]).x, 2);
  assert.throws(() => camera({ focal: 4 })([1, 0, 4]));
  assert.deepEqual(clipBall([0, 0, 0], [2, 0, 0], 1), [
    [-1, 0, 0],
    [1, 0, 0],
  ]);
  assert.deepEqual(
    clipPlane(
      [
        [-1, 0],
        [2, 0],
      ],
      [1, 0],
      0,
      false,
    ),
    [
      [-1, 0],
      [0, 0],
    ],
  );
  const face = clipFaceBall(
    [
      [-3, -3, 0],
      [3, -3, 0],
      [0, 3, 0],
    ],
    1,
  );
  assert.ok(face.length > 20 && face.every((p) => dot(p, p) < 1.000001));
  assert.equal(wireframe((x, y) => [x, y, 0], 4).length, 10);
  const layer = { name: "Axes", paths: grid(4).axes, ink: "#223344", width: 1 };
  assert.equal(plot([layer])[0]!.marks, 2);
  assert.equal(plot([{ ...layer, hidden: true }])[0]!.source, "");
});
test("Clebsch construction and clipped endpoints", () => {
  const { segments, counts, curves, residual } = clebsch();
  assert.deepEqual(counts, [15, 6, 6]);
  assert.equal(curves.length, 43);
  assert.ok(residual < 1e-12);
  for (const { a, b } of segments)
    for (const p of [a, b]) assert.ok(Math.abs(dot(p, p) - 1) < 1e-12);
});

import {
  factorSquare,
  linePlane,
  sameLine,
} from "../src/baby/maths/euclidean.js";
test("pivoting, incidence, duplicate detection", () => {
  assert.deepEqual(
    factorSquare([
      [0, 1],
      [1, 0],
    ]).determinant,
    -1,
  );
  assert.equal(
    factorSquare([
      [1, 2],
      [2, 4],
    ]).inverse,
    null,
  );
  assert.equal(linePlane([0, 0, 1], [1, 0, 0], [0, 0, 1], 0).kind, "parallel");
  assert.ok(sameLine([1, 2, 3], [1, 0, 0], [3, 2, 3], [-4, 0, 0]));
});
