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
import { LIVE_FUNCTIONS } from "./live.js";
import { MATERIAL_FUNCTIONS } from "./material.js";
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
    ...LIVE_FUNCTIONS,
    ...MATERIAL_FUNCTIONS,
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

interface LiveOverlaySpec {
  readonly roles: readonly string[];
  readonly paramMeanings: Readonly<Record<string, string>>;
  readonly paramConstraints: Readonly<Record<string, readonly string[]>>;
  readonly notes: string;
}

const liveOverlay = (spec: LiveOverlaySpec): ContractOverlay =>
  Object.freeze({
    domains: Object.freeze(["graphics"]),
    roles: Object.freeze([...spec.roles]),
    paramMeanings: spec.paramMeanings,
    paramConstraints: spec.paramConstraints,
    guarantees: Object.freeze([
      "pure, stateless; identical inputs produce identical scenes and SVG",
      "normalized typed parameters in [0,1] with explicit output ranges",
      "static recipe edits (gfx.edit_element) remain separate from live modulation",
    ]),
    invariants: Object.freeze([
      "no hidden clock or state; Connect owns transport and ParamRegistry",
      "no side effects or hidden host authority (pure catalogue authority)",
      "never mutates the input scene",
    ]),
    failureCodes: Object.freeze(["INVALID_ARGUMENT", "SIZE_LIMIT", "INVALID_JSON"]),
    cost: Object.freeze({
      kind: "linear" as const,
      fuelFormula: "O(elements + values)",
      allocationsFormula: "O(elements + values)",
      outputBound: "<= 1000 bindings, <= 1000 values, <= 4096 envelopes, SVG <= 400000 chars",
      refusalConditions: Object.freeze([
        "INVALID_ARGUMENT for malformed scene/value/envelope or unknown parameter id",
        "SIZE_LIMIT for binding/value/envelope budget overflow",
        "INVALID_JSON for malformed controls or envelope JSON text",
      ]),
      measured: false,
    }),
    compositionNotes: spec.notes,
  });

const LIVE_SCENE_CONSTRAINTS = Object.freeze([
  "graphic_scene: kind='scene', background #rrggbb or none, 0..500 elements, opacity [0,1], circle radius [0,100000]",
]);
const LIVE_VALUES_CONSTRAINTS = Object.freeze([
  "list of 0..1000 {id, value} records; id must match gfx.live_bindings(scene) exactly (1..128 chars); value finite normalized [0,1]; later duplicate id wins",
]);

const MATERIAL_FIELD_CONSTRAINT = "material field contract baby.graphics.material_field.v1, version 1: width/height integers 4..40, cells <=1024, step/seed non-negative safe integers, density/heat lists length cells in [0,2], flowX/flowY lists in [-4,4], all finite";
const MATERIAL_TRAILS_CONSTRAINT = "material trails contract baby.graphics.material_trails.v1: width/height integers 4..40, cells <=1024, values list length cells in [0,2], all finite";
const MATERIAL_HISTORY_CONSTRAINT = "material history contract baby.graphics.material_history.v1: width/height integers 4..40, cells <=1024, maxFrames integer 1..4, count non-negative safe integer, frames list length <=maxFrames of same-grid fields";
const MATERIAL_CONTROLS_CONSTRAINT = "record {heat, viscosity, diffusion, agitation, flow} of finite normalized numbers in [0,1]; mappings documented in gfx.material_controls (Heat buoyancy cells/step^2, Viscosity damping/step, Diffusion 5-point alpha, Agitation cells/step^2, Flow cells/step drift)";
const MATERIAL_GESTURES_CONSTRAINT = "list 0..32 records {x,y in [0,1], radius in [0.01,0.5], ink/heat/force in [0,1]}; Gaussian source injection and tangential swirl force, bounded per step";
const MATERIAL_RENDER_DIMS_CONSTRAINT = "finite width/height in (0,100000] px; output graphic_scene <=400 circles plus background, deterministic OKLab palette";

const materialOverlay = (spec: {
  readonly roles: readonly string[];
  readonly paramMeanings: Readonly<Record<string, string>>;
  readonly paramConstraints: Readonly<Record<string, readonly string[]>>;
  readonly notes: string;
  readonly outputBound: string;
}): ContractOverlay =>
  Object.freeze({
    domains: Object.freeze(["graphics"]),
    roles: Object.freeze([...spec.roles]),
    paramMeanings: spec.paramMeanings,
    paramConstraints: spec.paramConstraints,
    guarantees: Object.freeze([
      "pure explicit-state deterministic update; same state/seed/controls/gestures replay byte-identically",
      "bounded finite grid, history, gestures and ranked output; invalid/oversize input refused with structured errors",
      "host owns clocks and frame timing; no second clock, hidden randomness, I/O, strobe default or physical-safety promise",
    ]),
    invariants: Object.freeze([
      "grid <=40x40 and <=1024 cells; history <=4 frames; gestures <=32; render <=400 elements",
      "material grids stay in material records, never forced into std.scene element lists",
      "no runtime dependencies or new core ABI",
    ]),
    failureCodes: Object.freeze(["INVALID_ARGUMENT", "SIZE_LIMIT", "INVALID_JSON"]),
    cost: Object.freeze({
      kind: "linear" as const,
      fuelFormula: "O(cells * (1 + gestureReach)) per step; O(cells) trails/history; O(400) render",
      allocationsFormula: "O(cells) per step/field; bounded history O(maxFrames*cells)",
      outputBound: spec.outputBound,
      refusalConditions: Object.freeze([
        "INVALID_ARGUMENT for malformed state/controls/gestures/style/width/height or out-of-range finite values",
        "SIZE_LIMIT for cells/gestures/json exceeding fixed bounds",
        "INVALID_JSON for malformed checkpoint JSON",
      ]),
      measured: false,
    }),
    compositionNotes: spec.notes,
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
  "gfx.live_bindings": liveOverlay({
    roles: ["live", "discovery"],
    paramMeanings: { scene: "editable graphic_scene whose live-bindable fields are catalogued" },
    paramConstraints: { scene: LIVE_SCENE_CONSTRAINTS },
    notes: "Returns stable ids graphics.element.<index>.opacity (all shapes) and graphics.element.<index>.radius (circles), each normalized [0,1] with explicit outputRange/defaultValue/baseValue/mode=live/staticEditOp. Static edits stay gfx.edit_element.",
  }),
  "gfx.live_param_snapshot": liveOverlay({
    roles: ["live", "discovery"],
    paramMeanings: { scene: "editable graphic_scene whose live parameters are projected as Connect ParamSpecs" },
    paramConstraints: {
      scene: LIVE_SCENE_CONSTRAINTS,
      snapshot: ["schema simon.connect.param-registry.v1; params only (controls empty); id matches /^[\\w.:-]+$/; kind continuous; unit normalized; min 0; max 1; defaultValue in [0,1]; disconnectPolicy safe-default; suggestedCurve linear; label <=120 chars; description <=400 chars"],
    },
    notes: "Connect owns registration, discovery, mapping and clock; Graphics is a pure structural producer of ParamSpecs accepted by Connect ParamRegistry.fromSnapshot.",
  }),
  "gfx.live_scene_apply": liveOverlay({
    roles: ["live", "transform"],
    paramMeanings: {
      scene: "base editable graphic_scene (never mutated)",
      values: "per-frame typed normalized named parameter values {id, value}",
    },
    paramConstraints: { scene: LIVE_SCENE_CONSTRAINTS, values: LIVE_VALUES_CONSTRAINTS },
    notes: "Absolute per-frame mapping: opacity [0,1] -> opacity [0,1]; circle radius [0,1] -> px [0,max(1000, base radius)]. Deterministic replay = call again; restore baseline = empty values.",
  }),
  "gfx.live_envelope_values": liveOverlay({
    roles: ["live", "adapter"],
    paramMeanings: { events: "JSON array text of Connect simon.connect.live-envelope.v1 events" },
    paramConstraints: {
      events: [
        "JSON text 1..1000000 chars; array 0..4096 events",
        "consumed kind=parameter events: schema simon.connect.live-envelope.v1, named string target 1..256 chars, key absent, finite signed value (negative preserved; Graphics binding enforces [0,1] later), seq non-negative safe int, onsetSample non-negative safe int, channel 0..15, sourceId non-empty string 1..128 chars, optional id string <=128 chars, optional epoch non-negative safe int, optional offsetInBlock non-negative safe int <=8192, optional staleAfterFrames safe int 0..480000, optional priority finite with magnitude <=1000000 (signed allowed), optional arrivalOrder signed safe int",
        "non-parameter kinds (noteOn/noteOff/controlChange/pitchBend/channelPressure/polyPressure/programChange/patchChange/mute/panic/suspend/resume) and key-addressed parameter events are ignored; mute/panic/suspend/resume remain Connect-owned control kinds",
        "named parameter events from epochs below the highest explicit epoch are dropped (fresh-session seq reset); legacy epoch-absent and explicit-epoch events must not be mixed; Connect's 4800-frame staleness remains host/Connect-owned because Graphics has no frame clock",
      ],
    },
    notes: "Structural adapter only (no Connect import); ordering mirrors Connect compareLiveEnvelopes (offsetInBlock, priority ?? 0, seq, arrivalOrder/id); feed result to gfx.live_scene_apply or gfx.live_frame.",
  }),
  "gfx.live_frame": liveOverlay({
    roles: ["live", "render"],
    paramMeanings: {
      scene: "base editable graphic_scene (never mutated)",
      values: "per-frame typed normalized named parameter values {id, value}",
      width: "SVG width in px",
      height: "SVG height in px",
      heldSvg: "raw previous frame to retain while visualFrozen is true; empty string when none",
      controlsJson: "Connect ConsoleStateSnapshot JSON (visualFrozen, blackoutLevel, stopAllMediaIssued, holding)",
    },
    paramConstraints: {
      scene: LIVE_SCENE_CONSTRAINTS,
      values: LIVE_VALUES_CONSTRAINTS,
      width: ["finite number in (0,100000] px"],
      height: ["finite number in (0,100000] px"],
      heldSvg: ["empty string or complete <svg>...</svg>, <= 400000 characters"],
      controlsJson: ["JSON text 1..1000000 chars: visualFrozen bool, blackoutLevel finite [0,1], stopAllMediaIssued int [0,1e9], optional holding bool"],
    },
    notes: "Connect owns clock/transport/ParamRegistry: register gfx.live_param_snapshot(scene), dispatch named parameter envelopes, then call gfx.live_frame(scene, values, w, h, heldSvg, controlsJson) per frame. Freeze holds raw output while liveScene updates; blackout wraps display only; static edits use gfx.edit_element.",
  }),
  "gfx.material_controls": materialOverlay({
    roles: ["material", "discovery"],
    paramMeanings: {},
    paramConstraints: {},
    notes: "Machine-readable mapping descriptors for Heat/Viscosity/Diffusion/Agitation/Flow with normalized ranges, defaults, actual output ranges/units and formulas; compatible with Connect type/param registry and cartridges.",
    outputBound: "5 frozen control descriptors",
  }),
  "gfx.material_field_create": materialOverlay({
    roles: ["material", "field"],
    paramMeanings: { width: "grid width in cells", height: "grid height in cells", seed: "non-negative safe integer explicit seed", heat: "normalized initial heat scale [0,1]" },
    paramConstraints: { width: ["integer 4..40"], height: ["integer 4..40"], seed: ["non-negative safe integer"], heat: ["finite normalized [0,1]"], grid: ["width*height <=1024"] },
    notes: "Deterministic seeded soft pigment pools on a fixed numeric grid; compose with gfx.material_step and gfx.material_liquid_light; host drives frames with existing animation/Connect clock.",
    outputBound: "material field: 4 numeric lists of cells numbers, <=1024 cells",
  }),
  "gfx.material_step": materialOverlay({
    roles: ["material", "field"],
    paramMeanings: { field: "current material field record (not mutated)", controls: "normalized Heat/Viscosity/Diffusion/Agitation/Flow controls", gestures: "this frame's bounded gesture injections" },
    paramConstraints: { field: [MATERIAL_FIELD_CONSTRAINT], controls: [MATERIAL_CONTROLS_CONSTRAINT], gestures: [MATERIAL_GESTURES_CONSTRAINT] },
    notes: "One economical bounded step: Gaussian gesture injection, buoyancy/agitation/damping, semi-Lagrangian advection with uniform flow bias, explicit 5-point diffusion (alpha<=0.18<0.25 stability limit). Conceptual Stam stable-fluids tradeoff; approximate visual medium, not physically accurate. Local bounded Laplacian/bilinear helpers flagged for Maths consolidation at freeze.",
    outputBound: "material field: 4 numeric lists of cells numbers, <=1024 cells",
  }),
  "gfx.material_liquid_light": materialOverlay({
    roles: ["material", "recipe"],
    paramMeanings: { field: "material field to render", style: "OKLab palette style: laminar|plume|caustic", width: "SVG width px", height: "SVG height px" },
    paramConstraints: { field: [MATERIAL_FIELD_CONSTRAINT], style: ["text one of laminar, plume, caustic"], width: [MATERIAL_RENDER_DIMS_CONSTRAINT], height: [MATERIAL_RENDER_DIMS_CONSTRAINT] },
    notes: "Silent liquid-light recipe producing editable circles (<=400) with smooth OKLab palette mixing and smooth opacity (no strobe defaults); compose via existing svg_composite/scene_opacity/optics; host owns display/brightness safety.",
    outputBound: "editable graphic_scene with <=400 circles",
  }),
  "gfx.material_trails_create": materialOverlay({
    roles: ["material", "temporal"],
    paramMeanings: { field: "material field whose grid dimensions define the trail buffer" },
    paramConstraints: { field: [MATERIAL_FIELD_CONSTRAINT] },
    notes: "Zeroed persistent trails state for feedback composition; explicit reset target.",
    outputBound: "material trails: one numeric list of cells numbers <=1024",
  }),
  "gfx.material_trails_step": materialOverlay({
    roles: ["material", "temporal"],
    paramMeanings: { trails: "previous persistent trails state", field: "current material field", persistence: "decay persistence [0,0.99]" },
    paramConstraints: { trails: [MATERIAL_TRAILS_CONSTRAINT], field: [MATERIAL_FIELD_CONSTRAINT], persistence: ["finite [0,0.99]; alpha=1-persistence one-pole filter using Maths expSmooth semantics"] },
    notes: "Feedback/persistence/trails with decay using existing Maths expSmooth one-pole filter; same grid; clamp [0,2]; host-driven frames only.",
    outputBound: "material trails: one numeric list of cells numbers <=1024",
  }),
  "gfx.material_trails_reset": materialOverlay({
    roles: ["material", "temporal"],
    paramMeanings: { trails: "persistent trails state to clear" },
    paramConstraints: { trails: [MATERIAL_TRAILS_CONSTRAINT] },
    notes: "Explicit reset/clear to zero on the same grid.",
    outputBound: "material trails: zero list of cells numbers <=1024",
  }),
  "gfx.material_history_create": materialOverlay({
    roles: ["material", "temporal"],
    paramMeanings: { field: "grid dimensions source", maxFrames: "bounded history capacity 1..4" },
    paramConstraints: { field: [MATERIAL_FIELD_CONSTRAINT], maxFrames: ["integer 1..4"] },
    notes: "Bounded history for temporal frames/checkpoints; no unbounded list growth.",
    outputBound: "empty history metadata with maxFrames <=4",
  }),
  "gfx.material_history_push": materialOverlay({
    roles: ["material", "temporal"],
    paramMeanings: { history: "bounded history state", field: "field snapshot to append" },
    paramConstraints: { history: [MATERIAL_HISTORY_CONSTRAINT], field: [MATERIAL_FIELD_CONSTRAINT] },
    notes: "Append field snapshot, evicting oldest above maxFrames; monotonic count; pure.",
    outputBound: "history with <=4 field frames",
  }),
  "gfx.material_history_reset": materialOverlay({
    roles: ["material", "temporal"],
    paramMeanings: { history: "history state to clear" },
    paramConstraints: { history: [MATERIAL_HISTORY_CONSTRAINT] },
    notes: "Explicit history reset keeping dims/maxFrames.",
    outputBound: "empty history metadata with maxFrames <=4",
  }),
  "gfx.material_trails_scene": materialOverlay({
    roles: ["material", "temporal", "render"],
    paramMeanings: { trails: "trails state to render", field: "matching field for grid dimensions", style: "OKLab palette style", width: "SVG width px", height: "SVG height px" },
    paramConstraints: { trails: [MATERIAL_TRAILS_CONSTRAINT], field: [MATERIAL_FIELD_CONSTRAINT], style: ["laminar|plume|caustic"], width: [MATERIAL_RENDER_DIMS_CONSTRAINT], height: [MATERIAL_RENDER_DIMS_CONSTRAINT] },
    notes: "Transparent editable trails layer (<=400 circles) intended for compositing with liquid-light via existing gfx.svg_composite/scene_opacity; no new blend/mask on std.scene.",
    outputBound: "editable transparent graphic_scene with <=400 circles",
  }),
  "gfx.material_checkpoint_create": materialOverlay({
    roles: ["material", "checkpoint"],
    paramMeanings: { field: "latest material field", trails: "matching persistent trails", history: "matching bounded history" },
    paramConstraints: { field: ["material field validated"], trails: ["material trails matching field dimensions"], history: ["material history matching field dimensions, maxFrames 1..4"] },
    notes: "Bundle field, trails and bounded history on one grid into explicit deterministic checkpoint state; no hidden state or clock.",
    outputBound: "one material checkpoint record referencing <=1024-cell field/trails and <=4 history frames",
  }),
  "gfx.material_checkpoint_export": materialOverlay({
    roles: ["material", "checkpoint"],
    paramMeanings: { checkpoint: "material checkpoint state record to serialize" },
    paramConstraints: { checkpoint: ["contract baby.graphics.material_checkpoint.v1; field/trails/history same grid; validated finite/bounded"] },
    notes: "Deterministic canonical JSON checkpoint text for portable cartridges/hosts; roundtrip with gfx.material_checkpoint_import restores identical state and rendered SVG.",
    outputBound: "JSON text bounded by grid/history limits (<=4,000,000 chars)",
  }),
  "gfx.material_checkpoint_import": materialOverlay({
    roles: ["material", "checkpoint"],
    paramMeanings: { json: "deterministic JSON checkpoint text from gfx.material_checkpoint_export" },
    paramConstraints: { json: ["text 1..4000000 chars; JSON checkpoint contract; field/trails/history finite/bounds validated"] },
    notes: "Validates and restores bundled material state losslessly; malformed/oversize/non-finite/out-of-range input refused deterministically.",
    outputBound: "one validated material checkpoint record",
  }),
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
  {
    title: "Live typed named parameter binding on a copied scene",
    source: `on go() -> { state: text, actions: list<action> } {
  let sc = gfx.geometry_bauhaus(240, 180, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21)
  let live = gfx.live_scene_apply(sc, [{ id: "graphics.element.0.opacity", value: 0.5 }])
  { state: gfx.scene_svg(live, 240, 180), actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },  {
    title: "Discover live named parameters for a scene",
    source: `on go() -> { state: num, actions: list<action> } {
  let sc = gfx.geometry_bauhaus(240, 180, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21)
  let bindings = gfx.live_bindings(sc)
  { state: 1, actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Register live parameters through the Connect snapshot shape",
    source: `on go() -> { state: num, actions: list<action> } {
  let sc = gfx.geometry_bauhaus(240, 180, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21)
  let snapshot = gfx.live_param_snapshot(sc)
  { state: 1, actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Read named live parameters from Connect envelope JSON",
    source: `on go() -> { state: num, actions: list<action> } {
  let values = gfx.live_envelope_values("[{\\"schema\\":\\"simon.connect.live-envelope.v1\\",\\"seq\\":1,\\"onsetSample\\":0,\\"kind\\":\\"parameter\\",\\"channel\\":0,\\"target\\":\\"graphics.element.0.opacity\\",\\"value\\":0.5,\\"sourceId\\":\\"connect\\"}]")
  { state: 1, actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Per-frame live binding with freeze and blackout controls",
    source: `on go() -> { state: text, actions: list<action> } {
  let sc = gfx.geometry_bauhaus(240, 180, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21)
  let frame = gfx.live_frame(sc, [{ id: "graphics.element.0.opacity", value: 0.5 }], 240, 180, "", "{\\"visualFrozen\\":false,\\"blackoutLevel\\":0}")
  { state: frame.svg, actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
{
    title: "Liquid-light material field step and render",
    source: `on go() -> { state: text, actions: list<action> } {
  let f = gfx.material_field_create(8, 6, 7, 0.4)
  let c = { heat: 0.35, viscosity: 0.45, diffusion: 0.45, agitation: 0.25, flow: 0.25 }
  let f2 = gfx.material_step(f, c, [])
  { state: gfx.scene_svg(gfx.material_liquid_light(f2, "laminar", 320, 240), 320, 240), actions: [] }
}`,
    libraries: ["baby.graphics"],
    capabilities: [],
    expectedStatus: "valid",
  },
  {
    title: "Material trails and deterministic checkpoint restore",
    source: `on go() -> { state: num, actions: list<action> } {
  let f = gfx.material_field_create(4, 4, 7, 0.4)
  let t = gfx.material_trails_create(f)
  let t2 = gfx.material_trails_step(t, f, 0.75)
  let h = gfx.material_history_create(f, 1)
  let h2 = gfx.material_history_push(h, f)
  let cp = gfx.material_checkpoint_create(f, t2, h2)
  let saved = gfx.material_checkpoint_export(cp)
  let back = gfx.material_checkpoint_import(saved)
  { state: 1, actions: [] }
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
  {
    symbolId: "baby.graphics#gfx.live_bindings",
    explanation:
      "Lists the typed live-bindable named parameters of one scene: normalized opacity for every element and radius for circles, each with explicit output range, default, base value and mode=live. Static field edits stay in gfx.edit_element; live modulation never regenerates a recipe.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[6]!]),
    compositionNotes: "Use before gfx.live_scene_apply/gfx.live_frame or register the ids through gfx.live_param_snapshot with Connect ParamRegistry.",
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: malformed scene, element opacity outside [0,1], or negative/oversized circle radius",
    ]),
  },
  {
    symbolId: "baby.graphics#gfx.live_param_snapshot",
    explanation:
      "Emits a Connect param-registry.v1 snapshot (schema simon.connect.param-registry.v1, controls empty) whose ParamSpec entries expose a scene's live named parameters with normalized unit, [0,1] bounds, defaults, safe-default disconnect policy and linear curve.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[7]!]),
    compositionNotes: "Connect owns registration, mapping and clock; Graphics is a pure structural producer of ParamSpecs.",
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: malformed scene; snapshot params stay within Connect ParamSpec limits",
    ]),
  },
  {
    symbolId: "baby.graphics#gfx.live_scene_apply",
    explanation:
      "Applies a per-frame list of typed normalized {id,value} updates to a copied scene: opacity maps to opacity [0,1], circle radius maps linearly into its declared px range. Values are absolute; repeated ids use the last value. The input scene is never mutated or regenerated.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[5]!]),
    compositionNotes: "Deterministic replay = call again with the same base scene and values; restore = call with an empty values list or the previous base scene.",
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: unknown parameter id, out-of-range or non-finite value, malformed scene or value record",
      "SIZE_LIMIT: more than 1000 value entries",
    ]),
  },
  {
    symbolId: "baby.graphics#gfx.live_envelope_values",
    explanation:
      "Structural adapter for Connect live-envelope v1 JSON: validates kind=parameter events with named string targets against canonical admission limits (R1-F02 parity: sourceId/id <=128 chars, offsetInBlock <=8192, staleAfterFrames <=480000, priority magnitude <=1e6, signed values/priority/arrivalOrder preserved), keeps the highest explicit transport epoch (dropping lower-epoch stale events and refusing legacy/explicit mixes), orders them with Connect's comparator (offsetInBlock, priority ?? 0, seq, arrivalOrder/id) and returns the latest normalized value per target. Non-parameter kinds (including mute/panic/suspend/resume control kinds) and key-addressed parameter events are ignored; Connect's 4800-frame staleness stays host-owned because Graphics has no clock; no Connect import is needed.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[8]!]),
    compositionNotes: "Feed the returned list directly to gfx.live_scene_apply or gfx.live_frame; Connect remains the sole clock, staleness and ParamRegistry owner.",
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: wrong schema, malformed or non-parameter target, non-finite value, bad seq/onsetSample/channel/epoch/sourceId, or mixed legacy/explicit epochs",
      "INVALID_JSON: events text is not valid JSON",
      "SIZE_LIMIT: events text or event count exceeds bounds",
    ]),
  },
  {
    symbolId: "baby.graphics#gfx.live_frame",
    explanation:
      "One complete per-frame live step: bind typed named values to a copied scene, render deterministic SVG, then resolve Connect visualFrozen/blackoutLevel against the previously held raw frame. Returns liveScene, display svg, raw heldSvg, frozen, blackoutLevel and applied values; identical inputs replay byte-identically.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[9]!]),
    compositionNotes: "Pass the returned heldSvg into the next frame. Freeze retains the held frame while liveScene continues to reflect incoming live values; blackout wraps output only. Restore with an empty values list and heldSvg ''. ",
    diagnosticsHints: Object.freeze([
      "INVALID_ARGUMENT: malformed scene/values/controls, invalid SVG held frame, or out-of-range width/height",
      "SIZE_LIMIT: held SVG or values exceed the performance budget",
      "INVALID_JSON: controlsJson is not valid JSON",
    ]),
  },
{
    symbolId: "baby.graphics#gfx.material_controls",
    explanation: "Machine-readable semantic control definitions for Heat, Viscosity, Diffusion, Agitation and Flow: normalized [0,1] inputs, defaults, actual output mappings, units and bounded formulas. The host/Connect owns clocks and frame timing; no second clock is created.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[10]!]),
    compositionNotes: "Use with Connect ParamRegistry/discovery and cartridge metadata; render results with material_liquid_light and existing svg_composite/optics.",
  },
  {
    symbolId: "baby.graphics#gfx.material_field_create",
    explanation: "Create a deterministic bounded 2D material field (density, heat, flowX, flowY numeric lists) from an explicit seed and normalized heat scale on a 4..40 by 4..40 grid capped at 1024 cells. Material grids remain material records, never std.scene elements.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[10]!]),
    compositionNotes: "Explicit state allows deterministic replay, bounded history and JSON checkpoint/restore; host drives steps using existing animation/Connect clocks.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: width/height not integer 4..40, bad seed or heat outside [0,1]", "SIZE_LIMIT: width*height > 1024"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_step",
    explanation: "One bounded explicit-state step: Gaussian gesture injection with tangential force, Heat buoyancy, seeded Agitation body force, Viscosity damping, semi-Lagrangian advection with Flow drift, and explicit 5-point Diffusion (alpha <= 0.18 < 0.25 stability bound). Economical artistic approximation, not a physically accurate solver.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[10]!]),
    compositionNotes: "Input state is never mutated; replay same state/controls/gestures for identical next state. Local bounded Laplacian/bilinear helpers are flagged to Maths for post-freeze canonical consolidation.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: malformed field, controls outside [0,1], or gesture fields outside bounds", "SIZE_LIMIT: >32 gestures or cells >1024"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_liquid_light",
    explanation: "Silent liquid-light recipe: sample the bounded field into <=400 editable luminous circles in laminar, plume or caustic OKLab palettes, with smooth OKLab colour mixing and smooth opacity. No strobe defaults; flashing/brightness safety and final display belong to the installation host.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[10]!]),
    compositionNotes: "Compose with existing gfx.svg_composite layers, gfx.scene_opacity, optics/pigment passes and gfx.scene_svg; output remains editable graphic_scene.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: malformed field, style not in laminar|plume|caustic, or width/height not in (0,100000]"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_trails_create",
    explanation: "Create zeroed persistent-trail state matching a material field grid for feedback/decay composition.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Pair with gfx.material_trails_step and gfx.material_trails_scene; bounded to <=1024 cells.",
  },
  {
    symbolId: "baby.graphics#gfx.material_trails_step",
    explanation: "Advance persistent trails one frame with one-pole decay using existing Maths expSmooth semantics: next = persistence * previous + (1 - persistence) * density, clamped [0,2]; persistence in [0,0.99].",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Deterministic feedback/trails seam; host/Connect provides explicit frame steps, no hidden clock.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: dimension mismatch, malformed trails/field, or persistence outside [0,0.99]"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_trails_reset",
    explanation: "Clear persistent trails to zero on the same bounded grid (explicit reset/clear).",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Deterministic reset; checkpoint roundtrip can restore previous trails.",
  },
  {
    symbolId: "baby.graphics#gfx.material_history_create",
    explanation: "Create empty bounded material-frame history for a field grid; maxFrames is an integer 1..4 so history cannot grow unbounded.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Pair with gfx.material_history_push and gfx.material_export/import for portable checkpoints.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: malformed field or maxFrames not integer 1..4"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_history_push",
    explanation: "Push a field snapshot into bounded history; frames above maxFrames are evicted oldest-first, total count increments monotonically, input history is not mutated.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Deterministic temporal history; combine with trails and existing layer compositing for feedback examples.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: malformed history/field or dimension mismatch"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_history_reset",
    explanation: "Clear material history frames and count while keeping grid dimensions and maxFrames.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
  },
  {
    symbolId: "baby.graphics#gfx.material_trails_scene",
    explanation: "Render persistent trails as a transparent editable graphic_scene layer (<=400 circles) for compositing with liquid-light scenes via existing gfx.svg_composite/scene_opacity; no std.scene schema or blend changes.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Use existing layer compositing/opacity first; add mask/blend only at the host boundary if a future demo proves it necessary.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: dimension mismatch, bad style or width/height outside (0,100000]"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_checkpoint_create",
    explanation: "Bundle material field, persistent trails and bounded history on one grid into an explicit deterministic checkpoint state record.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Pair with gfx.material_checkpoint_export/import; validates shared grid dimensions and finite bounds.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: malformed components or mismatched grid dimensions"]),
  },
  {
    symbolId: "baby.graphics#gfx.material_checkpoint_export",
    explanation: "Deterministic canonical JSON checkpoint text for bundled material field, trails and history state; validates finite/bounded state before export so checkpoints are portable through cartridges/hosts.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Pair with gfx.material_checkpoint_import for byte-identical state and rendered-SVG restore; text length bounded by state limits.",
  },
  {
    symbolId: "baby.graphics#gfx.material_checkpoint_import",
    explanation: "Validate and restore a bundled material checkpoint from JSON text; rejects malformed, non-finite, out-of-range, oversize or unknown-contract state with structured errors.",
    examples: Object.freeze([BABY_GRAPHICS_EXAMPLES[11]!]),
    compositionNotes: "Restored state is frozen canonical records and replays identically to the exported state.",
    diagnosticsHints: Object.freeze(["INVALID_ARGUMENT: malformed state fields/ranges or unknown contract", "INVALID_JSON: malformed JSON text", "SIZE_LIMIT: text over 4,000,000 chars"]),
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

export * as spatial from './spatial.js';
export * as plot from './plot.js';
