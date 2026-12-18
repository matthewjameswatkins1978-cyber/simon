# EXPERIMENTS — SIMON-MUSIC-005 (Round 5)

Environment observed: Node v24.19.0, win32/x64, branch `research/music`,
parent Round 4 head `5b5ab30ec12203a0b3ca2eb1bf30efd4d47bbced`. No network,
paid calls, large downloads, dependencies, production edits, merges, or
other-worktree writes. New files only under `research/music/round5/`.

## Clean SUT snapshot build (read-only source, temp output)

Production `F:\Projects\simon` was at HEAD
`641045cc3490e73ce25e8943ee4b017360be93cf` but had uncommitted edits
(`src/core/modules.ts` etc.) during this round. To avoid claiming behavior of
dirty source we built clean `641045c` from git objects in OS temp:

```powershell
$tmp = Join-Path $env:TEMP "simon-music5-sut-641045c"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
git -C F:\Projects\simon archive 641045c | tar -x -C $tmp
cmd /c mklink /J "$tmp\node_modules" "F:\Projects\simon\node_modules" | Out-Null
Push-Location $tmp; node node_modules/typescript/bin/tsc -p tsconfig.json; Pop-Location
# tsc exit 0; observed dist hashes:
# core/checker c2813b77dcda61d2b98ad9df5490f2c76b459a2d4f910d1806de66da0afcbf75
# pattern d60b49e89eb631c4a5612975c83c21eeea001e145c5f29daa1687d95d0a8a6ac
# music 80513f6118f735b7aa8d9bb913c1e86760a7d6c8346aa6b76dd358098d50570d
# repl/session 50d696dc30681cef8f9a385baf0851aa8fc8db8498b380a95a052142d6c8f626
```

The same four hashes were observed in the prebuilt production `dist` imported
read-only before the dirty source edits (and `dist/src/core/modules.js` absent,
matching `641045c` which has no `modules.ts`); the clean snapshot lacks `.git`
so its build is attributable by source archive commit + hashes.

## Reproduction commands

```powershell
# Against clean snapshot (our verified run):
$env:SIMON_MUSIC5_SUT_ROOT = "$env:TEMP\simon-music5-sut-641045c"
node --test research/music/round5/prototypes/music5.test.mjs        # 10 pass / 0 fail
node research/music/round5/prototypes/dogfood.mjs --sut-root="$env:SIMON_MUSIC5_SUT_ROOT" --sut-head=641045cc3490e73ce25e8943ee4b017360be93cf --sut-source="clean git archive 641045c snapshot built with tsc" --sut-clean
node research/music/round5/prototypes/bench.mjs --sut-root="$env:SIMON_MUSIC5_SUT_ROOT"

# Also passed using production prebuilt dist (read-only): omit SIMON_MUSIC5_SUT_ROOT.
```

## Test evidence [X]

**10 pass / 0 fail** (`duration_ms` ~501 ms clean snapshot; ~544 ms default
prebuilt dist). Each test executes through clean `641045c` `check`/`plan`/
`SessionManager`; no production writes.

1. Direct SUT check/plan succeeds for vocabulary + all three pieces; dist
   symbols present; metrics inside fuel/alloc/depth/action bounds.
2. Selftest matches independent oracle 0 diffs; deterministic; known vectors
   (`chord4 [0,4,7,11]`, `nearest [57,0,0,0]`, `vl_oct/vl_bound cost10
   [57,60,64]`, `vl_19 cost16 [-5,0,6]`, `vl_plain cost154 [9,12,16]`,
   `diatonic [2,5,9]`).
3. Piece 1 oracle 0 diffs, 4 tracks/18 events, presentation role valid +
   textFallback, console-grant renderPermitted false (requires `music.tone`),
   exhibit-grant true, SessionManager plan equals direct state, effectsAdded 0.
4. Piece 2 oracle 0 diffs (including 16 perc events = 11 notes + 5 rests),
   tracks/events/instruments exact, presentation valid, session parity true.
5. Piece 3 oracle 0 diffs, all tracks/events tuning `19-edo`, presentation
   valid, session parity true.
6. Transactional native authoring: restore/planA 104 → replace tempo 112 →
   planB 112 → stale revision `STALE_REVISION` → invalid define
   `validation_error` + unchanged revision → undo 104 → redo 112 → export
   direct plan equals redo state (10,145 B, sha256 `47e23003…`) → effects 0.
7. Negative SUT probes: exact error codes `INEXACT_TICK_CONVERSION`,
   `INVALID_RANGE`, `INVALID_ARGUMENT` (tracks >4; chord velocity >1) with
   type-check valid then plan false.
8. Source portability: prelude no top-level `let`, no host capability calls,
   bytes bounded, definitions ≤128; pieces compact (<4 KB each, assembled
   <12 KB), session definitions 52–54.
9. Baselines: production `demo_02` plan ok fuel 422 alloc 124 6 events;
   `demo_03` plan ok fuel 1800 alloc 527 24 events; pieces inside limits
   (≤19% fuel, ≤12% alloc) with observed exact metrics.
10. Independent oracle sanity: known vectors and reconstructed piece
    structure (tempo 104, piece 2 perc 16 events with 5 rests, piece 3
    19-EDO lead/voice steps).

## Dogfood CLI output [X]

Clean snapshot `641045cc3490e73ce25e8943ee4b017360be93cf` (tsc build exit 0):

```text
prelude bytes=7984 lines=190 defs=45
selftest planOk=true oracleDiffs=0 deterministic=true fuel=3192 alloc=254
piece_01_metric_survey: checked=valid planOk=true oracleDiffs=0 deterministic=true tracks=4 events=18 fuel=6384 alloc=606 presentation=musical_pattern/true
piece_02_pulse_grid: checked=valid planOk=true oracleDiffs=0 deterministic=true tracks=4 events=44 fuel=9524 alloc=1165 presentation=musical_pattern/true
piece_03_nineteen_bells: checked=valid planOk=true oracleDiffs=0 deterministic=true tracks=4 events=20 fuel=7300 alloc=651 presentation=musical_pattern/true
edit tempoValues=[104,112,104,112] stale=STALE_REVISION exportMatches=true
negative probes: inexact_metric_ticks:INEXACT_TICK_CONVERSION, infeasible_bounded_register:INVALID_RANGE, too_many_tracks:INVALID_ARGUMENT, chord_velocity_out_of_range:INVALID_ARGUMENT
```

Committed artifacts (JSON-safe, inspectable):
`artifacts/vocabulary_selftest.json` 1,514 B `8AB3946E…`; `piece_01_metric_survey.json`
7,851 B `896267F4…`; `piece_02_pulse_grid.json` 16,106 B `AA12FC17…`;
`piece_03_nineteen_bells.json` 8,556 B `F531DE7D…`; `dogfood_report.json`
17,433 B `6FC1CDDC…`. Piece/selftest state outputs are deterministic across
runs; `dogfood_report.json` records one observed session run (revision tokens
include incarnation/generation, which vary per session). Source hashes:
prelude `BEF6893E…`, piece1 `30132773…`, piece2 `CF6738E7…`, piece3
`729F9A28…`, selftest `39F37243…`.

## Microbenchmark evidence [X] (local medians, one observed run)

Node v24.19.0, clean 641045c snapshot; 5 timing blocks after warmup; local
timings vary by run:

| Workload | Median |
|---|---:|
| check piece 1 (one observed, includes cold cost) | 21.67 ms |
| plan piece 1 (30×5) | 1.99 ms |
| check piece 2 (one observed) | 13.23 ms |
| plan piece 2 (30×5) | 3.50 ms |
| check piece 3 (one observed) | 7.63 ms |
| plan piece 3 (30×5) | 1.98 ms |
| plan vocabulary selftest (30×5) | 0.70 ms |
| SessionManager open+restore prelude+piece1 (10×5) | 5.86 ms |
| SessionManager bare replace `fn piece_tempo` (10×5) | 8.24 ms |
| SessionManager bare plan execute:false piece1 (20×5) | 5.19 ms |
| plan production `demo_02_first_sounds.simon` (30×5) | 0.38 ms |
| plan production `demo_03_four_voices.simon` (30×5) | 1.67 ms |

Resource table (observed exact): selftest 3,192 fuel / 254 alloc / depth 4;
piece1 6,384 / 606 / depth 5; piece2 9,524 / 1,165 / depth 5; piece3 7,300 /
651 / depth 5; all 0 actions. Default limits: fuel 50,000, alloc 10,000,
depth 32.

## Recorded issues found and fixed while authoring (teeth)

- Simon 0.1 parser does not accept nested record-update base expressions
  (`{ ..seg.value, field: … }` or inline `{ ..ev, value: { ..ev.value, … } }`);
  fixed by binding old nested record to a local and updating a named base
  variable. Native pack pattern documented.
- `on` block handler must return `{ state, actions }`; piece 1 initially
  returned the Score expression directly and failed typecheck; fixed.
- Selftest initially redeclared prelude types (`DUPLICATE_TYPE`); removed.
- Independent oracle initially omitted rest TimedEvents from `pattern.euclid`
  onsets (production `pattern.onsets` includes rest events); production actual
  16 perc events (11 notes + 5 rests) corrected oracle; 0 diffs after fix.
- Negative probe at onset `0` with `1/3` duration did not trigger inexact tick
  (onset 0 is exact); changed to two notes at `0` and `1/3`; then observed
  `INEXACT_TICK_CONVERSION`.
- Two negative probes lacked prelude type aliases and failed at check instead
  of plan; prepended prelude so they type-check then fail closed at plan.
- Production worktree became dirty with uncommitted `src/core/modules.ts` edits
  during observation; built clean `641045c` archive snapshot for direct tests
  and recorded hashes/provenance instead of attributing dirty source.

## Scope limits

- Only clean `641045c` snapshot behavior is claimed; uncommitted production
  `modules.ts` work was not tested, read for claims, or modified.
- No audio output/audition, no live model comparison, no paid calls, no native
  module syntax/import claims, no merge. WAV/audio synthesis remains host-side.
- `dogfood_report.json` is one observed session run; per-run revision tokens are
  not asserted deterministic; piece/trace states, metrics, and oracle results
  are deterministic.
