/*
 * Simon Baby Graphics — keyframe/timeline animation helpers.
 *
 * Pure keyframe evaluation over bounded tracks (aligned with the shared
 * Timebase: hosts drive frames; the interpreter never runs in a callback).
 * Frame-driven scene transforms bake affine matrices into scene geometry so
 * every frame remains an editable graphic_scene.
 *
 * Clean-room MIT; deterministic; bounded.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { assertFinite, freezeRec } from "./color.js";
import { assertCount } from "./noise.js";
import { TYPE_SCENE, mkScene } from "./element.js";
import { assertCanonicalRat, assertPositiveRat, RatValue } from "../../core/rational.js";
import { quarterBeatsToSeconds, TYPE_RAT } from "../shared/contracts.js";

export const TYPE_KEY = typeRecord({ frame: TYPE_NUM, value: TYPE_NUM, ease: TYPE_TEXT });
export const TYPE_BEAT_KEY = typeRecord({ beat: TYPE_RAT, value: TYPE_NUM, ease: TYPE_TEXT });
export const TYPE_MAT2D = typeRecord({ a: TYPE_NUM, b: TYPE_NUM, c: TYPE_NUM, d: TYPE_NUM, tx: TYPE_NUM, ty: TYPE_NUM });

const MAX_KEYS = 256;

interface KeyRec { frame: number; value: number; ease: string }

function evalTrack(keys: readonly KeyRec[], frame: number): number {
  const sorted = keys.slice().sort((p, q) => p.frame - q.frame);
  if (frame <= sorted[0]!.frame) return sorted[0]!.value;
  const last = sorted[sorted.length - 1]!;
  if (frame >= last.frame) return last.value;
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i]!, b = sorted[i + 1]!;
    if (frame >= a.frame && frame <= b.frame) {
      const span = b.frame - a.frame;
      const t = span === 0 ? 0 : (frame - a.frame) / span;
      const e = a.ease;
      const w = e === "hold" ? 0 : e === "cosine" ? (1 - Math.cos(t * Math.PI)) / 2 : t;
      return a.value + (b.value - a.value) * w;
    }
  }
  return last.value;
}

function beatToFrame(beatRaw: unknown, tempoRaw: unknown, fpsRaw: unknown, label: string): number {
  const beat = assertCanonicalRat(beatRaw);
  if (beat.n < 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: beat must be non-negative`);
  }
  const tempo = assertPositiveRat(tempoRaw);
  const fps = assertFinite(fpsRaw, `${label}.fps`);
  if (fps <= 0 || fps > 240) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: fps must be in (0,240], got ${fps}`);
  }
  // exact rational beat -> seconds (shared Timebase arithmetic), then
  // deterministic IEEE division to a fractional frame
  const sec = quarterBeatsToSeconds(beat, tempo);
  return (sec.n * fps) / sec.d;
}

export const ANIMATION_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.keyframe_value",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "keys", type: typeList(TYPE_KEY) },
      { name: "frame", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary:
      "Evaluate a keyframe track at a frame: ease 'linear'|'hold'|'cosine'; clamps outside the key range; at most 256 keys",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const raw = args[0];
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_KEYS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.keyframe_value.keys must be 1..${MAX_KEYS} keys`);
      }
      const keys: KeyRec[] = raw.map((kRaw, i) => {
        const k = kRaw as KeyRec;
        const frame = assertFinite(k.frame, `gfx.keyframe_value.keys[${i}].frame`);
        const value = assertFinite(k.value, `gfx.keyframe_value.keys[${i}].value`);
        if (k.ease !== "linear" && k.ease !== "hold" && k.ease !== "cosine") {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.keyframe_value.keys[${i}].ease must be linear|hold|cosine`);
        }
        return { frame, value, ease: k.ease };
      });
      const frame = assertFinite(args[1], "gfx.keyframe_value.frame");
      return evalTrack(keys, frame);
    },
  },
  {
    name: "gfx.transform_scene",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "m", type: TYPE_MAT2D },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Bake an affine transform into scene geometry (text keeps its x/y translation); every frame stays an editable graphic_scene",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as {
        kind: string; background: string;
        elements: ReadonlyArray<Record<string, unknown>>;
      };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.transform_scene.scene must be a graphic_scene");
      }
      const m = args[1] as unknown as { a: number; b: number; c: number; d: number; tx: number; ty: number };
      for (const k of ["a", "b", "c", "d", "tx", "ty"] as const) {
        assertFinite(m[k], `gfx.transform_scene.m.${k}`);
      }
      const tp = (x: number, y: number): { x: number; y: number } => ({
        x: m.a * x + m.c * y + m.tx,
        y: m.b * x + m.d * y + m.ty,
      });
      const elements = scene.elements.map((elRaw) => {
        const e = elRaw as Record<string, unknown>;
        const shape = e.shape as string;
        if (shape === "text") {
          const p = tp(e.x as number, e.y as number);
          return freezeRec({ ...e, x: p.x, y: p.y });
        }
        if (shape === "line") {
          const p1 = tp(e.x1 as number, e.y1 as number);
          const p2 = tp(e.x2 as number, e.y2 as number);
          return freezeRec({ ...e, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
        }
        if (shape === "circle") {
          const p = tp(e.cx as number, e.cy as number);
          return freezeRec({ ...e, cx: p.x, cy: p.y, r: (e.r as number) * Math.abs(m.a || 1) });
        }
        if (shape === "polygon" || shape === "polyline") {
          const pts = (e.points as ReadonlyArray<{ x: number; y: number }>).map((pt) => freezeRec(tp(pt.x, pt.y)));
          return freezeRec({ ...e, points: Object.freeze(pts) });
        }
        // rect: transform corner; width/height scale without rotation support
        const p = tp(e.x as number, e.y as number);
        return freezeRec({
          ...e,
          x: p.x,
          y: p.y,
          width: (e.width as number) * Math.abs(m.a || 1),
          height: (e.height as number) * Math.abs(m.d || 1),
        });
      });
      return mkScene(scene.background, elements);
    },
  },
  {
    name: "gfx.track_sample",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "keys", type: typeList(TYPE_KEY) },
      { name: "fps", type: TYPE_NUM },
      { name: "tSec", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary: "Evaluate a keyframe track at a wall time (frame = fps * tSec), for external-signal-driven animation",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const raw = args[0];
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_KEYS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.track_sample.keys must be 1..${MAX_KEYS} keys`);
      }
      const fps = assertFinite(args[1], "gfx.track_sample.fps");
      if (fps <= 0 || fps > 240) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.track_sample.fps must be in (0,240], got ${fps}`);
      }
      const tSec = assertFinite(args[2], "gfx.track_sample.tSec");
      const keys: KeyRec[] = raw.map((kRaw, i) => {
        const k = kRaw as KeyRec;
        return {
          frame: assertFinite(k.frame, `gfx.track_sample.keys[${i}].frame`),
          value: assertFinite(k.value, `gfx.track_sample.keys[${i}].value`),
          ease: k.ease,
        };
      });
      return evalTrack(keys, fps * tSec);
    },
  },
  {
    name: "gfx.beat_to_frame",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "beat", type: TYPE_RAT },
      { name: "tempoBpm", type: TYPE_RAT },
      { name: "fps", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary:
      "Exact rational beat position (quarter-beats at tempoBpm) to fractional frame at fps; the conversion chain uses shared Timebase rational arithmetic",
    impl: (args: readonly SimonValue[]): SimonValue => {
      return beatToFrame(args[0], args[1], args[2], "gfx.beat_to_frame");
    },
  },
  {
    name: "gfx.beat_keyframe_value",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "keys", type: typeList(TYPE_BEAT_KEY) },
      { name: "tempoBpm", type: TYPE_RAT },
      { name: "fps", type: TYPE_NUM },
      { name: "beat", type: TYPE_RAT },
    ],
    returnType: TYPE_NUM,
    summary:
      "Evaluate a beat-domain keyframe track at a beat position: rhythm-driven animation for baby.sound/baby.connect signals; ease linear|hold|cosine; at most 256 keys",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const raw = args[0];
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_KEYS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.beat_keyframe_value.keys must be 1..${MAX_KEYS} keys`);
      }
      const keys = raw.map((kRaw, i) => {
        const k = kRaw as { beat: RatValue; value: number; ease: string };
        const frame = beatToFrame(k.beat, args[1], args[2], `gfx.beat_keyframe_value.keys[${i}].beat`);
        const value = assertFinite(k.value, `gfx.beat_keyframe_value.keys[${i}].value`);
        if (k.ease !== "linear" && k.ease !== "hold" && k.ease !== "cosine") {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.beat_keyframe_value.keys[${i}].ease must be linear|hold|cosine`);
        }
        return { frame, value, ease: k.ease };
      });
      const queryFrame = beatToFrame(args[3], args[1], args[2], "gfx.beat_keyframe_value.beat");
      return evalTrack(keys, queryFrame);
    },
  },
  {
    name: "gfx.frames_for_beats",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "beats", type: TYPE_RAT },
      { name: "tempoBpm", type: TYPE_RAT },
      { name: "fps", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary:
      "Whole frames covering a positive beat span at constant tempo (half-open render window, rounded up); bounded scheduling for hosts",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const span = assertCanonicalRat(args[0]);
      if (span.n <= 0) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.frames_for_beats.beats must be positive");
      }
      const tempo = assertPositiveRat(args[1]);
      const fps = assertFinite(args[2], "gfx.frames_for_beats.fps");
      if (fps <= 0 || fps > 240) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.frames_for_beats.fps must be in (0,240], got ${fps}`);
      }
      const sec = quarterBeatsToSeconds(span, tempo);
      return Math.ceil((sec.n * fps) / sec.d);
    },
  },
  {
    name: "gfx.event_fold_value",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "events", type: typeList(typeRecord({ beat: TYPE_RAT, value: TYPE_NUM })) },
      { name: "tempoBpm", type: TYPE_RAT },
      { name: "fps", type: TYPE_NUM },
      { name: "beat", type: TYPE_RAT },
    ],
    returnType: TYPE_NUM,
    summary:
      "Step-fold of {beat, value} events (e.g. baby.sound onsets/velocity) evaluated at a beat position: value of the last event at-or-before the beat, 0 before the first event; ties at the same beat resolve to the later event; at most 1024 events",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const raw = args[0];
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 1024) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.event_fold_value.events must be 1..1024 events");
      }
      const folded = raw.map((eRaw, i) => {
        const e = eRaw as { beat: RatValue; value: number };
        const frame = beatToFrame(e.beat, args[1], args[2], `gfx.event_fold_value.events[${i}].beat`);
        return { frame, value: assertFinite(e.value, `gfx.event_fold_value.events[${i}].value`) };
      }).sort((p, q) => p.frame - q.frame);
      const queryFrame = beatToFrame(args[3], args[1], args[2], "gfx.event_fold_value.beat");
      let out = 0;
      for (const e of folded) {
        if (e.frame <= queryFrame) out = e.value;
        else break;
      }
      return out;
    },
  },
]);
