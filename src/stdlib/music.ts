import { DataBoundaryError } from "../core/data.js";
import { makeRat } from "../core/rational.js";
import { PureLibrary, SimonValue, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../core/types.js";

const JUST_5_LIMIT_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];
const JUST_5_LIMIT_NUMS: readonly [number, number][] = [
  [1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3],
  [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8],
];
const TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
const TYPE_WRAP = typeRecord({ pc: TYPE_NUM, octave: TYPE_NUM });

function requireSafeInt(v: number, label: string): number {
  if (!Number.isSafeInteger(v)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a safe integer, got ${v}`);
  }
  return v === 0 ? 0 : v;
}

export const STD_MUSIC: PureLibrary = {
  id: "std.music",
  version: "1",
  functions: [
    {
      name: "music.scale_degree",
      library: "std.music",
      version: "1",
      params: [{ name: "root_step", type: TYPE_NUM }, { name: "intervals", type: typeList(TYPE_NUM) }, { name: "degree", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Map integer scale degree (12-step octave wrap) to integer pitch step",
      impl: ([rootRaw, intervalsRaw, degRaw], ctx) => {
        const root = requireSafeInt(rootRaw as number, "root_step");
        const intervals = intervalsRaw as readonly number[];
        const deg = requireSafeInt(degRaw as number, "degree");
        if (intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_degree requires non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        for (let i = 0; i < intervals.length; i++) {
          requireSafeInt(intervals[i]!, `intervals[${i}]`);
        }
        const n = intervals.length;
        const octave = Math.floor(deg / n);
        const idx = ((deg % n) + n) % n;
        const step = root + octave * 12 + intervals[idx]!;
        return requireSafeInt(step, "music.scale_degree result");
      },
    },
    {
      name: "music.scale_degree_edo",
      library: "std.music",
      version: "1",
      params: [
        { name: "root_step", type: TYPE_NUM },
        { name: "intervals", type: typeList(TYPE_NUM) },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "degree", type: TYPE_NUM },
      ],
      returnType: TYPE_NUM,
      summary: "Map integer scale degree with explicit octave_steps division to integer pitch step",
      impl: ([rootRaw, intervalsRaw, octRaw, degRaw], ctx) => {
        const root = requireSafeInt(rootRaw as number, "root_step");
        const intervals = intervalsRaw as readonly number[];
        const octaveSteps = requireSafeInt(octRaw as number, "octave_steps");
        const deg = requireSafeInt(degRaw as number, "degree");
        if (octaveSteps <= 0 || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_degree_edo requires positive octave_steps and non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        for (let i = 0; i < intervals.length; i++) {
          requireSafeInt(intervals[i]!, `intervals[${i}]`);
        }
        const n = intervals.length;
        const octave = Math.floor(deg / n);
        const idx = ((deg % n) + n) % n;
        const step = root + octave * octaveSteps + intervals[idx]!;
        return requireSafeInt(step, "music.scale_degree_edo result");
      },
    },
    {
      name: "music.transpose",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "shift", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Transpose integer pitch step by integer shift",
      impl: ([stepRaw, shiftRaw]) => {
        const s = requireSafeInt(stepRaw as number, "step") + requireSafeInt(shiftRaw as number, "shift");
        return requireSafeInt(s, "music.transpose result");
      },
    },
    {
      name: "music.invert",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "axis", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Invert integer pitch step around integer axis (2 * axis - step)",
      impl: ([stepRaw, axisRaw]) => {
        const s = 2 * requireSafeInt(axisRaw as number, "axis") - requireSafeInt(stepRaw as number, "step");
        return requireSafeInt(s, "music.invert result");
      },
    },
    {
      name: "music.step_to_midi",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "tuning", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Convert integer step (0 = C4 = MIDI 60) to MIDI note [0..127] under explicit tuning",
      impl: ([stepRaw, tuningRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const tuning = tuningRaw as string;
        if (tuning !== "12-edo") {
          throw new DataBoundaryError("UNSUPPORTED_TUNING", `music.step_to_midi only supports '12-edo', got '${tuning}'`);
        }
        const midi = 60 + step;
        if (midi < 0 || midi > 127) {
          throw new DataBoundaryError("OUT_OF_RANGE", `MIDI note ${midi} outside [0, 127]`);
        }
        return midi;
      },
    },
    {
      name: "music.step_to_hz",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "tuning", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Convert integer step (0 = C4 = 261.625565 Hz) to frequency in Hz under '12-edo', '19-edo', '31-edo', or 'just-5limit'",
      impl: ([stepRaw, tuningRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const tuning = tuningRaw as string;
        const c4 = 440 * Math.pow(2, -9 / 12);
        let hz: number;
        if (tuning === "12-edo") hz = c4 * Math.pow(2, step / 12);
        else if (tuning === "19-edo") hz = c4 * Math.pow(2, step / 19);
        else if (tuning === "31-edo") hz = c4 * Math.pow(2, step / 31);
        else if (tuning === "just-5limit") {
          const oct = Math.floor(step / 12);
          const idx = ((step % 12) + 12) % 12;
          hz = c4 * Math.pow(2, oct) * JUST_5_LIMIT_RATIOS[idx]!;
        } else {
          throw new DataBoundaryError("UNSUPPORTED_TUNING", `Unsupported tuning '${tuning}'`);
        }
        if (!Number.isFinite(hz) || hz <= 0) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", `music.step_to_hz(${step}, '${tuning}') out of finite positive range`);
        }
        return hz;
      },
    },
    {
      name: "music.wrap_step",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "octave_steps", type: TYPE_NUM }],
      returnType: TYPE_WRAP,
      summary: "Euclidean pitch-class and octave decomposition { pc, octave } for explicit octave_steps",
      impl: ([stepRaw, octRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const s = requireSafeInt(octRaw as number, "octave_steps");
        if (s <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "octave_steps must be positive");
        const octave = Math.floor(step / s);
        const pc = ((step % s) + s) % s;
        return Object.freeze(Object.assign(Object.create(null), { pc: pc === 0 ? 0 : pc, octave: octave === 0 ? 0 : octave }));
      },
    },
    {
      name: "music.cents_of",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "tuning", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Pitch in cents relative to step 0 under explicit tuning",
      impl: ([stepRaw, tuningRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const tuning = tuningRaw as string;
        if (tuning === "12-edo") return (step * 1200) / 12;
        if (tuning === "19-edo") return (step * 1200) / 19;
        if (tuning === "31-edo") return (step * 1200) / 31;
        if (tuning === "just-5limit") {
          const oct = Math.floor(step / 12);
          const idx = ((step % 12) + 12) % 12;
          return 1200 * (oct + Math.log2(JUST_5_LIMIT_RATIOS[idx]!));
        }
        throw new DataBoundaryError("UNSUPPORTED_TUNING", `Unsupported tuning '${tuning}'`);
      },
    },
    {
      name: "music.just_ratio",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }],
      returnType: TYPE_RAT,
      summary: "Exact rational frequency ratio relative to step 0 in 5-limit just intonation",
      impl: ([stepRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const oct = Math.floor(step / 12);
        const idx = ((step % 12) + 12) % 12;
        const [rn, rd] = JUST_5_LIMIT_NUMS[idx]!;
        if (oct >= 0) {
          if (oct > 40) throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Octave shift overflows safe integer");
          return makeRat(rn * (2 ** oct), rd) as unknown as SimonValue;
        }
        if (-oct > 40) throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Octave shift overflows safe integer");
        return makeRat(rn, rd * (2 ** (-oct))) as unknown as SimonValue;
      },
    },
    {
      name: "music.degree_of_step",
      library: "std.music",
      version: "1",
      params: [
        { name: "root_step", type: TYPE_NUM },
        { name: "intervals", type: typeList(TYPE_NUM) },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "step", type: TYPE_NUM },
      ],
      returnType: TYPE_NUM,
      summary: "Inverse of music.scale_degree_edo: find degree for step or throw NOT_IN_SCALE",
      impl: ([rootRaw, intervalsRaw, octRaw, stepRaw], ctx) => {
        const root = requireSafeInt(rootRaw as number, "root_step");
        const intervals = intervalsRaw as readonly number[];
        const s = requireSafeInt(octRaw as number, "octave_steps");
        const step = requireSafeInt(stepRaw as number, "step");
        if (s <= 0 || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.degree_of_step requires positive octave_steps and non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        const rel = step - root;
        const oct = Math.floor(rel / s);
        const pc = ((rel % s) + s) % s;
        const idx = intervals.indexOf(pc);
        if (idx === -1) {
          throw new DataBoundaryError("NOT_IN_SCALE", `Step ${step} (pc=${pc}) is not in scale`);
        }
        const deg = oct * intervals.length + idx;
        return deg === 0 ? 0 : deg;
      },
    },
    {
      name: "music.cents_of_edo",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "octave_steps", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Pitch in cents relative to step 0 in arbitrary N-EDO (octave_steps > 0)",
      impl: ([stepRaw, octRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const s = requireSafeInt(octRaw as number, "octave_steps");
        if (s <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "octave_steps must be positive");
        const c = (step * 1200) / s;
        if (!Number.isFinite(c)) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", `music.cents_of_edo(${step}, ${s}) produced non-finite result`);
        }
        return c === 0 ? 0 : c;
      },
    },
    {
      name: "music.step_to_hz_edo",
      library: "std.music",
      version: "1",
      params: [
        { name: "step", type: TYPE_NUM },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "ref_hz", type: TYPE_NUM },
      ],
      returnType: TYPE_NUM,
      summary: "Convert integer step to Hz in arbitrary N-EDO relative to ref_hz at step 0",
      impl: ([stepRaw, octRaw, refRaw]) => {
        const step = requireSafeInt(stepRaw as number, "step");
        const s = requireSafeInt(octRaw as number, "octave_steps");
        const refHz = refRaw as number;
        if (s <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "octave_steps must be positive");
        if (!Number.isFinite(refHz) || refHz <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `ref_hz must be finite and positive, got ${refHz}`);
        }
        const hz = refHz * Math.pow(2, step / s);
        if (!Number.isFinite(hz) || hz <= 0) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", `music.step_to_hz_edo(${step}, ${s}, ${refHz}) out of finite positive range`);
        }
        return hz;
      },
    },
    {
      name: "music.scale_chord",
      library: "std.music",
      version: "1",
      params: [
        { name: "root_step", type: TYPE_NUM },
        { name: "intervals", type: typeList(TYPE_NUM) },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "degree", type: TYPE_NUM },
      ],
      returnType: typeList(TYPE_NUM),
      summary: "Build a diatonic triad (degrees +0, +2, +4) in arbitrary N-EDO",
      impl: ([rootRaw, intervalsRaw, octRaw, degRaw], ctx) => {
        const root = requireSafeInt(rootRaw as number, "root_step");
        const intervals = intervalsRaw as readonly number[];
        const octaveSteps = requireSafeInt(octRaw as number, "octave_steps");
        const deg = requireSafeInt(degRaw as number, "degree");
        if (octaveSteps <= 0 || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_chord requires positive octave_steps and non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        ctx.alloc(1);
        for (let i = 0; i < intervals.length; i++) requireSafeInt(intervals[i]!, `intervals[${i}]`);
        const n = intervals.length;
        const out = [0, 2, 4].map((offset) => {
          const d = deg + offset;
          const oct = Math.floor(d / n);
          const idx = ((d % n) + n) % n;
          return requireSafeInt(root + oct * octaveSteps + intervals[idx]!, "chord step");
        });
        return Object.freeze(out);
      },
    },
    {
      name: "music.voice_lead",
      library: "std.music",
      version: "1",
      params: [
        { name: "from_steps", type: typeList(TYPE_NUM) },
        { name: "to_steps", type: typeList(TYPE_NUM) },
      ],
      returnType: typeRecord({ cost: TYPE_NUM, steps: typeList(TYPE_NUM) }),
      summary: "Economical sorted L1 voice-leading assignment from from_steps to to_steps",
      impl: ([fromRaw, toRaw], ctx) => {
        const from = (fromRaw as readonly number[]).map((x) => requireSafeInt(x, "from_step"));
        const to = (toRaw as readonly number[]).map((x) => requireSafeInt(x, "to_step"));
        if (from.length !== to.length) {
          throw new DataBoundaryError("LENGTH_MISMATCH", `music.voice_lead requires equal voice counts (${from.length} != ${to.length})`);
        }
        ctx.burnFuel(Math.max(1, from.length * 2));
        ctx.alloc(2);
        const fromIdx = from.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
        const toSorted = to.slice().sort((a, b) => a - b);
        const assigned = new Array<number>(from.length);
        let cost = 0;
        for (let k = 0; k < fromIdx.length; k++) {
          const src = fromIdx[k]!;
          const dst = toSorted[k]!;
          assigned[src.i] = dst;
          cost += Math.abs(dst - src.v);
        }
        return Object.freeze(Object.assign(Object.create(null), { cost, steps: Object.freeze(assigned) })) as unknown as SimonValue;
      },
    },
  ],
};
