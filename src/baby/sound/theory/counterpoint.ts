/**
 * Simon Baby Sound — four-part voice-leading and species counterpoint.
 * Pure, deterministic, bounded. SATB ranges and classical part-writing rules.
 */

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export type VoiceName = "S" | "A" | "T" | "B";
export interface SATBVoicing {
  readonly S: number;
  readonly A: number;
  readonly T: number;
  readonly B: number;
}

export const SATB_RANGES: Readonly<Record<VoiceName, { readonly min: number; readonly max: number }>> = Object.freeze({
  S: Object.freeze({ min: 60, max: 81 }), // C4–A5
  A: Object.freeze({ min: 55, max: 74 }), // G3–D5
  T: Object.freeze({ min: 48, max: 67 }), // C3–G4
  B: Object.freeze({ min: 40, max: 60 }), // E2–C4
});

export interface VoiceLeadingOptions {
  readonly maxLeapSemitones?: number;
  readonly allowVoiceCrossing?: boolean;
  readonly maxSpacingSemitones?: number; // between adjacent upper voices (default 12), bass-tenor <= 19
}

export interface VoiceLeadingViolation {
  readonly code: "PARALLEL_FIFTHS" | "PARALLEL_OCTAVES" | "HIDDEN_FIFTHS" | "VOICE_OVERLAP" | "VOICE_CROSSING" | "SPACING" | "RANGE" | "LARGE_LEAP" | "UNRESOLVED_LEADING_TONE" | "DOUBLED_LEADING_TONE";
  readonly detail: string;
  readonly voices: readonly VoiceName[];
  readonly severity: "hard" | "soft";
}

export interface VoiceLeadingReport {
  readonly from: SATBVoicing;
  readonly to: SATBVoicing;
  readonly cost: number; // total L1 semitone motion
  readonly perVoiceMotion: SATBVoicing;
  readonly totalMotion: number;
  readonly contraryMotion: boolean;
  readonly similarMotion: boolean;
  readonly obliqueMotion: boolean;
  readonly violations: readonly VoiceLeadingViolation[];
  readonly hardViolationCount: number;
  readonly acceptable: boolean;
}

const VOICE_ORDER: readonly VoiceName[] = Object.freeze(["S", "A", "T", "B"]);

function voiceArray(v: SATBVoicing): number[] {
  return [v.S, v.A, v.T, v.B];
}

export function validateSATBVoicing(v: SATBVoicing): readonly VoiceLeadingViolation[] {
  const out: VoiceLeadingViolation[] = [];
  for (const name of VOICE_ORDER) {
    const p = v[name];
    if (!Number.isFinite(p)) { out.push({ code: "RANGE", detail: `${name} pitch must be finite`, voices: [name], severity: "hard" }); continue; }
    const r = SATB_RANGES[name];
    if (p < r.min || p > r.max) out.push({ code: "RANGE", detail: `${name}=${p} outside [${r.min},${r.max}]`, voices: [name], severity: "hard" });
  }
  if (v.S < v.A) out.push({ code: "VOICE_CROSSING", detail: `S(${v.S}) below A(${v.A})`, voices: ["S", "A"], severity: "hard" });
  if (v.A < v.T) out.push({ code: "VOICE_CROSSING", detail: `A(${v.A}) below T(${v.T})`, voices: ["A", "T"], severity: "hard" });
  if (v.T < v.B) out.push({ code: "VOICE_CROSSING", detail: `T(${v.T}) below B(${v.B})`, voices: ["T", "B"], severity: "hard" });
  if (v.S - v.A > 12) out.push({ code: "SPACING", detail: `S–A spacing ${v.S - v.A} > 12 semitones`, voices: ["S", "A"], severity: "soft" });
  if (v.A - v.T > 12) out.push({ code: "SPACING", detail: `A–T spacing ${v.A - v.T} > 12 semitones`, voices: ["A", "T"], severity: "soft" });
  if (v.T - v.B > 19) out.push({ code: "SPACING", detail: `T–B spacing ${v.T - v.B} > 19 semitones`, voices: ["T", "B"], severity: "soft" });
  return Object.freeze(out);
}

function intervalClass(a: number, b: number): number {
  const d = Math.abs(a - b) % 12;
  return Math.min(d, 12 - d);
}

/** Check a two-chord SATB progression for classical voice-leading rules. */
export function checkVoiceLeading(from: SATBVoicing, to: SATBVoicing, options: VoiceLeadingOptions = {}): VoiceLeadingReport {
  const maxLeap = options.maxLeapSemitones ?? 12;
  const allowCrossing = options.allowVoiceCrossing ?? false;
  const violations: VoiceLeadingViolation[] = [];
  for (const v of validateSATBVoicing(from)) violations.push(v);
  for (const v of validateSATBVoicing(to)) violations.push(v);

  const motion: Record<VoiceName, number> = { S: to.S - from.S, A: to.A - from.A, T: to.T - from.T, B: to.B - from.B };
  for (const name of VOICE_ORDER) {
    const d = motion[name];
    if (Math.abs(d) > maxLeap) violations.push({ code: "LARGE_LEAP", detail: `${name} moves ${d} semitones (> ${maxLeap})`, voices: [name], severity: "soft" });
  }
  // Voice overlap: a voice moves beyond the previous pitch of an adjacent voice
  if (!allowCrossing) {
    if (to.A > from.S) violations.push({ code: "VOICE_OVERLAP", detail: `A(${to.A}) overlaps previous S(${from.S})`, voices: ["S", "A"], severity: "soft" });
    if (to.S < from.A) violations.push({ code: "VOICE_OVERLAP", detail: `S(${to.S}) overlaps previous A(${from.A})`, voices: ["S", "A"], severity: "soft" });
    if (to.T > from.A) violations.push({ code: "VOICE_OVERLAP", detail: `T(${to.T}) overlaps previous A(${from.A})`, voices: ["A", "T"], severity: "soft" });
    if (to.A < from.T) violations.push({ code: "VOICE_OVERLAP", detail: `A(${to.A}) overlaps previous T(${from.T})`, voices: ["A", "T"], severity: "soft" });
    if (to.B > from.T) violations.push({ code: "VOICE_OVERLAP", detail: `B(${to.B}) overlaps previous T(${from.T})`, voices: ["T", "B"], severity: "soft" });
    if (to.T < from.B) violations.push({ code: "VOICE_OVERLAP", detail: `T(${to.T}) overlaps previous B(${from.B})`, voices: ["T", "B"], severity: "soft" });
  }
  // Parallel perfect fifths/octaves across all pairs moving in the same direction
  for (let i = 0; i < VOICE_ORDER.length; i++) {
    for (let j = i + 1; j < VOICE_ORDER.length; j++) {
      const va = VOICE_ORDER[i]!;
      const vb = VOICE_ORDER[j]!;
      const d1 = motion[va];
      const d2 = motion[vb];
      if (d1 === 0 || d2 === 0) continue;
      if (Math.sign(d1) !== Math.sign(d2)) continue;
      const pcBefore = ((from[va] - from[vb]) % 12 + 12) % 12;
      const pcAfter = ((to[va] - to[vb]) % 12 + 12) % 12;
      const fifth = (v: number) => v === 7 || v === 5;
      if (fifth(pcBefore) && fifth(pcAfter)) {
        violations.push({ code: "PARALLEL_FIFTHS", detail: `${va}/${vb} move in parallel perfect fifths`, voices: [va, vb], severity: "hard" });
      }
      if (pcBefore === 0 && pcAfter === 0) {
        violations.push({ code: "PARALLEL_OCTAVES", detail: `${va}/${vb} move in parallel octaves`, voices: [va, vb], severity: "hard" });
      }
      // Hidden (direct) fifths/octaves in outer voices with soprano leap
      if (va === "S" && vb === "B" && Math.abs(d1) > 2) {
        if (fifth(pcAfter) || pcAfter === 0) {
          violations.push({ code: "HIDDEN_FIFTHS", detail: `S/B approach perfect interval by similar motion with soprano leap`, voices: ["S", "B"], severity: "soft" });
        }
      }
    }
  }
  // Leading tone resolution (major-key V->I style): if soprano or inner voice has major 7th of dominant chord resolving down, detect if it rises instead of resolving down by semitone
  // Generic check: a pitch class that is a semitone below the chord root of 'to' should resolve down if it moves by step
  const toRoot = to.B % 12;
  for (const name of ["S", "A", "T"] as const) {
    const prev = from[name];
    const cur = to[name];
    if ((prev % 12) === ((toRoot + 11) % 12)) {
      // leading tone to the next chord root
      if (cur - prev !== 1) {
        // if it doesn't resolve up by semitone (or stay, implying chord-tone change) flag soft
        if (cur - prev > 0) violations.push({ code: "UNRESOLVED_LEADING_TONE", detail: `${name} leading tone ${prev} rises to ${cur} instead of resolving`, voices: [name], severity: "soft" });
      }
    }
  }
  const cost = Math.abs(motion.S) + Math.abs(motion.A) + Math.abs(motion.T) + Math.abs(motion.B);
  const hard = violations.filter((v) => v.severity === "hard").length;
  const outer = Math.sign(motion.S) * Math.sign(motion.B);
  let sameDirCount = 0;
  let zeroCount = 0;
  for (const name of VOICE_ORDER) {
    if (motion[name] === 0) zeroCount++;
  }
  void sameDirCount;
  const allNonZero = VOICE_ORDER.every((n) => motion[n] !== 0);
  const contrary = allNonZero ? VOICE_ORDER.every((n) => Math.sign(motion[n]) === outer || motion[n] === 0) && outer < 0 : outer < 0;
  const similar = outer > 0 && allNonZero;
  const oblique = zeroCount > 0;
  return Object.freeze({
    from,
    to,
    cost,
    perVoiceMotion: Object.freeze({ S: motion.S, A: motion.A, T: motion.T, B: motion.B }),
    totalMotion: cost,
    contraryMotion: contrary,
    similarMotion: similar,
    obliqueMotion: oblique,
    violations: Object.freeze(violations),
    hardViolationCount: hard,
    acceptable: hard === 0,
  });
}

/** Generate all sensible voicings of a pitch-class set within SATB ranges, ranked deterministically. */
export function generateSATBVoicings(pitchClasses: readonly number[], maxVoicings = 64): readonly SATBVoicing[] {
  const pcs = [...new Set(pitchClasses.map((p) => ((Math.round(p) % 12) + 12) % 12))].sort((a, b) => a - b);
  if (pcs.length === 0) bad("INVALID_CHORD", "pitchClasses must be non-empty");
  const candidatesFor = (name: VoiceName): number[] => {
    const r = SATB_RANGES[name];
    const out: number[] = [];
    for (let p = r.min; p <= r.max; p++) if (pcs.includes(p % 12)) out.push(p);
    return out;
  };
  const S = candidatesFor("S"); const A = candidatesFor("A"); const T = candidatesFor("T"); const B = candidatesFor("B");
  const out: SATBVoicing[] = [];
  // Prefer: all chord pcs present, root in bass (if root supplied as first pc), compact spacing.
  for (const b of B) {
    if (b % 12 !== pcs[0]) continue;
    for (const t of T) {
      if (t < b) continue;
      for (const a of A) {
        if (a < t) continue;
        for (const s of S) {
          if (s < a) continue;
          if (s - a > 12 || a - t > 12 || t - b > 19) continue;
          const covered = new Set([b % 12, t % 12, a % 12, s % 12]);
          if (!pcs.every((p) => covered.has(p))) continue;
          out.push(Object.freeze({ S: s, A: a, T: t, B: b }));
          if (out.length >= maxVoicings) return Object.freeze(out);
        }
      }
    }
  }
  return Object.freeze(out);
}

/** Choose the lowest-cost acceptable SATB voicing for `toPcs` given the previous voicing. */
export function voiceFourParts(from: SATBVoicing, toPitchClasses: readonly number[], options: VoiceLeadingOptions = {}): { readonly voicing: SATBVoicing; readonly report: VoiceLeadingReport; readonly alternativesConsidered: number } {
  const voicings = generateSATBVoicings(toPitchClasses, 128);
  if (voicings.length === 0) bad("NO_VOICING", "no SATB voicing satisfies ranges/spacing/coverage");
  let best: { voicing: SATBVoicing; report: VoiceLeadingReport } | null = null;
  let considered = 0;
  for (const v of voicings) {
    const report = checkVoiceLeading(from, v, options);
    considered++;
    if (!best) { best = { voicing: v, report }; continue; }
    const score = (r: VoiceLeadingReport) => r.hardViolationCount * 1000 + r.cost + r.violations.filter((x) => x.severity === "soft").length * 3;
    if (score(report) < score(best.report)) best = { voicing: v, report };
  }
  return Object.freeze({ voicing: best!.voicing, report: best!.report, alternativesConsidered: considered });
}

// ---------------------------------------------------------------------------
// Species counterpoint
// ---------------------------------------------------------------------------

export class CounterpointError extends Error { constructor(readonly code: string, msg: string) { super(msg); this.name = "CounterpointError"; } }

export interface CounterpointNote {
  readonly beat: number;
  readonly pitch: number;
}

export interface SpeciesCounterpointOptions {
  readonly species: 1 | 2; // 1 = note against note, 2 = two notes against one
  readonly cantusFirmus: readonly number[]; // MIDI pitches, one per beat (species 1: counterpoint length = cf length; species 2: 2x)
  readonly fixedStart?: number; // optional fixed starting counterpoint pitch
  readonly octave?: number; // 8 or 15 above? default 8 (counterpoint above cantus)
  readonly maxSolutions?: number;
}

export interface CounterpointSolution {
  readonly species: 1 | 2;
  readonly cantusFirmus: readonly number[];
  readonly counterpoint: readonly number[];
  readonly intervals: readonly number[]; // simple semitone classes against cantus
  readonly report: SpeciesReport;
}

export interface SpeciesViolation {
  readonly index: number;
  readonly code: "BAD_INTERVAL" | "PARALLEL_PERFECT" | "DIRECT_PERFECT" | "LEAP_TOO_LARGE" | "UNRESOLVED_LEAP" | "START_NOT_PERFECT" | "END_NOT_PERFECT" | "LARGE_LEAP" | "REPEATED_TONE" | "NO_CONTRARY_START";
  readonly detail: string;
  readonly severity: "hard" | "soft";
}

export interface SpeciesReport {
  readonly valid: boolean;
  readonly hardViolationCount: number;
  readonly softViolationCount: number;
  readonly violations: readonly SpeciesViolation[];
}

function isConsonant(semitones: number): boolean {
  const ic = Math.abs(semitones) % 12;
  const simple = Math.min(ic, 12 - ic);
  return simple === 0 || simple === 3 || simple === 4 || simple === 5 || simple === 7 || simple === 8 || simple === 9;
}

/** Check first or second species counterpoint against a cantus firmus. */
export function checkSpeciesCounterpoint(cantusFirmus: readonly number[], counterpoint: readonly number[], species: 1 | 2 = 1): SpeciesReport {
  if (!Array.isArray(cantusFirmus) || cantusFirmus.length < 2) bad("INVALID_COUNTERPOINT", "cantus firmus needs at least 2 notes");
  if (cantusFirmus.length > 32) bad("COUNTERPOINT_LIMIT", "cantus firmus limited to 32 notes");
  const expected = species === 1 ? cantusFirmus.length : cantusFirmus.length * 2;
  if (counterpoint.length !== expected) bad("INVALID_COUNTERPOINT", `species ${species} counterpoint length must be ${expected}, got ${counterpoint.length}`);
  const violations: SpeciesViolation[] = [];
  const cfAtCP = (cpIndex: number) => cantusFirmus[species === 1 ? cpIndex : Math.floor(cpIndex / 2)]!;
  const intervals = counterpoint.map((p, i) => p - cfAtCP(i));
  // Start and end must be perfect consonance (unison, fifth, octave)
  const perfect = (iv: number) => { const s = Math.abs(iv) % 12; return s === 0 || s === 7; };
  if (!perfect(intervals[0]!)) violations.push({ index: 0, code: "START_NOT_PERFECT", detail: `opening interval ${intervals[0]} is not perfect`, severity: "hard" });
  if (!perfect(intervals[intervals.length - 1]!)) violations.push({ index: counterpoint.length - 1, code: "END_NOT_PERFECT", detail: `closing interval ${intervals[intervals.length - 1]} is not perfect`, severity: "hard" });
  for (let i = 0; i < counterpoint.length; i++) {
    const iv = intervals[i]!;
    const strong = species === 1 || i % 2 === 0 || i === counterpoint.length - 1;
    if (strong && !isConsonant(iv)) violations.push({ index: i, code: "BAD_INTERVAL", detail: `dissonant interval ${iv} semitones on strong beat`, severity: "hard" });
    else if (!strong && !isConsonant(iv)) {
      // In species 2, a dissonant passing tone is allowed only if approached and left by step in the same direction
      const prev = counterpoint[i - 1]; const next = counterpoint[i + 1];
      if (prev === undefined || next === undefined) violations.push({ index: i, code: "BAD_INTERVAL", detail: `dissonant interval ${iv} at boundary`, severity: "hard" });
      else {
        const d1 = counterpoint[i]! - prev; const d2 = next - counterpoint[i]!;
        const stepPassing = Math.abs(d1) <= 2 && Math.abs(d2) <= 2 && Math.sign(d1) === Math.sign(d2);
        const neighbor = Math.abs(d1) <= 2 && Math.abs(d2) <= 2 && d1 === -d2;
        if (!stepPassing && !neighbor) violations.push({ index: i, code: "BAD_INTERVAL", detail: `weak-beat dissonance ${iv} is not a stepwise passing/neighbour tone`, severity: "hard" });
      }
    }
    if (i === 0) continue;
    const prevCp = counterpoint[i - 1]!;
    const prevCf = cfAtCP(i - 1);
    const cfMove = cfAtCP(i) - prevCf;
    const cpMove = counterpoint[i]! - prevCp;
    if (cpMove === 0) violations.push({ index: i, code: "REPEATED_TONE", detail: "counterpoint repeats the same pitch", severity: "soft" });
    if (Math.abs(cpMove) > 12) violations.push({ index: i, code: "LEAP_TOO_LARGE", detail: `leap of ${cpMove} semitones exceeds octave`, severity: "hard" });
    else if (Math.abs(cpMove) > 7) violations.push({ index: i, code: "LARGE_LEAP", detail: `leap of ${cpMove} semitones is larger than a fifth`, severity: "soft" });
    // Parallel perfect consonances when both voices move in the same direction
    if (cfMove !== 0 && cpMove !== 0 && Math.sign(cfMove) === Math.sign(cpMove)) {
      const p = Math.abs(intervals[i - 1]!) % 12;
      const c = Math.abs(intervals[i]!) % 12;
      if ((p === 0 || p === 7) && p === c) violations.push({ index: i, code: "PARALLEL_PERFECT", detail: `parallel perfect consonance (${p})`, severity: "hard" });
      if ((c === 0 || c === 7) && Math.abs(cpMove) > 2) violations.push({ index: i, code: "DIRECT_PERFECT", detail: `direct perfect consonance approached by leap`, severity: "soft" });
    }
    // leap resolution: after a leap, next motion should move in the opposite direction (not enforced on last note)
    if (i >= 2) {
      const prevMove = counterpoint[i - 1]! - counterpoint[i - 2]!;
      if (Math.abs(prevMove) > 2 && Math.sign(cpMove) === Math.sign(prevMove) && Math.abs(cpMove) > 0) {
        violations.push({ index: i, code: "UNRESOLVED_LEAP", detail: "leap not followed by motion in the opposite direction", severity: "soft" });
      }
    }
  }
  const hard = violations.filter((v) => v.severity === "hard").length;
  const soft = violations.filter((v) => v.severity === "soft").length;
  return Object.freeze({ valid: hard === 0, hardViolationCount: hard, softViolationCount: soft, violations: Object.freeze(violations) });
}

/** Deterministic bounded search for a first valid species-1 or species-2 counterpoint. */
export function generateSpeciesCounterpoint(options: SpeciesCounterpointOptions): CounterpointSolution {
  const { species, cantusFirmus } = options;
  if (!Array.isArray(cantusFirmus) || cantusFirmus.length < 2 || cantusFirmus.length > 24) bad("INVALID_COUNTERPOINT", "cantus firmus length must be 2..24");
  if (cantusFirmus.some((p) => !Number.isFinite(p))) bad("INVALID_COUNTERPOINT", "cantus firmus pitches must be finite");
  const len = species === 1 ? cantusFirmus.length : cantusFirmus.length * 2;
  const cfAtCP = (i: number) => cantusFirmus[species === 1 ? i : Math.floor(i / 2)]!;
  const maxSolutions = Math.max(1, Math.min(8, Math.floor(options.maxSolutions ?? 1)));
  const solutions: CounterpointSolution[] = [];
  // Candidate choices near each cantus pitch (within a ninth), consonant with current cantus (strong beats)
  const choicesFor = (cpIndex: number): number[] => {
    const cf = cfAtCP(cpIndex);
    const prevPitch = cpIndex > 0 ? path[cpIndex - 1] : undefined;
    const center = prevPitch ?? (options.fixedStart ?? (cf + 12 <= 79 ? cf + 12 : cf + 7));
    const out: number[] = [];
    for (let p = Math.max(48, center - 9); p <= Math.min(84, center + 9); p++) {
      if (cpIndex === 0 && options.fixedStart !== undefined && p !== options.fixedStart) continue;
      if (cpIndex === 0 && options.fixedStart === undefined) {
        const iv = Math.abs(p - cf) % 12;
        if (!(iv === 0 || iv === 7)) continue;
      }
      if (cpIndex === len - 1) {
        const iv = Math.abs(p - cf) % 12;
        if (!(iv === 0 || iv === 7)) continue;
      }
      out.push(p);
    }
    // Favour small motion / stepwise candidates first
    out.sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b);
    return out;
  };
  const path: number[] = [];
  let explored = 0;
  const maxNodes = 40_000;
  const search = (i: number): void => {
    if (solutions.length >= maxSolutions || explored >= maxNodes) return;
    if (i === len) {
      const report = checkSpeciesCounterpoint(cantusFirmus, path, species);
      if (report.valid) {
        const intervals = path.map((p, k) => ((p - cfAtCP(k)) % 12 + 12) % 12);
        solutions.push(Object.freeze({
          species,
          cantusFirmus: Object.freeze([...cantusFirmus]),
          counterpoint: Object.freeze([...path]),
          intervals: Object.freeze(intervals),
          report,
        }));
      }
      return;
    }
    const cands = choicesFor(i);
    for (const p of cands) {
      explored++;
      if (explored > maxNodes) return;
      path.push(p);
      // quick pruning: strong beats must be consonant
      const strong = species === 1 || i % 2 === 0 || i === len - 1;
      const iv = p - cfAtCP(i);
      if (!strong || isConsonant(iv) || species === 1) {
        // prune parallel perfects immediately
        let prune = false;
        if (i > 0) {
          const prevCp = path[i - 1]!;
          const prevCf = cfAtCP(i - 1);
          const cfMove = cfAtCP(i) - prevCf;
          const cpMove = p - prevCp;
          if (cfMove !== 0 && cpMove !== 0 && Math.sign(cfMove) === Math.sign(cpMove)) {
            const a = Math.abs(prevCp - prevCf) % 12;
            const b = Math.abs(p - cfAtCP(i)) % 12;
            if ((a === 0 || a === 7) && a === b) prune = true;
          }
          if (Math.abs(cpMove) > 12) prune = true;
        }
        if (!prune) search(i + 1);
      }
      path.pop();
      if (solutions.length >= maxSolutions || explored >= maxNodes) return;
    }
  };
  search(0);
  if (solutions.length === 0) bad("NO_COUNTERPOINT", `no valid species ${species} counterpoint found within bounded search (${explored} nodes)`);
  return solutions[0]!;
}
