// SIMON-LOGIC-007 prototype P2: reproducible token-economy protocol experiment.
// Full-reference prompting vs contextual slice + bounded span repair.
// No model is called: fault injection is a DECLARED seeded model; success rates are NOT_MEASURED.
import { stableStringify, mulberry32 } from "./incremental.mjs";

// Small library declaration corpus: each declaration has a compact summary (what an agent needs
// to call it) and optional full docs. Task dependency closure selects the contextual slice.
export const DECL_CORPUS = {
  "num.abs": { sig: "abs(x: num) -> num", deps: [], doc: "Absolute value of a number." },
  "num.clamp": { sig: "clamp(x: num, lo: num, hi: num) -> num", deps: ["num.abs"], doc: "Clamp x into [lo, hi]. Uses abs for spread checks." },
  "num.gcd": { sig: "gcd(a: num, b: num) -> num", deps: ["num.abs"], doc: "Greatest common divisor via Euclid." },
  "num.sum": { sig: "sum(xs: list<num>) -> num", deps: [], doc: "Fold sum over a list of numbers." },
  "num.mean": { sig: "mean(xs: list<num>) -> num", deps: ["num.sum"], doc: "Arithmetic mean." },
  "list.map": { sig: "map(xs: list<a>, f: fn) -> list<b>", deps: [], doc: "Map a pure function over a list." },
  "list.filter": { sig: "filter(xs: list<a>, pred: fn) -> list<a>", deps: [], doc: "Filter a list by a predicate." },
  "list.sort": { sig: "sort(xs: list<a>, by: fn) -> list<a>", deps: [], doc: "Stable sort with comparison key." },
  "text.join": { sig: "join(xs: list<text>, sep: text) -> text", deps: [], doc: "Join strings with a separator." },
  "text.split": { sig: "split(s: text, sep: text) -> list<text>", deps: [], doc: "Split a string." },
  "pattern.every": { sig: "every(pat: Pattern, n: num) -> Pattern", deps: [], doc: "Repeat a pattern n times." },
  "pattern.offset": { sig: "offset(pat: Pattern, t: Rat) -> Pattern", deps: [], doc: "Shift a pattern in time." },
  "music.note": { sig: "note(pitch: text, dur: Rat) -> Event", deps: ["pattern.offset"], doc: "A single note event; timing helpers from pattern.offset." },
  "music.chord": { sig: "chord(pitches: list<text>, dur: Rat) -> Event", deps: ["music.note"], doc: "Simultaneous notes." },
  "gfx.rect": { sig: "rect(x: num, y: num, w: num, h: num) -> Shape", deps: [], doc: "Axis-aligned rectangle." },
  "gfx.circle": { sig: "circle(cx: num, cy: num, r: num) -> Shape", deps: ["num.clamp"], doc: "Circle; radius clamped non-negative." },
  "gfx.fill": { sig: "fill(shape: Shape, color: text) -> Shape", deps: [], doc: "Fill a shape with a color." },
  "scene.group": { sig: "group(shapes: list<Shape>) -> Scene", deps: [], doc: "Group shapes into a scene." },
  "time.at": { sig: "at(t: Rat, ev: Event) -> Timeline", deps: [], doc: "Place an event at exact time." },
  "session.emit": { sig: "emit(tl: Timeline) -> action", deps: ["time.at"], doc: "Emit a timeline as a host action." },
};

export function declClosure(roots, corpus = DECL_CORPUS) {
  const seen = new Set();
  const stack = [...roots];
  while (stack.length) {
    const d = stack.pop();
    if (seen.has(d)) continue;
    seen.add(d);
    for (const dep of corpus[d]?.deps ?? []) stack.push(dep);
  }
  return [...seen].sort();
}

// Task corpus: each task is well-posed with an independent JS reference oracle.
export const TASKS = [
  {
    id: "T01",
    description: "Clamp a temperature reading into [-40, 60] and return its absolute distance from zero.",
    deps: ["num.clamp", "num.abs"],
    reference: (inputs) => Math.abs(Math.max(-40, Math.min(60, inputs.t))),
    expected: [25, 40, 60],
    inputsList: [{ t: 25 }, { t: -100 }, { t: 90 }],
  },
  {
    id: "T02",
    description: "Compute the mean of a list of scores, using sum and length.",
    deps: ["num.mean", "num.sum"],
    reference: (inputs) => inputs.xs.reduce((s, x) => s + x, 0) / inputs.xs.length,
    expected: [2, 10],
    inputsList: [{ xs: [1, 2, 3] }, { xs: [10, 10] }],
  },
  {
    id: "T03",
    description: "Map scores to clamped scores in [0, 100].",
    deps: ["list.map", "num.clamp"],
    reference: (inputs) => inputs.xs.map((x) => Math.max(0, Math.min(100, x))),
    expected: [[50, 0, 100], [0, 100]],
    inputsList: [{ xs: [50, -3, 250] }, { xs: [-1, 1000] }],
  },
  {
    id: "T04",
    description: "Filter out non-positive values then sort ascending.",
    deps: ["list.filter", "list.sort"],
    reference: (inputs) => inputs.xs.filter((x) => x > 0).sort((a, b) => a - b),
    expected: [[1, 2, 3], [1]],
    inputsList: [{ xs: [3, -1, 2, 0, 1] }, { xs: [-5, 1] }],
  },
  {
    id: "T05",
    description: "Join non-empty text fragments with a comma.",
    deps: ["text.join", "list.filter"],
    reference: (inputs) => inputs.xs.filter((s) => s.length > 0).join(","),
    expected: ["a,b", "x"],
    inputsList: [{ xs: ["a", "", "b"] }, { xs: ["x"] }],
  },
  {
    id: "T06",
    description: "GCD of two positive integers.",
    deps: ["num.gcd", "num.abs"],
    reference: (inputs) => { let a = Math.abs(inputs.a), b = Math.abs(inputs.b); while (b) [a, b] = [b, a % b]; return a; },
    expected: [6, 5],
    inputsList: [{ a: 54, b: 24 }, { a: 5, b: 10 }],
  },
  {
    id: "T07",
    description: "Repeat a 1/8 note pattern four times, offset each by one beat.",
    deps: ["pattern.every", "pattern.offset", "music.note"],
    reference: (inputs) => [0, 1, 2, 3].map((i) => `${inputs.pitch}@${i}`),
    expected: [["C4@0", "C4@1", "C4@2", "C4@3"], ["A4@0", "A4@1", "A4@2", "A4@3"]],
    inputsList: [{ pitch: "C4" }, { pitch: "A4" }],
  },
  {
    id: "T08",
    description: "Build a chord from pitches and place it at exact time 1/4.",
    deps: ["music.chord", "music.note", "time.at"],
    reference: (inputs) => ({ n: inputs.pitches.length, at: 0.25 }),
    expected: [{ n: 3, at: 0.25 }],
    inputsList: [{ pitches: ["C4", "E4", "G4"] }],
  },
  {
    id: "T09",
    description: "Fill three circles with a color and group them into a scene.",
    deps: ["gfx.circle", "gfx.fill", "scene.group", "num.clamp"],
    reference: (inputs) => ({ shapes: 3, color: inputs.color }),
    expected: [{ shapes: 3, color: "#f00" }],
    inputsList: [{ color: "#f00" }],
  },
  {
    id: "T10",
    description: "Split text on commas, filter empty, sort, and join with spaces.",
    deps: ["text.split", "text.join", "list.filter", "list.sort"],
    reference: (inputs) => inputs.s.split(",").filter((x) => x.length > 0).sort().join(" "),
    expected: ["a b", "only"],
    inputsList: [{ s: "b,a,," }, { s: "only" }],
  },
  {
    id: "T11",
    description: "Emit a timeline of two notes at exact times 0 and 1/2.",
    deps: ["session.emit", "time.at", "music.note"],
    reference: (inputs) => ({ events: 2, last: 0.5, id: inputs.id }),
    expected: [{ events: 2, last: 0.5, id: "m1" }],
    inputsList: [{ id: "m1" }],
  },
  {
    id: "T12",
    description: "Rectangles' total area after clamping widths and heights to non-negative.",
    deps: ["gfx.rect", "num.clamp", "num.sum", "list.map"],
    reference: (inputs) => inputs.rects.reduce((s, r) => s + Math.max(0, r.w) * Math.max(0, r.h), 0),
    expected: [12, 0],
    inputsList: [{ rects: [{ w: 3, h: 2 }, { w: 2, h: 3 }] }, { rects: [{ w: -1, h: 5 }] }],
  },
];

// Independent oracle: verify each task's declared expected values against the reference fn.
export function verifyTaskCorpus(tasks = TASKS) {
  const out = [];
  for (const t of tasks) {
    const observed = t.inputsList.map((inp) => t.reference(inp));
    const ok = stableStringify(observed) === stableStringify(t.expected);
    out.push({ id: t.id, ok, observed, expected: t.expected });
  }
  return out;
}

// ---------------- prompt construction conditions ----------------
export function fullReferencePrompt(task, { fullReferenceText, priorSources }) {
  // Condition A: whole language reference + every prior task's full reference source.
  return [fullReferenceText, ...priorSources, `TASK ${task.id}: ${task.description}`, "Write the Simon program."].join("\n\n");
}
export function contextualPrompt(task, { corpus = DECL_CORPUS, priorSummaries = [] }) {
  const slice = declClosure(task.deps, corpus);
  const declText = slice.map((d) => `${corpus[d].sig} — ${corpus[d].doc}`).join("\n");
  const prior = priorSummaries.length ? `Prior tasks (ids only): ${priorSummaries.join(", ")}` : "Prior tasks: none";
  return [`CONTEXT SLICE (${slice.length} declarations):`, declText, prior, `TASK ${task.id}: ${task.description}`, "Write the Simon program."].join("\n\n");
}
export function repairPrompt(task, fault) {
  // Bounded span repair: diagnostic code + the failing span and its replacement only.
  return [`REPAIR ${task.id} after ${fault.code}:`, `span: ${fault.span}`, `expected: ${fault.expected}`, `observed: ${fault.observed}`, "Return the corrected span only."].join("\n");
}

// ---------------- declared seeded fault model (NOT model behaviour) ----------------
// Faults are injected deterministically from a seed. This measures PROTOCOL token cost under a
// declared fault rate; it does not measure any model's repair success.
export function simulateAttempts(task, { faultRate, seed, maxAttempts = 3 }) {
  // Well-mixed seeded stream (mulberry32); a plain LCG from adjacent seeds produced
  // near-identical first draws and silently never injected faults (recorded negative result).
  const rand = mulberry32(seed >>> 0);
  const attempts = [];
  let solved = false;
  for (let i = 0; i < maxAttempts && !solved; i++) {
    const fault = rand() < faultRate && i < maxAttempts - 1
      ? { code: "TYPE_MISMATCH", span: `f(${i})`, expected: task.deps[0], observed: "unknown" }
      : null;
    attempts.push({ index: i, fault });
    if (!fault) solved = true;
  }
  return { attempts, solved, labelled: "DECLARED_SEEDED_FAULT_MODEL_NOT_MODEL_ACCURACY" };
}

export function countLines(text) { return text.split("\n").length; }
