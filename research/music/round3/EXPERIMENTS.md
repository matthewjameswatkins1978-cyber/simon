# EXPERIMENTS — SIMON-MUSIC-003 (Round 3)

Environment observed: Node v24.19.0, win32/x64, branch `research/music`,
parent Round 2 head `adcb033725776545eb703c08c5bdd86238a20b62`. No network
calls, no paid/API benchmarks, no new dependencies, no production edits, no
other worktrees modified. All new files are under `research/music/round3/`.

## Reproduction commands

```powershell
node --test research/music/round3/prototypes/music3.test.mjs   # 15 tests
node research/music/round3/prototypes/example.mjs              # musical demo + writes example_trace.json
node research/music/round3/prototypes/bench.mjs                # local microbenchmarks + operation counts
```

## Test evidence [X]

**15 pass / 0 fail** (observed `duration_ms` 126–134 ms across runs).

Coverage by test:
1. `core`: Rat extras (`rDiv`, `rFloor`, negative `rMod`, exact multiples),
   canonical/positive validation, Segment/TimedEvent key shapes, negative
   pickup prefix sums, rest value shape, invalid finite/duration rejection.
2. `metricWeight` 4/4: exact weights at 0/1/2/1/4/1/8/1/3, cyclic bars,
   negative pickup, 2-bar wrap.
3. `metricWeight` additive 7/8: exact marks at `0,2/8,4/8`, wrap to next bar.
4. `accentSegments`: timing/steps/kinds preserved, rest `0`, downbeat > offbeat,
   beat equality, `gain=0,scaleGain=0` exact identity, invalid meter rejection.
5. Scale-aware accents: degree round-trips −8…20 in 12/19/31-EDO; chromatic
   `null`; tonic/dominant explicit weights in 19-EDO; octave `+S` invariance;
   finite positive values, timing preserved.
6. Accent invariance: rational duration/meter scaling ×2 exact value match;
   tuning rendering 12/19/31-EDO + just-12 does not mutate pattern; octave
   transposition under matching scale yields identical velocities.
7. `splitPhrases`: short rest internal, `>=breath` splits, exact phrase spans,
   pickup offsets, leading/trailing rest no empty phrase, larger threshold
   merges, zero breath rejected.
8. `shapePhrases`: contour values at exact phrase progress, timing/kinds/rests
   preserved, `amount=0` identity, invalid contours rejected, accent/phrase
   composition both orders agree within `1e-12`.
9. Harmonic scales/chords: 12-EDO major, 19/31-EDO diatonic triads; 4-note
   shapes `[0,2,4,6]` round-trip degrees for negative/positive roots; progression
   spans exact `0,1/2,1,3/2` total `2/1`; invalid duration/interval/shape reject.
10. `voiceLead`: 150 seeded random pairs 1–5 voices vs brute-force permutation
    minimum (0 mismatches); transposition/reflection/scaling laws; fixed cost 26.
11. `compactVoiceLead`: C major → A minor cost 2 `[60,64,69]` with 6 evaluated
    permutations; tie prefers lower; S=19 case matches independent brute force;
    120 seeded cases (40 × S=12/19/31, 1–4 voices) vs brute-force permutation ×
    octave-shift min (0 mismatches); emitted pitch classes match target; 7 voices
    rejected; unequal counts rejected.
12. `voiceLeadProgression`: I–vi–IV–V costs `[0,2,1,6]`, total 9, naive 43;
    voices 3 × 4 Segments exact durations `1/2`, values 1; every step in chord
    pcs; total duration `2/1`; 19-EDO analog timing/voice membership/cost sum;
    invalid 7-degree shape rejected.
13. Integration: melody accent+phrase shaping + 3 voice-led patterns stacked,
    exact rational sorted onsets, JSON round-trip equal, finite positive values.
14. Transform compatibility: rotate/reverse/scaleTime preserve total duration
    and value multiset; `withPitches` preserves value field; Euclid note/rest
    value convention 1/0.
15. Edge/fail-closed: invalid options rejected on empty/rest patterns; degree
    weights length check; mutated meter observed on next call (no stale cache);
    empty phrase/progression/voice-lead-L1 results; single-note phrase contour;
    explicit meter phase rotates bar origin.

Recorded mistakes/teeth during authoring (corrected in tests, not hidden):
- Initially asserted `degree + k` for chord shape `[0,2,4,6]` instead of
  `degree + [0,2,4,6][k]`; test correctly failed.
- Accent test expected 3/4 beat louder than 1/4 beat when both are equal-weight
  quarter beats; corrected to compare 3/4 > offbeat eighth and beat equality.
- `withPitches` fixture supplied 2 steps for 3 note segments; corrected fixture.
- Integration assertion expected JSON Rat as `[n,d]` array; actual record shape
  is `{n,d}` (matching std.pattern); corrected assertion.
- Removed a WeakMap validation cache after noticing mutable meter/scale data
  could make it stale; replaced with per-call validation (options prepared once
  per `accentSegments` call). Bench re-run after refactor; numbers below are
  post-refactor.

## Example output [X]

`node research/music/round3/prototypes/example.mjs` runs clean and writes
`example_trace.json` (11,078 bytes; deterministic across two consecutive runs:
SHA-256 `DC14C63DF50359B9785FEA43CA690AA65A8846165F111933B6825EADD48DFC4B`).

- Melody: C major 4/4, two bars total `2/1`; phrases `#0[0..7/8]` (5 note/rest
  events) and `#1[1..2]` (5 events) split by the `7/8..1` breath rest.
- Accent table observed (accented / phrase-shaped): downbeat tonic 1.5500 /
  1.1625; beat mediant 1.1708 / 1.1791; half-bar dominant 1.3285 / 1.5182;
  offbeat mediant 1.1169 / 1.1488; beat tonic 1.2808 / 1.1710; bar-2 downbeat
  dominant 1.4900 / 1.1175; etc. Timing preservation check printed `true`.
- Harmony 12-EDO I–vi–IV–V (chords `[60,64,67] → [69,72,76] → [65,69,72] →
  [67,71,74]`): compact voicings `[60,64,67] → [60,64,69] → [60,65,69] →
  [59,62,67]`, movement costs `[0,2,1,6]`, total 9 vs naive 43. Voice patterns
  each have durations `[1/2,1/2,1/2,1/2]`.
- Same degrees in explicit 19-EDO diatonic scale (root 0, S=19): chords
  `[0,6,11] → [14,19,25] → [8,14,19] → [11,17,22]`, movement costs
  `0,3,2,9` total 14; voice membership and timing preserved.
- Tuning table (same steps rendered via explicit contexts): 12-EDO
  `7200.0 7600.0 7900.0 7600.0 7200.0 7900.0 7600.0 7400.0 7600.0 7200.0`;
  19-EDO `4547.4 4800.0 4989.5 4800.0 4547.4 4989.5 4800.0 4673.7 4800.0 4547.4`;
  31-EDO `2787.1 2941.9 3058.1 2941.9 2787.1 3058.1 2941.9 2864.5 2941.9 2787.1`;
  just-5limit `7200.0 7586.3 7902.0 7586.3 7200.0 7902.0 7586.3 7403.9 7586.3 7200.0`.
  `tuning rendering did not alter accented+shaped pattern: true`.

No audio was generated or auditioned; no listening claim is made.

## Microbenchmark evidence [X] (local medians, one observed run)

Command: `node research/music/round3/prototypes/bench.mjs` on Node v24.19.0
win32/x64; each row takes 5 timing samples after warmup, reports median per op.
These are local JS prototype timings, not Simon fuel counts; expect run-to-run
variation (e.g., `metricWeight` observed 1.4–2.5 µs across runs).

| Workload | Median |
|---|---|
| rational `rAdd` baseline | 0.10 µs/op |
| `metricWeight(onset, 4/4)` | 2.48 µs/op |
| `accentSegments` 64 segments (metric+scale) | 0.1094 ms/op |
| `splitPhrases` 64 segments (breath 1/16) | 0.0172 ms/op |
| `shapePhrases` 64 segments (3-pt contour) | 0.0482 ms/op |
| `voiceLead` 3 voices (sorted exact L1) | 0.36 µs/op |
| `voiceLead` 6 voices (sorted exact L1) | 0.53 µs/op |
| `compactVoiceLead` 3 voices (6 perms) | 5.54 µs/op |
| `compactVoiceLead` 6 voices (720 perms) | 0.3704 ms/op |
| `voiceLeadProgression` 8 chords, 3 voices | 0.0637 ms/op |
| `centsOf` loop ×64 (19-EDO) | 0.22 µs per 64-call loop |

Deterministic operation counts printed by bench:
`compactVoiceLead evaluated: 3 distinct pcs=6, 6 distinct pcs=720, 6 identical pcs=1`;
`progression 8 chords: movements=8, sum movement costs=21, total evaluated
assignments=42`.

## Provenance / inputs read (read-only)

- Prior rounds in this lane: `research/music/FINDINGS.md`, `round2/FINDINGS.md`,
  `round2/RECOMMENDATIONS.md`, `round2/RECEIPT.md`, `round2/EXPERIMENTS.md`,
  `round2/prototypes/segments.mjs` (Rational/tuning helpers imported unchanged
  by `round3/prototypes/core.mjs`), all at branch parent `adcb033`.
- SIMON-005 integration register read from `F:\Projects\simon` working tree:
  `docs/SIMON-005-RESEARCH-INTEGRATION-REGISTER.md` (untracked at read time;
  SHA-256 `F4BD82F6D18D97672BB10C826E1C4A73368D0C5ADF2A50E000FF8873811009B9`;
  observed repo HEAD `00f29f40fd90efe1b8ec118d657f9d4ffc47bbe6`). Its Commission 4
  ("Scale-Aware Voice Leading & Metric Accent Grammar over `Segment` Patterns")
  is directly addressed here.
- Live contract read from `F:\Projects\simon` working tree (read-only; no edits):
  `src/stdlib/pattern.ts` (SHA-256 `EE0670DA4F11E66D5CF082D77B0A2577CF557EA9BD242A7ACA8412A095546C0A`,
  421 lines including working-tree `with_pitches`, `scale_time`, `canon`) and
  `src/stdlib/music.ts` (SHA-256 `2E621F4314DE19D7308485DAFD067B57D83547F44E7E65DBC5F0E658176CCDC8`).
  Also inspected `00b07a5:src/stdlib/pattern.ts` committed baseline and
  `examples/exhibit_simon_p_motif.simon` / `exhibit_polyrhythm_3_4.simon`
  for the existing uniform-`value:1` workload context.
- Round 2 packets and SIMON-005 packet read via
  `git show 7d0bf55:docs/SIMON-RESEARCH-ROUND-2-PACKETS.md` and
  `7d0bf55:docs/SIMON-005-PATTERN-LANGUAGE-PACKET.md`.
- No external code or GPL/AGPL source was copied; only this lane's own Round 2
  rational/tuning helpers and new original code are used.

## Scope limits

- Production `npm test` / `npm run build` were **not** run: this lane made no
  production edits and stayed isolated under `research/music/round3/`.
- No Antigravity peer was live on local intercom at the time checked; no
  direct message exchange occurred. Genuine dependency (Segment/EventVal shape
  + existing explicit tuning helpers) is recorded in RECOMMENDATIONS R6 for
  Lucy to route.
- No new BigInt oracle cross-check of `rDiv`/`rFloor`/`rMod` was run; those
  build on the Round 2 rational ops already cross-checked (1800 cases) and are
  exercised by exact small-rational fixtures here. Conservative safe-int
  overflow rejection remains the policy.
