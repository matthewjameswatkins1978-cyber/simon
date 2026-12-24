# SIMON-CONNECT-PERFORMANCE-002 — Performance and control infrastructure receipt

Authority: Matthew Watkins · Coordinator: Lucy · Owner: Pi Connect (`pi-simon-baby-connect-7b758faf`)
Branch: `baby/connect-001` · Base: `17cddca` (LIVE-001) · Key commit: `98173da` + audio-schedule increment
Canonical commission: SIMON issue #7, Lane C.

## What was built (capability areas)

### 1. MIDI performance capture — `src/baby/connect/live/capture.ts` (native-tested)

- `CaptureEngine` over the authoritative `SharedClock`. States: `idle → counting_in → recording → review → idle`, plus observable `cancelled` with explicit `acknowledgeCancelled()`.
- Count-in: 1..8 bars over the shared `TimeMeter`; the recording downbeat is an exact rational boundary computed via `barBeatToQuarterBeats` (handles `quarter` and `meter_denominator` units). Mid-count-in review is refused (`COUNT_IN_UNFINISHED`); cancel discards and reports.
- Timestamps: every event carries **both** an exact rational quarter-beat (relative to take start = structural, tempo-map safe) and monotonic host ms (evidence). No wall-clock input anywhere.
- Original takes are frozen (`Object.freeze`) at commit with the validated `Timebase`; every edit is an explicit ordered patch: `quantize` (grid/preserveOffset via `quantizeBeatPreservingExpression`), `transpose` (clamped 0..127), `velocityScale`, `trim` (half-open window). Derived takes reference `from` and replay edits over a copy — originals never change.
- Budgets: 64 takes, 4096 events/take, 64 derived takes, 8 edits/take — all refused explicitly (`TAKE_FULL`, `TOO_MANY_TAKES`, `EDIT_BUDGET_EXCEEDED`).
- Record gate accepts the seven MIDI-1 performable kinds only (clock/transport/SysEx never recorded); bounded per the same purity rules as the rest of `live/`.

### 2. Conversational patching foundation — `src/baby/connect/live/params.ts` + `cv.ts` (native-tested)

- Typed, discoverable parameters: `ParamSpec` (id/label/kind continuous|momentary|toggle|enum/unit/min/max/choices/default/`disconnectPolicy`/`suggestedCurve`/description), validated on registration. `ParamRegistry.discover(query, kind)` is the conversational surface ("what can I control, in what unit, over what range").
- Dynamic virtual controls: knob/fader/button/pad/encoder definitions bound to parameter ids; `moveControl` clamps into the parameter range with provenance, `defineControl`/`removeControl` manage the surface.
- Disconnect safety is per parameter: `hold-last` or `safe-default`, resolved by `safeDisconnectValues()` for the host to apply.
- Extended `UniversalControllerRouter` mapping with an explicit `invert` flag (validated as boolean; `1 − x` applied before curve/out-range), plus registry-backed mapping construction (`controllerMappingFor`). One controller → many targets, learn/re-learn, soft takeover, deadband, smoothing/slew and saved maps come from LIVE-001's `cv.ts` unchanged.

### 3. Performance console — `src/baby/connect/live/performance.ts` (native-tested)

- Cue bookkeeping over the single clock: `currentCue`/`nextCue`, `preview` (dry-run, provably no mutation), `take` (explicit execution), `tick` (auto-execute+consume due cues in deterministic order).
- Hard gestures: `hold`/`resume` (wrapping the authoritative clock pause/resume, idempotent), `setVisualFreeze`, `setBlackout` (clamped 0..1), `stopAllMedia` (counted), `safeStop` (deterministic ordered gesture: freeze off → stopAllMedia → release hold → stop transport).
- Deterministic capture/replay: every state change is logged with `seq`, `hostMs` and the exact rational beat; the bounded log (8192 entries with counted eviction) replays in-order into a fresh console producing the same final state. Cue actions reference registry parameters so patching and cues share one vocabulary.

### 4. Host integration seams

- **Browser Web MIDI adapter seam** — `src/baby/connect/live/browser-midi.ts`: wraps a *host-obtained* `MIDIAccess` (permission UX stays with the host; this module never requests/grants) into the existing pure `MidiTransport`. Enumeration, open, hot-plug via `onstatechange` (detachment detected from the opened port's live state — Web MIDI keeps disconnected ports enumerated), bounded inbound behaviour, explicit `closeAll()` for safe stop. Label: adapter behaviour native-tested against a fixture access object; **hardware/browser qualification remains unverified** until exercised on real devices.
- **Audio scheduling seam** — `src/baby/connect/live/audio-schedule.ts`: `buildAudioSchedule` converts captured/derived events into exact sample-domain onsets (rational beat → seconds → samples, floor); `LiveAudioScheduler` polls contiguous audio blocks, reporting each event's `offsetInBlock` within the half-open window, pairing note-offs to live voices, refusing non-contiguous polls explicitly (no silent drops), budgeted at 4096 events. The host does all synthesis and device timing; this seam claims no real-time device behaviour.

## Coordination (native Pi Intercom)

- **Pi Sound** (`01a2a5af-8b42-77d7`, F:\Projects\simon-baby-sound, `baby/sound-001`): timing/control contract exchanged (Sound conforms to SharedClock; Sound owns instruments + sample math). Capture event format (event fields + 0..127 gateway, velocity16 mapping, tuningCents/articulation instrument-internal) delivered in a follow-up. Receipt observed.
- **Pi Graphics** (`01a2a5af-355e-75e2`, F:\Projects\simon-baby-graphics, `baby/graphics-001`, cfd26bc): commission confirmed; ClockSnapshot + params + planned console shapes delivered; stable contract commit promised at checkpoint. Visual Freeze/Blackout map onto its scene layer; integration is its job on its checkout.
- **Pi Maths** (`01a2a5af-16f9-7396`, baby/maths-001): wish list delivered (bounded control curves, median-slope drift, bpm smoothing tracker) with ownership boundary (Maths = pure functions; Connect = contracts/clock/state). **Maths delivered @8934024c** (controlTransfer.ts, clockEstimation.ts, 673/673); wiring waits for Lucy's integration pass — consumers named: mapping curves (`cv.ts`/`params.ts`) and a robust drift alternative (`clock.ts` docs).
- **pi-bits session** (`01a2a4df`): not Lucy/Astra/POST — separate harness mission (PI-CONTINUITY-002). POST alignment routes through Lucy per its own statement; Astra unreachable unless Lucy provides the endpoint.

## Validation evidence

- `npm test`: **609/609 pass** locally (includes `tests/baby_connect_performance_002.test.ts`, 31 focused tests: count-in exactness incl. 3/4 two-bar case, take budgets, edit ordering with original-immutability, trim/clamp, param discovery/disconnect policies, inversion, console cue/preview/take/hold/freeze/blackout/safeStop, log replay equivalence, bounded eviction, browser-adapter authorization/hot-plug/send/close, beat→sample exactness, contiguous block polling, derived-take playback).
- Purity scan of the four new modules: no `node:*`, no `eval`/`Function` (comments only hit).
- All edits to pre-existing files (`cv.ts`, `live/index.ts`) applied through Threadmoth with certificates (text provider, exactly-one cardinality, preservation checks: unrelated bytes unchanged, LF profile preserved).

## Honest limitations / maturity

- Physical MIDI/audio hardware: **explicitly unqualified** — no device, OS-driver, or latency measurements were licensed or performed. Web MIDI adapter and audio seam are virtual/native-tested only.
- Real-time performance is **not claimed**. The scheduler maps deterministic sample windows; actual callback timing, Jitter, and dropout behaviour live in host adapters and require device qualification first.
- MIDI-2/UMP capture is out of scope for this increment (UMP transport from LIVE-001 remains available for later capture wiring).
- Graphics advanced-cue content, and Sound-specific instrument parameter names, will settle during Lucy's integration; registry ids used here are examples.

## Suggested next legitimate actions

1. Lucy review of `baby/connect-001` between `17cddca..HEAD` for integration alongside Sound's `baby/sound-001` and Graphics' `baby/graphics-001` deltas.
2. Integration wire: `ParamRegistry.controllerMappingFor` + Maths `controlTransfer` curves into one router path (one-line imports each).
3. Hardware qualification pass (Matthew's real MIDI keyboard + audio interface) before any live-performance claim; adapter already reports `hardware-unverified`.
4. Optional next increments: MIDI-2 UMP capture transport, count-in aural click via host render, feedback (LED/display) wiring through the browser adapter.
