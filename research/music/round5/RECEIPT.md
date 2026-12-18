# RECEIPT — SIMON-MUSIC-005 (Round 5)

- **Tested code SHA:** `e308ad7b16b28a92a2d83f0f3df205bfc4801d57` (this receipt is added in the following commit; no code changes between)
- **Branch:** `research/music` · **Parent:** Round 4 `5b5ab30ec12203a0b3ca2eb1bf30efd4d47bbced` (prior rounds untouched)
- **Packet:** SIMON-MUSIC-005 — native creative vocabulary and musical dogfood (Matthew / Lucy)
- **SUT directly tested:** clean archive snapshot of production `641045cc3490e73ce25e8943ee4b017360be93cf` (`git archive` → `tsc`, exit 0; dist JS hashes matched prebuilt production dist). Production worktree had uncommitted `src/core/modules.ts` edits during observation; those were **not** tested or claimed. No production edits/merges/other worktree writes/paid calls/downloads.
- **Status: COMPLETE** (packet evidenced; recommendations in `RECOMMENDATIONS.md`)

## Commands & actual results

```powershell
$env:SIMON_MUSIC5_SUT_ROOT = "$env:TEMP\simon-music5-sut-641045c"
node --test research/music/round5/prototypes/music5.test.mjs   # 10 pass / 0 fail (~565 ms)
node research/music/round5/prototypes/dogfood.mjs --sut-root="$env:SIMON_MUSIC5_SUT_ROOT" --sut-head=641045cc3490e73ce25e8943ee4b017360be93cf --sut-source="clean git archive 641045c snapshot built with tsc" --sut-clean
node research/music/round5/prototypes/bench.mjs --sut-root="$env:SIMON_MUSIC5_SUT_ROOT"
```

- All three pieces and selftest: check `valid`, plan `ok`, deterministic repeated plans, **0 oracle differences**, 0 actions, fuel/alloc/depth within limits.
- Selftest: fuel 3,192 / alloc 254 / depth 4; independent oracle matches all 12 fields.
- Piece 1 Metric Survey: 4 tracks / 18 events, fuel 6,384 / alloc 606 / depth 5, presentation `musical_pattern` valid; piece 2 Pulse Grid: 4 tracks / 44 events (perc 16 = 11 notes + 5 rests), fuel 9,524 / alloc 1,165; piece 3 Nineteen Bells: 4 tracks / 20 events, all tuning `19-edo`, fuel 7,300 / alloc 651.
- Native vocabulary pack: 7,984 B, 190 lines, 45 defs (19 types + 26 fns), no top-level `let`, no host effects; extends production with arbitrary-shape scale chords, octave-nearest/register-leap-bounded per-voice assignment, note grids, diatonic motif ops, exact-tick metric accents, phrase arch, exact rational gate articulation.
- Transactional dogfood on piece 1 through clean `SessionManager`: restore/plan 104 → replace `fn piece_tempo` 112 → plan 112 → stale `STALE_REVISION` → invalid define `validation_error` with unchanged revision → undo 104 → redo 112 → export direct plan equivalence (10,145 B, sha256 `47e23003…`), effectsAdded 0.
- Negative probes observed: `INEXACT_TICK_CONVERSION` (1/3 at ppq 4), `INVALID_RANGE` (infeasible bounded voice), `INVALID_ARGUMENT` (5 tracks; chord velocity 1.2).
- Production baselines read-only: `demo_02` fuel 422 alloc 124; `demo_03` fuel 1,800 alloc 527.
- **Dogfood finding:** `musical_pattern` resolves valid with text fallback but `renderPermitted:false` under console grants because it requires `music.tone` (console grants `console.play_tone`); exhibit grants grant `music.tone` and permit rendering. Recorded for Antigravity/Lucy.

## Honest limitations

- Native helper `voice_lead_bounded` is **tone-order aligned** per-voice octave-nearest with register/leap bounds, not a permutation-optimal constrained solver (Round 4 DP remains the reference); infeasible bounds surface as `INVALID_RANGE` from `clamp` because 641045c has no Option/Result variants.
- Metric accents require exact integer ticks at explicit PPQ (`1/3` at ppq 4 rejects); no silent rounding.
- Score schema lacks gate/envelope/ADSR fields; articulation is exact rational duration shortening; synthesis/audio audition remains host-side (none claimed).
- Native module/import syntax not available yet: pack is concatenated/restored source; SessionManager drops top-level `let` with `on` handlers (pack uses replaceable `fn`). Production dirty worktree not tested; prebuilt dist and clean snapshot matched by JS hashes.

## Provenance / handoff

Roadmap `ace6696:docs/SIMON-0.1-ROADMAP.md`; REPL direction docs `8b5d984`; production receipt `641045c`; prior rounds 1–4 in this lane read and preserved; sources/licences in `SOURCES.md`. No live Antigravity session used; contract/fixtures recorded in `RECOMMENDATIONS.md` (R1–R7) for Lucy to route. Committed traces/artifacts under `research/music/round5/artifacts/`.
