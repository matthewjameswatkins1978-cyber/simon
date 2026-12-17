# STUDY — creative playgrounds for Toolglass (SIMON-GRAPHICS-003, round 3)

Researched 2026-12-17 from primary project documentation and author texts
(citations below; URLs verified reachable on that date). The question is not
"what do these systems do" but **which mechanisms serve Toolglass's
explore / tinker / create modes** under Simon's constraints: zero runtime
dependencies, no `eval`/`Function`, deterministic check/plan/run, bounded
execution, host-owned authority.

## 1. Processing / p5.js

- **Shape of a sketch:** `setup()` once + `draw()` on an ambient animation
  loop; immediate-mode drawing each frame. **Instance mode** (`new p5(sketch,
  element)`) gives several independent sketches on one page — exactly the
  "multiple independent embeds" problem.
- **Responsiveness:** `windowResized()` + `resizeCanvas()` is the sanctioned
  responsive path; canvas pixels are re-rendered per frame.
- **Current versioning (verified):** p5.js 2.0.0 released 2025-04-17 with
  breaking changes (`async setup` replaces `preload()`, ES modules, experimental
  `p5.strands`); the p5.js Editor's default stays 1.x until at least August
  2026 ([releases/tag/v2.0.0](https://github.com/processing/p5.js/releases/tag/v2.0.0),
  [issue #7488](https://github.com/processing/p5.js/issues/7488)).
- **Take for Toolglass:** the *instance-per-embed* lifecycle (mount/dispose,
  scoped listeners) and explicit resize handling. **Leave:** the ambient
  unbounded draw loop (our clock is finite and exact-rational) and the huge
  imperative API surface (we ship scene *data*, validated fail-closed).

## 2. Strudel (and the Tidal pattern model)

- **Pattern core vs renderer:** a pattern is a queryable value ("ask what
  events happen over a cycle"); the WebAudio renderer is a separate package —
  core never touches audio directly
  ([strudel.cc/reference](https://strudel.cc/reference/),
  [technical manual](https://strudel.cc/technical-manual/repl/)). This is the
  same separation as Simon's `check → plan → run` + host-only effects.
- **Source-linked live feedback:** the REPL transpiles syntax sugar and chains
  `withMiniLocation` so **source locations ride along to the scheduler**,
  enabling real-time highlighting of which pattern elements influence the event
  currently playing ([Strudel Technical Manual](https://github.com/tidalcycles/strudel/wiki/Technical-Manual)).
  Direct analogue: Simon keeps *original node spans* — span-linked diagnostics
  and playhead-linked source highlighting are the natural next step.
- **Evaluation model:** full `evaluate` and incremental `evaluateBlock` (labeled
  blocks updated independently). Their evaluation path uses JS `eval` after
  transpilation — **explicitly not adoptable** under our no-eval/no-Function
  invariant; our substitute is bounded worker execution of the genuine
  checker/planner.
- **Take for Toolglass:** (a) pattern-as-data with query semantics, (b) source
  location propagation → live highlighting, (c) block-level incremental
  re-evaluation as a *bounded* idea. **Leave:** eval-based REPL, implicit
  cycle/lookahead scheduling internals.

## 3. Idyll

- **Reactive documents:** markup for interactive articles where **reactive
  variables** connect prose to parameterized components; readers manipulate
  controls and text/graphics respond (Idyll Studio, UIST 2021,
  [ACM](https://dl.acm.org/doi/fullHtml/10.1145/3472749.3474731);
  [CJ 2017 paper](https://cj2017.northwestern.edu/documents/idyll-cj2017-paper-15.pdf)).
- **Structure/implementation split:** the document model separates article
  structure from component implementation; documents can be *reflective*
  (inspect/modify their own program at runtime).
- **Take for Toolglass:** the "1980s magazine type-in program as living
  article" aesthetic maps to Idyll's model: prose + bounded host controls
  (our plan `Config` knobs) + embeds as components. Reactive binding must stay
  **data-only** (config values into `plan()`), never code injection.

## 4. Bret Victor — interactive computing

- **Immediate connection** is the stated principle: "Creators need an immediate
  connection to what they create… if you make a change… you need to see the
  effect of that immediately" (Inventing on Principle, 2012,
  [transcript](https://blog.ezyang.com/2012/02/transcript-of-inventing-on-principleb/)).
- **Tangle / reactive documents** (Explorable Explanations, 2011): numbers in
  prose are *scrubbable*; dragging recomputes everything downstream — reading
  and manipulating become one act
  ([overview](https://www.maartenlambrechts.com/2015/03/04/the-rise-of-explorable-explanations.html)).
- **Learnable Programming** (2012,
  [worrydream.com/LearnableProgramming](https://worrydream.com/LearnableProgramming/)):
  systems should let learners *see values* and keep a visible link between code
  and its output; invisible state is the enemy.
- **Stop Drawing Dead Fish** (2012): the medium itself should be dynamic —
  art as captured dynamics, not dead artifacts
  ([SF SIGGRAPH](https://san-francisco.siggraph.org/2012/05/25/stop-drawing-dead-fish/)).
- **Take for Toolglass:** scrub/step controls over exact time (our seek on the
  finite shared clock), always-visible value readouts (our status lines show
  exact rational `t`, frame indices, states), and change→effect immediacy as
  the acceptance test for every mechanism (our debounced bounded re-eval).

## Cross-system synthesis

| Concern | p5.js | Strudel | Idyll | Victor | Round 3 mechanism |
|---|---|---|---|---|---|
| Unit of embedding | instance mode | REPL block | component | reactive doc | `embed.js` (mount/dispose, a11y) |
| Time | ambient draw loop | cycle queries | — | scrubbing | `shared-clock.js` (finite, exact rational, injected host time) |
| Change → effect | instant redraw | block re-eval | reactive vars | immediate connection | `edit-session.js` + `bounded-runner.js` |
| Effects boundary | canvas API | WebAudio renderer pkg | components | — | Simon `check/plan/run`, host grants (genuine) |
| Seeing values | console | event highlight | bound prose | value readouts | status lines + exact-rational traces |
| Safety | trusted sketches | trusted REPL (eval) | trusted author | — | `safe-dom.js` fail-closed + bounded worker |

**Sources (fetched 2026-12-17):** p5.js v2.0.0 release notes & issue #7488
(github.com/processing/p5.js); Strudel REPL technical manual (strudel.cc,
github.com/tidalcycles/strudel wiki); Idyll Studio UIST 2021
(dl.acm.org/10.1145/3472749.3474731) and Idyll CJ 2017 paper; Bret Victor,
"Inventing on Principle" transcript (blog.ezyang.com), "Learnable Programming"
(worrydream.com), "Explorable Explanations" coverage
(maartenlambrechts.com), "Stop Drawing Dead Fish" (san-francisco.siggraph.org).
