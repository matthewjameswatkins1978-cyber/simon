# Simon Baby Collection — Creative Cookbook (Human & AI Authoring Guide)

**Frameworks:** `baby.sound` · `baby.graphics` · `baby.maths` · `baby.connect`  
**Player:** Greyhound `0.1` (`greyhound.exhibit.v1`, Profile B opaque sandbox)

Every Baby framework is standalone, deterministic from explicit seeds and rational timebases (`{ n, d }`), browser + Node pure (zero `node:*` imports, `eval`, or `Function`), and carries zero runtime dependencies. You do not need to learn Simon's internal compiler to compose with these modules: each recipe below runs directly against `dist/` after `npm run build`.

---

## 1. Musical Composition (`simon-lang/baby/sound`)

Build patterns with named factory presets (`48` presets across bass, lead, keys, pads, plucked, drums, and experimental voices), semantic timbral controls (`brightness`, `body`, `attack`, `decay`, `movement`, `space` in `[0, 1]`), standard MIDI 1.0 export, and host-granted offline WAV rendering:

```js
import { makeRat } from "./dist/src/core/rational.js";
import { buildScore, encodeMidi, analyseScore } from "./dist/src/baby/sound/index.js";
import { renderBabyScore, analyseSamples } from "./dist/src/host/baby-sound-render.js";

const pattern = {
  id: "warm-motif",
  stepsPerBar: 16,
  bars: 2,
  tracks: [
    {
      id: "bass",
      presetId: "bass_sub_funk",
      semantics: { brightness: 0.45, body: 0.85, decay: 0.4 },
      steps: [
        { index: 0, pitch: -12, durationSteps: 3, velocity: 0.9, accent: true },
        { index: 6, pitch: -10, durationSteps: 2, velocity: 0.75 },
        { index: 10, pitch: -5, durationSteps: 4, velocity: 0.85 },
      ],
    },
  ],
};

const score = buildScore(pattern, "12-edo", makeRat(98, 1));
const midiBytes = encodeMidi(score, 480); // Standard MIDI File (SMF)
const scoreReport = analyseScore(score);  // Artificial Ears structural density & pitch span

// Host-owned WAV synthesis requires explicit capability grant:
const grants = { allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 8, maxPayloadBytes: 1_000_000 };
const rendered = renderBabyScore(score, grants, { sampleRate: 48_000, maxSeconds: 10 });
const audioReport = analyseSamples(rendered.samples, rendered.sampleRate, rendered.clippedSamples);
```

---

## 2. Rhythmic & Harmonic Generation (`std/pattern`, `std/music-voicing`, `baby/sound`)

Combine groove microtiming templates (`GROOVE_TEMPLATES`, e.g. `house_push`), section chaining, constrained 4-voice chord voice-leading (`solveGlobalVoicing`), and harmonic/syncopation analysis:

```js
import { solveGlobalVoicing } from "./dist/src/stdlib/music-voicing.js";
import {
  applyGroove, chainSections, analyseHarmony, analyseSyncopation, velvetFunkScore,
} from "./dist/src/baby/sound/index.js";

// Constrained voice-leading across ii - V - I in C (MIDI pitch classes, bounded register)
const progression = [
  { root: 2, intervals: [0, 3, 7, 10] }, // Dm7
  { root: 7, intervals: [0, 4, 7, 10] }, // G7
  { root: 0, intervals: [0, 4, 7, 11] }, // Cmaj7
];
const voiced = solveGlobalVoicing(progression, { minMidi: 48, maxMidi: 76, voices: 4 });

// Inspect groove microtiming, harmonic tension, and syncopation on Velvet Funk
const { score } = velvetFunkScore();
const pushed = applyGroove(score, "house_push");
const harmony = analyseHarmony(pushed);
const syncopation = analyseSyncopation(pushed);
```

---

## 3. Microtonal Systems & Standard UMP (`19-edo`, M2-104-UM `MT=0x4`)

Tuning is always explicit in Baby Sound (`"12-edo"`, `"19-edo"`, `"24-edo"`, `"31-edo"`, or just ratios). For per-note microtonal cents and 16-bit/32-bit expressive articulation, use the expressive event model and encode to M2-104-UM Standard UMP (`MT=0x4` 64-bit Channel Voice packets with Pitch 7.9 Attribute Type `0x03`):

```js
import { makeRat } from "./dist/src/core/rational.js";
import { glassFieldScore } from "./dist/src/baby/sound/index.js";
import { makeNoteEvent, expressiveToUmp } from "./dist/src/baby/sound/expressive.js";
import { encodeUmpStream, convertToMidi10 } from "./dist/src/host/baby-sound-midi2.js";

// 1. Native 19-EDO ambient score
const { score: score19 } = glassFieldScore(); // tuning === "19-edo"

// 2. Per-note microtonal cents -> M2-104-UM 64-bit UMP (Pitch 7.9 attributeType = 0x03)
const note = makeNoteEvent({
  onset: makeRat(0, 1),
  duration: makeRat(1, 1),
  note: 60,
  tuningCents: -31.5,     // quarter/sixth-tone inflection
  velocity: 0xc000,       // 16-bit velocity
  articulation: "legato",
});
const umpMessages = expressiveToUmp([note]);
const umpWords32 = encodeUmpStream(umpMessages); // 2 x 32-bit words per MT=0x4 packet
const midi1Fallback = convertToMidi10(umpMessages); // 1-word MT=0x2 + explicit loss list
```

*(Note: `baby-sound-midi2` encodes offline M2-104-UM packet words; live OS MIDI 2.0 drivers, MIDI-CI negotiation, and M2-116-U `SMF2CLIP` files are not implemented in Simon 0.1.)*

---

## 4. Mathematical Modulation & Spectral Analysis (`simon-lang/baby/maths`)

Generate deterministic control signals, recursive filter envelopes, damped oscillator trajectories, and bounded FFT spectral summaries:

```js
import {
  lfoControl, adsrControl, biquadControl, runOscillator, phasePlanePoints, analyzeSpectrum,
} from "./dist/src/baby/maths/index.js";

const lfo = lfoControl({ waveform: "triangle", freqHz: 1.5, amp: 0.8, dt: 0.02, steps: 100, phaseTurns: 0 });
const env = adsrControl({ attackT: 0.08, decayT: 0.2, sustainT: 0.5, releaseT: 0.22, sustain: 0.6, dt: 0.02, level: 1 });
const filtered = biquadControl(lfo, { mode: "lowpass", cutoffHz: 4.0, q: 0.707 });

const traj = runOscillator({ omega0: 6.28, gamma: 0.35, dt: 0.02, x0: 1, v0: 0 }, 120);
const spiralPts = phasePlanePoints(traj);

// Bounded Hann-window radix-2 FFT (windowSize <= 2048, topK <= 4)
const spectrum = analyzeSpectrum(rendered.samples.slice(0, 2048), {
  sampleRateHz: 48_000,
  windowSize: 2048,
  hop: 2048,
  topK: 4,
});
```

---

## 5. Generative Graphics & Artificial Eyes (`simon-lang/baby/graphics`)

Call Baby Graphics functions directly (or inside Simon programs) to build vector plates, engravings, symmetries, editable SVG, and structural visual critiques:

```js
import { INK_FUNCTIONS } from "./dist/src/baby/graphics/ink.js";
import { GEOMETRY_FUNCTIONS } from "./dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "./dist/src/baby/graphics/svg.js";
import { EYES_FUNCTIONS } from "./dist/src/baby/graphics/eyes.js";

const GFX = [...INK_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...EYES_FUNCTIONS];
const callGfx = (name, args) => GFX.find((f) => f.name === name).impl(args, { burnFuel() {} });

const hatch = callGfx("gfx.ink_hatch", [40, 40, 240, 180, 8, 35, "#d49b38", 1.2]);
const symmetry = callGfx("gfx.geometry_rosette", [160, 130, 72, 7, "#f4b942", 1.5]);
const scene = { width: 320, height: 260, background: "#111318", elements: [...hatch, ...symmetry] };

const svgMarkup = callGfx("gfx.scene_svg", [scene, 320, 260]);
const eyesReport = callGfx("gfx.analyse_scene", [scene, "plate-01"]); // balance, density, overlap metrics
```

---

## 6. Audio-Reactive Animation (`eventsForGraphicsFold` + `gfx.event_fold_value`)

Bridge exact rational score events into frame-accurate visual modulation without floating-point drift:

```js
import { makeRat } from "./dist/src/core/rational.js";
import { eventsForGraphicsFold } from "./dist/src/baby/sound/index.js";
import { ANIMATION_FUNCTIONS } from "./dist/src/baby/graphics/animation.js";

const foldValueFn = ANIMATION_FUNCTIONS.find((f) => f.name === "gfx.event_fold_value").impl;
const velocityFold = eventsForGraphicsFold(score.events, "velocity");

// Sample smoothed audio-event envelope at beat 4.5 (rational 9/2) at 98 BPM, 30 fps:
const pulseAtBeat4_5 = foldValueFn([velocityFold, makeRat(98, 1), 30, makeRat(9, 2)], { burnFuel() {} });
```

---

## 7. Connected Cross-Framework Patches (`simon-lang/baby/connect`)

Inspect port compatibility with `describePatch`, insert explicit unit/range adapters (`bipolar_to_norm`) with `repairWires`, execute deterministically with `timestamp_gated` event delivery, and save/reopen as a portable `simon.cartridge.v1` project:

```js
import {
  connectRegistry, describePatch, repairWires, executePatch,
  exportBabyProject, importBabyProject, runBabyProject,
} from "./dist/src/baby/connect/index.js";

// Inspect any patch graph for incompatible sockets and suggested adapters:
const diagnosis = describePatch(graph, connectRegistry);
const repaired = diagnosis.mismatches.length > 0
  ? repairWires(graph, diagnosis.mismatches.map((m) => ({ wireId: m.wireId, adapterIds: m.suggestedAdapters })), connectRegistry)
  : graph;

const runOut = executePatch({
  graph: repaired,
  registry: connectRegistry,
  kernels,
  steps: 60,
  dtMs: 50,
  events: queuedEvents,
  eventDelivery: "timestamp_gated",
});
```

Run the two full 4-framework reference pipelines from the repository root:

```bash
npm run build
node examples/baby/harmonic_engraving/generate.mjs
node examples/baby/harmonic_engraving/replay.mjs examples/baby/harmonic_engraving/out/harmonic_engraving.cartridge.json

node examples/baby/velvet_funk/generate.mjs
node examples/baby/velvet_funk/replay.mjs examples/baby/velvet_funk/out/velvet_funk.cartridge.json
```

---

## 8. Minimal End-to-End Route: Simon Source → Playable Greyhound Cartridge

To publish an interactive Simon work in a web page or Toolglass article, write a pure `.simon` event handler, export a pinned `simon.cartridge.v1` JSON file, generate a static SVG poster, and declare a `greyhound.exhibit.v1` descriptor.

### Step A — Write `pulse_ring.simon`

```text
fn spoke(i: num, ctx: { n: num, phase: num, radius: num, ink: text }) -> list<action> {
  let a = (i / ctx.n) * 2 * math.pi() + ctx.phase
  [gfx.segment(0, 0, cos(a) * ctx.radius, sin(a) * ctx.radius, ctx.ink, 1.8)]
}

on render(e: { phase: num, spokes: num, radius: num }) -> list<action> {
  let ctx = { n: e.spokes, phase: e.phase, radius: e.radius, ink: "#f4b942" }
  range(0, e.spokes) |> map_ctx(ctx, spoke) |> flatten()
}
```

### Step B — Export Cartridge, Poster & Pinned Descriptor (`build-pulse.mjs`)

```js
import crypto from "node:crypto";
import fs from "node:fs";
import { exportCartridge } from "./dist/src/cartridge/codec.js";
import { CARTRIDGE_SCHEMA_VERSION } from "./dist/src/cartridge/schema.js";
import { check, plan } from "./dist/src/core/index.js";
import { createExhibitHost, run } from "./dist/src/host/index.js";
import { ALL_STD_LIBRARIES } from "./dist/src/stdlib/index.js";

const source = fs.readFileSync("pulse_ring.simon", "utf8");
const sha256 = (buf) => `sha256:${crypto.createHash("sha256").update(buf).digest("hex")}`;

// 1. Export deterministic simon.cartridge.v1
const cart = exportCartridge({
  schema: CARTRIDGE_SCHEMA_VERSION,
  metadata: { title: "Pulse Ring", author: "Your Name", license: "MIT" },
  source,
  modules: [],
  libraries: ALL_STD_LIBRARIES.map((l) => l.id),
  capabilities: { required: ["gfx.segment"] },
  presentation: { entryEvent: "render", canvas: { width: 480, height: 480, background: "#111318" }, role: "exhibit" },
  seed: 1,
  initialState: null,
  assets: {},
});
if (!cart.ok) throw new Error(cart.message);
fs.writeFileSync("pulse_ring.cartridge.json", cart.json);
const cartBytes = fs.readFileSync("pulse_ring.cartridge.json");

// 2. Render zero-JS static poster SVG at phase = 0
const host = createExhibitHost();
const checked = check(source, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
const planned = plan(checked, "render", { phase: 0, spokes: 12, radius: 90 }, null);
run(planned, host.manifest, host.grants, host.executors);
fs.writeFileSync("pulse_ring.poster.svg", host.toSvg() + "\n");

// 3. Write pinned greyhound.exhibit.v1 descriptor
const descriptor = {
  schema: "greyhound.exhibit.v1",
  id: "pulse-ring",
  title: "Pulse Ring",
  description: "Interactive radial spoke engraving computed in checked Simon.",
  attribution: { author: "Your Name", license: "MIT" },
  poster: { path: "pulse_ring.poster.svg", width: 480, height: 480, alt: "Twelve radial golden spokes on dark paper." },
  fallback: { summary: "Radial spoke engraving with adjustable spoke count and radius.", mediaPath: "pulse_ring.poster.svg" },
  profile: "basic",
  playerVersion: "0.1.0",
  cartridge: {
    path: "pulse_ring.cartridge.json",
    rawSha256: sha256(cartBytes),
    canonicalDigest: cart.digest,
    bytes: cartBytes.byteLength,
  },
  controls: [
    { id: "spokes", type: "number", label: "Spokes", event: "render", param: "spokes", min: 4, max: 24, step: 2, initial: 12 },
    { id: "radius", type: "number", label: "Radius", event: "render", param: "radius", min: 40, max: 110, step: 5, initial: 90 },
  ],
  presentation: { mode: "svg", width: 480, height: 480, maxFps: 60, maxDurationSec: 60, reducedMotion: "manual-step" },
};
fs.writeFileSync("pulse_ring.exhibit.json", JSON.stringify(descriptor, null, 2) + "\n");
```

### Step C — Embed with Greyhound (`458 B` gzip idle loader)

Place `pulse_ring.exhibit.json`, `pulse_ring.cartridge.json`, and `pulse_ring.poster.svg` in an exhibit folder alongside Greyhound's `0.1.0` player bundles (`npm run build:greyhound`):

```html
<div
  data-greyhound-exhibit
  data-greyhound-descriptor="./pulse_ring.exhibit.json"
  data-greyhound-frame="/greyhound/0.1.0/frame/index.html"
  data-greyhound-host="/greyhound/0.1.0/greyhound-host.js"
>
  <figure>
    <img src="./pulse_ring.poster.svg" width="480" height="480" alt="Twelve radial golden spokes on dark paper." />
    <figcaption>Pulse Ring — Interactive radial spoke engraving.</figcaption>
    <button type="button" data-greyhound-activate>Load &amp; Play Exhibit</button>
  </figure>
</div>
<script type="module" src="/greyhound/0.1.0/greyhound-loader.js"></script>
```

No worker, iframe, or cartridge network fetch runs until the reader clicks **Load & Play Exhibit**.
