import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { clebsch } from "../../dist/src/baby/maths/clebsch.js";
const { segments, curves, counts, residual, R } = clebsch();
const out = process.argv[2] || "club-output";
mkdirSync(out, { recursive: true });
const report = {
  counts,
  residual,
  R,
  paths: curves.length,
  samples: 21 * 111 ** 2,
};
console.log(report);
writeFileSync(
  out + "/geometry.json",
  JSON.stringify({ report, segments, curves }),
);
for (const name of ["plate", "figure"])
  execFileSync(
    process.execPath,
    [
      "dist/src/cli.js",
      "render",
      "examples/club27/" + name + ".simon",
      ...(name === "figure" ? ["--interactive"] : []),
      "--out",
      out + "/" + name,
    ],
    { stdio: "inherit" },
  );
