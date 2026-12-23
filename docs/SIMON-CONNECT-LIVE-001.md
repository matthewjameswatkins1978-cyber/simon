# SIMON-CONNECT-LIVE-001 — The Live Instrument

**Commission:** `SIMON-CONNECT-LIVE-001` (SIMON — THE LIVE INSTRUMENT)  
**Owner:** Pi Connect · **Commissioner / Reviewer:** Lucy · **Authority:** Matthew Watkins  
**Worktree / branch:** `F:\Projects\simon-baby-connect` · `baby/connect-001`  
**Baseline commit:** `520bef2d8ad06a1d37bea03fa6a8183c3f96b678` (`feat(baby-connect): bounded file connector prototype`)  
**Delivery commits:** implementation `efe1f3c833e6a1583751fba15f6d4b28ac0772fc`; final coordination/documentation head is verified in the Studio completion receipt (`studio_complete` records `head_sha` / `pushed_sha`).  
**Contract:** code · standard tier; no main merge before acceptance; no paid services or hardware purchased.

---

## 1. Outcome in one page

Baby Connect now has a complete, tested **live vertical slice** and a portable host-adapter architecture for live MIDI, OSC, shared timing, audio buffering, CV, lighting and controller mapping.

The vertical slice is deterministic and uses a **clearly labelled virtual MIDI controller**:

```
Virtual MIDI controller (bytes: start/clock/CC1/pitch-bend/3 notes/stop)
        │ raw MIDI 1.0 bytes (virtual loopback, no physical hardware)
        ▼
Connect LiveMidiSession + SharedClock + UniversalControllerRouter
        │ one CC1 move maps coherently to sound + graphics + lighting
        ├──▶ Baby Sound: 3 live notes → pattern → score → SMF MIDI (60 B) and rendered WAV (192,044 B, 96,000 frames, peak 0.802, RMS 0.175)
        ├──▶ Baby Graphics: beat keyframe (gfx.beat_keyframe_value = 0.9) + controller tension 0.914 → gfx.geometry_bauhaus → gfx.scene_svg (1,351 B)
        └──▶ Lighting: semantic fixture state → 513-byte DMX512 frame (Art-Net/sACN/DDP encoders also tested)
```

**What is real in this repository vs simulated vs unverified** is stated explicitly in §6. In short: all pure contracts/codecs/clocks/mapping/safety logic are implemented and tested; virtual/fixture and real localhost UDP paths are exercised by tests and measurements; OS MIDI (Linux ALSA raw devices, Windows WinMM bridge) is implemented but **not hardware-tested**; real audio device I/O (WASAPI/ALSA/PipeWire/JACK/Core Audio) is a host-adapter contract, not a hardware-verified backend.

---

## 2. Audit of the existing framework (before edits)

Inspected on baseline `520bef2d8a`:

- **Typed patch graph / validation** — `src/baby/connect/{types,graph,builtins,analyse,describe,guidance}.ts`: closed Simon types, unit/rate/signal compatibility, explicit adapters, `CYCLE_WITHOUT_DELAY` refusal, bounded `delay`/`state` feedback, workload admission.
- **Modulation** — `modulation.ts` (`evaluateModulationRoutes`): canonical ordering, `add|mul|replace|bipolar_scale`, mandatory clamp, 1-pole smoothing. Reused, not duplicated.
- **Bounded feedback** — `delay`/`state` components with explicit step bounds and `outRange` clamp.
- **Recording/replay** — `record.ts`: canonical request fingerprint + trace hash + deterministic replay verification.
- **Queues/scheduling/resources** — `queue.ts` (`BoundedEventQueue`, explicit overflow policies), `time.ts` exact rational conversions over `Timebase`, `project.ts` `simon.cartridge.v1` boundary.
- **External connector interface + file connector** — `connector.ts` (`ExternalConnector` contract, `FixtureConnector`), `file-connector.ts` host-injected `FileOperations` with allowlist and byte limits.
- **Sound** — on baseline `src/baby/sound/groovebox.ts` (pure pattern model + bounded SMF MIDI export). Sound's peer branch (`origin/baby/sound-001`, worktree `F:\Projects\simon-baby-sound`) additionally has `src/host/baby-sound-midi2.ts` (UMP encode/decode + MIDI 2.0→1.0 loss reporting), `src/baby/sound/expressive.ts` (single expressive event model) and MCF. Those are **not merged into this branch**; Connect therefore defines only an injected `UmpCodec<TMessage>` seam, never a competing UMP packet struct.
- **Graphics** — stable pure animation/beat sampling (`gfx.beat_keyframe_value`, `gfx.beat_to_frame`, `gfx.event_fold_value`), scene/SVG rendering (`gfx.geometry_bauhaus`, `gfx.scene_svg`). Reused unchanged for the visual parameter.
- **Maths** — confirmed `baby.maths` control-signal/filter/beat facilities; no drift/latency estimator exists there. Connect owns the bounded timestamp drift estimator and reuses existing modulation routes.

No existing graph engine, clock, or MIDI packet representation was duplicated.

---

## 3. Architecture and invariants

| Layer | Location | Purity | Role |
|---|---|---|---|
| Pure live contracts/codecs | `src/baby/connect/live/*.ts` | browser+Node pure, zero deps | clock, MIDI/MPE/UMP seam, OSC, audio contract, CV/mapping, lighting semantics, media register, vertical slice |
| Trusted Node host adapters | `src/live-host/*.ts` | Node-only (`node:fs`, `node:dgram`, `node:child_process`) | OS/virtual MIDI, UDP OSC, UDP/serial lighting, file/virtual audio |
| Existing Connect engine | `src/baby/connect/*` | pure | reused unchanged; `live/` re-exported from `baby.connect` |
| Sound / Graphics | existing modules | pure | reused unchanged for the slice |

Rules honoured:

- `src/core/`, `src/host/`, `src/stdlib/`, `src/baby/` remain free of `node:*`/`eval`/`Function`; Node I/O lives only in `src/live-host/`.
- `package.json` has **zero runtime dependencies**; no dependencies field added.
- `plan()`/host authority unchanged; no new kernel syntax.
- Real-time callbacks carry no interpreter execution, no unbounded allocation, no blocking I/O or logging (contract stated in `audio.ts`; `HostAudioRingBuffer` pre-allocates all planes).
- Bounded queues and explicit overflow policies are used everywhere (MIDI queue, UMP words, OSC queue, lighting schedule, drift windows, controller map).
- Failure paths fail closed: malformed packets, disallowed peers, unauthorized SysEx, out-of-range voltages, forbidden fixture kinds, disconnected devices.

---

## 4. What was delivered

### 4.1 Priority A — live MIDI and OSC

**MIDI 1.0 (`live/midi.ts`, `live-host/midi-node.ts`, `live-host/bridges/winmm-midi-bridge.ps1`)**

- Notes, poly/channel pressure, CC, program change, pitch bend, clock, start/continue/stop, active sensing, system reset.
- Streaming decoder with running status, real-time interleaving, chunk-boundary remainder, explicit malformed-byte errors.
- SysEx requires explicit host authorization (`MidiAuthorization.sysex`), bounded to 256 payload bytes; unauthorized/oversize refused and counted.
- Endpoint enumeration + hot-plug registry (`MidiEndpointRegistry`), virtual endpoint pair (`VirtualMidiEndpoint`) for tests/browser-style loopback.
- Host adapters: Linux/RPi raw ALSA MIDI device file I/O (`LinuxAlsaMidiTransport` with hot-plug polling/watch); Windows WinMM bridge via bundled PowerShell/C# helper (`WindowsWinMidiTransport`, line-delimited JSON). Both are implemented but **hardware-unverified**.
- Browser Web MIDI 1.0: transport seam only; no browser adapter implemented and **no browser MIDI 2.0 claim**.

**MPE**

- `MpeVoiceAllocator`: lower/upper zone config, member-channel ownership, deterministic voice steal (oldest released, then oldest active), per-note pitch/pressure/timbre, channel expression broadcast, and `releaseAll(reason)` panic/disconnect recovery emitting note-offs.

**MIDI 2.0 UMP seam**

- `UmpEndpointSession<TMessage>`: opaque 32-bit UMP word transport, endpoint/group discovery, protocol negotiation (refuses unsupported protocols/groups), bounded send/receive, malformed input counting.
- No packet representation is defined in Connect: the host injects **Sound's** UMP codec implementing `UmpCodec<TMessage>` (`encode`, `decode`, `toMidi1` with `losses[]`). Connect preserves and counts the conversion-loss records.
- `MidiCiTracker`: bounded MIDI-CI / Property Exchange request/reply transaction tracking (inquiry, endpoint info, property get/set/reply) with payload size limits and expiry; framing is delegated to the codec/transport.
- **Network MIDI 2.0**: investigated; deferred. Recommendation: keep host-owned network MIDI gateway outside the core, reuse the UMP seam (no network protocol implementation in this pass).
- Sound's MIDI 2.0 codec itself remains on Sound's branch; this work did not copy or fork it.

**OSC (`live/osc.ts`, `live-host/osc-node.ts`)**

- OSC 1.0 typed messages (`i f d s b h t T F N`), nested bundles, NTP timetag conversion (`unixSecondsToOscTimetag`, immediate = 1), address validation, 64 KiB packet bound, 256 bundle elements, 64 args, 16 KiB blobs.
- Endpoint allowlist fails closed (empty allowlist refuses all inbound); malformed packets refused; queue bounded; optional `/simon/discover` reply.
- Real UDP host adapter (`UdpOscHost`) tested over localhost sockets.

### 4.2 Priority A — the shared clock (`live/clock.ts`)

`SharedClock` is the authoritative contract connecting monotonic host ms, audio sample, exact rational musical beat, 24-PPQ MIDI clock ticks, video frame, lighting cue seconds and OSC timetag seconds over the existing `Timebase` (8k–96k sample rate, rational tempo/meter). Tempo maps are walked exactly; groove maps add a sounding-beat offset. Transport supports start, stop, pause, resume, seek, reset; explicit clock ownership (`host|audio|midi|manual`); discontinuity detection via `tick(hostMs)`.

Also implemented and tested:

- bounded drift estimator (`estimateClockDrift`, least-squares over bounded window with non-monotonic/non-finite refusal; 1000 ppm synthetic clock recovered as 1000 ppm),
- tap tempo (`TapTempoEstimator`, bounded taps, out-of-range intervals refused),
- scheduled events with explicit late-event policy (`fire|drop|refuse`),
- expression-preserving quantization (`quantizeBeatPreservingExpression` with catch window + bounded offset retention),
- independent related rhythmic processes (`rhythmPhase`).

**Ableton Link / Link Audio:** investigated only. Link uses GPL-2.0+ (and Link Audio proprietary/different terms); no code was incorporated or linked. If network tempo sync is needed, the recommended path is an external Link gateway reporting tempo/beat observations into the host clock ownership model.

### 4.3 Priority A — live audio (`live/audio.ts`, `live-host/audio-node.ts`)

- Host-owned never-through-interpreter contract: device info, format negotiation with explicit refusal (no silent rate/buffer fallback), channel routes with gain limits, loopback capability flag, DC-coupling flag, measured latency/dropout metrics contract.
- `HostAudioRingBuffer`: fixed-capacity planar `Float32Array` rings pre-allocated at construction with overflow/underflow counters.
- `VirtualAudioHost` (deterministic block fixture) and `FileAudioHost` (PCM16 WAV reader/puller for offline fixture tests).
- Backend investigation: WASAPI, ALSA, PipeWire/JACK, Core Audio, Web Audio/AudioWorklet; portable candidate **miniaudio** (MIT-0/public domain) is documented as the preferred compiled bridge. **No compiled native audio backend was added and no real-device latency/dropout measurement is claimed.**

### 4.4 Priority B — CV and physical hardware (`live/cv.ts`)

- Explicit pitch CV (volts/octave, reference note/voltage), gate/trigger/clock/modulation/sensor kinds, linear or piecewise calibration curves, per-channel voltage ranges and safe idle values, `clamp` or `refuse` clipping policy.
- Simulated CV backend (`SimulatedCvBackend`) clearly labelled; ordinary audio interfaces are never assumed DC-coupled (`checkDcSuitability`).
- HID/serial/pedals/encoders/faders/motorized feedback: accepted as controller sources by the universal mapping model; physical HID/serial host adapters are **deferred**.

### 4.5 Priority B — lighting (`live/lighting.ts`, `live-host/lighting-node.ts`)

- Semantic fixture model: identity/addressing, channel layout, capabilities, groups, intensity/colour/position, transitions, output limits.
- `LightingRig`: scene/cue recall, fades, cue preview (sends nothing), blackout (preserves programmed state for safe restore), operator master override, explicit disconnect policy (`hold|safe|zero`) with timeout, transport-failure detection, explicit warnings.
- Safety: laser/pyrotechnic/hazardous machinery refused at fixture validation; strobe **off by default**, requires explicit operator override and bounded Hz; output capped per fixture and globally.
- Encoders: DMX512 (513-byte frame), Art-Net ArtDmx, sACN/E1.31 data packet, DDP (WLED-compatible RGB pixels). Host transports: UDP Art-Net/sACN/DDP, raw serial/device DMX write (unverified hardware path).

### 4.6 Priority C — modern media (`live/media.ts`)

`MEDIA_CANDIDATES` records the practical disposition for Spout (Windows gateway), Syphon (defer), PipeWire (gateway), WebSocket (implemented bounded JSON control-frame validator), CLAP (defer), GStreamer (external gateway), network audio (defer), virtual cameras (defer). The WebSocket control frame validator is bounded by 8 KiB, key/depth/type/value limits and fails closed on non-allowlisted types.

### 4.7 Live performance control (`live/cv.ts`)

`UniversalControllerRouter`: MIDI/OSC learn (`beginLearn`/`observeForLearn`/`assignLearned`), absolute and relative modes, sensitivity, response curves (linear/exp/log/scurve), soft takeover, deadband, smoothing, slew limiting, one control mapped coherently to multiple units/ranges/targets, optional LED/display/motor feedback, JSON-safe saved maps with import/export.

---

## 5. Adapter capability matrix

The same matrix is exported at runtime as `LIVE_CAPABILITY_MATRIX` (`src/baby/connect/live/index.ts`).

| Area | Capability | Maturity | Evidence / boundary |
|---|---|---|---|
| clock | Shared authoritative timing contract + drift/tap/late/quantize | **native-tested** | `tests/baby_connect_live.test.ts`; measurements |
| clock | Ableton Link / Link Audio | **planned** | licensing incompatible with MIT linking; no code |
| MIDI | MIDI 1.0 byte codec + streaming decoder + SysEx gate | **native-tested** | tests cover all message kinds, running status, interleaving, refusal |
| MIDI | Enumeration/hot-plug + virtual endpoints | **virtual** | virtual pair + hot-plug tested; OS adapters implemented below |
| MIDI | Linux ALSA raw / Windows WinMM OS endpoints | **hardware-unverified** | `src/live-host/midi-node.ts`, WinMM bridge script; not hardware-tested |
| MIDI | MPE allocation/expression/panic recovery | **native-tested** | allocator + releaseAll tested |
| MIDI | MIDI 2.0 UMP transport, negotiation, CI/PE tracker, loss pass-through | **native-tested** | injected fake codec seam tested; Sound codec integration is fixture-tested on its branch; no UMP hardware |
| MIDI | Browser Web MIDI 1.0 | **planned** | seam only; no native browser MIDI 2.0 claim |
| OSC | OSC 1.0 codec/bundles/timetags/allowlist + UDP host | **native-tested** | pure tests + real localhost UDP round-trip measured |
| audio | Ring buffer, negotiation, routes, virtual/file host | **native-tested** | tests + measurement; pre-allocated buffer |
| audio | WASAPI/ALSA/PipeWire/JACK/CoreAudio/WebAudio device I/O | **planned** | contract ready; no compiled backend, no hardware latency claim |
| CV | Pitch/gate/clock/modulation calibration + safe idle | **virtual** | simulated backend tested; hardware not tested |
| CV | HID/serial/pedals/encoders/motorized surfaces | **planned** | mapping model accepts sources; host adapters deferred |
| control | Universal controller mapping (learn, curves, takeover, slew, saved maps, feedback) | **native-tested** | coherent 3-target test |
| lighting | Semantic fixtures/cues/fades/preview/blackout/override/disconnect | **native-tested** | safety exclusions + policy tests |
| lighting | DMX512/Art-Net/sACN/DDP encoders + UDP/serial hosts | **native-tested** (encoders, UDP); **hardware-unverified** (serial/DMX) | packet byte assertions, localhost UDP test, fail-closed serial test |
| media | WebSocket bounded control frames | **native-tested** | validation tests |
| media | Spout/Syphon/PipeWire video/CLAP/GStreamer/network audio/virtual cameras | **planned** | investigated and dispositioned; no speculative implementation |

---

## 6. Real vs simulated — explicit distinction

- **Implemented + tested native functionality:** all pure contracts/codecs in `src/baby/connect/live/`, the Connect live vertical slice orchestration, virtual MIDI loopback, virtual/file audio host, simulated CV/lighting transports, and localhost UDP host adapters (OSC + Art-Net send).
- **Fixture/simulated/virtual:** every measurement uses virtual MIDI endpoints, a simulated poll grid, localhost UDP, virtual audio, simulated CV and simulated lighting transport. No claim is made about physical instrument latency, USB-MIDI jitter, real DMX wiring, or listening quality.
- **External hardware paths present but unverified:** Linux ALSA raw MIDI device files; Windows WinMM PowerShell/C# bridge; raw serial DMX write. They return errors/fail closed when hardware is absent.
- **Planned / deferred:** real audio device backends, browser Web MIDI adapter, HID/serial control surfaces, native Spout/Syphon/CLAP/GStreamer/network-audio/virtual-camera adapters, network MIDI 2.0, full MIDI-CI property codec, real-device latency/dropout qualification.

---

## 6.1 Verification actually run

- `npm test` — **584 tests, 584 pass, 0 fail** (includes the 18 new live tests: 13 pure + 5 host).
- `npm run bench` — completed successfully; observed browser bundle footprints unchanged in shape (e.g. embedded gzip 44,220 B; runtime gzip 47,767 B; core-host gzip 54,552 B); model eval status `PENDING_MODEL_ACCESS` (paid inference disabled by default, no spend).
- `node examples/baby/connect/live/vertical-slice.mjs --wav` — ok, deterministic hashes recorded.
- `node examples/baby/connect/live/measure.mjs` — measurements written to `examples/baby/connect/live/evidence/measurements.json`.
- `swb_login` / `swb_sync` — identity enrolled and verified (`pi-simon-baby-connect-7b758faf`, project workshop, read/write, READY); endpoint report to `lucy-chat` returned **Sent STORED** (`PI-CONNECT-LIVE-001-CLOCKIN-20261223`).

## 7. Measurements (observed)

Source: `examples/baby/connect/live/evidence/measurements.json` — Node v24.22.3, win32 x64, generated 2026-12-23. **All virtual/fixture or localhost UDP; no hardware.**

| Measurement | Result |
|---|---|
| Virtual MIDI loopback (in-process, 1,000 messages) | mean 0.0047 ms; p50 0.0019 ms; p95 0.0062 ms; p99 0.0243 ms; max 0.748 ms |
| Shared-clock scheduling lateness (64 events, 1 ms simulated poll grid) | mean 0.25 ms; p95 0.5 ms; max 0.5 ms (bounded by poll granularity) |
| Drift estimator (synthetic +1000 ppm) | recovered drift **1000 ppm**; RMS residual 5.5e-13 |
| OSC UDP loopback round-trip (100 real localhost UDP packets) | mean 0.175 ms; p50 0.130 ms; p95 0.249 ms; p99 1.43 ms; max 2.04 ms |
| Vertical slice run (includes deterministic WAV render) | ~52–56 ms |
| Vertical slice outputs | 3 Sound events; MIDI 60 B `sha256 abaf4d71…`; WAV 192,044 B / 96,000 frames, peak 0.802, RMS 0.175 `sha256 d6318c63…`; Graphics tension 0.914, SVG 1,351 B `sha256 95e78796…`; DMX512 frame 513 B |
| Heap snapshot around slice | ~1.3 MB delta (approximate single snapshot, **not** an allocation profile) |
| Failure recovery | MPE panic released 2/2 voices, active 0; malformed OSC refused; disallowed OSC peer refused; MIDI queue overflow observed with count 8 (bounded) |

**Timing/latency caveat:** no audio callback latency, WASAPI/ALSA round-trip, or physical MIDI transport jitter has been measured. Those require real device qualification with a compiled host bridge.

---

## 8. Tests and failure/recovery coverage

New tests (run via `npm test`):

- `tests/baby_connect_live.test.ts` — 13 tests: shared clock exact domains/maps/transport/drift/tap/late/quantize/discontinuity; MIDI 1.0 codec/SysEx/running status/realtime; virtual endpoints/authorization/queue overflow/hot-plug; MPE allocation/steal/recovery; UMP seam/malformed/conversion-loss; OSC typed/bundles/timetags/allowlist/bounds/discovery; audio negotiation/ring/routes; CV calibration/clipping/refusal/safe idle; controller learn/curves/soft takeover/smoothing/slew/saved maps/feedback; lighting safety/fades/preview/blackout/override/disconnect and packet encoders; WebSocket frame bounds; vertical slice determinism.
- `tests/baby_connect_live_host.test.ts` — 5 tests: real localhost UDP OSC, localhost UDP Art-Net, file WAV audio host, virtual/OS MIDI discovery, serial DMX fail-closed.

| Failure case | Covered behaviour |
|---|---|
| Device removal | virtual endpoint disconnect refuses sends; lighting transport failure marks rig disconnected and applies safe output after timeout |
| Network/malformed packets | OSC malformed/oversized/disallowed packets refused and counted |
| Stuck notes | MPE `releaseAll("disconnect"/"panic")` emits note-offs and clears state; vertical slice closes pending notes deterministically |
| Queue overflow | MIDI bounded queue drops newest and counts overflow; OSC inbound queue bounded; UMP word stream bounded |
| Clock discontinuity | `SharedClock.tick()` reports backward/large jumps; drift refuses non-monotonic observations |
| Restart/reconnect | virtual endpoint close/reconnect and hot-plug attach/detach tested; lighting `setConnected(true)` clears disconnect timeout |
| Unauthorized SysEx | refused by decoder/endpoint/session when not explicitly authorized |
| Forbidden lighting fixture | laser/pyro/hazardous kinds refused before rig construction |
| Out-of-range CV | clamp or explicit refusal policy; safe idle on disconnect |

---

## 9. License and provenance inventory

- All new code is original **MIT** work for Simon (`Copyright (c) 2026 Matthew Watkins`). No third-party runtime code was added; `package.json` still has zero runtime dependencies.
- References consulted as specifications only (no code copied): MIDI 1.0 / MPE / MIDI 2.0 UMP & MIDI-CI/Property Exchange, OSC 1.0, DMX512, Art-Net, ANSI E1.31 (sACN), DDP/WLED, WebSocket RFC 6455.
- **Ableton Link / Link Audio** (GPL/proprietary terms): investigated, **not incorporated**. Gateway integration only if later scoped.
- **miniaudio** (public domain / MIT-0): named portable candidate for a future compiled audio host bridge; not vendored.
- **Spout2** (BSD-3-Clause), **Syphon** (MIT), **PipeWire** (MIT), **CLAP** (MIT), **GStreamer** (LGPL-2.1+): dispositioned in `MEDIA_CANDIDATES`; none linked or bundled.
- **Sound's UMP/MCF/expressive codecs:** owned by the Sound branch, MIT; Connect only declares an injected codec interface and does not copy them.
- Existing Simon modules reused unchanged: `src/core/rational.ts`, `src/baby/connect/{time,modulation,queue,...}`, `src/baby/shared/contracts.ts`, `src/baby/sound/groovebox.ts`, `src/baby/graphics/{animation,geometry,svg}.ts`, `src/host/baby-sound-render.ts`.

---

## 10. Reproduction commands

```powershell
cd F:\Projects\simon-baby-connect
npm run build
node --test dist/tests/baby_connect_live.test.js dist/tests/baby_connect_live_host.test.js
node examples/baby/connect/live/vertical-slice.mjs --wav
node examples/baby/connect/live/measure.mjs
npm test
npm run bench
```

Artifacts written by the demo: `examples/baby/connect/live/out/vertical-slice.{mid,svg,wav}`; evidence JSON: `examples/baby/connect/live/evidence/{measurements,vertical-slice-result}.json`.

---

## 11. Coordination record

- **Switchboard:** distinct project identity configured in `.pi/switchboard.json` (`pi-connect` requested; server-derived endpoint `pi-simon-baby-connect-7b758faf`). Owner/steward approval completed; `swb_login` returned **`authenticated`** (endpoint `pi-simon-baby-connect-7b758faf`, project `workshop`, scopes `read,write`, expires never) with **Readiness: READY — receiving**. Endpoint report to `lucy-chat` flushed via `swb_sync` and confirmed **Sent STORED: 1** (`PI-CONNECT-LIVE-001-CLOCKIN-20261223`), inbox 0 unacked. No credential borrowed. Workshop Board bridge was probed and is degraded/unreachable (`bm_read` invalid_response), so it was not used as a delivery claim.
- **Pi Intercom exchanges (direct, not via Matthew):**
  - **Pi Sound** (`simon-baby-sound`): supplied inventory of implemented MIDI 2.0 UMP codec, MCF, expressive event model, conversion-loss reporting, offline renderer; confirmed no hardware MIDI or live audio path exists there; agreed Sound owns packet/event model, Connect owns live transport/clock seam; no competing UMP representation created.
  - **Pi Graphics** (`simon-research-graphics`): confirmed stable pure APIs (`gfx.beat_keyframe_value`, `gfx.geometry_bauhaus`, `gfx.scene_svg`, etc.), separate structural beat time from presentation frame time; confirmed Connect should own lighting/DMX adapters sampling control channels directly; used in vertical slice.
  - **Pi Mathematics** (`simon-research-mathematics`): confirmed existing `baby.maths` control/filter/beat facilities and that no tested clock drift estimator exists there; advised Connect to own bounded drift observer and reuse existing modulation. Implemented accordingly.

---

## 12. Remaining limitations and next steps

1. **No physical hardware qualification.** USB/OS MIDI, WinMM bridge, ALSA raw devices, serial DMX and audio devices need real-device testing with measured latency/jitter/dropout.
2. **No compiled native audio backend.** Choose miniaudio (or platform backends) only when a compiled host bridge is scoped; keep audio callbacks allocation-free and interpreter-free.
3. **UMP/MIDI 2.0 integration pending Sound merge.** Connect's UMP seam is ready; joining the branches should plug `baby-sound-midi2.ts` into `UmpCodec`, verifying its existing conversion-loss tests against live transport.
4. **Expressive/MPE semantics** currently live in Connect's MPE allocator; mapping to Sound's `ExpressiveEvent` should be done at the host boundary once branches integrate.
5. **Lighting protocol conformance** for sACN/Art-Net/DDP was validated by structural assertions and round-trips here, not by an external gateway/lighting console or Wireshark capture.
6. **Browser Web MIDI 1.0 adapter** is not yet implemented; only the transport seam exists.
7. **Switchboard:** identity is enrolled, authenticated and receiving; endpoint report is STORED for `lucy-chat`. Keep the session's own state/token paths under `~/.pi/switchboard/sessions/pi-simon-baby-connect-7b758faf/`.
