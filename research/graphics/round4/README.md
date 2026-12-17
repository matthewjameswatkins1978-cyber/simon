# research/graphics/round4 — lookahead AV synchronization (SIMON-GRAPHICS-004)

High-priority research: exact musical time, browser audio clocks, bounded
lookahead, latency/drift, cancellation, tempo changes, independent embeds.
This is Register Commission 1 ("Exact Lookahead Audio-Visual Synchronization
Scheduler") from `SIMON-005-RESEARCH-INTEGRATION-REGISTER.md`. Isolated
research on `research/graphics`; no production edits, no other worktrees.
**Scheduling evidence only — nothing here claims audible audition.**

## Map

| Path | What |
|---|---|
| `FINDINGS.md` | F1–F7: what is measured vs analysed; limitations |
| `EXPERIMENTS.md` | Every command + observed result (27/27, 99/99 regression, browser measurements) |
| `RECOMMENDATIONS.md` | Three adoptable contracts, architecture rules, open questions for Antigravity |
| `RECEIPT.md` | Final receipt: tested SHA, counts, reproducible commands |
| `prototypes/lib/tempo-map.js` | Exact beat↔seconds under tempo changes (anchors, rational, fail-closed) |
| `prototypes/lib/lookahead-scheduler.js` | Bounded lookahead, exactly-once windows, transport (pause/resume/seek/stop/tempo-change), zero leaked nodes |
| `prototypes/lib/av-sync.js` | Audio-master → beats → finite frames, subscriber fan-out, drift estimator |
| `prototypes/lib/*.test.js` | 27 tests with hand-derived oracles |
| `prototypes/testing/fake-audio-context.js` | Deterministic fake AudioContext (the register's requested test surface) |
| `prototypes/measurement/` | `measure.html` real-time browser harness + `serve.mjs` (with `/slow` delayed-load trick) |
| `prototypes/emit-artifacts.mjs` | Deterministic trace + tempo-oracle generator |
| `evidence/` | `measured-av-sync.json` (+ raw dump), `lookahead-trace.json`, `tempo-oracle.json` |

## Run

```
node --test "research/graphics/round4/prototypes/lib/*.test.js"            # 27 tests
node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js"   # 99 regression
node research/graphics/round4/prototypes/emit-artifacts.mjs                # deterministic artifacts
node research/graphics/round4/prototypes/measurement/serve.mjs             # measurement server (see EXPERIMENTS E4 for the Edge command)
```

## Method sources

Chris Wilson, "A tale of two clocks" (web.dev/articles/audio-scheduling, 2013)
— lookahead scheduling against `AudioContext.currentTime`; W3C Web Audio 1.1
(2026-09-22 WD) — `baseLatency`/`outputLatency` semantics; web-audio-api
issue #340 — no reliable DOM↔audio timestamp mapping. Reused read-only:
round-2 `timed.js` rationals; round-3 contracts inform the engine/clock shapes
(`exhibit/lib/*.ts` adaptation surface pinned in EXPERIMENTS E6).
