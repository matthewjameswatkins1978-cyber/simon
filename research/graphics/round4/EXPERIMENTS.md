# EXPERIMENTS — research/graphics/round4 (SIMON-GRAPHICS-004)

All commands from the repository root (`F:\Projects\simon-research-graphics`),
Node v24.19.0, Windows 11, Edge 160 headless. Local evidence only: no hosted
CI, no paid calls, no downloads; nothing written outside `research/graphics/round4/`.

## E1 — Mechanism tests (primary evidence)

```
node --test "research/graphics/round4/prototypes/lib/*.test.js"
```

**Observed: 27 tests, 27 pass, 0 fail, ~110 ms.** Coverage map:

| File | Tests pin down |
|---|---|
| `tempo-map.test.js` (8) | exact `60/bpm` rationals; fail-closed construction (empty/too many/first-not-zero/non-increasing/non-positive tempo/bad pairs); 120 bpm hand oracle; **120→60 bpm hand oracle incl. continuity at the anchor and extrapolation**; exact round trips across 3 segments; thirds exact; negative/bad-pair refusals; **loud overflow refusal (never a wrong number)** |
| `lookahead-scheduler.test.js` (12) | option validation; **half-open window: exactly-once across overlapping ticks**; exact rational→audio times (< 1e-9 vs hand oracle); pause freezes position + resume re-anchors (hand oracle); seek cancels future + resyncs; **tempo change preserves position and reschedules under the new map** (hand oracle); **stop leaves zero active engine nodes** + restart; deterministic traces; dense window refused before scheduling; **bad note refuses the whole window (no partial/double-schedule)**; stream/shape refusals; state machine + backwards-clock refusal |
| `av-sync.test.js` (7) | map/fps/total validation; frame plan == shared-clock convention (28 frames for 9/4 @ 12); audio→beat oracle across tempo change (hand-derived); finite terminal frames; **independent subscribers, identical frames, error isolation, detach**; drift estimator recovers 0 ppm offset case and **+100 ppm synthetic exactly**; degeneracy/shape refusals |

## E2 — Full-lane regression (round 3 + round 4)

```
node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js"
```

**Observed: 99 tests, 99 pass, 0 fail** (72 round-3 + 27 round-4), ~333 ms.
Round 3 mechanisms unchanged (no round-3 file was modified in this round).

## E3 — Deterministic artifacts

```
node research/graphics/round4/prototypes/emit-artifacts.mjs   # run twice
```

Byte-identical output both runs (printed SHA-256 prefixes equal):
`lookahead-trace.json` — scripted session (start, double tick, tempo change,
seek, stop) against the fake clock with `deterministicRestart: true`;
`tempo-oracle.json` — 6 hand-derived cases, `differences: 0`.

## E4 — Browser measurements (real time, headless Edge 160)

```
node research/graphics/round4/prototypes/measurement/serve.mjs   # 127.0.0.1:8348
cmd /c ""%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" ^
  --headless --disable-gpu --autoplay-policy=no-user-gesture-required ^
  --dump-dom http://127.0.0.1:8348/round4/prototypes/measurement/measure.html > dump.html"
```

The page delays `load` with a `/slow?ms=16000` image so the ~13 s real-time
program completes before `--dump-dom` fires (no `--virtual-time-budget` — it
would distort every clock under test). Extracted JSON:
`evidence/measured-av-sync.json` (raw dump: `measured-av-sync.dump.html`).

**Observed (this machine, headless, 48 kHz, context running):**

| Measurement | Result |
|---|---|
| Latency | `baseLatency` 10 ms; `outputLatency` 0 (null sink — headless artefact) |
| Host↔audio drift (74 samples / 8 s) | **−945 ppm**, offset 243 ms, **max residual 83 ms** (render-quantum quantization: gaps cluster at 21.33 ms = 1024/48000 s) |
| Two-AudioContext spread | **0 → 21.3 ms (18.7 ms divergence over 8 s)** |
| setInterval(25 ms) driver | 100 ticks; worst gap 32 ms; 6 notes; **1 late note** (min margin −32 ms); 0 duplicates; conversion error 0 |
| requestAnimationFrame driver | 151 ticks; worst gap 21.3 ms; 6 notes; **0 late notes** (min margin 0 ms); 0 duplicates; conversion error 0 |
| av-sync in-browser sanity | beat 8 at audioSec 4 → frame 96, exact oracle **pass** |

Caveat recorded in FINDINGS §F5–F6 and Limitations: null audio sink,
quantized clock, one run per strategy — methodology is the deliverable; product
figures need real-hardware re-measurement.

## E5 — Mutation discipline (Threadmoth)

All edits to existing files went through Threadmoth: 10 committed mutations in
this round (scheduler two-pass restructure via the JSON request route, return-
contract consistency across two modules, test-oracle corrections, harness API
fixes, generator fix). One self-review defect fixed before testing (partial-
window scheduling → double-schedule risk) and two caught in review (stale
cursor report, unvalidated note pairs). All certificates retained in session
evidence; no refusals in this round beyond benign shell-quoting retries.

## E6 — Cross-lane coordination

- Integration register (`F:\Projects\simon\docs\SIMON-005-RESEARCH-INTEGRATION-REGISTER.md`)
  reviewed: this commission == Register Commission 1; its expected deliverable
  (dependency-free scheduler + deterministic fake-AudioContext suite, pause/
  resume/seek resync, zero leaked nodes on stop) is covered by E1.
- Genuine dependency surface pinned read-only from `exhibit/lib/*.ts`:
  `AudioEngineLike.scheduleNote({hz, at: RatValue, duration: RatValue, gain})`,
  clock states `ready|running|paused|finished|cancelled`; the prototype engine
  note carries both exact rationals (`atBeat`, `duration`) and converted audio
  seconds (`atSeconds`, `durationSeconds`) for direct adaptation.
- **Workshop Board message to Antigravity is UNSENT/PENDING** (Basic Memory
  bridge degraded at run time — own outbox unreadable). The three dependency
  questions (note shape confirmation, JS-vs-TS delivery, tempo-map ownership)
  are carried in RECOMMENDATIONS §open-questions and in the report to Lucy for
  relay. Board send will be retried at the end of the round.
