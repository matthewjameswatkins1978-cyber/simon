# SIMON — First Steps

*Make something. Find out how it works. Make something else.*

A practical introduction to programming with SIMON · First edition, 31 December 2026  
For the experimental 0.2 development snapshot (base revision `2b343b4`).

You do not have to be a programmer to use this guide. You do not even have to know
what an algorithm is. By the end, you will have made a small computational picture,
learnt how to organise a calculation and discovered why a computer is not quite the
same thing as a very fast calculator.

Allow about an hour if you try the variations. The examples are small enough to type.
They work without an AI account or API key.

For a deeper treatment, including the language reference, see [The SIMON Book](MANUAL.md).

## 1. Open your workshop

**The simplest route:** download [repl.html](../../exhibit/repl.html) using GitHub's
Download raw file button, then open it locally in desktop Chrome or Edge. This is the
standalone browser REPL. It contains the language engine and examples. It starts
silently. You need not press Play sound for any exercise in this guide.

Find the prompt. An interactive prompt lets you ask the computer a question, see the
answer and ask another. REPL stands for Read, Evaluate, Print, Loop.

**Terminal route:** with Git, Node.js 22+ and npm installed, open a terminal:

```sh
git clone https://github.com/matthewjameswatkins1978-cyber/simon.git
cd simon
npm ci
npm run build
node dist/src/cli.js repl
```

Enter the examples one line at a time in the prompt. Do not type the fences or the
expected answers. In the terminal, `:quit` closes the session. Each example marked
"fresh session" can be run on its own; otherwise keep prior definitions.

## 2. The computer does not guess

Try these four lines.

<!-- verify: repl -->
```simon
2 + 3 * 4
(2 + 3) * 4
10 / 4
17 % 5
```

Answers: **14, 20, 2.5, 2**. The last operator, remainder, tells us what is left
after grouping seventeen things into groups of five.

An expression describes a value. Evaluating it produces that value. Multiplication
takes precedence over addition; parentheses change the order.

Try `17 % 4`. Now imagine a circular dial with four positions, numbered 0–3.
Remainder is how you make an advancing number wrap round the dial. That's already
something rather more useful than a calculator trick.

## 3. Give things names

<!-- verify: repl -->
```simon
let width = 120
let height = 80
width * height
width + height
```

You should get 9600 and 200. A name lets us refer to the result of an expression
without writing it out again. In SIMON a binding is immutable: the value is not a
box you keep scribbling over. In a REPL you can replace a *definition*, which is
editing the experiment rather than changing a running value.

A value has a **type**: its kind of information.

<!-- verify: repl -->
```simon
:type 42
:type "ink"
:type true
:type [10, 20, 30]
"Width: " ++ num_to_text(120)
```

The first four answers are `num`, `text`, `bool`, and `list<num>`. The fifth
is the text "Width: 120". SIMON doesn't silently turn numbers into strings;
`num_to_text` makes that decision explicit.

Deliberately try `"Width: " + 120`. The diagnostic is information, not a telling-off.
Correct the operator and convert the number. Learning to read errors is as important
as learning to write code.

## 4. Teach the computer a trick

<!-- verify: repl -->
```simon
fn square(x: num) -> num = x * x
square(5)
square(12)
```

25 and 144. A function is a reusable calculation. The name inside the parentheses
is a parameter; `num` says what sort of value it accepts; the arrow says what
sort of value it produces. A call supplies an argument.

You have just extended your vocabulary. Try writing a function that doubles its
input: you need one multiplication and a different name.

A function can make a decision:

<!-- verify: repl -->
```simon
fn shade(x: num) -> text {
  if x < 50 { "light" } else { "dark" }
}
shade(49)
shade(50)
```

The second result is dark, because exactly 50 is not less than 50.

## 5. Make a hundred calculations without writing a hundred lines

In a fresh session:

<!-- verify: repl -->
```simon
fn sq(x: num) -> num = x * x
0..6
map(0..6, sq)
0..6 |> map(sq)
```

The range is `[0,1,2,3,4,5]`; both map expressions return
`[0,1,4,9,16,25]`. The end number is excluded.

`map` means "apply this function to every item". The pipe, `|>`, means feed the
value on the left into the first argument of the operation on the right.

This is a useful way of thinking about computation: make a collection, transform
it, select from it or combine it. There is no need to write a loop counter.

<!-- verify: repl -->
```simon
fn even(x: num) -> bool = x % 2 == 0
fn add(total: num, x: num) -> num = total + x
0..10 |> filter(even)
0..10 |> filter(even) |> fold(0, add)
```

First `[0,2,4,6,8]`, then 20. Filter keeps items that pass the test; fold combines
items, beginning with zero.

**Experiment:** change the upper bound to 20. Predict the answer before running it.

## 6. Draw something

Use the browser REPL's drawing preview. In the terminal, the same expression
returns a scene description rather than painting a window.

<!-- verify: repl -->
```simon
scene.empty("#f3eee4") |> scene.add(scene.circle(160, 110, 40, "#3457a4", "none"))
```

You made a blue circle on ivory paper. Here `scene.empty` creates an empty scene
value; `scene.circle` describes geometry; `scene.add` returns a new scene containing
the circle. These are pure standard-library functions.

Now give the machine a more interesting job. Put the following in the browser
**editor** (replace the existing example, rather than appending to it) and Run
with Ctrl+Enter / Cmd+Enter. This particular example needs the browser console profile, so skip it in the default terminal REPL.

<!-- verify: console -->
```simon
fn ruled_mark(i: num) -> action {
  let y = 30 + i * 12
  console.draw_line(24, y, 270 - i * 9, y + i * 3, "#3457a4")
}

0..12 |> map(ruled_mark)
```

**Browser console profile only:** `console.draw_line` proposes a drawing action.
A host that knows that action and grants it can draw the twelve marks. In the
ordinary terminal profile use the pure scene example above instead. The code
has been checked against the console-profile REPL.

![Twelve blue ruled marks, with changing length and slope](ruled-marks.svg)

*Static rendering of the SIMON action coordinates on ivory paper. The browser preview may use a different background.*

Each mark is made by the same rule. The rule is given a different index every
time, producing a slightly different result. This is **procedural graphics**.

Try changing 12 to 18, within the preview's bounds. Then change 9 to 3. Which
number controls the spacing? Which controls the length? Change one thing at a
time. This is more useful than making six unrelated changes and wondering which
one did what.

## 7. Chance without surprises

<!-- verify: repl -->
```simon
rand.permutation(17, 6)
gather(["ink", "paper", "blue"], [2, 0, 2])
euclid(3, 8)
```

The first returns `[1,3,5,2,0,4]`, a shuffled order of six indices.
The second returns `["blue","ink","blue"]`. The third yields eight booleans,
three of them true: `[true,false,false,true,false,false,true,false]`.

SIMON's random tools take a **seed**, a number from which a pattern is generated.
Repeat a call with the same seed and you reproduce the same arrangement.
Try 71 instead of 17. Save the seed you like. This is useful in generative art
because a good accident need not disappear forever.

The Euclidean pattern distributes a given number of hits across a given number of
slots. You could use the true positions to draw thicker lines, change a light,
or describe rhythm. The calculation does not care which.

## 8. Time is a value, too

<!-- verify: repl -->
```simon
1/4
1/4r
time.add(1/3r, 2/3r)
"mark" @ 1/4r
```

The first is a decimal number, 0.25. The second is an exact fraction
`{n:1,d:4}`. The third is exactly `{n:1,d:1}`. The last is a timed
segment, a record with a value and duration. Neither drawing nor waiting
happens merely because you made it.

This separation lets you describe a timeline first and decide how to display,
schedule or export it later.

## 9. When you get lost

| What you need | Try |
|---|---|
| What type is this? | `:type 0..8` |
| Find an operation | `:find scene` |
| Read the signature | `:help gather` |
| Inspect the session | `:inspect` |
| Undo a committed edit | `:undo` |
| Redo it | `:redo` |
| Terminal: abandon unfinished input | `:cancel` |
| Terminal: show definitions to copy | `:export` |
| Terminal: quit | `:quit` |

The browser also has Inspect, Save .simon, Session (save/open), and SVG/PNG
export buttons. Read the [live REPL guide](../LIVE-REPL.md) for profile-specific
controls. A browser sketch with a final expression is REPL syntax; a standalone
program has a handler such as `on render`.

## Your first project

Make a family of twelve lines. Try three variants: tightly ruled, fan-shaped and
irregular but reproducible. Give each a title, save the source, and note which
parameters created its character. If you use the browser, save an SVG of the
one you like.

Then read [The SIMON Book](MANUAL.md), particularly the chapters on functions,
collections, drawing, state and events. You already know the most important
part: you create a rule, test what it produces, and decide whether the result
is what you meant.

*The computer does not have the taste. You do.*

<small>SIMON is an independent open-source project by Matthew Watkins, MIT
licensed. This guide documents a development snapshot, not a new release.</small>
