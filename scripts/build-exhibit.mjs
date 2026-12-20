import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { check, plan } from "../dist/src/core/index.js";
import { createExhibitHost, run } from "../dist/src/host/index.js";
import { ALL_STD_LIBRARIES } from "../dist/src/stdlib/index.js";

await esbuild.build({
  entryPoints: ["exhibit/demo.ts"],
  outfile: "exhibit/demo.bundle.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  loader: { ".simon": "text" },
});

await esbuild.build({
  entryPoints: ["exhibit/worker.ts"],
  outfile: "exhibit/worker.bundle.js",
  bundle: true,
  format: "esm",
  platform: "browser",
});

await esbuild.build({
  entryPoints: ["exhibit/repl.ts"],
  outfile: "exhibit/repl.bundle.js",
  bundle: true,
  format: "esm",
  platform: "browser",
});

await esbuild.build({
  entryPoints: ["exhibit/repl-worker.ts"],
  outfile: "exhibit/repl-worker.bundle.js",
  bundle: true,
  format: "esm",
  platform: "browser",
});

await esbuild.build({
  entryPoints: ["exhibit/console.ts"],
  outfile: "exhibit/console.bundle.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  loader: { ".simon": "text" },
});

await esbuild.build({
  entryPoints: ["exhibit/console-worker.ts"],
  outfile: "exhibit/console-worker.bundle.js",
  bundle: true,
  format: "esm",
  platform: "browser",
});

const source = fs.readFileSync("examples/exhibit_cross_media.simon", "utf8");
const renderEvidence = (cfg, outFile) => {
  const host = createExhibitHost();
  const checked = check(source, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  if (checked.status !== "valid") throw new Error(`Check failed: ${JSON.stringify(checked.diagnostics)}`);
  const planned = plan(checked, "compose", cfg, null);
  if (!planned.ok) throw new Error(`Plan failed: ${planned.error.code} ${planned.error.message}`);
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  if (outcome.status !== "ok") throw new Error(`Run failed: ${outcome.status}`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, host.toSvg() + "\n", "utf8");
};

renderEvidence(
  { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: "12-edo", seed: 42 },
  "exhibit/evidence/motif_base.svg"
);
renderEvidence(
  { hits: 5, steps: 8, rotate_k: 2, reverse_pat: true, invert_pitch: false, tuning: "12-edo", seed: 42 },
  "exhibit/evidence/motif_transformed.svg"
);
