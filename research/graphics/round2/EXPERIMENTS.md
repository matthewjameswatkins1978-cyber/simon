# EXPERIMENTS — research/graphics/round2 (SIMON-GRAPHICS-002)

All commands run from the repository root (`F:\Projects\simon-research-graphics`),
Node v24.19.0, zero dependencies. Nothing under `research/graphics/` outside
`round2/` was touched (Round 1 preserved).

## E1 — Mechanism tests (the primary evidence)

```
node --test research/graphics/round2/prototypes/lib/timed.test.js
```

**Observed: 32/32 pass, 0 fail, ~110 ms.** Coverage map:

| Area | Tests pin down |
|---|---|
| Rationals | normalisation/sign; 1/3+1/3+1/3=1 exact; ordering; **conservative overflow refusal** (`RATIONAL_OVERFLOW`, incl. `MAX_SAFE_INTEGER` boundaries); bad shapes refused |
| Exact vs float | ten float tenths ≠ 1 (measured 0.9999999999999999) while ten rational tenths = 1 exact |
| 3:4 coincidence | thirds grid and quarters grid meet exactly at t=1 (fixture oracle) |
| Pattern | baseline onsets/total == hand-derived fixture oracle; strictly increasing onsets; 9 malformed-segment refusals (fail-closed, no partial output) |
| Transforms | rotateLeft(2) and reverse == hand-derived fixture oracles (values, durations, **onsets**); total + (value,duration)-multiset invariants; rotate-by-n = id; reverse∘reverse = id |
| F04 isolation | motif value sequence = rotated/reversed pattern sequence; scenes differ iff patterns differ; same renderer cost |
| Tracks | keys on exact onsets/ends; unknown selector/property refused; linear + ease-in-out endpoints/midpoint/monotonicity; clamp outside key range |
| Playback | 28-frame plan == arithmetic; bounded monotone ticks; terminal finish (no synthesis after); cancel terminal + tick refusal; deterministic restart trace; **single-session** (open cancels previous, reported); invalid fps/total/clock refused |
| SVG (F05) | valid output well-formed + allowlisted; **F05 probe `a" b="c` refused with zero output**; `<script>` escaped; onclick/d smuggle refused; NaN/negative/OOB refused; caps (501 elements, 65 chars, 300 points) refused; hostile batch: every result clean refusal or well-formed escaped output |
| Ambient authority | source scan: no `Date.now`/`performance.now`/`Math.random`/I/O in `timed.js` |

First run: 26/31 — five failures were all **test-side** (library correct):
XML helper regex rejected `viewBox` and digit-bearing attrs (`x1`); one test
constructed `rat(1,0)` eagerly instead of exercising fail-closed handling.
Corrected via Threadmoth; one real *library* defect was found and fixed before
testing (polyline/path attribute slicing) — Threadmoth certificates retained.

## E2 — Deterministic artifact generation

```
node research/graphics/round2/prototypes/emit-artifacts.mjs
```

Writes `evidence/motif-baseline.svg`, `motif-rotate-left2.svg`,
`motif-reverse.svg`, `motif-frame-t1.svg` (frozen playhead at t=1) and
`evidence/timeline-trace.json` (exact + decimal onsets for all three variants,
frame-plan sample, float-drift measurement). Fully deterministic (no clock);
identical output every run.

## E3 — Runnable visual experiments

```
research/graphics/round2/prototypes/demos/round2-01-motif.html    timed pattern → motif + live animation
research/graphics/round2/prototypes/demos/round2-02-safe-svg.html safe SVG emission sandbox
```

Open from `file://` (classic scripts, no server). Demo 01 accepts
`#pat=baseline|rotate|reverse` and `#freeze=<seconds>` for deterministic
frames; demo 02 accepts `#probe=<name>` to run a hostile probe on load.

### Headless verification (reproduce the screenshots)

```
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless --disable-gpu `
  --hide-scrollbars --window-size=1250,900 `
  --screenshot="research\graphics\round2\evidence\round2-01-baseline.png" `
  "file:///F:/Projects/simon-research-graphics/research/graphics/round2/prototypes/demos/round2-01-motif.html#pat=baseline&freeze=1"
```

(analogous for the other five: `#pat=rotate&freeze=1`, `#pat=reverse&freeze=1`,
no hash = live autoplay, demo 02 with and without `#probe=color`.)

### Observations (from inspected screenshots)

- **round2-01-baseline / rotate / reverse** — the motif visibly changes with the
  pattern; the panels show the exact-rational trace matching the hand-derived
  oracles (baseline: 0, 1/3, 1/2, 3/4, 13/12, 5/4, 3/2, 11/6, 2 · rotate-left-2:
  0, 1/4, 7/12, 3/4, 1, 4/3, 3/2, 7/4, 25/12; both total 9/4).
- **round2-01-live** — real animation running on the host clock:
  `state: running · session #1 · frame 0/28 · t = 0.000s`, playhead visible.
- **round2-02-safe-valid** — ACCEPTED render + the exact serialised SVG shown;
- **round2-02-safe-refused** — `REFUSED — code: COLOR_INVALID · fail-closed:
  no output emitted` for the F05 probe.

### Bug log (honest record; screenshots caught real defects)

1. Library: polyline/path attribute slicing malformed serialisation — caught by
   pre-test review, fixed (Threadmoth) before first run.
2. Demo 02: a probe string containing a literal `</script>` terminated the
   inline script block (HTML parsing), dumping JS as page text — caught by
   screenshot; fixed by string concatenation.
3. Demo 02: `$('#inColor')` (stray `#` in `getElementById`) threw on the default
   path only (probe path used literals) — caught by the "status: ready" screenshot
   + Node harness; fixed. A permissive DOM stub had masked it — a reminder that
   harness fidelity matters.

## Not tested / left open

- Interactive playback feel (slider/button latency) — human dogfood.
- Simon-side ports and fuel costs (Round 3).
- Differential testing against the Math lane's oracle (pending its receipt).
- Audio synchronisation (Music lane scope).
