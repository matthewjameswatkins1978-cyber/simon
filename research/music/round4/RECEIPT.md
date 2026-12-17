# RECEIPT — SIMON-MUSIC-004 (Round 4)

- **Tested code SHA:** `036893f41dc7a950e3632dfb05efc509875eb5de` (this receipt is added in the following commit; no code changes between)
- **Branch:** `research/music` · **Parent:** Round 3 `1dacaf94ed5e0e39022cd779f284ff83b646934b` (prior rounds untouched)
- **Packet:** intercom SIMON-MUSIC-004 (Lucy / Matthew), 2026-12-17
- **Status: COMPLETE** (packet items evidenced; see `RECOMMENDATIONS.md` mapping)

## Commands & actual results

```powershell
node --test research/music/round4/prototypes/music4.test.mjs   # 15 pass / 0 fail (~167 ms)
node research/music/round4/prototypes/example.mjs              # exit 0; 3 traces + gitignored WAVs + live variant
node research/music/round4/prototypes/bench.mjs                # local medians, bounds, caps (see EXPERIMENTS.md)
```

- Production `npm test`/build **not run** (no production edits, lane isolated under `research/music/round4/`).
- Example artifacts deterministic across two runs; committed JSON traces:
  `constrained_etude` 22 events digest `9319b5d317ff7897`; `glass78_pulse` 46 events digest `907ef03d55c16eb8`;
  `nineteen_lullaby` 22 events digest `03ea033469ae4b0e`; `live_variant.json` after live swap digest
  `0cf8f55330776465` (undo restores `9319b5d317ff7897`, replay matches live).
- WAVs generated locally only (gitignored, 179–184 KB each, 22.05 kHz mono 16-bit); **generated, never auditioned** — no listening claim.

## Strongest evidence

1. **Register-aware voice leading with explicit identities/constraints:** independent exhaustive DFS oracle over 120 seeded cases (S=12/19/31, 1–4 voices) → 85 feasible / 35 infeasible, **0 mismatches**; DP states/cost always within stated worst-case bounds (max actual states 236, 0 bound violations). Piece 1 I–vi–IV–V: unconstrained L1 baseline cost 9 with 2 register violations; constrained feasible cost 17, states 20 ≤ bound 144, cost ≤ bound 40. Lullaby 19-EDO: baseline 14 with 1 violation vs constrained 15. >6 voices and >8 candidates/pair refused explicitly.
2. **Motif development / articulation / envelopes:** diatonic + retrograde development in explicit 12/19/31 scales; duration/value invariants and group identities; 14 differential op combinations vs naive oracle, 0 mismatches. Exact rational gate articulation and ADSR boundaries; 60 seeded envelope differentials within 1e-12; zero attack/decay/release handled.
3. **Four-track retro synth/tracker:** `createTrackerPattern` bounded to 4 tracks/256 rows with explicit per-track tuning; `cellsFromSegments` composes Round 3 patterns onto exact row grids; oracle expansion matches. Piece 2 Pulse: 32 rows × 4 tracks, 46 events, explicit 12-EDO.
4. **Live finite-window pattern replacement:** exact half-open rational window clipping policy verified by 50 seeded differential oracle cases; transactional session aligned with SIMON-REPL-001 (preview no mutation, stale `STALE_REVISION`, atomic invalid/event-limit rejection, undo/redo without replaying effects, divergent redo truncation, bounded history, deterministic replay). Etude live swap changes only bar 2 `lead`; harmony and bar 1 byte-identical.
5. **Negative/honest measurements:** unvalidated DFS oracle is faster than validated DP on tiny 3-voice case (1.56 vs 6.65 µs/op); DP's benefit is explicit worst-case bound and 6-voice feasibility (0.055 ms/op). Range/voice caps refuse rather than silently approximate. Local medians in `EXPERIMENTS.md`; not Simon fuel counts.

## Provenance / direction read (read-only)

- SIMON-REPL-001 docs read at commit `8b5d98403070ab68aa51ed5e1008ec25471f3542` (`repl/transactional-sessions`): `docs/SIMON-REPL-ARCHITECTURE.md` SHA-256 `B7961B83…F5316E`, `docs/SIMON-REPL-001-RECEIPT.md` SHA-256 `9F37C4E9…F1B70C`; live `src/repl/*`/`exhibit/repl.html` inspected read-only. `docs/SIMON-LIBRARY-ARCHITECTURE.md` §5 Glass ’78 context SHA-256 `30284150…3A36E`. Notes: simon working tree later advanced to `2403bdc` (`SIMON-REPL-002`) and earlier had a brief uncommitted state; no production files modified.
- Simón lane prior rounds 1–3 (`1dacaf9` parent) and reused original Round 2/3 helpers. No external code/samples copied; no network, paid calls, downloads, merges, or other-worktree writes. Sources/licences in `SOURCES.md`.
- No live Antigravity session available on local intercom; contract/fixtures recorded in `RECOMMENDATIONS.md` for Lucy to route.

## Limitations

Finite-event research vocabulary, not a DAW: no real-time Web Audio scheduler/cancellation (graphics lane), no MIDI/notation/plugin/sample engine; voice-leading cost is unweighted integer-step L1 (not cents/perceptual, no species-counterpoint rules); exact constrained search bounded to ≤6 voices and ≤8 candidates/pair; tracker allows overlapping cells on one track as an event list (no channel voice-stealing); offline WAV is a simple deterministic retro wave mix; no Simon fuel/alloc metering yet; rational extras not re-cross-checked against BigInt oracle (Round 2 helpers already were).

## Handoff

1. **Lucy:** review dispositions, fixtures R5, and runtime/API budget; route to SIMON-REPL-002/stdlib.
2. **Antigravity:** adopt pure vocabulary over existing Segment/EventVal + explicit tuning, preserve exact timing/gate invariants, wire live window replacement into `src/repl/` revisioning (not core), keep rendering/host-side bounded; port R5 fixtures.
3. **Graphics/REPL-002:** host scheduler may consume Event traces (`onset/duration/gate/step/tuning/track`) and window boundaries; do not duplicate timing/authority.
