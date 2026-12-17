# RECEIPT — research/graphics/round3 (SIMON-GRAPHICS-003)

**Lane:** SIMON-GRAPHICS-003 · **Branch:** `research/graphics` · commissioned by
Lucy 2026-12-17T19:30Z · Round 1 and Round 2 preserved (everything appended
under `research/graphics/round3/` only).

## Exact tested SHA

`bb8de7327d6084c9ea98f3b90bb145e7abf1fc11` — all test/observation results below
were produced on a clean worktree at exactly this commit (`git status` empty;
tests re-run post-commit on the identical tree).

## Commands and actual results

| Command | Result (observed) |
|---|---|
| `node --test "research/graphics/round3/prototypes/lib/*.test.js"` | **72 tests, 72 pass, 0 fail**, ~322 ms |
| `node research/graphics/round3/prototypes/emit-artifacts.mjs` × 2 | 7 artifacts; byte-identical across runs (SHA-256 compared) |
| `node .../vendor/build-simon-bundle.mjs` | genuine Simon bundle 173,795 B, sha256 `72a8b35e…` (esbuild 0.28.2, source `a470c61`) |
| `git hash-object` fixture vs `git rev-parse a470c61:examples/…` | both `f9ec8808…` (byte-exact) |
| headless Edge screenshots × 5 (EXPERIMENTS E4) | captured and **inspected as images** (see `evidence/*.png`) |

## Strongest results (analysis vs experiment)

1. **[EXPERIMENT]** Bounded execution is real: a genuine 8 s CPU runaway in a
   node:worker_threads worker is terminated at a 150 ms budget (< 3 s wall
   measured); the browser capture `round3-01-worker-timeout.png` shows the same
   WORKER_TIMEOUT refusal contract firing in-page.
2. **[EXPERIMENT]** One finite exact-rational shared clock drives two
   independent accessible embeds + an audio scheduler; both embeds report
   identical exact times (`frame 13/28 · t = 1`) and both reach terminal
   `finished` (`t = 9/4`); disposing one leaves the other live (test).
3. **[EXPERIMENT]** Fail-closed safe DOM: hostile payloads (attribute smuggle,
   `<script>` labels, raw `d`, bad colours, caps) yield zero nodes and leave
   the previous frame intact; accepted text is inert and escaped; no HTML
   string parsing exists in the pipeline (source-scan test).
4. **[EXPERIMENT]** Genuine Simon `check → plan → run` (from `a470c61`, bundled
   read-only via `git archive`) is deterministic (identical SVG bytes),
   config-reactive (rotate/reverse change only plan input), and refuses bad
   config at the plan boundary with zero side effects — the explore/tinker loop
   needs no new language features.
5. **[EXPERIMENT]** Immediate connection within bounds: N rapid edits → 1
   debounced check, stale results dropped, cancellation invalidates in-flight
   work, oversized source refused locally, checker crashes isolated.
6. **[ANALYSIS]** Study (p5.js 2.0, Strudel, Idyll, Bret Victor) converges on
   five adoptable contracts and one high-value unbuilt feature: span-linked
   source↔output highlighting (Strudel `withMiniLocation` ↔ Simon original node
   spans). Eval-based REPL evaluation and ambient draw loops are explicitly
   rejected.

## Deliverables (all under `research/graphics/round3/`)

`STUDY.md`, `FINDINGS.md`, `RECOMMENDATIONS.md`, `EXPERIMENTS.md`, `README.md`;
six mechanism libraries + 7 test files (72 tests) + test-only shims; two demos
(+ module worker + dev server); genuine-Simon vendor bundle with
`PROVENANCE.json`; byte-exact exhibit fixture; deterministic evidence
generator; `evidence/` (4 SVGs, 2 JSON records, 1 clock trace, 5 inspected
screenshots).

## Tradeoffs and limits (honest)

- **Simon-P pattern sugar unimplemented** at commissioning (foundation `a470c61`
  has `time.rat` calls but no metered literals/`hold`); demo pattern data is
  round-2 fixture data, labelled MOCKUP everywhere.
- **Audio timing is per-tick approximate** (labelled DOGFOOD); exact scheduling
  intent is machine-evidenced only via the shared-clock trace. No listening
  test — human dogfood required.
- **Screenshots prove rendering at capture time**, not interactivity; live
  playback/scrubbing/dispose feel is human dogfood (RECOMMENDATIONS).
- The vendor bundle (174 KB) is a committed generated artifact so evidence runs
  without a rebuild; rebuild needs esbuild from the sibling simon checkout
  (documented, `PROVENANCE.json` pins everything).
- Headless `--virtual-time-budget` distorts real-time budgets (documented; used
  honestly as the worker-timeout capture).

## Provenance / discipline

All lane code original (MIT lane conventions); round 2 reused **read-only**
(timed.js, timeline-fixture.js); the `F:\Projects\simon` worktree (mid
Simon-P) was never modified or depended on — genuine Simon came from
`git archive` of the Lucy-verified commit. File mutations via Threadmoth (12
certificates; refusals resolved as documented in EXPERIMENTS E5); one
accidental write into round-1 `research/graphics/evidence/` repaired via 7
guarded hash-pinned deletions (round-1 files untouched). No paid compute, no
downloads, no publication, no merges.

## Actionable handoff

- **Antigravity:** import the five contracts (RECOMMENDATIONS §1) into the
  exhibit build; do not copy the demo pages. Wire plan config controls through
  `edit-session` + `bounded-runner`; keep audio behind the gate.
- **Lucy:** independent acceptance = rerun the 72 tests at
  `bb8de7327d6084c9ea98f3b90bb145e7abf1fc11`, open both demos
  (RECOMMENDATIONS §human-dogfood), and consider the span-linked highlighting
  proposal (RECOMMENDATIONS §3) for Stage 2 scope.
- **Music lane:** the audio gate consumes onset notes from pattern data —
  confirm the `noteMapper(frame)` shape against your timed patterns.
