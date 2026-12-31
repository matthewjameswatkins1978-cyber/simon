# The SIMON Book

## Programming, computation and the art of making things

First edition · 31 December 2026  
Experimental 0.2 development snapshot · base revision `2b343b4`  
SIMON — Symbolic Instrument for Mathematics, Orchestration and Notation

An independent open-source project by Matthew Watkins, developed in collaboration with AI.

---

### About this book

A computer can repeat an instruction a million times without getting bored. That
isn't particularly interesting. What is interesting is that a carefully chosen rule,
repeated a million times, can produce something that neither its author nor the
machine could have anticipated in detail.

Programming is the business of expressing such rules. Computation is what happens
when they are applied. In this book we will use SIMON to explore both. We will
think in numbers, pictures, time, patterns, transformations and systems with memory.

SIMON is a typed, deterministic, embeddable language inspired by Lisp, Lua and
creative computing. It is not itself a synthesiser, a drawing application, or an
AI model. Those are things one can build around the language. Its core evaluates
values and proposes actions. A host application decides which actions may happen.

This edition covers the language as implemented at the revision above, the standard
library, the terminal/browser REPLs and an orientation to the optional creative
frameworks. It is a learning book and core reference, not a promise that every
experimental host or hardware interface is production-ready. Exact callable
signatures, limits and host capabilities are always available from the active
catalogue and source. No knowledge of another programming language is assumed.

- New to programming? Read Chapters 1–9 in order and do the little experiments.
- Already a programmer? Skim Chapters 2–8, then read 9–14 about SIMON's distinctive architecture.
- Here to draw or make interactive art? Begin with [First Steps](QUICK-START.md),
  then Chapters 9–12.
- Implementing a host or writing with an AI? Read Chapters 13–16 and the appendices.

### Contents

**Part I — Thinking in values**

1. [Your workshop](#1-your-workshop)
2. [Values, expressions and representations](#2-values-expressions-and-representations)
3. [Names, functions and decisions](#3-names-functions-and-decisions)
4. [Collections and the art of repetition](#4-collections-and-the-art-of-repetition)
5. [Records and modelling things](#5-records-and-modelling-things)
6. [Types, alternatives and failure](#6-types-alternatives-and-failure)
7. [Composition and algorithms](#7-composition-and-algorithms)
8. [Numbers, time, chance and measurement](#8-numbers-time-chance-and-measurement)

**Part II — A computational studio**

9. [Drawing from rules](#9-drawing-from-rules)
10. [Patterns and time](#10-patterns-and-time)
11. [Events, state and simulations](#11-events-state-and-simulations)
12. [The four Baby frameworks](#12-the-four-baby-frameworks)

**Part III — Building reliable systems**

13. [Programs, modules and libraries](#13-programs-modules-and-libraries)
14. [Planning, authority and the host](#14-planning-authority-and-the-host)
15. [Debugging, testing and cost](#15-debugging-testing-and-cost)
16. [Working with AI and publishing a piece](#16-working-with-ai-and-publishing-a-piece)

**Reference**

- [Appendix A — Operators and core vocabulary](#appendix-a--operators-and-core-vocabulary)
- [Appendix B — Standard libraries and discovery](#appendix-b--standard-libraries-and-discovery)
- [Appendix C — Formal grammar](#appendix-c--formal-grammar)
- [Appendix D — Glossary and exercise answers](#appendix-d--glossary-and-exercise-answers)

---

## 1. Your workshop

The shortest distance between a thought and a result is an interactive prompt.
Open [repl.html](../../exhibit/repl.html) from GitHub (Download raw file) in desktop
Chrome or Edge. It works locally without an AI service. The browser offers a source
editor, a prompt, examples, visual previews and export. Existing examples may
supply definitions; for self-contained editor sketches replace the source and Run.

Alternatively, obtain a checkout with Git and Node.js 22 or later:

```sh
git clone https://github.com/matthewjameswatkins1978-cyber/simon.git
cd simon
npm ci
npm run build
node dist/src/cli.js repl
```

The terminal prompt is a REPL: it reads your expression, evaluates it, prints the
result, then loops. Its default profile includes the reference capabilities and
standard libraries, but it is not a graphical renderer. `--no-std` disables optional
standard libraries. The browser's console profile has its own capabilities.

Try:

<!-- verify: repl -->
```simon
6 * 7
:type 6 * 7
:help map
```

The first is 42, the second is `num`, the third describes a function. Lines
beginning with a colon are REPL commands, not SIMON expressions. A REPL is a
laboratory; a standalone `.simon` source file instead contains declarations.
The source file is like a recipe book. An event selects a recipe; the host supplies
the ingredients.

**Reading conventions.** Fenced SIMON snippets labelled as prompt examples can
be entered in order within one fresh session; each marked block is self-contained
unless noted. Terminal multiline definitions can be entered with unmatched braces
open. For larger browser examples, use the editor, then Ctrl/Cmd+Enter. The
editor allows declarations followed by a blank line and a final unindented
expression. Shell commands are for the operating-system terminal, not the SIMON
prompt. JSON payloads are not SIMON code.

**Installation trouble.** Run `node --version` and ensure it is 22 or later.
Run the commands from the repository root. If the browser can't load a page,
use the downloaded standalone HTML, not a GitHub source listing. If an operation
is unknown, check the active profile with `:find` rather than assuming the
installation is broken. See [the live REPL guide](../LIVE-REPL.md).

## 2. Values, expressions and representations

An expression says how to obtain a value. A number alone is an expression;
adding two numbers is another. Evaluation is the process of reducing an
expression to its result.

<!-- verify: repl -->
```simon
12 + 5 * 2
(12 + 5) * 2
10 / 4
17 % 5
3 < 7
"hello" ++ " Simon"
```

We get 22, 34, 2.5, 2, true and the text "hello Simon". Parentheses make grouping
explicit. The remainder operator is especially useful for repeating patterns.

A computer works with representations. A position on a printed page might be
two numbers. A colour might be text containing a hexadecimal RGB specification.
A musical event might be a record. The numbers are not the page, nor the colour,
nor a sound; they describe information a renderer can use.

### What SIMON knows about values

| Type | Example | What it represents |
|---|---|---|
| `num` | `3.5` | Finite double-precision floating-point number |
| `bool` | `true` | A logical truth value |
| `text` | `"blue"` | Immutable text |
| `unit` | `()` | One possible value, no meaningful payload |
| `list<num>` | `[1,2,3]` | Ordered homogeneous collection |
| Record | `{x: 10, y: 20}` | Named fields |
| `Option<num>` | `Some(5)` in type context | A possible value or absence |
| `Outcome<num>` | `Ok(5)` in type context | A result or an explained failure |
| `action` | `turtle.forward(20)` | A proposed host request |

An exact rational is represented by a normalised record of two numbers, not a
second general-purpose numeric primitive. User-defined variants extend the ways
we can represent alternatives.

<!-- verify: repl -->
```simon
:type [1, 2, 3]
:type {x: 2, y: 4}
num_to_text(42)
bool_to_text(3 < 5)
str_len("Simon")
```

SIMON checks compatible types before evaluating. It will not pretend that the
text "42" is a number or that a non-zero number is true. There is no implicit
truthiness. It is normal for a program to reject an ambiguous request.

**Try it:** What should `3 == 3` return? What about `"3" == 3`? The second is
not false; it is a type mismatch. The language asks you to resolve the distinction.

**Representation matters.** A `num` cannot exactly represent all integers or
decimal fractions. Treat text length as UTF-16 units, not necessarily displayed
characters. A valid text literal is double quoted and supports escapes such as
`\n`, `\t`, `\"` and Unicode escapes. Comments begin with `//` and last to
the end of the line.

## 3. Names, functions and decisions

A name allows us to talk about a value again. In a REPL, these two definitions
are available to subsequent expressions:

<!-- verify: repl -->
```simon
let base = 12
let height = 8
base * height / 2
```

48, the area of a triangle. A binding does not mutate; you can create a different
binding or edit a REPL definition instead.

A function abstracts a calculation. Rather than writing a separate expression
for every triangle:

<!-- verify: repl -->
```simon
fn triangle_area(b: num, h: num) -> num = b * h / 2
triangle_area(12, 8)
triangle_area(h: 8, b: 12)
```

Both calls return 48. The arguments may be named using the parameter names.
Positional arguments must precede named arguments. A signature specifies the
inputs and the result; it doesn't say what the function does internally.

More involved calculations may use a block. A block has zero or more local
`let` bindings followed by its result expression. There is no `return`
statement needed.

<!-- verify: repl -->
```simon
fn to_percent(x: num, lo: num = 0, hi: num = 100) -> num {
  let bounded = clamp(x, lo, hi)
  (bounded - lo) / (hi - lo) * 100
}
to_percent(25)
to_percent(15, lo: 10, hi: 20)
```

25 and 50. The default arguments must follow required parameters and must be
pure; they cannot refer to earlier parameters. Equal bounds would cause division
by zero: Chapter 6 shows how to make a recoverable failure explicit.

### Decision-making

<!-- verify: repl -->
```simon
fn label(x: num) -> text {
  if x < 0 { "below" } else {
    if x == 0 { "at" } else { "above" }
  }
}
label(-2)
label(0)
label(5)
false && (1 / 0 > 2)
```

The answers are below, at, above and false. An `if` chooses exactly one
branch and produces a value. Both branches must have compatible types.
`&&` and `||` short-circuit: they only evaluate the right-hand side if needed.

A parameter or local binding belongs to its scope. A named function cannot
capture a REPL top-level `let` as a closure. Pass the value in as an argument.
In a standalone kernel program top-level declarations are functions, types,
imports and handlers, not globally mutable variables.

**Exercise:** write a function that returns a number between 0 and 100, no matter
what number it receives. Then make the upper bound a named argument with a
default. Try negative numbers and boundary values, not just a convenient 50.

## 4. Collections and the art of repetition

A list is a run of values of the same type. Position zero is the first position.
The last position of a nonempty list is one less than its length.

<!-- verify: repl -->
```simon
let swatches = ["ivory", "blue", "rust"]
len(swatches)
at(swatches, 0)
at_or(swatches, 7, "charcoal")
gather(swatches, [2,0,2,1])
slice(swatches, 1, 3)
```

Length 3; ivory; charcoal; rust, ivory, rust, blue; then blue and rust.
`at` fails on an invalid index; `at_or` supplies a fallback and `at_opt` models
absence. Use a valid integer index.

A range is a half-open sequence of integers: `0..5` contains 0 to 4.
Unlike a conventional loop, it is a value you can inspect and pass on.

<!-- verify: repl -->
```simon
fn squared(x: num) -> num = x * x
fn odd(x: num) -> bool = x % 2 != 0
fn plus(a: num, b: num) -> num = a + b
map(0..6, squared)
filter(0..6, odd)
fold([2,3,4], 0, plus)
scan([2,3,4], 0, plus)
```

- Map produces [0,1,4,9,16,25].
- Filter produces [1,3,5].
- Fold produces 9.
- Scan produces [0,2,5,9], the initial value and every intermediate accumulation.

Think of a fold as keeping a running total without a mutable box. The
accumulator is handed to the next call as an ordinary value. Start with zero
for addition; start with one for multiplication. Different initial values
mean different algorithms.

### Explicit context, not hidden capture

<!-- verify: repl -->
```simon
fn scale_by(x: num, factor: num) -> num = x * factor
map_ctx([1,2,3], 10, scale_by)
fn above(x: num, threshold: num) -> bool = x > threshold
filter_ctx([1,2,3,4], 2, above)
```

These produce [10,20,30] and [3,4]. The context can itself be a record containing
many parameters. It is deliberately explicit: in a computational artwork,
these might be the controls the artist wishes to adjust.

There are no unbounded loops or recursion in the kernel. Repetition is
expressed by bounded combinators such as `map`, `fold`, `repeat` and `scan`.
This gives the checker and evaluator a chance to control the amount of work.

**Exercise:** create the first ten multiples of three using a range and map.
Select only even results. Sum the selection. Check without a computer:
the selected values should be 0, 6, 12, 18, 24.

## 5. Records and modelling things

Numbers alone don't tell us what they mean. A record gives the parts names.
A type alias gives a recurring shape a name.

<!-- verify: repl -->
```simon
type Point = { x: num, y: num }
fn shift(p: Point, dx: num, dy: num) -> Point {
  { x: p.x + dx, y: p.y + dy }
}
shift({x: 10, y: 20}, 5, -3)
```

The result is {x:15, y:17}. The alias `Point` is transparent: it describes
a record shape, not a new nominal unit of measurement.

A closed record has a fixed set of fields. You can make a changed copy but
cannot insert an arbitrary new field into it.

<!-- verify: repl -->
```simon
type Mark = { x: num, y: num, ink: text }
fn recolour(m: Mark, ink: text) -> Mark = { ..m, ink }
recolour({x: 5, y: 9, ink: "blue"}, "rust")
fn distance2(p: {x: num, y: num}) -> num {
  let {x, y} = p
  x * x + y * y
}
distance2({x: 3, y: 4})
```

The first yields the same position with rust ink. The shorthand `{x, y}`
means `{x: x, y: y}` when constructing a record; in a destructuring `let`,
it binds the field values to local names. The second answer is 25, the
squared distance from the origin. We could use `sqrt` to get 5, but sometimes
we only need to compare distances, so avoiding square roots is useful.

Lists of records let us represent a page of marks, a table of measurements or
a collection of event descriptions. When designing a data type, ask what
distinctions the algorithm actually needs. A record with eighteen unused
fields is not more sophisticated than one with three useful fields.

## 6. Types, alternatives and failure

Some information comes in alternatives rather than combinations. An ink
instruction might mark the page or leave it untouched. We could use a text
field such as "skip", but a variant states the possible forms directly.

<!-- verify: repl -->
```simon
type MarkState = | Skip | Dot { radius: num }
fn mark_area(m: MarkState) -> num {
  match m {
    Skip => 0,
    Dot { radius } => 3.14159 * radius * radius
  }
}
mark_area(Skip)
mark_area(Dot {radius: 2})
```

0 and approximately 12.56636. The `match` checks a variant's tag and can
extract its fields. All possible cases must be covered; a redundant arm can
also be rejected. Match works with booleans, numeric and text literals,
wildcards and record patterns as well. A scrutinee is evaluated once.

Why not just return zero for "not found"? Because zero might be a legitimate
measurement. `Option<T>` distinguishes absence and presence.

<!-- verify: repl -->
```simon
fn choose(xs: list<num>, i: num) -> Option<num> = at_opt(xs, i)
fn display_choice(v: Option<num>) -> text {
  match v {
    Some(x) => num_to_text(x),
    None => "no item"
  }
}
display_choice(choose([10,20], 1))
display_choice(choose([10,20], 7))
```

The answers are the text "20" and "no item". The type of `None` alone would
be ambiguous. Context from a signature or expected type resolves it.

`Outcome<T>` adds a reason for failure. Rather than invent a magic number,
we return `Err(message)`.

<!-- verify: repl -->
```simon
fn checked_div(a: num, b: num) -> Outcome<num> {
  if b == 0 { Err("zero divisor") } else { Ok(a / b) }
}
fn report(v: Outcome<num>) -> text {
  match v {
    Ok(x) => num_to_text(x),
    Err(message) => message
  }
}
report(checked_div(12, 4))
report(checked_div(12, 0))
```

"3" and "zero divisor". This anticipates an ordinary domain error; it isn't a
general exception catcher for resource exhaustion or floating-point overflow.

### Combining fallible calculations

<!-- verify: repl -->
```simon
fn twice(x: num) -> num = x * 2
at_opt([7,8], 1) |> map(twice) |> unwrap_or(0)
at_opt([7,8], 9) |> map(twice) |> unwrap_or(0)
```

16 and 0. On a missing item map skips its callback. `and_then` chains
functions returning the same kind of variant. `ok_or` converts absence to
`Err`; `map_err` transforms an error message. `unwrap_or` evaluates the
fallback eagerly; `unwrap_or_else` invokes a named callback only when
needed. `or_else` recovers to another variant instead of unwrapping it.
Use a fallback only when it means something sensible.

Try omitting the `Err` arm from report. Notice how the checker tells you
that your model of the world is incomplete.

## 7. Composition and algorithms

An algorithm is a procedure for solving a class of problems. It isn't necessarily
complicated. Consider selecting the shortest of several lengths by hand: begin
with the first, compare it with the next, remember the smaller, repeat.

<!-- verify: repl -->
```simon
fn lower(a: num, b: num) -> num = min(a, b)
fold([9, 3, 7, 5], 9, lower)
```

3. This fold starts with the first known length. Starting with zero would
produce a wrong answer for every list of strictly positive lengths. The
empty-list case needs a policy, perhaps an Option. This is the difference
between a plausible procedure and a correct algorithm.

### A miniature data-processing machine

<!-- verify: repl -->
```simon
type Sample = { value: num, active: bool }
fn usable(s: Sample) -> bool = s.active
fn reading(s: Sample) -> num = s.value
fn sum(a: num, b: num) -> num = a + b
let readings = [{value: 12, active: true}, {value: 99, active: false}, {value: 8, active: true}]
readings |> filter(usable) |> map(reading) |> fold(0, sum)
```

20. There are three identifiable stages: selection, projection and aggregation.
Pipelines evaluate their left operand once and pass it into the first parameter.
They may target named functions, native module functions or pure library calls;
not host capability constructors.

Imagine there are one thousand readings. Map and filter each visit the
collection once, before accounting for the work of their callbacks. We call
this linear work, often expressed as O(n). If a callback maps over all n
items for every item in an outer map of size n, the work is roughly O(n²).
Ten items mean a hundred pair operations; a thousand mean a million. More
powerful hardware does not change the growth rate.

Avoid repeated reconstruction of large lists inside folds when you only need a
number. A short source expression can still be expensive. SIMON meters work
rather than assuming a short program is cheap.

**Exercise:** modify the readings calculation to obtain an average. What
should happen if every item is inactive? Do not divide by zero.

## 8. Numbers, time, chance and measurement

Computers cannot store arbitrary real numbers. SIMON's `num` uses finite
IEEE-754 double-precision values. For example:

<!-- verify: repl -->
```simon
0.1 + 0.2
0.1 + 0.2 == 0.3
abs((0.1 + 0.2) - 0.3) < 0.000001
round(2.5)
round(-2.5)
```

Expect approximately 0.30000000000000004, false, true, 3 and -2. Rounding
halves moves toward positive infinity. Finite values only: division by zero,
invalid square roots and overflow are errors. Negative zero is normalised.

Do not compare computed floating values for exact equality when approximate
agreement is what you mean. Pick a tolerance that reflects the measurement,
not a universal magic epsilon.

### Exact fractions

<!-- verify: repl -->
```simon
2/4r
rat(-1, 4)
time.add(1/3r, 2/3r)
time.mul(3/4r, 2/3r)
```

The canonical answers are 1/2, -1/4, 1/1 and 1/2, each represented by a
record with numerator `n` and positive denominator `d`. The literal
`1/4r` is contiguous, whereas `1/4` is ordinary division. Exact
rational operations use safe-integer components and reject overflow.
A negative rational is written with `rat(-1, 4)`, not `-1/4r`.

Think about a clock with a tick every third of a beat. Adding three exact
thirds gives exactly one beat without floating error. That is particularly
helpful when scheduling events across multiple timelines. A beat is not
a second: at 120 beats per minute one beat is half a second. Units are
conventions of each callable; transparent aliases do not enforce units.

### Reproducible chance

<!-- verify: repl -->
```simon
rand.permutation(17, 6)
rand.permutation(17, 6)
rand.weighted(17, [8,4,0,1])
rand.hash(17, 3)
rand.noise(17, 3.25)
```

The first two produce the same indices [1,3,5,2,0,4]. Weighted selection
returns an index and the next seed; an item with zero weight cannot be
chosen. Hash associates a reproducible value with an integer coordinate.
Noise interpolates between such values. A sequence may advance the explicit
seed using `rand.next` rather than consulting hidden global state.

A seed is not a secret and these tools are not cryptographic random generators.
For creative work they are useful precisely because their output can be
reproduced given the same inputs and implementation.

**Exercise:** use `gather` and two different permutations to reorder six
labels. Keep the seed and library version with any result you want to reproduce.

---

## 9. Drawing from rules

We are going to make geometry out of data, rather than pretend a computer is
holding a pen. This is still a drawing, but the picture has a recipe.

### A scene as a value

<!-- verify: repl -->
```simon
scene.empty("#f3eee4") |> scene.add(scene.circle(160,110,40,"#31549a","none"))
```

In the browser this can be presented graphically. The terminal reports a
structured scene record. The scene and its elements are immutable; adding
an element builds a new scene. Inspecting a scene is independent of displaying it.

A coordinate system establishes an origin and two axes. In the browser drawing
examples, x grows to the right and y down the screen. A centre plus a radius
specifies a circle. A stroke width is a separate attribute from geometry.
We can generate a series of points along an arc using trigonometry.

<!-- verify: repl -->
```simon
fn point_on_ring(i: num, n: num) -> {x: num, y: num} {
  let a = 2 * math.pi() * i / n
  {x: round(160 + 80 * cos(a)), y: round(110 + 80 * sin(a))}
}
map_ctx(0..4, 4, point_on_ring)
```

The result is four points, approximately (240,110), (160,190), (80,110),
(160,30). Angles in `sin` and `cos` are radians; a full turn is 2π.
Sampling at different values of n is how a smooth mathematical idea becomes
a discrete image. Empty ranges avoid the callback, but don't call
`point_on_ring` directly with n = 0.

### A procedural plate

Use the full browser editor, with the console profile. The blank line separates
definitions from the final expression. In the terminal use the previous
scene exercise instead.

<!-- verify: console -->
```simon
fn press_mark(i: num, seed: num) -> action {
  let x = 25 + 9 * i
  let y = 40 + 85 * rand.hash(seed, i)
  console.draw_line(x, 24, 280 - x / 3, y + 60, "#31549a")
}

map_ctx(0..24, 17, press_mark)
```

![Twenty-four seeded blue marks converge and scatter on ivory paper](press-marks.svg)

*Static rendering of the actual planned coordinates at seed 17. The browser preview may use a different background.*

Twenty-four independent marks form an interference-like plate. The random
component is indexed and repeatable. There is a systematic part (position)
and a variable part (height). Try 71 as the seed. Then vary spacing or colour.
Designing a good generator often means controlling *which* things vary, not
making everything random. Export a clean SVG once you obtain a useful result.

These are proposed console drawing actions, unlike the pure `scene.*`
constructors. The browser host renders admitted actions. The console limits
the number of marks it retains; it is not an unlimited plotter.

### Drawing in a standalone program

Save the following as `ring.simon` in the repository root. This uses the
**reference** turtle capability, not the browser console.

<!-- verify: program {"event":"draw","payload":{"sides":4},"state":null,"actions":10} -->
```simon
fn edge(i: num, sides: num) -> list<action> {
  [turtle.forward(50), turtle.turn(360 / sides)]
}

on draw(e: { sides: num }) -> list<action> {
  let n = floor(clamp(e.sides, 3, 24))
  let moves = map_ctx(0..n, n, edge) |> flatten()
  concat([turtle.pen(true), turtle.color("ink")], moves)
}
```

```sh
node dist/src/cli.js check ring.simon
node dist/src/cli.js plan ring.simon --event draw --payload '{"sides":4}'
```

PowerShell users can put JSON arguments into a file and use their shell's
quoting rules or run these commands in WSL; the above uses POSIX-style
single quotes. The plan proposes ten actions: two setup actions and four
forward/turn pairs. `plan` does not open a drawing window. A compatible
turtle host must execute them. For a five-sided polygon the exterior turn
is 72 degrees, not 72 radians. `flatten` removes the inner lists so the result
is a single ordered action list.

**Studio exercise:** Make a five-sided shape. Try a sequence with alternating
lengths instead of fixed 50. Decide how to make its repeated form recognisable.

## 10. Patterns and time

A pattern is an arrangement of values. Rhythm is one particular kind of
pattern in time. The same rules can drive a picture or a mathematical
simulation. We can begin with abstract slots and flags, without making any sound.

<!-- verify: repl -->
```simon
euclid(3, 8)
repeat(4, "mark")
cycle(["A","B"], 7)
rotate([0,1,2,3], 1)
"hold this" @ 1/2r
```

The Euclidean rhythm has three true positions and five false ones. Repeat copies
one value; cycle extends a nonempty pattern to the requested length. Rotate
reorders a list cyclically. The last expression is shorthand for
`hold("hold this", 1/2r)`. It describes a value lasting half a beat. It does
not sleep for that duration.

<!-- verify: repl -->
```simon
fn stripe(active: bool) -> text = if active { "ink" } else { "paper" }
euclid(3,8) |> map(stripe)
```

This map interprets a boolean pattern as a row of colour names. Replace the
interpretation and the same source pattern can become a row of marks, an LED
sequence or event data. This is the benefit of keeping pattern separate from
the medium that presents it.

### From beats to a timeline

At 100 BPM, one beat lasts 60/100 seconds. Eight half-beats last 2.4 seconds.
Keep the structural placement in exact beats; convert to wall-clock seconds
at the boundary to a real-time host. This separates the score (what should
happen) from the transport (when a device should perform it).

`std.pattern` supplies Euclidean composition, event shifts and arrangements.
`std.music` supplies tunings and pitch relationships. `Baby Sound` adds
optional audio and musical tooling; see Chapter 12. A host catalogue tells
you which calls are pure and which propose device actions.

**Exercise:** make a 5-in-13 sequence and convert true and false to two
different marks. Cycle the source and the colour sequence at different lengths.
What is the smallest number of slots after which both cycles repeat? This is
a least-common-multiple problem disguised as an artistic technique.

## 11. Events, state and simulations

A list of results describes something. A system with state also remembers
something. SIMON makes the memory explicit: an event handler receives old
state and an event, calculates new state and returns proposed actions.

Imagine a counter, limited to 0–100. It receives a request to move by some
amount. The new count depends on the old count.

Save as `counter.simon`.

<!-- verify: program {"event":"step","payload":{"delta":25},"state":{"count":90},"next":{"count":100},"actions":0} -->
```simon
type State = { count: num }
type Change = { delta: num }

on step(s: State, e: Change) -> { state: State, actions: list<action> } {
  let count = clamp(s.count + e.delta, 0, 100)
  { state: { ..s, count }, actions: [] }
}
```

```sh
node dist/src/cli.js plan counter.simon --event step --payload '{"delta":25}' --state '{"count":90}'
```

The next state is {count:100}. There is no drawing or device operation.
If you plan again with the identical inputs, you get the same transition.
If you want to continue the system, the host supplies the new state to
the next event. It isn't a global variable inside the program.

| Current count | Event delta | Next count |
|---:|---:|---:|
| 90 | 25 | 100 |
| 100 | -12 | 88 |
| 88 | -100 | 0 |

A host can use a stateless handler, an event-only transition or a
state-and-event transition. Their supported signatures are:

```text
on event() -> list<action>
on event(e: E) -> list<action>
on event(e: E) -> { state: S, actions: list<action> }
on event(s: S, e: E) -> { state: S, actions: list<action> }
```

The first two preserve incoming state; the latter two propose new state.
Handlers cannot have default parameters. State and event payloads cannot
contain actions. Host-provided types must agree with the signature.

### Simulating a moving thing

A very simple model of an object moving along a line uses position and
velocity. At each tick we add the velocity times elapsed time. A fold
can simulate multiple ticks without mutating anything.

<!-- verify: repl -->
```simon
type Motion = { x: num, v: num }
fn advance(s: Motion, dt: num) -> Motion = { ..s, x: s.x + s.v * dt }
scan(repeat(4, 0.5), {x: 0, v: 10}, advance)
```

Positions are 0, 5, 10, 15, 20. Scan exposes the trajectory rather than only
the final position. Add an acceleration and you have to choose how to
integrate velocity and position. Reducing the time step often improves
an approximation, while increasing computation. Baby Maths provides
additional numerical methods. The program cannot tell whether your
physical model is good simply because it type-checks.

**Exercise:** move the object in the opposite direction, then halve the
step and double the number of steps. Do you end at the same point?
What assumption makes this particular test exact?

## 12. The four Baby frameworks

The Baby Collection is an optional creative layer, not a separate programming
language. Each framework can be integrated independently. A host can expose
selected pure callables to SIMON and/or use TypeScript/JavaScript APIs directly.
A standard REPL need not contain every Baby callable. Inspect the active
catalogue; do not mistake JavaScript package imports for SIMON imports.

### Baby Graphics: geometry and material

A line can represent an edge, a gesture, a fibre or a hatch. A black-and-white
image can be made of thousands of separate marks. A useful graphics system
has vocabulary beyond circles and rectangles, including fields, ink, screen
patterns, printing, optics, vector shapes, temporal sampling and editable
elements. Baby Graphics contains these as bounded creative functions.

Start with the [Artwork Guide](../../examples/baby/graphics/ARTWORK-GUIDE.md).
The following is a **JavaScript host** exercise using the published pure
library contract inside the checkout. Save as `graphics-study.mjs` next to
`package.json`. It prints a count, not a rendered image.

<!-- verify: js -->
```js
import { BABY_GRAPHICS_LIBRARY } from "./dist/src/baby/graphics/index.js";

const hatch = BABY_GRAPHICS_LIBRARY.functions.find(f => f.name === "gfx.ink_hatch");
if (!hatch) throw new Error("Hatch function unavailable");
console.log(hatch.params.map(p => p.name));
```

The point is discovery. Callables have named parameters and contracts rather
than needing to be memorised. For a full SVG plate, execute the curated
graphics example from the repository root:

```sh
node examples/baby/graphics/generate.mjs
```

See [the cookbook](../baby/CREATIVE_COOKBOOK.md) for pure geometry,
SVG conversion, and Artificial Eyes (structural analysis). The analysis
describes measurable features such as density; it cannot establish artistic merit.
For a Toolglass illustration, keep source, seed, paper dimensions, colours,
rendered SVG and a record of how the piece was selected. Adjust the rule,
not just its seed.

### Baby Maths: computation behind the work

Many creative algorithms are functions of time and space. An oscillator
represents periodic motion; a filter smooths or shapes a signal; a sampling
algorithm chooses points; statistics describe a collection of measurements.
Baby Maths offers shared numerical engines for these tasks, exact beat-domain
sampling, fields, motion, vector/matrix operations, fitting, gamut mapping
and spectrum analysis.

```sh
node examples/baby/maths/demo.mjs
```

Read the [Maths lab README](../../examples/baby/maths/README.md) alongside
the generated evidence. Ask, for instance, whether a sampled oscillator
maintains its amplitude as the number of steps increases. The technique must
report its error, not merely produce an attractive curve.

When adapting a numerical algorithm, keep its assumptions (sample rate,
units, time step, expected range) beside its values. Never assume a number
called "angle" or "frequency" tells you its units. The same arithmetic may
have very different physical meanings.

### Baby Sound: representation, signals and rendering

A signal is a function sampled over time. A score is a description of
musical events; MIDI describes instructions; PCM audio represents sampled
waveforms. Those are different data representations, not interchangeable files.

Baby Sound provides pattern/score construction, timbral and synthesis
controls, tuning, dynamics, effects, event analysis (Artificial Ears), bounded
offline PCM/WAV rendering, MIDI 1.0 encoding and a documented offline
MIDI 2.0 UMP subset. The browser real-time audio engine and transport are
optional. Hardware latency and real device interoperability are not fully
qualified. A score is not proof that playback will sound identical on every
device.

Discover the actual exports in the checkout:

<!-- verify: js -->
```js
import { buildScore, encodeMidi, analyseScore } from "./dist/src/baby/sound/index.js";

console.log(typeof buildScore, typeof encodeMidi, typeof analyseScore);
```

This prints three "function" values. The [cookbook](../baby/CREATIVE_COOKBOOK.md)
explains score structures, tunings, event-to-graphics sampling and host-granted
rendering. A full example requires a valid score, an explicit sample-rate and
duration policy, and permission to render or export. In a live host, use audio
activation controls and the transport; don't start an audio device as an
implicit side effect of computing geometry.

### Baby Connect: composition between systems

Suppose a signal from -1 to +1 controls a size that expects 0 to 1. We should not
wire them together merely because both are numbers. The adapter
`(x + 1) / 2` converts the convention. The endpoints, units and range are as
important as representation.

Baby Connect models components with typed ports and explicit wires. It can
describe incompatible sockets, suggest adapters, execute bounded patch
steps, gate events by timestamp, and save/replay portable projects.
Live adapters, clocks, controller maps and safety controls are optional
host responsibilities; they do not grant themselves hardware access.

```sh
node examples/baby/connect/demo.mjs
```

See the [Connect walkthrough](../../examples/baby/connect/README.md), and
[architecture](../baby/ARCHITECTURE.md). Separate the shape of your graph
from its current event queue. A wire has a contract, not just a pair of names.

### One idea, four frameworks

A video frame can be an interpretation of the same pattern that describes
a timeline. Maths generates a bounded control signal, Connect maps it
into a normalized parameter, Graphics renders the mark, and a Sound event
can share the same exact beat index. The medium changes at the edges;
the timing and values are shared.

The [integrated recipes](../baby/CREATIVE_COOKBOOK.md) cover the actual
end-to-end reference projects and cartridge workflow. These are substantial
host integrations; the short `.simon` examples in this book do not pretend
to implement a full renderer or audio workstation. POST is a separate
experimental project, not part of the main SIMON language snapshot.

---

## 13. Programs, modules and libraries

A REPL is excellent for experimentation, but a program ought to be
reproducible without requiring a person's typing history. Save definitions
as source, label your inputs and specify the host.

There are three different ways to extend a program:

1. **Native modules:** reusable source written in SIMON; resolved offline by
   the host, with an explicit public interface.
2. **Pure libraries:** registered host-selected callable functions with
   signatures, deterministic implementations and resource accounting.
3. **Capabilities:** host-selected action constructors, governed by a
   manifest and a separate grant policy at execution.

A pure call may have a dotted name just like a capability. The signature
and active manifest tell you which it is.

### Build a module

Create a folder `study` at the root of the checkout. Save the following as
`study/plate_rules.simon`. The module ID is `plate.rules`. An underscore
filename is one supported CLI resolution form.

<!-- verify: module -->
```simon
module plate.rules version "1.0"

export type Point = { x: num, y: num }

fn even(x: num) -> bool = x % 2 == 0

export fn grid_point(i: num) -> Point {
  { x: 20 + (i % 4) * 30, y: 20 + floor(i / 4) * 30 }
}

export fn alternate(i: num) -> text {
  if even(i) { "ink" } else { "paper" }
}
```

Then save this second file as `study.simon` at the repository root.

<!-- verify: program {"event":"sample","payload":{"index":6},"state":null,"next":{"x":80,"y":50},"actions":0,"moduleDir":true} -->
```simon
import plate.rules as p

on sample(e: {index: num}) -> { state: p.Point, actions: list<action> } {
  { state: p.grid_point(e.index), actions: [] }
}
```

```sh
node dist/src/cli.js check study.simon --module-dir study
node dist/src/cli.js plan study.simon --module-dir study --event sample --payload '{"index":6}'
```

Index six gives {x:80,y:50}. The module's `even` helper is private.
Public functions and types must be marked `export`. An alternative
import is `import plate.rules { Point, grid_point as grid }`.
An imported native module cannot declare event handlers.

Modules resolve from an explicitly supplied local resolver, not a network
registry. You can supply `--module plate.rules=study/plate_rules.simon`
instead of a module directory. Modules form an acyclic dependency graph:
two modules cannot import each other. A content digest can pin an
import with `@ "sha256:…"` (replace the ellipsis with the real digest);
this is a content pin, not a version-range resolver.

## 14. Planning, authority and the host

One unusual aspect of SIMON is that describing an action isn't the same as
executing it. The language is pure at the core. A call like
`turtle.forward(50)` builds an immutable action value.

```text
 source + active capability manifest + optional libraries
                       |
                 check / inspect
                       |
 event + state --->  plan   ---> proposed next state + ordered actions
                                     |
                            host validation / grants
                                     |
                            executors and their effects
```

The checker establishes syntax, types and other constraints. Planning
evaluates the handler and produces a result without performing external
effects. The host revalidates the entire plan, including grants and payload
limits, before executing action zero. A capability being visible to a
program does not mean execution is allowed.

### Embedding a small example

The kernel and host are TypeScript modules which a JavaScript/TypeScript
application can import from the built package. Here is a pure transition,
run through the actual core API. Save as `host-study.mjs` in the checkout
root and run `node host-study.mjs`.

<!-- verify: js -->
```js
import { check, plan } from "./dist/src/core/index.js";
import { REFERENCE_MANIFEST } from "./dist/src/host/reference-capabilities.js";

const source = `
on calc(e: { x: num }) -> { state: num, actions: list<action> } {
  { state: e.x * e.x, actions: [] }
}
`;
const checked = check(source, { manifest: REFERENCE_MANIFEST });
if (checked.status !== "valid") throw new Error(JSON.stringify(checked.diagnostics));
const result = plan(checked, "calc", { x: 7 }, null);
if (!result.ok) throw new Error(JSON.stringify(result.error));
console.log(result);
```

Observe the next state, 49, resource metrics and empty action list. No
executor was called. A host application wishing to perform effects should
use the `run` API from `src/host/runner.ts` with the verified plan,
manifest, grants and an executor registry. For the actual host contract,
see [Experimental Semantics](../SEMANTICS.md) and
[`src/host/runner.ts`](../../src/host/runner.ts). Never create an arbitrary
executor that trusts strings as executable host code.

| Situation | Expected result |
|---|---|
| Parser/type error or incomplete program | No successful plan |
| Bad event payload or exhausted fuel | Planning failure; no host effects |
| Invalid or denied action plan | No action executed |
| Generation becomes stale | Stops (policy may check before each action) |
| Executor fails after earlier effects | Partial failure; no fictional rollback |

Plans and input data must follow bounded plain-data rules. Accessors, cyclic
references, forbidden keys and unexpected prototypes are rejected. A host
must own access to filesystem, network, devices, renderer and scheduling.
For untrusted code, use a separate worker and wall-clock termination watchdog.
This architecture is a useful safety boundary, not an unconditional claim
that all possible embedding code is secure.

For library implementation and inspection APIs, consult
[Library Architecture](../SIMON-LIBRARY-ARCHITECTURE.md). The modular
package entry points include runtime, core, host, runtime-host,
stdlib, cartridge, repl and optional Baby façades; there are zero
mandatory runtime dependencies.

## 15. Debugging, testing and cost

A diagnostic is a report from your most pedantic collaborator. If you give
the computer incompatible instructions, the best outcome is that it tells
you so before carrying them out.

### Three useful kinds of mistake

- **Syntax:** a required bracket, colon or word is missing. The source cannot
  be parsed as a proper program.
- **Type/model:** the syntax parses but the value is of the wrong kind, a
  field is missing, or a match omits a case.
- **Runtime/domain:** the program is well typed but encounters a zero divisor,
  out-of-bounds index, denied plan or resource limit.

There is a fourth one programmers encounter constantly: the code does all
the wrong things *correctly*. Tests, visual inspection and clear intent
are what help detect it.

Try typing the following bad expressions in a fresh prompt, one at a time.
They are deliberately not successful examples.

```simon
1 + "ink"
at([10,20], 5)
1 / 0
```

Rather than guess, first read the diagnostic, its location and any suggested
next step. For a failed call, use `:help operation` and `:type expression`.
Check before evaluating. The last valid session definitions survive rejected
definition changes.

### Holes: asking the checker what remains

A typed hole is an intentionally unfinished expression, written `?name`.
For example, save as `draft.simon`:

```simon
fn radius(x: num) -> num = ?size
on test(e: {x: num}) -> {state: num, actions: list<action>} {
  {state: radius(e.x), actions: []}
}
```

```sh
node dist/src/cli.js inspect draft.simon --holes
```

The tool describes the hole and expected type. A program with unresolved holes
cannot be planned successfully. This is useful during AI-assisted editing:
the model can fill a specific hole under the checker instead of guessing the
entire program again.

### Testing the counter

For the counter in Chapter 11 we can write executable examples independent of
the graphics host. Save this JSON as `counter-tests.json`.

<!-- verify: suite -->
```json
{
  "name": "counter-book",
  "seed": 42,
  "stateMachines": [
    {
      "id": "counter_bounds",
      "source": "on step(s: {count: num}, e: {delta: num}) -> {state: {count: num}, actions: list<action>} = {state: {count: clamp(s.count + e.delta, 0, 100)}, actions: []}",
      "initialState": {"count": 90},
      "steps": [
        {"event": "step", "payload": {"delta": 25}, "expect": {"kind": "equals", "value": {"count": 100}}},
        {"event": "step", "payload": {"delta": -12}, "expect": {"kind": "equals", "value": {"count": 88}}},
        {"event": "step", "payload": {"delta": -100}, "expect": {"kind": "equals", "value": {"count": 0}}}
      ],
      "verifyDeterministicReplay": true
    }
  ]
}
```

```sh
node dist/src/cli.js test counter-tests.json
```

This tests bounds, event sequence and deterministic replay. It does not test
the behaviour of a UI or physical device. The test suite supports cases and
property checks as well as state machines; see [the example suites](../../examples/tests)
and [the testing implementation](../../src/testing).

### Resource budgets

The default kernel limits include 32,768 source bytes, nesting 32, 2,000 AST
nodes, 50,000 fuel units, 32 call depth, 2,000 list items, 64 record fields,
8,192 string units, 10,000 allocations, 1,000 planned actions, 65,536 action
payload/state bytes (separate budgets), and 16,384 pattern-analysis work units.
Additional module and total-linked-source limits apply. These are implementation
defaults, not guarantees of every host; see
[`DEFAULT_LIMITS`](../../src/core/types.ts).

Budget exhaustion is a designed refusal. Don't blindly ask the host to raise
the limits. Reduce the sampling resolution, avoid repeated work, separate
static computations from frame updates and measure. Fuel counts are a bounded
abstract measure of evaluator work; they are not milliseconds or an exact
measure of hardware cost. A static illustration and sixty frames per second
are different engineering problems.

## 16. Working with AI and publishing a piece

AI-first authoring is about giving an AI the means to do careful, accountable
work, not putting a model inside the interpreter. A model can suggest code;
the checker, planner, tests and renderer are ordinary deterministic software.

A good brief is not "make something cool". Give the assistant a task such as:

> Build a deterministic procedural SVG study, 320 by 260. Use 24 controlled
> marks in two colours, an explicit seed and a parameter for density. Keep
> the calculation bounded. Inspect the available graphics callables before
> writing source. Check and plan with a fixed input; return the source,
> parameters and observed output, including any failed variants. Do not
> publish or request hardware permissions.

Ask it to discover rather than invent function names. On the terminal use
`:find`, `:help`, `:type`, `:inspect` or the CLI `doctor` and `inspect`.
In an embedding, use `describe`, `inspect`, structured diagnostics and
revision-checked `patchNode`. An incomplete expression can be represented
as a typed hole instead of plausible-looking nonsense.

In the standalone browser REPL, authorised same-page callers can submit
`window.simon.request` operations for state, catalog, describe, check,
eval, run, patch, undo and related operations. Source edits include current
accepted revision and draft version. A stale edit should prompt a re-read,
not an unconditional overwrite. See [Live REPL agent interface](../LIVE-REPL.md).
The page offers no network service or remote evaluator.

### Saving artwork and an exhibit

For an ordinary Toolglass article illustration, use a clean SVG or PNG
export, source, seed, chosen parameters, alt text and credit. Inspect the
art at its intended size: a beautiful generator can still produce a poor
illustration for a particular article. No live player is necessary for a
static image.

For interactive work, the host can export a checked `simon.cartridge.v1`
portable description with its source, declared libraries/capabilities,
seed, initial state, metadata and assets. A REPL session is a separate
thing: it includes editing history and draft text and is not a publishing
format. Review attribution, licence and any assets before redistributing.

Greyhound is the static browser player for Toolglass. Use the
[Greyhound Authoring Guide](../GREYHOUND-AUTHORING-GUIDE.md) and the
[Cartridge API](../CARTRIDGE_API.md). The qualified player uses static
poster/fallback content, click activation, content pins, bounded bundles
and isolated execution. The associated technical specification documents
its browser qualification; do not advertise untested physical hardware or
mobile behaviour. Make reduced-motion and static fallback part of the
design, not an afterthought.

A program passes its tests. The resulting item has been rendered, inspected
and selected. Those are two separate statements. An AI is very useful for
the first and can help with the second. Artistic and editorial responsibility
remains ours.

---

## Appendix A — Operators and core vocabulary

### Operator precedence, low to high

| Level | Operator | Meaning |
|---|---|---|
| 0 | `\|>` | Pipeline, first argument insertion |
| 1 | `\|\|` | Boolean OR |
| 2 | `&&` | Boolean AND |
| 3 | `== !=` | Structural comparison |
| 4 | `< <= > >=` | Numeric ordering |
| 5 | `@` | Timed segment (value, exact positive duration) |
| 6 | `..` | Half-open integer range |
| 7 | `+ - ++` | Add, subtract, text concatenate |
| 8 | `* / %` | Multiply, divide, remainder |
| Unary | `- !` | Negate number or boolean |
| Postfix | `.field`, calls | Field access or named call |

Binary operators are left associative except the non-associative range and
segment forms. Parenthesise when intent is uncertain. Use `==` to compare
and `=` to define. Equality is structural over compatible types.

### Built-ins

The following core catalogue is drawn from the authoritative registry
[`src/core/builtins.ts`](../../src/core/builtins.ts). Type letters in
documentation stand for consistent types, not user-defined generic syntax.

| Form | Meaning / constraint |
|---|---|
| `map(xs, f)` / `map_ctx(xs, ctx, f)` | Map lists or present/success payloads; named function with explicit optional context |
| `filter(xs, f)` / `filter_ctx(xs, ctx, f)` | Keep values passing boolean predicate |
| `fold(xs, init, f)` | Left reduction; callback takes accumulator then element |
| `scan(xs, init, f)` | Intermediate reductions including initial value |
| `zip_with(a,b,f)` | Pairwise combination; equal lengths required |
| `repeat(n,v)` | n copies, nonnegative integer n |
| `range(start,end)` | Half-open integer sequence; empty if end ≤ start |
| `concat(a,b)` | Same-element-type lists joined |
| `flatten(xs)` | Remove exactly one list nesting level |
| `reverse(xs)` | Reverse list order |
| `slice(xs,start,end)` | Half-open valid bounds |
| `contains(xs,v)` | Structural membership |
| `rotate(xs,k)` | Cyclic rotation by integer k |
| `interleave(a,b)` | Interleave two lists |
| `cycle(xs,n)` | Cycle a pattern to a requested length |
| `euclid(hits,steps)` | Boolean pattern with evenly distributed hits |
| `gather(xs,indices)` | Select/reorder with integer in-range indices; repetitions allowed |
| `len(xs)` | List length |
| `at(xs,i)` | Indexed value, error for invalid index |
| `at_or(xs,i,fallback)` | Indexed value or fallback |
| `at_opt(xs,i)` | Indexed value as Option |
| `rat(n,d)` | Canonical safe-integer rational, nonzero denominator |
| `hold(v,duration)` | Value with positive rational duration |
| `and_then(v,f)` | Chain Option or Outcome result |
| `map_err(v,f)` | Transform Outcome error text |
| `or_else(v,f)` | Lazy recovery producing another variant |
| `unwrap_or(v,default)` | Extract payload or eager fallback |
| `unwrap_or_else(v,f)` | Extract payload or lazy callback fallback |
| `ok_or(v,message)` | Convert Option to Outcome |
| `abs(x), min(x,y), max(x,y)` | Numeric helpers |
| `clamp(x,lo,hi)` | Restrict x to inclusive bounds; lo ≤ hi |
| `floor(x), ceil(x), round(x)` | Round down, up or nearest (halves toward +∞) |
| `sqrt(x), sin(x), cos(x)` | Nonnegative square root; trig in radians |
| `num_to_text(x), bool_to_text(x)` | Explicit text conversion |
| `str_len(t)` | UTF-16 text length |

Use `:help` for the exact signature in your current environment.
Empty lists need sufficient type context where the checker cannot infer
their element type. Actions may appear in action lists, but cannot be
hidden inside state, events, action argument payloads or timed segments.

## Appendix B — Standard libraries and discovery

These optional modules run only when the host registers them. A user does not
need a network package resolver. With the terminal's default standard library,
`:find math` lists matching symbols and `:help math.pi` displays a contract.
CLI files require `--std` to enable the standard library. Library IDs
and exposed callable names need not have the same prefix.

| Module | Vocabulary and purpose |
|---|---|
| std.text | Text manipulation, compared to explicit core conversions |
| std.math | Constants, numeric helpers, interpolation and simulation |
| std.time | Exact rational construction, arithmetic, comparison, ticks, time windows |
| std.rand | Explicit-seed streams, permutation, weighting, hash, low-discrepancy and noise |
| std.gfx | Pure geometry, coordinate and colour transforms |
| std.music | Tuning, pitch and chord relations |
| std.pattern | Time-based pattern composition and event/track arrangements |
| std.scene | Bounded scene construction/transforms, pure graphics values |
| std.music-voicing | Constrained voicing algorithms, optional extension; check host registration |

The host-specific capability families include turtle, UI, music and data in
the reference profile; graphics segments, tones and animation in the exhibit
profile; drawing and tone actions in the console profile. These are not ambient
privileges.

Use the generated catalogue instead of hardcoding signatures in secondary
documents. Run the following after building:

```sh
node dist/src/cli.js doctor
node dist/src/cli.js inspect examples/w1_turtle_star.simon --caps
node dist/src/cli.js inspect examples/modules/cross_media_consumer.simon --modules --module-dir examples/modules --std
```

The command-line program supports `check`, `plan`, `inspect`, `format`,
`patch`, `doctor`, `repl` and `test`. Use `--event`, `--payload` and
`--state` for planning; `--holes`, `--caps`, `--modules`, `--at` for
inspection. For optional Baby libraries see Chapter 12 and
[`src/baby/`](../../src/baby).

## Appendix C — Formal grammar

This appendix specifies the documented, accepted kernel surface syntax at the
base revision of this edition in Extended Backus–Naur Form (EBNF). Productions
describe the shape of source; the lexer, parser and checker are authoritative
for corner cases, contextual disambiguation and new experimental features.
The REPL's commands, session bindings and editor conveniences are separate
entry points and deliberately not standalone-file syntax.

**Notation:** quoted strings are literal terminals; names are nonterminals;
`[ X ]` is optional, `{ X }` is zero or more repetitions, `|` separates
alternatives, parentheses group grammar terms, and `;` terminates a
production (it is not a SIMON statement terminator). `EOF` is end of input.

### C.1 Lexical grammar

```ebnf
digit       = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" ;
letter      = "A" ... "Z" | "a" ... "z" | "_" ;
hex         = digit | "A" ... "F" | "a" ... "f" ;
identifier  = letter, { letter | digit } ;
digits      = digit, { digit } ;
number      = digits, [ ".", digits ], [ ("e" | "E"), ["+" | "-"], digits ] ;
rational    = digits, "/", digits, "r" ;
boolean     = "true" | "false" ;
hole        = "?", identifier ;
escape      = "\\", ('"' | "\\" | "n" | "t" | "r"
                    | "u", hex, hex, hex, hex
                    | "u", "{", hex, { hex }, "}") ;
string      = '"', { text-char | escape }, '"' ;
comment     = "//", { non-newline-char } ;
```

`text-char` is an allowed source character other than quote, backslash or
newline; `non-newline-char` is any character other than newline. A braced
Unicode escape has one to six hex digits and must denote a Unicode scalar
value. Decoded strings may not have unpaired surrogate code units.
Numeric literals must be finite; rational components must be safe integers,
the denominator nonzero; a rational token is contiguous.
Negative numeric expressions use unary negation; negative rational literals
are not supported (use `rat(-1, 4)`).

The lexical keywords are `type fn on let if else match true false`.
`module import export as version` are context-sensitive words. The
checker also reserves names in its own environment; record/module keys
`__proto__`, `constructor`, `prototype`, `__simon` are forbidden.
Spaces, tabs and carriage returns are skipped. Line feeds produce newline
tokens. Comments do not consume the terminating line feed.

Newlines may occur between declarations, between block bindings and result,
inside delimiters where the parser permits them, after infix operators and
before a continuation pipe. Outside delimiters, an expression-bodied
declaration ends at a newline before other infix operators; put such operators
on the preceding line. The EBNF below suppresses these layout tokens for
clarity: it assumes legal token separation and the continuation rules above.

### C.2 Source structure and types

```ebnf
program       = [ module-decl ], { import-decl }, { declaration }, EOF ;
module-decl   = "module", module-id, [ "version", string ] ;
module-id     = identifier, { ".", identifier } ;
import-decl   = "import", module-id, [ "@", string ],
                [ "as", identifier ], [ "{", [ import-items ], "}" ] ;
import-items  = import-item, { ",", import-item }, [ "," ] ;
import-item   = identifier, [ "as", identifier ] ;
declaration   = [ "export" ], (type-decl | fn-decl) | handler-decl ;
type-decl     = "type", identifier, "=", (type-expr | variant) ;
variant       = "|", ctor, { "|", ctor }
              | ctor, "|", ctor, { "|", ctor }
              | identifier, record-type ;
ctor          = identifier, [ record-type ] ;

type-expr     = "num" | "bool" | "text" | "unit" | "action"
              | ("list" | "Option" | "Outcome"), "<", type-expr, ">"
              | record-type | qualified-name ;
qualified-name = identifier, [ ".", identifier ] ;
record-type   = "{", [ type-fields ], "}" ;
type-fields   = type-field, { ",", type-field }, [ "," ] ;
type-field    = identifier, ":", type-expr ;

fn-decl       = "fn", identifier, "(", [ parameters ], ")", "->", type-expr, body ;
handler-decl  = "on", identifier, "(", [ parameters ], ")", "->", type-expr, body ;
parameters    = parameter, { ",", parameter }, [ "," ] ;
parameter     = identifier, ":", type-expr, [ "=", expr ] ;
body          = "=", expr | block ;
block         = "{", { binding }, expr, "}" ;
binding       = "let", (identifier | record-pattern), "=", expr ;
```

Variant declarations may begin with a bar. Without it the parser recognises a
variant by the constructor payload or following bar; a single bare name
after `=` is a type alias. Constructors conventionally begin with uppercase
letters, needed for unqualified constructor patterns and record constructors.
Imported module exports follow the checker restrictions: no handlers in
modules; no export of handlers; no remote imports; no recursive aliases
or variants; no standalone user generic declarations. Only the built-in
generic types above are accepted. Parameters with defaults must be trailing
and cannot occur on handlers.

### C.3 Expressions (precedence-explicit grammar)

```ebnf
expr          = pipe ;
pipe          = logical-or, { "|>", logical-or } ;
logical-or    = logical-and, { "||", logical-and } ;
logical-and   = equality, { "&&", equality } ;
equality      = order, { ("==" | "!="), order } ;
order         = timed, { ("<" | "<=" | ">" | ">="), timed } ;
timed         = range-expr, [ "@", range-expr ] ;
range-expr    = additive, [ "..", additive ] ;
additive      = product, { ("+" | "-" | "++"), product } ;
product       = unary, { ("*" | "/" | "%"), unary } ;
unary         = ("-" | "!"), unary | postfix ;
postfix       = primary, { ".", identifier } ;
primary       = number | rational | boolean | string | hole
              | identifier | "(", [ expr ], ")"
              | call | constructor | list | record | record-update
              | if-expr | match-expr ;
call          = qualified-name, "(", [ arguments ], ")" ;
arguments     = argument, { ",", argument }, [ "," ] ;
argument      = [ identifier, ":" ], expr ;
constructor   = qualified-name, "{", [ fields ], "}" ;
list          = "[", [ expr, { ",", expr }, [ "," ] ], "]" ;
record        = "{", [ fields ], "}" ;
record-update = "{", "..", identifier, ",", fields, "}" ;
fields        = field, { ",", field }, [ "," ] ;
field         = identifier, [ ":", expr ] ;
if-expr       = "if", expr, block, "else", block ;
match-expr    = "match", expr, "{", match-arm, { match-arm }, "}" ;
match-arm     = pattern, "=>", (block | expr), [ "," ] ;
```

The parser restricts calls to named or qualified call targets, not computed
function values; it treats uppercase record constructors specially. In
`if` conditions and `match` scrutinees, an unparenthesised constructor
record is disambiguated from the following block; parenthesise the
constructor expression if needed. A bare `()` is unit, not an empty
tuple. A match arm beginning with braces is parsed as a block; parenthesise
a record literal used directly as that arm's result.

The grammar gives pipe's parsed shape; semantic validation requires a call
to a named function or pure library operation, inserts the left value as
first argument and forbids host capability targets. Variant positional
constructors use a single argument and reject named-argument syntax.
Positional call arguments precede named ones. Chaining unparenthesised
`@` or `..` is forbidden; grouping does not override semantic checks.

### C.4 Patterns

```ebnf
pattern        = "_" | number | "-", number | boolean | string
               | record-pattern | variant-pattern | identifier ;
variant-pattern = qualified-name,
                  [ record-pattern | "(", pattern, ")" ] ;
record-pattern = "{", [ pattern-fields ], "}" ;
pattern-fields = pattern-field, { ",", pattern-field }, [ "," ] ;
pattern-field  = identifier, [ ":", pattern ] ;
```

A lower-case unqualified name is a variable binder (except the wildcard).
An uppercase or qualified tag selects a variant constructor. Literal
patterns are numeric, boolean or text; rational and list patterns are not
part of this production. Record patterns support nesting and selected
fields. Match arms must be exhaustive, reachable and yield compatible
types; the checker uses a bounded pattern-matrix analysis rather than
relying on the grammar for these properties.

### C.5 Static and dynamic constraints beyond grammar

- Names resolve in scope, imports and the active registered vocabulary.
  Functions and types must not form forbidden call/import/type cycles.
- Functions declare parameter and result types. Lists are homogeneous,
  records closed, conditional conditions boolean, branches compatible.
  A hole has an expected type but prevents executable completeness.
- No first-class arbitrary closures, mutation, unbounded loops or recursion.
  Callbacks are named functions with statically known signatures.
- Default expressions must be transitively pure and evaluated in the
  defining module's empty local scope. Record updates modify only
  existing fields; duplicate and reserved fields are forbidden.
- Handlers have one of the signatures in Chapter 11; actions cannot be
  embedded in event/state types or hidden inside action arguments.
- Planning enforces finite values, bounds, type and resource limits.
  Host execution separately checks the complete plan against capability
  signatures, version/effect metadata and grants.

### C.6 Machine-oriented grammar

For grammar-constrained model authoring, the kernel exports an active-manifest
GBNF generator. It is a useful syntax guide, not a substitute for semantic
checking, and its generated grammar is not guaranteed to be validated by
every external GBNF engine. It need not precisely match all parser
disambiguation, layout and lexical constraints documented here.

After building, save the following as `print-grammar.mjs` in the checkout
root and run it. It prints the grammar with the current qualified callable
names, which may differ by profile.

<!-- verify: js -->
```js
import { exportGbnf } from "./dist/src/core/index.js";
import { REFERENCE_MANIFEST } from "./dist/src/host/reference-capabilities.js";
import { ALL_STD_LIBRARIES } from "./dist/src/stdlib/index.js";

console.log(exportGbnf(REFERENCE_MANIFEST, ALL_STD_LIBRARIES));
```

Authoritative implementation:
[lexer](../../src/core/lexer.ts) · [parser](../../src/core/parser.ts) ·
[checker](../../src/core/checker.ts) · [GBNF generator](../../src/core/describe.ts) ·
[Experimental Semantics](../SEMANTICS.md).

## Appendix D — Glossary and exercise answers

### Glossary

| Term | Meaning |
|---|---|
| Algorithm | A procedure for solving a class of problems |
| Binding | A name associated with a value in a scope |
| Capability | A formally specified host action constructor, not execution authority |
| Determinism | Identical admitted inputs and implementation give reproducible computation |
| Event | Explicit input selecting a handler |
| Expression | A piece of source that evaluates to a value |
| Fuel | Bounded abstract evaluator work budget |
| Function | A named calculation with typed parameters/results |
| Host | Software embedding the language and controlling external effects |
| Immutability | Values are not modified in place |
| Manifest | Description of available host capabilities |
| Module | Reusable offline-linked source unit with explicit exports |
| Plan | Calculated next state and ordered proposed actions |
| Pure | Computation with no external effects or ambient mutable dependencies |
| Rational | Exactly represented fraction with normalized safe-integer parts |
| Record | A value with named fields in a fixed shape |
| REPL | Interactive read, evaluate, print, loop environment |
| Seed | Explicit initial input to a pseudorandom generator |
| State | Explicit data retained by a system across events |
| Type | A description of a value's allowed shape and operations |
| Variant | One of a closed set of tagged alternatives |

### Selected exercise answers

Try the exercises before reading these.

**Chapter 3:** a bounded value with a default.

<!-- verify: repl -->
```simon
fn bound(x: num, hi: num = 100) -> num = clamp(x, 0, hi)
bound(-5)
bound(123)
bound(50, hi: 20)
```

0, 100, 20. A negative upper bound needs a separate policy or a recoverable
error.

**Chapter 4:** five selected multiples of three sum to 60.

<!-- verify: repl -->
```simon
fn tripled(x: num) -> num = x * 3
fn even_num(x: num) -> bool = x % 2 == 0
fn total(a: num, b: num) -> num = a + b
0..10 |> map(tripled) |> filter(even_num) |> fold(0, total)
```

**Chapter 7:** use an Option for an unspecified average, including empty input.

<!-- verify: repl -->
```simon
fn total_num(a: num, b: num) -> num = a + b
fn average(xs: list<num>) -> Option<num> {
  if len(xs) == 0 { None } else { Some(fold(xs, 0, total_num) / len(xs)) }
}
average([12,8])
average([])
```

The first is Some(10); the second is None. Zero is not the same as absence.

**Chapter 9:** five sides gives five turns of 72 degrees. Alternating lengths
can spoil closure; a closed path is a geometric condition, not a consequence
of having turned through a full circle.

**Chapter 10:** if the two periods are 13 and 8, their common period is 104.
It depends on the source periods, not how many lines the source occupies.

**Chapter 11:** when velocity is constant, displacement is velocity × total
time. Halving an exactly represented step and doubling the number of steps
gives the same displacement in the simple example; with acceleration or
non-exact floating arithmetic the results may differ.

### Where to go next

- [First Steps](QUICK-START.md) — compact tutorial.
- [Language Guide](../LANGUAGE_GUIDE.md) — concise technical reference.
- [Experimental Semantics](../SEMANTICS.md) — precise failure and resource boundaries.
- [Live REPL guide](../LIVE-REPL.md) — browser controls and agent operations.
- [Creative Cookbook](../baby/CREATIVE_COOKBOOK.md) — four-framework integration.
- [Greyhound Authoring Guide](../GREYHOUND-AUTHORING-GUIDE.md) — publication.
- [Repository examples](../../examples) and [tests](../../tests) — executable evidence.

This book documents the experimental development snapshot, not a versioned
0.2 release. See the repository's MIT [licence](../../LICENSE).
