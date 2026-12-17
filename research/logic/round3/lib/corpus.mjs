// Round 3 held-out AI tasks for SIMON-P, prepared without any model/API calls.
// Each task carries an independent oracle descriptor evaluated by plain JS helpers;
// validation never treats an unimplemented SUT feature as a failure.
import {
  refRat,
  refRange,
  refSegments,
  refPatternVariation,
  refOnsets,
  refTotalDuration,
  refTimeInWindow,
  refTimeToTicks,
  refTimeAdd,
  deepEqual,
  classifyProposal,
} from "./oracle.mjs";

const RAT = "{ n: num, d: num }";
const SEG = `{ value: num, duration: ${RAT} }`;
const handler = (stateType, expr, lets = "", fns = "") =>
  `${fns}${fns ? "\n" : ""}on go() -> { state: ${stateType}, actions: list<action> } {\n${lets ? "  " + lets.replace(/\n/g, "\n  ") + "\n" : ""}  { state: ${expr}, actions: [] }\n}\n`;

export function evalIndependent(spec) {
  switch (spec.op) {
    case "numAdd": return spec.a + spec.b;
    case "range": return refRange(spec.start, spec.end);
    case "rat": return refRat(spec.n, spec.d);
    case "segment": return { value: spec.value, duration: refRat(spec.n, spec.d) };
    case "segmentDuration": return refRat(spec.n, spec.d);
    case "segments": return refSegments(spec.items);
    case "variation": return refPatternVariation(refSegments(spec.items));
    case "onsets": return refOnsets(refSegments(spec.items));
    case "totalDuration": return refTotalDuration(refSegments(spec.items));
    case "timeWindow": return refTimeInWindow(refRat(...spec.t), refRat(...spec.s), refRat(...spec.e));
    case "ticks": return refTimeToTicks(refRat(spec.n, spec.d), spec.ppq);
    case "timeAdd": return refTimeAdd(refRat(...spec.a), refRat(...spec.b));
    case "bool": return spec.value;
    case "rationalEqual": return deepEqual(refRat(...spec.a), refRat(...spec.b));
    default: throw new Error(`unknown independent oracle op ${spec.op}`);
  }
}

const THIRDS = refSegments([[1, 1, 3], [2, 1, 3], [3, 1, 3]]);

export function buildHeldoutTasks() {
  const tasks = [];
  const add = (t) => tasks.push({ ...t, split: "heldout" });

  add({
    id: "heldout3-expr-body-hole",
    kind: "hole-fill",
    feature: "proposal_expression_body",
    requiredFeatures: ["expression_body"],
    prompt: "Fill ?n so the expression-bodied function returns 12 when called with 5.",
    source: handler("num", "f(5)", "", "fn f(x: num) -> num = x + ?n"),
    oracle: {
      expectedStatus: "incomplete",
      hole: { name: "n", expectedType: "num" },
      referenceCompletion: handler("num", "f(5)", "", "fn f(x: num) -> num = x + 7"),
      expectedValue: 12,
      independent: { op: "numAdd", a: 5, b: 7 },
    },
    tags: ["heldout", "simon-p", "expression-body", "typed-hole"],
  });

  add({
    id: "heldout3-range-hole",
    kind: "hole-fill",
    feature: "proposal_range",
    requiredFeatures: ["range"],
    prompt: "Fill ?end so the range is [0,1,2,3,4].",
    source: handler("list<num>", "f()", "", "fn f() -> list<num> = 0..?end"),
    oracle: {
      expectedStatus: "incomplete",
      hole: { name: "end", expectedType: "num" },
      referenceCompletion: handler("list<num>", "f()", "", "fn f() -> list<num> = 0..5"),
      expectedValue: [0, 1, 2, 3, 4],
      independent: { op: "range", start: 0, end: 5 },
    },
    tags: ["heldout", "simon-p", "range", "typed-hole"],
  });

  add({
    id: "heldout3-rat-hole",
    kind: "hole-fill",
    feature: "proposal_rational",
    requiredFeatures: ["expression_body", "explicit_rat"],
    prompt: "Fill ?d in rat(3, ?d) so the normalised rational is 1/4.",
    source: handler(RAT, "f()", "", `fn f() -> ${RAT} = rat(3, ?d)`),
    oracle: {
      expectedStatus: "incomplete",
      hole: { name: "d", expectedType: "num" },
      referenceCompletion: handler(RAT, "f()", "", `fn f() -> ${RAT} = rat(3, 12)`),
      expectedValue: { n: 1, d: 4 },
      independent: { op: "rat", n: 3, d: 12 },
    },
    tags: ["heldout", "simon-p", "rational", "typed-hole"],
  });

  add({
    id: "heldout3-timed-duration-hole",
    kind: "hole-fill",
    feature: "proposal_timed",
    requiredFeatures: ["expression_body", "rational_literal", "timed_at"],
    prompt: "Fill ?dur so the timed segment has exact duration 1/3.",
    source: handler(RAT, "f().duration", "", `fn f() -> ${SEG} = 4 @ ?dur`),
    oracle: {
      expectedStatus: "incomplete",
      hole: { name: "dur", expectedType: RAT },
      referenceCompletion: handler(RAT, "f().duration", "", `fn f() -> ${SEG} = 4 @ 1/3r`),
      expectedValue: { n: 1, d: 3 },
      independent: { op: "segmentDuration", value: 4, n: 1, d: 3 },
    },
    tags: ["heldout", "simon-p", "timed", "typed-hole", "exact-time"],
  });

  add({
    id: "heldout3-expression-body-repair",
    kind: "syntax-repair",
    feature: "proposal_expression_body",
    requiredFeatures: ["expression_body"],
    prompt: "Repair the expression-bodied function so it is valid and returns 6 for x=4.",
    source: "fn f(x: num) -> num = x\n  + 2",
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "EXPR_BODY_CONTINUATION_BEFORE_OPERATOR",
      referenceCompletion: "fn f(x: num) -> num = x + 2",
      expectedValue: 6,
      independent: { op: "numAdd", a: 4, b: 2 },
    },
    tags: ["heldout", "simon-p", "expression-body", "syntax-repair"],
  });

  add({
    id: "heldout3-empty-body-repair",
    kind: "syntax-repair",
    feature: "proposal_expression_body",
    requiredFeatures: ["expression_body"],
    prompt: "Repair the empty expression body.",
    source: "fn f() -> num =",
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "EXPR_BODY_EMPTY",
      referenceCompletion: "fn f() -> num = 1 + 2",
      expectedValue: 3,
      independent: { op: "numAdd", a: 1, b: 2 },
    },
    tags: ["heldout", "simon-p", "expression-body", "syntax-repair"],
  });

  add({
    id: "heldout3-unsafe-range-repair",
    kind: "syntax-repair",
    feature: "proposal_range",
    requiredFeatures: ["range"],
    prompt: "Repair the unsafe range bound so the range is 0..8.",
    source: "fn f() -> list<num> { 999999999999999999999..8 }",
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "UNSAFE_RANGE_BOUND",
      referenceCompletion: "fn f() -> list<num> { 0..8 }",
      expectedValue: [0, 1, 2, 3, 4, 5, 6, 7],
      independent: { op: "range", start: 0, end: 8 },
    },
    tags: ["heldout", "simon-p", "range", "resource-limit"],
  });

  add({
    id: "heldout3-dropped-r-repair",
    kind: "syntax-repair",
    feature: "proposal_timed",
    requiredFeatures: ["rational_literal", "timed_at"],
    prompt: "Repair the duration so it is an exact rational, not numeric division.",
    source: `fn f(x: num) -> ${SEG} { x @ 1/4 }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "NUM_DURATION",
      referenceCompletion: `fn f(x: num) -> ${SEG} { x @ 1/4r }`,
      expectedValue: { value: 9, duration: { n: 1, d: 4 } },
      independent: { op: "segment", value: 9, n: 1, d: 4 },
    },
    tags: ["heldout", "simon-p", "timed", "dropped-r"],
  });

  add({
    id: "heldout3-nonpositive-duration-repair",
    kind: "syntax-repair",
    feature: "proposal_timed",
    requiredFeatures: ["rational_literal", "timed_at"],
    prompt: "Repair the non-positive segment duration.",
    source: `fn f(x: num) -> ${SEG} { x @ 0/4r }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "NON_POSITIVE_DURATION",
      referenceCompletion: `fn f(x: num) -> ${SEG} { x @ 1/4r }`,
      expectedValue: { value: 9, duration: { n: 1, d: 4 } },
      independent: { op: "segment", value: 9, n: 1, d: 4 },
    },
    tags: ["heldout", "simon-p", "timed", "duration"],
  });

  add({
    id: "heldout3-chained-timing-repair",
    kind: "syntax-repair",
    feature: "proposal_timed",
    requiredFeatures: ["rational_literal", "timed_at"],
    prompt: "Repair chained @ so only one timing operator applies per expression.",
    source: `fn f() -> ${SEG} { 1 @ 1/4r @ 1/4r }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "CHAINED_TIMING",
      referenceCompletion: `fn f() -> ${SEG} { 1 @ 1/4r }`,
      expectedValue: { value: 1, duration: { n: 1, d: 4 } },
      independent: { op: "segment", value: 1, n: 1, d: 4 },
    },
    tags: ["heldout", "simon-p", "timed", "precedence"],
  });

  add({
    id: "heldout3-bool-parens-repair",
    kind: "syntax-repair",
    feature: "proposal_timed",
    requiredFeatures: ["rational_literal", "timed_at"],
    prompt: "Parenthesise the Boolean left operand of @.",
    source: `fn f(a: num, b: num) -> { value: bool, duration: ${RAT} } { a > b @ 1/4r }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "TIMED_BOOLEAN_REQUIRES_PARENS",
      referenceCompletion: `fn f(a: num, b: num) -> { value: bool, duration: ${RAT} } { (a > b) @ 1/4r }`,
      expectedValue: { value: true, duration: { n: 1, d: 4 } },
      independent: { op: "segment", value: true, n: 1, d: 4 },
    },
    tags: ["heldout", "simon-p", "timed", "boolean"],
  });

  add({
    id: "heldout3-range-chained-repair",
    kind: "syntax-repair",
    feature: "proposal_range",
    requiredFeatures: ["range"],
    prompt: "Repair chained range syntax.",
    source: "fn f() -> list<num> { 0..4..8 }",
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "CHAINED_RANGE",
      referenceCompletion: "fn f() -> list<num> { 0..4 }",
      expectedValue: [0, 1, 2, 3],
      independent: { op: "range", start: 0, end: 4 },
    },
    tags: ["heldout", "simon-p", "range", "precedence"],
  });

  add({
    id: "heldout3-range-three-dots-repair",
    kind: "syntax-repair",
    feature: "proposal_range",
    requiredFeatures: ["range"],
    prompt: "Repair the three-dot range spelling.",
    source: "fn f() -> list<num> { 0...4 }",
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "MALFORMED_RANGE",
      referenceCompletion: "fn f() -> list<num> { 0..4 }",
      expectedValue: [0, 1, 2, 3],
      independent: { op: "range", start: 0, end: 4 },
    },
    tags: ["heldout", "simon-p", "range"],
  });

  add({
    id: "heldout3-rational-zero-denom-repair",
    kind: "syntax-repair",
    feature: "proposal_rational",
    requiredFeatures: ["rational_literal"],
    prompt: "Repair the zero denominator rational literal.",
    source: `fn f() -> ${RAT} { 1/0r }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "INVALID_RATIONAL",
      referenceCompletion: `fn f() -> ${RAT} { 1/4r }`,
      expectedValue: { n: 1, d: 4 },
      independent: { op: "rat", n: 1, d: 4 },
    },
    tags: ["heldout", "simon-p", "rational"],
  });

  add({
    id: "heldout3-rational-malformed-suffix-repair",
    kind: "syntax-repair",
    feature: "proposal_rational",
    requiredFeatures: ["rational_literal"],
    prompt: "Repair the malformed double-suffix rational literal.",
    source: `fn f() -> ${RAT} { 2/8rr }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "MALFORMED_RATIONAL",
      referenceCompletion: `fn f() -> ${RAT} { 2/8r }`,
      expectedValue: { n: 1, d: 4 },
      independent: { op: "rat", n: 2, d: 8 },
    },
    tags: ["heldout", "simon-p", "rational"],
  });

  add({
    id: "heldout3-unary-rational-repair",
    kind: "syntax-repair",
    feature: "proposal_rational",
    requiredFeatures: ["rational_literal", "explicit_rat"],
    prompt: "Replace unsupported unary minus on a rational literal with the explicit constructor.",
    source: `fn f() -> ${RAT} { -1/4r }`,
    oracle: {
      expectedStatus: "proposal",
      proposalCode: "UNARY_RATIONAL_UNSUPPORTED",
      referenceCompletion: `fn f() -> ${RAT} { rat(-1, 4) }`,
      expectedValue: { n: -1, d: 4 },
      independent: { op: "rat", n: -1, d: 4 },
    },
    tags: ["heldout", "simon-p", "rational", "signed"],
  });

  add({
    id: "heldout3-precedence-timed-value",
    kind: "precedence-predict",
    feature: "proposal_timed",
    requiredFeatures: ["expression_body", "rational_literal", "timed_at"],
    prompt: "Complete the expression body so a=2,b=5 produces hold(a+b, 1/4r).",
    source: `fn f(a: num, b: num) -> ${SEG} = ?body\n` + handler(SEG, "f(2, 5)"),
    oracle: {
      expectedStatus: "incomplete",
      hole: { name: "body", expectedType: SEG },
      referenceCompletion: `fn f(a: num, b: num) -> ${SEG} = a + b @ 1/4r\n` + handler(SEG, "f(2, 5)"),
      expectedValue: { value: 7, duration: { n: 1, d: 4 } },
      independent: { op: "segment", value: 7, n: 1, d: 4 },
    },
    tags: ["heldout", "simon-p", "precedence", "timed"],
  });

  add({
    id: "heldout3-exact-pattern-variation",
    kind: "exact-time-predict",
    feature: "proposal_timed",
    requiredFeatures: ["expression_body", "rational_literal", "timed_at"],
    prompt: "Complete the list so reverse then rotate(1) yields the given variation and total duration.",
    source:
      "type Rat = { n: num, d: num }\n" +
      "type Segment = { value: num, duration: Rat }\n" +
      "fn add_dur(acc: Rat, seg: Segment) -> Rat { time.add(acc, seg.duration) }\n" +
      "fn motif() -> list<Segment> = ?motif\n" +
      "fn variation() -> list<Segment> = motif() |> reverse() |> rotate(1)\n" +
      handler(
        `{ variation: list<Segment>, total: Rat }`,
        "{ variation: variation(), total: fold(variation(), rat(0, 1), add_dur) }"
      ),
    oracle: {
      expectedStatus: "incomplete",
      hole: {
        name: "motif",
        expectedType: "list<Segment>",
        expectedTypeExpansion: "list<{ value: num, duration: { n: num, d: num } }>",
        provenance: "SIMON-LOGIC-004 correction: ?motif is the RHS of fn motif() -> list<Segment> = ?motif; Segment = { value: num, duration: Rat }. The previous expectedType list<Rat> conflated the element alias with Rat.",
      },
      referenceCompletion:
        "type Rat = { n: num, d: num }\n" +
        "type Segment = { value: num, duration: Rat }\n" +
        "fn add_dur(acc: Rat, seg: Segment) -> Rat { time.add(acc, seg.duration) }\n" +
        "fn motif() -> list<Segment> = [1 @ 1/3r, 2 @ 1/3r, 3 @ 1/3r]\n" +
        "fn variation() -> list<Segment> = motif() |> reverse() |> rotate(1)\n" +
        handler(
          `{ variation: list<Segment>, total: Rat }`,
          "{ variation: variation(), total: fold(variation(), rat(0, 1), add_dur) }"
        ),
      expectedValue: { variation: refPatternVariation(THIRDS), total: refTotalDuration(THIRDS) },
      independent: { op: "variation", items: [[1, 1, 3], [2, 1, 3], [3, 1, 3]] },
      independentCompare: false,
    },
    tags: ["heldout", "simon-p", "exact-time", "pattern"],
  });

  add({
    id: "heldout3-shadow-rat-repair",
    kind: "shadow-repair",
    feature: "proposal_rational",
    requiredFeatures: ["expression_body", "rational_literal", "explicit_rat"],
    prompt: "Ensure the user declaration cannot redefine authoritative rat and both literals return canonical 1/4.",
    source:
      "fn rat(n: num, d: num) -> { n: num, d: num } = { n: 0, d: 1 }\n" +
      "fn f() -> { n: num, d: num } = 1/4r\n" +
      "fn g() -> { n: num, d: num } = rat(1, 4)\n",
    oracle: {
      expectedStatus: "valid",
      referenceCompletion:
        "fn f() -> { n: num, d: num } = 1/4r\n" +
        "fn g() -> { n: num, d: num } = rat(1, 4)\n",
      expectedValue: { f: { n: 1, d: 4 }, g: { n: 1, d: 4 } },
      independent: { op: "rat", n: 1, d: 4 },
      independentCompare: false,
    },
    tags: ["heldout", "simon-p", "shadowing", "rational"],
  });

  return tasks;
}

// Model-free validation of held-out task structure and independent oracles.
export function validateHeldoutTasks(tasks) {
  const results = [];
  for (const task of tasks) {
    let ok = true;
    const detail = {};
    try {
      if (task.split !== "heldout") { ok = false; detail.split = task.split; }
      if (!task.prompt || !task.source || !task.oracle) { ok = false; detail.missing = true; }
      const o = task.oracle;
      if (o.expectedStatus === "incomplete") {
        const holeMark = `?${o.hole.name}`;
        if (!task.source.includes(holeMark)) { ok = false; detail.missingHole = holeMark; }
        if (!o.referenceCompletion || o.referenceCompletion.includes(holeMark)) { ok = false; detail.referenceStillHasHole = true; }
        if (!task.source.includes("on go") || !o.referenceCompletion.includes("on go")) { ok = false; detail.missingHandler = true; }
      }
      if (o.expectedStatus === "proposal") {
        const cls = classifyProposal(task.source, { category: "error", code: o.proposalCode });
        const refCls = o.referenceCompletion ? classifyProposal(o.referenceCompletion, { category: "valid" }) : { ok: true };
        detail.classifier = cls.code ?? "valid";
        detail.referenceClassifier = refCls.ok ? "valid" : (refCls.code ?? "unclassified");
        if (cls.ok || cls.code !== o.proposalCode) { ok = false; detail.classifierMismatch = true; }
        if (o.referenceCompletion && !refCls.ok) { ok = false; detail.referenceRejectedByPolicy = refCls.code; }
      }
      if (o.independent) {
        const computed = evalIndependent(o.independent);
        detail.independentValue = computed;
        if (o.independentCompare !== false && o.expectedValue !== undefined && !deepEqual(computed, o.expectedValue)) {
          ok = false;
          detail.independentMismatch = { computed, expectedValue: o.expectedValue };
        }
      }
    } catch (e) {
      ok = false;
      detail.error = e.message;
    }
    results.push({ id: task.id, kind: task.kind, feature: task.feature, ok, detail });
  }
  return results;
}
