import { collectAllBenchmarks } from "./harness.js";

const results = await collectAllBenchmarks();

console.log("=== SIMON-003 BENCHMARK MEASUREMENTS ===");
console.log(`Core meaningful LOC: ${results.loc.core.sumMeaningful} | Host: ${results.loc.host.sumMeaningful} | Experiments: ${results.loc.experiments.sumMeaningful}`);

console.log("\n=== MODULAR PACKAGING & TREE-SHAKING FOOTPRINT (esbuild ESM browser) ===");
for (const [name, b] of Object.entries(results.bundles)) {
  const raw = "rawBytes" in b ? `raw=${b.rawBytes} B, ` : "";
  console.log(`${name.padEnd(24)}: ${raw}min=${b.minifiedBytes} B, gzip=${b.gzipBytes} B, brotli=${b.brotliBytes} B`);
}

console.log("\n=== POCKET REFERENCE TOKEN COUNTS ===");
console.log(`Full reference describe(): ${results.describeTokens.fullReference.o200k} o200k / ${results.describeTokens.fullReference.cl100k} cl100k (${results.describeTokens.fullReference.chars} chars)`);
console.log(`Turtle-only describe():    ${results.describeTokens.turtleOnly.o200k} o200k / ${results.describeTokens.turtleOnly.cl100k} cl100k (${results.describeTokens.turtleOnly.chars} chars)`);

console.log("\n=== 7-REPRESENTATION WORKLOAD TOKEN COMPARISON (o200k_base) ===");
let sA = 0, sB = 0, sC = 0, sL = 0, sIR = 0, sJS = 0, sVJS = 0;
for (const w of results.workloads) {
  sA += w.simonA.o200k; sB += w.simonB.o200k; sC += w.simonC.o200k;
  sL += w.lispSpike.o200k; sIR += w.simonIr.o200k; sJS += w.js.o200k; sVJS += w.validatedJs.o200k;
  console.log(
    `${w.id}: A=${w.simonA.o200k}t | B=${w.simonB.o200k}t | C(sexp)=${w.simonC.o200k}t | Lisp=${w.lispSpike.o200k}t | IR=${w.simonIr.o200k}t | JS=${w.js.o200k}t | ValJS=${w.validatedJs.o200k}t | eval=${w.medianEvalMs}ms`
  );
}
console.log(`TOTAL: A=${sA}t | B=${sB}t | C=${sC}t | Lisp=${sL}t | IR=${sIR}t | JS=${sJS}t | ValJS=${sVJS}t`);

console.log("\n=== SEMANTIC WORKFLOW DEMO (patch vs full source) ===");
console.log(JSON.stringify(results.semanticWorkflow));
console.log(`Model benchmark status: ${results.modelBenchmark.status} — ${results.modelBenchmark.accessDiscovery.accessRequirementMessage}`);
