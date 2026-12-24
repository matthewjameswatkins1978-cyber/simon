/*
 * Focused regression for the programmable art/animation extension:
 * structural Sound fold adaptation, editable pressure gestures, and bounded
 * SVG composition/showreel output. No Sound or Connect imports.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { PureFnContext, PureFnContract, SimonValue } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";
import { makeRat } from "../src/core/rational.js";
import { mkEl, mkScene } from "../src/baby/graphics/element.js";
import {
  COMPOSITION_FUNCTIONS,
  MAX_COMPOSITE_CHARS,
} from "../src/baby/graphics/composition.js";
import {
  GESTURE_FUNCTIONS,
  MAX_STROKE_SAMPLES,
  strokeOutline,
  strokePathData,
} from "../src/baby/graphics/gesture.js";
import { GENERATIVE_FUNCTIONS } from "../src/baby/graphics/generative.js";
import {
  GRAPHICS_MUSIC_FOLD_CONTRACT,
  MUSIC_FUNCTIONS,
  importSoundAnimationFold,
  isNormalizedMusicFold,
  sampleMusicFold,
} from "../src/baby/graphics/music.js";
import {
  GRAPHICS_PERFORMANCE_CONTRACT,
  PERFORMANCE_FUNCTIONS,
  blackoutSvg,
  importPerformanceControls,
  normalizePoseCommands,
  poseParamRegistrySnapshot,
  poseParamSpecs,
  poseParamValues,
  resolveVisualFrame,
  samplePoseCommands,
} from "../src/baby/graphics/performance.js";
import { BABY_GRAPHICS_LIBRARY } from "../src/baby/graphics/index.js";
import { BABY_MATHS_CONTRIBUTION } from "../src/baby/maths/index.js";

const ctx = {} as PureFnContext;
const call = (fn: PureFnContract, args: readonly SimonValue[]): SimonValue => fn.impl(args, ctx);
const named = (fns: readonly PureFnContract[], name: string): PureFnContract => {
  const fn = fns.find((candidate) => candidate.name === name);
  assert.ok(fn, `missing ${name}`);
  return fn;
};

const digest = `sha256:${"a".repeat(64)}`;
const rawFold = {
  contract: "baby.sound.animation_fold.v1",
  timing: { unit: "beat", beatsPerBar: 4, bpm: 120, rational: "n/d" },
  provenance: { seed: 7, profileId: "test-profile", deterministic: true, digest },
  bars: [
    {
      index: 0,
      startBeat: { n: 0, d: 1 },
      durationBeats: { n: 4, d: 1 },
      harmonicTension01: 0.1,
      rootMotionSemi: 0,
      mode: "major",
      profileId: "test-profile",
    },
    {
      index: 1,
      startBeat: { n: 4, d: 1 },
      durationBeats: { n: 4, d: 1 },
      harmonicTension01: 0.6,
      rootMotionSemi: 7,
      mode: "major",
      profileId: "test-profile",
    },
  ],
  events: [
    {
      beat: { n: 0, d: 1 },
      durationBeats: { n: 1, d: 2 },
      articulation: "normal",
      velocity01: 0.5,
      pitch: { midi: 60, degree: 0, register01: 0, contourSlope: 0 },
      rhythm: { onsetStrength01: 0.5, swingOffsetBeats: { n: 0, d: 1 } },
      harmony: { symbol: "C", roman: "I", function: "tonic", tension01: 0.1, voiceLeadingCost: 0 },
      motif: { id: "m1", recurrence01: 0.3333 },
    },
    {
      beat: { n: 3, d: 2 },
      durationBeats: null,
      articulation: "normal",
      velocity01: 0.9,
      pitch: { midi: 72, degree: 0, register01: 1, contourSlope: 1 },
      rhythm: { onsetStrength01: 0.9, swingOffsetBeats: { n: 1, d: 960 } },
      harmony: { symbol: "G", roman: "V", function: "dominant", tension01: 0.8, voiceLeadingCost: 2.5 },
      motif: { id: "m1", recurrence01: 0.6667 },
    },
  ],
  melody: {
    contourNormalized: [-1, 1],
    phraseBoundaries: [{ afterIndex: 0, beat: { n: 2, d: 1 }, reason: "rest" }],
    facts: null,
  },
  rhythm: null,
  sections: [{ label: "A", startBeat: { n: 0, d: 1 }, durationBeats: { n: 4, d: 1 } }],
};

interface TestScene {
  kind: string;
  background: string;
  elements: Array<Record<string, unknown>>;
}

function plainScene(fill = "#123456"): TestScene {
  return mkScene("none", [
    mkEl({ shape: "circle", cx: 10, cy: 10, r: 5, fill, stroke: "none", opacity: 1 }),
  ]) as unknown as TestScene;
}

test("programmable library registers all new bounded surfaces", () => {
  const names = new Set(BABY_GRAPHICS_LIBRARY.functions.map((fn) => fn.name));
  for (const name of [
    "gfx.scene_opacity",
    "gfx.svg_composite",
    "gfx.svg_stamp",
    "gfx.svg_contact_sheet",
    "gfx.svg_showreel",
    "gfx.stroke_outline",
    "gfx.stroke_svg",
    "gfx.stroke_scene",
    "gfx.stroke_scene_even",
    "gfx.path_resample",
    "gfx.performance_controls_from_json",
    "gfx.visual_blackout",
    "gfx.visual_performance_frame",
    "gfx.pose_commands_sample",
    "gfx.pose_param_specs",
    "gfx.pose_param_snapshot",
    "gfx.pose_param_values",
    "gfx.path_intersections",
    "gfx.path_self_intersections",
    "gfx.poisson_disc",
    "gfx.poisson_stipple_scene",
    "gfx.spring_trajectory",
    "gfx.music_fold_import_json",
    "gfx.music_fold_sample",
    "gfx.music_pulse",
    "gfx.music_fold_extent",
    "gfx.music_fold_frames",
  ]) {
    assert.ok(names.has(name), `${name} missing from baby.graphics`);
  }
});

test("pressure stroke produces deterministic editable outlines and scenes", () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  const outline = strokeOutline(points, [0, 1], 4);
  assert.equal(outline.length, 6);
  assert.deepEqual(outline, strokeOutline(points, [0, 1], 4));
  assert.ok(outline.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.ok(strokePathData(outline).startsWith("M"));
  assert.ok(strokePathData(outline).endsWith("Z"));

  const svg = call(named(GESTURE_FUNCTIONS, "gfx.stroke_svg"), [
    points as unknown as SimonValue,
    [0, 0.5, 1],
    4,
    "#112233",
    0.75,
  ]) as string;
  assert.ok(svg.includes('data-mark="pressure-stroke"'));
  assert.ok(svg.includes('fill="#112233"'));
  assert.ok(svg.includes('opacity="0.75"'));

  const scene = call(named(GESTURE_FUNCTIONS, "gfx.stroke_scene"), [
    points as unknown as SimonValue,
    [0.5],
    4,
    "#112233",
    1,
  ]) as unknown as { elements: Array<{ shape: string; points: unknown[] }> };
  assert.equal(scene.elements[0]!.shape, "polygon");
  assert.equal(scene.elements[0]!.points.length, 6);

  assert.throws(
    () => call(named(GESTURE_FUNCTIONS, "gfx.stroke_outline"), [points as unknown as SimonValue, [0, 1.2], 4]),
    DataBoundaryError,
  );
  assert.throws(
    () => call(named(GESTURE_FUNCTIONS, "gfx.stroke_outline"), [points as unknown as SimonValue, [0, 0.5, 0.6, 0.7], 4]),
    DataBoundaryError,
  );
  assert.throws(
    () => call(named(GESTURE_FUNCTIONS, "gfx.stroke_outline"), [
      Array.from({ length: MAX_STROKE_SAMPLES + 1 }, (_, i) => ({ x: i, y: 0 })) as unknown as SimonValue,
      0.5,
      4,
    ]),
    DataBoundaryError,
  );
});

test("Graphics consumes Maths Poisson-disc sampling and critically damped springs", () => {
  assert.ok(BABY_MATHS_CONTRIBUTION.overlays["maths.poisson_disc"]);
  assert.ok(BABY_MATHS_CONTRIBUTION.overlays["maths.spring"]);

  const poisson = call(named(GENERATIVE_FUNCTIONS, "gfx.poisson_disc"), [
    200, 120, 18, 42, 500, 100_000, false,
  ]) as unknown as {
    points: Array<{ x: number; y: number }>;
    accepted: number;
    attempts: number;
    exhausted: boolean;
  };
  assert.ok(poisson.accepted > 10);
  assert.equal(poisson.accepted, poisson.points.length);
  assert.ok(poisson.attempts > 0);
  for (let i = 0; i < poisson.points.length; i++) {
    const p = poisson.points[i]!;
    assert.ok(p.x >= 0 && p.x < 200 && p.y >= 0 && p.y < 120);
    for (let j = 0; j < i; j++) {
      const q = poisson.points[j]!;
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 18 - 1e-9);
    }
  }
  const replay = call(named(GENERATIVE_FUNCTIONS, "gfx.poisson_disc"), [
    200, 120, 18, 42, 500, 100_000, false,
  ]) as unknown as typeof poisson;
  assert.deepEqual(replay, poisson);
  const stipple = call(named(GENERATIVE_FUNCTIONS, "gfx.poisson_stipple_scene"), [
    200, 120, 18, 42, 100, 100_000, false, 2.5, "#123456", 0.8, "none",
  ]) as unknown as TestScene;
  assert.equal(stipple.kind, "scene");
  assert.ok(stipple.elements.length > 10);
  assert.ok(stipple.elements.every((el) => el.shape === "circle" && el.r === 2.5));

  const spring = call(named(GENERATIVE_FUNCTIONS, "gfx.spring_trajectory"), [
    0, 1, 0, 0.35, 1 / 60, 240, 1, -1,
  ]) as unknown as {
    xs: number[];
    vs: number[];
    settledStep: number;
    clamped: boolean;
    clampedCount: number;
    method: string;
  };
  assert.equal(spring.xs.length, 241);
  assert.equal(spring.xs[0], 0);
  assert.ok(Math.abs(spring.xs[240]! - 1) < 1e-4);
  assert.ok(spring.settledStep >= 0);
  assert.equal(spring.clamped, false);
  assert.equal(spring.clampedCount, 0);
  assert.match(spring.method, /response=1/);

  const quicker = call(named(GENERATIVE_FUNCTIONS, "gfx.spring_trajectory"), [
    0, 1, 0, 0.35, 1 / 60, 10, 2, -1,
  ]) as unknown as { xs: number[] };
  assert.ok(quicker.xs[10]! > spring.xs[10]!);

  const capped = call(named(GENERATIVE_FUNCTIONS, "gfx.spring_trajectory"), [
    0, 100, 0, 0.35, 1 / 60, 60, 1, 0.5,
  ]) as unknown as { vs: number[]; clamped: boolean; clampedCount: number; clampedSteps: number[] };
  assert.equal(capped.clamped, true);
  assert.ok(capped.clampedCount > 0);
  assert.deepEqual(capped.clampedSteps.slice(0, 3), [1, 2, 3]);
  assert.ok(capped.vs.every((v) => Math.abs(v) <= 0.500000001));
});

test("Graphics consumes Maths arc-length resampling and planar predicates without a private engine", () => {
  assert.ok(BABY_MATHS_CONTRIBUTION.overlays["maths.curves"]);
  assert.ok(BABY_MATHS_CONTRIBUTION.overlays["maths.planar_predicates"]);
  const path = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  const sampled = call(named(GESTURE_FUNCTIONS, "gfx.path_resample"), [
    path as unknown as SimonValue,
    5,
    false,
  ]) as unknown as Array<Record<string, number>>;
  assert.equal(sampled.length, 5);
  assert.deepEqual(sampled.map((p) => p.distance), [0, 5, 10, 15, 20]);
  assert.deepEqual(
    sampled.map((p) => [p.x, p.y]),
    [[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]],
  );
  assert.deepEqual(
    [sampled[1]!.tangentX, sampled[1]!.tangentY, sampled[1]!.normalX, sampled[1]!.normalY],
    [1, 0, 0, 1],
  );

  const evenScene = call(named(GESTURE_FUNCTIONS, "gfx.stroke_scene_even"), [
    path as unknown as SimonValue,
    [0.2, 0.7, 1],
    6,
    "#224466",
    0.8,
    16,
    false,
  ]) as unknown as TestScene;
  assert.equal(evenScene.elements[0]!.shape, "polygon");
  assert.equal((evenScene.elements[0]!.points as unknown[]).length, 32);

  const hits = call(named(GESTURE_FUNCTIONS, "gfx.path_intersections"), [
    [{ x: 0, y: 0 }, { x: 10, y: 10 }] as unknown as SimonValue,
    [{ x: 0, y: 10 }, { x: 10, y: 0 }] as unknown as SimonValue,
    1e-9,
    false,
    false,
  ]) as unknown as Array<Record<string, number | string>>;
  assert.equal(hits.length, 1);
  assert.deepEqual(
    { x: hits[0]!.x, y: hits[0]!.y, kind: hits[0]!.kind },
    { x: 5, y: 5, kind: "point" },
  );

  const bowTie = [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
    { x: 10, y: 0 },
  ];
  const selfHits = call(named(GESTURE_FUNCTIONS, "gfx.path_self_intersections"), [
    bowTie as unknown as SimonValue,
    1e-9,
    false,
  ]) as unknown as Array<Record<string, number | string>>;
  assert.equal(selfHits.length, 1);
  assert.deepEqual(
    { x: selfHits[0]!.x, y: selfHits[0]!.y, a: selfHits[0]!.segmentA, b: selfHits[0]!.segmentB },
    { x: 5, y: 5, a: 0, b: 2 },
  );
  const triangle = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
  const clean = call(named(GESTURE_FUNCTIONS, "gfx.path_self_intersections"), [
    triangle as unknown as SimonValue,
    1e-9,
    true,
  ]) as unknown as unknown[];
  assert.deepEqual(clean, []);
  assert.throws(
    () => call(named(GESTURE_FUNCTIONS, "gfx.path_resample"), [path as unknown as SimonValue, 0, false]),
    DataBoundaryError,
  );
});

test("composition preserves named layers, affine transforms, opacity and bounded contact/showreel output", () => {
  const base = plainScene("#123456");
  const over = plainScene("#abcdef");
  const identity = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
  const svg = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_composite"), [
    200,
    100,
    "none",
    [
      { name: "base", scene: base as unknown as SimonValue, opacity: 1, matrix: identity },
      {
        name: "over",
        scene: over as unknown as SimonValue,
        opacity: 0.5,
        matrix: { ...identity, tx: 10, ty: 20 },
      },
    ] as unknown as SimonValue,
  ]) as string;
  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.includes('data-layer="base"'));
  assert.ok(svg.includes('data-layer="over"'));
  assert.ok(svg.includes('opacity="0.5"'));
  assert.ok(svg.includes("matrix(1 0 0 1 10 20)"));
  assert.ok(svg.length <= MAX_COMPOSITE_CHARS);

  const faded = call(named(COMPOSITION_FUNCTIONS, "gfx.scene_opacity"), [
    base as unknown as SimonValue,
    0.25,
  ]) as unknown as { elements: Array<{ opacity: number }> };
  assert.equal(faded.elements[0]!.opacity, 0.25);
  assert.equal((base.elements[0] as unknown as { opacity: number }).opacity, 1, "source scene is not mutated");

  const path = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }];
  const stamped = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_stamp"), [
    100,
    100,
    "none",
    path as unknown as SimonValue,
    base as unknown as SimonValue,
    1,
    0.5,
    true,
  ]) as string;
  assert.equal((stamped.match(/data-stamp=/g) ?? []).length, 3);
  assert.ok(stamped.includes("rotate(0)"));

  const sheet = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_contact_sheet"), [
    [base as unknown as SimonValue, over as unknown as SimonValue],
    120,
    90,
    100,
    80,
    2,
    4,
    "none",
  ]) as string;
  assert.equal((sheet.match(/data-frame=/g) ?? []).length, 2);
  assert.ok(sheet.includes(">01</text>"));
  assert.ok(sheet.includes(">02</text>"));

  const reel = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_showreel"), [
    [base as unknown as SimonValue, over as unknown as SimonValue],
    100,
    80,
    2,
    "none",
    true,
  ]) as string;
  assert.ok(reel.includes("begin=\"0s\""));
  assert.match(reel, /dur="1(?:\.0+)?s"/);
  assert.ok(reel.includes("repeatCount=\"indefinite\""));
  assert.equal((reel.match(/data-frame=/g) ?? []).length, 2);

  const once = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_showreel"), [
    [base as unknown as SimonValue, over as unknown as SimonValue],
    100,
    80,
    2,
    "none",
    false,
  ]) as string;
  assert.equal((once.match(/data-frame=/g) ?? []).length, 2);
  assert.ok(once.includes(`<g data-frame="0" opacity="1">`), "the first frame is a useful static poster");
  assert.ok(!once.includes("repeatCount=\"indefinite\""));
  assert.ok(once.includes("repeatCount=\"1\" fill=\"freeze\""));
  assert.ok(once.includes("values=\"0;1\" keyTimes=\"0;0.500000\""));

  const textScene = mkScene("none", [
    mkEl({ shape: "text", x: 5, y: 20, content: "<editable>", size: 12, fill: "#112233", opacity: 1 }),
  ]);
  const textSvg = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_showreel"), [
    [textScene as unknown as SimonValue], 100, 80, 1, "none", false,
  ]) as string;
  assert.ok(textSvg.includes("font-family=\"serif\""));
  assert.ok(textSvg.includes(">&lt;editable&gt;</text>"));
});

test("Sound fold adapter normalises structural data, exact timing and deterministic samples", () => {
  const fold = importSoundAnimationFold(rawFold);
  assert.equal(fold.kind, "graphics_music_fold");
  assert.equal(fold.contract, GRAPHICS_MUSIC_FOLD_CONTRACT);
  assert.equal(fold.sourceDigest, digest);
  assert.equal(fold.bpm, 120);
  assert.equal(fold.beatsPerBar, 4);
  assert.equal(fold.extentBeats.n, 8);
  assert.equal(fold.extentBeats.d, 1);
  assert.equal(fold.bars.length, 2);
  assert.equal(fold.events.length, 2);
  assert.equal(fold.contour.length, 2);
  assert.equal(fold.contour[1]!.beat.n, 3);
  assert.equal(fold.contour[1]!.beat.d, 2);
  assert.equal(fold.contour[1]!.value, 1);
  assert.equal(fold.phrases.length, 2);
  assert.equal(fold.phrases[0]!.reason, "rest");
  assert.equal(fold.phrases[1]!.reason, "tail");
  assert.equal(fold.sections.length, 1);
  assert.ok(isNormalizedMusicFold(fold));
  assert.equal(isNormalizedMusicFold(rawFold), false);

  const at = (n: number, d = 1) => sampleMusicFold(fold, { n, d });
  const onset = at(0);
  assert.equal(onset.barIndex, 0);
  assert.equal(onset.eventIndex, 0);
  assert.equal(onset.eventGate, 1);
  assert.equal(onset.velocity01, 0.5);
  assert.equal(onset.chordSymbol, "C");
  assert.equal(onset.sectionIndex, 0);
  assert.equal(onset.phraseIndex, 0);
  assert.equal(onset.inRange, true);

  const mid = at(3, 2);
  assert.equal(mid.eventIndex, 1);
  assert.equal(mid.eventGate, 1, "zero-duration event is a discrete onset");
  assert.equal(mid.velocity01, 0.9);
  assert.equal(mid.contourSlope, 1);
  assert.equal(mid.contour, 1);
  assert.equal(mid.voiceLeadingCost, 2.5);
  assert.equal(mid.sectionIndex, 0);
  assert.equal(mid.sectionPhase, 0.375);
  assert.equal(mid.phraseIndex, 0);

  const late = at(6);
  assert.equal(late.barIndex, 1);
  assert.equal(late.barPhase, 0.5);
  assert.equal(late.beatInBar, 2);
  assert.equal(late.harmonicTension01, 0.6);
  assert.equal(late.rootMotionSemi, 7);
  assert.equal(late.sectionIndex, -1);
  assert.equal(late.phraseIndex, 1);
  assert.equal(late.eventGate, 0);
  assert.equal(late.pulse01, 0);
  const tail = at(13, 8);
  assert.ok(tail.pulse01 > 0, "release tail remains visible after onset");
  assert.ok(tail.pulse01 < 0.9);

  const end = at(8);
  assert.equal(end.barIndex, 1);
  assert.equal(end.barPhase, 1);
  assert.equal(end.phraseIndex, 1);
  assert.equal(end.phrasePhase, 1);
  assert.equal(end.inRange, true);
  assert.equal(at(9).inRange, false);

  const first = sampleMusicFold(fold, { n: 17, d: 8 });
  const second = sampleMusicFold(fold, { n: 17, d: 8 });
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(first), JSON.stringify(second));

  const json = JSON.stringify(rawFold);
  const imported = call(named(MUSIC_FUNCTIONS, "gfx.music_fold_import_json"), [json]) as unknown as typeof fold;
  assert.deepEqual(imported, fold);
  const extent = call(named(MUSIC_FUNCTIONS, "gfx.music_fold_extent"), [fold as unknown as SimonValue]);
  assert.equal((extent as { n: number }).n, 8);
  assert.equal((extent as { d: number }).d, 1);
  const frames = call(named(MUSIC_FUNCTIONS, "gfx.music_fold_frames"), [fold as unknown as SimonValue, 2]);
  assert.equal(frames, 16);
  const pulse = call(named(MUSIC_FUNCTIONS, "gfx.music_pulse"), [
    fold as unknown as SimonValue,
    { n: 3, d: 2 } as unknown as SimonValue,
    { n: 1, d: 32 } as unknown as SimonValue,
    { n: 1, d: 4 } as unknown as SimonValue,
  ]);
  assert.ok(Math.abs((pulse as number) - 0.225) < 1e-12);
});

test("adapter consumes real buildAnimationFold output from Sound without importing Sound", () => {
  const real = JSON.parse(
    readFileSync("tests/fixtures/sound-animation-fold-v1.json", "utf8"),
  ) as Parameters<typeof importSoundAnimationFold>[0];
  const fold = importSoundAnimationFold(real);
  assert.equal(fold.contract, GRAPHICS_MUSIC_FOLD_CONTRACT);
  assert.equal(fold.sourceDigest, (real as { provenance: { digest: string } }).provenance.digest);
  assert.match(fold.sourceDigest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(fold.bpm, 120);
  assert.equal(fold.beatsPerBar, 4);
  assert.equal(fold.bars.length, 2);
  assert.equal(fold.sections.length, 2);
  assert.equal(fold.sections[0]!.label, "A");
  assert.equal(fold.sections[1]!.label, "B");
  assert.ok(fold.events.length > 0);
  assert.ok(fold.contour.length > 0);
  assert.ok(fold.phrases.length > 0);

  for (const bar of fold.bars) {
    const atStart = sampleMusicFold(fold, bar.startBeat);
    assert.equal(atStart.barIndex, bar.index);
    assert.equal(atStart.barPhase, 0);
  }
  for (const event of fold.events) {
    const atOnset = sampleMusicFold(fold, event.beat);
    assert.equal(atOnset.eventAgeBeats, 0);
    assert.equal(atOnset.eventGate, 1);
    assert.ok(atOnset.pulse01 >= 0 && atOnset.pulse01 <= 1);
    assert.ok(Number.isFinite(atOnset.contour));
    assert.ok(atOnset.contour >= -1 && atOnset.contour <= 1);
    assert.equal(atOnset.sectionIndex >= 0, true);
  }
  const halfway = sampleMusicFold(
    fold,
    makeRat(fold.extentBeats.n, fold.extentBeats.d * 2),
  );
  assert.equal(halfway.inRange, true);
  assert.equal(sampleMusicFold(fold, fold.extentBeats).inRange, true);
  const past = sampleMusicFold(
    fold,
    makeRat(fold.extentBeats.n + fold.extentBeats.d, fold.extentBeats.d),
  );
  assert.equal(past.inRange, false);
  assert.deepEqual(importSoundAnimationFold(real), fold);
  assert.equal(JSON.stringify(importSoundAnimationFold(real)), JSON.stringify(fold));
});

test("Sound fold adapter rejects contract drift and non-canonical or unbounded values", () => {
  assert.throws(
    () => importSoundAnimationFold({ ...rawFold, contract: "baby.sound.animation_fold.v2" }),
    DataBoundaryError,
  );
  assert.throws(
    () => importSoundAnimationFold({
      ...rawFold,
      provenance: { ...rawFold.provenance, digest: "sha256:ABC" },
    }),
    DataBoundaryError,
  );
  assert.throws(
    () => importSoundAnimationFold({
      ...rawFold,
      events: [{ ...rawFold.events[0]!, beat: { n: 1, d: 0 } }],
    }),
    DataBoundaryError,
  );
  assert.throws(
    () => importSoundAnimationFold({
      ...rawFold,
      events: Array.from({ length: 1025 }, () => rawFold.events[0]),
    }),
    DataBoundaryError,
  );
  assert.throws(
    () => importSoundAnimationFold({ ...rawFold, sections: [{ label: "", startBeat: { n: 0, d: 1 }, durationBeats: { n: 1, d: 1 } }] }),
    DataBoundaryError,
  );
  assert.throws(
    () => importSoundAnimationFold({ ...rawFold, timing: { ...rawFold.timing, rational: "decimal" } }),
    DataBoundaryError,
  );
  assert.throws(
    () => importSoundAnimationFold({ ...rawFold, provenance: { ...rawFold.provenance, deterministic: false } }),
    DataBoundaryError,
  );
});

test("composition and gesture bounds refuse rather than truncate", () => {
  const base = plainScene();
  assert.throws(
    () => call(named(COMPOSITION_FUNCTIONS, "gfx.svg_composite"), [
      100,
      100,
      "none",
      Array.from({ length: 25 }, (_, i) => ({
        name: `layer${i}`,
        scene: base as unknown as SimonValue,
        opacity: 1,
        matrix: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
      })) as unknown as SimonValue,
    ]),
    DataBoundaryError,
  );
  assert.throws(
    () => call(named(COMPOSITION_FUNCTIONS, "gfx.svg_stamp"), [
      100,
      100,
      "none",
      Array.from({ length: 128 }, (_, i) => ({ x: i, y: 0 })) as unknown as SimonValue,
      base as unknown as SimonValue,
      1,
      1,
      false,
    ]),
    DataBoundaryError,
  );
});