import { collectAllBenchmarks } from "./harness.js";

const results = await collectAllBenchmarks();

console.log("=== SIMON-002 BENCHMARK MEASUREMENTS ===");
console.log(`Core meaningful LOC: ${results.loc.core.sumMeaningful} (total lines: ${results.loc.core.sumTotal})`);
for (const e of results.loc.core.entries) {
  console.log(`  core/${e.file}: ${e.meaningful} meaningful (${e.total} total)`);
}
console.log(`Host meaningful LOC: ${results.loc.host.sumMeaningful}`);
console.log(`Experiments meaningful LOC: ${results.loc.experiments.sumMeaningful}`);

console.log("\n=== BROWSER BUNDLE FOOTPRINT (esbuild minified ESM) ===");
console.log(`Runtime-only (check+plan): min=${results.bundles.runtimeOnly.minifiedBytes} B, gzip=${results.bundles.runtimeOnly.gzipBytes} B, brotli=${results.bundles.runtimeOnly.brotliBytes} B`);
console.log(`Core only:                 min=${results.bundles.coreOnly.minifiedBytes} B, gzip=${results.bundles.coreOnly.gzipBytes} B, brotli=${results.bundles.coreOnly.brotliBytes} B`);
console.log(`Core+Host:                 min=${results.bundles.corePlusHost.minifiedBytes} B, gzip=${results.bundles.corePlusHost.gzipBytes} B, brotli=${results.bundles.corePlusHost.brotliBytes} B`);

console.log("\n=== POCKET REFERENCE TOKEN COUNTS ===");
console.log(`Full reference describe(): ${results.describeTokens.fullReference.o200k} o200k / ${results.describeTokens.fullReference.cl100k} cl100k (${results.describeTokens.fullReference.chars} chars)`);
console.log(`Turtle-only describe():    ${results.describeTokens.turtleOnly.o200k} o200k / ${results.describeTokens.turtleOnly.cl100k} cl100k (${results.describeTokens.turtleOnly.chars} chars)`);

console.log("\n=== WORKLOAD TOKEN & EXECUTION COMPARISON (o200k_base) ===");
let sumA = 0, sumB = 0, sumC = 0, sumL = 0, sumJS = 0, sumVJS = 0;
for (const w of results.workloads) {
  sumA += w.simonA.o200k;
  sumB += w.simonB.o200k;
  sumC += w.simonC.o200k;
  sumL += w.lispSpike.o200k;
  sumJS += w.js.o200k;
  sumVJS += w.validatedJs.o200k;
  console.log(
    `${w.id}: A=${w.simonA.o200k}t (type=${w.simonASplit.typeTokens}t, body=${w.simonASplit.bodyTokens}t) | B=${w.simonB.o200k}t | C(sexp)=${w.simonC.o200k}t | Lisp=${w.lispSpike.o200k}t | JS=${w.js.o200k}t | ValJS=${w.validatedJs.o200k}t | eval=${w.medianEvalMs}ms | fuel=${w.fuelUsed}`
  );
}
console.log(`TOTAL: A=${sumA}t | B=${sumB}t | C(sexp)=${sumC}t | Lisp=${sumL}t | JS=${sumJS}t | ValJS=${sumVJS}t`);
console.log(`Cross-media pattern demo: ${JSON.stringify(results.crossMediaDemoCounts)}`);
console.log(`Model benchmark status: ${results.modelBenchmark.status} (${results.modelBenchmark.model})`);
