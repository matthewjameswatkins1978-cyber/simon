import { ExtendedDoc, ExtendedDocsRegistry } from "./contract.js";

const DOCS: readonly ExtendedDoc[] = [
  {
    symbolId: "core.builtins#map",
    explanation: "Applies a named 1-argument pure function to every element of a list, preserving list length.",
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
];

export const DEFAULT_EXTENDED_DOCS: ExtendedDocsRegistry = new Map(DOCS.map((d) => [d.symbolId, d]));
