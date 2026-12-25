/**
 * Simon Baby Sound — rhythmic analysis, swing, groove and expressive timing.
 * All times are in quarter-beats. Deterministic, bounded, pure.
 */

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export interface RhythmEventInput {
  readonly onsetBeat: number;
  readonly durationBeats?: number;
  readonly velocity?: number; // 0..1
  readonly instrument?: string;
}

export interface RhythmEventNormalized {
  readonly index: number;
  readonly onsetBeat: number;
  readonly durationBeats: number;
  readonly velocity: number;
  readonly instrument: string;
  readonly metricPosition: number; // position within bar in beats
  readonly metricStrength: number; // 0..1 (1 = downbeat, 0.75 = beat, etc.)
  readonly gridDeviationBeats: number; // signed deviation from nearest subdivision grid
}

export interface SwingAnalysis {
  readonly ratio: number | null; // long/short ratio (>1 = swung); null when no adequate pairs
  readonly straightRatio: number; // 1.0 reference
  readonly tripletRatio: number; // 2.0 (long/short for triplet swing)
  readonly pairsMeasured: number;
  readonly confidence: number; // 0..1 based on pair count and consistency
  readonly description: string;
}

export interface GrooveAnalysis {
  readonly eventCount: number;
  readonly sortedOnsets: readonly number[];
  readonly ioIs: readonly number[];
  readonly medianIoiBeats: number | null;
  readonly meanIoiBeats: number | null;
  readonly ioiSdBeats: number | null;
  readonly densityPerBeat: number;
  readonly pulseClarity: number; // 0..1 concentration of onsets on a common grid
  readonly syncopationIndex: number; // 0..1
  readonly swing: SwingAnalysis;
  readonly expressiveTiming: {
    readonly meanDeviationBeats: number;
    readonly sdDeviationBeats: number;
    readonly meanDeviationMsAt120Bpm: number;
    readonly maxAbsDeviationBeats: number;
    readonly gridUsed: number; // beats per grid subdivision
    readonly description: string;
  };
  readonly velocity: {
    readonly mean: number;
    readonly sd: number;
    readonly dynamicRange: number;
  };
  readonly facts: readonly string[];
  readonly interpretation: string;
}

function round6(x: number): number { return Math.round(x * 1e6) / 1e6; }

/** Metric strength of a beat position within a bar (beatsPerBar, subdivision in beats). */
export function metricStrength(onsetBeat: number, beatsPerBar = 4, subdivision = 0.25): number {
  if (!Number.isFinite(onsetBeat)) bad("INVALID_RHYTHM", "onsetBeat must be finite");
  if (!Number.isFinite(beatsPerBar) || beatsPerBar <= 0) bad("INVALID_RHYTHM", "beatsPerBar must be positive");
  if (!Number.isFinite(subdivision) || subdivision <= 0) bad("INVALID_RHYTHM", "subdivision must be positive");
  const posInBar = ((onsetBeat % beatsPerBar) + beatsPerBar) % beatsPerBar;
  const nearestBeat = Math.round(posInBar);
  const beatDist = Math.abs(posInBar - nearestBeat);
  const onBeat = beatDist < 1e-6;
  if (onBeat) {
    if (Math.abs(nearestBeat % beatsPerBar) < 1e-6) return 1; // downbeat
    if (beatsPerBar % 2 === 0 && nearestBeat % (beatsPerBar / 2) === 0) return 0.875; // half-bar (beat 3 in 4/4)
    return 0.75; // other beat
  }
  const nearestHalf = Math.round(posInBar * 2) / 2;
  if (Math.abs(posInBar - nearestHalf) < 1e-6) return 0.5; // eighth subdivision
  // 16th or finer
  const nearestSub = Math.round(posInBar / subdivision) * subdivision;
  if (Math.abs(posInBar - nearestSub) < 1e-6) return 0.25;
  return 0.125;
}

function nearestGridDeviation(onsetBeat: number, grid: number): number {
  const q = Math.round(onsetBeat / grid) * grid;
  return onsetBeat - q;
}

/** Estimate long/short swing ratio from consecutive pairs on an eighth-note subdivision. */
export function analyseSwing(events: readonly RhythmEventInput[], beatUnit = 1): SwingAnalysis {
  const onsets = [...new Set(events.map((e) => e.onsetBeat).filter((x) => Number.isFinite(x)))].sort((a, b) => a - b);
  const half = beatUnit / 2;
  const ratios: number[] = [];
  // Examine onsets near offbeat positions (k + 0.5)*beatUnit and their surrounding beat onsets
  for (let i = 1; i < onsets.length - 1; i++) {
    const prev = onsets[i - 1]!;
    const cur = onsets[i]!;
    const next = onsets[i + 1]!;
    // cur is an offbeat between prev and next
    const d1 = cur - prev;
    const d2 = next - cur;
    if (d1 > 0 && d2 > 0 && d1 < beatUnit * 1.2 && d2 < beatUnit * 1.2) {
      // only when prev and next are roughly a beat apart
      if (Math.abs(d1 + d2 - beatUnit) < 0.15 * beatUnit) {
        const midpoint = prev + (d1 + d2) / 2;
        if (Math.abs(cur - midpoint) > 0.02 * beatUnit) {
          // long/short ratio
          const ratio = Math.max(d1, d2) / Math.min(d1, d2);
          if (ratio >= 1 && ratio <= 4) ratios.push(ratio);
        } else {
          ratios.push(1);
        }
      }
    }
  }
  void half;
  if (ratios.length === 0) {
    return Object.freeze({
      ratio: null,
      straightRatio: 1,
      tripletRatio: 2,
      pairsMeasured: 0,
      confidence: 0,
      description: "No offbeat pairs available to estimate swing; timing is not classified.",
    });
  }
  ratios.sort((a, b) => a - b);
  const median = ratios.length % 2 === 1 ? ratios[(ratios.length - 1) / 2]! : (ratios[ratios.length / 2 - 1]! + ratios[ratios.length / 2]!) / 2;
  const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const sd = Math.sqrt(ratios.reduce((a, b) => a + (b - mean) ** 2, 0) / ratios.length);
  const confidence = round6(Math.min(1, (ratios.length / 8) * Math.max(0, 1 - sd / 0.5)));
  const desc = median <= 1.08 ? "Straight (even subdivision)" : median < 1.6 ? "Light shuffle / soft swing" : median < 2.2 ? "Triplet-style swing (~2:1)" : "Hard swing / dotted feel";
  return Object.freeze({
    ratio: round6(median),
    straightRatio: 1,
    tripletRatio: 2,
    pairsMeasured: ratios.length,
    confidence,
    description: `${desc}; long/short median ${round6(median).toFixed(3)} over ${ratios.length} pair(s).`,
  });
}

/** Full rhythmic / groove / expressive-timing analysis. */
export function analyseRhythm(input: readonly RhythmEventInput[], options: { readonly beatsPerBar?: number; readonly subdivision?: number; readonly grid?: number } = {}): GrooveAnalysis {
  if (!Array.isArray(input)) bad("INVALID_RHYTHM", "events must be an array");
  if (input.length > 4096) bad("RHYTHM_LIMIT", "rhythm analysis limited to 4096 events");
  const beatsPerBar = options.beatsPerBar ?? 4;
  const subdivision = options.subdivision ?? 0.25;
  const grid = options.grid ?? 0.25;
  if (!Number.isFinite(beatsPerBar) || beatsPerBar <= 0) bad("INVALID_RHYTHM", "beatsPerBar must be positive");
  if (!Number.isFinite(subdivision) || subdivision <= 0) bad("INVALID_RHYTHM", "subdivision must be positive");
  if (!Number.isFinite(grid) || grid <= 0) bad("INVALID_RHYTHM", "grid must be positive");
  const raw = input.map((e, i) => {
    if (typeof e.onsetBeat !== "number" || !Number.isFinite(e.onsetBeat) || e.onsetBeat < 0) bad("INVALID_RHYTHM", `event[${i}].onsetBeat must be finite non-negative`);
    const dur = e.durationBeats ?? 0.25;
    if (!Number.isFinite(dur) || dur <= 0) bad("INVALID_RHYTHM", `event[${i}].durationBeats must be finite positive`);
    const vel = e.velocity ?? 0.7;
    if (!Number.isFinite(vel) || vel < 0 || vel > 1) bad("INVALID_RHYTHM", `event[${i}].velocity must be in [0,1]`);
    return { index: i, onsetBeat: e.onsetBeat, durationBeats: dur, velocity: vel, instrument: e.instrument ?? "unknown" };
  });
  raw.sort((a, b) => a.onsetBeat - b.onsetBeat || a.index - b.index);
  const events: RhythmEventNormalized[] = raw.map((e) => {
    const posInBar = ((e.onsetBeat % beatsPerBar) + beatsPerBar) % beatsPerBar;
    return Object.freeze({
      index: e.index,
      onsetBeat: e.onsetBeat,
      durationBeats: e.durationBeats,
      velocity: e.velocity,
      instrument: e.instrument,
      metricPosition: round6(posInBar),
      metricStrength: metricStrength(e.onsetBeat, beatsPerBar, subdivision),
      gridDeviationBeats: round6(nearestGridDeviation(e.onsetBeat, grid)),
    });
  });
  const onsets = events.map((e) => e.onsetBeat);
  const ioIs: number[] = [];
  for (let i = 1; i < onsets.length; i++) ioIs.push(round6(onsets[i]! - onsets[i - 1]!));
  const sortedIois = [...ioIs].sort((a, b) => a - b);
  const median = sortedIois.length === 0 ? null : sortedIois.length % 2 === 1 ? sortedIois[(sortedIois.length - 1) / 2]! : (sortedIois[sortedIois.length / 2 - 1]! + sortedIois[sortedIois.length / 2]!) / 2;
  const meanIoi = ioIs.length === 0 ? null : ioIs.reduce((a, b) => a + b, 0) / ioIs.length;
  const ioiSd = ioIs.length === 0 ? null : Math.sqrt(ioIs.reduce((a, b) => a + (b - meanIoi!) ** 2, 0) / ioIs.length);
  const span = onsets.length >= 2 ? onsets[onsets.length - 1]! - onsets[0]! : 0;
  const density = span > 0 ? round6((onsets.length - 1) / span) : round6(onsets.length);
  const onGrid = events.filter((e) => Math.abs(e.gridDeviationBeats) < 1e-6).length;
  const pulseClarity = events.length === 0 ? 0 : round6(onGrid / events.length);
  // Syncopation: onsets off the main beat (metric strength < 0.75) weighted by 1 - strength
  const sync = events.length === 0 ? 0 : events.reduce((acc, e) => acc + (1 - e.metricStrength), 0) / events.length;
  const syncopationIndex = round6(Math.min(1, sync));
  const swing = analyseSwing(raw.map((e) => ({ onsetBeat: e.onsetBeat })), 1);
  const devs = events.map((e) => e.gridDeviationBeats);
  const meanDev = devs.length === 0 ? 0 : devs.reduce((a, b) => a + b, 0) / devs.length;
  const sdDev = devs.length === 0 ? 0 : Math.sqrt(devs.reduce((a, b) => a + (b - meanDev) ** 2, 0) / devs.length);
  const maxAbsDev = devs.length === 0 ? 0 : Math.max(...devs.map((d) => Math.abs(d)));
  const velMean = events.length === 0 ? 0 : events.reduce((a, e) => a + e.velocity, 0) / events.length;
  const velSd = events.length === 0 ? 0 : Math.sqrt(events.reduce((a, e) => a + (e.velocity - velMean) ** 2, 0) / events.length);
  const velMin = events.length === 0 ? 0 : Math.min(...events.map((e) => e.velocity));
  const velMax = events.length === 0 ? 0 : Math.max(...events.map((e) => e.velocity));
  const facts: string[] = [
    `${events.length} onsets over ${round6(span)} beats`,
    `pulse clarity ${pulseClarity} on ${grid}-beat grid`,
    `syncopation index ${syncopationIndex}`,
    swing.ratio !== null ? `swing ratio ${swing.ratio}` : "swing ratio unavailable",
  ];
  const interpretation = swing.ratio === null
    ? "Insufficient offbeat pairs for a swing reading; metric/expressive figures are direct measurements."
    : `${swing.description} Expressive timing: mean ${round6(meanDev * 1000)} ms off grid at 120 BPM (sd ${round6(sdDev * 1000)} ms), maximum ${round6(maxAbsDev * 1000)} ms.`;
  return Object.freeze({
    eventCount: events.length,
    sortedOnsets: Object.freeze(onsets),
    ioIs: Object.freeze(ioIs),
    medianIoiBeats: median,
    meanIoiBeats: meanIoi === null ? null : round6(meanIoi),
    ioiSdBeats: ioiSd === null ? null : round6(ioiSd),
    densityPerBeat: density,
    pulseClarity,
    syncopationIndex,
    swing,
    expressiveTiming: Object.freeze({
      meanDeviationBeats: round6(meanDev),
      sdDeviationBeats: round6(sdDev),
      meanDeviationMsAt120Bpm: round6(meanDev * 500), // 1 beat = 0.5 s at 120 BPM
      maxAbsDeviationBeats: round6(maxAbsDev),
      gridUsed: grid,
      description: `Grid ${grid} beats; deviations are direct onset offsets, not a judgement of feel.`,
    }),
    velocity: Object.freeze({
      mean: round6(velMean),
      sd: round6(velSd),
      dynamicRange: round6(velMax - velMin),
    }),
    facts: Object.freeze(facts),
    interpretation,
  });
}

/** Apply a swing ratio (long/short) to offbeat subdivisions: straight 1.0 leaves unchanged, 2.0 = triplet swing. */
export function applySwingToOnsets(onsets: readonly number[], ratio = 2, unit = 1): readonly number[] {
  if (!Number.isFinite(ratio) || ratio < 1 || ratio > 4) bad("INVALID_RHYTHM", "swing ratio must be in [1,4]");
  const longShare = ratio / (1 + ratio);
  return Object.freeze(onsets.map((b) => {
    const whole = Math.floor(b / unit);
    const frac = b - whole * unit;
    const half = frac / unit;
    if (Math.abs(half - 0.5) < 1e-9) return whole * unit + longShare * unit;
    return b;
  }));
}

/** Quantize onsets to a grid with explicit deterministic rounding (ties round up). */
export function quantizeOnsets(onsets: readonly number[], grid = 0.25): readonly number[] {
  if (!Number.isFinite(grid) || grid <= 0) bad("INVALID_RHYTHM", "grid must be positive");
  return Object.freeze(onsets.map((b) => Math.round(b / grid) * grid));
}
