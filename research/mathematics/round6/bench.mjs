// SIMON-MATH-006 measurements. Run: node research/mathematics/round6/bench.mjs
import { fitFieldContract } from "./contract.mjs";
import { FIXTURES, fixturesFingerprint } from "./fixtures.mjs";
import * as OR from "./oracle.mjs";
import { evalTree, gradient } from "../round3/field.mjs";

console.log(`contract field-fit/1 | fixtures fingerprint ${fixturesFingerprint()} | Node ${process.version}`);
for (const fx of FIXTURES) {
  const t0 = performance.now(); const r = fitFieldContract(fx); const ms = performance.now() - t0;
  const ratio = r.costBound ? (r.costBound.dualPassesUpper / Math.max(1, r.dualPasses)).toFixed(1) : "-";
  console.log(`${fx.id.padEnd(28)} ${String(r.status).padEnd(16)} rms=${r.rms === null ? "-" : r.rms.toExponential(2)} cond=${r.condition} iters=${r.iterations} dual=${r.dualPasses}/${r.costBound?.dualPassesUpper ?? "-"} (${ratio}x headroom) ${ms.toFixed(0)}ms`);
}
// Oracle cross-checks at the fitted parameters (independent code paths)
const e = fitFieldContract(FIXTURES[0]), c = fitFieldContract(FIXTURES[1]);
console.log(`\noracle rms at fitted params: ellipse analytic ${OR.ellipseRmsOracle(e.params, FIXTURES[0].targets).toExponential(2)} | composite direct ${OR.compositeRmsOracle(c.params, 0.2, FIXTURES[1].targets).toExponential(2)}`);
const field = FIXTURES[0].field, at = [0.7, -0.4, 0, 0, 0.8, 0.8, 0];
const dual = gradient(field, at).slice(2), fd = OR.fdJacobian((pt, prm) => evalTree(field, [...pt, ...prm]), [0.7, -0.4], [0, 0, 0.8, 0.8, 0]);
console.log(`jacobian max |dual - FD| on ellipse field: ${Math.max(...dual.map((v, i) => Math.abs(v - fd[i]))).toExponential(2)}`);
// Reproducibility fingerprint stability across repeated runs in-process
const again = fitFieldContract(FIXTURES[1]);
import { fingerprint } from "./contract.mjs";
console.log(`composite result fingerprint stable: ${fingerprint(c) === fingerprint(again)} (${fingerprint(c)})`);
