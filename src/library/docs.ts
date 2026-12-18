import { ExtendedDoc, ExtendedDocsRegistry } from "./contract.js";

const DOCS: readonly ExtendedDoc[] = [
  {
    symbolId: "core.builtins#map",
    explanation: "Applies a named 1-argument pure function to every element of a list, or to a Some/Ok payload while short-circuiting None/Err.",
    compositionNotes: "Pairs naturally with '|>' pipelines; use 'map_ctx' when an extra context record is required.",
    examples: [
      {
        title: "Double a range",
        source: "fn dbl(x: num) -> num = x * 2\non go() -> { state: list<num>, actions: list<action> } = { state: 0..4 |> map(dbl), actions: [] }",
        libraries: [],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "core.builtins#and_then",
    explanation: "Chains an Option/Outcome-returning function across Some/Ok values while short-circuiting None/Err without invoking the callback.",
    compositionNotes: "Use with '|>' to sequence fallible steps cleanly instead of nested match expressions.",
    examples: [
      {
        title: "Chain safe Option step",
        source: "fn pos(x: num) -> Option<num> = if x > 0 { Some(x) } else { None }\non go() -> { state: num, actions: list<action> } = { state: Some(5) |> and_then(pos) |> unwrap_or(0), actions: [] }",
        libraries: [],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "core.builtins#map_err",
    explanation: "Transforms an Outcome Err message using a named function while passing Ok values through unchanged.",
    compositionNotes: "Convert Option<T> to Outcome<T> first with ok_or(opt, message).",
    examples: [
      {
        title: "Prefix an Outcome error",
        source: 'fn prefix(m: text) -> text = "ERR:" ++ m\non go() -> { state: num, actions: list<action> } = { state: Some(1) |> ok_or("missing") |> map_err(prefix) |> unwrap_or(0), actions: [] }',
        libraries: [],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "core.builtins#or_else",
    explanation: "Recovers lazily from None or Err by invoking a fallback Option/Outcome function only when needed.",
    compositionNotes: "Short-circuits Some and Ok without invoking the recovery function.",
    examples: [
      {
        title: "Recover from None lazily",
        source: "fn fb() -> Option<num> = Some(42)\non go() -> { state: num, actions: list<action> } = { state: at_opt([1], 5) |> or_else(fb) |> unwrap_or(0), actions: [] }",
        libraries: [],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "core.builtins#unwrap_or_else",
    explanation: "Extracts a Some/Ok value or computes a fallback lazily from a named function (short-circuiting Some/Ok).",
    compositionNotes: "Prefer unwrap_or_else over eager unwrap_or when fallback computation is non-trivial or domain-checked.",
    examples: [
      {
        title: "Lazy fallback extraction",
        source: "fn def_val() -> num = 99\non go() -> { state: num, actions: list<action> } = { state: at_opt([1], 5) |> unwrap_or_else(def_val), actions: [] }",
        libraries: [],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.text#text.slice",
    explanation: "Slices text by half-open UTF-16 code-unit bounds [start, end), rejecting unpaired surrogates.",
    diagnosticsHints: ["UNPAIRED_SURROGATE indicates a slice boundary split a surrogate pair; adjust start/end."],
    examples: [
      {
        title: "Safe substring slice",
        source: 'on go() -> { state: text, actions: list<action> } = { state: text.slice("simon", 0, 3), actions: [] }',
        libraries: ["std.text"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.math#math.step_verlet_harmonic",
    explanation: "Performs one symplectic velocity-Verlet integration step for x'' = -k * x, conserving energy over long horizons.",
    examples: [
      {
        title: "Harmonic oscillator step",
        source: "on go() -> { state: { x: num, v: num }, actions: list<action> } = { state: math.step_verlet_harmonic(1, 0, 1, 0.05), actions: [] }",
        libraries: ["std.math"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.time#time.rat",
    explanation: "Constructs a canonical safe-integer rational { n, d } with d > 0 and gcd(|n|, d) == 1.",
    diagnosticsHints: ["DIVISION_BY_ZERO occurs when denominator is 0; SAFE_INTEGER_OVERFLOW occurs outside 53-bit safe integers."],
    examples: [
      {
        title: "Exact thirds sum to unity",
        source: "on go() -> { state: { n: num, d: num }, actions: list<action> } = { state: time.add(time.rat(1, 3), time.rat(2, 3)), actions: [] }",
        libraries: ["std.time"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.rand#rand.int",
    explanation: "Deterministic Mulberry32 integer step in [min, max], returning { value, seed } for explicit seed threading.",
    examples: [
      {
        title: "Deterministic die roll",
        source: "on go() -> { state: { value: num, seed: num }, actions: list<action> } = { state: rand.int(42, 1, 6), actions: [] }",
        libraries: ["std.rand"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.gfx#gfx.smin",
    explanation: "Polynomial smooth minimum of two signed distance values with smoothing radius k > 0.",
    examples: [
      {
        title: "Smooth union of two circles",
        source: "on go() -> { state: num, actions: list<action> } = { state: gfx.smin(gfx.sd_circle(0, 0, 2), gfx.sd_circle(1, 0, 2), 0.5), actions: [] }",
        libraries: ["std.gfx"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.music#music.step_to_hz",
    explanation: "Converts an integer pitch step (0 = C4) to Hz under an explicit tuning ('12-edo', '19-edo', '31-edo', 'just-5limit').",
    examples: [
      {
        title: "19-EDO fifth in Hz",
        source: 'on go() -> { state: num, actions: list<action> } = { state: music.step_to_hz(11, "19-edo"), actions: [] }',
        libraries: ["std.music"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.pattern#pattern.euclid",
    explanation: "Generates a finite Euclidean rhythm of Segment records over an exact positive rational duration.",
    compositionNotes: "Pipe into pattern.rotate, pattern.reverse, or pattern.onsets to build cross-media timelines.",
    examples: [
      {
        title: "5-in-8 Euclidean pattern",
        source: "on go() -> { state: { n: num, d: num }, actions: list<action> } = { state: pattern.total_duration(pattern.euclid(5, 8, 2/1r, [0, 2, 4, 7, 9])), actions: [] }",
        libraries: ["std.pattern"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "cap.reference#turtle.forward",
    explanation: "Emits an immutable turtle.forward action value (distance in [-1000, 1000]); executed only after host grant verification.",
    examples: [
      {
        title: "Emit bounded turtle step",
        source: "on draw() -> list<action> = [turtle.forward(50)]",
        libraries: [],
        capabilities: ["turtle.forward"],
        event: "draw",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.scene#scene.circle",
    explanation: "Constructs an immutable circle element with strict #rrggbb/'none' fill and stroke colors.",
    examples: [
      {
        title: "Draw a circle into a scene",
        source: 'on go() -> { state: num, actions: list<action> } = { state: len(scene.add(scene.empty("#111318"), scene.circle(0, 0, 40, "#f4b942", "#ffffff")).elements), actions: [] }',
        libraries: ["std.scene"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "cap.console#console.draw_circle",
    explanation: "Emits a capability-checked action to draw a circle on the active console canvas.",
    examples: [
      {
        title: "Emit console circle action",
        source: 'on draw() -> list<action> = [console.draw_circle(0, 0, 40, "#f4b942")]',
        libraries: [],
        capabilities: ["console.draw_circle"],
        event: "draw",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.music_voicing#voicing.solve",
    explanation: "Solves global constrained dynamic-programming voice leading across a chord progression with explicit tuning, voice registers, leap bounds, spacing, and parallel-interval rules.",
    compositionNotes: "Returns Outcome<VoicingSolution>; pattern-match Ok(sol) / Err(msg) to handle infeasible or out-of-bounds inputs explicitly.",
    diagnosticsHints: ["[INFEASIBLE] reports the failing chord transition and rejection counts; [CANDIDATE_LIMIT]/[TRANSITION_LIMIT] indicate search ceiling exceeded."],
    examples: [
      {
        title: "Two-chord 12-EDO SATB cadence",
        source: 'on go() -> { state: num, actions: list<action> } {\n  let voices = [voicing.voice("bass", -24, 0, 7), voicing.voice("tenor", -12, 12, 7), voicing.voice("soprano", 0, 24, 7)]\n  let style = voicing.default_style([7, 0], 12)\n  let res = voicing.solve([[7, 11, 2], [0, 4, 7]], voices, "12-edo", style)\n  let cost = match res {\n    Ok(sol) => sol.cost,\n    Err(_) => -1\n  }\n  { state: cost, actions: [] }\n}',
        libraries: ["std.music_voicing"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
  {
    symbolId: "std.music_voicing#voicing.solve_guitar",
    explanation: "Solves global constrained voice leading with explicit guitar fretboard feasibility (open string steps, max fret, max finger span, and hand-shift cost).",
    examples: [
      {
        title: "Two-chord guitar cadence",
        source: 'on go() -> { state: num, actions: list<action> } {\n  let voices = [voicing.voice("d", -10, 14, 8), voicing.voice("g", -5, 19, 8), voicing.voice("b", -1, 23, 8)]\n  let style = voicing.default_style([7, 0], -1)\n  let gtr = voicing.guitar([-10, -5, -1], 12, 4)\n  let res = voicing.solve_guitar([[5, 9, 0], [0, 4, 7]], voices, "12-edo", style, gtr)\n  let cost = match res {\n    Ok(sol) => sol.cost,\n    Err(_) => -1\n  }\n  { state: cost, actions: [] }\n}',
        libraries: ["std.music_voicing"],
        capabilities: [],
        event: "go",
        expectedStatus: "valid",
      },
    ],
  },
];

export const DEFAULT_EXTENDED_DOCS: ExtendedDocsRegistry = new Map(DOCS.map((d) => [d.symbolId, d]));
