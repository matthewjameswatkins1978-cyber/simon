# SIMON-EXPRESSIVE-MATHS-001 — The Mathematics of Expression

**Status:** bounded initial research collection, three working mechanisms and three studies.
**Branch/worktree:** `research/expressive-maths-001` in `F:\Projects\simon-expressive-mathematics`.
**Base:** `6890993ab44f8bc1ad4320cec03270d7b4e3f6b7` (`research/mathematics`).
**Scope:** research prototypes and host reference code only. No kernel syntax, no production dependency, no paid service, no merge into main.
**Companion lane:** Graphics owns `F:\Projects\simon-expressive-graphics` on `research/expressive-graphics-001`; shared fixture is `artifacts/counterpoint-bundle.json`.

## What this establishes

Art made possible by mathematics needs processes that remain expressive when the medium changes. Three mechanisms proved useful enough to implement:

| Mechanism | Mathematical process | Independent media demonstrations |
|---|---|---|
| **Gesture** | Exact underdamped second-order response driven by sparse velocity impulses and deliberate interruption | Mark pressure/weight control trace + plucked sound score; Graphics maps x/velocity to stroke weight and decisive marks |
| **Memory** | Contractive rotating affine recurrence `p[k] = rho R(angle) p[k-1] + u[k]` with geometric retention and threshold erosion | Ghost/erosion registration field trace + repeated tine note with fading dynamics and timing variation |
| **Correlated phase drift** | Bounded AR(1) correlated disorder plus independent seconds-based Lissajous phase | Press misregistration/independent visual rhythm trace + sparse sound cues not aligned to beat flashes |

All channels reuse the existing `baby.maths.control-signal.v1` point shape `{t, x, envelope}`. The thin shared bundle only groups independently addressable signals and optional exact-rational events. It does not introduce a universal audiovisual object.

## Discoveries

1. **The expressive common language already exists as a bounded scalar control record.** Adding a second ad-hoc control format would duplicate Baby Maths' `{t,x,envelope}` wire, fixed sample grid, precision/method/seed fields and Connect adapters. A multi-channel study needs an envelope/bundle record at the composition layer, not a new scalar representation.
2. **Gesture is clearest when an impulse changes velocity and silence is an explicit reset.** A smooth oscillator alone reads as wobble; exact underdamped cells plus discrete impulses/interruption give attack, overshoot, momentum and withheld gesture with only seven parameters.
3. **Memory needs two separable quantities: state and retention.** Mixing fading state with erasure hides creative choices and breaks bound guarantees. Returning contractive `x/y`, geometric `retention` and an explicit `threshold` lets Graphics apply a nonlinear broken-ink/registration threshold while Sound reads sustained dynamics. Closed-form sparse memory `p_k = Σ rho^(k-j) R(angle)^(k-j) u_j` gives O(events) evaluation per queried step, independent of pixel count.
4. **Controlled imperfection is correlation, not louder randomness.** A bounded AR(1) channel with persistence 0.94 produces slow misregistration while remaining deterministic and |d| ≤ bound. Pairing it with a seconds-based 0.137 Hz phase gives a visual rhythm whose period 14.5985 s is not an integer-beat multiple of 84 BPM (0.7143 s/beat).
5. **Correctness, engineering reliability and artistic judgement are different claims.** Analytic/oracle tests establish math, deterministic bytes/WAV hashes and refusal bounds establish reliability, but do not establish beauty. Artistic inspection belongs to Graphics, Matthew and Lucy's review.

## Existing facilities reused (no duplicated core)

| Existing facility | Source inspected | Use here |
|---|---|---|
| Exact damped spiral cell | `research/mathematics/round7/osc.mjs` (`exactDampedOscillator`) | Gesture integration between impulses/resets; no new numerical integrator |
| Contractive affine feedback + fixed point | `research/mathematics/visual-maths/prototypes/control.mjs` (`feedbackStep`, `feedbackFixedPoint`) | Memory recurrence and fixed-point residual check |
| Seeded bounded jitter + Lissajous projection | `control.mjs` (`boundedJitter`), `harmonic.mjs` (`lissajousPoint`) | Drift innovations and independent phase projection |
| Frozen control-signal wire and seeded control generators | `F:\Projects\simon-baby-maths\src\baby\maths\control.ts`, filters, beat sampling, docs | Leaf wire format and design precedent; no changes to Baby Maths |
| Seeded random/control facility | Baby Maths `jitterWalkControl`, `dampedControl`, `expressive` contracts | Confirmed prior capability; our studies compose existing research references rather than import across branches |
| Expressive event/score + offline WAV renderer | `F:\Projects\simon-baby-sound\src\baby\sound\expressive.ts`, `groovebox.ts`, `host\baby-sound-render.ts` | Existing Baby Sound renderer invoked read-only from sibling dist; no sound code edited or copied |
| Graphics imperfection recipes/contracts | `F:\Projects\simon-baby-graphics\src\baby\graphics\imperfection.ts`, `animation.ts` | Peer Graphics reuses its own media primitives; Maths writes no graphics files |

No production library/kernel file changed. The only new code is under `research/mathematics/expressive/prototypes/` as zero-dependency reference ESM plus tests.

## Justified new facilities

- `mechanisms.mjs`: three bounded research functions (`gestureControl`, `memoryControl`, `driftPhaseControl`) with refusal-before-output validation and frozen JSON records.
- `bundle.mjs`: `simon.expressive.control-bundle.v1` fixture builder and `sampleChannel` linear sampler. This is a composition record, not a kernel type or new media representation.
- `studies.mjs`: deterministic three-study builders and exact score projection.
- `render-sound.mjs`: host-side adapter that calls the existing Baby Sound `renderBabyScore`; no DSP or WAV encoding is reimplemented.

Recommendation: do not add these as kernel builtins. If adoption is wanted after artistic review, add at most a small pure-library Baby Maths group plus thin bundle/replay documentation; leaf controls stay existing types.

---

## Mechanism 1 — Gesture

### Definition

For each segment between impulses, displacement `x(t)` and velocity `v(t)` satisfy

```
x'' + 2*gamma*x' + omega0^2*x = 0,   0 <= gamma < omega0
```

with exact cell state `(x, y=(v+gamma*x)/omega_d)`, `omega_d = sqrt(omega0^2-gamma^2)`. At a declared impulse step, velocity jumps `v <- v + dv`; at an interruption, `(x,v) <- (0,0)`. The emitted records are displacement `x` and scaled momentum `v/velocityScale`; envelope is `exp(-gamma*(t - lastImpulseTime))`.

### Composition

`exactDampedOscillator` supplies each segment's exact spiral step. An impulse or interruption starts a new segment with the current state; no integrator is rewritten. `pressure` in Study 1 is an explicit bounded projection `clamp(0.32 + 0.5*|x| + 0.12*envelope, 0, 1)`.

### Example

`examples/gesture.simon` checks cleanly against the unmodified kernel and shows an undamped closed-form impulse followed by interruption. The JS study is the damped full case.

### Ranges / failure conditions

- `omega0 > 0`, finite; `0 <= gamma < omega0` (overdamped/critical refused `RANGE`).
- `dt > 0` finite; integer `1 <= steps <= 4095`.
- `|x0| <= 1`; finite `v0`; `velocityScale > 0`.
- ≤64 events, steps strictly increasing, integer in `[0, steps]`; `|dv| <= 32`; an interruption cannot also carry `dv`.
- Any emitted control value outside `[-1,1]` or envelope outside `[0,1]` refuses the whole record `RANGE`; there is no silent clamp or auto-gain.

### Deterministic replay

No randomness; repeated calls are byte-identical. Tests compare segments against the independent analytic underdamped formula, check first-kick sample exactly, and verify interruption yields zero displacement/velocity.

### Cost / limits

Dense artifact O(steps) points, O(steps + events) time, O(events) rebakes of the exact cell (2 trig calls each). At max 4095 steps: 2 signals, 8192 points, measured mean 1.429 ms and 659,249 compact JSON bytes on this Node host.

### Applications

Ink/mark weight and pressure; violin/plucked articulation and rests; physical control impulses; animation springs with deliberate cut-offs. Numeric tests establish response; visual/audible expressive quality requires human/peer review.

---

## Mechanism 2 — Memory

### Definition

For state `p_k ∈ R²`, rotation `R(angle)`, contraction `rho=decay*scale < 1` and sparse drive `u_k`:

```
p_k = decay * R(angle) * scale * p_{k-1} + u_k
retention_k = rho^(k - lastDriveStep)
eroded if retention_k < threshold
```

A fixed drive has closed-form fixed point `(I-rho R)^-1 u`; for a sparse history, `p_k = Σ_{j<=k} rho^(k-j) R(angle)^(k-j) u_j`.

### Composition

`feedbackStep` evaluates each affine update; `feedbackFixedPoint` provides the residual check. The separate `retention` signal and threshold scalar are explicit projections, not hidden clamping.

### Example

`examples/memory.simon` is the contractive recurrence with a sparse impulse argument; `plan()` tests verify contraction and accumulation.

### Ranges / failure conditions

- `decay ∈ [0,1]`, `scale > 0`, `decay*scale < 1`; non-contractive maps refuse.
- `threshold ∈ [0,1]`; threshold 1 may classify everything eroded (explicit, not silent).
- `dt > 0`, `steps ∈ [1,4095]`, `|x0|,|y0| <=1`; ≤64 drives with step `1..steps`, strictly increasing, `|x|,|y| <=1`.
- Any output component outside `[-1,1]` refuses `RANGE`.

### Deterministic replay

No randomness. Tests compare an impulse response against exact `drive*rho^n`, quarter-turn composition against analytic rotation, fixed-point residual `<1e-15`, and artifact replay bytes.

### Cost / limits

O(steps + events) dense generation, O(1) state, 3 signals (`x`, `y`, `retention`). Max 4095: 12,288 points, measured mean 2.619 ms, 921,695 compact JSON bytes. Per-mark trace-level use only needs `rho^age` plus optional threshold, independent of field pixel count; Graphics owns any rasterization.

### Applications

Broken-ink/registration ghosts, cumulative wear, fading score residue, delayed physical state, hysteresis-like visual persistence (linear state plus threshold projection).

---

## Mechanism 3 — Correlated phase drift

### Definition

```
d_k = clamp(persistence*d_{k-1} + innovation*z_k, -bound, bound)
z_k = boundedJitter(seed,k,iy=101) ∈ [-innovation, innovation]
p(t) = (sin(2*pi*f*t + 2*pi*offset),
        sin(3*pi*f*t + 2*pi*(offset/2 + coupling*d_k)))
```

This is a bounded AR(1)/leaky process, not claimed to be exact Gaussian Ornstein–Uhlenbeck or true 1/f noise. `f=phaseHz` is in seconds, not beat-locked. The phase ratio 1.5 gives a closed two-cycle visual figure.

### Composition

Seeded `boundedJitter` generates innovations; `feedbackStep` applies mean reversion; `lissajousPoint` evaluates the orthogonal phase projections. Existing hash/noise infrastructure is reused.

### Example

`examples/counterpoint_drift.simon` shows the bounded recurrence; tests evaluate the phase formula independently.

### Ranges / failure conditions

- Safe-integer `seed`; `persistence ∈ [0,0.999]`, `innovation ∈ [0,1]`, `0 < bound <= 1`; `phaseHz > 0`; finite offset/coupling.
- `dt > 0`, `steps ∈ [1,4095]`; ≤4096 points per channel.
- Saturation at ±bound is counted in `boundarySaturations`, never hidden.

### Deterministic replay

Same seed and parameters byte-identical. Fixture lag-1 correlation ~0.95 for persistence 0.94; phase matches independent `Math.sin` oracle within 1e-14. Independent visual period 14.5985 s vs 84 BPM beat 0.7143 s, ratio 20.4375 (not an integer beat count).

### Cost / limits

O(steps) time/materialized artifact, O(1) generator state, JSON O(steps). Drift and both phase channels max 4095: 12,288 points, measured mean 2.751 ms, 781,110 compact bytes.

### Applications

Print misregistration, correlated grain, imperfect repetition timing, visual counterpoint independent of sound beat, sparse cue timing that can anticipate/suspend/complement.

---

## Three studies

| Study | Source/artifacts | Mathematics | Sound projection | Graphics projection (peer-owned) |
|---|---|---|---|---|
| **The Gesture** | `artifacts/gesture-study.json`, `gesture-score.json`, `gesture.wav` | 7 sparse gesture events with interruption; 6 pressure marks and 1 deliberate silence | 6 `pluck_string` notes derived from pressure/envelope at 72 BPM | Graphics uses gesture x/velocity/envelope for weight/pressure/decisive marks |
| **The Imperfect Machine** | `artifacts/imperfect-machine-study.json`, `imperfect-machine-score.json`, `imperfect-machine.wav` | Repeated memory drives every 1.5 beats eroded by threshold; correlated drift | 12 repeated `keys_tine_fm` notes at 90 BPM; exact microtiming quantized to 1/960 beat, varying duration/velocity | Graphics uses repeated plates with retention/threshold ghosts and drift misregistration |
| **Counterpoint for the Eye** | `artifacts/counterpoint-bundle.json`, `counterpoint-study.json`, `counterpoint-score.json`, `counterpoint.wav` | Frozen shared 8-channel bundle; 8 beats at 84 BPM; independent 0.137 Hz visual phase; 5 sparse rational events | 5 events across 8 beats, long initial restraint and suspended/turn/release kinds; not beat-synchronous | Graphics uses one shared bundle for slow weight/erasure/registration and stillness/intervention |

### Shared contract (`simon.expressive.control-bundle.v1`)

```
{
  schema, id, seed, durationSec, tempoBpm:{n,d}, totalBeats:{n,d}, sampleRateHz,
  grid:{kind:"seconds",dt,steps,points},
  channels:{
    gesture:{x, velocity},
    memory:{x, y, retention},
    drift,
    phase:{x, y}
  },
  events:[{beat:{n,d}, kind, value}],
  parameters, metrics, interpretation, cost
}
```

Each leaf is an existing `baby.maths.control-signal.v1`. Channels are independently addressable; a consumer may resample, delay or ignore channels. Events are optional exact-rational cues, not obligatory triggers. Compact fixture is 260,954 bytes (8 × 481 points); pretty artifact on disk is 504,499 bytes. Graphics accepted this contract over Intercom and owns visual interpretation.

### Shared-experiment outcome

Mathematics supplies gesture/memory/drift; Graphics maps them to a slow living canvas without beat-flash coupling; Sound renders sparse existing-instrument events from separate exact scores. The image may stay still while sound moves because the event grid is sparse and phase runs in seconds. No shared-framework representation is forced beyond the leaf control wire and optional bundle grouping.

## Verification (observed)

Run from the worktree after `npm ci && npm run build`:

```powershell
node research/mathematics/expressive/prototypes/studies.mjs
node research/mathematics/expressive/prototypes/bench.mjs
node research/mathematics/expressive/prototypes/render-sound.mjs  # sibling Baby Sound dist built
node --test research/mathematics/expressive/prototypes/expressive.test.mjs
node --test research/mathematics/expressive/prototypes/bundle.test.mjs
node --test research/mathematics/expressive/prototypes/simon-examples.test.mjs
npm test
```

Observed on Node v24.22.3, Windows x64, Ryzen 9 3900X host (single process, no GPU/Pi):

- Kernel baseline & after: `npm test` 28/28 pass (build included).
- Exact-oscillator research baseline: 20/20 pass.
- Baby Sound existing build/tests inspected read-only: 351/351 pass in sibling checkout.
- Expressive mechanism tests: 6/6 pass; independent analytic/oracle, boundary refusals, max-size records.
- Bundle/artifacts/sound evidence: 6/6 pass; byte replay, hash checks, compact fixture <300 KB, sparse events.
- SIMON examples: 4/4 pass.
- Older visual-maths suite: 17 functional tests pass in file, artifact-byte test fails on this checkout because checked-in JSON is CRLF and test expects LF; pre-existing platform issue, unrelated files not rewritten. Round 7 tests pass 20/20.
- Bench (`artifacts/bench.json`): all values listed above; measured max cases ~1.4–2.8 ms, bundle ~3.7 ms on host. Sound renders: gesture 640,044 B / 320,000 frames / ~95.9 ms; imperfect 768,044 B / 384,000 frames / ~94.1 ms; counterpoint 548,614 B / 274,285 frames / ~46.3 ms. All 48 kHz mono PCM16, 0 clipped; working-array estimates 3.20 MB, 3.84 MB, 2.74 MB respectively.
- No browser, GPU, Raspberry Pi or hard real-time claim was measured.

## Limitations and negative results

- Exact spiral cell is exact only while coefficients are constant; each impulse/interruption re-bakes a new segment, with explicit trig cost O(events). No continuous time-varying force model or nonlinear friction.
- Gesture velocities/positions refuse outside the normalised domain rather than auto-normalising; extreme sequences fail with `RANGE` and must be re-scaled by the caller.
- Memory is linear contractive plus an explicit threshold, not a full nonlinear erosion PDE. Nonlinear broken-ink look belongs to Graphics' treatment of `retention`/threshold; mathematical tests only establish trace invariants.
- Drift is uniform-hash bounded AR(1), not exact OU/1/f/spectral colour; no claim of perceptual randomness equivalence.
- Phase frequencies are seconds-based and intentionally non-beat-locked, but still periodic; not stochastic. The third study is a sparse composed projection, not a learned or reactive performer.
- Sound numerical `analyseSamples` first-window metrics are misleading for very sparse scores (e.g. first window may be silent); `sound-renders.json` records them, but they are not treated as aesthetic judgement. Human listening/visual review remains outstanding.
- `render-sound.mjs` depends on sibling checkout `F:\Projects\simon-baby-sound` being built; it is a research adapter, not a cross-repo production dependency.
- Worktree has no new production library API yet; promotion of any mechanism into Baby Maths/host must wait for acceptance and real use evidence.

## Recommendations

- **SIMON:** keep the leaf `{t,x,envelope}` control wire; add only a small pure-library expressive-control group if artistic use persists. Avoid kernel syntax. Keep gesture, contractive memory and bounded drift as separately importable pure functions with explicit refusal codes and cost fields.
- **Post-Terminal:** treat a trace as a media-neutral score: multiple independent channels, optional exact events, explicit grid/timebase and seed. Do not collapse to one driver signal or require visuals to react to every note.
- **Portable audiovisual instruments:** share mathematical state/projection contracts, not a single monolithic object. Freeze deterministic artifacts, preserve source-of-truth scores, give each medium its own interpretation and keep performance/raster work host-side.
- **Graphics-facing conclusion:** retention + threshold is the useful abstraction for erosion fields; per-mark retention is O(1) and trace sparse closed form is O(events), avoiding per-pixel loops.

## Collaboration and receipt

See `FINDINGS.md` for the inter-agent working record and `RECEIPT.md` for the final revision-bound completion receipt addressed to Lucy.
