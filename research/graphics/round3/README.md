# research/graphics/round3 — Toolglass playground mechanisms (SIMON-GRAPHICS-003)

Research + small isolated working prototypes for the Toolglass creative
playground (explore / tinker / create). Commissioned by Lucy, 2026-12-17.
Antigravity owns implementation; this lane delivers research, reusable
lightweight mechanisms, runnable evidence and recommendations — **not** a
second production playground.

## Map

| Path | What |
|---|---|
| `STUDY.md` | Processing/p5.js, Strudel, Idyll, Bret Victor — mechanism-level study with sources |
| `FINDINGS.md` | What the prototypes prove (experiments) vs analysis; honest gaps |
| `RECOMMENDATIONS.md` | Practical ideas for Toolglass + five ready-to-adopt contracts |
| `EXPERIMENTS.md` | Every command run and its observed result |
| `RECEIPT.md` | Final receipt: tested SHA, counts, tradeoffs |
| `prototypes/lib/` | Six mechanisms: `shared-clock`, `safe-dom`, `embed`, `bounded-runner`, `audio-gate`, `edit-session` (+ `scenes`) — zero dependencies, browser+Node |
| `prototypes/lib/*.test.js` | 72 tests (`node --test "research/graphics/round3/prototypes/lib/*.test.js"`) |
| `prototypes/demos/` | `round3-01-playground.html` (editable source → bounded genuine-Simon evaluation → scene → shared clock), `round3-02-embeds.html` (independent embeds + audio opt-in), `simon-worker.js`, `serve.mjs` |
| `prototypes/vendor/` | `simon-bundle.js` — GENUINE Simon at `a470c61` (Lucy-verified), built read-only via `git archive` (`build-simon-bundle.mjs`, `PROVENANCE.json`) |
| `prototypes/fixtures/` | Byte-exact SIMON-004 exhibit program (blob `f9ec8808`) |
| `prototypes/testing/` | Test-only DOM shim, Node worker adapter, CPU-runaway worker |
| `prototypes/emit-artifacts.mjs` | Deterministic evidence generator |
| `evidence/` | Generated SVGs, traces, probe records, 5 inspected screenshots |

## Labels (kept honest throughout)

- **GENUINE SIMON** = the `check → plan → run` pipeline from `a470c61`.
- **MOCKUP** = round-2 pattern fixture data (Simon-P sugar was unimplemented in
  any committed foundation at commissioning time).
- **DOGFOOD** = audio timing (per-tick approximate) and interactive feel.

## Run

```
node --test "research/graphics/round3/prototypes/lib/*.test.js"   # 72 tests
node research/graphics/round3/prototypes/emit-artifacts.mjs       # deterministic evidence
node research/graphics/round3/prototypes/demos/serve.mjs          # http://127.0.0.1:8347/round3/prototypes/demos/
```

Reuse note: round 2 is imported **read-only** (`round2/prototypes/lib/timed.js`
rationals/patterns/SVG builder, `round2/fixtures/timeline-fixture.js`); round 1
and round 2 are untouched.
