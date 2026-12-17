# SIMON-004 — Simon-P syntax experiment (implementation delta)

Date: 2026-12-17. Matthew approved proceeding; Lucy's design contract. This is an additive, bounded experiment after the foundation gate, not a stable language release. Agent: Antigravity; independent acceptance: Lucy.

## Parent and intent

- [SIMON-004 foundation packet](https://github.com/matthewjameswatkins1978-cyber/simon/blob/e164c4b24d23a6f004426faba8789cbf00895c4a/docs/SIMON-004-LANGUAGE-FOUNDATION-PACKET.md)
- [Original Gemini proposals and Lucy's narrowed Simon-P review](https://github.com/matthewjameswatkins1978-cyber/simon/blob/bbfd0dc815d1c5e7f12540375df75783367a005e/docs/SIMON-SYNTAX-CHALLENGE.md)

Preserve all existing language semantics. Complete the practical foundation before adopting experimental surface syntax. The distinct contribution is finite exact-time pattern composition across media. Syntax must serve that, not merely look different.

## Required experiment

1. Baseline: working typed A+ parser, pipeline, record shorthand and closed immutable update, existing function declarations and explicitly named pure helpers. Establish `rat(n,d)` and `hold(value,duration)` as checked, bounded operations in the available pure library. Use existing closed record/list semantics, not a new scalar type. The library should use an explicit validated canonical rational representation `{ n, d }` with finite safe integers, positive denominator and gcd normalisation, zero as 0/1. Define rejection of invalid denominators, overflow and non-positive segment duration. Signed positions/deltas can use the constructor; elapsed durations must be strictly positive.
2. Expression bodies: `fn square(x: num) -> num = x * x`, including multi-line expressions with defined continuation; lower to existing typed body. Same for handlers if feasible without ambiguity. Keep explicit boundary types, ordinary brace-block forms and local lets. Return-type inference remains optional follow-up, not a new requirement.
3. Half-open range: `0..8` is exactly `range(0, 8)`, preserving existing range policies for empty/descending input. Reject unsafe integer bounds and expansions before materialising. Lex decimals/suffixes and two dots correctly; range is non-associative. No inclusive-range variant.
4. Optional rational sugar: contiguous unsigned decimal integer numerator, slash, decimal integer denominator and suffix r, e.g. `1/4r`. This is a candidate single lexical literal, equivalent to a trusted rational constructor, not context-dependent division. `1/4` and `1 / 4` remain ordinary numeric division; `0.25` remains num. Use `rat(-1,4)` for signed rationals initially; reject unsupported unary minus on rational records with a useful diagnostic. No implicit rational-to-num or num-to-rational conversion. Malformed literals and unsafe integers get specific diagnostics, including a fix suggesting the explicit constructor when helpful. No arbitrary calls while parsing.
5. Optional timed-value sugar: `value @ duration` exactly means `hold(value,duration)`, yielding a closed typed data record `{ value, duration }` with exact canonical positive duration. It neither schedules an action nor attaches an absolute timestamp or list index. Restrict to permitted first-order data (no nested actions, handles or ambient state). Absolute animation keyframes use explicit timestamp functions. In a sequential pattern, onset is calculated by bounded exact prefix sum; transformations act on segments before those onsets are calculated. Do not introduce closures, recursive/unbounded streams, generic parametric type system, magic rests or implicit tuning just to implement the syntax.
6. Bind syntax sugar to authoritative metered pure operations (or equivalent typed internal nodes) so a user declaration cannot silently redefine `..`, rational literals or `@`. Ensure accurate discovery of enabled pure library vs action capabilities. Native parser/lowering with source provenance and explicit errors, never regex substitution.

### Proposed precedence (from highest to lowest)

Keep the existing relative order of all original operators. Insert new syntax around that order:

- calls, field access, parentheses and ordinary unary operators;
- existing multiplicative and additive/concatenation operations;
- `..` range (non-associative);
- `@` timed segment (non-associative);
- existing comparison/equality and Boolean operations;
- `|>` pipeline (left-associative, lowest binary precedence).

Comma remains a delimiter, not an operator. Require parentheses when needed to make a complex Boolean value the left operand of `@`. Do not make line continuations dependent on indentation; grammar and formatter must agree. Exact tokens/grammar must be published and tested, not just this prose.

| Source | Expected interpretation |
|---|---|
| `a + b @ 1/4r` | `hold(a + b, rat(1,4))` |
| `-1 @ 1/4r` | `hold(-1, rat(1,4))` |
| `x @ rat(1,4)` | `hold(x, rat(1,4))` |
| `x @ 1/4r |> f()` | `f(hold(x,rat(1,4)))` |
| `0..8 |> map(step)` | `map(range(0,8),step)` |
| `1/4` | ordinary num arithmetic, unchanged |
| `x @ 0/4r` | invalid non-positive duration |
| `x @ 1/0r` | invalid rational |
| `a @ b @ c` | reject chained timing, targeted diagnostic |
| `0..8..16` | reject chained range |
| `x @ 0.25` | reject num duration, suggest exact constructor |
| `(a > b) @ 1/4r` | explicit timed Boolean value |

If parser evidence reveals a materially better unambiguous precedence, propose it with a truth table; do not silently change these examples.

## Representative target source (candidate, not yet verified)

```simon
type Rat = { n: num, d: num }
type Segment = { value: num, duration: Rat }

fn motif() -> list<Segment> = [
  0 @ 1/4r,
  4 @ 1/4r,
  7 @ 1/2r
]

fn variation() -> list<Segment> =
  motif() |> reverse() |> rotate(1)
```

The duration is exactly one declared time unit in either motif (quarters, quarters, half). Prefix sums give the onset schedule. Rotating/reversing a motif changes the ordering of value/duration pairs intentionally and preserves total duration. Domain-specific mappings use explicit tuning, visual parameters and clock scale. The same timed sequence must drive graphic geometry, audible notes and finite animation, not three independent recipes. Timing is rational; rendering and actual wall clock are host responsibilities.

## Acceptance and evidence

Ablate the notation instead of comparing a dozen unrelated language variants:
- control: explicit constructors `hold(v,rat(n,d))` in brace-bodied A+;
- expression bodies and range only;
- same with `1/4r` instead of `rat(1,4)`;
- same with `@` instead of hold;
- full combined Simon-P.

All use the same independent exact-result oracles and equivalent programs. Compare token counts (consistent tokenizers), parser complexity, bundle-size delta, resource accounting, canonical formatting, source spans, check/plan equality, structured repair costs, and simulated/real generation. Include held-out examples for dropped r, spacing, chained operators, decimal/range ambiguity, wrong type, arithmetic overflow, zero/negative duration, near-integer limits, exact thirds, 3:4 cross-media alignment, rotation/reversal and stale revision. Actual live LLM success (first-pass oracle correctness, repair success, error categories, tokens, latency and model/version) only when endpoints authorised; no paid calls without approval. Capture human reading feedback. No claims based on subjective syntax scores.

Keep one official provisional syntax at any time; experimental alternatives are not public stable APIs. Adopt individual additions only if they pay their way in usability or evidence while staying within limits; prefer a constructor if the literal or operator produces more errors. No requirement to accept all four. SIMON-004 foundation's security, resource, packaging and publication gates remain binding. Reuse established runtime/host semantics, keep optional math/music/graphics libraries off minimal kernel entrypoints. Compare core-host gzip to prior 19,762 B and report any >20 KB exception rather than weakening budgets. No change to trusted main without review. Work on dedicated SIMON-004 implementation branch; preserve all research branches and public receipts. Publish implementation, runnable examples, measured comparisons and negative tests to GitHub; record continuity to authorised LK Production. At completion Lucy reviews before release.

## Gemini's second response — supplied by Matthew

Gemini endorsed the narrowing: distinct exact rational syntax instead of overloading division; single-meaning @ as duration, with explicit absolute keyframes; no pattern mini-language or magic rest/pitch; staged implementation after foundations. Gemini specifically asked to stress-test precedence/spacing using a+b @ 1/4r, -1 @ 1/4r and x @ rat(1,4), and compare suffix accuracy against rat(1,4) because smaller models could drop the r and accidentally produce a float. These are hypotheses and concerns, not measurements. The above experiment addresses them.
