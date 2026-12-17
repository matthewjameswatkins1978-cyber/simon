# FINDINGS — research/graphics/round3 (SIMON-GRAPHICS-003)

What the study plus the working prototypes actually establish. Each finding
says what is experimentally evidenced (tests/artifacts/screenshots in this
lane) versus analysis.

## F1. Immediate connection is achievable within the bounds. [EXPERIMENT]

Victor's principle ("see the effect immediately") and Simon's determinism
bounds are not in conflict. The measured loop in this lane: type → debounce
(300 ms, coalescing) → bounded worker running genuine `check/plan/run` (4 s
budget) → fail-closed scene rebuild → clock seek. `edit-session.test.js`
proves N rapid edits produce exactly 1 check and stale results never reach the
UI; `bounded-runner.test.js` proves a runaway evaluation is **terminated at
budget** (real node:worker_threads, 8 s busy-loop vs 150 ms budget, measured
< 3 s wall). The scene cannot be corrupted by bad source: refused scenes leave
the previous frame intact (embed test) and hostile payloads produce zero DOM
(safe-dom tests).

## F2. One exact finite clock can drive many independent views. [EXPERIMENT]

`shared-clock.js` fans one pre-synthesised, exact-rational frame plan out to N
subscribers. Round 2 proved exact time for one playback session; round 3 shows
the same clock simultaneously driving (a) a motif view, (b) a timeline ribbon,
(c) an audio note scheduler, with per-subscriber error isolation and detach.
Screenshots show both embeds reporting the identical `t = 1 · frame 13/28`
after one seek, and both reaching the terminal `finished` state together
(`t = 9/4`). Disposing one embed leaves the other running (test).
Contrast: p5's ambient `draw()` loop is unbounded and per-sketch; a shared
finite clock is the stronger artifact for articles — the piece *ends*.

## F3. The view must own no transforms. [EXPERIMENT]

Round 2's isolation contract extended cleanly: the ribbon view and motif view
of the same pattern differ only in scene function; both derive from the same
`{value, duration}` segments with exact prefix-sum onsets (fixture reused
read-only from round2). Transform-invariance tests remain green through the
new views. This is the practical shape of "one pattern drives geometry, notes,
finite animation" (SIMON-005 Stage 2 requirement).

## F4. Safe rendering is a validate-then-build pipeline, and it scales to DOM. [EXPERIMENT]

Round 2 proved fail-closed SVG strings. Round 3 builds live DOM **from the
validated descriptor only** — `createElementNS`/`createTextNode`, never HTML
string parsing (source-scan test) — and the same hostile probes behave
identically: attribute smuggle refused (container untouched), `<script>` labels
become inert text nodes (verified in serialisation: `&lt;script&gt;`), raw `d`
path data refused, caps preflighted. `evidence/safe-dom-serialised.json` records
probe outcomes with the exact serialised output.

## F5. Audio can be opt-in, bounded and clock-driven without a scheduler. [EXPERIMENT]

`audio-gate.js`: zero audio objects exist until a **trusted** gesture enables
them (synthetic events refused — tested); the engine factory is called exactly
once per enabled cycle (and the call count never lies, even when the engine is
malformed); note counts are hard-capped per tick (16) and per session (256);
clock cancellation stops all sound. The demo's Web Audio engine is deliberately
crude — per-tick approximate timing is labelled DOGFOOD; exact scheduling
intent is the clock trace (`evidence/shared-clock-trace.json`).

## F6. The genuine Simon pipeline already provides the explore/tinker loop. [EXPERIMENT]

The byte-exact SIMON-004 exhibit program runs through genuine `check → plan →
run` (bundle compiled from `a470c61`, PROVENANCE.json) and is **deterministic**
(identical SVG bytes across runs) and **config-reactive** (rotate/reverse
change only the plan input). The plan boundary refuses bad config with zero
side effects. That means "tinker" needs no new language features: bounded host
controls feeding `plan()` *is* the reactive-document mechanism (Idyll-style)
already.

## F7. What must NOT be copied. [ANALYSIS]

- Strudel's eval-based evaluation (violates no-eval/no-Function; the bounded
  worker around the genuine checker is the lawful substitute).
- p5's ambient unbounded draw loop and its broad imperative API (a second
  production playground is explicitly out of scope; scene data + validation is
  the lightweight unit).
- Implicit scheduling/audio authority in the language (host grants stay
  host-owned; audio stays behind the opt-in gate).

## Gaps and non-claims (honest)

- **Simon-P pattern sugar is unimplemented** in any committed foundation at
  commissioning time; all pattern-shaped data in demos is round-2 fixture data,
  labelled MOCKUP. No claim is made about Simon-P ergonomics.
- **Audio listening** is human dogfood only; the machine evidence is the gate
  policy tests and the exact clock trace.
- **The worker demo under headless capture** (`--virtual-time-budget`) expires
  the 4 s budget before the real worker answers — see
  `evidence/round3-01-worker-timeout.png`, which honestly shows the WORKER_TIMEOUT
  refusal contract firing in-browser; the genuine scene capture
  (`round3-01-freeze.png`) uses the labelled `#inline` deterministic path.
- **Editor affordances** (syntax highlighting, span-linked diagnostics à la
  Strudel `withMiniLocation`) are recommendations, not implemented here.
- Interactive feel is not machine-verified: live playback, scrubbing and audio
  are dogfood (see RECOMMENDATIONS §human-dogfood).
