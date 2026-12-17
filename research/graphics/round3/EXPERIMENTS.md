# EXPERIMENTS — research/graphics/round3 (SIMON-GRAPHICS-003)

All commands from the repository root (`F:\Projects\simon-research-graphics`),
Node v24.19.0. Local evidence only; no hosted CI, no paid compute, nothing
outside `research/graphics/round3/` written (one accidental excursion, repaired
— see E5).

## E1 — Mechanism tests (primary evidence)

```
node --test "research/graphics/round3/prototypes/lib/*.test.js"
```

**Observed: 72 tests, 72 pass, 0 fail, ~330 ms** (65 mechanism + 7 genuine
Simon). Coverage map:

| File | Tests pin down |
|---|---|
| `shared-clock.test.js` (13) | finite pre-synthesised plan at exact rationals; host-driven monotone ticks; terminal finish with **no synthesis after**; terminal cancel + tick refusal; deterministic restart; multi-subscriber fan-out identical frames; throw-isolation per subscriber; detach silences; attach id/capacity validation; seek refused while running; non-finite host time refused; **source scan: no ambient clock/randomness/timers** |
| `safe-dom.test.js` (10) | valid scene → responsive SVG nodes (viewBox + width=100%); text as inert nodes, escaped on serialisation; **F05 probes refused with container untouched** (attribute smuggle, raw `d`, bad colour, NaN/OOB, unknown tags); `<script>` label inert; caps preflighted (501 elements, 65-char text); hostile batch = clean refusal or escaped output; **source scan: no HTML string parsing** |
| `embed.test.js` (11) | dependency validation; a11y structure (role/aria-label/tabindex/figcaption/aria-live/toolbar labels); transport buttons + aria-pressed; keyboard Space/K/S/R/arrows; stepping pauses first; **dispose idempotent, silences everything, clears container**; **two embeds on one clock dispose independently**; reduced-motion honoured + labelled; refused scene keeps previous frame + reports refusal; resize re-render with released observer; mount one-shot |
| `bounded-runner.test.js` (11) | fail-closed payload policy (functions/cycles/class instances/depth/oversize refused); happy path; RUNNER_BUSY (single flight); **timeout → terminate + WORKER_TIMEOUT**; cancel → terminate + WORKER_CANCELLED; crash → WORKER_CRASH; malformed messages ignored + counted; unclonable/too-large refused pre-post; dispose; **REAL node:worker_threads: quick task OK; 8 s busy-loop terminated at 150 ms budget (< 3 s measured)** |
| `audio-gate.test.js` (11) | no engine before opt-in; untrusted gestures refused; trusted gesture = one engine, honest factory count; malformed engine refused (count does not lie); nothing scheduled while muted; per-tick (16) + per-session (256) caps; invalid notes refused, mapper errors isolated; cancel → stopAll; disable → dispose + re-enable; attach/dispose cleanliness; option validation |
| `edit-session.test.js` (9) | N rapid edits → 1 check (coalescing); stale results dropped (newest wins, counted); cancel clears pending + invalidates in-flight; oversized source refused locally (checker never called); checker reject/throw isolated, session survives; checkNow immediate; unsubscribe + listener error isolation; option validation; source scan |
| `simon-genuine.test.js` (7) | bundle surface + provenance banner pinned to `a470c61`; exhibit program checks valid and runs to cross-media actions; **deterministic identical SVG bytes**; rotate/reverse change only plan input; broken source → diagnostics, zero actions; bad config → clean plan refusal, no run; `describe()` compact surface |

## E2 — Deterministic artifact generation

```
node research/graphics/round3/prototypes/emit-artifacts.mjs   # run twice
```

Both runs byte-identical (printed SHA-256 prefixes equal, verified again via
Get-FileHash): `motif-t0/t1.svg`, `ribbon-t0/t1.svg`,
`shared-clock-trace.json` (runA == runB ⇒ deterministic restart),
`simon-genuine-run.json` (base vs rotated SVG hashes differ),
`safe-dom-serialised.json` (probe outcomes + exact serialisations).

## E3 — Genuine Simon provenance

- Source: `git archive a470c61 src` (read-only) from this worktree's own
  object store → esbuild 0.28.2 → `prototypes/vendor/simon-bundle.js`
  (173,795 B, sha256 `72a8b35e…`); `PROVENANCE.json` records commit, tool
  version, hash. Rebuild: `node .../vendor/build-simon-bundle.mjs`
  (needs esbuild from the sibling simon checkout's node_modules).
- Fixture: `prototypes/fixtures/exhibit-cross-media.simon` verified
  **byte-identical** to the git blob: `git hash-object` =
  `git rev-parse a470c61:examples/exhibit_cross_media.simon` =
  `f9ec88085e600f18ae519bab94614bcfc0df328b`.
- Not used: the `F:\Projects\simon` working tree (mid Simon-P work at
  `73131a2` + dirty at commissioning) — deliberately untouched and unreferenced.

## E4 — Browser captures (headless Edge over the local dev server)

```
node research/graphics/round3/prototypes/demos/serve.mjs      # 127.0.0.1:8347
msedge.exe --headless --disable-gpu --hide-scrollbars --window-size=1250,1000 \
  --virtual-time-budget=8000 --screenshot=evidence/....png <url>
```

| Capture | URL hash | Observed in the inspected image |
|---|---|---|
| `round3-01-freeze.png` | `#inline&freeze=1` | genuine Simon scene (turtle segments + keyframe dots) at `state: ready · frame 13/49 · t = 1`; diagnostics `valid — no diagnostics`; controls + badges present |
| `round3-01-autoplay.png` | `#inline&autoplay` | finite terminal state: `state: finished · frame 49/49 · t = 4 (finished)` |
| `round3-01-worker-timeout.png` | `#freeze=1` | the WORKER_TIMEOUT refusal contract firing in-browser: `refusal [WORKER_TIMEOUT]: bounded worker: budget 4000ms exceeded`, scene empty by design of fail-closed refusal. (Under `--virtual-time-budget` the 4 s budget expires before the real worker answers; in normal browsing the evaluation completes in well under a second.) |
| `round3-02-freeze.png` | `#freeze=1` | TWO independent embeds (motif + ribbon) over ONE clock, both `frame 13/28 · t = 1`; audio status `muted — no AudioContext exists until you opt in` |
| `round3-02-autoplay.png` | `#autoplay` | both embeds `state: finished · frame 28/28 · t = 9/4 (finished)` — terminal finish through the shared clock |

Screenshots prove rendering occurred at capture time; live playback, scrubbing
and audio remain human dogfood (RECOMMENDATIONS §human-dogfood).

## E5 — Mutation discipline (Threadmoth) and one repaired lane excursion

All edits to existing files went through Threadmoth (`preview → mutate →
certificate`): 12 committed mutations (comment/literal fixes, attach-order fix,
factory try/catch, test fixes, path fixes), one **TARGET_AMBIGUOUS** refusal
resolved by narrowing with context, one **GENERATED_FILE_REQUIRES_OPT_IN**
resolved via the explicit `allow_generated` JSON request, one **SCHEMA_INVALID**
corrected (operation envelope), and one **OPERATION_UNSUPPORTED** (filesystem
lifecycle in a transaction) resolved by guarded single-file operations.

Repaired excursion: the first `emit-artifacts.mjs` run wrote its outputs one
level high, into the pre-existing **round-1** `research/graphics/evidence/`
directory. Detected via directory listing (round-1 PNGs visible), fixed the
generator path (Threadmoth), and removed exactly the 7 generated files via 7
guarded `delete_file` requests with pinned SHA-256 (all APPLIED; the round-1
PNGs were never touched). Post-repair `git status --porcelain` shows only
`?? research/graphics/round3/`.

## E6 — Test-side failures found and fixed during development

First full run: 54/65 — 11 failures, all diagnosed before any fix: 6 test-side
(spy `this` binding, batch container reuse, one wrong expectation), 2
source-scan false positives (banned literals inside my own comments), 1
error-precedence improvement in `shared-clock.attach`, 1 payload-policy
expectation split (UNCLONABLE vs TOO_LARGE), 1 `describe()` misuse (needs a
context argument). One *real library* defect was fixed before testing
(`serializeNode` now escapes quotes in text nodes) and one hardening added
(audio engine factory crash → structured refusal).
