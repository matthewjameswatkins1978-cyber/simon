# EXPERIMENTS — research/graphics/round5 (SIMON-GRAPHICS-005)

Commands from the repository root; Node v24.19.0; Windows 11; Edge 160
headless. Local evidence only: no hosted CI, no paid calls, no downloads,
nothing outside `research/graphics/round5/`.

## E1 — Mechanism tests (primary evidence)

```
node --test "research/graphics/round5/prototypes/lib/*.test.js"
```

**Observed: 28 tests, 28 pass, 0 fail, ~137 ms.**

| File | Tests pin down |
|---|---|
| `session-engine.test.js` (7) | ctx/bounds validation; session×gen tagging; **scoped `cancelAfter` (time window × session; sounding + other sessions untouched)**; `genBelow` generation scoping; `stopSession` vs `stopAll` honest counts; hard node budget (refused, counted); dispose idempotent + ctx disposed once |
| `scene-store.test.js` (6) | id discipline; **fail-closed validation (refused ops leave the store byte-identical)**; caps; frozen deterministic snapshots; **`planOps` batch atomicity (one bad op refuses all)**; unknown ops/shape refusals |
| `live-set.test.js` (12) | session cap; tagged initial scheduling; **bar-boundary commit exactly-once with scoped cancel of the pre-scheduled boundary beat** (hand timing oracle); stale rejection + supersede counting; **fail-closed swap at submit AND at commit** (old stream continues); **scene/audio cross-modal atomicity**; pause+pending-swap survival; seek-past-boundary commits at seek (documented loss); **tempo change never moves a boundary**; two sessions independent under one engine; **bit-identical deterministic replay**; measured commit cost (printed, 50 ms bound) |
| `reference-oracle.test.js` (3) | **differential: 3-generation swap timeline == naive independent oracle (12/12, zero diffs)**; differential after pause/resume/seek == oracle; oracle refuses bad decompositions (overlap/shape) |

## E2 — Full-lane regression (rounds 3 + 4 + 5)

```
node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js" "research/graphics/round5/prototypes/lib/*.test.js"
```

**Observed: 127 tests, 127 pass, 0 fail** (72 + 27 + 28), ~330 ms. Rounds 3–4
unmodified except one round-5-side import path fix (no round-3/4 file changed).

## E3 — Deterministic artifacts

```
node research/graphics/round5/prototypes/emit-artifacts.mjs   # run twice
```

Byte-identical both runs: `live-trace.json` (scripted 2-session performance
with swaps/stale/pause/resume/tempo/seek; `deterministicReplay: true`) and
`scenario-oracle.json` (`match: true`, `duplicateOrMissingDifferences: 0`).

## E4 — Browser measurements (real audio clock, headless Edge 160)

```
node research/graphics/round5/prototypes/measurement/serve.mjs   # 127.0.0.1:8349
cmd /c ""%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" ^
  --headless --disable-gpu --autoplay-policy=no-user-gesture-required ^
  --dump-dom http://127.0.0.1:8349/round5/prototypes/measurement/measure-live.html > dump.html"
```

Delayed-load capture (`/slow?ms=22000` holds `load` open; real time, no
virtual-time budget). Extracted: `evidence/measured-live.json`.

**Observed (this machine):**

| Metric | Transactional (t1+t2, one engine) | Simple baseline |
|---|---|---|
| Swaps / stale / rejects | 3 / 1 (`STALE_GENERATION`) / 0 | 1 (no generation check) |
| Duplicates | 0 / 0 | 0 |
| Nodes destroyed at swap | 2 scoped cancels (boundary pre-schedules only) | **5 killed by global stopAll** (incl. sounding) |
| Live coverage over the span | 15/16 (t2, gap-free at swaps) | 11/16 |
| Global stops | 0 | 1 |
| Commit tick cost | **0.6 ms max** | (uninstrumented) |
| Tick jitter (25 ms driver) | max 40 ms, p95 32 ms | same rig |

t1's beat gap [9, 20] is the measured **seek** (documented loss), not a swap
defect. First baseline run never swapped (trigger bug `pos >= cursorBeat`
unreachable) — measured, fixed, recorded as a negative result (FINDINGS F3).

## E5 — Mutation discipline (Threadmoth)

All edits to existing files via Threadmoth: ~20 committed mutations (result-
contract consistency, `positionAt` result-record unwrap — a real silent-failure
bug found by probe, baseline trigger fix, test-oracle corrections, import path
depth fixes ×2, harness analysis-ordering fix). One TARGET_NOT_FOUND from
shell quoting retried correctly; one PS quoting failure retried with doubled
quotes. A page-level error trap was added to the measurement harness after the
first silent capture failure (evidence discipline: make failures observable).

## E6 — Direction and provenance

- SIMON-REPL-001: document absent from every accessible repo (same finding as
  the mathematics lane, `world2.mjs`); direction recovered as deterministic
  engines driven by ordered replayable inputs and implemented literally
  (generation-ordered revisions, bit-identical replay).
- Sources cited in README (Wilson 2013; W3C Web Audio 1.1; web-audio-api #340).
  All code original to this lane (MIT conventions); no GPL/AGPL material
  (Tidal/Strudel not consulted for code); round-4 modules reused read-only.
