// Compact machine-oriented repair corpus and held-out tasks with semantic oracle.
// No model was called; tasks are preparation for authorised model trials only.
import { mulberry32 } from "./generator.mjs";

const N = (v) => ({ t: "num", v });
const B = (v) => ({ t: "bool", v });
const T = (v) => ({ t: "text", v });
const BIN = (op, l, r) => ({ t: "bin", op, l, r });
const UN = (op, x) => ({ t: "un", op, x });

const handler = (stateType, expr, lets = "", extra = "") =>
  `${extra}${extra ? "\n" : ""}on go() -> { state: ${stateType}, actions: list<action> } {\n${lets ? "  " + lets.replace(/\n/g, "\n  ") + "\n" : ""}  { state: ${expr}, actions: [] }\n}\n`;

export function buildRepairTasks() {
  const tasks = [];
  const add = (t) => tasks.push({ ...t, split: "repair" });

  add({
    id: "repair-hole-num-precedence",
    kind: "hole-fill",
    feature: "typed_hole",
    prompt: "Fill ?value so the handler state equals 7.",
    source: handler("num", "?value"),
    oracle: { expectedStatus: "incomplete", hole: { name: "value", expectedType: "num" }, referenceCompletion: handler("num", "1 + 2 * 3"), expectedValue: 7 },
    tags: ["typed-hole", "precedence"],
  });
  add({
    id: "repair-hole-pipe-arg",
    kind: "hole-fill",
    feature: "typed_hole",
    prompt: "Fill ?n so 1 + ?n equals 3, using a numeric expression.",
    source: handler("num", "1 + ?n"),
    oracle: { expectedStatus: "incomplete", hole: { name: "n", expectedType: "num" }, referenceCompletion: handler("num", "1 + 2"), expectedValue: 3 },
    tags: ["typed-hole"],
  });
  add({
    id: "repair-hole-record-update",
    kind: "hole-fill",
    feature: "record_update",
    prompt: "Fill ?v in the immutable record update so the result is { a: 5, b: 2 }.",
    source: handler("{ a: num, b: num }", "{ ..s, a: ?v }", "let s = { a: 1, b: 2 }"),
    oracle: { expectedStatus: "incomplete", hole: { name: "v", expectedType: "num" }, referenceCompletion: handler("{ a: num, b: num }", "{ ..s, a: 5 }", "let s = { a: 1, b: 2 }"), expectedValue: { a: 5, b: 2 } },
    tags: ["record-update", "typed-hole"],
  });
  add({
    id: "repair-hole-text-concat",
    kind: "hole-fill",
    feature: "unicode",
    prompt: "Fill ?tail so the resulting text is 'é!'.",
    source: handler("text", '"\\u00E9" ++ ?tail'),
    oracle: { expectedStatus: "incomplete", hole: { name: "tail", expectedType: "text" }, referenceCompletion: handler("text", '"\\u00E9" ++ "!"'), expectedValue: "é!" },
    tags: ["text", "unicode", "typed-hole"],
  });
  add({
    id: "repair-type-mismatch-add",
    kind: "type-repair",
    feature: "type_repair",
    prompt: "The source fails type checking. Repair it so the handler state is 3.",
    source: handler("num", "1 + true"),
    oracle: { expectedStatus: "invalid", expectedErrorCodes: ["TYPE_MISMATCH"], referenceCompletion: handler("num", "1 + 2"), expectedValue: 3 },
    tags: ["types", "repair"],
  });
  add({
    id: "repair-type-mismatch-text",
    kind: "type-repair",
    feature: "type_repair",
    prompt: "The source fails type checking. Repair the text/number concatenation so the state is 'abc1'.",
    source: handler("text", '"abc" + 1'),
    oracle: { expectedStatus: "invalid", expectedErrorCodes: ["TYPE_MISMATCH"], referenceCompletion: handler("text", '"abc" ++ num_to_text(1)'), expectedValue: "abc1" },
    tags: ["types", "text", "repair"],
  });
  add({
    id: "repair-record-unknown-field",
    kind: "type-repair",
    feature: "record_update",
    prompt: "The closed record has fields a and b. Repair the update to produce { a: 3, b: 2 }.",
    source: handler("{ a: num, b: num }", "{ ..s, c: 1 }", "let s = { a: 1, b: 2 }"),
    oracle: { expectedStatus: "invalid", expectedErrorCodes: ["UNKNOWN_FIELD"], referenceCompletion: handler("{ a: num, b: num }", "{ ..s, a: 3 }", "let s = { a: 1, b: 2 }"), expectedValue: { a: 3, b: 2 } },
    tags: ["record-update", "repair"],
  });
  add({
    id: "repair-pipeline-hygiene-direct",
    kind: "pipe-rewrite",
    feature: "F01_pipeline_hygiene",
    prompt: "Rewrite the pipeline as an equivalent direct call so the authored binding is respected; expected state 99.",
    source: handler("num", "1 |> max(__pipe_11)", "let __pipe_11 = 99"),
    oracle: { expectedStatus: "valid", expectedValue: 99, referenceCompletion: handler("num", "max(1, __pipe_11)", "let __pipe_11 = 99") },
    tags: ["F01", "pipeline", "repair"],
  });
  add({
    id: "repair-formatter-parentheses",
    kind: "format-repair",
    feature: "F02_format_reparse",
    prompt: "The source was mis-formatted and no longer checks. Repair it so the state is 3.",
    source: "fn id(x: num) -> num { x }\n" + handler("num", "1 |> id() + 2"),
    oracle: { expectedStatus: "invalid", expectedErrorCodes: ["PIPE_TARGET_INVALID"], referenceCompletion: "fn id(x: num) -> num { x }\n" + handler("num", "(1 |> id()) + 2"), expectedValue: 3 },
    tags: ["F02", "format", "repair"],
  });
  add({
    id: "repair-hole-string-escape",
    kind: "hole-fill",
    feature: "unicode",
    prompt: "Fill ?s so the text value is 'é' using a valid escape.",
    source: handler("text", "?s"),
    oracle: { expectedStatus: "incomplete", hole: { name: "s", expectedType: "text" }, referenceCompletion: handler("text", '"\\u00E9"'), expectedValue: "é" },
    tags: ["unicode", "wrap"],
  });
  // Proposal-only repair tasks (classification oracle, not pinned execution).
  add({
    id: "repair-proposal-rational-suffix",
    kind: "proposal-policy",
    feature: "proposal_rational",
    prompt: "Rewrite the explicit duration 1/4 as the exact rational duration 1/4r, not numeric division.",
    source: "fn f(x: num) -> { value: num, duration: { n: num, d: num } } { x @ 1/4 }",
    oracle: { expectedStatus: "proposal", proposalCode: "NUM_DURATION", referenceCompletion: "fn f(x: num) -> { value: num, duration: { n: num, d: num } } { x @ 1/4r }" },
    tags: ["proposal-only", "rational", "timed"],
  });
  add({
    id: "repair-proposal-chained-range",
    kind: "proposal-policy",
    feature: "proposal_range",
    prompt: "Repair chained range syntax to a non-associative range expression.",
    source: "fn f() -> list<num> { 0..8..16 }",
    oracle: { expectedStatus: "proposal", proposalCode: "CHAINED_RANGE", referenceCompletion: "fn f() -> list<num> { 0..8 }" },
    tags: ["proposal-only", "range"],
  });
  return tasks;
}

// Held-out tasks use a different seed and constants; expectations were computed independently
// by oracle evaluation and are re-validated by run.mjs. No model accuracy is claimed.
export function buildHeldoutTasks() {
  const rng = mulberry32(0x5EED2026);
  const tasks = [];
  const ints = () => Math.floor(rng() * 9) + 1;
  for (let i = 0; i < 6; i++) {
    const a = ints(), b = ints(), c = ints();
    const expr = BIN("+", BIN("*", N(a), N(b)), N(c));
    const expected = a * b + c;
    const source = handler("num", `?h`);
    const completion = handler("num", `${a} * ${b} + ${c}`);
    tasks.push({
      id: `heldout-hole-${i + 1}`,
      split: "heldout",
      kind: "hole-fill",
      feature: "typed_hole",
      prompt: `Fill ?h so the handler state equals ${expected}.`,
      source,
      oracle: { expectedStatus: "incomplete", hole: { name: "h", expectedType: "num" }, expectedValue: expected, referenceCompletion: completion, oracleExpression: expr },
      tags: ["heldout", "typed-hole", "precedence"],
    });
  }
  for (let i = 0; i < 2; i++) {
    const a = ints(), b = ints();
    const expr = BIN(">", BIN("+", N(a), N(b)), N(a * 2));
    const expected = a + b > a * 2;
    tasks.push({
      id: `heldout-bool-${i + 1}`,
      split: "heldout",
      kind: "hole-fill",
      feature: "precedence",
      prompt: `Fill ?b so the handler state is ${expected}.`,
      source: handler("bool", "?b"),
      oracle: { expectedStatus: "incomplete", hole: { name: "b", expectedType: "bool" }, expectedValue: expected, referenceCompletion: handler("bool", `${a} + ${b} > ${a * 2}`), oracleExpression: expr },
      tags: ["heldout", "precedence", "short-circuit"],
    });
  }
  for (let i = 0; i < 2; i++) {
    const v = ints() + 10;
    const baseA = ints(), baseB = ints();
    const expected = { a: v, b: baseB };
    tasks.push({
      id: `heldout-record-${i + 1}`,
      split: "heldout",
      kind: "hole-fill",
      feature: "record_update",
      prompt: `Fill ?v so the updated record is { a: ${v}, b: ${baseB} }.`,
      source: handler("{ a: num, b: num }", "{ ..s, a: ?v }", `let s = { a: ${baseA}, b: ${baseB} }`),
      oracle: { expectedStatus: "incomplete", hole: { name: "v", expectedType: "num" }, expectedValue: expected, referenceCompletion: handler("{ a: num, b: num }", `{ ..s, a: ${v} }`, `let s = { a: ${baseA}, b: ${baseB} }`), oracleExpression: { t: "record", fields: { a: N(v), b: N(baseB) } } },
      tags: ["heldout", "record-update"],
    });
  }
  // Proposal-policy held-out entries (no pinned execution).
  tasks.push({
    id: "heldout-proposal-1",
    split: "heldout",
    kind: "proposal-policy",
    feature: "proposal_rational",
    prompt: "Classify the malformed rational literal 1/0r.",
    source: "fn f() -> { n: num, d: num } { 1/0r }",
    oracle: { expectedStatus: "proposal", proposalCode: "INVALID_RATIONAL" },
    tags: ["heldout", "proposal-only", "rational"],
  });
  tasks.push({
    id: "heldout-proposal-2",
    split: "heldout",
    kind: "proposal-policy",
    feature: "proposal_timed",
    prompt: "Classify the timed expression with a non-positive duration.",
    source: "fn f(x: num) -> { value: num, duration: { n: num, d: num } } { x @ 0/4r }",
    oracle: { expectedStatus: "proposal", proposalCode: "NON_POSITIVE_DURATION" },
    tags: ["heldout", "proposal-only", "timed"],
  });
  return tasks;
}
