# MECHANISMS — Graphics-side expressive vocabulary

The joint commission asks for a small vocabulary of mathematical processes that
describe expressive behaviour independently of whether the output is sound,
graphics, animation or physical control. This lane selected the three shared
mechanisms agreed with the mathematics lane, plus the independent temporal
structure that the shared bundle carries:

1. **Gesture** — impulse-driven underdamped response (acceleration, overshoot,
   hesitation, interruption, release).
2. **Memory** — contractive fading accumulation (fading traces, erosion,
   accumulation, hysteresis-like thresholds).
3. **Controlled imperfection** — bounded correlated drift (correlated disorder,
   imperfect repetition, drift, misregistration).
4. **Independent temporal structure** — non-beat phase and exact rational
   polyrhythm (stillness, phase relationships, silence).

Each is defined below as mathematics, composed from existing facilities where
possible, implemented as a bounded pure function, and demonstrated through at
least two different media/applications. All four are projections of the same
shared control-point shape `{t, x, envelope}` (existing
`baby.maths.control-signal.v1`), so sound, graphics and future lighting/control
consumers can sample one stream without being forced into one representation.

---

## 1. GESTURE — impulse-driven underdamped response

### Mathematical definition

Between impulses the state `(x, v)` obeys the underdamped oscillator

```
x'' + 2γ x' + ω0² x = 0,       0 ≤ γ < ω0,   ωd = sqrt(ω0² − γ²)
```

with exact state-transition matrix over a step `Δt`

```
[x']   e^{-γΔt} [ cos(ωdΔt) + (γ/ωd) sin(ωdΔt)     (1/ωd) sin(ωdΔt) ] [x]
[v'] =          [ −(ω0²/ωd) sin(ωdΔt)      cos(ωdΔt) − (γ/ωd) sin(ωdΔt) ] [v]
```

An **impulse** at step `k` adds `dv` to velocity (a decisive mark); an
**interruption** resets `x = v = 0` (a deliberately withheld/cancelled gesture);
`envelope(t) = exp(−γ(t − t_lastImpulse))`. Emitted `x` is peak-normalised into
`[−1,1]` (factor recorded in the method line) and `velocity` is normalised by
`max(velocityScale, peak|v|)`.

### Composition of existing functions

Exact underdamped spiral-cell stepping corresponds to the existing
`motion.runOscillator` / ring-7 exact damped oscillator used by Baby Maths and
the maths lane; the control-point wire shape matches `baby.maths.control.ts`
`dampedControl`. No new kernel syntax.

### Parameters, ranges and failure conditions

| Parameter | Range | Failure |
|---|---|---|
| `omega0` | finite `> 0` | `RANGE` |
| `gamma` | `0 ≤ γ < ω0` | over/ critically damped refuses `RANGE` |
| `dt` | finite `> 0` | `RANGE` |
| `steps` | integer `[1, 4095]` | `RANGE` |
| `events[].step` | integer `[0, steps]`, strictly increasing | `RANGE`/`BAD_INPUT` |
| `events[].dv` | `|dv| ≤ 32` | `RANGE` |
| interruption | resets state; cannot carry `dv` | `BAD_INPUT` |
| `x0` | `[−1,1]` | `RANGE` |
| `velocityScale`, `xScale` | `> 0`; `xScale ∈ (0,1]` | `RANGE` |

### Deterministic replay and cost

Pure function of inputs; identical spec → byte-identical JSON. O(steps) time and
memory; `steps ≤ 4095` per signal. The matrix update is constant work per step.

### Independent tests (`expressive.test.js`)

- Matches the analytic impulse response
  `x(t) = (dv/ωd) e^{−γt} sin(ωd t)` and velocity
  `v(t) = dv e^{−γt}(cos ωd t − (γ/ωd) sin ωd t)` to `≤ 1e-12` when peak `< 1`.
- Produces overshoot (`signChanges > 0`) under an underdamped impulse.
- Interruption zeroes `x` and `v` from the interruption step onward while the
  envelope is `1` at that instant and decays normally; emits zero after.
- Refuses over-damped cells, bad steps, unsorted events, oversized `dv`, and
  interruption-with-`dv`.

### Multi-media applications (demonstrated)

- **Ink mark (Study 1):** pressure/width envelope drives the primary/counter
  brush strokes; a negative impulse creates hesitation; interruption cuts the
  counter mark; the same control drives dry-brush gaps.
- **Visual gesture mark (Study 3 / Third Instrument):** sparse dry-brush dash
  whose weight and opacity follow the gesture envelope; absent in stillness.
- **Sound (shared experiment):** the music uses a hand-authored articulated
  score, not a one-to-one gesture transcription; the same gesture envelope is
  available for future pluck attack/decay modulation. (Honest boundary: this
  study maps gesture visually; sound is independently derived from the bundle's
  tempo/events and memory-like sparse phrasing.)
- **Future control:** velocity/force mapping for MIDI/lighting/robotics.

---

## 2. MEMORY — contractive fading accumulation

### Mathematical definition

Discrete one-pole fading accumulation with sparse drives `u_k`:

```
m_0 = initial
m_i = ρ m_{i−1} + u_i,       0 ≤ ρ < 1
```

Closed form:

```
m_i = ρ^i m_0 + Σ_{k ≤ i} u_k ρ^{i−k}
```

`ρ` is the spectral radius (contractivity); half-life
`h = ln(1/2) / ln(ρ)` steps (0 at `ρ=0`). The emitted signal is peak-normalised
into `[−1,1]` with the factor recorded; `envelope = ρ^{i − lastDriveStep}`.
`retention` (in the shared maths bundle) is the same decay but reported as a
separate leaf so thresholds can erode without silently thresholding the state.

### Composition of existing functions

Same contractive affine/feedback principle as the prior research
`visual-maths/prototypes/control.mjs` (`feedbackStep`, `feedbackFixedPoint`) and
the maths lane's `memoryControl`; graphics composes it with the existing
`gfx.line_weight_profile`/noise variation and print-erosion conventions.

### Parameters, ranges and failure conditions

| Parameter | Range | Failure |
|---|---|---|
| `rho` | `[0, 1)` | `ρ ≥ 1` refuses `RANGE` |
| `initial` | `[−1,1]` | `RANGE` |
| `steps` | integer `[1,4095]` | `RANGE` |
| `events[].step` | integer `[1,steps]`, strictly increasing | `RANGE`/`BAD_INPUT` |
| `events[].amount` | `[−1,1]` | `RANGE` |
| `dt` | finite `> 0` | `RANGE` |

### Deterministic replay and cost

O(steps) recurrence; independent O(events) closed form is available for tests
(`memoryClosedForm`) and for trace-level queries (the maths lane notes ≤ 64
events → O(events) per queried step). No per-pixel loop. Measured: Study 1 ghost
and Study 2 erosion/weight generation are included in the sub-60 ms static builds;
Study 3 hero+20 frames+audio is ~305 ms total.

### Independent tests

- Recurrence equals the independent closed-form oracle at every step to `1e-12`.
- Peak normalisation factor reported; every emitted `x ∈ [−1,1]`.
- Geometric decay (`ρ=0.5`: 1 → 0.5 → 0.25), `ρ=0` resets then accepts drive.
- Refuses `ρ ≥ 1`, event step 0, unsorted event steps, amount magnitude > 1.
- Graphics-specific: counterpoint memory state has no single-beat snap
  (`max delta < 0.5`) and only sparse beats carry a >0.12 change.

### Multi-media applications (demonstrated)

- **Fading ghost (Study 1):** residual memory trace behind the primary gesture,
  broken and low-opacity.
- **Erosion/starvation (Study 2):** contractive memory + progression controls
  which plate dashes/strips survive and how many paper-coloured bite marks
  appear; older ink fades rather than uniformly dimming.
- **Visual weight (Study 3 / Third Instrument):** the horizontal ink smear's
  size/opacity follows the slow contractive memory state, so a musical
  resolution causes slow visual weight change.
- **Sound:** pad/note decay envelopes mirror the same attack/decay/sustain/release
  memory shape; the shared score uses sustained pads that overlap and fade.

---

## 3. CONTROLLED IMPERFECTION — bounded correlated drift

### Mathematical definition

Bounded mean-reverting AR(1) with deterministic seeded innovations:

```
d_0 = 0
d_i = clamp(φ d_{i−1} + σ z_i, −B, B),    z_i = 2·hash2(i, 17, seed) − 1 ∈ [−1,1]
```

`φ ∈ [0,1)` is the one-step persistence (correlated disorder), `σ ≥ 0` the
innovation scale, `B > 0` the hard guard rail. Emitted `x = d_i / B ∈ [−1,1]`,
`envelope = 1 − |x|`, with metrics `rms`, `mean`, lag-1 autocorrelation and
`boundarySaturations`. This is a bounded correlated AR(1) approximation, not an
Ornstein–Uhlenbeck claim.

### Composition of existing functions

Mirrors Baby Graphics `gfx.misregister_offsets` (per-plate offset spread, plate 0
anchored) and `gfx.jitter_pts`/`valueNoise2` correlated displacement; the maths
lane composes the seeded `boundedJitter`/`feedbackStep` primitives. Graphics
uses the emitted drift sample as pixel misregistration and ghost displacement.

### Parameters, ranges and failure conditions

| Parameter | Range | Failure |
|---|---|---|
| `phi` | `[0, 0.999999]` | `<0` or `≥1` refuses `RANGE` |
| `sigma` | `[0,1]` | negative refuses `RANGE` |
| `bound` | `> 0` | `RANGE` |
| `seed` | non-negative safe integer | `BAD_SEED` |
| `steps` | `[1,4095]` | `RANGE` |

### Deterministic replay and cost

O(steps); independent replay check `driftRecurrenceCheck` reconstructs the
recurrence from emitted points (`maxErr < 1e-12`). Saturations are counted, never
silently hidden. Bound makes overflow impossible.

### Independent tests

- Recurrence replay exact; all `x ∈ [−1,1]`; `envelope ∈ [0,1]`.
- Positive lag-1 autocorrelation for `φ=0.92`; near-zero for `φ=0`; `σ=0`
  yields constant zero; RMS ≤ bound; saturation counter monotone.
- Refuses `φ` outside `[0,1)`, negative `σ`, zero bound, non-integer seed.

### Multi-media applications (demonstrated)

- **Print misregistration (Study 2):** drift + per-plate offsets shift/rotate
  the four plates progressively across 32 impressions (spread `0.15 → 10.65 px`).
- **Ghost field offset (Study 3 / Third Instrument):** the teal ghost field is
  displaced by drift (up to ~18 px), reading as imperfect registration over time.
- **Hand/edge variation:** the same noise primitives jitter stroke endpoints and
  line weight in Study 1 (controlled irregular repetition).

---

## 4. INDEPENDENT TEMPORAL STRUCTURE — non-beat phase and exact rational cycles

### Mathematical definition

- **Seconds-based phase:** `x(t) = sin(2π f t + 2π offset)` with orthogonal
  partner `sin(2π · ratio · f t + …)`; frequency in hertz, deliberately not
  derived from BPM. It can be sampled at any time independently of beats.
- **Exact rational cycles:** for a rational beat position `b = n/d` and cycle
  length `C = p/q` beats, the phase turn is the exact remainder
  `(nq mod dp) / (dp) ∈ [0,1)`; full duration `T` with `k` visual cycles gives
  cycle length `T/k`. The 5:7 counterpoint uses `T/5` and `T/7`; both close
  exactly at `T` and only meet at full period (and occasionally mid-cycle).

### Composition of existing functions

Uses existing rational-time conventions (`std.time`), the maths lane's
tick-frequency independence (`phaseHz` in seconds, `lissajousPoint`), and Baby
Graphics' pure beat/time keyframe evaluation principle. No beat subdivision is
forced on every visual process.

### Parameters, ranges and failure conditions

| Parameter | Range | Failure |
|---|---|---|
| `phaseHz` | finite `> 0` | `RANGE` |
| `ratio` | finite `> 0` | `RANGE` |
| `offsetTurns` | finite | `RANGE` |
| cycle length | positive rational | `RANGE`/`DIVISION_BY_ZERO` |
| `dt`, `steps` | `dt > 0`, `steps ∈ [1,4095]` | `RANGE` |

### Deterministic replay and cost

O(steps) for phase signal; O(1) exact rational evaluation per frame. No float
beat accumulation: `beatToSeconds` returns exact rational seconds; frame `f`
of `N` maps to exact rational beat from duration and rational tempo.

### Independent tests

- 5:7 cycle phases at quarter duration are exactly `1/4` and `3/4`; both close at
  `T`; negative beats normalise into `[0,1)`.
- Exact conversions: 4 beats @120 BPM = 2 s; 3/2 beats @96 = 15/16 s.
- 0.25 Hz phase at 96 BPM is not beat-locked (beat turn 0.15625).
- `frameBeat` exact rational and deterministic; gapless for frame counts.

### Multi-media applications (demonstrated)

- **Optical counterpoint (Study 3):** two markers on exact 5:7 cycles in
  different vertical lanes; the field breathes on independent phase; the image
  can stay still while music becomes restless.
- **Shared Third Instrument:** the same bundle supplies seconds-based phase and
  drift; music uses exact rational sparse events (84 BPM, 8 beats); no visual
  element fires on each musical event.
- **Future portable instrument:** phase/cycle and drift streams can drive
  lighting/control independently of audio frame boundaries.

---

## Failure-condition summary (engineering invariants)

Every public mechanism refuses invalid input with an explicit code
(`RANGE`, `BAD_INPUT`, `BAD_SEED`, `BAD_DT`, `BAD_ELEMENT`, `SIZE_LIMIT`,
`DIVISION_BY_ZERO`) before emitting partially valid data. All control signals
are bounded by construction (recorded normalisation) rather than silent
clamping; `validateControlBundle` checks every channel leaf, monotonic time,
`x ∈ [−1,1]`, `envelope ∈ [0,1]`, rational tempo and ordered rational events.
SVG export enforces per-layer and total element caps and a maximum SVG size.

## Practical creative applications

- **Ink/painting/print:** gesture pressure for brush weight; memory for
  fading/wear; drift for plate registration; phase for non-beat animation.
- **Direct animation / title design:** broken repetition, print misregistration
  and material erosion that evolve without randomness.
- **Audiovisual chamber work:** shared control bundle with independent
  projections; visual weight and musical phrase resolve together without VJ
  beat-flash synchronisation.
- **Physical control / lighting (future, via Connect/host):** gesture drives
  actuator pressure/velocity; drift drives slow fixture drift/registration
  offset; memory drives persistent fade; phase drives polyrhythmic cue timing.
