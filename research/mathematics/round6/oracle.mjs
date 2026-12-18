// Independent oracles for SIMON-MATH-006: direct analytic formulas, sharing NO code
// with the field-tree evaluators or the contract fitter. Fixture verification must be
// able to fail the SUT — so residuals and Jacobians are recomputed from first principles.

/** Analytic rotated-ellipse implicit value: ((xr/a)^2 + (yr/b)^2 - 1), direct. */
export function ellipseImplicit([cx, cy, a, b, th], x, y) {
  const dx = x - cx, dy = y - cy, c = Math.cos(th), s = Math.sin(th);
  const xr = c * dx + s * dy, yr = -s * dx + c * dy;
  return (xr / a) ** 2 + (yr / b) ** 2 - 1;
}
export const ellipseRmsOracle = (params, targets) => Math.sqrt(targets.reduce((s, [x, y]) => s + ellipseImplicit(params, x, y) ** 2, 0) / targets.length);

/** Direct composite-SDF value (two circles + polynomial smin), written out longhand. */
export function compositeSdf([cx1, cy1, r1, cx2, cy2, r2], k, x, y) {
  const d1 = Math.hypot(x - cx1, y - cy1) - r1, d2 = Math.hypot(x - cx2, y - cy2) - r2;
  const h = Math.min(Math.max(0.5 + 0.5 * (d2 - d1) / k, 0), 1);
  return d2 * (1 - h) + d1 * h - k * h * (1 - h);
}
export const compositeRmsOracle = (params, k, targets) => Math.sqrt(targets.reduce((s, [x, y]) => s + compositeSdf(params, k, x, y) ** 2, 0) / targets.length);

/** Central finite-difference Jacobian of an augmented field, independent of dual numbers. */
export function fdJacobian(fieldEval, point, params, h = 1e-6) {
  return params.map((_, i) => {
    const p2 = [...params]; p2[i] += h; const p1 = [...params]; p1[i] -= h;
    return (fieldEval(point, p2) - fieldEval(point, p1)) / (2 * h);
  });
}
/** Direct circle fit oracle: algebraic (Kasa) fit — a different algorithm entirely. */
export function kasaCircleFit(points) {
  let sx = 0, sy = 0; for (const [x, y] of points) { sx += x; sy += y; }
  const mx = sx / points.length, my = sy / points.length;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const [x, y] of points) {
    const u = x - mx, v = y - my;
    suu += u * u; svv += v * v; suv += u * v; suuu += u ** 3; svvv += v ** 3; suvv += u * v * v; svuu += v * u * u;
  }
  const det = 2 * (suu * svv - suv * suv);
  if (Math.abs(det) < 1e-18) return null;
  const uc = (svv * (suuu + suvv) - suv * (svvv + svuu)) / det, vc = (suu * (svvv + svuu) - suv * (suuu + suvv)) / det;
  const cx = uc + mx, cy = vc + my;
  const r = Math.sqrt(points.reduce((s, [x, y]) => s + (x - cx) ** 2 + (y - cy) ** 2, 0) / points.length);
  return [cx, cy, r];
}
