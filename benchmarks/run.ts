import { collectAllBenchmarks } from "./harness.js";

const results = await collectAllBenchmarks();

console.log("=== SIMON-001 BENCHMARK MEASUREMENTS ===");
console.log(`Core meaningful LOC: ${results.loc.core.sumMeaningful} (total lines: ${results.loc.core.sumTotal})`);
for (const e of results.loc.core.entries) {
  console.log(`  core/${e.file}: ${e.meaningful} meaningful (${e.total} total)`);
}
console.log(`Host meaningful LOC: ${results.loc.host.sumMeaningful}`);
console.log(`Experiments meaningful LOC: ${results.loc.experiments.sumMeaningful}`);

console.log("\n=== BROWSER BUNDLE FOOTPRINT (esbuild minified ESM) ===");
console.log(`Core only: min=${results.bundles.coreOnly.minifiedBytes} B, gzip=${results.bundles.coreOnly.gzipBytes} B, brotli=${results.bundles.coreOnly.brotliBytes} B`);
console.log(`Core+Host: min=${results.bundles.corePlusHost.minifiedBytes} B, gzip=${results.bundles.corePlusHost.gzipBytes} B, brotli=${results.bundles.corePlusHost.brotliBytes} B`);

console.log("\n=== POCKET REFERENCE TOKEN COUNTS ===");
console.log(`Full reference describe(): ${results.describeTokens.fullReference.o200k} o200k / ${results.describeTokens.fullReference.cl100k} cl100k (${results.describeTokens.fullReference.chars} chars)`);
console.log(`Turtle-only describe():    ${results.describeTokens.turtleOnly.o200k} o200k / ${results.describeTokens.turtleOnly.cl100k} cl100k (${results.describeTokens.turtleOnly.chars} chars)`);

console.log("\n=== WORKLOAD TOKEN & EXECUTION METRICS ===");
for (const w of results.workloads) {
  console.log(
    `${w.id}: SimonA=${w.simonA.o200k}t (${w.simonA.chars}c) | SimonB=${w.simonB.o200k}t (${w.simonB.chars}c) | JS=${w.js.o200k}t (${w.js.chars}c) | eval=${w.medianEvalMs}ms | fuel=${w.fuelUsed} | alloc=${w.allocationsUsed} | actions=${w.actionCount}`
  );
}
console.log("\n=== W2 ITERATION COMPARISON (map_ctx vs fold+concat vs JS for-loop) ===");
console.log(`map_ctx:     ${results.iterationComparison.mapCtx.tokens.o200k} o200k tokens | fuel=${results.iterationComparison.mapCtx.fuel} | alloc=${results.iterationComparison.mapCtx.allocations}`);
console.log(`fold+concat: ${results.iterationComparison.foldConcat.tokens.o200k} o200k tokens | fuel=${results.iterationComparison.foldConcat.fuel} | alloc=${results.iterationComparison.foldConcat.allocations}`);
console.log(`JS for-loop: ${results.iterationComparison.jsForLoop.tokens.o200k} o200k tokens`);

console.log(`\nDiagnostic payload tokens (1 type error): ${results.diagnosticPayloadTokens.o200k} o200k / ${results.diagnosticPayloadTokens.cl100k} cl100k`);
console.log(`Model benchmark status: ${results.modelBenchmark.status} (${results.modelBenchmark.model})`);
