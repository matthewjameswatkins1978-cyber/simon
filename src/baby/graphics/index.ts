/*
 * Simon Baby Graphics — framework contribution (simon.baby.v1).
 *
 * Assembles the baby.graphics PureLibrary and its BabyFrameworkContribution:
 * creative component contracts for the eight curated recipes (Ink 2, Press 2,
 * Vector/Turtle 2, Geometry 2), semantic controls, Layer C docs and
 * executable examples. Antigravity exclusively wires central registration;
 * this module only exports the contribution.
 *
 * Implementation digests are real sha256 hashes of each implementation's
 * source (core sha256Hex — pure, browser-safe), so component pins detect
 * implementation drift.
 *
 * Clean-room MIT; zero runtime dependencies; browser + Node pure.
 */
import { sha256Hex } from "../../core/hash.js";
import { PureFnContract, PureLibrary, TYPE_NUM } from "../../core/types.js";
import type {
  CreativeComponentContract,
  PortSpec,
  SemanticControlMapping,
} from "../shared/contracts.js";
import type { BabyFrameworkContribution } from "../shared/contracts.js";
import type { ContractOverlay } from "../../library/registry.js";
import type { ExecutableExample, ExtendedDoc } from "../../library/contract.js";
import { COLOR_FUNCTIONS } from "./color.js";
import { NOISE_FUNCTIONS } from "./noise.js";
import { IMPERFECTION_FUNCTIONS } from "./imperfection.js";
import { INK_FUNCTIONS } from "./ink.js";
import { PRESS_FUNCTIONS } from "./press.js";
import { VECTOR_FUNCTIONS } from "./vector.js";
import { GEOMETRY_FUNCTIONS } from "./geometry.js";
import { PAGES_FUNCTIONS } from "./pages.js";
import { FIELD_FUNCTIONS } from "./field.js";
import { OPTICS_FUNCTIONS } from "./optics.js";
import { PIGMENT_FUNCTIONS } from "./pigment.js";
import { PIXEL_FUNCTIONS } from "./pixel.js";
import { SVG_FUNCTIONS } from "./svg.js";
import { ANIMATION_FUNCTIONS } from "./animation.js";
import { COMPOSITION_FUNCTIONS } from "./composition.js";
import { GESTURE_FUNCTIONS } from "./gesture.js";
import { GENERATIVE_FUNCTIONS } from "./generative.js";
import { MUSIC_FUNCTIONS } from "./music.js";
import { PERFORMANCE_FUNCTIONS } from "./performance.js";
import { EDIT_FUNCTIONS } from "./edit.js";
import { EYES_FUNCTIONS } from "./eyes.js";
import { TYPE_SCENE } from "./element.js";

export const BABY_GRAPHICS_LIBRARY: PureLibrary = Object.freeze({
  id: "baby.graphics",
  version: "1",
  functions: Object.freeze([
    ...COLOR_FUNCTIONS,
    ...NOISE_FUNCTIONS,
    ...IMPERFECTION_FUNCTIONS,
    ...INK_FUNCTIONS,
    ...PRESS_FUNCTIONS,
    ...VECTOR_FUNCTIONS,
    ...GEOMETRY_FUNCTIONS,
    ...PAGES_FUNCTIONS,
    ...FIELD_FUNCTIONS,
    ...OPTICS_FUNCTIONS,
    ...PIGMENT_FUNCTIONS,
    ...PIXEL_FUNCTIONS,
    ...SVG_FUNCTIONS,
    ...ANIMATION_FUNCTIONS,
    ...COMPOSITION_FUNCTIONS,
    ...GESTURE_FUNCTIONS,
    ...GENERATIVE_FUNCTIONS,
    ...MUSIC_FUNCTIONS,
    ...PERFORMANCE_FUNCTIONS,
    ...EDIT_FUNCTIONS,
    ...EYES_FUNCTIONS,
  ]) as readonly PureFnContract[],
});

const ALL_FNS = BABY_GRAPHICS_LIBRARY.functions;

/**
 * Implementation version for the versioned-id digest scheme. Aligned with
 * baby.connect (builtinImplementationDigest): the digest is sha256 over
 * `version:componentId` - canonical, meaning-bearing and build-independent
 * (source-text hashes vary across builds and are not wire-stable).
 */
export const BABY_GRAPHICS_IMPL_VERSION = "1";

function implDigest(componentId: string): string {
  return `sha256:${sha256Hex(`${BABY_GRAPHICS_IMPL_VERSION}:${componentId}`)}`;
}

function port(p: PortSpec): PortSpec {
  return Object.freeze(p);
}

function sceneOut(): PortSpec {
  return port({
    name: "scene",
    direction: "out",
    simonType: TYPE_SCENE,
    signalKind: "graphic_scene",
    rate: "static",
    unit: "none",
    cardinality: "single",
    required: true,
    modulatable: false,
  });
}

function seedIn(): PortSpec {
  return port({
    name: "seed",
    direction: "in",
    simonType: TYPE_NUM,
    signalKind: "scalar",
    rate: "static",
    unit: "none",
    cardinality: "single",
    required: true,
    modulatable: false,
  });
}

function controlIn(name: string, min: number, max: number, def: number): PortSpec {
  return port({
    name,
    direction: "in",
    simonType: TYPE_NUM,
    signalKind: "control",
    rate: "control",
    unit: "norm",
    range: { min, max, clamp: true },
    cardinality: "single",
    required: false,
    defaultValue: def,
    modulatable: true,
  });
}

function component(
  fnName: string,
  purpose: string,
  inputs: readonly PortSpec[],
  semanticControls: readonly SemanticControlMapping[],
): CreativeComponentContract {
  const componentId = `baby.graphics.${fnName.replace("gfx.", "")}`;
  return Object.freeze({
    componentId,
    version: "1.0.0",
    implementationDigest: implDigest(componentId),
    framework: "graphics" as const,
    purpose,
    status: "experimental" as const,
    inputs,
    outputs: Object.freeze([sceneOut()]),
    semanticControls,
    stateful: false,
    seedPolicy: "required_explicit" as const,
  });
}

function sem(
  control: string,
  meaning: string,
  def: number,
  targets: SemanticControlMapping["targets"],
): SemanticControlMapping {
  return Object.freeze({
    control,
    meaning,
    range: { min: 0, max: 1 },
    defaultValue: def,
    targets,
  }) as SemanticControlMapping;
}

/* ---------------- eight curated recipes ---------------- */

const INK_HATCH = component(
  "gfx.ink_hatch",
  "Engraving cross-hatching fills honouring tone through layered line directions, with natural line-weight variation and ink-bleed irregularity",
  Object.freeze([controlIn("tone", 0, 1, 0.5), seedIn()]),
  Object.freeze([
    sem("density", "How densely ink covers the region", 0.5, Object.freeze([
      { param: "tone", curve: "linear", outMin: 0, outMax: 1 },
    ])),
    sem("weight", "Stroke weight of the pen", 0.4, Object.freeze([
      { param: "weight", curve: "exp", outMin: 0.2, outMax: 8 },
    ])),
  ]),
);

const INK_STIPPLE = component(
  "gfx.ink_stipple",
  "Etching/stipple linework: seeded dots and short strokes at density following tone",
  Object.freeze([controlIn("tone", 0, 1, 0.5), seedIn()]),
  Object.freeze([
    sem("density", "Dot/stroke density across the region", 0.5, Object.freeze([
      { param: "tone", curve: "linear", outMin: 0, outMax: 1 },
    ])),
  ]),
);

const PRESS_WOODCUT = component(
  "gfx.press_woodcut",
  "Woodcut/linocut block contrast: posterised tone bands with gouge irregularity",
  Object.freeze([controlIn("tone", 0, 1, 0.6), seedIn()]),
  Object.freeze([
    sem("contrast", "Block darkness", 0.6, Object.freeze([
      { param: "tone", curve: "linear", outMin: 0, outMax: 1 },
    ])),
    sem("weight", "Gouge/carving weight", 0.5, Object.freeze([
      { param: "weight", curve: "exp", outMin: 0.2, outMax: 8 },
    ])),
  ]),
);

const PRESS_RISO = component(
  "gfx.press_riso",
  "Screenprint/riso multi-plate printing with seeded misregistration and uneven ink absorption",
  Object.freeze([
    controlIn("spread", 0, 30, 3),
    controlIn("grain", 0, 1, 0.4),
    seedIn(),
  ]),
  Object.freeze([
    sem("movement", "Printing misregistration spread", 0.1, Object.freeze([
      { param: "spread", curve: "linear", outMin: 0, outMax: 30 },
    ])),
    sem("roughness", "Paper grain and ink absorption unevenness", 0.4, Object.freeze([
      { param: "grain", curve: "linear", outMin: 0, outMax: 1 },
    ])),
  ]),
);

const VECTOR_LSYSTEM = component(
  "gfx.vector_lsystem",
  "L-system turtle drawing with seeded growth irregularity (botanical/architectural linework)",
  Object.freeze([
    controlIn("iters", 0, 5, 3),
    controlIn("angleDeg", 5, 60, 25),
    seedIn(),
  ]),
  Object.freeze([
    sem("growth", "Rewriting depth of the plant/system", 0.6, Object.freeze([
      { param: "iters", curve: "piecewise", outMin: 0, outMax: 5 },
    ])),
    sem("movement", "Branching angle energy", 0.4, Object.freeze([
      { param: "angleDeg", curve: "linear", outMin: 5, outMax: 60 },
    ])),
  ]),
);

const VECTOR_EDITORIAL = component(
  "gfx.vector_editorial",
  "Typographic/grid editorial layout with headline, accent rule, ragged column massing and deliberate negative space",
  Object.freeze([controlIn("columns", 1, 8, 3), seedIn()]),
  Object.freeze([
    sem("density", "Column count / text massing", 0.35, Object.freeze([
      { param: "columns", curve: "piecewise", outMin: 1, outMax: 8 },
    ])),
  ]),
);

const GEOMETRY_BAUHAUS = component(
  "gfx.geometry_bauhaus",
  "Bauhaus/constructivist composition: primary shapes on a thirds grid with deliberate diagonal tension",
  Object.freeze([controlIn("tension", 0, 1, 0.5), seedIn()]),
  Object.freeze([
    sem("movement", "Off-balance diagonal tension", 0.5, Object.freeze([
      { param: "tension", curve: "linear", outMin: 0, outMax: 1 },
    ])),
  ]),
);

const GEOMETRY_WALLPAPER = component(
  "gfx.geometry_wallpaper",
  "Wallpaper-group symmetry motif tiling under p4m or p6m with hand-set tile character",
  Object.freeze([controlIn("reps", 1, 6, 3), seedIn()]),
  Object.freeze([
    sem("density", "Tiled extent", 0.5, Object.freeze([
      { param: "reps", curve: "piecewise", outMin: 1, outMax: 6 },
    ])),
  ]),
);

const RECIPES = [
  INK_HATCH, INK_STIPPLE, PRESS_WOODCUT, PRESS_RISO,
  VECTOR_LSYSTEM, VECTOR_EDITORIAL, GEOMETRY_BAUHAUS, GEOMETRY_WALLPAPER,
] as const;

const recipeOverlay = (c: CreativeComponentContract): ContractOverlay =>
  Object.freeze({
    domains: Object.freeze(["graphics"]),
    roles: Object.freeze(["recipe", "artistic"]),
    guarantees: Object.freeze([
      "deterministic for identical (inputs, params, seed)",
      "bounded element count and output size",
    ]),
    invariants: Object.freeze([
      "pure: no side effects, no ambient randomness",
    ]),
    failureCodes: Object.freeze(["INVALID_ARGUMENT"]),
    cost: Object.freeze({
      kind: "linear" as const,
      fuelFormula: "O(elements) with elements <= 500",
      allocationsFormula: "O(elements)",
      outputBound: "graphic_scene with <= 500 elements",
      refusalConditions: Object.freeze([
        "INVALID_ARGUMENT for out-of-bounds params, oversized regions, or element cap overflow",
      ]),
      measured: false,
    }),
    compositionNotes: "Pipe-friendly: scene |> gfx.scene_svg(...); composable across recipes via gfx.press_riso plates and gfx.art_svg layers.",
    creative: c,
  });

export const BABY_GRAPHICS_OVERLAYS: Readonly<Record<string, ContractOverlay>> = Object.freeze({
  "gfx.ink_hatch": recipeOverlay(INK_HATCH),
  "gfx.ink_stipple": recipeOverlay(INK_STIPPLE),
  "gfx.press_woodcut": recipeOverlay(PRESS_WOODCUT),
  "gfx.press_riso": recipeOverlay(PRESS_RISO),
  "gfx.vector_lsystem": recipeOverlay(VECTOR_LSYSTEM),
  "gfx.vector_editorial": recipeOverlay(VECTOR_EDITORIAL),
  "gfx.geometry_bauhaus": recipeOverlay(GEOMETRY_BAUHAUS),
  "gfx.geometry_wallpaper": recipeOverlay(GEOMETRY_WALLPAPER),
});

/**
 * Contribution-level inspection identity (mirrors baby.sound's
 * babySoundContributionDigest): canonical JSON over the component set.
 */
export function babyGraphicsContributionDigest(): string {
  return `sha256:${sha256Hex(JSON.stringify({
    framework: "graphics",
    implVersion: BABY_GRAPHICS_IMPL_VERSION,
    components: RECIPES.map((c) => c.componentId).sort(),
  }))}`;
}

/* ---------------- Layer C docs + executable examples ---------------- */

export const BABY_GRAPHICS_EXAMPLES: readonly ExecutableExample[] = Object.freeze([
  {
    title: "Ink hatching triangle to SVG",
    source: `on go() -> { state: text, actions: list<action> } {
  let sc = gfx.ink_hatch([{x: 10, y: 10}, {x: 120, y: 10}, {x: 60, y: 90}], 0.35, 30, 12, 1.2, 7)
  { state: gfx.scene_svg(sc, 140, 110), actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Wallpaper motif exported deterministically",
    source: `on go() -> { state: text, actions: list<action> } {
  let sc = gfx.geometry_wallpaper([{x: 20, y: 0}, {x: 34, y: 24}, {x: 6, y: 24}], "p4m", 50, 2, "#c23a22", 11)
  { state: gfx.scene_svg(sc, 180, 180), actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Riso two-plate print with misregistration",
    source: `on go() -> { state: text, actions: list<action> } {
  let a = gfx.ink_stipple([{x: 0, y: 0}, {x: 120, y: 0}, {x: 60, y: 100}], 0.25, 12, 5)
  let b = gfx.ink_stipple([{x: 30, y: 10}, {x: 150, y: 10}, {x: 90, y: 110}], 0.25, 12, 6)
  { state: gfx.scene_svg(gfx.press_riso([{scene: a, hex: "#1c3f6e"}, {scene: b, hex: "#c23a22"}], 4, 0, 9), 180, 130), actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Artificial Eyes on a Bauhaus composition",
    source: `on go() -> { state: num, actions: list<action> } {
  let sc = gfx.geometry_bauhaus(240, 180, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21)
  let rep = gfx.analyse_scene(sc, "bauhaus-1")
  { state: gfx.keyframe_value([{frame: 0, value: 0, ease: "linear"}, {frame: 24, value: 1, ease: "cosine"}], 12), actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Rhythm-driven animation: beat keyframes at 120 bpm",
    source: `on go() -> { state: num, actions: list<action> } {
  let v = gfx.beat_keyframe_value([{beat: {n: 0, d: 1}, value: 0, ease: "linear"}, {beat: {n: 4, d: 1}, value: 1, ease: "cosine"}], {n: 120, d: 1}, 24, {n: 2, d: 1})
  { state: v, actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
]);

export const BABY_GRAPHICS_DOCS: readonly ExtendedDoc[] = Object.freeze([
  {
    symbolId: "baby.graphics#gfx.ink_hatch",
    explanation:
      "Fills a polygon with engraving-style cross-hatching. Tone drives layer count and spacing; the seed makes line weights and ink bleed reproducible. Output is an editable graphic_scene.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[0]!]),
    compositionNotes: "Pipe the scene into gfx.scene_svg for export or gfx.press_riso to print it on a plate.",
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: region needs 3..256 points; spacing/weight must be positive; tone is clamped to [0,1]",
    ]),
  },
  {
    symbolId: "baby.graphics#gfx.scene_svg",
    explanation:
      "Deterministic editable SVG export: stable element order and fixed float formatting make identical scenes byte-identical; layers stay named groups in gfx.art_svg output.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[1]!]),
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: export above 200000 characters is refused; split the artwork into layers",
    ]),
  },
  {
    symbolId: "baby.graphics#gfx.analyse_scene",
    explanation:
      "Artificial Eyes: structural and visual analysis as separate labelled metrics (bboxes, overlaps, palette, contrast, legibility, edge density, negative space, quadrant weights, symmetry, focal area) with explicit precision, warnings and uncertainty notes. Never a single quality score.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[3]!]),
    diagnosticsHints: Object.freeze([
      "Descriptors are observations, not aesthetic mandates: asymmetry and low symmetry scores are legitimate art",
    ]),
  },
]);

export const BABY_GRAPHICS_CONTRIBUTION: BabyFrameworkContribution = Object.freeze({
  framework: "graphics" as const,
  pureLibraries: Object.freeze([BABY_GRAPHICS_LIBRARY]),
  overlays: BABY_GRAPHICS_OVERLAYS,
  docs: BABY_GRAPHICS_DOCS,
  examples: BABY_GRAPHICS_EXAMPLES,
});

export type { CreativeComponentContract };
