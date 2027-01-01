import { camera, clipPlane, wireframe } from "./spatial.js";
import { check, dot, move, scale, type V } from "../maths/spatial.js";
import { cross3 } from "../maths/vecmat.js";

// Convex surface section clipped to a sphere. Approximate the circular
// boundary by an inscribed polygon in the plane of the face.
export function clipFaceBall(face: V[], r: number, sides = 64) {
  check(
    face.length >= 3 &&
      face.length <= 256 &&
      r > 0 &&
      Number.isInteger(sides) &&
      sides >= 4 &&
      sides <= 512,
  );
  const a = face[0]!,
    b = move(face[1]!, a, -1),
    c = move(face[2]!, a, -1);
  function unit(v: V) {
    const n = Math.hypot(...v);
    check(n > 1e-14);
    return scale(v, 1 / n);
  }
  const u = unit(b),
    normal = unit(cross3(b, c)),
    v = cross3(normal, u),
    h = dot(a, normal);
  if (Math.abs(h) >= r) return [];
  const radius = Math.sqrt(r * r - h * h) * Math.cos(Math.PI / sides);
  let poly = face;
  for (let i = 0; i < sides && poly.length; i++) {
    const t = (2 * Math.PI * i) / sides;
    poly = clipPlane(poly, move(scale(u, Math.cos(t)), v, Math.sin(t)), radius);
  }
  return poly;
}
export function surfaceFaces(fn: (u: number, v: number) => V, n: number) {
  const rows = wireframe(fn, n),
    faces: V[][] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = rows[j]!,
        b = rows[j + 1]!;
      faces.push([a[i]!, a[i + 1]!, b[i + 1]!], [a[i]!, b[i + 1]!, b[i]!]);
    }
  return faces;
}
export function grid(n: number, r = 1) {
  check(Number.isInteger(n) && n > 0 && n <= 100 && r > 0);
  const axes: V[][] = [],
    lines: V[][] = [];
  for (let i = -n; i <= n; i++) {
    const a = (i * r) / n;
    (i === 0 ? axes : lines).push(
      [
        [-r, a, 0],
        [r, a, 0],
      ],
      [
        [a, -r, 0],
        [a, r, 0],
      ],
    );
  }
  return { axes, lines };
}
export interface PlotLayer {
  name: string;
  paths: V[][];
  ink: string;
  width: number;
  hidden?: boolean;
  labels?: { at: V; text: string; size: number }[];
}
// Emit standard SIMON print expressions. Keep the normal per-layer limits.
export function plot(
  layers: PlotLayer[],
  project = camera(),
  bounds?: [number, number, number, number],
) {
  check(layers.length <= 32);
  const fmt = (n: number) => {
    check(Number.isFinite(n) && Math.abs(n) <= 100000);
    return n.toFixed(5);
  };
  const quote = (s: string) => {
    check(s.length <= 256);
    return JSON.stringify(s);
  };
  let total = 0;
  return layers.map((layer) => {
    const marks: string[] = [],
      ink = quote(layer.ink),
      width = fmt(layer.width);
    check(layer.width > 0 && layer.paths.length <= 500);
    for (const path of layer.paths) {
      check(path.length > 0 && path.length <= 256);
      const pts = path.map((p) => {
        const { x, y } = project(p);
        return [x, y];
      });
      if (pts.length === 1) {
        const [x, y] = pts[0]!;
        if (
          !bounds ||
          (x! >= bounds[0] &&
            y! >= bounds[1] &&
            x! <= bounds[2] &&
            y! <= bounds[3])
        )
          marks.push(
            "scene.circle(" +
              [fmt(x!), fmt(y!), width, ink, ink].join(",") +
              ")",
          );
      } else if (bounds) {
        const [l, t, r, b] = bounds;
        for (let i = 1; i < pts.length; i++) {
          let pair: V[] = [pts[i - 1]!, pts[i]!];
          for (const [normal, d] of [
            [[-1, 0], -l],
            [[0, -1], -t],
            [[1, 0], r],
            [[0, 1], b],
          ] as const)
            pair = clipPlane(pair, normal, d, false);
          if (pair.length === 2)
            marks.push(
              "scene.line(" +
                pair.flat().map(fmt).join(",") +
                "," +
                ink +
                "," +
                width +
                ")",
            );
          check(marks.length <= 500);
        }
      } else
        marks.push(
          "scene.polyline([" +
            pts
              .map(([x, y]) => "{x:" + fmt(x!) + ",y:" + fmt(y!) + "}")
              .join(",") +
            "]," +
            ink +
            "," +
            width +
            ")",
        );
    }
    check((layer.labels?.length ?? 0) <= 500);
    for (const label of layer.labels ?? []) {
      const { x, y } = project(label.at);
      marks.push(
        "scene.text(" +
          [fmt(x), fmt(y), quote(label.text), ink, fmt(label.size)].join(",") +
          ")",
      );
    }
    total += marks.length;
    check(marks.length <= 500 && total <= 3500);
    return {
      name: layer.name,
      marks: marks.length,
      source:
        layer.hidden || !marks.length
          ? ""
          : "print.layer(" +
            quote(layer.name) +
            ",print.group([" +
            marks.join(",") +
            "]))",
    };
  });
}
