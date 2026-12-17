import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM, TYPE_TEXT, typeList } from "../core/types.js";

const JUST_5_LIMIT_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];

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
  ],
};
