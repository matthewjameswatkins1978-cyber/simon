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
import { velvetFunkScore } from "../dist/src/baby/sound/index.js";
import { analyzeSpectrum } from "../dist/src/baby/maths/index.js";

const DIST_DIR = "greyhound/dist";
fs.mkdirSync(path.join(DIST_DIR, "frame"), { recursive: true });
fs.mkdirSync(path.join(DIST_DIR, "preview"), { recursive: true });
fs.mkdirSync(path.join(DIST_DIR, "exhibits/harmonic_orbit"), { recursive: true });
fs.mkdirSync(path.join(DIST_DIR, "exhibits/velvet_funk"), { recursive: true });

// Build loader, frame, and worker first so greyhound-host.js embeds exact build-time SHA-256 & byte-cap pins.
const preHostBundles = [
  { name: "greyhound-loader.js", entry: "greyhound/loader-entry.ts", out: path.join(DIST_DIR, "greyhound-loader.js") },
  { name: "greyhound-frame.js", entry: "greyhound/frame-entry.ts", out: path.join(DIST_DIR, "greyhound-frame.js") },
  { name: "greyhound-worker.js", entry: "greyhound/worker-entry.ts", out: path.join(DIST_DIR, "greyhound-worker.js") },
];

const manifestArtifacts = {};

async function bundleEntry(b, extraOptions = {}) {
  await esbuild.build({
    entryPoints: [b.entry],
    outfile: b.out,
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
    ...extraOptions,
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

for (const b of preHostBundles) {
  await bundleEntry(b);
}

await bundleEntry(
  { name: "greyhound-host.js", entry: "greyhound/host-entry.ts", out: path.join(DIST_DIR, "greyhound-host.js") },
  {
    define: {
      __GREYHOUND_FRAME_SHA256__: JSON.stringify(manifestArtifacts["greyhound-frame.js"].sha256),
      __GREYHOUND_FRAME_BYTES__: String(manifestArtifacts["greyhound-frame.js"].minifiedBytes),
      __GREYHOUND_WORKER_SHA256__: JSON.stringify(manifestArtifacts["greyhound-worker.js"].sha256),
      __GREYHOUND_WORKER_BYTES__: String(manifestArtifacts["greyhound-worker.js"].minifiedBytes),
    },
  }
);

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
    path: "harmonic_orbit.poster.svg",
    width: 480,
    height: 480,
    alt: "Harmonic Orbit epicycle engraving poster showing intersecting orbital paths.",
  },
  fallback: {
    summary: "Harmonic Orbit renders a 5-fold epicycle engraving computed in checked Simon.",
    mediaPath: "harmonic_orbit.poster.svg",
  },
  profile: "basic",
  playerVersion: "0.1.0",
  cartridge: {
    path: "harmonic_orbit.cartridge.json",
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

// Build Velvet Funk Stage B exhibit (live engraving + pinned 48 kHz WAV + cues)
const vfDir = path.join(DIST_DIR, "exhibits/velvet_funk");
const vfWavSrc = "examples/baby/velvet_funk/out/velvet_funk.wav";
const vfHeroSrc = "examples/baby/velvet_funk/out/velvet_funk_hero.svg";
const vfWavOut = path.join(vfDir, "velvet_funk.wav");
const vfHeroOut = path.join(vfDir, "velvet_funk_hero.svg");
fs.copyFileSync(vfWavSrc, vfWavOut);
fs.copyFileSync(vfHeroSrc, vfHeroOut);
const vfWavBuf = fs.readFileSync(vfWavOut);
const vfWavSha = `sha256:${crypto.createHash("sha256").update(vfWavBuf).digest("hex")}`;
const vfWavChannels = vfWavBuf.readUInt16LE(22);
const vfWavSampleRate = vfWavBuf.readUInt32LE(24);
const vfWavBits = vfWavBuf.readUInt16LE(34);
const vfDataBytes = vfWavBuf.byteLength - 44;
const vfSampleFrames = Math.floor(vfDataBytes / (vfWavChannels * (vfWavBits / 8)));
const vfDurationSec = Number((vfSampleFrames / vfWavSampleRate).toFixed(7));
const vfDecodedBytes = vfSampleFrames * vfWavChannels * 4;

const { score: vfScore, tempo: vfTempo } = velvetFunkScore();
const bpm = vfTempo.n / vfTempo.d;
const mapPart = (trackId) => {
  if (trackId === "hat") return "hihat";
  if (trackId === "snare_fill") return "snare";
  if (trackId === "pad") return "keys";
  if (trackId === "bass" || trackId === "kick" || trackId === "snare" || trackId === "keys" || trackId === "lead") return trackId;
  return "keys";
};
const sectionAt = (beat) => (beat < 16 ? "A" : beat < 24 ? "B" : beat < 32 ? "C" : "fill");
const vfCues = vfScore.events
  .map((ev) => {
    const onsetBeat = ev.onset.n / ev.onset.d;
    const durBeat = ev.duration.n / ev.duration.d;
    return {
      tSec: Number(((onsetBeat * 60) / bpm).toFixed(5)),
      durSec: Number(((durBeat * 60) / bpm).toFixed(5)),
      part: mapPart(ev.trackId),
      pitch: ev.step,
      velocity: ev.velocity,
      section: sectionAt(onsetBeat),
    };
  })
  .sort((a, b) => a.tSec - b.tSec);

// Extract deterministic 10 Hz RMS energy and spectral centroid brightness from pinned 48 kHz PCM16 WAV via Baby Maths FFT
const pcmSamples = new Float64Array(vfSampleFrames);
for (let i = 0; i < vfSampleFrames; i++) {
  const s16 = vfWavBuf.readInt16LE(44 + i * 2);
  pcmSamples[i] = s16 / 32768;
}
const specDtSec = 0.1;
const fftWin = 2048;
const specSteps = Math.ceil(vfDurationSec / specDtSec) + 1;
const rawRms = [];
const rawCentroid = [];
let maxRms = 1e-6;
let maxCentroid = 1e-6;
for (let step = 0; step < specSteps; step++) {
  const startFrame = Math.min(Math.max(0, Math.floor(step * specDtSec * vfWavSampleRate)), Math.max(0, vfSampleFrames - fftWin));
  const winSlice = Array.from(pcmSamples.subarray(startFrame, startFrame + fftWin));
  let sumSq = 0;
  for (let j = 0; j < winSlice.length; j++) sumSq += winSlice[j] * winSlice[j];
  const rms = Math.sqrt(sumSq / Math.max(1, winSlice.length));
  if (rms > maxRms) maxRms = rms;
  rawRms.push(rms);

  const spec = analyzeSpectrum(winSlice, { sampleRateHz: vfWavSampleRate, windowSize: fftWin, hop: fftWin, topK: 4 });
  const frame0 = spec.frames[0];
  let weightedHz = 0;
  let weightSum = 0;
  for (const peak of frame0?.dominant ?? []) {
    const mag = peak.magnitude ?? 0;
    weightedHz += (peak.hz ?? 0) * mag;
    weightSum += mag;
  }
  const centroidHz = weightSum > 1e-9 ? weightedHz / weightSum : 0;
  if (centroidHz > maxCentroid) maxCentroid = centroidHz;
  rawCentroid.push(centroidHz);
}
const vfSpectral = {
  dtSec: specDtSec,
  rms: rawRms.map((v) => Number(Math.min(1, v / maxRms).toFixed(4))),
  brightness: rawCentroid.map((v) => Number(Math.min(1, v / Math.min(maxCentroid, 4500)).toFixed(4))),
};

const vfCuesPayload = {
  cues: vfCues,
  spectral: vfSpectral,
};

const vfCuesOut = path.join(vfDir, "velvet_funk.cues.json");
fs.writeFileSync(vfCuesOut, JSON.stringify(vfCuesPayload) + "\n", "utf8");
const vfCuesBuf = fs.readFileSync(vfCuesOut);
const vfCuesSha = `sha256:${crypto.createHash("sha256").update(vfCuesBuf).digest("hex")}`;

const vfSimonSource = fs.readFileSync("examples/greyhound/velvet_funk/velvet_funk_engraving.simon", "utf8");
const vfChecked = check(vfSimonSource, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
if (vfChecked.status !== "valid") {
  throw new Error(`Velvet Funk check failed: ${JSON.stringify(vfChecked.diagnostics)}`);
}
const vfCartRes = exportCartridge({
  schema: CARTRIDGE_SCHEMA_VERSION,
  metadata: {
    title: "Velvet Funk",
    author: "Simon Project (Baby Collection)",
    license: "MIT",
    description: "Living musical engraving for Velvet Funk (98 BPM, 9 bars, seed 77).",
    version: "0.1.0",
    tags: ["greyhound", "velvet-funk", "cross-media"],
  },
  source: vfSimonSource,
  modules: [],
  libraries: ALL_STD_LIBRARIES.map((l) => l.id),
  capabilities: {
    required: ["gfx.segment", "anim.keyframe"],
  },
  presentation: {
    entryEvent: "render",
    canvas: { width: 640, height: 480, background: "#111318" },
    role: "exhibit",
  },
  resources: {
    maxFuel: 120_000,
    maxAllocations: 60_000,
    maxActions: 320,
    maxStateBytes: 16_384,
    maxActionPayloadBytes: 32_768,
    maxCallDepth: 64,
  },
  seed: 77,
  initialState: null,
  assets: {},
});
if (!vfCartRes.ok) {
  throw new Error(`Velvet Funk cartridge export failed: ${vfCartRes.code} ${vfCartRes.message}`);
}
const vfCartOut = path.join(vfDir, "velvet_funk_engraving.cartridge.json");
fs.writeFileSync(vfCartOut, vfCartRes.json, "utf8");
const vfCartBuf = fs.readFileSync(vfCartOut);
const vfCartRawSha = `sha256:${crypto.createHash("sha256").update(vfCartBuf).digest("hex")}`;

const vfDescriptor = {
  schema: "greyhound.exhibit.v1",
  id: "velvet-funk",
  title: "Velvet Funk",
  description: "98 BPM, 9-bar musical engraving driven by checked Simon computation and pinned 48 kHz audio.",
  attribution: {
    author: "Simon Project (Baby Collection)",
    license: "MIT",
  },
  poster: {
    path: "velvet_funk_hero.svg",
    width: 640,
    height: 480,
    alt: "Velvet Funk editorial engraving poster.",
  },
  fallback: {
    summary: "Velvet Funk (98 BPM, 9 bars, seed 77): bass, kick, snare, hi-hats, keys, and lead melody.",
    mediaPath: "velvet_funk.wav",
  },
  profile: "cross-media",
  playerVersion: "0.1.0",
  cartridge: {
    path: "velvet_funk_engraving.cartridge.json",
    rawSha256: vfCartRawSha,
    canonicalDigest: vfCartRes.digest,
    bytes: vfCartBuf.byteLength,
  },
  preparedMedia: [
    {
      id: "velvet-funk-audio",
      path: "velvet_funk.wav",
      sha256: vfWavSha,
      bytes: vfWavBuf.byteLength,
      mimeType: "audio/wav",
      kind: "audio",
      durationSec: vfDurationSec,
      channels: vfWavChannels,
      sampleRate: vfWavSampleRate,
      decodedBytes: vfDecodedBytes,
      derivation: {
        cartridgeDigest: vfCartRes.digest,
        seed: 77,
        manifestVersion: "SIMON-BABY-INTEGRATE-004",
        settingsHash: "velvet_funk_98bpm_48khz_seed77",
      },
    },
    {
      id: "velvet-funk-cues",
      path: "velvet_funk.cues.json",
      sha256: vfCuesSha,
      bytes: vfCuesBuf.byteLength,
      mimeType: "application/json",
      kind: "data",
      derivation: {
        cartridgeDigest: vfCartRes.digest,
        seed: 77,
        manifestVersion: "SIMON-BABY-INTEGRATE-004",
        settingsHash: "velvet_funk_318_cues",
      },
    },
  ],
  controls: [
    { id: "density", type: "number", label: "Engraving Density", event: "render", param: "density", min: 1, max: 3, step: 1, initial: 2 },
    { id: "palette", type: "enum", label: "Ink Palette", event: "render", param: "palette", options: ["toolglass-warm", "cobalt-ink", "vermilion"], initial: "toolglass-warm" },
  ],
  presentation: {
    mode: "svg",
    width: 640,
    height: 480,
    maxFps: 60,
    maxDurationSec: vfDurationSec,
    reducedMotion: "manual-step",
  },
};

fs.writeFileSync(path.join(vfDir, "velvet_funk.exhibit.json"), JSON.stringify(vfDescriptor, null, 2) + "\n", "utf8");

const vfPreviewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Greyhound 0.1 — Velvet Funk Preview</title>
  <style>
    body { margin: 0; padding: 24px; font-family: system-ui, -apple-system, sans-serif; background: #0c0e12; color: #e8ecf2; }
    main { max-width: 720px; margin: 0 auto; }
    figure { background: #141720; border: 1px solid #262c3a; border-radius: 8px; padding: 16px; }
    figcaption { margin: 12px 0; color: #b5bfd1; font-size: 14px; }
    button { background: #f4b942; color: #111318; border: 0; border-radius: 4px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Greyhound 0.1 — Velvet Funk (Live Musical Engraving)</h1>
    <p>98 BPM, 9 bars, seed 77. Audio and cartridge load only after you click Load &amp; Play Exhibit.</p>
    <div
      data-greyhound-exhibit
      data-greyhound-descriptor="../exhibits/velvet_funk/velvet_funk.exhibit.json"
      data-greyhound-frame="../frame/index.html"
      data-greyhound-host="../greyhound-host.js"
    >
      <figure style="margin:0">
        <img src="../exhibits/velvet_funk/velvet_funk_hero.svg" width="640" height="480" alt="Velvet Funk editorial engraving poster." style="display:block;width:100%;height:auto;" />
        <figcaption>Velvet Funk — Living musical engraving driven by checked Simon and 48 kHz audio.</figcaption>
        <button type="button" data-greyhound-activate>Load &amp; Play Exhibit</button>
      </figure>
    </div>
  </main>
  <script type="module" src="../greyhound-loader.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(DIST_DIR, "preview/velvet-funk.html"), vfPreviewHtml, "utf8");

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
    velvet_funk: {
      rawSha256: vfCartRawSha,
      canonicalDigest: vfCartRes.digest,
      bytes: vfCartBuf.byteLength,
      wavSha256: vfWavSha,
      wavBytes: vfWavBuf.byteLength,
      cuesSha256: vfCuesSha,
      cuesCount: vfCues.length,
    },
  },
};

fs.writeFileSync(path.join(DIST_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log("Greyhound Stage A build complete:");
for (const [k, v] of Object.entries(manifestArtifacts)) {
  console.log(`  ${k.padEnd(22)} min=${v.minifiedBytes} B | gzip=${v.gzipBytes} B | brotli=${v.brotliBytes} B`);
}
console.log(`  Active basic player total: ${activeBasicGzip} B gzip (target <= 102400 B, aim <= 81920 B)`);
