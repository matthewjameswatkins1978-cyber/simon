# POST / Resonator
## Integrated performance synthesizer — implementation brief
Matthew Watkins / SIMON and POST · 26 December 2026

### Decision

Build this as a first-party **instrument component of POST**, with a detachable instrument window and a headless host interface. Do not begin with a VST clone, a new DAW, a second sequencer, a patch-cable maze, or a fork of Baby Sound. The groovebox is the rhythm/clip/performance partner; Resonator is the timbral instrument which can also sample, transform and resample. A standalone test host is useful; the production product joins the same Post work/cue/live state and single authoritative transport. DAW plugin wrappers (CLAP/LV2, potentially VST3) are later host adapters, not a separate engine.

Working name: Resonator. Matthew has not approved the name; preserve the option to rename.

### Verified source baseline

**Use ONLY the new integrated main at `409b85a7eba3eb447da95fe0a7d2d4fc23cb2458` or a subsequently verified descendant.** This is the 0.2 experimental main snapshot, not the last qualified 0.1 release. Do not develop on the stale `post/studio-c` implementation. Integrate its useful Post UX concepts only after reconciling its contracts with the current main; do not blindly merge old runtime code.

- `src/host/baby-sound-realtime-engine.ts`: instrument families synth, piano, electric piano, organ, drums, sampled, granular. Three-slot analogue, FM/PM, generated band-limited wavetable, noise; envelopes, filters, drawbars, gain/pan. 13 live patches. Default engine cap 24 voices, implementation maximum 64; not a guaranteed real-time polyphony on any machine.
- `src/host/baby-sound-oscillators.ts`: three slots, stereo phase/pan, detune, morph, harmonics, FM ratio/index/feedback, built-in and lower-level user tables. Current top-level UI contract does not expose switching arbitrary oscillator slot types or importing arbitrary user tables; add cleanly at the engine boundary when needed.
- `src/host/baby-sound-granular.ts`: bounded 8-second buffer, up to 64 grains, position/size/density/pitch/window/spread/mix/freeze. Current instrument worklet exposes an instrument-bus processor (not independently pitched per voice). Worklet has zero external audio input channels as shipped.
- `src/host/baby-sound-effects.ts`: SVF, DC block, delay, chorus, phaser, reverb, dynamics, Leslie, tape; pre/post/insert/send/parallel/master rack. Do not introduce a duplicate FX system.
- `src/host/baby-sound-realtime-browser.ts`, `...worklet.ts`, `...controls.ts` and `...events.ts`: shared realtime descriptor contract, grant-checked AI commands, bounded event queue, late/overflow and safety semantics. Existing patch swaps keep prior voices releasing naturally. Use this.
- `src/baby/sound/presets.ts`: separate 48 curated offline presets and six semantic controls (brightness, body, attack, decay, movement, space); map explicitly and audit render equivalence when promoting each to live. Do not promise existing offline patches are all identical in realtime.
- `src/host/baby-sound-sampler.ts`: offline multivoice sample features including 12-bit character, while realtime sample asset uses mono Float32Array, root note, playback, limited loop selection. Bring advanced sampler features to real-time through canonical contracts.
- `src/baby/connect/live/index.ts`: authoritative SharedClock, MIDI/OSC, mapping, capture, audio I/O seam, cue/performance safety, typed ParamRegistry and versioned live envelope. Virtual and browser adapter qualification exists; physical I/O/latency is not yet qualified.
- `src/baby/maths`: deterministic LFO, ADSR, filters, trajectories and FFT analysis; use for bounded control signal generation, or translate to preallocated DSP equivalents at audio rate. `src/baby/graphics`: material studies, geometry, typed live binding, visual representations. The instrument should export meaningful state/features, never copy the audio render thread into graphics.
- `docs/SIMON-02-INTEGRATION-RECEIPT.md`: integrated historical 1,068 tests; 70 s Chromium synthetic UI-load soak reported one measured deadline miss and late/overflow normal events. Physical latency and device tests remain open. Treat that as evidence on its tested revision, not a blanket guarantee.

See [pinned Simon main](https://github.com/matthewjameswatkins1978-cyber/simon/tree/409b85a7eba3eb447da95fe0a7d2d4fc23cb2458). This standalone experiment has 12 source blobs pinned and verified; production must use normal imports/build, not vendored copies or the Node type-strip experiment.

### 1. Product ergonomics

Think physical instrument front panel, not DAW plug-in spread over fifty pages.

**Play view, always available**: patch/favourite bank, eight large mapped macros, clear output meter, selected voice/source, mute and panic, keyboard/pad surface optionally collapsible when physical controller connected. Play a preset immediately. Two actions to browse and audition; no tiny icon mysteries. Default macro bank: Cutoff, Resonance, Attack, Release, Motion, Width, Echo, Space. Next allow patch-defined macro labels and ranges; map one macro to multiple compatible parameters atomically. Log curves for cutoff and time. A controller may turn any of the eight into physical encoders. The four immediate performance controls still work when an editor is open. One-click/press revert or snapshot compare. Master output always visible and separate from FX/macro mapping.

**Shape view**: three optional oscillator slots with engine type (analogue/FM/wavetable/noise), gain, transpose/detune, pan/phase, morph and type-specific controls; envelope; filter/drive; preset tuning. Show only relevant controls, with advanced expandable sections. Patch family may replace this with piano/EP/organ drawbars or sampler. No mandatory cables.

**Sample / Grain view**:
- Import/drop from the Post asset bucket or local library; audition privately; root note, trim/start/end, loop points, forward/reverse, pitch, gain, slices/choke groups, polyphonic playback, per-zone/layer optional. Keep immutable originals and metadata, never destructive edits by default.
- Capture mic/line/interface/groovebox or Post's chosen bus after explicit grant; input meter, monitoring switch default off, bounded ring, count-in/record/freeze, naming and quick assign. No accidental feedback. Guitar/bass can modulate envelope or become sample material; pitch tracking opt-in with confidence/latency indicator.
- Grain "cloud" controls: position, size, density, pitch, jitter, spread, window, stereo, freeze, dry/wet; clear whether processing a live bus or stored sample. Current bus-grain implementation is usable; add independently pitched/granulated sample voice and source upload from approved asset for proper polyphonic grain synthesis later. Avoid confusing frozen bus and immutable source.
- Performance sample actions: capture 1/2/4/8 bars; add marker/slice; turn to pitched instrument or grain bed; route to Post; undo. Recording and non-destructive slicing use existing capture/asset ownership.

**FX view**: rack of existing algorithms; compact effect type with mix/bypass and 2–4 primary controls. Detailed parameters on expansion, re-order and pre/post only in Work graph; cue preview then atomic live swap with bounded tails. Protect master gain/limiter. Reuse effects fully rather than implement a new rack.

**Modulate view**: choose source, target, amount, polarity, rate, quantization and curve. Drag an assignment or select source + target. Inspector reveals units and effective value. Sources: key/velocity/aftertouch/MPE expression if qualified, envelopes, LFOs, random sample-and-hold, step/control clips owned by Post, FFT/energy/envelope followers, beat divisions, math trajectories, camera/visual features, OSC, sensors. Source graph is typed and costed; no unbounded feedback, JS eval or audio-thread AI. Use one param path per destination and signed amount. Manual takeover policy (base value + modulation) visible, no surprise jumps.
- Invert and range-limit in mapping, optional slew/hysteresis; validate units and bounds; display base vs effective value. Performance assignment is learn-first: touch parameter, move hardware control, confirm curve/relative/absolute, save map. Sustain/panic safety protected from accidental remaps. Pad grid supports keys, slices, snapshot recall, momentary effects; make bank state obvious.

**Snapshots**: A/B private audition, store/recall, morph compatible continuous parameters only, discrete swaps at cue boundary; retain patch/sample/bindings/seed/FX/readback. Existing patch safety and Post authority win over interface convenience. Record and automate gestures via Connect, not hidden UI events.

### 2. Visual language

Reference supplied by Matthew: compact monochrome graphical displays, scope traces, parameter curves, wave tables, spectral bars, spatial plots, sequences and data. Take the principle (one legible view per signal, minimal text, crisp high-contrast plots), not the exact protected interface. Original design: dark instrument casing, pale green/ivory graph lines, amber for selected values, readable sans-serif labels, monospaced numerical display. No fake pseudo-scientific screens. When information is available, show real trace, FFT, grain positions, ADSR curve, filter response, wave/sample loop markers, polyphony, routing and modulation depths. Label parameter predictions and measured telemetry differently. No decorative waveform pretending to be the audio signal. Creative Post output is separate, can consume approved telemetry/features; the instrument screen is a working control surface.

Screen fits desktop, Pi 1024×600 and 1280×720, and detached control display when possible; stable macro layout between modes; sensible touch targets, keyboard operation, zoom/text size, strong focus states; do not force a mouse or hide essentials in hover.

### 3. Runtime architecture

```
MIDI / OSC / HID / pedals / grid / PC keyboard / sensors
   -> Baby Connect device admission, controller mapping, timestamping
POST clip / live cue / typed Simon or granted AI action
   -> existing authoritative Post transport + state graph
   -> validated parameter/event envelope (sample time, seq, source, epoch)
   -> Baby Sound voice pool + sampler + granular + effects
   -> Post audio bus / mixer / monitor or live output
                            |
                    bounded telemetry
                            v
                 UI / Baby Graphics / Baby Maths
 Audio input/asset bucket -> authorised capture/import -> immutable asset ref
```

One authoritative clock, one set of parameter identities, one active patch state per instance. POST owns device activation, routing, master safety, routing of private cue vs front-of-house, and shared transport. Local live notes consume time from the audio/sample clock and use explicit quantize/late policies. The standalone prototype creates its own test AudioContext; **the production component must accept the already-owned Post context/host and schedule**, never quietly open another output or create a beat clock. Optional detached window is view/controller of the same state, not another instrument process.

- Sample assets loaded/decoded outside RT callback. Pin content and metadata; bounded RAM, polyphony/grain counts, sample rate conversion and disk/SSD streaming if later measured to be necessary; keep originals user-authorized. No buffer copy, parse, network, allocation spikes, AI or graphics on audio callback. Reuse preallocated voice/grain pool and bounded queues.
- Schema and stable IDs: use existing Connect ParamRegistry and bridge to Sound ControlDescriptor across instance-scoped path e.g. `post.instrument.1.instrument.filterCutoffHz` (proposed host namespace, not existing exact API). Direct human and AI actions resolve to the canonical descriptor. Include type/unit/min/max/options/default, access, update mode/smoothing, current readback, scope, revision. UI is projection; no competing shadow parameter source. Modulation provides base/effective and readback. Saved patch schema version, asset hash, explicit engine/migration version, exact values + named macro mappings, optional tuning, modulation graph and deterministic seeds. Snapshot includes complete semantic edits, not UI coordinates.
- **AI-first**: inspect current patch/routing and nearby controls; e.g. "take four bars of my guitar, turn it into a slowly shifting grain pad, give knob 4 the freeze control, keep it in cue". Structured actions use existing grants and typed contracts; preview diff, undo, bounded cost. Work/cue live commits only by authority; a canceled prompt, network failure or stopped agent never interrupts the sounding patch. When held notes are affected, preserve note-off and tail policy, don't reinitialise processor. Live bridge reports failures; never pretend to have changed unacknowledged values.
- Interop: MIDI 1.0 in/out and learn, MPE/per-note expression after engine qualification (current pressure is global), MIDI CC/clock only via Connect; OSC typed endpoints; controller feedback and soft takeover; CV through calibrated hardware adapters only; AV feature streams from Post. No arbitrary automatic system audio capture or permission escalation. Direct hardware I/O from the browser is limited; on Pi bridge ALSA/PipeWire/other approved native host with qualified device selection. Standalone/local web host is a starting point, not hardware production guarantee.

### 4. Instruments and priorities

| Capability | Baseline | Product work |
|---|---|---|
| VA/subtractive, FM/PM, wavetable + noise | Real three-slot engines | Full slot type selection and layer editor; user wavetable import with band-limited mipmaps / bounded validation |
| Piano/EP/organ/drums | Real modeled voices | Family-specific controls and mappings, retain drum work as optional |
| Sample player | Real mono bounded sample asset, pitched playback | Stereo, loop/trim/slicing, one-shot/reverse/timestretch (qualify live), multisample zones, record and resample |
| Granular | Real bus processor / freeze | Frozen approved source, independently pitched sample grains, macro/XY position/density, clear bus/source distinction |
| Additive/resonator/physical | Dedicated piano/organ and other approximations | General purpose harmonic editor/modal voice only after usable core. Honest labels, not promises of exact acoustic emulation |
| Microtonality | Offline tuning support; live tuning control and event support | per-voice microtonal table/scale, MPE and full expression tests |
| FX | Existing rack | make all useful effects selectable and previewable without restart |
| MIDI/OSC + arbitrary mod input | Connect typed contracts; virtual/native-tested seams | one mapping catalogue, real hardware/end-to-end tests and callback budgets |
| Audio input / AV | existing Connect audio and Graphics seams | explicit capture + controlled live input bridge, analytics with latency and confidence, optional live source handoff |
| Multitimbral use | standalone single instrument | Post instances or bounded shared mixer/voice-budget; isolate per-instance mute/panic and global safety |

**Do not try to ship all rows at once.**

Stage 1: real integrated host panel, patch bank, 8 macros, direct param paths, synth + sampler import + bus grain + FX, MIDI input, note release, offline local operation. Correct browser smoke, controller mapping/device qualification. The included front end is a Stage 1 experiment, not merged.

Stage 2: embed one instrument into Post with real one-clock scheduling and cue/live separation, patch/asset snapshots, MIDI learn, controller bank, capture and arm/freeze from interface/selected Post bus. No fork of existing Post APIs.

Stage 3: proper sampler/granular, source asset metadata, modulation routes and controller/OSC/AV cross-routing, tuning, low-latency external inputs. Signed/supported budget on Pi and desktop.

Stage 4: expanded timbres, full FX topology, multi-instance/multitimbral, optional wrapper/standalone native backend when user demand and measured performance warrant it.

### 5. Acceptance / qualification gates

- Existing main regression tests and shared catalogue purity; new components opt-in, no regression on Simon core or Greyhound. Pin exact tested commit, package boundaries and host grants. On new integration do not inherit outdated Studio APIs or invent duplicate clocks. Run existing realtime/suite interop checks, then add new tests with deterministic fixture assets (no protected recordings).
- UI: eight macros immediately usable with mouse/touch/keyboard and hardware; labelled range/units; no silent controls, no stale or incorrect readback; patch selection, FM/wavetable/filter/ADSR, sample/grain and FX demonstrated audibly; private preview / cancel; disconnect/reconnect; search/discover every exposed property; export/reopen exact snapshot. Selection of unavailable device/feature explains refusal, not fake success.
- RT: 48 kHz default, 128/256/512-frame device scenarios as supported; audio/render/UI separate. Exercise 8 playable voices first, then 16/24 and more only if measured headroom. Stress combined synth + grains + FX + visual load + MIDI traffic + asset loading, not just idle oscillator. Report CPU/thermal/memory and p50/p95/p99/max render time, dropped/late/overflow/safety counts, note-off recovery; bounded resource admission and ramps. Hardware qualification must measure actual analog loopback MIDI-to-audio and A/V latency/jitter. Do not confuse browser baseLatency with physical delay. Prefer wired low-latency interface; no hard real-time promise.
- 30 minute live jam on target desktop and Pi 5 8 GB at negotiated rate, supervised, with active visual output and real MIDI keyboard/controllers. Report all underruns (target zero at qualified load), panic, disconnect, sleep/wake, network/AI cancel, re-open and recover. Render/setup diagnostics clear when budget exceeded; reduce grain density/voice budget only through visible policy, never drop critical note releases. Do not stage-deploy without independent acceptance and user authorisation.
- Safety: actual output defaults conservative, capture monitoring off, explicit input routes, click-free mute, separate panic, visual blackout independent, label FOH vs Cue and check outputs. Failure closes authoring authority while live audio continues documented fallback.

### Reference designs (extract principles, not skins)

- Arturia Pigments — multi-engine synthesis, direct modulation and reduced performance view. Strong argument for a shared engine concept with a smaller live panel. https://www.arturia.com/products/software-instruments/pigments/overview
- Teenage Engineering OP-1 field — synth engines, sampler, graphical engine representations and tactile controls; waveform zoom for exact edits. Learn the distinct function-first screens, not their visual layout. https://teenage.engineering/products/op-1
- 1010music lemondrop — practical granular performance with X/Y and macro affordances. Map grain position and density/spread to performance surface. https://1010music.com/product/lemondrop
- Ableton Move — direct presets, encoders, sampling/resampling, clips, captured parameter automation. Keep groovebox functions owned by POST / external groovebox rather than duplicate them. https://www.ableton.com/en/move/tech-specs/

### Handoff

Begin from current integrated main. First read its source contracts and current Post branch integration receipts; list changed/missing seams and select a feature branch. Integrate using existing engine and registry. Preserve source attribution/third-party notices. Use this ZIP as UI experiment and source/qualification example, not a replacement repository or permission to merge. Do not claim physical operation until actually tested. No repository changes have been made by Lucy during this design pass.
