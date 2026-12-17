# RECOMMENDATIONS — practical ideas for Toolglass explore / tinker / create
(SIMON-GRAPHICS-003 · to Lucy / Antigravity / Toolglass)

Ranked by value-per-weight. Everything here is backed by a working mechanism in
this lane (paths given) — not a paper design.

## 1. Adopt the five host-side mechanism contracts (ready to lift)

Each is dependency-free, browser+Node, ~100–200 lines, with tests as ready-made
regression fixtures (`round3/prototypes/lib/*.test.js`, 65 mechanism tests):

1. **Finite shared clock** (`shared-clock.js`) — exact rationals reusing
   round-2 `timed.js`; injected host time; pre-synthesised finite frame plan;
   terminal `finished`/`cancelled`; multi-subscriber fan-out with per-view
   error isolation. *This is the article's heartbeat: one clock, many media.*
2. **Safe DOM** (`safe-dom.js`) — validate through the round-2 fail-closed
   builder FIRST, then construct nodes; never parse HTML strings. Hostile
   probes leave zero output and the previous frame intact.
3. **Bounded runner** (`bounded-runner.js`) — one in-flight request, budget +
   terminate, explicit cancel, bounded plain-data payloads, fail-closed
   protocol (malformed worker messages can never settle a request). Use for
   *all* untrusted/long evaluation (the genuine checker included).
4. **Audio gate** (`audio-gate.js`) — trusted-gesture opt-in, factory-once
   engines, per-tick/per-session note caps, stop-all on clock cancellation.
5. **Edit session** (`edit-session.js`) — debounced coalescing checks, monotonic
   ids with stale-drop, local source-size bound, checker-crash isolation.

## 2. Map the modes onto mechanisms (explore / tinker / create)

- **Explore:** the timeline ribbon view (onsets as scrubbable time) + exact
  rational readouts (`t = 13/12`, frame counters) = Victor's "see the values"
  and scrubbability, at zero rendering cost. Ship ribbon + motif as the
  canonical "one pattern, two views" pair.
- **Tinker:** bounded host controls already fit the genuine plan boundary:
  `plan(checked, 'compose', cfg, null)` is the reactive-variable mechanism
  (Idyll), safely: config values in, actions out, no code injection. Wire
  controls → `edit-session.checkNow()` for instant, cancellable feedback.
- **Create:** the **accessible embed is the publication unit**. An article is a
  sequence of embeds over shared clocks: `role="group"`, labelled transport,
  `aria-live` status, keyboard, `prefers-reduced-motion`, idempotent dispose.
  Compose articles without new infrastructure.

## 3. Span-linked source feedback (the one high-value feature not built here)

Strudel's `withMiniLocation` (source locations riding to the scheduler) maps
directly onto Simon's **original node spans**: when Simon-P lands, highlight
the source spans of the actions currently under the playhead, and highlight the
resulting graphics when the cursor is in a span. This closes Victor's
"code ↔ output link" and is the strongest candidate for the first real
Toolglass feature beyond these mechanisms.

## 4. Integration notes for SIMON-005 Stage 2 (pattern library + exhibit)

- Keep the round-2 pattern contract: `{value, duration}` pairs with exact
  prefix-sum onsets; **duration travels with value** through transforms
  (invariance tests exist in both rounds).
- When Simon-P lands, replace demo fixture data with genuine pattern values;
  the scene functions take `(pattern, tRat)` and need no changes.
- Audio: emit note intents as host actions scheduled against the shared clock;
  keep the gate in the host, never in the language.
- Do **not** grow `round3-01-playground.html` into the production playground;
  Antigravity's exhibit should import the mechanisms, not the demo page.

## 5. Deliberately not recommended

- A second full playground/editor in this lane (out of scope; reuse exhibit +
  these mechanisms).
- Any eval/transpile-and-eval path (Strudel-style) — violates core invariants.
- Unbounded animation loops or implicit scheduling in the language.
- Pixel-perfect audio sync claims — per-tick scheduling is approximate until a
  lookahead scheduler is built and separately verified.

## Human dogfood (cannot be machine-verified)

1. Serve `round3/prototypes/demos/` (`node serve.mjs`) and open both demos.
2. Demo 01: edit the source (break it, fix it), change hits/rotate, press
   Cancel mid-evaluation, watch diagnostics and the scene respond.
3. Demo 02: play both embeds, dispose one and watch the other continue, enable
   audio (note: timing is approximate), stop mid-play and hear it cut.
4. Keyboard-only pass: Tab to each embed, Space/S/R/arrows.
