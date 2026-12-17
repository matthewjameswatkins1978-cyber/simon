// Run: node research/mathematics/round2/bench.mjs
import { performance } from "node:perf_hooks";
import * as O from "./oracle.mjs";
import * as S from "./safelib.mjs";
function bench(name, fn, n = 100000) { fn(); const t0 = performance.now(); let a = 0; for (let i = 0; i < n; i++) a += fn(i); console.log(JSON.stringify({ op: name, ops: n, ms: +(performance.now() - t0).toFixed(1), checksum: a })); }
bench("oracle BigInt add 355/113+22/7", () => Number(O.add(O.rat(355, 113), O.rat(22, 7))[0] % 97n));
bench("safelib safe-int add 355/113+22/7", () => { const r = S.add([355, 113], [22, 7]); return r.ok ? r.value[0] % 97 : -1; });
bench("safelib mul cross-cancelled", () => { const r = S.mul([1234567, 7654321], [7654321, 1234567]); return r.ok ? r.value[0] : -1; });
bench("oracle onsets x12 thirds", () => O.onsets(Array(12).fill(O.rat(1, 3))).length, 10000);
bench("safelib randInt seeded", () => { const r = S.randInt(42, 0, 9); return r.ok ? r.value : -1; }, 20000);
