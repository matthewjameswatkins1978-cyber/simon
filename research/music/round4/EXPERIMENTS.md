# EXPERIMENTS — SIMON-MUSIC-004 (Round 4)

Environment observed: Node v24.19.0, win32/x64, branch `research/music`,
parent Round 3 head `1dacaf94ed5e0e39022cd779f284ff83b646934b`. No network,
paid calls, large downloads, new dependencies, production edits, merges, or
other-worktree writes. All new files are under `research/music/round4/`.

## Reproduction commands

```powershell
node --test research/music/round4/prototypes/music4.test.mjs   # 15 tests
node research/music/round4/prototypes/example.mjs              # 3 pieces: traces + gitignored WAVs + live variant
node research/music/round4/prototypes/bench.mjs                # local medians, bounds, caps
```

## Test evidence [X]

**15 pass / 0 fail** (observed `duration_ms` 165–176 ms across runs).

1. `common`: Event contract keys/validation (onset≥0, gate≤duration, explicit
   tuning), deterministic order-insensitive 64-bit FNV-1a digest, tuning clone.
2. `voices` validation/constraints: duplicate id, initial step outside register,
   >6 voices rejected, >8 candidates/pair rejected (101-candidate range refused),
   C→Am baseline `[60,64,69]` cost 2 with 1 register violation vs constrained
   `[57,60,64]` cost 10, order/maxLeap infeasibility.
3. `voices` differential oracle: 120 seeded cases (40 × S=12/19/31, 1–4 voices)
   → **85 feasible / 35 infeasible, 0 mismatches**, max actual transitions 236,
   **0 bound violations** (checked with separate count run and assertions).
4. `voices` baseline-feasible property: 40 seeded loose cases; whenever baseline
   violations empty, constrained is feasible and equal optimal cost.
5. `voices` progression: I–vi–IV–V etude constrained cost 17 vs baseline 9 with
   2 register violations; total states 20 ≤ bound 144, cost 17 ≤ bound 40;
   infeasible progression reports `failedAt=1` with partial movement.
6. `motifs` differential oracle: 14 base×op combinations (2 base motifs incl.
   19-EDO, ops across transpose/invert/retrograde/augment/rotate/diatonic in
   explicit S), 0 mismatches; duration/value invariants; retrograde²/invert²;
   diatonic shift by scale length == transpose by S; chromatic rejection.
7. `motifs` sequence: 3 occurrences + 2 gaps → exact total `7/4`; repeat/gap
   bounds and invalid repeat rejection.
8. `articulation`: staccato exact gate `1/2`, marcato `3/4` + accent 1.2,
   duration/onset preserved, explicit tuning propagation, custom gate
   validation, rejections.
9. `envelopes`: exact boundaries `0→0`, `1/8→1`, `1/4→0.5`, `1/2→0.5`, `1→0.5`,
   `9/8→0.25`, `3/2→0`; zero attack/decay/release; 60 seeded envelopes/time/gate
   differential vs independent oracle within 1e-12; rational vs seconds render
   evaluator within 1e-12; reference ranges finite [0,1]; invalid sustain/time
   rejections.
10. `tracker`: 4-track construction/validation, 5 tracks rejected, unknown
    instrument, gate+articulation both rejected, cell beyond pattern duration
    rejected; oracle expansion deep-equal; explicit per-track 19/12-EDO tuning;
    `cellsFromSegments` row grid/rest mapping and off-grid rejection.
11. `live replaceEventWindow`: exact left clip/attack drop/end clip/beyond-end
    drop/untouched boundaries and track isolation; **50 seeded windows**
    differential vs independent naive oracle, 0 mismatches; invalid window and
    replacement-track rejections.
12. `live session`: preview no mutation; stale rejection `STALE_REVISION`;
    invalid edit `INVALID_EDIT` and event-limit `EVENT_LIMIT` atomic with
    unchanged revision/digest; undo/redo revision increments; branch truncates
    redo; history bounded `maxHistory=2` (history size ≤3; undo stops
    `NO_UNDO`); replay of operation log equals live final digest/events/revision;
    input not mutated.
13. `live demo`: etude live window `[1,2)` on `lead`; harmony and pre-window lead
    exact equal; bar-2 lead matches replacement length/steps/onsets; stale edit
    rejected; undo restores exact original digest; redo restores variant.
14. `wav`: RIFF/WAVE/PCM header, sample count/bytes match, deterministic bytes,
    explicit 12/19-EDO tuning changes bytes, missing tuning rejected, 30s bound,
    sample-rate validation, finite peak/rms.
15. `pieces`: 3 ids, exact duration `2/1`; all events have instrument+tuning and
    fit timeline, gate≤duration; deterministic digests; etude 4 tracks/22
    events; pulse 32 rows/4 tracks/46 events (lead10,bass4,arp16,perc16);
    lullaby all 19-EDO/22 events; baseline/constrained numbers as recorded; no
    12-EDO fallback.

Recorded implementation/test issues found and fixed during authoring (teeth):
- Baseline chain in `constrainedProgression` validated previous baseline steps
  as needing to be inside registers, throwing when the unconstrained baseline
  itself left a register; fixed by allowing `validateVoices(..., allowOutside)`
  for violation counting and updating baseline steps without revalidating
  initial-register membership.
- Differential oracle needed rational normalisation for non-reduced products
  (e.g. duration 2/1 × 1/2) to compare canonical Rat records; added norm.
- Test fixture/expectation mistakes corrected: an initial voice outside its
  register; envelopes halfway release time (`9/8` not `5/4`); tracker sorted
  event indices; live clipping fixture attack/onset positions; WAV 30s bound
  needed larger secondsPerUnit. All were test corrections, not softened code.
- `common.mjs` missing re-export of `rIsMultipleOf` for tracker import; fixed.
- `bench.mjs` had literal `\n` typo and `P.M3` instead of imported `M3`; fixed.
- `wav.mjs` stray placeholder import removed.
- Range cap and voice count cap are intentional conservative refusals, observed
  in bench output.

## Example evidence [X]

`node research/music/round4/prototypes/example.mjs` exit 0; artifacts
deterministic across two consecutive runs (all 7 file SHA-256 hashes equal).
Committed traces; WAVs gitignored (`research/music/round4/.gitignore` contains
`artifacts/*.wav`) and regenerated locally.

| Piece id | Duration | Events | Digest | Trace bytes / sha256 | WAV bytes / duration / peak / rms / sha256 |
|---|---|---|---|---|---|
| `constrained_etude` | 2/1 | 22 | `9319b5d317ff7897` | 10,451 / `f57172690ef362fe4754a9c64f683612256ff6930a094b07b5354f6b1ac79674` | 183,794 / 4.167s / 0.8770 / 0.1710 / `f6ea98b3429d0f86a5979e58c74ffd91ba556a7cb0f798ea40c132300277ef99` |
| `glass78_pulse` | 2/1 | 46 | `907ef03d55c16eb8` | 18,016 / `8efc9e8114ca3948b7b8087ab372eab81ef69a15f36071e56098e735f32de539` | 179,202 / 4.063s / 0.6795 / 0.1432 / `3331b93f211f4a5d1d775e3d2604f2c214272a9f9b2d477cbe36befde4649153` |
| `nineteen_lullaby` | 2/1 | 22 | `03ea033469ae4b0e` | 10,007 / `92796f358298b56ddf485f9e4e0eee3925defe508164a12e28030ad0c9cff09a` | 183,794 / 4.167s / 0.6418 / 0.1605 / `6682f52c18c727e5ef10b8f003d7565ad379a684b768cf55e7f8b207c7a6372f` |

Live replacement demo artifact `live_variant.json`: 10,346 B, sha256
`3d342fe2900ff7a84bfd2cdf2fb98fd14508f0fef1d136a3bbd83201579cf9ab`;
window `[1,2)` track `lead`; previewRevision 1; stale `STALE_REVISION`;
commitRevision 2; beforeDigest `9319b5d317ff7897`; afterDigest
`0cf8f55330776465`; undoDigest `9319b5d317ff7897`; redoDigest
`0cf8f55330776465`; replayMatchesLive true.

All WAV audio is **generated offline and not auditioned** by the agent; no
listening/aesthetic audio quality claim is made. WAV files are not committed.

## Microbenchmark evidence [X] (local medians, one observed run)

Command `node research/music/round4/prototypes/bench.mjs`, Node v24.19.0
win32/x64; 5 samples after warmup, median per op; expect run-to-run variation
(e.g., constrained 3v observed 6.65–7.27 µs across runs). Local JS prototype
timings, not Simon fuel counts.

Reported correctness/bounds lines:
- Single transition C major→A minor: baseline cost 2 with 1 violation;
  constrained ok cost 10, states 6 ≤ `worstTransitions` 36, cost ≤
  `worstCostBound` 10.
- Progression I–vi–IV–V: constrained cost 17, baseline 9, baseline violations
  2, states 20 ≤ bound 144, cost ≤ bound 40.
- 6-voice printed bounds for that fixture: `maxCandidatesPerPair=1`,
  `candidatePairs=30`, `worstStates=384`, `worstTransitions=1152`,
  `worstCostPerTransition=48`.
- Refusals observed: range cap (`101 candidates exceeds bound 8`), voice count
  cap (`bounded to 6 voices, got 7`).

| Workload | Median |
|---|---|
| `constrainedVoiceLead` 3v (piece1 chord1) | 6.65 µs/op |
| baseline `compactVoiceLead` 3v | 5.26 µs/op |
| `oracleVoiceLead` 3v (unvalidated DFS) | 1.56 µs/op |
| `constrainedVoiceLead` 6v | 0.0553 ms/op |
| `constrainedProgression` 4 chords / 3v | 0.0628 ms/op |
| `developMotif` 3 ops on 64 segments | 0.0350 ms/op |
| tracker create 64 rows × 4 tracks | 0.1265 ms/op |
| `oracleTrackerEvents` pulse (32 rows) | 0.0368 ms/op |
| `envelopeValueAt` rational | 0.61 µs/op |
| `envelopeValueSeconds` render | 0.29 µs/op |
| `replaceEventWindow` 100 events | 0.1196 ms/op |
| session preview+submit cycle (100 events) | 1.0312 ms/op |
| replay 8-commit session log | 4.6120 ms/op |
| render etude WAV 22.05kHz mono | 121.56 ms/op |

Honest negative observation: on the tiny 3-voice single transition, the
unvalidated exhaustive DFS oracle is faster than the validated DP prototype
(1.56 vs 6.65 µs/op); DP's advantage is the explicit bounded worst case and
6-voice feasibility, not raw speed at v=3.

## Provenance / inputs read (read-only)

- Prior rounds in this lane: `research/music/` Rounds 1–3 docs/prototypes at
  parent `1dacaf94ed5e0e39022cd779f284ff83b646934b`; Round 2/3 helpers imported
  unchanged (`round2/prototypes/segments.mjs`, `round3/prototypes/core.mjs`,
  `round3/prototypes/music3.mjs`).
- SIMON-REPL-001 direction read from `F:\Projects\simon` read-only at commit
  `8b5d98403070ab68aa51ed5e1008ec25471f3542` (branch `repl/transactional-sessions`):
  `docs/SIMON-REPL-ARCHITECTURE.md` (SHA-256 `B7961B83813A4227CE5D2C036EE63F2C9E19545E3D19B1318A9A3586DFF5316E`),
  `docs/SIMON-REPL-001-RECEIPT.md` (SHA-256 `9F37C4E93B575EC01C67A618EFF6A61D3AF6D59C9F94442D32CA0C3FD1B7F20C`),
  and inspected `src/repl/{protocol,presentation,session}.ts` and
  `exhibit/repl.html` read-only. Docs have not changed since `8b5d984`; the
  simon working branch later advanced to `2403bdce3a83fb160a21c6758b90e8c4b0d1f57e`
  (`SIMON-REPL-002`); no production files were modified by this lane.
- `docs/SIMON-LIBRARY-ARCHITECTURE.md` §5 Glass ’78 reference application read:
  SHA-256 `30284150951DA0F528700025373473AF563620527A44971696A1BA924BA3A36E`.
- No live Antigravity session appeared on local intercom during this run; no
  direct message exchange occurred. Handoff contract/fixtures are recorded in
  `RECOMMENDATIONS.md` / `RECEIPT.md` for Lucy.

## Scope limits

- Production `npm test`/`npm run build` not run: no production edits; lane
  isolated under `research/music/round4/`.
- WAVs not committed/auditioned; traces committed deterministic JSON.
- No full DAW/scheduler/audio-node cancellation; live replacement is finite
  event-window revisioning, with host scheduler ownership left to graphics/REPL.
- No new BigInt oracle for rational extras (Round 2 helpers already cross-checked);
  offline WAV synthesis is a simple deterministic retro-wave mix, not a
  high-fidelity instrument model.
