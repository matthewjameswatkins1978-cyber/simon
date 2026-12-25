/**
 * Simon Baby Sound — explicit, selectable stylistic profiles.
 * Profiles are data, not hidden heuristics: each states its vocabulary,
 * typical progressions, rules and analysis focus. `facts` are objective
 * vocabulary membership; `interpretation` is the style reading.
 */

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export interface StyleProfile {
  readonly id: string;
  readonly label: string;
  readonly family: "classical" | "jazz" | "gospel_soul_funk" | "blues" | "modal" | "post_tonal" | "serial" | "popular";
  readonly description: string;
  readonly scaleVocabulary: readonly string[];
  readonly chordVocabulary: readonly string[];
  readonly characteristicProgressions: readonly string[];
  readonly rules: readonly string[];
  readonly analysisFocus: readonly string[];
  readonly example: { readonly title: string; readonly chords: readonly string[]; readonly notes: string };
}

export const STYLE_PROFILES: readonly StyleProfile[] = Object.freeze([
  {
    id: "classical_common_practice",
    label: "Classical common-practice tonal",
    family: "classical",
    description: "Functional diatonic harmony with tonic–predominant–dominant syntax, chromatic secondary dominants and standard cadences.",
    scaleVocabulary: ["major", "natural_minor", "harmonic_minor", "melodic_minor_asc"],
    chordVocabulary: ["maj", "min", "dim", "aug", "dom7", "maj7", "min7", "m7b5", "dim7"],
    characteristicProgressions: ["I–IV–V–I", "I–vi–ii–V–I", "i–iv–V–i", "I–V6–vi–iii–IV–I–IV–V"],
    rules: ["Resolve leading tones up by semitone.", "Prepare and resolve seventh chords downward by step.", "Avoid parallel fifths and octaves.", "Prefer contrary and oblique motion; double the root of root-position triads."],
    analysisFocus: ["roman numerals", "cadence types", "functional progression", "voice-leading violations"],
    example: { title: "Authentic cadence in C", chords: ["Cmaj7", "Fmaj7", "G7", "Cmaj7"], notes: "I–IV–V7–I with subdominant preparation." },
  },
  {
    id: "baroque_counterpoint",
    label: "Baroque species counterpoint",
    family: "classical",
    description: "Linear invertible counterpoint governed by consonance/dissonance treatment and stepwise melodic motion.",
    scaleVocabulary: ["major", "natural_minor", "dorian", "mixolydian"],
    chordVocabulary: ["maj", "min", "dim", "sus4"],
    characteristicProgressions: ["cantus firmus with consonant species 1/2 counterpoint"],
    rules: ["Start and end on perfect consonances (unison, fifth, octave).", "Strong-beat intervals must be consonant.", "Approach and leave weak-beat dissonances by step.", "No parallel or direct perfect consonances; leap recovery by contrary step."],
    analysisFocus: ["species counterpoint violations", "melodic intervals", "contour"],
    example: { title: "First species skeleton", chords: ["Cmaj", "Fmaj", "Gmaj", "Cmaj"], notes: "Counterpoint above a short cantus firmus." },
  },
  {
    id: "jazz_bebop",
    label: "Jazz / bebop",
    family: "jazz",
    description: "Extended and altered dominants, ii–V–I motion, tritone substitution and related substitutions over rhythm-changes-like forms.",
    scaleVocabulary: ["major", "melodic_minor_asc", "dorian", "mixolydian", "altered", "whole_tone", "octatonic_hw"],
    chordVocabulary: ["dom7", "maj7", "min7", "m7b5", "dim7", "dom9", "min9", "maj9", "dom13", "maj13", "dom7b9", "dom7s9", "dom7s11", "dom7b13", "maj7s11", "m7s5"],
    characteristicProgressions: ["ii–V–I", "iii–vi–ii–V–I", "I–vi–ii–V", "tritone sub ii–bII7–I", "rhythm changes A: I–vi–ii–V"],
    rules: ["Resolve dominant sevenths down a fifth or by tritone substitution.", "Alter dominant tensions (b9/#9/#11/b13) freely over minor ii–V targets.", "Use guide tones (3rd/7th) as voice-leading skeleton.", "Melodic lines may outline chord tones with chromatic passing notes."],
    analysisFocus: ["chord extensions", "substitutions", "key centres/modulation", "swing timing"],
    example: { title: "Minor ii–V–I in C minor", chords: ["Dm7b5", "G7b9", "CmMaj7"], notes: "Half-diminished supertonic to altered dominant to minor-major tonic." },
  },
  {
    id: "jazz_swing",
    label: "Swing-era jazz",
    family: "jazz",
    description: "Triplet-based swing feel over dance-band forms with diatonic and secondary-dominant harmony.",
    scaleVocabulary: ["major", "dorian", "mixolydian", "blues"],
    chordVocabulary: ["maj", "min", "dom7", "maj7", "min7", "dim7", "maj6", "min6", "dom9"],
    characteristicProgressions: ["I–vi–ii–V", "I–I7–IV–iv", "AABA 32-bar song form"],
    rules: ["Offbeat eighths swing long–short (~2:1).", "Bass walks on quarter notes.", "Tensions are primarily diatonic ninths and sixths."],
    analysisFocus: ["swing ratio", "pulse clarity", "cadence types"],
    example: { title: "Turnaround in Bb", chords: ["Bbmaj7", "Gm7", "Cm7", "F7"], notes: "I–vi–ii–V turnaround." },
  },
  {
    id: "gospel",
    label: "Gospel",
    family: "gospel_soul_funk",
    description: "Plagal emphasis, secondary dominants, chromatic passing diminished chords and raised-sixth/borrowed colours.",
    scaleVocabulary: ["major", "harmonic_minor", "melodic_minor_asc", "blues", "dorian"],
    chordVocabulary: ["maj", "min", "dom7", "dom9", "dom13", "maj7", "min7", "dim7", "aug", "m7b5", "dom7b9"],
    characteristicProgressions: ["I–IV/I–I7–IV–iv–I", "I–vi–ii–V–III–vi–ii–V", "V/ii → ii → V → I", "bVII–I plagal/soul cadence"],
    rules: ["Frequent secondary dominants and passing diminished chords.", "Plagal and borrowed iv chords enrich cadences.", "Organ-style block voicings with doubled roots and octaves."],
    analysisFocus: ["secondary dominants", "borrowed chords", "cadences", "harmonic function"],
    example: { title: "Gospel cadence in G", chords: ["G", "Em7", "Am7", "D7", "G"], notes: "I–vi–ii–V–I with dominant preparation." },
  },
  {
    id: "soul",
    label: "Soul",
    family: "gospel_soul_funk",
    description: "Gospel-rooted harmony with modal vamps, sixths and ninths, and dominant-tonic colouring over dance grooves.",
    scaleVocabulary: ["major", "dorian", "natural_minor", "blues"],
    chordVocabulary: ["maj6", "min6", "dom7", "maj7", "min7", "dom9", "min9", "sus4"],
    characteristicProgressions: ["I–vi–IV–V", "ii7–V7–Imaj7", "Imaj7–vi7–ii7–V7"],
    rules: ["Favour sixths and ninths as consonances.", "Keep groove steady; harmonic rhythm often one chord per bar or slower.", "Use chromatic bass motion under diatonic chords."],
    analysisFocus: ["groove/swing", "harmonic function", "velocities"],
    example: { title: "Soul vamp in C", chords: ["Cmaj7", "Am7", "Dm7", "G7"], notes: "I–vi–ii–V with extended chords." },
  },
  {
    id: "funk",
    label: "Funk",
    family: "gospel_soul_funk",
    description: "Modal/dominant vamps with static harmony, rhythm-first phrasing, dominant-sharp-nine and quartal colour.",
    scaleVocabulary: ["dorian", "mixolydian", "blues", "natural_minor", "minor_pentatonic"],
    chordVocabulary: ["dom7", "dom7s9", "min7", "min9", "sus4", "quartal", "maj6", "add9", "dom13"],
    characteristicProgressions: ["i7–IV9 vamp", "I7#9–IV7 vamp", "ii7–IV7–I7"],
    rules: ["One or two-chord vamps may stay static for many bars.", "Rhythmic pocket and syncopation dominate harmonic motion.", "Use dominant-sharp-nine and quartal voicings for grit."],
    analysisFocus: ["syncopation", "pulse clarity", "groove", "chord extensions"],
    example: { title: "Funk vamp in E", chords: ["E7#9", "E7#9", "A7", "A7"], notes: "Static dominant vamp." },
  },
  {
    id: "blues",
    label: "Blues",
    family: "blues",
    description: "Twelve-bar form with dominant-seventh I/IV/V harmony, blue notes (b3, #4, b7), and shuffle/swing feel.",
    scaleVocabulary: ["blues", "minor_pentatonic", "major_pentatonic", "mixolydian"],
    chordVocabulary: ["dom7", "dom9", "dom7s9", "min7", "m7b5", "dim7"],
    characteristicProgressions: ["I7–IV7–I7–V7 (12-bar)", "quick change I7–IV7–I7", "turnaround I7–VI7–V7"],
    rules: ["Use dominant sevenths on all three primary degrees.", "Blue notes (b3/b5/b7) may slide against major harmony.", "Twelve-bar structure with quick-change and turnaround conventions."],
    analysisFocus: ["12-bar form", "dominant seventh colour", "swing/expressive timing"],
    example: { title: "12-bar skeleton in A", chords: ["A7", "A7", "A7", "A7", "D7", "D7", "A7", "A7", "E7", "D7", "A7", "E7"], notes: "Standard twelve-bar blues." },
  },
  {
    id: "modal",
    label: "Modal",
    family: "modal",
    description: "Static or slowly shifting harmony built on diatonic modes, pedal points and characteristic modal chords.",
    scaleVocabulary: ["dorian", "phrygian", "lydian", "mixolydian", "aeolian", "locrian", "major_pentatonic"],
    chordVocabulary: ["min7", "dom7", "maj7", "sus4", "sus2", "quartal", "quintal", "power5"],
    characteristicProgressions: ["i–IV (Dorian)", "I–bVII–IV (Mixolydian)", "i–bII (Phrygian)", "I–II (Lydian)"],
    rules: ["Pedal or static root anchors the mode.", "Avoid functional dominant resolutions; favour modal characteristic chords.", "Colour usually outweighs tension-resolution syntax."],
    analysisFocus: ["scale/mode fit", "quartal/quintal voicings", "tonal ambiguity"],
    example: { title: "Dorian vamp in D", chords: ["Dm7", "G7", "Dm7", "G7"], notes: "i7–IV7 Dorian vamp." },
  },
  {
    id: "quartal_pandiatonic",
    label: "Quartal, quintal and pandiatonic",
    family: "modal",
    description: "Harmony built from stacked fourths/fifths or free diatonic combinations rather than tertian thirds.",
    scaleVocabulary: ["dorian", "mixolydian", "lydian", "major", "natural_minor", "major_pentatonic"],
    chordVocabulary: ["quartal", "quartal4", "quintal", "soWhat", "sus4", "sus2", "min7", "maj7"],
    characteristicProgressions: ["parallel quartal planing", "pandiatonic diatonic clusters"],
    rules: ["Build verticals from perfect/fourth fifths or scale subsets without requiring a third.", "Parallel planing of identical interval structures is acceptable.", "Avoid tertian functional analysis as primary reading."],
    analysisFocus: ["quartal/quintal structure", "set-class analysis", "diatonic membership"],
    example: { title: "Quartal stack on D", chords: ["Dq4add", "Gq4add"], notes: "Stacked perfect fourths." },
  },
  {
    id: "post_tonal",
    label: "Post-tonal / pitch-class set",
    family: "post_tonal",
    description: "Non-functional pitch-class organisation analysed with normal/prime forms, interval-class vectors and set transformations.",
    scaleVocabulary: ["whole_tone", "octatonic_wh", "octatonic_hw", "chromatic"],
    chordVocabulary: ["cluster3", "quartal", "aug", "dim7"],
    characteristicProgressions: ["T_n / T_n I set transformations", "M_n multiplication cycles", "combinatorial hexachord partitions"],
    rules: ["Analyse pitch-class content independent of tonal function.", "Use prime form + ICV as set-class identity; report Forte labels only as reference.", "Avoid imposing functional roman numerals."],
    analysisFocus: ["normal/prime form", "interval-class vector", "set-class relations", "symmetry"],
    example: { title: "Symmetric division", chords: ["Caug", "Eaug"], notes: "Augmented triad set 3-12 (048), symmetry order 3." },
  },
  {
    id: "twelve_tone",
    label: "Twelve-tone serial",
    family: "serial",
    description: "Ordered twelve-pitch-class rows with P/I/R/RI transformations and the 12x12 serial matrix.",
    scaleVocabulary: ["chromatic"],
    chordVocabulary: ["cluster3"],
    characteristicProgressions: ["P0 → I5 → R7 → RI2 transformations", "combinatorial hexachord forms"],
    rules: ["Row must be a permutation of all twelve pitch classes (no repeats or omissions).", "Transformations are P_n, I_n, R_n, RI_n; matrix rows are P forms and columns I forms.", "Tonal centre is not assumed."],
    analysisFocus: ["row validation", "matrix orientation", "hexachord invariants"],
    example: { title: "All-interval-style row", chords: [], notes: "P0 = C–C#–D–D#–E–F–F#–G–G#–A–A#–B (chromatic row)." },
  },
  {
    id: "pop_rock",
    label: "Pop / rock",
    family: "popular",
    description: "Diatonic triads and sevenths, modal mixture, four-chord loops and strong beat-oriented rhythm.",
    scaleVocabulary: ["major", "natural_minor", "mixolydian", "dorian", "major_pentatonic", "minor_pentatonic"],
    chordVocabulary: ["maj", "min", "dom7", "sus4", "sus2", "maj7", "min7", "add9", "power5"],
    characteristicProgressions: ["I–V–vi–IV", "vi–IV–I–V", "I–IV–vi–V", "i–VI–III–VII"],
    rules: ["Diatonic triads and power chords dominate.", "Loop-based harmonic rhythm; voice leading is loose.", "Modal mixture and bVII are common colours."],
    analysisFocus: ["chord vocabulary", "diatonic fit", "groove"],
    example: { title: "Four-chord loop in C", chords: ["C", "G", "Am", "F"], notes: "I–V–vi–IV." },
  },
]);

const PROFILE_BY_ID: ReadonlyMap<string, StyleProfile> = new Map(STYLE_PROFILES.map((p) => [p.id, p]));

export function getStyleProfile(id: string): StyleProfile {
  const p = PROFILE_BY_ID.get(id);
  if (!p) bad("UNKNOWN_PROFILE", `unknown style profile '${id}'. Known: ${STYLE_PROFILES.map((x) => x.id).join(", ")}`);
  return p!;
}

export function listStyleProfiles(): readonly { readonly id: string; readonly label: string; readonly family: string }[] {
  return Object.freeze(STYLE_PROFILES.map((p) => Object.freeze({ id: p.id, label: p.label, family: p.family })));
}

/** Check how well a pitch-class set is described by a profile's chord vocabulary. */
export function profileVocabularyMatch(profileId: string, pitchClasses: readonly number[]): { readonly profileId: string; readonly query: readonly number[]; readonly matchedChordIds: readonly string[]; readonly explanation: string } {
  const profile = getStyleProfile(profileId);
  const pcs = [...new Set(pitchClasses.map((p) => ((Math.round(p) % 12) + 12) % 12))].sort((a, b) => a - b);
  const matched: string[] = [];
  for (let root = 0; root < 12; root++) {
    for (const qid of profile.chordVocabulary) {
      // resolve quality via harmony parser vocabulary indirectly through suffix
      const suffixMap: Record<string, string> = { maj: "", min: "m", dim: "dim", aug: "aug", dom7: "7", maj7: "maj7", min7: "m7", m7b5: "m7b5", dim7: "dim7", maj6: "6", min6: "m6", dom9: "9", min9: "m9", maj9: "maj9", dom13: "13", maj13: "maj13", dom7b9: "7b9", dom7s9: "7#9", dom7s11: "7#11", dom7b13: "7b13", maj7s11: "maj7#11", m7s5: "m7#5", sus4: "sus4", sus2: "sus2", add9: "add9", power5: "5", quartal: "q4", quartal4: "q4add", quintal: "q5", soWhat: "so what", cluster3: "cluster3" };
      const suffix = suffixMap[qid] ?? qid;
      // build intervals map from harmony vocabulary lazily via chordPitchClasses string
      const intervalsBySuffix: Record<string, readonly number[]> = {
        "": [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], "6": [0, 4, 7, 9], m6: [0, 3, 7, 9], "9": [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], "13": [0, 4, 7, 10, 14, 17, 21], maj13: [0, 4, 7, 11, 14, 17, 21], "7b9": [0, 4, 7, 10, 13], "7#9": [0, 4, 7, 10, 15], "7#11": [0, 4, 7, 10, 18], "7b13": [0, 4, 7, 10, 20], "maj7#11": [0, 4, 7, 11, 18], "m7#5": [0, 3, 8, 10], sus4: [0, 5, 7], sus2: [0, 2, 7], add9: [0, 4, 7, 14], "5": [0, 7], q4: [0, 5, 10], q4add: [0, 5, 10, 15], q5: [0, 7, 14], "so what": [0, 5, 10, 15, 19], cluster3: [0, 1, 2],
      };
      const ivs = intervalsBySuffix[suffix];
      if (!ivs) continue;
      const chordSet = new Set(ivs.map((iv) => ((root + iv) % 12 + 12) % 12));
      if (chordSet.size === pcs.length && [...chordSet].every((p) => pcs.includes(p))) {
        const label = `${["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][root]}${suffix}`;
        matched.push(label);
      }
    }
  }
  const unique = [...new Set(matched)].sort();
  return Object.freeze({
    profileId,
    query: Object.freeze(pcs),
    matchedChordIds: Object.freeze(unique),
    explanation: unique.length > 0
      ? `Set matches ${unique.length} vocabulary chord(s) of profile '${profile.id}'. This is vocabulary membership (fact), not proof the passage is in that style.`
      : `Set does not exactly match any chord in profile '${profile.id}' vocabulary; inspect set-class analysis or profile extensions.`,
  });
}

/** Style reading of a chord progression (facts + profile-based interpretation). */
export function interpretWithProfile(profileId: string, chords: readonly string[]): { readonly profileId: string; readonly facts: readonly string[]; readonly interpretation: string } {
  const profile = getStyleProfile(profileId);
  const facts: string[] = [
    `${chords.length} chord(s) supplied`,
    `profile vocabulary contains ${profile.chordVocabulary.length} chord qualities`,
  ];
  return Object.freeze({
    profileId,
    facts: Object.freeze(facts),
    interpretation: `Under profile '${profile.label}', evaluate the progression for: ${profile.analysisFocus.join(", ")}. Profile rules: ${profile.rules.join(" ")}`,
  });
}
