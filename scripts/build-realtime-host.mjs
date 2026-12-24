/**
 * Build the diagnostic realtime host bundles for SIMON-SOUND-REALTIME-003.
 * Usage: node scripts/build-realtime-host.mjs
 */
import { build } from "esbuild";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entryWorklet = resolve(root, "src/host/baby-sound-realtime-worklet.ts");
const entryUi = resolve(root, "exhibit/realtime.ts");
const outWorklet = resolve(root, "exhibit/realtime-worklet.bundle.js");
const outUi = resolve(root, "exhibit/realtime.bundle.js");

await build({
  entryPoints: [entryWorklet], outfile: outWorklet, bundle: true, format: "esm", platform: "browser", target: "es2022", minify: false,
});
await build({
  entryPoints: [entryUi], outfile: outUi, bundle: true, format: "esm", platform: "browser", target: "es2022", minify: false,
});
console.log(JSON.stringify({
  worklet: outWorklet,
  ui: outUi,
  note: "Diagnostic host bundles rebuilt; AudioWorklet loads realtime-worklet.bundle.js from the same origin.",
}, null, 2));
