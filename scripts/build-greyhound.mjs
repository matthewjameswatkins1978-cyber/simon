import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import * as esbuild from "esbuild";
import { exportCartridge } from "../dist/src/cartridge/codec.js";
import { CARTRIDGE_SCHEMA_VERSION } from "../dist/src/cartridge/schema.js";
import { check, plan } from "../dist/src/core/index.js";
import { createExhibitHost, run } from "../dist/src/host/index.js";
import { ALL_STD_LIBRARIES } from "../dist/src/stdlib/index.js";

const DIST_DIR = "greyhound/dist";
fs.mkdirSync(path.join(DIST_DIR, "frame"), { recursive: true });
fs.mkdirSync(path.join(DIST_DIR, "preview"), { recursive: true });
fs.mkdirSync(path.join(DIST_DIR, "exhibits/harmonic_orbit"), { recursive: true });

const bundles = [
  { name: "greyhound-loader.js", entry: "greyhound/loader-entry.ts", out: path.join(DIST_DIR, "greyhound-loader.js") },
  { name: "greyhound-host.js", entry: "greyhound/host-entry.ts", out: path.join(DIST_DIR, "greyhound-host.js") },
  { name: "greyhound-frame.js", entry: "greyhound/frame-entry.ts", out: path.join(DIST_DIR, "greyhound-frame.js") },
  { name: "greyhound-worker.js", entry: "greyhound/worker-entry.ts", out: path.join(DIST_DIR, "greyhound-worker.js") },
];

const manifestArtifacts = {};

for (const b of bundles) {
  await esbuild.build({
    entryPoints: [b.entry],
    outfile: b.out,
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
  });
  const buf = fs.readFileSync(b.out);
  const gzipBytes = zlib.gzipSync(buf, { level: 9 }).byteLength;
  const brotliBytes = zlib.brotliCompressSync(buf).byteLength;
  const sha256 = `sha256:${crypto.createHash("sha256").update(buf).digest("hex")}`;
  manifestArtifacts[b.name] = {
    path: b.name,
    minifiedBytes: buf.byteLength,
    gzipBytes,
    brotliBytes,
    sha256,
  };
}

fs.copyFileSync("greyhound/frame/index.html", path.join(DIST_DIR, "frame/index.html"));

// Build Harmonic Orbit cartridge, poster, and pinned greyhound.exhibit.v1 descriptor
const simonSource = fs.readFileSync("examples/greyhound/harmonic_orbit/harmonic_orbit.simon", "utf8");
const cartRes = exportCartridge({
  schema: CARTRIDGE_SCHEMA_VERSION,
  metadata: {
    title: "Harmonic Orbit",
    author: "Simon Project",
    license: "MIT",
    description: "Interactive epicycle engraving driven by checked Simon computation.",
    version: "0.1.0",
    tags: ["greyhound", "orbit", "interactive"],
  },
  source: simonSource,
  modules: [],
  libraries: ALL_STD_LIBRARIES.map((l) => l.id),
  capabilities: {
    required: ["gfx.segment", "anim.keyframe"],
  },
  presentation: {
    entryEvent: "render",
    canvas: { width: 480, height: 480, background: "#111318" },
    role: "exhibit",
  },
  resources: {
    maxFuel: 100_000,
    maxAllocations: 50_000,
    maxActions: 300,
    maxStateBytes: 16_384,
    maxActionPayloadBytes: 32_768,
    maxCallDepth: 64,
  },
  seed: 7,
  initialState: null,
  assets: {},
});
if (!cartRes.ok) {
  throw new Error(`Harmonic Orbit cartridge export failed: ${cartRes.code} ${cartRes.message}`);
}

const cartOutPath = path.join(DIST_DIR, "exhibits/harmonic_orbit/harmonic_orbit.cartridge.json");
fs.writeFileSync(cartOutPath, cartRes.json, "utf8");
const cartBuf = fs.readFileSync(cartOutPath);
const cartRawSha256 = `sha256:${crypto.createHash("sha256").update(cartBuf).digest("hex")}`;

// Generate static poster SVG at phase = 0
const host = createExhibitHost();
const checked = check(simonSource, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
if (checked.status !== "valid") {
  throw new Error(`Harmonic Orbit check failed: ${JSON.stringify(checked.diagnostics)}`);
}
const planned = plan(checked, "render", { phase: 0, ratio: 3, damping: 0.35, symmetry: "pentad" }, null);
if (!planned.ok) {
  throw new Error(`Harmonic Orbit plan failed: ${planned.error.code} ${planned.error.message}`);
}
const outcome = run(planned, host.manifest, host.grants, host.executors);
if (outcome.status !== "ok") {
  throw new Error(`Harmonic Orbit run failed: ${outcome.status}`);
}
const posterOutPath = path.join(DIST_DIR, "exhibits/harmonic_orbit/harmonic_orbit.poster.svg");
fs.writeFileSync(posterOutPath, host.toSvg() + "\n", "utf8");

const descriptor = {
  schema: "greyhound.exhibit.v1",
  id: "harmonic-orbit",
  title: "Harmonic Orbit",
  description: "Interactive Simon epicycle engraving with harmonic ratio, damping, and symmetry controls.",
  attribution: {
    author: "Simon Project",
    license: "MIT",
  },
  poster: {
    path: "../exhibits/harmonic_orbit/harmonic_orbit.poster.svg",
    width: 480,
    height: 480,
    alt: "Harmonic Orbit epicycle engraving poster showing intersecting orbital paths.",
  },
  fallback: {
    summary: "Harmonic Orbit renders a 5-fold epicycle engraving computed in checked Simon.",
    mediaPath: "../exhibits/harmonic_orbit/harmonic_orbit.poster.svg",
  },
  profile: "basic",
  playerVersion: "0.1.0",
  cartridge: {
    path: "../exhibits/harmonic_orbit/harmonic_orbit.cartridge.json",
    rawSha256: cartRawSha256,
    canonicalDigest: cartRes.digest,
    bytes: cartBuf.byteLength,
  },
  controls: [
    { id: "ratio", type: "number", label: "Harmonic Ratio", event: "render", param: "ratio", min: 1, max: 7, step: 0.5, initial: 3 },
    { id: "damping", type: "number", label: "Damping", event: "render", param: "damping", min: 0, max: 0.9, step: 0.05, initial: 0.35 },
    { id: "symmetry", type: "enum", label: "Symmetry", event: "render", param: "symmetry", options: ["triad", "pentad", "octad"], initial: "pentad" },
  ],
  presentation: {
    mode: "svg",
    width: 480,
    height: 480,
    maxFps: 60,
    maxDurationSec: 60,
    reducedMotion: "manual-step",
  },
};

fs.writeFileSync(
  path.join(DIST_DIR, "exhibits/harmonic_orbit/harmonic_orbit.exhibit.json"),
  JSON.stringify(descriptor, null, 2) + "\n",
  "utf8"
);

const previewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Greyhound 0.1 — Harmonic Orbit Preview</title>
  <style>
    body { margin: 0; padding: 24px; font-family: system-ui, -apple-system, sans-serif; background: #0c0e12; color: #e8ecf2; }
    main { max-width: 640px; margin: 0 auto; }
    figure { background: #141720; border: 1px solid #262c3a; border-radius: 8px; padding: 16px; }
    figcaption { margin: 12px 0; color: #b5bfd1; font-size: 14px; }
    button { background: #f4b942; color: #111318; border: 0; border-radius: 4px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Greyhound 0.1 — Harmonic Orbit</h1>
    <p>Standalone preview. Zero worker or cartridge fetches occur until you click Load &amp; Play Exhibit.</p>
    <div
      data-greyhound-exhibit
      data-greyhound-descriptor="../exhibits/harmonic_orbit/harmonic_orbit.exhibit.json"
      data-greyhound-frame="../frame/index.html"
      data-greyhound-host="../greyhound-host.js"
    >
      <figure style="margin:0">
        <img src="../exhibits/harmonic_orbit/harmonic_orbit.poster.svg" width="480" height="480" alt="Harmonic Orbit epicycle engraving poster showing intersecting orbital paths." style="display:block;width:100%;height:auto;" />
        <figcaption>Harmonic Orbit — Interactive Simon epicycle engraving.</figcaption>
        <button type="button" data-greyhound-activate>Load &amp; Play Exhibit</button>
      </figure>
    </div>
  </main>
  <script type="module" src="../greyhound-loader.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(DIST_DIR, "preview/index.html"), previewHtml, "utf8");

const activeBasicGzip =
  manifestArtifacts["greyhound-host.js"].gzipBytes +
  manifestArtifacts["greyhound-frame.js"].gzipBytes +
  manifestArtifacts["greyhound-worker.js"].gzipBytes;

const manifest = {
  version: "0.1.0",
  builtAt: new Date().toISOString(),
  artifacts: manifestArtifacts,
  totals: {
    loaderGzipBytes: manifestArtifacts["greyhound-loader.js"].gzipBytes,
    activeBasicGzipBytes: activeBasicGzip,
  },
  exhibits: {
    harmonic_orbit: {
      rawSha256: cartRawSha256,
      canonicalDigest: cartRes.digest,
      bytes: cartBuf.byteLength,
    },
  },
};

fs.writeFileSync(path.join(DIST_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log("Greyhound Stage A build complete:");
for (const [k, v] of Object.entries(manifestArtifacts)) {
  console.log(`  ${k.padEnd(22)} min=${v.minifiedBytes} B | gzip=${v.gzipBytes} B | brotli=${v.brotliBytes} B`);
}
console.log(`  Active basic player total: ${activeBasicGzip} B gzip (target <= 102400 B, aim <= 81920 B)`);
