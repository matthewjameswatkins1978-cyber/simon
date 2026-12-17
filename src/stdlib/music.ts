import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM, TYPE_TEXT, typeList } from "../core/types.js";

const JUST_5_LIMIT_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];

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
      summary: "Map integer scale degree (including negative/octave wrap) to integer pitch step",
      impl: ([rootRaw, intervalsRaw, degRaw]) => {
        const root = rootRaw as number;
        const intervals = intervalsRaw as readonly number[];
        const deg = degRaw as number;
        if (!Number.isInteger(root) || !Number.isInteger(deg) || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_degree requires integer root/degree and non-empty intervals");
        }
        const n = intervals.length;
        const octave = Math.floor(deg / n);
        const idx = ((deg % n) + n) % n;
        const step = root + octave * 12 + intervals[idx]!;
        return step === 0 ? 0 : step;
      },
    },
    {
      name: "music.transpose",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "shift", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Transpose pitch step by integer shift",
      impl: ([step, shift]) => {
        const s = (step as number) + (shift as number);
        return s === 0 ? 0 : s;
      },
    },
    {
      name: "music.invert",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "axis", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Invert pitch step around axis (2 * axis - step)",
      impl: ([step, axis]) => {
        const s = 2 * (axis as number) - (step as number);
        return s === 0 ? 0 : s;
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
        const step = stepRaw as number;
        const tuning = tuningRaw as string;
        if (tuning !== "12-edo") {
          throw new DataBoundaryError("UNSUPPORTED_TUNING", `music.step_to_midi only supports '12-edo', got '${tuning}'`);
        }
        if (!Number.isInteger(step)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.step_to_midi requires integer step");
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
        const step = stepRaw as number;
        const tuning = tuningRaw as string;
        if (!Number.isInteger(step)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.step_to_hz requires integer step");
        }
        const c4 = 440 * Math.pow(2, -9 / 12);
        if (tuning === "12-edo") return c4 * Math.pow(2, step / 12);
        if (tuning === "19-edo") return c4 * Math.pow(2, step / 19);
        if (tuning === "31-edo") return c4 * Math.pow(2, step / 31);
        if (tuning === "just-5limit") {
          const oct = Math.floor(step / 12);
          const idx = ((step % 12) + 12) % 12;
          return c4 * Math.pow(2, oct) * JUST_5_LIMIT_RATIOS[idx]!;
        }
        throw new DataBoundaryError("UNSUPPORTED_TUNING", `Unsupported tuning '${tuning}'`);
      },
    },
  ],
};
