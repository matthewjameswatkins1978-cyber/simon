# Proposed friendly Simon API — SIMON-MUSIC-006

Status: **research proposal only**. Nothing below is implemented in production;
the production owner (Antigravity) decides packaging. No new syntax is required.
The complex algorithms live behind these small record-in/record-out calls,
either as a pure native/stdlib function or as a host-granted offline capability.
`prototypes/api.mjs` is the tested JS reference shape; `artifacts/api_smoke.json`
records its observed smoke result.

## 1. Surface

One optional namespace/module surface (`music.frontier` proposed, or plain
`std.music`/host capability additions if the owner prefers):

```simon
// Pure: no host effects, bounded, deterministic. Suitable for std.music or a
// pure native module.
music.voice_lead_global(
  chords: list<list<num>>,          // explicit pitch classes in tuning steps
  voices: list<VoiceSpec>,         // explicit voice identities and registers
  tuning: text,                    // "12-edo" | "19-edo" | "31-edo" | {name, octaveSteps}
  style: LeadStyle                 // parallel/leap/guitar/spacing options
) -> LeadResult

// Host capability: offline PCM/WAV render, never called from an audio callback
// or interpreter loop. Requires explicit offline render grant.
audio.render_wav(
  score: RenderRequest             // explicit tuning, sample rate, events/mode
) -> RenderResult
```

`VoiceSpec` / `LeadStyle` / `LeadResult` and `RenderRequest` / `RenderResult`
are ordinary record types; exact field names are for the production owner to
finalize. Reference shapes used in `prototypes/api.mjs` and artifacts:

- `VoiceSpec`: `{ id: text, min: num, max: num, max_leap: num, has_max_leap: bool }`
- `LeadStyle`: `{ forbid_parallel: list<num>, max_spacing: num, has_max_spacing: bool,
  guitar: bool, guitar_open_steps: list<num>, guitar_max_fret: num, guitar_max_span: num }`
- `LeadResult`: `{ ok: bool, code: text, cost: num, motion_cost: num, hand_cost: num,
  steps: list<list<num>>, frets: list<list<num>>, violations: num, states: num }`
- `RenderRequest`: `{ tuning: text, sample_rate: num, tempo_bpm: num, total_frames: num,
  mode: text, table_size: num, oversample: num, taps: num, max_polyphony: num,
  events: list<{ track: text, wave: WaveSpec, step: num, start_frame: num, end_frame: num, gain: num }> }`
  with `WaveSpec` = `{ kind: "sine" }` | `{ kind: "pd", break: num }` |
  `{ kind: "fm", index: num, ratio: num }`.
- `RenderResult`: `{ ok: bool, code: text, bytes: num, sha256: text, frames: num,
  peak: num, rms: num, clipped: num, polyphony_peak: num, lut_bytes: num }`

## 2. Friendly behaviour

- **Explicit tuning always** — no implicit 12-EDO/MIDI default; missing or
  unknown tuning returns `ok:false, code:"INVALID_TUNING"`.
- **Explicit pitch material** — chords are lists of integer steps (pitch classes
  reduced modulo `octaveSteps`); voices are ordered low-to-high with explicit
  `min`/`max`; optional `max_leap` is a per-voice integer bound.
- **Bounded work** — voices ≤ 6, chords ≤ 32, candidates/chord ≤ 2048,
  transitions ≤ 4,000,000, table size 64..65536, sample rate 1k..384k,
  duration ≤ 30 s, events ≤ 2048, polyphony ≤ 16 (default 4). Exceeding a
  bound returns a specific error code, never an unbounded approximation.
- **Deterministic** — serial ties are broken by deterministic candidate order;
  identical input yields identical steps/cost/PCM hash. No timestamps,
  random seeds, or wall-clock behaviour enter the algorithm.
- **Failure records, not hidden attempts** — `voice_lead_global` returns
  `INVALID_TUNING`, `INVALID_VOICES`, `INVALID_CHORDS`, `CANDIDATE_LIMIT`,
  `TRANSITION_LIMIT`, `EMPTY_CANDIDATE_SET`, or `INFEASIBLE`;
  `render_wav` returns `INVALID_WAVE`, `NON_PERIODIC_FM_RATIO`,
  `INVALID_FREQUENCY`, `INVALID_TIMING`, `POLYPHONY_LIMIT`, `DURATION_LIMIT`.
- **One call hides the curtain** — candidate generation, DP/Viterbi, LUT
  integration, ADAA/oversampling or FIR, envelopes, mixing, and WAV packing
  are not exposed as required Simon code. Advanced knobs (`mode`, `table_size`,
  `oversample`, `max_polyphony`) are optional explicit fields with documented
  defaults so a simple call is short.

## 3. Illustration (conceptual Simon usage; not compiled on f8140)

```simon
// Music-theory query: I–vi–IV–V–I on four explicit guitar strings.
let req = {
  chords: [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2], [0, 4, 7]],
  voices: [
    { id: "d", min: -10, max: 20, max_leap: 8, has_max_leap: true },
    { id: "g", min: -5, max: 25, max_leap: 8, has_max_leap: true },
    { id: "b", min: -1, max: 28, max_leap: 8, has_max_leap: true },
    { id: "e", min: 4, max: 32, max_leap: 8, has_max_leap: true }
  ],
  tuning: "12-edo",
  style: {
    forbid_parallel: [7, 0], max_spacing: 0, has_max_spacing: false,
    guitar: true, guitar_open_steps: [-10, -5, -1, 4],
    guitar_max_fret: 15, guitar_max_span: 4
  }
}
// music.voice_lead_global(req...)

// Four-track Glass '78 audio: events are explicit integer frames; the host
// renders offline with ADAA2-LUT and returns metadata + a WAV artifact.
// audio.render_wav({ tuning: "12-edo", sample_rate: 48000, mode: "adaa2-lut", ... })
```

The tested JS reference `createMusicResearchApi` exposes the same idea as
`voiceLead(request)`, `glass78(options)`, and `aliasReport(request)` and returns
plain records or `{ ok:false, code, message }` for domain failures.

## 4. Integration boundaries and authority

- `music.voice_lead_global` is pure and effect-free; it can live in `std.music`
  or a native module with no new grant. Production snapshot `f8140ae` already
  has native module syntax (`LIBRARY-002`) and `std.music` has only per-transition
  sorted-L1 `music.voice_lead`; this call would be additive and optional.
- `audio.render_wav` is a host capability (offline, bounded, grant-gated);
  production `f8140ae` has `console.play_tone` in the creative console and a
  `musical_pattern` presentation contract requiring `music.tone`, but no
  stdlib oscillator/renderer. Implementing this proposal requires an explicit
  offline render grant and must never be invoked inside an audio callback or
  interpreter loop.
- Failure ordering/diagnostics and resource accounting belong to production
  (`ResourceBudget`/fuel/allocations); the JS prototype exposes its own
  bounded counters (`transitionsTested`, `statesEvaluated`, `opsEstimate`,
  bytes) as a reference, not as a claim about production fuel.
