import { DataBoundaryError } from "../core/data.js";
import {
  PureFnContext,
  PureLibrary,
  SimonType,
  SimonValue,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
  typeVariant,
} from "../core/types.js";

export const VOICING_LIMITS = Object.freeze({
  maxVoices: 6,
  maxChords: 32,
  maxCandidatesPerChord: 256,
  maxCandidateWorkPerChord: 8_192,
  maxRawPitchClassesPerChord: 256,
  maxRawForbidParallel: 256,
  maxTransitions: 25_000,
  maxTrieWork: 100_000,
  maxCustomEdo: 1200,
});

export const DEFAULT_COST_MODEL = Object.freeze({
  motionWeight: 10,
  handWeight: 2,
  staticWeight: 1,
});

export interface VoiceSpecInput {
  readonly id: string;
  readonly min: number;
  readonly max: number;
  readonly maxLeap?: number;
}

export interface GuitarSpecInput {
  readonly openSteps: readonly number[];
  readonly maxFret: number;
  readonly maxSpan: number;
}

export interface VoicingStyleInput {
  readonly forbidParallelIntervals?: readonly number[];
  readonly maxSpacing?: number;
  readonly allowUnison?: boolean;
  readonly allowCrossing?: boolean;
  readonly motionWeight?: number;
  readonly handWeight?: number;
  readonly staticWeight?: number;
}

export type ExplicitTuningInput =
  | string
  | {
      readonly name: string;
      readonly octaveSteps: number;
    };

export interface ChordInput {
  readonly name?: string;
  readonly pcs: readonly number[];
}

export interface VoicingRequest {
  readonly tuning: ExplicitTuningInput;
  readonly voices: readonly VoiceSpecInput[];
  readonly chords: readonly (ChordInput | readonly number[])[];
  readonly style?: VoicingStyleInput;
  readonly guitar?: GuitarSpecInput;
}

export interface VoicingMeter {
  readonly burnFuel: (amount?: number) => void;
  readonly alloc: (count?: number) => void;
}

export interface NormalizedTuning {
  readonly name: string;
  readonly octaveSteps: number;
}

export interface VoicingStepResult {
  readonly chordIndex: number;
  readonly chordName: string;
  readonly steps: readonly number[];
  readonly frets: readonly number[];
  readonly span: number;
  readonly position: number;
  readonly staticCost: number;
}

export interface VoicingStats {
  readonly chords: number;
  readonly voices: number;
  readonly candidateCounts: readonly number[];
  readonly statesEvaluated: number;
  readonly transitionsTested: number;
  readonly transitionsPruned: number;
  readonly transitionsAccepted: number;
  readonly parallelRejected: number;
  readonly optimal: boolean;
}

export interface VoicingSolutionResult {
  readonly ok: true;
  readonly tuning: NormalizedTuning;
  readonly cost: number;
  readonly motionCost: number;
  readonly handCost: number;
  readonly staticCost: number;
  readonly steps: readonly (readonly number[])[];
  readonly frets: readonly (readonly number[])[];
  readonly chordDetails: readonly VoicingStepResult[];
  readonly stats: VoicingStats;
}

export interface VoicingFailureResult {
  readonly ok: false;
  readonly code: VoicingErrorCode;
  readonly message: string;
}

export type VoicingSolveOutcome = VoicingSolutionResult | VoicingFailureResult;

export interface VoicingViolation {
  readonly kind: string;
  readonly chordIndex: number;
  readonly voiceIndex: number;
  readonly otherVoiceIndex: number;
  readonly detail: string;
}

export interface VoicingValidationResult {
  readonly ok: true;
  readonly valid: boolean;
  readonly cost: number;
  readonly motionCost: number;
  readonly handCost: number;
  readonly staticCost: number;
  readonly violations: readonly VoicingViolation[];
}

export type VoicingValidationOutcome = VoicingValidationResult | VoicingFailureResult;

export type VoicingErrorCode =
  | "INVALID_TUNING"
  | "INVALID_VOICES"
  | "INVALID_CHORDS"
  | "INVALID_STYLE"
  | "INVALID_GUITAR"
  | "EMPTY_CANDIDATE_SET"
  | "CANDIDATE_LIMIT"
  | "TRANSITION_LIMIT"
  | "INFEASIBLE"
  | "INVALID_STEPS"
  | "NUMERIC_OVERFLOW";

const BUILTIN_TUNINGS = new Map<string, number>([
  ["12-edo", 12],
  ["19-edo", 19],
  ["31-edo", 31],
]);

const NOOP_METER: VoicingMeter = {
  burnFuel: () => {},
  alloc: () => {},
};

const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIG = BigInt(Number.MIN_SAFE_INTEGER);
const F64_BUF = new ArrayBuffer(8);
const F64_VIEW = new DataView(F64_BUF);

function isInt(x: unknown): x is number {
  return typeof x === "number" && Number.isSafeInteger(x);
}

function posMod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

function normZero(n: number): number {
  return n === 0 ? 0 : n;
}

function fail(code: VoicingErrorCode, message: string): VoicingFailureResult {
  return { ok: false, code, message };
}

function floorDivBig(a: bigint, b: bigint): bigint {
  return a >= 0n ? a / b : -((-a + b - 1n) / b);
}

function ceilDivBig(a: bigint, b: bigint): bigint {
  return a >= 0n ? (a + b - 1n) / b : -((-a) / b);
}

function safeAbsDiffInt(a: number, b: number): number | undefined {
  const d = BigInt(a) - BigInt(b);
  const abs = d < 0n ? -d : d;
  if (abs > MAX_SAFE_BIG) return undefined;
  return Number(abs);
}

function safeSubInt(a: number, b: number): number | undefined {
  const d = BigInt(a) - BigInt(b);
  if (d < MIN_SAFE_BIG || d > MAX_SAFE_BIG) return undefined;
  return normZero(Number(d));
}

function safeAddInt(a: number, b: number): number | undefined {
  const s = BigInt(a) + BigInt(b);
  if (s < MIN_SAFE_BIG || s > MAX_SAFE_BIG) return undefined;
  return normZero(Number(s));
}

function floatToDyadic(x: number): { readonly mant: bigint; readonly exp: number } {
  if (x === 0) return { mant: 0n, exp: 0 };
  F64_VIEW.setFloat64(0, x, false);
  const bits = F64_VIEW.getBigUint64(0, false);
  const biasedExp = Number((bits >> 52n) & 0x7ffn);
  const frac = bits & 0xfffffffffffffn;
  let mant = biasedExp === 0 ? frac : (1n << 52n) | frac;
  let exp = biasedExp === 0 ? -1074 : biasedExp - 1075;
  while ((mant & 0xffffn) === 0n) {
    mant >>= 16n;
    exp += 16;
  }
  while ((mant & 1n) === 0n) {
    mant >>= 1n;
    exp += 1;
  }
  return { mant, exp };
}

function dyadicToFloat64(val: bigint, exp: number): number | undefined {
  if (val === 0n) return 0;
  const bitLen = val.toString(2).length;
  let msbExp = exp + bitLen - 1;
  if (msbExp > 1023) return undefined;
  if (msbExp < -1075) return 0;
  const targetExp = msbExp >= -1022 ? msbExp - 52 : -1074;
  const shift = targetExp - exp;
  let q: bigint;
  let biasedExp: number;
  if (shift <= 0) {
    q = val << BigInt(-shift);
    biasedExp = msbExp >= -1022 ? msbExp + 1023 : 0;
  } else {
    const sBig = BigInt(shift);
    q = val >> sBig;
    const rem = val & ((1n << sBig) - 1n);
    const half = 1n << BigInt(shift - 1);
    if (rem > half || (rem === half && (q & 1n) === 1n)) {
      q += 1n;
    }
    if (msbExp >= -1022) {
      if (q >= (1n << 53n)) {
        q >>= 1n;
        msbExp += 1;
        if (msbExp > 1023) return undefined;
      }
      biasedExp = msbExp + 1023;
    } else {
      biasedExp = q >= (1n << 52n) ? 1 : 0;
    }
  }
  const frac = biasedExp === 0 ? q : q & 0xfffffffffffffn;
  const outBits = (BigInt(biasedExp) << 52n) | frac;
  F64_VIEW.setBigUint64(0, outBits, false);
  return normZero(F64_VIEW.getFloat64(0, false));
}

interface CostAlgebra {
  readonly isIntFast: boolean;
  readonly intM: number;
  readonly intH: number;
  readonly intS: number;
  readonly commonExp: number;
  readonly bigM: bigint;
  readonly bigH: bigint;
  readonly bigS: bigint;
}

function buildCostAlgebra(
  style: NormStyle,
  voices: readonly NormVoice[],
  guitar: NormGuitar | undefined
): CostAlgebra {
  const dm = floatToDyadic(style.motionWeight);
  const dh = floatToDyadic(style.handWeight);
  const ds = floatToDyadic(style.staticWeight);
  let commonExp = 0;
  let hasNonZero = false;
  for (const d of [dm, dh, ds]) {
    if (d.mant !== 0n) {
      commonExp = hasNonZero ? Math.min(commonExp, d.exp) : d.exp;
      hasNonZero = true;
    }
  }
  const bigM = dm.mant === 0n ? 0n : dm.mant << BigInt(dm.exp - commonExp);
  const bigH = dh.mant === 0n ? 0n : dh.mant << BigInt(dh.exp - commonExp);
  const bigS = ds.mant === 0n ? 0n : ds.mant << BigInt(ds.exp - commonExp);

  let maxSpan = 0;
  for (const v of voices) {
    const sp = safeAbsDiffInt(v.max, v.min);
    if (sp === undefined || sp > 1_000_000) {
      maxSpan = Infinity;
      break;
    }
    if (sp > maxSpan) maxSpan = sp;
  }
  const fretOk = !guitar || (guitar.maxFret <= 1_000_000 && guitar.maxSpan <= 1_000_000);
  const isIntFast =
    Number.isSafeInteger(style.motionWeight) &&
    Number.isSafeInteger(style.handWeight) &&
    Number.isSafeInteger(style.staticWeight) &&
    style.motionWeight <= 10_000 &&
    style.handWeight <= 10_000 &&
    style.staticWeight <= 10_000 &&
    maxSpan <= 1_000_000 &&
    fretOk;

  return {
    isIntFast,
    intM: style.motionWeight,
    intH: style.handWeight,
    intS: style.staticWeight,
    commonExp,
    bigM,
    bigH,
    bigS,
  };
}

export function normalizeTuning(
  tuning: ExplicitTuningInput
): { readonly ok: true; readonly value: NormalizedTuning } | VoicingFailureResult {
  if (typeof tuning === "string") {
    const builtin = BUILTIN_TUNINGS.get(tuning);
    if (builtin !== undefined) {
      return { ok: true, value: { name: tuning, octaveSteps: builtin } };
    }
    const match = /^edo:([1-9]\d*)$/.exec(tuning);
    if (match) {
      const steps = Number(match[1]);
      if (isInt(steps) && steps >= 2 && steps <= VOICING_LIMITS.maxCustomEdo) {
        return { ok: true, value: { name: tuning, octaveSteps: steps } };
      }
      return fail(
        "INVALID_TUNING",
        `Custom EDO '${tuning}' must have integer octave steps in [2, ${VOICING_LIMITS.maxCustomEdo}]`
      );
    }
    return fail(
      "INVALID_TUNING",
      `Unknown explicit tuning '${tuning}'; expected '12-edo', '19-edo', '31-edo', or 'edo:<N>' (2..${VOICING_LIMITS.maxCustomEdo})`
    );
  }
  if (
    tuning &&
    typeof tuning === "object" &&
    typeof tuning.name === "string" &&
    tuning.name.length > 0 &&
    isInt(tuning.octaveSteps) &&
    tuning.octaveSteps >= 2 &&
    tuning.octaveSteps <= VOICING_LIMITS.maxCustomEdo
  ) {
    return { ok: true, value: { name: tuning.name, octaveSteps: tuning.octaveSteps } };
  }
  return fail(
    "INVALID_TUNING",
    "Explicit tuning is required: '12-edo', '19-edo', '31-edo', or 'edo:<N>'"
  );
}

interface NormVoice {
  readonly id: string;
  readonly min: number;
  readonly max: number;
  readonly maxLeap: number | undefined;
}

interface NormStyle {
  readonly forbidParallel: readonly number[];
  readonly maxSpacing: number | undefined;
  readonly allowUnison: boolean;
  readonly allowCrossing: boolean;
  readonly motionWeight: number;
  readonly handWeight: number;
  readonly staticWeight: number;
}

interface NormGuitar {
  readonly openSteps: readonly number[];
  readonly maxFret: number;
  readonly maxSpan: number;
}

interface NormChord {
  readonly name: string;
  readonly pcs: readonly number[];
}

interface Candidate {
  readonly steps: readonly number[];
  readonly frets: readonly number[];
  readonly span: number;
  readonly position: number;
  readonly rawStatic: number;
}

interface TrieNode {
  readonly step: number;
  readonly candidateIndex: number;
  readonly children: TrieNode[];
}

function normalizeStyle(
  style: VoicingStyleInput | undefined,
  tuning: NormalizedTuning,
  meter: VoicingMeter
): { readonly ok: true; readonly value: NormStyle } | VoicingFailureResult {
  if (style === undefined) {
    meter.burnFuel(1);
    meter.alloc(1);
    return {
      ok: true,
      value: {
        forbidParallel: [],
        maxSpacing: undefined,
        allowUnison: false,
        allowCrossing: false,
        motionWeight: DEFAULT_COST_MODEL.motionWeight,
        handWeight: DEFAULT_COST_MODEL.handWeight,
        staticWeight: DEFAULT_COST_MODEL.staticWeight,
      },
    };
  }
  if (!style || typeof style !== "object") {
    return fail("INVALID_STYLE", "style must be a record/object");
  }
  const rawPar = style.forbidParallelIntervals ?? [];
  if (!Array.isArray(rawPar)) {
    return fail("INVALID_STYLE", "forbid_parallel must be a list of safe integers");
  }
  if (rawPar.length > VOICING_LIMITS.maxRawForbidParallel) {
    return fail(
      "INVALID_STYLE",
      `forbid_parallel length (${rawPar.length}) exceeds ceiling (${VOICING_LIMITS.maxRawForbidParallel})`
    );
  }
  meter.burnFuel(1 + rawPar.length);
  meter.alloc(1);
  const parSet = new Set<number>();
  for (let i = 0; i < rawPar.length; i++) {
    const iv = rawPar[i];
    if (!isInt(iv)) {
      return fail("INVALID_STYLE", "forbid_parallel must be a list of safe integers");
    }
    if (iv < 0 || iv >= tuning.octaveSteps) {
      return fail(
        "INVALID_STYLE",
        `forbid_parallel interval ${iv} is outside [0, ${tuning.octaveSteps}) for tuning '${tuning.name}'`
      );
    }
    parSet.add(iv);
  }
  let maxSpacing: number | undefined;
  if (style.maxSpacing !== undefined && style.maxSpacing !== -1) {
    if (!isInt(style.maxSpacing) || style.maxSpacing < 0) {
      return fail("INVALID_STYLE", "max_spacing must be a non-negative integer (or -1 for unbounded)");
    }
    maxSpacing = style.maxSpacing;
  }
  const allowUnison = style.allowUnison ?? false;
  if (typeof allowUnison !== "boolean") {
    return fail("INVALID_STYLE", "allow_unison must be a boolean");
  }
  const allowCrossing = style.allowCrossing ?? false;
  if (typeof allowCrossing !== "boolean") {
    return fail("INVALID_STYLE", "allow_crossing must be a boolean");
  }
  const motionWeight = style.motionWeight ?? DEFAULT_COST_MODEL.motionWeight;
  const handWeight = style.handWeight ?? DEFAULT_COST_MODEL.handWeight;
  const staticWeight = style.staticWeight ?? DEFAULT_COST_MODEL.staticWeight;
  for (const [k, w] of [
    ["motion_weight", motionWeight],
    ["hand_weight", handWeight],
    ["static_weight", staticWeight],
  ] as const) {
    if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
      return fail("INVALID_STYLE", `${k} must be a finite non-negative number`);
    }
  }
  return {
    ok: true,
    value: {
      forbidParallel: [...parSet].sort((a, b) => a - b),
      maxSpacing,
      allowUnison,
      allowCrossing,
      motionWeight: normZero(motionWeight),
      handWeight: normZero(handWeight),
      staticWeight: normZero(staticWeight),
    },
  };
}

function normalizeVoices(
  voices: readonly VoiceSpecInput[],
  allowCrossing: boolean,
  meter: VoicingMeter
): { readonly ok: true; readonly value: readonly NormVoice[] } | VoicingFailureResult {
  if (!Array.isArray(voices) || voices.length < 1 || voices.length > VOICING_LIMITS.maxVoices) {
    return fail("INVALID_VOICES", `voices must contain 1..${VOICING_LIMITS.maxVoices} entries`);
  }
  meter.burnFuel(voices.length);
  meter.alloc(1);
  const seen = new Set<string>();
  const out: NormVoice[] = [];
  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    if (!v || typeof v !== "object") {
      return fail("INVALID_VOICES", `voice at index ${i} must be an object`);
    }
    if (typeof v.id !== "string" || v.id.length === 0) {
      return fail("INVALID_VOICES", `voice at index ${i} requires a non-empty string id`);
    }
    if (seen.has(v.id)) {
      return fail("INVALID_VOICES", `duplicate voice id '${v.id}'`);
    }
    seen.add(v.id);
    if (!isInt(v.min) || !isInt(v.max) || v.min > v.max) {
      return fail("INVALID_VOICES", `voice '${v.id}' requires integer min <= max`);
    }
    let maxLeap: number | undefined;
    if (v.maxLeap !== undefined && v.maxLeap !== -1) {
      if (!isInt(v.maxLeap) || v.maxLeap < 0) {
        return fail("INVALID_VOICES", `voice '${v.id}' max_leap must be a non-negative integer (or -1 for unbounded)`);
      }
      maxLeap = v.maxLeap;
    }
    out.push({ id: v.id, min: normZero(v.min), max: normZero(v.max), maxLeap });
  }
  if (!allowCrossing) {
    for (let i = 1; i < out.length; i++) {
      if (out[i]!.min < out[i - 1]!.min) {
        return fail(
          "INVALID_VOICES",
          `voices must be ordered low-to-high (voice '${out[i]!.id}' min ${out[i]!.min} < '${out[i - 1]!.id}' min ${out[i - 1]!.min}) when allow_crossing is false`
        );
      }
    }
  }
  return { ok: true, value: out };
}

function normalizeChords(
  chords: readonly (ChordInput | readonly number[])[],
  tuning: NormalizedTuning,
  meter: VoicingMeter
): { readonly ok: true; readonly value: readonly NormChord[] } | VoicingFailureResult {
  if (!Array.isArray(chords) || chords.length < 1 || chords.length > VOICING_LIMITS.maxChords) {
    return fail("INVALID_CHORDS", `chords must contain 1..${VOICING_LIMITS.maxChords} entries`);
  }
  meter.burnFuel(chords.length);
  meter.alloc(1);
  const out: NormChord[] = [];
  for (let ci = 0; ci < chords.length; ci++) {
    const raw = chords[ci];
    let pcsRaw: readonly number[];
    let name = `chord_${ci}`;
    if (Array.isArray(raw)) {
      pcsRaw = raw;
    } else if (raw && typeof raw === "object" && "pcs" in raw) {
      pcsRaw = (raw as ChordInput).pcs;
      if (typeof (raw as ChordInput).name === "string" && (raw as ChordInput).name!.length > 0) {
        name = (raw as ChordInput).name!;
      }
    } else {
      return fail("INVALID_CHORDS", `chord at index ${ci} must be a non-empty pitch-class list`);
    }
    if (!Array.isArray(pcsRaw) || pcsRaw.length === 0) {
      return fail("INVALID_CHORDS", `chord '${name}' (index ${ci}) requires non-empty pitch classes`);
    }
    if (pcsRaw.length > VOICING_LIMITS.maxRawPitchClassesPerChord) {
      return fail(
        "INVALID_CHORDS",
        `chord '${name}' pitch-class list length (${pcsRaw.length}) exceeds ceiling (${VOICING_LIMITS.maxRawPitchClassesPerChord})`
      );
    }
    meter.burnFuel(pcsRaw.length);
    meter.alloc(1);
    const pcSet = new Set<number>();
    for (let pi = 0; pi < pcsRaw.length; pi++) {
      const pc = pcsRaw[pi];
      if (!isInt(pc)) {
        return fail("INVALID_CHORDS", `chord '${name}' pitch class at index ${pi} must be a safe integer`);
      }
      pcSet.add(posMod(pc, tuning.octaveSteps));
    }
    out.push({ name, pcs: [...pcSet].sort((a, b) => a - b) });
  }
  return { ok: true, value: out };
}

function normalizeGuitar(
  guitar: GuitarSpecInput | undefined,
  voices: readonly NormVoice[],
  allowCrossing: boolean,
  meter: VoicingMeter
): { readonly ok: true; readonly value: NormGuitar | undefined } | VoicingFailureResult {
  if (guitar === undefined) return { ok: true, value: undefined };
  if (!guitar || typeof guitar !== "object") {
    return fail("INVALID_GUITAR", "guitar spec must be a record/object");
  }
  if (!Array.isArray(guitar.openSteps) || guitar.openSteps.length !== voices.length) {
    return fail(
      "INVALID_GUITAR",
      `guitar open_steps length (${Array.isArray(guitar.openSteps) ? guitar.openSteps.length : "invalid"}) must match voice count (${voices.length})`
    );
  }
  meter.burnFuel(guitar.openSteps.length);
  meter.alloc(1);
  if (!guitar.openSteps.every(isInt)) {
    return fail("INVALID_GUITAR", "guitar open_steps must contain safe integers");
  }
  if (!isInt(guitar.maxFret) || guitar.maxFret < 0) {
    return fail("INVALID_GUITAR", "guitar max_fret must be a non-negative integer");
  }
  if (!isInt(guitar.maxSpan) || guitar.maxSpan < 0) {
    return fail("INVALID_GUITAR", "guitar max_span must be a non-negative integer");
  }
  for (let i = 0; i < guitar.openSteps.length; i++) {
    if (BigInt(guitar.openSteps[i]!) + BigInt(guitar.maxFret) > MAX_SAFE_BIG) {
      return fail(
        "NUMERIC_OVERFLOW",
        `guitar open_steps[${i}] (${guitar.openSteps[i]}) + max_fret (${guitar.maxFret}) exceeds safe integer range`
      );
    }
  }
  if (!allowCrossing) {
    for (let i = 1; i < guitar.openSteps.length; i++) {
      if (guitar.openSteps[i]! < guitar.openSteps[i - 1]!) {
        return fail("INVALID_GUITAR", "guitar open_steps must be ordered low-to-high when allow_crossing is false");
      }
    }
  }
  return {
    ok: true,
    value: {
      openSteps: guitar.openSteps.map(normZero),
      maxFret: normZero(guitar.maxFret),
      maxSpan: normZero(guitar.maxSpan),
    },
  };
}

function countPitchOptionsInRange(lo: bigint, hi: bigint, pcs: readonly number[], octaveSteps: bigint): bigint {
  if (lo > hi) return 0n;
  let total = 0n;
  for (let i = 0; i < pcs.length; i++) {
    const pc = BigInt(pcs[i]!);
    const firstOct = ceilDivBig(lo - pc, octaveSteps);
    const lastOct = floorDivBig(hi - pc, octaveSteps);
    if (lastOct >= firstOct) {
      total += lastOct - firstOct + 1n;
    }
  }
  return total;
}

function forEachPitchInRange(
  lo: bigint,
  hi: bigint,
  pcs: readonly number[],
  octaveSteps: bigint,
  guitarOpen: bigint | undefined,
  meter: VoicingMeter,
  visitOpt: (step: number, fret: number) => boolean
): void {
  if (lo > hi) return;
  meter.burnFuel(1);
  const startOct = floorDivBig(lo, octaveSteps);
  const endOct = floorDivBig(hi, octaveSteps);
  for (let oct = startOct; oct <= endOct; oct++) {
    const base = oct * octaveSteps;
    for (let pi = 0; pi < pcs.length; pi++) {
      const stepBig = base + BigInt(pcs[pi]!);
      if (stepBig < lo) continue;
      if (stepBig > hi) return;
      const fret = guitarOpen !== undefined ? Number(stepBig - guitarOpen) : 0;
      if (!visitOpt(normZero(Number(stepBig)), fret)) return;
    }
  }
}

function enumerateChordCandidates(
  chord: NormChord,
  chordIndex: number,
  voices: readonly NormVoice[],
  tuning: NormalizedTuning,
  style: NormStyle,
  guitar: NormGuitar | undefined,
  meter: VoicingMeter
): { readonly ok: true; readonly candidates: readonly Candidate[] } | VoicingFailureResult {
  const S = BigInt(tuning.octaveSteps);
  const V = voices.length;
  const loBounds = new Array<bigint>(V);
  const hiBounds = new Array<bigint>(V);

  for (let i = 0; i < V; i++) {
    let lo = BigInt(voices[i]!.min);
    let hi = BigInt(voices[i]!.max);
    if (guitar) {
      const open = BigInt(guitar.openSteps[i]!);
      const maxStep = open + BigInt(guitar.maxFret);
      if (open > lo) lo = open;
      if (maxStep < hi) hi = maxStep;
    }
    if (lo > hi || countPitchOptionsInRange(lo, hi, chord.pcs, S) === 0n) {
      return fail(
        "EMPTY_CANDIDATE_SET",
        `No pitch options for voice '${voices[i]!.id}' in chord ${chordIndex} ('${chord.name}') within [${voices[i]!.min}, ${voices[i]!.max}] under ${tuning.name}`
      );
    }
    loBounds[i] = lo;
    hiBounds[i] = hi;
  }

  // Sound interval tightening across voices before lazy enumeration
  const maxSp = style.maxSpacing !== undefined ? BigInt(style.maxSpacing) : undefined;
  if (!style.allowCrossing) {
    const minGap = style.allowUnison ? 0n : 1n;
    for (let i = 1; i < V; i++) {
      const prevLo = loBounds[i - 1]! + minGap;
      if (prevLo > loBounds[i]!) loBounds[i] = prevLo;
      if (maxSp !== undefined) {
        const prevHi = hiBounds[i - 1]! + maxSp;
        if (prevHi < hiBounds[i]!) hiBounds[i] = prevHi;
      }
    }
    for (let i = V - 2; i >= 0; i--) {
      const nextHi = hiBounds[i + 1]! - minGap;
      if (nextHi < hiBounds[i]!) hiBounds[i] = nextHi;
      if (maxSp !== undefined) {
        const nextLo = loBounds[i + 1]! - maxSp;
        if (nextLo > loBounds[i]!) loBounds[i] = nextLo;
      }
    }
  } else if (maxSp !== undefined) {
    for (let i = 1; i < V; i++) {
      const pLo = loBounds[i - 1]! - maxSp;
      const pHi = hiBounds[i - 1]! + maxSp;
      if (pLo > loBounds[i]!) loBounds[i] = pLo;
      if (pHi < hiBounds[i]!) hiBounds[i] = pHi;
    }
    for (let i = V - 2; i >= 0; i--) {
      const nLo = loBounds[i + 1]! - maxSp;
      const nHi = hiBounds[i + 1]! + maxSp;
      if (nLo > loBounds[i]!) loBounds[i] = nLo;
      if (nHi < hiBounds[i]!) hiBounds[i] = nHi;
    }
  }

  for (let i = 0; i < V; i++) {
    if (loBounds[i]! > hiBounds[i]! || countPitchOptionsInRange(loBounds[i]!, hiBounds[i]!, chord.pcs, S) === 0n) {
      return fail(
        "EMPTY_CANDIDATE_SET",
        `No valid voicings survived spacing/crossing/fret-span constraints at chord ${chordIndex} ('${chord.name}')`
      );
    }
  }

  const candidates: Candidate[] = [];
  const steps = new Array<number>(V);
  const frets = new Array<number>(V);
  let examined = 0;
  let candidateWork = 0;
  let failure: VoicingFailureResult | undefined;

  const visit = (idx: number, prevStep: number): void => {
    if (failure) return;
    if (idx === V) {
      examined++;
      if (examined > VOICING_LIMITS.maxCandidatesPerChord) {
        failure = fail(
          "CANDIDATE_LIMIT",
          `Candidate set exceeded ceiling (${VOICING_LIMITS.maxCandidatesPerChord}) at chord ${chordIndex} ('${chord.name}'); narrow voice registers or guitar fret range`
        );
        return;
      }
      let span = 0;
      let position = 0;
      let rawStatic = 0;
      if (guitar) {
        let minF = Infinity;
        let maxF = -Infinity;
        let sumF = 0;
        for (let k = 0; k < frets.length; k++) {
          const f = frets[k]!;
          const nextSum = safeAddInt(sumF, f);
          if (nextSum === undefined) {
            failure = fail("NUMERIC_OVERFLOW", `Guitar fret sum overflow at chord ${chordIndex}`);
            return;
          }
          sumF = nextSum;
          if (f > 0) {
            if (f < minF) minF = f;
            if (f > maxF) maxF = f;
          }
        }
        if (minF !== Infinity) {
          const sp = safeSubInt(maxF, minF);
          if (sp === undefined) {
            failure = fail("NUMERIC_OVERFLOW", `Guitar fret span overflow at chord ${chordIndex}`);
            return;
          }
          span = sp;
          position = minF;
          if (span > guitar.maxSpan) return;
        }
        const rs = safeAddInt(span, sumF);
        if (rs === undefined) {
          failure = fail("NUMERIC_OVERFLOW", `Guitar static cost overflow at chord ${chordIndex}`);
          return;
        }
        rawStatic = rs;
      }
      meter.alloc(1);
      candidates.push({
        steps: steps.slice(),
        frets: guitar ? frets.slice() : [],
        span,
        position,
        rawStatic,
      });
      return;
    }

    let effLo = loBounds[idx]!;
    let effHi = hiBounds[idx]!;
    if (idx > 0) {
      const prevBig = BigInt(prevStep);
      if (!style.allowCrossing) {
        const minNext = prevBig + (style.allowUnison ? 0n : 1n);
        if (minNext > effLo) effLo = minNext;
      }
      if (maxSp !== undefined) {
        const spLo = prevBig - maxSp;
        const spHi = prevBig + maxSp;
        if (spLo > effLo) effLo = spLo;
        if (spHi < effHi) effHi = spHi;
      }
    }
    if (effLo > effHi) return;

    const guitarOpen = guitar ? BigInt(guitar.openSteps[idx]!) : undefined;
    forEachPitchInRange(effLo, effHi, chord.pcs, S, guitarOpen, meter, (step, fret) => {
      candidateWork++;
      meter.burnFuel(1);
      if (candidateWork > VOICING_LIMITS.maxCandidateWorkPerChord) {
        failure = fail(
          "CANDIDATE_LIMIT",
          `Candidate search work exceeded ceiling (${VOICING_LIMITS.maxCandidateWorkPerChord}) at chord ${chordIndex} ('${chord.name}'); narrow voice registers or guitar fret range`
        );
        return false;
      }
      if (!style.allowUnison) {
        for (let p = 0; p < idx; p++) {
          if (steps[p] === step) return true;
        }
      }
      steps[idx] = step;
      frets[idx] = fret;
      visit(idx + 1, step);
      return !failure;
    });
  };

  visit(0, 0);
  if (failure) return failure;
  if (candidates.length === 0) {
    return fail(
      "EMPTY_CANDIDATE_SET",
      `No valid voicings survived spacing/crossing/fret-span constraints at chord ${chordIndex} ('${chord.name}')`
    );
  }
  return { ok: true, candidates };
}

function buildReachableTrie(
  candidates: readonly Candidate[],
  reachableIndices: readonly number[],
  voiceCount: number,
  meter: VoicingMeter
): TrieNode {
  meter.alloc(1);
  const root: TrieNode = { step: 0, candidateIndex: -1, children: [] };
  for (let ri = 0; ri < reachableIndices.length; ri++) {
    const cIdx = reachableIndices[ri]!;
    const steps = candidates[cIdx]!.steps;
    let node = root;
    for (let k = 0; k < voiceCount; k++) {
      const s = steps[k]!;
      const children = node.children;
      const last = children.length > 0 ? children[children.length - 1] : undefined;
      if (last && last.step === s) {
        node = last;
      } else {
        meter.burnFuel(1);
        meter.alloc(1);
        const child: TrieNode = {
          step: s,
          candidateIndex: k === voiceCount - 1 ? cIdx : -1,
          children: [],
        };
        children.push(child);
        node = child;
      }
    }
  }
  return root;
}

function hasForbiddenParallel(
  aSteps: readonly number[],
  bSteps: readonly number[],
  forbidParallel: readonly number[],
  octaveSteps: number
): { readonly ok: true; readonly forbidden: boolean } | VoicingFailureResult {
  if (forbidParallel.length === 0) return { ok: true, forbidden: false };
  for (let i = 0; i < aSteps.length; i++) {
    for (let j = i + 1; j < aSteps.length; j++) {
      const da = safeSubInt(bSteps[i]!, aSteps[i]!);
      const db = safeSubInt(bSteps[j]!, aSteps[j]!);
      if (da === undefined || db === undefined) {
        return fail("NUMERIC_OVERFLOW", "Voice motion step difference exceeds safe integer range");
      }
      if (da === 0 || db === 0 || Math.sign(da) !== Math.sign(db)) continue;
      const spanA = safeAbsDiffInt(aSteps[j]!, aSteps[i]!);
      const spanB = safeAbsDiffInt(bSteps[j]!, bSteps[i]!);
      if (spanA === undefined || spanB === undefined) {
        return fail("NUMERIC_OVERFLOW", "Harmonic interval span exceeds safe integer range");
      }
      const ia = posMod(spanA, octaveSteps);
      const ib = posMod(spanB, octaveSteps);
      if (ia === ib && forbidParallel.includes(ia)) return { ok: true, forbidden: true };
    }
  }
  return { ok: true, forbidden: false };
}

function computeRawMotionAndHand(
  a: Candidate,
  b: Candidate,
  hasGuitar: boolean
): { readonly ok: true; readonly motion: number; readonly hand: number } | VoicingFailureResult {
  let motion = 0;
  for (let k = 0; k < a.steps.length; k++) {
    const diff = safeAbsDiffInt(b.steps[k]!, a.steps[k]!);
    if (diff === undefined) {
      return fail("NUMERIC_OVERFLOW", `Motion step difference overflow on voice ${k}`);
    }
    const nextMotion = safeAddInt(motion, diff);
    if (nextMotion === undefined) {
      return fail("NUMERIC_OVERFLOW", "Total transition motion exceeds safe integer range");
    }
    motion = nextMotion;
  }
  let hand = 0;
  if (hasGuitar) {
    const h = safeAbsDiffInt(b.position, a.position);
    if (h === undefined) {
      return fail("NUMERIC_OVERFLOW", "Guitar hand position shift exceeds safe integer range");
    }
    hand = h;
  }
  return { ok: true, motion: normZero(motion), hand: normZero(hand) };
}

function edgeCostExact(motion: number, hand: number, rawStatic: number, alg: CostAlgebra): bigint {
  return alg.bigM * BigInt(motion) + alg.bigH * BigInt(hand) + alg.bigS * BigInt(rawStatic);
}

export function solveGlobalVoicing(req: VoicingRequest, meter: VoicingMeter = NOOP_METER): VoicingSolveOutcome {
  if (!req || typeof req !== "object") {
    return fail("INVALID_STYLE", "Voicing request must be an object");
  }
  const tuningRes = normalizeTuning(req.tuning);
  if (!tuningRes.ok) return tuningRes;
  const tuning = tuningRes.value;

  const styleRes = normalizeStyle(req.style, tuning, meter);
  if (!styleRes.ok) return styleRes;
  const style = styleRes.value;

  const voicesRes = normalizeVoices(req.voices, style.allowCrossing, meter);
  if (!voicesRes.ok) return voicesRes;
  const voices = voicesRes.value;

  const guitarRes = normalizeGuitar(req.guitar, voices, style.allowCrossing, meter);
  if (!guitarRes.ok) return guitarRes;
  const guitar = guitarRes.value;

  const chordsRes = normalizeChords(req.chords, tuning, meter);
  if (!chordsRes.ok) return chordsRes;
  const chords = chordsRes.value;

  const alg = buildCostAlgebra(style, voices, guitar);
  const candidateLists: (readonly Candidate[])[] = [];
  for (let t = 0; t < chords.length; t++) {
    const enumRes = enumerateChordCandidates(chords[t]!, t, voices, tuning, style, guitar, meter);
    if (!enumRes.ok) return enumRes;
    candidateLists.push(enumRes.candidates);
  }

  const T = candidateLists.length;
  const lastList = candidateLists[T - 1]!;
  const V = voices.length;
  meter.alloc(1);

  let dpInt: number[] | undefined = alg.isIntFast ? new Array<number>(lastList.length).fill(0) : undefined;
  let dpBig: (bigint | undefined)[] | undefined = alg.isIntFast
    ? undefined
    : new Array<bigint | undefined>(lastList.length).fill(0n);

  const nextChoice: number[][] = new Array<number[]>(Math.max(0, T - 1));

  let statesEvaluated = lastList.length;
  let transitionsTested = 0;
  let transitionsPruned = 0;
  let transitionsAccepted = 0;
  let parallelRejected = 0;
  let trieWork = 0;
  let runtimeFailure: VoicingFailureResult | undefined;

  for (let t = T - 2; t >= 0; t--) {
    const curList = candidateLists[t]!;
    const nextList = candidateLists[t + 1]!;
    meter.alloc(2);
    const curDpInt = alg.isIntFast ? new Array<number>(curList.length).fill(Infinity) : undefined;
    const curDpBig = alg.isIntFast ? undefined : new Array<bigint | undefined>(curList.length).fill(undefined);
    const curNext = new Array<number>(curList.length).fill(-1);
    statesEvaluated += curList.length;

    // Collect reachable candidates at t + 1 and compute per-voice envelope
    const reachableNext: number[] = [];
    const nextMin = new Array<number>(V).fill(Infinity);
    const nextMax = new Array<number>(V).fill(-Infinity);
    for (let j = 0; j < nextList.length; j++) {
      const ok = alg.isIntFast ? Number.isFinite(dpInt![j]!) : dpBig![j] !== undefined;
      if (!ok) continue;
      reachableNext.push(j);
      const st = nextList[j]!.steps;
      for (let k = 0; k < V; k++) {
        if (st[k]! < nextMin[k]!) nextMin[k] = st[k]!;
        if (st[k]! > nextMax[k]!) nextMax[k] = st[k]!;
      }
    }

    const trie = buildReachableTrie(nextList, reachableNext, V, meter);
    let stepAccepted = 0;
    let stepParallelRejected = 0;

    for (let i = 0; i < curList.length; i++) {
      meter.burnFuel(1);
      const cur = curList[i]!;

      // Sound O(V) envelope leap pruning before entering trie
      let envelopeReachable = reachableNext.length > 0;
      if (envelopeReachable) {
        for (let k = 0; k < V; k++) {
          const ml = voices[k]!.maxLeap;
          if (ml !== undefined) {
            const s = BigInt(cur.steps[k]!);
            const mlBig = BigInt(ml);
            if (s + mlBig < BigInt(nextMin[k]!) || s - mlBig > BigInt(nextMax[k]!)) {
              envelopeReachable = false;
              transitionsPruned += reachableNext.length;
              break;
            }
          }
        }
      }
      if (!envelopeReachable) continue;

      let bestCostInt = Infinity;
      let bestCostBig: bigint | undefined = undefined;
      let bestNext = -1;

      const walkTrie = (node: TrieNode, depth: number): void => {
        if (runtimeFailure) return;
        trieWork++;
        if ((trieWork & 3) === 1) meter.burnFuel(1);
        if (trieWork > VOICING_LIMITS.maxTrieWork) {
          runtimeFailure = fail(
            "TRANSITION_LIMIT",
            `Trie traversal work exceeded ceiling (${VOICING_LIMITS.maxTrieWork}) at chord ${t}; tighten max_leap or narrow voice registers`
          );
          return;
        }
        if (depth === V) {
          const j = node.candidateIndex;
          transitionsTested++;
          meter.burnFuel(1);
          if (transitionsTested > VOICING_LIMITS.maxTransitions) {
            runtimeFailure = fail(
              "TRANSITION_LIMIT",
              `Transition budget exceeded ceiling (${VOICING_LIMITS.maxTransitions}) at chord ${t}; tighten max_leap or narrow voice registers`
            );
            return;
          }
          const nxt = nextList[j]!;
          const parRes = hasForbiddenParallel(cur.steps, nxt.steps, style.forbidParallel, tuning.octaveSteps);
          if (!parRes.ok) {
            runtimeFailure = parRes;
            return;
          }
          if (parRes.forbidden) {
            parallelRejected++;
            stepParallelRejected++;
            return;
          }
          const rawMH = computeRawMotionAndHand(cur, nxt, guitar !== undefined);
          if (!rawMH.ok) {
            runtimeFailure = rawMH;
            return;
          }
          transitionsAccepted++;
          stepAccepted++;
          if (alg.isIntFast) {
            const edge = alg.intM * rawMH.motion + alg.intH * rawMH.hand + alg.intS * nxt.rawStatic;
            const total = edge + dpInt![j]!;
            if (total < bestCostInt) {
              bestCostInt = total;
              bestNext = j;
            }
          } else {
            const edge = edgeCostExact(rawMH.motion, rawMH.hand, nxt.rawStatic, alg);
            const total = edge + dpBig![j]!;
            if (bestCostBig === undefined || total < bestCostBig) {
              bestCostBig = total;
              bestNext = j;
            }
          }
          return;
        }

        const maxLeap = voices[depth]!.maxLeap;
        const curStep = cur.steps[depth]!;
        const children = node.children;
        let startIdx = 0;
        let endIdx = children.length;
        if (maxLeap !== undefined) {
          const lo = BigInt(curStep) - BigInt(maxLeap);
          const hi = BigInt(curStep) + BigInt(maxLeap);
          let l = 0;
          let r = children.length;
          while (l < r) {
            const mid = (l + r) >> 1;
            if (BigInt(children[mid]!.step) < lo) l = mid + 1;
            else r = mid;
          }
          startIdx = l;
          l = startIdx;
          r = children.length;
          while (l < r) {
            const mid = (l + r) >> 1;
            if (BigInt(children[mid]!.step) <= hi) l = mid + 1;
            else r = mid;
          }
          endIdx = l;
          transitionsPruned += children.length - (endIdx - startIdx);
        }
        for (let ci = startIdx; ci < endIdx; ci++) {
          walkTrie(children[ci]!, depth + 1);
          if (runtimeFailure) return;
        }
      };

      walkTrie(trie, 0);
      if (runtimeFailure) return runtimeFailure;
      if (alg.isIntFast) {
        curDpInt![i] = bestCostInt;
      } else {
        curDpBig![i] = bestCostBig;
      }
      curNext[i] = bestNext;
    }

    if (stepAccepted === 0) {
      const hint =
        stepParallelRejected > 0
          ? "all leap-compatible transitions violated forbid_parallel; relax forbid_parallel or widen voice registers/max_leap"
          : "no transition satisfied per-voice max_leap bounds; increase max_leap or widen voice registers";
      return fail(
        "INFEASIBLE",
        `No feasible transition from chord ${t} ('${chords[t]!.name}') to chord ${t + 1} ('${chords[t + 1]!.name}'): ${hint} (parallel_rejected=${stepParallelRejected})`
      );
    }

    dpInt = curDpInt;
    dpBig = curDpBig;
    nextChoice[t] = curNext;
  }

  let bestStart = -1;
  let bestTotalInt = Infinity;
  let bestTotalBig: bigint | undefined = undefined;
  const list0 = candidateLists[0]!;
  for (let i = 0; i < list0.length; i++) {
    if (alg.isIntFast) {
      const suffix = dpInt![i]!;
      if (!Number.isFinite(suffix)) continue;
      const tot = alg.intS * list0[i]!.rawStatic + suffix;
      if (tot < bestTotalInt) {
        bestTotalInt = tot;
        bestStart = i;
      }
    } else {
      const suffix = dpBig![i];
      if (suffix === undefined) continue;
      const tot = alg.bigS * BigInt(list0[i]!.rawStatic) + suffix;
      if (bestTotalBig === undefined || tot < bestTotalBig) {
        bestTotalBig = tot;
        bestStart = i;
      }
    }
  }

  if (bestStart < 0) {
    return fail("INFEASIBLE", "No feasible global progression across all chords");
  }

  let finalCost: number | undefined;
  if (alg.isIntFast) {
    finalCost = Number.isSafeInteger(bestTotalInt) ? normZero(bestTotalInt) : undefined;
  } else {
    finalCost = dyadicToFloat64(bestTotalBig!, alg.commonExp);
  }
  if (finalCost === undefined) {
    return fail("NUMERIC_OVERFLOW", "Total progression cost overflows finite IEEE-754 range");
  }

  const chosenIdx = new Array<number>(T);
  chosenIdx[0] = bestStart;
  for (let t = 0; t < T - 1; t++) {
    const nxt = nextChoice[t]![chosenIdx[t]!]!;
    if (nxt < 0) return fail("INFEASIBLE", `Broken DP backpointer at chord ${t}`);
    chosenIdx[t + 1] = nxt;
  }

  meter.alloc(chords.length * 3 + 4);

  let motionCost = 0;
  let handCost = 0;
  let staticCost = 0;
  const stepsOut: (readonly number[])[] = [];
  const fretsOut: (readonly number[])[] = [];
  const chordDetails: VoicingStepResult[] = [];

  for (let t = 0; t < chosenIdx.length; t++) {
    const cur = candidateLists[t]![chosenIdx[t]!]!;
    if (t === 0) {
      staticCost = cur.rawStatic;
    } else {
      const prev = candidateLists[t - 1]![chosenIdx[t - 1]!]!;
      const rawMH = computeRawMotionAndHand(prev, cur, guitar !== undefined);
      if (!rawMH.ok) return rawMH;
      const mSum = safeAddInt(motionCost, rawMH.motion);
      const hSum = safeAddInt(handCost, rawMH.hand);
      const sSum = safeAddInt(staticCost, cur.rawStatic);
      if (mSum === undefined || hSum === undefined || sSum === undefined) {
        return fail("NUMERIC_OVERFLOW", "Summary cost component overflows safe integer range");
      }
      motionCost = mSum;
      handCost = hSum;
      staticCost = sSum;
    }
    const detailStatic = alg.isIntFast
      ? normZero(alg.intS * cur.rawStatic)
      : dyadicToFloat64(alg.bigS * BigInt(cur.rawStatic), alg.commonExp);
    if (detailStatic === undefined) {
      return fail("NUMERIC_OVERFLOW", `Chord ${t} static cost overflows finite IEEE-754 range`);
    }
    stepsOut.push(cur.steps);
    fretsOut.push(cur.frets);
    chordDetails.push({
      chordIndex: t,
      chordName: chords[t]!.name,
      steps: cur.steps,
      frets: cur.frets,
      span: cur.span,
      position: cur.position,
      staticCost: detailStatic,
    });
  }

  return {
    ok: true,
    tuning,
    cost: finalCost,
    motionCost: normZero(motionCost),
    handCost: normZero(handCost),
    staticCost: normZero(staticCost),
    steps: stepsOut,
    frets: fretsOut,
    chordDetails,
    stats: {
      chords: chords.length,
      voices: voices.length,
      candidateCounts: candidateLists.map((l) => l.length),
      statesEvaluated,
      transitionsTested,
      transitionsPruned,
      transitionsAccepted,
      parallelRejected,
      optimal: true,
    },
  };
}

export function validateVoicingProgression(
  req: VoicingRequest,
  stepsList: readonly (readonly number[])[],
  meter: VoicingMeter = NOOP_METER
): VoicingValidationOutcome {
  if (!req || typeof req !== "object") {
    return fail("INVALID_STYLE", "Voicing request must be an object");
  }
  const tuningRes = normalizeTuning(req.tuning);
  if (!tuningRes.ok) return tuningRes;
  const tuning = tuningRes.value;

  const styleRes = normalizeStyle(req.style, tuning, meter);
  if (!styleRes.ok) return styleRes;
  const style = styleRes.value;

  const voicesRes = normalizeVoices(req.voices, style.allowCrossing, meter);
  if (!voicesRes.ok) return voicesRes;
  const voices = voicesRes.value;

  const guitarRes = normalizeGuitar(req.guitar, voices, style.allowCrossing, meter);
  if (!guitarRes.ok) return guitarRes;
  const guitar = guitarRes.value;

  const chordsRes = normalizeChords(req.chords, tuning, meter);
  if (!chordsRes.ok) return chordsRes;
  const chords = chordsRes.value;

  if (!Array.isArray(stepsList) || stepsList.length !== chords.length) {
    return fail(
      "INVALID_STEPS",
      `steps_list length (${Array.isArray(stepsList) ? stepsList.length : "invalid"}) must equal chord count (${chords.length})`
    );
  }

  const alg = buildCostAlgebra(style, voices, guitar);
  const violations: VoicingViolation[] = [];
  const candidates: Candidate[] = [];

  for (let t = 0; t < chords.length; t++) {
    meter.burnFuel(voices.length);
    meter.alloc(1);
    const row = stepsList[t];
    if (!Array.isArray(row) || row.length !== voices.length || !row.every(isInt)) {
      return fail("INVALID_STEPS", `steps_list[${t}] must be an integer list of length ${voices.length}`);
    }
    const cleanRow = row.map(normZero);
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i]!;
      const s = cleanRow[i]!;
      if (s < v.min || s > v.max) {
        violations.push({
          kind: "range",
          chordIndex: t,
          voiceIndex: i,
          otherVoiceIndex: -1,
          detail: `voice '${v.id}' step ${s} outside [${v.min}, ${v.max}]`,
        });
      }
      if (!chords[t]!.pcs.includes(posMod(s, tuning.octaveSteps))) {
        violations.push({
          kind: "pitch_class",
          chordIndex: t,
          voiceIndex: i,
          otherVoiceIndex: -1,
          detail: `voice '${v.id}' step ${s} (pc ${posMod(s, tuning.octaveSteps)}) not in chord ${t}`,
        });
      }
      if (i > 0) {
        const prevS = cleanRow[i - 1]!;
        if (!style.allowCrossing && (style.allowUnison ? s < prevS : s <= prevS)) {
          violations.push({
            kind: "order",
            chordIndex: t,
            voiceIndex: i,
            otherVoiceIndex: i - 1,
            detail: `voice '${v.id}' (${s}) violates ordering relative to '${voices[i - 1]!.id}' (${prevS})`,
          });
        }
        if (style.maxSpacing !== undefined) {
          const spacing = safeAbsDiffInt(s, prevS);
          if (spacing === undefined) {
            return fail("NUMERIC_OVERFLOW", `Adjacent voice spacing overflow at chord ${t}`);
          }
          if (spacing > style.maxSpacing) {
            violations.push({
              kind: "spacing",
              chordIndex: t,
              voiceIndex: i,
              otherVoiceIndex: i - 1,
              detail: `spacing ${spacing} exceeds max_spacing ${style.maxSpacing}`,
            });
          }
        }
      }
      if (!style.allowUnison) {
        for (let p = 0; p < i; p++) {
          if (s === cleanRow[p]!) {
            violations.push({
              kind: "unison",
              chordIndex: t,
              voiceIndex: i,
              otherVoiceIndex: p,
              detail: `voice '${v.id}' (${s}) duplicates '${voices[p]!.id}'`,
            });
          }
        }
      }
    }

    let frets: number[] = [];
    let span = 0;
    let position = 0;
    let rawStatic = 0;
    if (guitar) {
      frets = new Array<number>(cleanRow.length);
      let minF = Infinity;
      let maxF = -Infinity;
      let sumF = 0;
      for (let i = 0; i < cleanRow.length; i++) {
        const f = safeSubInt(cleanRow[i]!, guitar.openSteps[i]!);
        if (f === undefined) {
          return fail("NUMERIC_OVERFLOW", `Guitar fret computation overflow at chord ${t}, voice ${i}`);
        }
        frets[i] = f;
        if (f < 0 || f > guitar.maxFret) {
          violations.push({
            kind: "fret_range",
            chordIndex: t,
            voiceIndex: i,
            otherVoiceIndex: -1,
            detail: `fret ${f} outside [0, ${guitar.maxFret}]`,
          });
        }
        const nextSum = safeAddInt(sumF, f);
        if (nextSum === undefined) {
          return fail("NUMERIC_OVERFLOW", `Guitar fret sum overflow at chord ${t}`);
        }
        sumF = nextSum;
        if (f > 0) {
          if (f < minF) minF = f;
          if (f > maxF) maxF = f;
        }
      }
      if (minF !== Infinity) {
        const sp = safeSubInt(maxF, minF);
        if (sp === undefined) {
          return fail("NUMERIC_OVERFLOW", `Guitar fret span overflow at chord ${t}`);
        }
        span = sp;
        position = minF;
        if (span > guitar.maxSpan) {
          violations.push({
            kind: "fret_span",
            chordIndex: t,
            voiceIndex: -1,
            otherVoiceIndex: -1,
            detail: `fret span ${span} exceeds max_span ${guitar.maxSpan}`,
          });
        }
      }
      const rs = safeAddInt(span, sumF);
      if (rs === undefined) {
        return fail("NUMERIC_OVERFLOW", `Guitar static cost overflow at chord ${t}`);
      }
      rawStatic = rs;
    }

    candidates.push({ steps: cleanRow, frets, span, position, rawStatic });

    if (t > 0) {
      const prev = candidates[t - 1]!;
      const cur = candidates[t]!;
      for (let i = 0; i < voices.length; i++) {
        const maxLeap = voices[i]!.maxLeap;
        if (maxLeap !== undefined) {
          const delta = safeAbsDiffInt(cur.steps[i]!, prev.steps[i]!);
          if (delta === undefined) {
            return fail("NUMERIC_OVERFLOW", `Voice leap difference overflow at chord ${t}, voice ${i}`);
          }
          if (delta > maxLeap) {
            violations.push({
              kind: "leap",
              chordIndex: t,
              voiceIndex: i,
              otherVoiceIndex: -1,
              detail: `voice '${voices[i]!.id}' leap ${delta} exceeds max_leap ${maxLeap}`,
            });
          }
        }
      }
      if (style.forbidParallel.length > 0) {
        for (let i = 0; i < voices.length; i++) {
          for (let j = i + 1; j < voices.length; j++) {
            const da = safeSubInt(cur.steps[i]!, prev.steps[i]!);
            const db = safeSubInt(cur.steps[j]!, prev.steps[j]!);
            if (da === undefined || db === undefined) {
              return fail("NUMERIC_OVERFLOW", `Voice motion difference overflow at chord ${t}`);
            }
            if (da === 0 || db === 0 || Math.sign(da) !== Math.sign(db)) continue;
            const spanA = safeAbsDiffInt(prev.steps[j]!, prev.steps[i]!);
            const spanB = safeAbsDiffInt(cur.steps[j]!, cur.steps[i]!);
            if (spanA === undefined || spanB === undefined) {
              return fail("NUMERIC_OVERFLOW", `Harmonic interval span overflow at chord ${t}`);
            }
            const ia = posMod(spanA, tuning.octaveSteps);
            const ib = posMod(spanB, tuning.octaveSteps);
            if (ia === ib && style.forbidParallel.includes(ia)) {
              violations.push({
                kind: "parallel",
                chordIndex: t,
                voiceIndex: i,
                otherVoiceIndex: j,
                detail: `forbidden parallel interval ${ia} between '${voices[i]!.id}' and '${voices[j]!.id}'`,
              });
            }
          }
        }
      }
    }
  }

  let motionCost = 0;
  let handCost = 0;
  let staticCost = candidates[0]!.rawStatic;
  let totalExact = alg.bigS * BigInt(candidates[0]!.rawStatic);
  for (let t = 1; t < candidates.length; t++) {
    const rawMH = computeRawMotionAndHand(candidates[t - 1]!, candidates[t]!, guitar !== undefined);
    if (!rawMH.ok) return rawMH;
    totalExact += edgeCostExact(rawMH.motion, rawMH.hand, candidates[t]!.rawStatic, alg);
    const mSum = safeAddInt(motionCost, rawMH.motion);
    const hSum = safeAddInt(handCost, rawMH.hand);
    const sSum = safeAddInt(staticCost, candidates[t]!.rawStatic);
    if (mSum === undefined || hSum === undefined || sSum === undefined) {
      return fail("NUMERIC_OVERFLOW", `Validated cost component overflows at chord ${t}`);
    }
    motionCost = mSum;
    handCost = hSum;
    staticCost = sSum;
  }

  const finalCost = dyadicToFloat64(totalExact, alg.commonExp);
  if (finalCost === undefined) {
    return fail("NUMERIC_OVERFLOW", "Validated progression cost overflows finite IEEE-754 range");
  }

  return {
    ok: true,
    valid: violations.length === 0,
    cost: finalCost,
    motionCost: normZero(motionCost),
    handCost: normZero(handCost),
    staticCost: normZero(staticCost),
    violations,
  };
}

// --- Simon PureLibrary Types & Marshaling ---

export const TYPE_VOICE_SPEC = typeRecord({
  id: TYPE_TEXT,
  min: TYPE_NUM,
  max: TYPE_NUM,
  max_leap: TYPE_NUM,
});

export const TYPE_VOICING_STYLE = typeRecord({
  forbid_parallel: typeList(TYPE_NUM),
  max_spacing: TYPE_NUM,
  allow_unison: TYPE_BOOL,
  allow_crossing: TYPE_BOOL,
  motion_weight: TYPE_NUM,
  hand_weight: TYPE_NUM,
  static_weight: TYPE_NUM,
});

export const TYPE_GUITAR_SPEC = typeRecord({
  open_steps: typeList(TYPE_NUM),
  max_fret: TYPE_NUM,
  max_span: TYPE_NUM,
});

export const TYPE_VOICING_STEP = typeRecord({
  chord_index: TYPE_NUM,
  steps: typeList(TYPE_NUM),
  frets: typeList(TYPE_NUM),
  span: TYPE_NUM,
  position: TYPE_NUM,
  static_cost: TYPE_NUM,
});

export const TYPE_VOICING_STATS = typeRecord({
  chords: TYPE_NUM,
  voices: TYPE_NUM,
  candidate_counts: typeList(TYPE_NUM),
  states_evaluated: TYPE_NUM,
  transitions_tested: TYPE_NUM,
  transitions_pruned: TYPE_NUM,
  transitions_accepted: TYPE_NUM,
  parallel_rejected: TYPE_NUM,
  optimal: TYPE_BOOL,
});

export const TYPE_VOICING_SOLUTION = typeRecord({
  tuning: TYPE_TEXT,
  octave_steps: TYPE_NUM,
  cost: TYPE_NUM,
  motion_cost: TYPE_NUM,
  hand_cost: TYPE_NUM,
  static_cost: TYPE_NUM,
  steps: typeList(typeList(TYPE_NUM)),
  frets: typeList(typeList(TYPE_NUM)),
  chord_details: typeList(TYPE_VOICING_STEP),
  stats: TYPE_VOICING_STATS,
});

export const TYPE_VOICING_VIOLATION = typeRecord({
  kind: TYPE_TEXT,
  chord_index: TYPE_NUM,
  voice_index: TYPE_NUM,
  other_voice_index: TYPE_NUM,
  detail: TYPE_TEXT,
});

export const TYPE_VOICING_VALIDATION = typeRecord({
  valid: TYPE_BOOL,
  cost: TYPE_NUM,
  motion_cost: TYPE_NUM,
  hand_cost: TYPE_NUM,
  static_cost: TYPE_NUM,
  violations: typeList(TYPE_VOICING_VIOLATION),
});

function typeOutcome(item: SimonType): SimonType {
  return typeVariant(
    "<builtin>",
    "Outcome",
    [
      { tag: "Ok", fields: [{ name: "value", type: item }] },
      { tag: "Err", fields: [{ name: "message", type: TYPE_TEXT }] },
    ],
    [item],
    "Outcome"
  );
}

function makeRecord(fields: Record<string, SimonValue>): SimonValue {
  return Object.freeze(Object.assign(Object.create(null), fields)) as unknown as SimonValue;
}

function makeOutcomeOk(value: SimonValue): SimonValue {
  return Object.freeze(
    Object.assign(Object.create(null), {
      __simon: "variant",
      type: "Outcome",
      typeId: "<builtin>:Outcome",
      tag: "Ok",
      fields: Object.freeze(Object.assign(Object.create(null), { value })),
    })
  ) as unknown as SimonValue;
}

function makeOutcomeErr(code: VoicingErrorCode, message: string): SimonValue {
  return Object.freeze(
    Object.assign(Object.create(null), {
      __simon: "variant",
      type: "Outcome",
      typeId: "<builtin>:Outcome",
      tag: "Err",
      fields: Object.freeze(Object.assign(Object.create(null), { message: `[${code}] ${message}` })),
    })
  ) as unknown as SimonValue;
}

function requireSafeIntArg(v: unknown, label: string): number {
  if (!isInt(v)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a safe integer, got ${String(v)}`);
  }
  return normZero(v);
}

function readVoicesArg(raw: unknown): VoiceSpecInput[] {
  const arr = raw as readonly Readonly<Record<string, unknown>>[];
  return arr.map((v) => ({
    id: v.id as string,
    min: v.min as number,
    max: v.max as number,
    maxLeap: v.max_leap as number,
  }));
}

function readStyleArg(raw: unknown): VoicingStyleInput {
  const s = raw as Readonly<Record<string, unknown>>;
  return {
    forbidParallelIntervals: s.forbid_parallel as readonly number[],
    maxSpacing: s.max_spacing as number,
    allowUnison: s.allow_unison as boolean,
    allowCrossing: s.allow_crossing as boolean,
    motionWeight: s.motion_weight as number,
    handWeight: s.hand_weight as number,
    staticWeight: s.static_weight as number,
  };
}

function readGuitarArg(raw: unknown): GuitarSpecInput {
  const g = raw as Readonly<Record<string, unknown>>;
  return {
    openSteps: g.open_steps as readonly number[],
    maxFret: g.max_fret as number,
    maxSpan: g.max_span as number,
  };
}

function toSimonSolution(sol: VoicingSolutionResult, ctx: PureFnContext): SimonValue {
  ctx.alloc(sol.steps.length * 4 + 4);
  return makeRecord({
    tuning: sol.tuning.name,
    octave_steps: sol.tuning.octaveSteps,
    cost: sol.cost,
    motion_cost: sol.motionCost,
    hand_cost: sol.handCost,
    static_cost: sol.staticCost,
    steps: Object.freeze(sol.steps.map((row) => Object.freeze(row.slice()))),
    frets: Object.freeze(sol.frets.map((row) => Object.freeze(row.slice()))),
    chord_details: Object.freeze(
      sol.chordDetails.map((d) =>
        makeRecord({
          chord_index: d.chordIndex,
          steps: Object.freeze(d.steps.slice()),
          frets: Object.freeze(d.frets.slice()),
          span: d.span,
          position: d.position,
          static_cost: d.staticCost,
        })
      )
    ),
    stats: makeRecord({
      chords: sol.stats.chords,
      voices: sol.stats.voices,
      candidate_counts: Object.freeze(sol.stats.candidateCounts.slice()),
      states_evaluated: sol.stats.statesEvaluated,
      transitions_tested: sol.stats.transitionsTested,
      transitions_pruned: sol.stats.transitionsPruned,
      transitions_accepted: sol.stats.transitionsAccepted,
      parallel_rejected: sol.stats.parallelRejected,
      optimal: sol.stats.optimal,
    }),
  });
}

function runSolveSimon(
  chordsRaw: SimonValue,
  voicesRaw: SimonValue,
  tuningRaw: SimonValue,
  styleRaw: SimonValue,
  guitarRaw: SimonValue | undefined,
  ctx: PureFnContext
): SimonValue {
  ctx.burnFuel(1);
  if (!Array.isArray(voicesRaw) || voicesRaw.length < 1 || voicesRaw.length > VOICING_LIMITS.maxVoices) {
    return makeOutcomeErr("INVALID_VOICES", `voices must contain 1..${VOICING_LIMITS.maxVoices} entries`);
  }
  if (!Array.isArray(chordsRaw) || chordsRaw.length < 1 || chordsRaw.length > VOICING_LIMITS.maxChords) {
    return makeOutcomeErr("INVALID_CHORDS", `chords must contain 1..${VOICING_LIMITS.maxChords} entries`);
  }
  const res = solveGlobalVoicing(
    {
      tuning: tuningRaw as string,
      voices: readVoicesArg(voicesRaw),
      chords: chordsRaw as readonly (readonly number[])[],
      style: readStyleArg(styleRaw),
      ...(guitarRaw !== undefined ? { guitar: readGuitarArg(guitarRaw) } : {}),
    },
    ctx
  );
  if (!res.ok) {
    return makeOutcomeErr(res.code, res.message);
  }
  return makeOutcomeOk(toSimonSolution(res, ctx));
}

export const STD_MUSIC_VOICING: PureLibrary = {
  id: "std.music_voicing",
  version: "1",
  functions: [
    {
      name: "voicing.voice",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "id", type: TYPE_TEXT },
        { name: "min", type: TYPE_NUM },
        { name: "max", type: TYPE_NUM },
        { name: "max_leap", type: TYPE_NUM },
      ],
      returnType: TYPE_VOICE_SPEC,
      summary: "Construct an explicit voice register and leap-bound specification (max_leap = -1 for unbounded)",
      impl: ([idRaw, minRaw, maxRaw, leapRaw], ctx) => {
        ctx.alloc(1);
        const id = idRaw as string;
        const min = requireSafeIntArg(minRaw, "min");
        const max = requireSafeIntArg(maxRaw, "max");
        const maxLeap = requireSafeIntArg(leapRaw, "max_leap");
        if (id.length === 0 || min > max || maxLeap < -1) {
          throw new DataBoundaryError(
            "INVALID_ARGUMENT",
            "voicing.voice requires non-empty id, min <= max, and max_leap >= -1"
          );
        }
        return makeRecord({ id, min, max, max_leap: maxLeap });
      },
    },
    {
      name: "voicing.default_style",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "forbid_parallel", type: typeList(TYPE_NUM) },
        { name: "max_spacing", type: TYPE_NUM },
      ],
      returnType: TYPE_VOICING_STYLE,
      summary: "Construct a standard non-crossing voicing style with forbidden parallel intervals and spacing bound",
      impl: ([parRaw, spacingRaw], ctx) => {
        const rawList = parRaw as readonly number[];
        if (rawList.length > VOICING_LIMITS.maxRawForbidParallel) {
          throw new DataBoundaryError(
            "INVALID_ARGUMENT",
            `forbid_parallel length (${rawList.length}) exceeds ceiling (${VOICING_LIMITS.maxRawForbidParallel})`
          );
        }
        ctx.burnFuel(1 + rawList.length);
        ctx.alloc(1);
        const par = rawList.map((x, i) => requireSafeIntArg(x, `forbid_parallel[${i}]`));
        const maxSpacing = requireSafeIntArg(spacingRaw, "max_spacing");
        if (maxSpacing < -1) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "max_spacing must be >= -1");
        }
        return makeRecord({
          forbid_parallel: Object.freeze(par),
          max_spacing: maxSpacing,
          allow_unison: false,
          allow_crossing: false,
          motion_weight: DEFAULT_COST_MODEL.motionWeight,
          hand_weight: DEFAULT_COST_MODEL.handWeight,
          static_weight: DEFAULT_COST_MODEL.staticWeight,
        });
      },
    },
    {
      name: "voicing.style",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "forbid_parallel", type: typeList(TYPE_NUM) },
        { name: "max_spacing", type: TYPE_NUM },
        { name: "allow_unison", type: TYPE_BOOL },
        { name: "allow_crossing", type: TYPE_BOOL },
        { name: "motion_weight", type: TYPE_NUM },
        { name: "hand_weight", type: TYPE_NUM },
        { name: "static_weight", type: TYPE_NUM },
      ],
      returnType: TYPE_VOICING_STYLE,
      summary: "Construct a full voicing style including unison, crossing, and cost-model weights",
      impl: ([parRaw, spacingRaw, unisonRaw, crossRaw, mwRaw, hwRaw, swRaw], ctx) => {
        const rawList = parRaw as readonly number[];
        if (rawList.length > VOICING_LIMITS.maxRawForbidParallel) {
          throw new DataBoundaryError(
            "INVALID_ARGUMENT",
            `forbid_parallel length (${rawList.length}) exceeds ceiling (${VOICING_LIMITS.maxRawForbidParallel})`
          );
        }
        ctx.burnFuel(1 + rawList.length);
        ctx.alloc(1);
        const par = rawList.map((x, i) => requireSafeIntArg(x, `forbid_parallel[${i}]`));
        const maxSpacing = requireSafeIntArg(spacingRaw, "max_spacing");
        if (maxSpacing < -1) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "max_spacing must be >= -1");
        }
        const mw = mwRaw as number;
        const hw = hwRaw as number;
        const sw = swRaw as number;
        if (!Number.isFinite(mw) || mw < 0 || !Number.isFinite(hw) || hw < 0 || !Number.isFinite(sw) || sw < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "cost weights must be finite and non-negative");
        }
        return makeRecord({
          forbid_parallel: Object.freeze(par),
          max_spacing: maxSpacing,
          allow_unison: Boolean(unisonRaw),
          allow_crossing: Boolean(crossRaw),
          motion_weight: normZero(mw),
          hand_weight: normZero(hw),
          static_weight: normZero(sw),
        });
      },
    },
    {
      name: "voicing.guitar",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "open_steps", type: typeList(TYPE_NUM) },
        { name: "max_fret", type: TYPE_NUM },
        { name: "max_span", type: TYPE_NUM },
      ],
      returnType: TYPE_GUITAR_SPEC,
      summary: "Construct explicit guitar fretboard feasibility constraints (open string steps, max fret, max span)",
      impl: ([openRaw, maxFretRaw, maxSpanRaw], ctx) => {
        const rawList = openRaw as readonly number[];
        if (rawList.length < 1 || rawList.length > VOICING_LIMITS.maxVoices) {
          throw new DataBoundaryError(
            "INVALID_ARGUMENT",
            `voicing.guitar open_steps must contain 1..${VOICING_LIMITS.maxVoices} entries`
          );
        }
        ctx.burnFuel(rawList.length);
        ctx.alloc(1);
        const open = rawList.map((x, i) => requireSafeIntArg(x, `open_steps[${i}]`));
        const maxFret = requireSafeIntArg(maxFretRaw, "max_fret");
        const maxSpan = requireSafeIntArg(maxSpanRaw, "max_span");
        if (maxFret < 0 || maxSpan < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "voicing.guitar requires non-negative max_fret and max_span");
        }
        return makeRecord({
          open_steps: Object.freeze(open),
          max_fret: maxFret,
          max_span: maxSpan,
        });
      },
    },
    {
      name: "voicing.tuning_steps",
      library: "std.music_voicing",
      version: "1",
      params: [{ name: "tuning", type: TYPE_TEXT }],
      returnType: typeOutcome(TYPE_NUM),
      summary: "Resolve explicit tuning ('12-edo', '19-edo', '31-edo', or 'edo:<N>') to integer octave steps",
      impl: ([tuningRaw]) => {
        const res = normalizeTuning(tuningRaw as string);
        if (!res.ok) return makeOutcomeErr(res.code, res.message);
        return makeOutcomeOk(res.value.octaveSteps);
      },
    },
    {
      name: "voicing.solve",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "chords", type: typeList(typeList(TYPE_NUM)) },
        { name: "voices", type: typeList(TYPE_VOICE_SPEC) },
        { name: "tuning", type: TYPE_TEXT },
        { name: "style", type: TYPE_VOICING_STYLE },
      ],
      returnType: typeOutcome(TYPE_VOICING_SOLUTION),
      summary: "Globally optimal bounded constrained DP voice leading across a chord progression",
      impl: ([chordsRaw, voicesRaw, tuningRaw, styleRaw], ctx) =>
        runSolveSimon(chordsRaw!, voicesRaw!, tuningRaw!, styleRaw!, undefined, ctx),
    },
    {
      name: "voicing.solve_guitar",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "chords", type: typeList(typeList(TYPE_NUM)) },
        { name: "voices", type: typeList(TYPE_VOICE_SPEC) },
        { name: "tuning", type: TYPE_TEXT },
        { name: "style", type: TYPE_VOICING_STYLE },
        { name: "guitar", type: TYPE_GUITAR_SPEC },
      ],
      returnType: typeOutcome(TYPE_VOICING_SOLUTION),
      summary: "Globally optimal bounded constrained DP voice leading with guitar fretboard feasibility",
      impl: ([chordsRaw, voicesRaw, tuningRaw, styleRaw, guitarRaw], ctx) =>
        runSolveSimon(chordsRaw!, voicesRaw!, tuningRaw!, styleRaw!, guitarRaw, ctx),
    },
    {
      name: "voicing.validate",
      library: "std.music_voicing",
      version: "1",
      params: [
        { name: "chords", type: typeList(typeList(TYPE_NUM)) },
        { name: "voices", type: typeList(TYPE_VOICE_SPEC) },
        { name: "tuning", type: TYPE_TEXT },
        { name: "style", type: TYPE_VOICING_STYLE },
        { name: "steps_list", type: typeList(typeList(TYPE_NUM)) },
      ],
      returnType: typeOutcome(TYPE_VOICING_VALIDATION),
      summary: "Validate a candidate voicing progression against voice, spacing, leap, and parallel constraints",
      impl: ([chordsRaw, voicesRaw, tuningRaw, styleRaw, stepsRaw], ctx) => {
        ctx.burnFuel(1);
        if (!Array.isArray(voicesRaw) || voicesRaw.length < 1 || voicesRaw.length > VOICING_LIMITS.maxVoices) {
          return makeOutcomeErr("INVALID_VOICES", `voices must contain 1..${VOICING_LIMITS.maxVoices} entries`);
        }
        if (!Array.isArray(chordsRaw) || chordsRaw.length < 1 || chordsRaw.length > VOICING_LIMITS.maxChords) {
          return makeOutcomeErr("INVALID_CHORDS", `chords must contain 1..${VOICING_LIMITS.maxChords} entries`);
        }
        if (!Array.isArray(stepsRaw) || stepsRaw.length !== chordsRaw.length) {
          return makeOutcomeErr("INVALID_STEPS", "steps_list length must equal chord count");
        }
        const res = validateVoicingProgression(
          {
            tuning: tuningRaw as string,
            voices: readVoicesArg(voicesRaw),
            chords: chordsRaw as readonly (readonly number[])[],
            style: readStyleArg(styleRaw),
          },
          stepsRaw as readonly (readonly number[])[],
          ctx
        );
        if (!res.ok) return makeOutcomeErr(res.code, res.message);
        ctx.alloc(1 + res.violations.length);
        return makeOutcomeOk(
          makeRecord({
            valid: res.valid,
            cost: res.cost,
            motion_cost: res.motionCost,
            hand_cost: res.handCost,
            static_cost: res.staticCost,
            violations: Object.freeze(
              res.violations.map((v) =>
                makeRecord({
                  kind: v.kind,
                  chord_index: v.chordIndex,
                  voice_index: v.voiceIndex,
                  other_voice_index: v.otherVoiceIndex,
                  detail: v.detail,
                })
              )
            ),
          })
        );
      },
    },
  ],
};
