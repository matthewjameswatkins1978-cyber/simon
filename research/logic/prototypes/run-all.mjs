// Runs every SIMON-LOGIC-001 prototype and writes deterministic JSON results.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { run as canonical } from "./canonical.mjs";
import { run as typegen } from "./typegen.mjs";
import { run as effects } from "./effects.mjs";
import { run as compression } from "./compression.mjs";
import { run as arraylang } from "./arraylang.mjs";
import { run as bounded } from "./bounded.mjs";

const results = {
  node: process.version,
  prototypes: {
    canonical: canonical(),
    typegen: typegen(),
    effects: effects(),
    compression: compression(),
    arraylang: arraylang(),
    bounded: bounded(),
  },
};

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "prototype-results.json");
writeFileSync(out, JSON.stringify(results, null, 2) + "\n", "utf8");

const checks = {
  "canonical.equivalences": results.prototypes.canonical.allEquivalenceChecksPassed,
  "typegen.counts+wellTypedMatch": results.prototypes.typegen.allVerificationPassed,
  "effects.w1-actionsEqual": results.prototypes.effects.perProgram.find((p) => p.name === "w1-turtle-star").cpsValuesSameActionCount,
  "arraylang.equalResults": results.prototypes.arraylang.comparisons.every((c) => c.equalResult),
  "arraylang.concatEqualResults": results.prototypes.arraylang.concatenative.every((c) => c.equalResult),
  "bounded.terminationChecks": results.prototypes.bounded.terminationChecker.allChecksMatched,
  "bounded.evaluations": results.prototypes.bounded.evaluations.every((e) => e.ok),
};
console.log(JSON.stringify({ out, checks }, null, 2));

let failed = false;
for (const [name, ok] of Object.entries(checks)) {
  if (!ok) { failed = true; console.error("FAILED:", name); }
}
if (failed) process.exitCode = 1;
