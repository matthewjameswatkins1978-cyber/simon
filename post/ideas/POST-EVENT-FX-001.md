# POST Event FX — musical event instruments

**POST-EVENT-FX-001 • Proposal R1 • 28 December 2026**  
**Origin:** Matthew Watkins and Lucy, POST design discussion.  
**Audience:** Astra / Business / POST implementers. **Status:** design proposal, not implemented or tested.  
**Parent:** POST-AV-001, one show / one clock / one state graph. Preserve accepted SIMON baseline and current POST beta. Do not change runtime until the design is accepted.

## 1. Intent

Matthew wants insertable MIDI generators, transformations and expressive processes before any synth, sampler, drum instrument or external MIDI destination, in the spirit of Logic's MIDI FX but native to POST. Make a collection that is as interesting to a musician as a good instrument, not a bundle of randomisers. The most important distinction: a conventional MIDI FX changes notes, but a musical Event FX can understand the relationships between notes, voices, rhythm, harmonic context and other players.

Use **Event FX** as the umbrella; “MIDI FX” remains a useful discovery term. A device operates on timestamped, typed musical events and optionally publishes named control/analysis signals. It never needs audio to produce an audible effect; Baby Sound or an admitted external instrument does that. A visual device may subscribe to the same musical events/control signals. Do not implicitly turn every note into a visual trigger.

```text
Keyboard / pad / clip / SIMON / captured phrase / clock
       → track Event FX chain → admitted instrument → existing audio routing
                            ↘ authorised external MIDI output
       ↑ optional read-only harmony / phrase / rhythm context from other tracks
       ↘ selected typed controls/events → existing Connect routing → visual or audio parameters
```

Each block can be reordered, enabled, auditioned, saved as preset, learned to hardware and inspected. A small chain should be accessible live: play a single note, get a useful behaviour, turn one or two knobs, capture the result and move on. Do not reproduce any existing product interface or bundle third-party musical phrases.

**Standing working convention requested by Matthew:** capture new POST design ideas in this repository's `post/ideas/` directory as individually named proposal documents so Astra can retrieve them when Matthew authorises work. Distinguish ideas from implementation, acceptance and evidence. Do not treat capture as permission to start building. Keep existing ideas intact and link meaningful related documents rather than duplicating them.

## 2. Research and actual reuse

Research references (interaction and musical ideas only; do not copy code, artwork, presets or proprietary UI):

- [Apple Logic Pro MIDI plug-ins](https://support.apple.com/en-mide/guide/logicpro/lgcef1c11e8f/10.7/mac/11.0): ordered real-time note and controller processors upstream of the instrument; a scriptable processor.
- [Bitwig Note FX](https://www.bitwig.com/userguide/latest/note_fx/): cross-track harmonic input, expression and note transformation; note timing that would precede arrival requires compensation.
- [Ableton Live MIDI Tools](https://www.ableton.com/en/manual/midi-tools/): separate clip transformations and generators, scale-aware editing and per-note-expression editing. These are not all streaming insert effects; borrow the explicit distinction.
- [Scaler 3](https://scalermusic.com/products/scaler-3/): voicing alternatives, chord context, substitutions and harmony-aware arrangement; use these as musical workflow research, not a chord-content library.
- [Torso T1 manual/overview](https://docs.torsoelectronics.com/t1/what-is-the-t1/t1-overview/): immediate performance controls for evolving algorithmic patterns, independent cycles, gates, pulse distribution and variation.

### Repo observations, not promises

Read on 28 Dec: `post/living-graphics/post/README.md` identifies **post/living-graphics** as the branch owning POST work and pins SIMON 6cec1f3. Its `post/GROOVEBOX.md`, `post/groove.mjs` and `post/ASSISTANT.md` show eight lanes, independent 1–16 step length, deterministic chance, accents/repeats, swing, bass slide, work/live banks, cue/take, fixed prepared audio loops and an assistant with revision-fenced actions. Current tested documentation explicitly limits external MIDI/hardware, full restart persistence, tempo in that version, and sustained physical performance. A parallel `post/resonator-integrated` branch exists; its README makes the same branch-ownership claim and describes a later beta. Reconfirm latest head, current release lineage and exact APIs before implementing. Do not merge whole branches or revive the old Terminal A checkout just to obtain a feature.

Actual SIMON exports inspected on `post/resonator-integrated` (paths below are source references, not new proposed APIs). Validate these against the accepted pin/target before importing:

| Existing seam | Proper use |
| --- | --- |
| `src/baby/sound/theory/harmony.ts` | `identifyChord`, `estimateKey`, `romanNumeral`, `diatonicChords`, `classifyCadence`, `modalMixture`, `secondaryDominant`, `tritoneSubstitution`, `dominantSubstitutions`, quartal/quintal/pandiatonic construction. Facts, interpretations and ambiguities remain separate. |
| `src/baby/sound/theory/counterpoint.ts` | `checkVoiceLeading`, `generateSATBVoicings`, `voiceFourParts`, `generateSpeciesCounterpoint`, `checkSpeciesCounterpoint`. Use bounded phrase preparation where appropriate, not an unrestricted live solver. |
| `src/stdlib/music-voicing.ts` | `solveGlobalVoicing`, `validateVoicingProgression`, explicit voice/guitar specs, tuning and meters. Reuse for phrase/global work; live uses bounded candidates or prepared lookup. |
| `src/baby/sound/theory/tunings.ts` | Scale IDs, `scalePitchClasses`, `quantizeToScale`, tuning conversions and expressive pitch. Handle ties and note/octave mapping explicitly. |
| `src/baby/sound/theory/melody.ts` | `analyseMelody`, `melodicSimilarity` for motif, contour, phrase and variation checks. |
| `src/baby/sound/theory/settheory.ts`, `twelve-tone.ts` | Pitch-class transformations, interval vectors, prime form, row validation and P/I/R/RI operations. |
| `src/baby/sound/theory/rhythm.ts`, `profiles.ts` | Metric strength, swing, rhythm analysis and explicit style profiles. Profiles are optional conventions, not laws of music. |
| `src/stdlib/pattern.ts`; Baby Sound pattern/score/expressive-MIDI/render seams | Pattern algebra, prepared patterns, actual instruments, expressive output. Reuse or bridge the existing groovebox implementation rather than creating its rival. |
| `src/baby/maths/index.ts` | Bounded oscillators, beat-domain math, deterministic sampling, control curves and smoothing. |
| `src/baby/connect/live/index.ts` | SharedClock, ParamRegistry, PerformanceConsole, CaptureEngine, live envelope, MIDI/MPE allocator, audio schedule, authoritative cue/transport. Use the existing loss reporting and device adapters. |

Baby Sound's `theory/index.ts` explicitly exports all the theory families. `package.json` has tree-shakeable subpath exports, but specific theory exports may require an approved build bridge. Verify actual import surface. If a missing capability requires a Baby/core change, isolate the proposal and obtain approval; don't fork the musical mathematics inside POST. Current repository AGENTS.md mandates zero runtime dependencies, host-owned effects and evidence over claims. Respect these.

## 3. The instrument family — 50 device proposals

This is the design catalogue, not the first release scope. All have explicit stable IDs, typed params, deterministic reset rules, read-only explanation and cost declarations. Modes: **L** causal live; **P** prepared phrase/clip (can launch live once prepared); **L/P** both with explicit latency and semantic differences. An output can only be applied through the current sink's capability contract.

### Generation and pattern (10)

| ID / name | Musical behaviour; principal controls | Mode |
| --- | --- | --- |
| 01 arp | Arpeggiate held notes; direction, octave, speed, gate, latch and ordering. | L/P |
| 02 chord-key | One key/pad to a user-built chord/interval recipe; root, quality, inversion. | L/P |
| 03 motif | Repeat or develop a user/SIMON motif; length, contour, octave, rhythmic template. | L/P |
| 04 euclid | Evenly distribute pulses among steps (exact hit count); steps, hits, rotation, accent. | L/P |
| 05 polymeter | Independent cycle lengths and phases; synced to the one shared clock, no common-LCM buffer allocation. | L/P |
| 06 weighted-walk | Walk between permitted scale degrees with bounded leaps, direction persistence, transition weights. | L/P |
| 07 markov | Finite user-defined or user-material-derived transition table; editable weights, seed, max phrase length. | L/P |
| 08 cellular | Local deterministic cellular rule maps cells to pitches or strikes at each beat. Width/generation caps. | L/P |
| 09 step-pattern | Existing groove/step data exposed as composable event source; length, accents, repeat, start/reset. | L/P |
| 10 fractalist | Recursive subdivision and self-similar motif transform; hard recursion/event cap, density, depth. | P; bounded L later |

### Musical theory and arrangement (15)

| ID / name | Musical behaviour; principal controls | Mode |
| --- | --- | --- |
| 11 scale-guard | Map incoming pitch to chosen scale; direction, nearest/strict, preserve chromatic passing notes option. Preserve note-off identity. Off by default for drum maps. | L/P |
| 12 harmonic-ear | Infer candidate chords/key from explicit source/pattern or live note window; publish context, alternate candidates, confidence/staleness, manual lock. Does not change note pitches. | L/P |
| 13 harmoniser | Scale-aware or chord-aware thirds/sixths/octaves, configurable voice count, ranges and voice enable. Not simple fixed semitone duplication unless chosen. | L/P |
| 14 voice-weaver | Voice leading with held/common tones, minimal motion, register bounds, optional counterpoint rules, drop/open voicings. Chord changes become a coherent set of independent voices. | L/P |
| 15 bass-conductor | Root/third/fifth/pedal/walking approaches; react to current chords and optionally upcoming known harmony; lock to kick/phrase, preserve input rhythm option. | L/P |
| 16 counterpoint | Produce a genuinely independent second line. Prepared first/second species via existing solver; live bounded response with consonance on strong beats, controlled dissonance/passing notes, contour and cadence goals. | L/P |
| 17 reharmoniser | Suggest or privately prepare alternative supporting harmony for a captured melody: functional, modal, chromatic or quartal, preserving selected melody notes. Never silently replace the live progression. | P |
| 18 cadence | Goal-seeking phrase ending; choose destination tonic/chord or avoid resolution, phrase length, strength, optional suspension. Uses explicitly known future context only. | P; causal L cue mode |
| 19 borrowed-light | Parallel-mode modal mixture with selected borrowed degrees/chords; strength, permitted sources, harmonic anchor. Preview candidate changes. | L/P |
| 20 harmonic-detour | Secondary dominants, tritone substitution and chromatic-mediant candidates with target chord preserved; select allowed families, max tension, keep bass. | P |
| 21 gravity | Weighted attraction to pitch centres, scale degrees or chord tones that changes with beat strength/phrase and approach to goal. “Freedom” is not random error. | L/P |
| 22 pitch-laboratory | Pitch-class set manipulation: transposition, inversion, complement, common tones, interval-vector constraints (12-EDO explicitly). Preserve pitch spelling separately from pitch-class math. | L/P |
| 23 twelve | Transform a validated twelve-tone row with P/I/R/RI and transposition; choose register, rhythm, row index; no repeated row members before completion in strict mode. | L/P |
| 24 temperament | Explicit tuning/EDO/ratio mapping, tuning cents offsets, held retune policy (lock or declared slide), limitations/approximation for target sink. | L/P |
| 25 string-theory | Playable guitar/bass fretboard voicings and string assignment, configurable tuning, capo, hand span, fret range; optional strum/picking order. Refuse impossible shapes rather than silently fake them. | P; precomputed L |

### Rhythm (10)

| ID / name | Musical behaviour; principal controls | Mode |
| --- | --- | --- |
| 26 groove-map | Apply a stored beat-relative timing and velocity profile; resolution, strength, lane roles; extract profiles from user performances in work. | L/P |
| 27 swing | Existing shared odd-subdivision timing; continuous amount, grid, phase. Prevent accidental double-swing. | L/P |
| 28 ratchet | Subdivide trigger into N strikes or articulated gates; count, acceleration, velocity decay, max event budget. | L/P |
| 29 echo | Timed repeats with optional transposition or drum remap; taps, spacing, feedback bounded by number/lifetime, kill descendants on stop. | L/P |
| 30 gatekeeper | Pattern/logic mask gates events on accents, positions or signal thresholds; note-off always matched. | L/P |
| 31 displacement | Shift/rebase parts against meter; phase, grid, positive delay, explicitly compensated early mode. | L/P |
| 32 metric-mirror | Augment/diminish or reverse captured rhythmic phrases; ratio, phrase boundaries, anchor. No live retrograde pretending to predict future events. | P |
| 33 cross-rhythm | Generate N:M subdivisions/accents or rotate multiple lanes, exact rational beat times, optional reset at cue. | L/P |
| 34 drummer | Structured ghost notes, accent hierarchy, kit-specific articulation and bounded correlated timing deviations, not drunken uniform noise. | L/P |
| 35 pocket | Shared rhythm-section role model: bass/kick alignment, push/pull relative offsets, repeatable drift and accent correlations. Independent track instances consume the same versioned groove context. | L/P |

### Expression and control (7)

| ID / name | Musical behaviour; principal controls | Mode |
| --- | --- | --- |
| 36 dynamics | Velocity compress/expand/curve, floor and ceiling, preserve zero-velocity note-off semantics at MIDI boundary. | L/P |
| 37 accent | Metric and phrase accent templates; intensity, subdivisions, passage/anchor beats. | L/P |
| 38 phrase-breath | Envelope of dynamics and gate length across phrases, optional lyrical arcs, short rests; use known or captured boundaries. | L/P |
| 39 strum | Directed stagger between chord voices, spread, velocity cascade, direction memory; held voices and release mapped. | L/P |
| 40 articulation | Staccato/tenuto/legato, gate, retrigger rules, monophonic note priority, optional portamento control only for supported sinks. | L/P |
| 41 expression | Generate per-note pitch/pressure/timbre contours or channel-level expression with explicit channel conflicts and loss. Rate-limited, smoothed and individually addressable. | L/P |
| 42 touch | Map playing pressure/velocity or admitted controller to multiple expressive destinations using Maths curves; soft pickup. | L/P |

### Evolution, interaction and cross-media (8)

| ID / name | Musical behaviour; principal controls | Mode |
| --- | --- | --- |
| 43 probability | Seeded per-note or per-step gate probability with reset/loop policy and accent protection. | L/P |
| 44 conditions | Every Nth cycle, fill, previous event, explicit scene condition; deterministic finite predicates; no unbounded script. | L/P |
| 45 mutator | Alter a bounded captured motif over repetitions with protected anchors, edit distance/contour budget and a restore gesture; keep previous versions. | L/P |
| 46 morph | Interpolate aligned patterns/phrase parameters; deterministic event selection and pitch resolution; no naive interpolation of unequal note sets. | L/P |
| 47 call-response | Capture a bounded call, answer via controlled variation after a defined boundary, leave spaces; never claim to respond before hearing the call. | L/P |
| 48 pendulum | Oscillate between two prepared musical states, with hysteresis for discrete choices, sync/free modulation from shared clock. | L/P |
| 49 invisible-hand | Correlated performance variation across tracks (shared slow influence + separate local noise); reproducible and rate limited, respects manual overrides. | L/P |
| 50 conductor | Publish shared harmonic/tension/density/phrase/control context and rhythmic pulses to selected subscribed tracks/visuals. No second conductor or direct stage authority; use existing Connect registry and cue system. | L/P |

## 4. The theory devices deserve special treatment

### A. Harmony is a sidechain, not a global assumption

Define a versioned read-only HarmonicContext on the existing typed event fabric: source, valid-from beat, expiry/maximum age, explicit tuning/scale, candidate chord pitch classes/root/bass, confidence or ambiguity (not fake calibrated probability), user lock, optional *known* next-chord boundary. Sources: manually locked root/scale; declared chord lane; admitted live chord detector; captured/prepared phrase. Priority: explicit manual/score truth while valid, then selected detector; never let arbitrary tracks fight to declare the key. Late detection is causal and can be wrong. Show “uncertain” or “stale”; freeze last valid context for a configurable short window then pass input / fallback to selected scale / rest according to per-device policy. Atonal, serial, chromatic and percussion tracks can deliberately opt out. Do not assume a key or convert every interesting non-chord tone into a mistake.

For live chord capture, define configurable simultaneity grouping / settling (e.g. 25 ms initial proposal), minimum evidence, ambiguity/stability checks and explicit latency. A chord symbol such as C6 / Am7 over C is ambiguous without context. Let a player choose or lock the meaning. For prepared note clips use complete analysis; do not leak future clip information into a purported causal mode. Cross-track contexts have explicit dependencies; reject cycles unless a deliberately delayed previous-context bus is defined, with bounded update and no instantaneous feedback.

### B. Voice Weaver: actual independent voices

User can select SATB, pop keyboard, jazz/keyboard or string roles, custom ranges, number of voices, preserve supplied melody/bass, and assign each to an instrument. The 4-knob panel: **Movement**, **Spread**, **Colour** (allowed chord-tone/extensions set, not an opinionated dissonance formula), **Independence** (selected profile's voice-leading constraints). Advanced view exposes exact constraints.

Use existing voice-leading/voicing solvers. Prepared phrase mode can optimise globally across known progression with fixed endpoints; live mode uses bounded precomputed voicing candidates and costs measured from last committed voices. Hard constraints (range, mandatory voices, sink capabilities, no disallowed crossing if selected) filter candidates first. Soft costs include total motion, common-tone retention, crossing/parallel intervals only according to selected style, register comfort and voice spread; deterministic tie-break. Reconcile note-ons/offs by stable voice identity. A held common pitch should sustain where supported, rather than unnecessarily retriggering. If held-note pitch changes are unsupported, perform explicit, ordered old-off/new-on at the boundary. No expensive solve inside audio callback. If no valid solution, keep the previous admitted voicing for limited context validity or pass original notes; report reason, never publish an invented solution.

### C. Counterpoint, bass and phrases

Counterpoint is not harmonisation at thirds. A second melodic line has its own contour, rests, range, rhythmic motive and phrase trajectory. Classical mode uses first/second species constraints on consonance, motion, permitted passing dissonance and cadence; default free mode uses softer style goals. Strict species uses the actual Baby Sound generator/checker on a known cantus in work, validates output, and only then cues it. Live mode cannot guarantee global species constraints for an unheard line. It chooses from bounded candidates over currently valid harmony / last input, with optional delay or response phrase, directed motion and interval/leap limits. If no musically valid candidate, a rest is a legitimate result. Let user choose density and contrary-motion bias; protect voice ranges and avoid overflow.

Bass Conductor: distinguish harmonic rhythm from surface rhythm. A walking-bass mode may target a known forthcoming root using diatonic/chromatic approach notes only when that next harmony is available; an unknown future chord gets a causal line. Keep root/guide-tone/pedal and kick-locked modes; a dub bass player should not be forced into walking jazz. On a drum input, use the Pocket and role map, not pitch quantisation.

Harmonic Gravity: favour stable target degrees/chord tones on stronger beats, allow intentional passing/neighbor tones on weaker ones, avoid automatically removing chromaticism. Use a small weighted candidate set filtered by range, allow user-set tension profile and preferred direction; display actual selected rules. Do not pretend musical tension is a universal scalar derived objectively from acoustics. Expose a compositional tension knob as a chosen policy.

Reharmoniser/Detour: preserve the player's material and selected melody/bass constraints; present 2–4 candidates with explanations, e.g. “keeps your top note; changes predominant colour”, distinguish rooted analysis from hypotheses. Render as private audition and accept via cue. No covert harmonic takeover.

### D. Tunes beyond equal temperament and functional harmony

Keep original pitch spelling, pitch identity, scale degree (where known), sounding pitch in cents, tuning ID and note instance distinct. Use pitch-class models only in their declared tuning domain; do not reinterpret 19-EDO as 12-EDO. Baby Sound's tuning functions are the authority where available. Dispatch to internal synth with native tuning/expressive pitch; external targets declare support for MIDI1 per-channel bend / MPE (zone size, bend range) / MIDI2 subset. Show loss if polyphonic tuning or per-note pressure cannot be conveyed. Refuse or choose explicit approximation; never silently tune every voice by one shared bend.

### E. A drummer who knows where the bass player is

Pocket receives one groove-role context, not a pool of uncorrelated random timing. Estimate or author per-role mean offset, groove template, bounded shared drift and per-role local residual. A bass line can follow the kick or land deliberately a little behind; hat can push independently. Retain a common beat anchor. Negative offsets on *unscheduled* live notes are impossible without added latency; report delay compensation or disable that choice. Train/import only on user-provided or authorised material. Do not imply a statistical estimate is an artistic judgement.

## 5. Runtime contract — small mechanisms, not 50 engines

Reuse the existing canonical event envelope and transport. The following are required semantics, not a competing wire format or claimed existing interface:

- Stable event and note-instance ID, source/track/stream identity, origin/descendant relation, graph revision, epoch/sequence, timestamp in existing authority domain (exact rational beat plus host/sample dispatch as appropriate), kind, typed payload (note-on, note-off, expressive update, CC, declared trigger, context or control).
- Internal notes have explicit pitch/tuning identity, velocity/gate expression and destination-independent voice ID; map to protocol at sink boundary. Normalize note-on velocity zero to note-off; validate all finite values. Note-off pairing is stored from note-on output, never rerun under changed pitch/scale/probability.
- Single bounded processor interface: prepare/validate on work revision; admit immutable graph at cue; process bounded event batches or clock windows; reset at a declared boundary; inspect/checkpoint deterministic state; release owned voices. No hidden wall-clock PRNG or network/LLM in event loop. Use shared seeded functions indexed by session/instance/phrase/seed/cycle as required. Identical inputs, state, tempo map and seed produce same output; version algorithms.
- Device descriptors: ID/version, input/output types, latency mode, accepted context, discrete/continuous params (unit/range/default/automation rate), max output amplification and outstanding notes, per-block/cycle/phrase work/queue limit, capabilities, bypass semantics, and deterministic fallback. Use existing ParamRegistry + action manifest; AI discovers and proposes explicit actions, cannot mutate engine directly.
- Dependency graph: ordered device inserts; explicit split/merge/context routes with validation and cycle rejection by default. No free feedback. Distinct instances share immutable tables and code, not mutable note ledger or RNG. Compile/preallocate before cue; cost estimates and admission for new graphs.
- Streaming vs preparation: common musical primitives, one admitted schedule and output; no parallel playback engine. Prepare global optimisations, phrase reversals, motif extraction, set searches, complex strumming/voicings off timing-critical path. Return bounded status on deadline miss; use last prepared plan where safe. Only causal modes run live.
- Beat windows use exact existing clock, tempo-map changes, transport epoch and scheduled device dispatch. Future events have explicit cancellation keys. Short bounded lookahead based on host latency; do not dispatch far-ahead events to an uncancellable hardware output. Convert scheduled offsets to audio sample boundaries via existing scheduler. Never use independent per-device setInterval, DOM frame or browser UI time as the authoritative musical clock.
- Per-chain ledger owns descendant note-ons and future stops. A dropped input note consumes its subsequent note-off without emitting unowned off. Duplicates/unison collisions: retain per-instance identity internally; for MIDI1 same channel+pitch collisions apply a defined reference-count or retrigger policy. Handle note-off order, sustain, gate truncation, voice steal and expression reset. Release only owned notes on bypass/remove/reorder, take, track mute, stop, disconnect, panic or replacing a chain; cancel future children. Use channel-wide messages only on explicitly owned channels; destination constraints are part of admission. Panic/Guardian stop must always release independent of solver/UI failure.
- **Bypass:** pass subsequent input unaltered, cancel pending descendants and release transformed held notes exactly once; policy for whether still held inputs re-trigger passthrough must be declared and tested. For smooth transition between graphs, preserve notes only with compatible semantic ownership or explicitly release/remap. Do not cut unrelated live notes.
- Rate-limited modulation signals (source priority, smoothing, hysteresis for ints/enums) carry typed address, timestamps and actual contributions through Connect. Allow an LFO/envelope or note/harmony-derived signal to modulate another device or visuals, not only CC. Choose control sampling rates independently of render frame rate; coalesce redundant CC updates, not releases.
- Persistence: device list/order, params, preset ID, explicit contexts/route IDs, seed, version and reset mode are saved in existing POST project/cue model; capture dry input and optionally post-FX event stream separately using CaptureEngine. “Commit to clip” freezes a derived take, not overwrites raw input. Preserve reproducibility across reload; reject unsupported version/migrate explicitly. No new canonical file format for SIMON.

### Present beta migration: don’t pretend the existing loop player is already a note engine

Current living-graphics Groovebox bakes loops and consumes prepared sample buffers; it proves the early instrument path, not arbitrary-polyphony live inserts. Retain it initially. Use the same event chain to transform draft patterns into prepared note schedules/compatible outputs and visual control cues. Prove deterministic patterns, one-clock phase, cue replacement and all current groove tests first. Before promising live arp, harmony and sustained synthesizer expression, demonstrate a real shared note-event instrument sink (the accepted Baby Sound realtime consumer or integrated Resonator seam), using the current host-owned audio graph. Admit only supported outputs. Do not instantiate per-device AudioContexts, a second clock, rival groovebox, interpreter or synth DSP module. Preserve prepared loop playback until an explicitly tested migration.

## 6. Performance design and guardrails for Miss Mangle

All numeric budgets below are **proposed engineering admission targets, not measured performance**. Tune on the actual Pi hardware and OS. Baseline first with current performance desk, then an A/B run with FX. No real-time claims on desktop emulation alone.

- Initial reference load: 8 audio/MIDI lanes, 4 FX each, 120 BPM, 48 kHz audio where supported, mixed drum and 8-voice chord input; target a stress case of 16 lanes × 4 devices with dense generators and an active audience render, constrained by sink capacities. Default disabled/idle devices do no event work; don't poll 50 devices per frame.
- Initial host guardrails: 64 events maximum per device input/tick (admission splitting as necessary); configurable per-chain generated-event ceiling, starting at 128 pending events and 64 active voices, explicit total session outstanding budget (e.g. 2,048). Reserve off/release capacity before admitting note-on; overload never drops release. Prefer rejecting excess new generators/duplicates or reducing optional modulation rates over letting queues grow. Set per-sink limits before graph admission; avoid silent arbitrary truncation. Exact ceilings may be adjusted using telemetry.
- Reference aggregate steady input/output benchmark: 200 input events/s and up to 500 processed note/control events/s, burst 2× subject to sink cap; distinguish counts at each hop from final dispatch. Use bounded queues, event batches, typed arrays/ring buffers or pooling where justified by profiling, precomputed pitch maps/voicing tables, beat-window generation, lazy activation and worker-based phrase planning. No giant LCM superloop; independent cycles derive phase analytically.
- For physical MIDI output, account for actual packet throughput, running status, other traffic, sustained bursts and driver limits. Start conservatively (e.g. 2 KiB/s per classic DIN sink, reserve note release bandwidth); no universal bandwidth assumption for USB/MPE/MIDI2. Coalesce continuous controls and protect notes/transport.
- Event FX CPU budget target under mixed load: p99 evaluation under 0.5 ms per bounded scheduling batch on Pi, p99.9 under 1 ms, with no new worklet underruns or visual/audio timing regression beyond agreed baseline. Adjust batch size/lookahead according to measured host deadlines. Limit retained FX data initially to 16 MiB excluding instruments/shared samples. Use allocation/heap measurements, not guesses. Audio callback must not perform candidate search, blocking I/O or large allocation.
- Reuse POST governor: shed private preview refresh, expensive background preparation and assistant activity first; retain live schedule, release path and critical safety. When active FX budget is exhausted, stop adding optional work and expose reason. No silent clock slowdown or unpredictable note loss. Restart and AI cancellation must not change authoritative live graph.
- Stress report: Pi model/RAM/thermal conditions, kernel/audio backend, buffer size, sustained event rates, p50/p95/p99/p99.9/max processing time, scheduling lateness, queue high water, drops by kind, audio xrun/continuity, A/V drift, CPU/RAM/temp, idle vs loaded, hardware loopback and recovery. Mark unavailable measurements unknown. No physical output qualification before actual loopback.

## 7. Ergonomics — perform, do not administer

Add a narrow **Event FX** insert rack upstream of selected track instrument inside Groovebox/Mixer. One-row cards with name, bypass, status, primary 2–4 knobs, drag handle, actual input/output event meter, expand for advanced settings. Clear **work / cue / live** indication; new devices preview privately. Reorder in work, take at chosen boundary; never mutate running schedule from a drag alone. Maintain original POST visual identity; don't copy Logic or Bitwig.

- Search by musical task and family; distinction generator, modifier, analyst, control. Useful defaults and short explanations (e.g., “preserve top melody”, “favour contrary motion”). Expert panel with exact musical intervals, degree, range, tuning, units and rule diagnostics. No panel overload.
- MIDI learn and existing hardware macros: 4–8 generic assignable controls per selected device; soft pickup, feedback, stable IDs across page changes; device enable/bypass and latch clear; pedal for capture/restore, physical panic always available. Controller assignments are project state, not tied to screen position.
- Context selector: manual / named harmonic source / none, inspect last chord, alternate interpretation and validity, freeze/lock. Optional mini piano roll or voice trajectories showing actual input vs output, separate per-voice assignment; event spy/log at bounded refresh, not fake visualisation.
- Dry vs transformed record; preview compare and audition without altering stage. “Keep this” records phrase or preset in Bucket. Recall same seed if desired; “Variation” changes seed deliberately; cycle reseed policy visible.
- AI capability discovery: e.g. “Put a Euclidean pattern on the hats, five hits in thirteen steps; keep kick alone”, “Make the pad voicings take the shortest path, spare the top melody”, “Build a contrary-motion second voice from the phrase I just recorded”, “Map the Gravity knob to encoder three”. Agent prepares a proposal, reads current revisions, submits typed commands and observes receipts. Nothing new goes live without authorised take/live edit. No provider API required for device execution.

## 8. Delivery gates

Do not build all 50 at once. Different algorithms may use one shared code mechanism; devices are useful presets/contracts, not independent processes.

| Gate | Scope and exit criteria |
| --- | --- |
| G0 discovery | Inventory exact current head/worktree, branch ownership and source lineage, test baseline, verify Baby Sound theory import surfaces + audio sink. Read repository AGENTS.md, existing post/GROOVEBOX.md, post/ASSISTANT.md and active implementation contract. Publish reuse map, latency/sink contract, and explicit gaps. No core modifications. |
| G1 foundation | One compiled typed insert chain, per-instance state/ledger, bounded schedule, preset and work/cue/live handling, dry/wet capture, inspect/discover + basic rack. Build prepared Groovebox bridge for scale-guard, dynamics, euclid, probability and transpose/interval mode of harmoniser. A deterministic pure test harness and original groovebox regression pass. Demonstrate at least one downstream prepared sound and one control route. |
| G2 real-time slice | Shared admitted instrument sink; live keyboard/pad → arp, chord-key, scale-guard, dynamics, ratchet, strum; complete held-note safety and note-off/stop/reload/fault tests. Preserve playback while editing. Hardware MIDI1/MPE support only after actual sink qualification. |
| G3 theory collection | Harmonic Ear, Voice Weaver, Bass Conductor, Counterpoint, Gravity, temperament. Build prepared alternatives first, then bounded causal modes. Validate musical constraints and demonstrate independent parts. Reharmoniser and Cadence follow behind explicit preview/take. |
| G4 experimental collection | Pitch-class/serial, string voicings, Pocket, Call & Response, Mutator, Fractalist, morph, cross-media Conductor; implement remaining catalogue devices by grouping shared primitives. Add only those that provide useful musical behaviour and pass budget/safety tests. |
| G5 physical qualification | Real Pi/Miss Mangle resource measurements, actual I/O/controller loopback, hot-plug, MPE expression/reset, thermal endurance, offline session restore and mixed A/V stress. Reassess admitted chain capacity. Do not claim stage readiness until proven. |

### Required acceptance tests (no result claimed yet)

1. **Determinism & timing:** fixed-seed fixture, irregular block partition, independent 13/16/7 cycles, tempo-map change, seek and stop/restart; same canonical event ordering and note identity with declared reset semantics. Mathematical pulse count, gate count, phase and no event beyond admitted horizon. Compare pre-existing Groovebox baked-loop phase; no second clock.
2. **Identity and safety:** note-on→transform→note-off after root/key change; overlapping same pitch/channel; zero velocity off; probability drop; sustained note; transpose at bypass; ratchet/echo pending descendants; chain removal/reorder/take; device disconnect, reconnect, panic, queue saturation, malformed inputs. Assert no unmatched note, no stale expression/bend, no release for a note owned by another track, no leaked work-only event. Fuzz event order and invalid inputs deterministically and assert caps.
3. **Theory correctness:** isolated chord-class/scale fixtures (ambiguous interpretation reported, known explicit lock preserved), scale mapping within permitted degrees except explicit passing-note policy, voice leading cost/ranges/held common notes, bounded solver failure, no voice crossing when hard constraint, strict species checker for known phrase, causal live mode withholding unknown future, exact row permutation P/I/R/RI/cycle invariants, fret spans/strings and tuning offsets. Not all styles forbid parallels. Validate musical *constraints*, not taste.
4. **Musical listening and inspection:** Matthew auditions original seeded fixtures across tonal jazz/funk, sparse modal, atonal/serial, rhythm-only and microtonal settings. Test original mathematical and user-owned source material; no reconstruction of a known protected composition. Compare dry/processed; rhythm section relationship and voice independence are auditioned, not inferred from test counts. Document false assumptions and failure modes.
5. **Live authority:** work edits, AI private proposals, stale revision, cancellation, late worker result, reload, offline and overload while live output continues; queued FX/scene cues share a boundary; preview never sends to FOH/external port. Fallback retains last admitted live plan or releases only affected owned notes. Stop/mute/blackout semantics preserved.
6. **Hardware & performance:** execute G5 profile with consecutive live patterns, hot-plug, maximum permitted polyphony/density plus active video and control automation. Measure scheduling delay, xrun, A/V drift, temperature, memory/queue ceilings. Stress both short burst and 1-hour run; no unbounded queue/heap growth. Confirm overload rejection and release reserve. Separate software/virtual evidence from physical DAC/MIDI.
7. **Regression & deliverable:** run present documented POST tests and inherited SIMON tests as appropriate, include truthful commands/revisions/results, inspect packaged Windows/web and Pi targets as available. Ensure zero mandatory runtime dependencies and documented licence/provenance. Report not-tested items as open.

**First creative proof to show Matthew:** a small original generative session in which a restrained Euclidean hi-hat pattern and existing groove drive percussion, Bass Conductor follows a manually declared harmonic context, Voice Weaver distributes an independently voiced pad, and Counterpoint answers a captured melody. One performance knob increases variation without changing the source phrase; one pedal restores the source state. Send an explicitly selected harmonic/phrase signal to a visual material. The player must be able to stop, bypass and record every part without touching a second clock or opening a coding panel.

**Decision:** implement a few extremely useful devices first and qualify the interface; catalogue breadth comes after the architecture and musical quality. The very clever part is letting musical processes listen to each other without letting them seize authority over the show.
