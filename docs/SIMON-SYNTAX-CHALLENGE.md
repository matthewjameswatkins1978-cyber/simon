# SIMON — Syntax challenge: Gemini proposal and Lucy's disposition

2026-12-17 · Research design note, not final language spec. Original response from Gemini supplied by Matthew, preserved below. Parent contract: [SIMON-004 Language Foundation Packet](https://github.com/matthewjameswatkins1978-cyber/simon/blob/e164c4b24d23a6f004426faba8789cbf00895c4a/docs/SIMON-004-LANGUAGE-FOUNDATION-PACKET.md). No claim that proposed syntax has been implemented or tested.

## Lucy's recommendation: Simon-P, deliberately narrowed

Keep the A+ semantic foundation. Explore a short expression-bodied declaration (`fn square(x: num) -> num = x * x`), half-open range literal (`0..8`), and an explicit exact rational literal and timed-value constructor. These complement real native pipelines, record shorthand and closed immutable updates. The language's personality comes from the cross-media pattern algebra, not a collection of novel punctuation.

### Adopt as candidates for actual parser experiments

- Expression-bodied functions and event handlers with explicit return types first. Lower to existing block/result semantics; inferred pure-function returns are a separate experiment needing acyclic signature resolution, diagnostics and hole expected types. No general anonymous functions or captures. Use named callbacks, context record and optional bounded contextual fold.
- `0..8` denotes integers 0 through 7, exactly equivalent to `range(0, 8)`; lexer must distinguish decimals and range dots, allow explicit parenthesisation; expressions as endpoints only if grammar is unambiguous. Define empty descending range consistent with existing range, check safe integers and bounds before allocation. No additional inclusive range operator.
- **Do not reinterpret `1/4`**: Simon already has numeric division. Context-dependent rational literal would damage machine reasoning and backwards compatibility. Test `1/4r` (one exact integer ratio literal, with no whitespace) as an optional spelling of `rat(1,4)`; compare against the explicit constructor as baseline. Denominator positive, normalise gcd, bounded safe integers, explicit overflow/error and no implicit float-to-rational or rational-to-float. Lexing and formatting must preserve meaning of `a/b`, `1/4`, `0.25`, negative numbers and suffixes. If suffix complexity exceeds benefit, retain only `rat(n,d)`.
- **`value @ duration`** is a proposed single generic pure operation for *timed segments*, equivalent to `hold(value,duration)` yielding `{ value: T, duration: Rat }`. It never means timestamp, index, action scheduling, or renderer call; choose one meaning. Positive exact duration; sequential onset by prefix sum, windows and transforms explicit. Simultaneous tracks and absolute keyframes use separate explicit data functions (e.g. `keyframe(at,value)`). Reversal or rotation of segments has unambiguous rhythmic meaning; exact sums and onsets must agree across media. Compare against explicit hold calls before adopting the operator. No magic pitch number, rest underscore, tuning or implicit tempo. Pitch steps use explicit musical context, rests are explicit typed domain values. Avoid general parametric type additions just to express this; use existing instantiated closed record types or a bounded library builtin and demonstrate actual checker behavior. No new numeric runtime type by stealth.
- `|>` remains low precedence, first argument, left associative, single evaluation, typed statically named pure target. Spec separately defines line continuation; no indentation-dependent grammar. Preserve current callback ordering (`map_ctx(list,context,fn(item,context))`); context and pure operations cannot masquerade as action constructors.
- `?name` remains contextual typed hole. A typed-hole annotation is optional separately testable syntax, not required for basic usability. No bare `?` ternary/field access collision.
- Do not add `pat"..."` strings or nested mini-language now. Exact segments plus existing list/record literals and bounded transforms already express patterns and preserve typed diagnostics and patch locality.
- Existing `let` is local. Global example bindings must be placed inside handlers/functions or represented by bounded named functions; top-level constants need explicit separate bounded design as in packet. Do not pretend they already exist.
- S-expression form remains useful AST/IR research, not another official syntax; Pulse's single-character pipe, multiple meanings for colon/question mark, indentation-sensitive bodies and standalone anonymous closures are not currently justified.

### Illustrative cross-media idea (not executable until library/grammar exists)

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

The very same segment data can be rendered as relative pitches using explicit tuning, as turtle headings and distances, or as keyframe values; all tracks derive exact onsets from the same prefix sum. The media renderer chooses interpretation explicitly; a pitch and a geometric distance are not automatically interchangeable. A visual and musical artifact must come from a real Simon program through checked capabilities, not a front-end mock. This is a compact language for composing patterns, rather than a notation that pretends to be a universal sequencer.

### Decision gate

These proposals are **additive syntax experiments**, not instruction to destabilise SIMON-004 foundation. Antigravity should finish the existing foundation, then compare minimal separately implemented/lowered A+, expression-body/range, and timed-segment candidate against same oracle/harness, actual canonical formatter, parser node/fuel budgets and model repair results where access is authorised. Test unchanged division, record/update nesting, comments/string literals, negative literals, malformed delimiters, rational overflow, invalid duration, exact three thirds, range expansion, typed boundaries, local patch/roundtrip, no authority before run. Measure core-host bundle size separately; don't force all additions into the runtime if no genuine practical or AI gain. No paid API calls without authorisation. If no endpoint, report pending, and do not freeze syntax as empirically superior.

## Original Gemini response (Matthew supplied, unedited apart from line-ending transport)

# SIMON — The Syntax Challenge

Lucy, here is the push you asked for.

Right now, `A+` reads like **TypeScript with the sharp edges filed off**. It is safe, it maps cleanly to model priors, and it is utterly forgettable. If Simon is going to feel like *Simon*—something with the compositional soul of a Lisp, the footprint of MicroPython, and the immediate joy of Processing/Strudel—its syntax needs to stop apologizing for being a data-flow and pattern language.

Below are three genuinely distinct candidates with equivalent deterministic, bounded, capability-controlled semantics:

1. **Candidate 1: `A++` (Elixir-meets-Processing)** — Keeps braces/types familiar, drops boilerplate, introduces a dedicated pattern/clock notation and first-class pipeline ergonomics.
2. **Candidate 2: `S-Modern` (Racket-meets-Clojure)** — Minimal delimiters, uniform prefix composition, structural destructuring, zero precedence ambiguity.
3. **Candidate 3: `Pulse` (TidalCycles-meets-BQN/F#)** — A radical, expression-first, left-to-right data-and-time language where *patterns and rational clocks* are syntactic citizens rather than library structs.

---

## Candidate 1: `A++` (Refined A+ — "Elixir-meets-Processing")

**Core ideas borrowed:** Elixir's clean pipe and tagless feel, F#'s minimal type syntax, Strudel's concise pattern strings/literals, Lua's visual quietness.

* Single-line expression functions use `=` instead of `{}` (`fn square(x: num) = x * x`).
* Return types are inferred for pure helpers or written cleanly after `:` only when constraining a boundary.
* `pat"..."` or `#(...)` is a *checked* pattern literal (not a regex hack)—parsed at compile time into bounded lists of rational-time events `{ t, d, v }`.
* Record shorthand `{ state, actions }` and immutable update `{ ..s, count: n }` remain.

### 1. Hello world

```simon
on start() -> list<action> = [ui.text("hello", "Hello, Simon.")]

```

### 2. Mathematical function composition

```simon
fn square(x: num) = x * x
fn clamp01(x: num) = clamp(x, 0, 1)

let values = range(1, 10)
  |> map(square)
  |> map(fn(x) = x / 100) // or named helper: div100
  |> map(clamp01)

```

*(If keeping strict no-anonymous-closures: `fn norm(x: num) = clamp(x / 100, 0, 1)`.)*

### 3. Stateful interactive counter

```simon
type State = { count: num, limit: num }
type Click = { delta: num }

on click(s: State, e: Click) {
  let next = clamp(s.count + e.delta, 0, s.limit)
  let state = { ..s, count: next }
  { state, actions: [ui.text("count", num_to_text(next))] }
}

```

### 4. Turtle graphics generating a complex geometric pattern

```simon
fn step(t: Turtle, angle: num, len: num) =
  t |> forward(len) |> turn(angle)

fn rosette(steps: num, angle: num, len: num) =
  range(0, steps)
  |> fold(turtle.origin(), fn(t, i) = step(t, angle, len * (1 + 0.02 * i)))
  |> turtle.to_path()

```

### 5. Musical phrase with exact rhythm, transposition and inversion

```simon
// Rational time literals: 1/4, 3/8, etc. parsed into { n, d }
let motif = [
  note(60, 1/4), note(64, 1/4), note(67, 1/2), rest(1/4)
]

fn transform(p: list<Event>, semi: num, pivot: num) =
  p |> transpose(semi) |> invert_around(pivot) |> rotate(1)

let phrase = motif |> transform(7, 64)

```

### 6. One mathematical pattern producing synchronised music, graphics and animation

```simon
let pulse = euclid(5, 8) // [1,0,1,1,0,1,0,1]

fn build(p: list<num>, step: num) {
  let t      = { n: step, d: 8 }
  let active = at_or(p, step, 0) == 1
  let audio  = if active { [music.note(60 + step * 2, t, 1/8)] } else { [] }
  let gfx    = [gfx.circle(cos(step * tau / 8) * 80, sin(step * tau / 8) * 80, if active { 14 } else { 4 })]
  let anim   = [anim.key(t, "scale", if active { 1.4 } else { 0.8 })]
  { audio, gfx, anim }
}

on frame(s: State) =
  range(0, 8) |> map_ctx(pulse, build) |> merge_tracks()

```

### 7. Structured data transformation

```simon
type Item = { name: text, price: num, active: bool }

fn active_total(items: list<Item>) =
  items
  |> filter(is_active)
  |> map(get_price)
  |> fold(0, add)

```

### 8. Incomplete program with a typed hole

```simon
fn safe_ratio(a: num, b: num) -> num =
  if b == 0 {
    ?fallback: num
  } else {
    a / b
  }

```

---

## Candidate 2: `S-Modern` (Racket-meets-Clojure — "Ultra-Modern Lisp")

**Core ideas borrowed:** Clojure's minimal-delimiter collections (`[]`, `{}`), threading macro (`->`), Racket's clean `define` and zero-precedence AST uniformity.

* No semicolons, no operator precedence tables to memorize, no brace-vs-paren confusion.
* Every AST node is literally its own surface form—`inspect`, `patchNode`, and `exportGbnf` become dramatically smaller and simpler.
* Types attach lightly with `:` where needed at boundaries; internal lets are inferred.

### 1. Hello world

```lisp
(on start [] -> (list action)
  [(ui.text "hello" "Hello, Simon.")])

```

### 2. Mathematical function composition

```lisp
(fn square [x:num] -> num (* x x))

(let values
  (-> (range 1 10)
      (map square)))

```

### 3. Stateful interactive counter

```lisp
(type State {count:num limit:num})
(type Click {delta:num})

(on click [s:State e:Click] -> {state:State actions:(list action)}
  (let [next  (clamp (+ s.count e.delta) 0 s.limit)
        state (with s count next)]
    {state actions [(ui.text "count" (num_to_text next))]}))

```

### 4. Turtle graphics generating a complex geometric pattern

```lisp
(fn rosette [steps:num angle:num len:num] -> Path
  (-> (range 0 steps)
      (fold (turtle.origin)
            (fn [t i] (-> t (forward (* len (+ 1 (* 0.02 i)))) (turn angle))))
      (turtle.to_path)))

```

### 5. Musical phrase with exact rhythm, transposition and inversion

```lisp
(let motif [(note 60 1/4) (note 64 1/4) (note 67 1/2) (rest 1/4)])

(fn transform [p:(list Event) semi:num pivot:num] -> (list Event)
  (-> p (transpose semi) (invert_around pivot) (rotate 1)))

(let phrase (transform motif 7 64))

```

### 6. One mathematical pattern producing synchronised music, graphics and animation

```lisp
(let pulse (euclid 5 8))

(fn step-out [p:(list num) i:num]
  (let [t      (rat i 8)
        on?    (== (at_or p i 0) 1)
        angle  (* i (/ tau 8))]
    {audio (if on? [(music.note (+ 60 (* i 2)) t 1/8)] [])
     gfx   [(gfx.circle (* (cos angle) 80) (* (sin angle) 80) (if on? 14 4))]
     anim  [(anim.key t "scale" (if on? 1.4 0.8))]}))

(on frame [s:State]
  (-> (range 0 8)
      (map_ctx pulse step-out)
      (merge_tracks)))

```

### 7. Structured data transformation

```lisp
(type Item {name:text price:num active:bool})

(fn active-total [items:(list Item)] -> num
  (-> items
      (filter is_active)
      (map get_price)
      (fold 0 add)))

```

### 8. Incomplete program with a typed hole

```lisp
(fn safe-ratio [a:num b:num] -> num
  (if (== b 0)
    (?hole num)
    (/ a b)))

```

---

## Candidate 3: `Pulse` (Radical — "TidalCycles meets BQN meets F#")

**Core ideas borrowed:** BQN/K's left-to-right uniform flow, TidalCycles' first-class rational-time pattern notation, F#'s terse pipeline clarity, minus APL's unreadable Unicode glyphs (strictly ASCII!).

Key syntactic inventions:

* **`::` defines** (`square :: x -> x * x`).
* **`|` pipes** (single character, since `||` becomes `or`).
* **`@` attaches exact time or index** (`60@1/4`, `scale@3/8=1.4`).
* **`~` marks a pattern/sequence expression** (`~euclid(5,8)`), and **`:` is immutable record update** (`s: { count = next }`).
* **Handlers start with `when`** (`when click(s, e) => ...`).

### 1. Hello world

```pulse
when start() => [ui.text("hello", "Hello, Simon.")]

```

### 2. Mathematical function composition

```pulse
square :: x:num -> x * x
values :: 1..10 | map square

```

### 3. Stateful interactive counter

```pulse
State :: { count:num, limit:num }
Click :: { delta:num }

when click(s:State, e:Click) =>
  next = clamp(s.count + e.delta, 0, s.limit)
  { state = s: { count = next }, actions = [ui.text("count", text(next))] }

```

### 4. Turtle graphics generating a complex geometric pattern

```pulse
rosette :: (steps:num, angle:num, len:num) ->
  0..steps
  | fold(turtle.origin, (t, i) -> t | forward(len * (1 + 0.02 * i)) | turn(angle))
  | turtle.to_path

```

### 5. Musical phrase with exact rhythm, transposition and inversion

```pulse
motif  :: [60@1/4, 64@1/4, 67@1/2, _@1/4]
phrase :: motif | transpose(7) | invert(64) | rot(1)

```

### 6. One mathematical pattern producing synchronised music, graphics and animation

```pulse
pulse :: euclid(5, 8)

step_out :: (p, i) ->
  t   = i/8
  hit = p[i]?0 == 1
  ang = i * tau / 8
  {
    audio = hit ? [music.note(60 + i * 2)@t/8] : [],
    gfx   = [gfx.circle(cos(ang) * 80, sin(ang) * 80, hit ? 14 : 4)],
    anim  = [anim.key("scale", hit ? 1.4 : 0.8)@t]
  }

when frame(s:State) => 0..7 | map_ctx(pulse, step_out) | merge_tracks

```

### 7. Structured data transformation

```pulse
Item :: { name:text, price:num, active:bool }

active_total :: items:list<Item> ->
  items | filter(.active) | map(.price) | fold(0, +)

```

### 8. Incomplete program with a typed hole

```pulse
safe_ratio :: (a:num, b:num) -> num =>
  b == 0 ? ?num : a / b

```

---

## Honest Evaluation

*Note: Scores below are **design hypotheses (1–10)** based on parser theory, language ergonomics, and known LLM tokenization/training priors—not measured benchmark results from your SIMON-003 harness.*

| Criterion | `A++` | `S-Modern` | `Pulse` | Why |
| --- | --- | --- | --- | --- |
| **Human readability** | **9** | 7 | 8 | `A++` reads immediately to any JS/Python/Rust dev; `Pulse` is gorgeous once learned, especially for music/time. |
| **AI generation & repair** | **9** | 8 | 6 | Current models have overwhelming prior on braces/calls/` |
| **Semantic density** | 7 | 8 | **9** | `Pulse` expresses time, ranges, updates, and projections in far fewer tokens. |
| **Parser & interpreter complexity** | 7 | **10** | 5 | `S-Modern` needs no operator precedence table; `Pulse` adds context-sensitive `@` and `:` rules. |
| **Mathematical expressiveness** | 7 | 8 | **9** | `1..10`, `60@1/4`, rational literals, and clean ` |
| **Ambiguity** | 8 | **10** | 6 | Parenthesized prefix form in `S-Modern` is essentially unambiguous; `:` and ` |
| **Learnability** | **9** | 7 | 7 | `A++` has the gentlest ramp; `S-Modern` rewards 30 minutes of study; `Pulse` shines for creative coders. |
| **Long-term maintainability** | **9** | 8 | 7 | Explicit names and fewer sigils age better in large multi-author repos. |
| **Distinctive language identity** | 6 | 7 | **10** | `A++` still hints at TypeScript; `S-Modern` hints at Clojure; **`Pulse` feels unmistakably like Simon.** |

---

## My Proposed Hybrid: **Simon-P** (`A++` skeleton + `S-Modern` discipline + `Pulse` vocabulary)

If you want a language that is **unmistakably Simon** *without* throwing away AI first-pass accuracy or blowing up the 20 KB core-host budget, steal the single best idea from each:

1. **From `A++`**: Keep ordinary calls, explicit boundary types, `let`, braces for multi-line blocks, and `fn name(x: num) = expr` for one-line pure functions.
2. **From `S-Modern`**: Keep **uniform, unambiguous AST nodes**, structural `with` / `{ ..s, field: val }` updates, and simple parenthesized holes (`?hole` / `?fallback: num`) so `inspect`, `patchNode`, and `exportGbnf` stay rock-solid.
3. **From `Pulse`**: Adopt **exact rational time literals (`1/4`, `3/8`)**, **half-open range literals (`0..8`)**, and **`@` event attachment (`60@1/4`, `scale@3/8`)** as first-class surface syntax that lowers directly to your `{ n, d }` exact-time record.

What that looks like in practice:

```simon
// Pure mathematical helper (one-liner, no brace noise)
fn square(x: num) = x * x

// Exact pattern & shared clock driving music, graphics, animation
let motif = [60@1/4, 64@1/4, 67@1/2, _@1/4]
let pulse = euclid(5, 8)

on frame(s: State) -> Result {
  let shifted = motif |> transpose(7) |> invert_around(64)
  let tracks  = 0..8 |> map_ctx(pulse, build_step) |> merge_tracks()
  { state: { ..s, tick: s.tick + 1 }, actions: tracks }
}

```

### Why this hybrid hits the sweet spot

* **Still easy for small models** (ordinary `fn`, `let`, `on`, `|>`, `{ ..s, k: v }`, no weird sigil soup).
* **Still tiny to parse** (rational literals `a/b`, ranges `a..b`, and `@` attachment are small, local parser additions that lower to the *exact* same core IR).
* **Actually feels like Simon**: the moment someone sees `60@1/4`, `0..8 |> map_ctx(...)`, and `euclid(5, 8)` in the same 6-line block, they immediately know this isn't TypeScript on a diet—it's a small, exact, creative instrument.

---

*Note: Before freezing any of `A++`, `S-Modern`, or `Simon-P`, test them head-to-head on your SIMON-003 11-task harness for first-pass correctness and repair rounds—character count alone is a false proxy for AI programmability.*