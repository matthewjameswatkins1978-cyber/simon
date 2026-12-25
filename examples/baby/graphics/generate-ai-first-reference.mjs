/* GRAPHICS-004: generate the compact AI-first capability reference for
 * baby.graphics. Every measured constraint comes from the live refusal probe
 * (out/probe-refusals.mjs) or the contract table itself — an unfamiliar AI
 * can discover the instrument without reading the implementation.
 * Run after `npm run build` + the probe:
 *   node out/probe-refusals.mjs
 *   node examples/baby/graphics/generate-ai-first-reference.mjs
 * Writes docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, "..", "..", "..");
process.chdir(repoRoot);
const { BABY_GRAPHICS_LIBRARY, BABY_GRAPHICS_OVERLAYS } = await import(
  pathToFileURL(path.join(repoRoot, "dist/src/baby/graphics/index.js")).href
);

const probe = JSON.parse(fs.readFileSync("out/probe-refusals.json", "utf8"));
const probeByName = new Map(probe.functions.map(f => [f.name, f]));

const FAMILIES = [
  { title: "Colour — hex / OKLab / OKLCH, mixing, palettes, contrast", prefixes: ["gfx.rgb", "gfx.hex", "gfx.oklab", "gfx.oklch", "gfx.mix", "gfx.palette", "gfx.luminance", "gfx.contrast"], prose: [
    "Colour in and out of hex, OKLab and OKLCH with exact published-reference accuracy, deterministic OKLCH mixing, palette harmony and WCAG contrast. Hex must match #rrggbb everywhere; that is enforced before any conversion.",
  ] },
  { title: "Controlled randomness — hashing, value noise, seeded streams", prefixes: ["gfx.hash2", "gfx.noise2", "gfx.rand"], prose: [
    "Seeded, reproducible randomness. Identical seeds give bit-identical sequences; seeds are validated.",
  ] },
  { title: "Hand quality — line weight, jitter, paper, misregistration", prefixes: ["gfx.line", "gfx.jitter", "gfx.paper", "gfx.misregister"], prose: [
    "The human-hand layer: smooth weight profiles around a base, seeded bounded jitter, paper grain and press misregistration offsets.",
  ] },
  { title: "Ink — hatching, stipple, engraving, guilloche, scribble, spatter", prefixes: ["gfx.ink"], prose: [
    "Nine seeded mark-making processes that fill polygon regions with tone. Tone drives density, seed drives the wobble; output is an editable graphic_scene.",
  ] },
  { title: "Press — woodcut, riso, letterpress, screen, emboss, paper, bleed", prefixes: ["gfx.press"], prose: [
    "Seven print processes from carved-band woodcut through riso misregistration, letterpress, screen separations, emboss relief and paper stock.",
  ] },
  { title: "Pigment — charcoal, wash, drybrush, smudge, glaze, graphite, gouache", prefixes: ["gfx.pigment", "gfx.charcoal", "gfx.wash", "gfx.drybrush", "gfx.smudge", "gfx.glaze", "gfx.graphite", "gfx.gouache"], prose: [
    "Media personalities that build tone by layering: charcoal stacks, wash carries wet-edge darkening, glaze multiplies.",
  ] },
  { title: "Pixel/process — dither, halftone, posterize, charset, plasma, maze", prefixes: ["gfx.pixel", "gfx.dither", "gfx.halftone", "gfx.posterize", "gfx.charset", "gfx.plasma", "gfx.maze"], prose: [
    "Integer-matrix and procedural raster processes; Bayer thresholds are pinned empty/full/mixed and halftone modulates dot area with tone.",
  ] },
  { title: "Optics — duotone, grain, bloom, vignette, tonecurve, bokeh, prism, lightleak", prefixes: ["gfx.optics", "gfx.duotone", "gfx.grain", "gfx.bloom", "gfx.vignette", "gfx.tonecurve", "gfx.bokeh", "gfx.crossstar", "gfx.prism", "gfx.lightleak"], prose: [
    "Camera/optical pass effects inside the bounded preview; bloom halates only bright fills and vignette lays no ink at tone zero.",
  ] },
  { title: "Field — flow tracing, DLA growth, phyllotaxis", prefixes: ["gfx.field", "gfx.flow", "gfx.dla", "gfx.phyllotaxis"], prose: [
    "Procedural field processes: noise-field flow lines, diffusion-limited aggregation with pinned connectivity, golden-angle phyllotaxis.",
  ] },
  { title: "Vector/turtle — L-systems, editorial layouts, specimens, 3D projection", prefixes: ["gfx.vector", "gfx.lsystem", "gfx.specimen", "gfx.project"], prose: [
    "Generative vector structure: L-system plants, editorial grids, specimen ladders and axonometric 3D projection with flat lighting and painter order.",
  ] },
  { title: "Geometry — Bauhaus composition, wallpapers, op-art, golden spiral", prefixes: ["gfx.geometry", "gfx.bauhaus", "gfx.wallpaper", "gfx.opart", "gfx.goldenspiral"], prose: [
    "Compositional generators: tension-checked Bauhaus scenes, p4m/p6m wallpaper tilings, op-art warping and the golden spiral.",
  ] },
  { title: "Pages — editorial plates and record sleeves", prefixes: ["gfx.editorial_plate", "gfx.sleeve"], prose: [
    "Two page-level compositions with layered typography, deliberate bleed control and recorded collision metrics via Artificial Eyes.",
  ] },
  { title: "SVG export + beat-time animation — deterministic, editable, byte-stable", prefixes: ["gfx.svg_scene", "gfx.svg_art", "gfx.analyse_escape", "gfx.art_svg", "gfx.keyframe", "gfx.track", "gfx.frames", "gfx.beat", "gfx.event", "gfx.transform", "gfx.analyse"], prose: [
    "Scenes and layered art export to deterministic SVG: stable element order, fixed float formatting, escaped text, data-el indices, explicit font-family=serif. Same scene always yields byte-identical output. Beat-time helpers convert exact rationals from Connect/Sound data; there is no hidden clock.",
  ] },
  { title: "Programmable composition — layers, stamps, contact sheets, showreels", prefixes: ["gfx.scene_opacity", "gfx.svg_composite", "gfx.svg_stamp", "gfx.svg_contact_sheet", "gfx.svg_showreel"], prose: [
    "The bounded presentation engine: named transparent layers with affine placement and opacity, stamps along paths with explicit tangent alignment, numbered contact sheets for inspection, and script-free SVG showreels (SMIL discrete frames, editable geometry preserved; non-looping reels freeze on the last frame and frame 1 doubles as the static poster).",
  ] },
  { title: "Gesture — pressure-stroked marks, resampling, intersections", prefixes: ["gfx.stroke", "gfx.path"], prose: [
    "Pressure as a first-class mark parameter: variable-width stroke outlines (2..128 points; one pressure or one per point in [0,1]; zero pressure keeps an 8% hairline), Maths-backed arc-length resampling and robust segment/self intersections. Pressure means stylus force/envelope scale, not audio velocity.",
  ] },
  { title: "Generative sampling — Poisson-disc stipple, critically damped springs", prefixes: ["gfx.poisson", "gfx.spring"], prose: [
    "Adapted from canonical Maths (no private reimplementation): Poisson-disc stipple scenes with honest exhaustion diagnostics; spring trajectories with explicit smoothTime/response semantics and settledStep=null until settled. Negative maxSpeed disables the cap rather than lying silently.",
  ] },
  { title: "Music-responsive graphics — Sound fold adapter and pulse", prefixes: ["gfx.music"], prose: [
    "Graphics never imports Sound. A versioned structural adapter validates a Sound animation fold from JSON (sha256 digest, exact rational beat timing, bars/events/contour/phrase boundaries) and samples pulse with explicit rational attack/release.",
  ] },
  { title: "Performance controls — Connect-friendly blackout, freeze, pose", prefixes: ["gfx.performance", "gfx.visual", "gfx.pose", "gfx.blackout"], prose: [
    "Connect-aligned performance surface: blackoutLevel (Connect's exact spelling) scales a display-only editable group; visual freeze holds raw output while Connect time continues; sampled pose commands ({id, beat n/d, x, y, pressure, phase}) are Graphics-owned; discovery uses Connect's param-registry v1 envelope. Graphics never calls media-stop authority.",
  ] },
  { title: "Live typed named parameter bindings — per-frame binding, Connect envelopes", prefixes: ["gfx.live"], prose: [
    "Stateless per-frame binding of typed normalized parameters to editable scene fields: opacity for every element and radius for circles, with explicit output ranges, safe defaults and static-edit separation. gfx.live_param_snapshot emits Connect param-registry.v1 ParamSpecs; gfx.live_envelope_values structurally validates Connect live-envelope v1 named parameter events; gfx.live_scene_apply and gfx.live_frame apply values deterministically with visual freeze/blackout and byte-identical replay/restore. Connect remains the sole clock/ParamRegistry owner; recipes are not multiplied.",
  ] },
  { title: "Material field, liquid light and temporal seam — bounded explicit state", prefixes: ["gfx.material"], prose: [
    "Bounded explicit-state 2D material field (<=40x40, <=1024 cells) with deterministic seed, economically bounded gesture injection, Heat/Viscosity/Diffusion/Agitation/Flow controls (normalized [0,1] with documented actual mappings/units), silent liquid-light recipe in three OKLab palettes, persistent trails using Maths expSmooth feedback, bounded field history (<=4 frames), explicit reset/clear and deterministic JSON checkpoint/restore. The host/Connect owns clocks, display/brightness/flash safety and physical installation safety; no strobe defaults, no real-time/physical-accuracy claims; reaction-diffusion deferred.",
  ] },
  { title: "Named-part edits and selection — inspect, change, insert, remove, select", prefixes: ["gfx.get_element", "gfx.edit_element", "gfx.remove_element", "gfx.insert_element", "gfx.select_elements"], prose: [
    "Targeted art edits on named parts: read one element by its stable index (the order SVG stamps data-el), patch individual fields inside a copied scene, insert at an index with documented defaults, remove, and select indices through plain-data criteria (shape list, hex fill/stroke, content substring, opacity bounds, axis windows). Shapes never mutate silently: a shape change is refused and must be remove+insert.",
  ] },
  { title: "Artificial Eyes — measured observation, never a beauty score", prefixes: ["gfx.analyse_scene", "gfx.clipped"], prose: [
    "Bounded structural analysis: element/bbox facts, palette, WCAG contrast and text obstruction, negative space, quadrant weight, symmetry and clipped-index crop detection — each metric labelled with exact/approximate precision plus explicit uncertainty notes.",
  ] },
  { title: "Bounded raster preview — the inspection surface", prefixes: ["gfx.preview"], prose: [
    "The host preview renders deterministic PNG previews inside explicit bounds (about 512x512 / 262,144 px and a ~2 MiB PNG) behind host grants. Text renders as a mass-block approximation — SVG remains the typographic source of truth.",
  ] },
];

const assigned = new Set();
const lines = [];
lines.push("# baby.graphics — AI-First Capability Reference");
lines.push("");
lines.push("Generated from the live contract table and the measured refusal probe");
lines.push("(this script over");
lines.push("`examples/baby/graphics/ai-first/probe-refusals.mjs`). No numbers here are recollected: every");
lines.push("`Refuses with` line was produced by calling the real implementation");
lines.push("with an out-of-range value. Where several parameters share one refusal line,");
lines.push("the validator stopped at the first violated boundary; each named check is");
lines.push("the implementation's own statement.");
lines.push("with an out-of-range value.");
lines.push("");
lines.push("## How an AI discovers this instrument");
lines.push("");
lines.push("1. **Discover by meaning.** The library ecosystem projects every one of");
lines.push(`   the ${BABY_GRAPHICS_LIBRARY.functions.length} pure functions into a catalogue entry`);
lines.push("   (deterministic signature, domains, roles, authority) plus a semantic");
lines.push("   contract (typed parameters with meanings, guarantees, failure codes,");
lines.push("   cost). Family overlays deepen annotations where art direction matters.");
lines.push("2. **Read the contract, not the code.** Each entry below shows the");
lines.push("   signature, what it produces, and the refusal text the implementation");
lines.push("   itself emits for out-of-range input — the same `INVALID_ARGUMENT` /");
lines.push("   structured error shapes an operator sees at run time.");
lines.push("3. **Determinism = replay.** All functions are pure and seeded; identical");
lines.push("   inputs reproduce byte-identical scenes and SVG. There is no hidden");
lines.push("   clock: beat-time helpers take exact rationals from Connect/Sound data.");
lines.push("4. **Edit, don't regenerate.** Scenes are plain records with semantic");
lines.push("   element shapes; SVG export preserves layer groups, element order and");
lines.push("   indices, so an operator can address `data-el[i]` or a `data-layer`");
lines.push("   group rather than re-rendering the whole plate.");
lines.push("5. **Undo/replay status (honest).** Graphics is deterministic and");
lines.push("   side-effect free, so state is replayed by re-running seeds, but there");
lines.push("   is no revision-ledger/undo service yet — Connect and the host own");
lines.push("   transport and project state. This is an open integration");
lines.push("   requirement, not a claimed capability.");
lines.push("");

for (const fam of FAMILIES) {
  lines.push(`## ${fam.title}`);
  lines.push("");
  for (const p of fam.prose) lines.push(p);
  lines.push("");
  for (const fn of BABY_GRAPHICS_LIBRARY.functions) {
    const name = fn.name;
    if (assigned.has(name)) continue;
    if (!fam.prefixes.some(pre => name === pre || name.startsWith(pre))) continue;
    assigned.add(name);
    emitFn(lines, fn);
  }
}

const leftovers = BABY_GRAPHICS_LIBRARY.functions.filter(f => !assigned.has(f.name));
if (leftovers.length > 0) {
  lines.push(`## Remaining pure primitives (${leftovers.length})`);
  lines.push("");
  for (const fn of leftovers) emitFn(lines, fn);
}

function emitFn(lines, fn) {
  lines.push(`### ${fn.name}`);
  lines.push("");
  lines.push(fn.summary);
  lines.push("");
  lines.push("```");
  lines.push(`${fn.name}(${fn.params.map(p => `${p.name}: ${typeName(p.type)}`).join(", ")}) -> ${typeName(fn.returnType)}`);
  lines.push("```");
  const row = probeByName.get(fn.name);
  if (row && Object.keys(row.observedRefusals).length > 0) {
    lines.push("");
    lines.push("Refuses with (measured):");
    for (const [param, ref] of Object.entries(row.observedRefusals)) {
      lines.push(`- \`${param}\` \u2192 ${ref.code}: ${ref.message}`);
    }
  }
  lines.push("");
}

function typeName(t) {
  if (t.kind === "list") return `list<${typeName(t.item)}>`;
  if (t.kind === "record") return `record{${Object.keys(t.fields).join(",")}}`;
  return t.kind;
}

fs.writeFileSync(path.join(repoRoot, "docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md"), lines.join("\n"), "utf8");
console.log("wrote docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md:", lines.length, "lines;", BABY_GRAPHICS_LIBRARY.functions.length, "functions in scope;", leftovers.length, "in remaining section");
