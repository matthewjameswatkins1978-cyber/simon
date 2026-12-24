/**
 * Simon Baby Connect — Live Instrument surface (SIMON-CONNECT-LIVE-001).
 *
 * Browser + Node pure: contracts, codecs, clocks, mapping and safety policy.
 * Actual OS/network/device I/O lives in trusted host adapters under
 * `src/live-host/` and never runs inside the Simon interpreter.
 */

export * from "./types.js";
export * from "./errors.js";
export * from "./clock.js";
export * from "./midi.js";
export * from "./osc.js";
export * from "./audio.js";
export * from "./cv.js";
export * from "./lighting.js";
export * from "./media.js";
export * from "./audio-schedule.js";
export * from "./capture.js";
export * from "./live-envelope.js";
export * from "./params.js";
export * from "./performance.js";
export * from "./browser-midi.js";

import type { CapabilityRow } from "./types.js";

/**
 * Honest capability matrix. Maturity labels distinguish implemented+native
 * tests, virtual/fixture paths, implemented-but-unverified OS/hardware paths,
 * and planned/deferred work.
 */
export const LIVE_CAPABILITY_MATRIX: readonly CapabilityRow[] = Object.freeze([
  { area: "clock", capability: "Shared authoritative timing contract (host/audio/beat/MIDI-clock/frame/cue/OSC)", maturity: "native-tested", detail: "SharedClock exact rational beat position, transport, tempo/groove maps, tap tempo, drift estimator, late-event policy, quantization." },
  { area: "clock", capability: "Ableton Link / Link Audio", maturity: "planned", detail: "Investigated only; GPL/proprietary licensing incompatible with MIT linking. No code incorporated; external gateway integration recommended if later scoped." },
  { area: "midi", capability: "MIDI 1.0 live byte stream (notes, CC, bend, pressure, clock, transport, SysEx)", maturity: "native-tested", detail: "Pure encoder/streaming decoder with running status, real-time interleaving, bounded SysEx + explicit host authorization." },
  { area: "midi", capability: "Device enumeration, hot-plug, virtual endpoints", maturity: "virtual", detail: "Registry + virtual loopback pair tested; OS/USB adapters implemented in src/live-host/midi-node.ts but not hardware-tested here." },
  { area: "midi", capability: "MPE voice allocation and recovery", maturity: "native-tested", detail: "Zone allocator, deterministic steal, releaseAll disconnect/panic recovery, channel expression." },
  { area: "midi", capability: "MIDI 2.0 UMP transport, endpoint/group negotiation, MIDI-CI / Property Exchange tracking", maturity: "native-tested", detail: "Opaque UMP word transport with injected Sound codec; no duplicate UMP packet representation. Sound codec round-trip is fixture-tested on Sound branch; live UMP hardware not tested." },
  { area: "midi", capability: "MIDI 1.0 conversion-loss reporting", maturity: "native-tested", detail: "Delegated to injected Sound UMP codec (`toMidi1`), loss records preserved and counted by the Connect session." },
  { area: "midi", capability: "Browser Web MIDI 1.0 adapter seam (over host-provided access)", maturity: "native-tested", detail: "Pure adapter seam: enumeration, open, hot-plug wiring, bounded inbound buffering, explicit authorization; the host obtains permission via navigator.requestMIDIAccess. Real hardware/browser qualification remains unverified until exercised on devices." },
  { area: "osc", capability: "OSC 1.0 typed messages, bundles, timetags, allowlists, bounds, discovery", maturity: "native-tested", detail: "Pure codec + endpoint state; UDP host adapter in src/live-host/osc-node.ts." },
  { area: "audio", capability: "Host-owned ring buffer, format negotiation, channel routing, metrics", maturity: "native-tested", detail: "Pre-allocated planar ring, explicit sample-rate/buffer negotiation, virtual audio host fixture." },
  { area: "audio", capability: "Real device backends (WASAPI/ALSA/PipeWire/JACK/Core Audio/Web Audio)", maturity: "planned", detail: "Adapter contract ready; native device I/O requires a compiled host bridge (miniaudio candidate) and real-device qualification. No hardware-tested live audio claim." },
  { area: "cv", capability: "CV pitch/gate/trigger/clock/modulation calibration and safe idle", maturity: "virtual", detail: "Specs, calibration, clipping/refusal, simulated backend tested; hardware requires DC-coupled interface and is not tested." },
  { area: "cv", capability: "HID / serial / pedals / encoders / motorized control surface", maturity: "planned", detail: "Controller mapping model accepts these sources; physical HID/serial host adapters deferred." },
  { area: "control", capability: "Universal controller mapping (learn, curves incl. inversion, relative/absolute, soft takeover, smoothing/slew, saved maps, feedback)", maturity: "native-tested", detail: "One physical control maps coherently to sound/graphics/lighting targets; mapping targets validate against the typed parameter registry." },
  { area: "capture", capability: "Count-in transport, exact timestamped MIDI capture, frozen takes with bounded derived edits", maturity: "native-tested", detail: "CaptureEngine over the authoritative SharedClock: 1..8 bar count-in with exact beat boundary, dual timestamps (rational beat + monotonic hostMs), immutable takes, quantize/transpose/velocityScale/trim derived takes with explicit edit lists and bounded budgets." },
  { area: "performance", capability: "Cue console: current/next cue, preview/take, hold/resume, visual freeze, blackout, stop-all-media, safe stop, deterministic bounded state log with replay", maturity: "native-tested", detail: "PerformanceConsole over SharedClock + ParamRegistry; preview never mutates; every state change logged with hostMs + exact beat; bounded log with counted eviction and in-order replay." },
  { area: "control", capability: "Discoverable typed parameter registry and dynamic virtual controls with disconnect-safe policy", maturity: "native-tested", detail: "ParamSpec (continuous/momentary/toggle/enum, units, ranges, defaults), discover() queries, virtual knob/fader/button/pad/encoder definitions, per-parameter hold-last vs safe-default disconnect resolution." },
  { area: "control", capability: "Versioned realtime event envelope v1 (simon.connect.live-envelope.v1) with canonical consumer acceptance gate", maturity: "native-tested", detail: "Minted envelopes (kind-ladder priority, explicit mute 0|1 state, optional session epoch, safe-integer bounded seq), deterministic comparator; LiveEnvelopeSourceGate enforces epoch/reconnect policy (stale_epoch | stale_seq | replay_or_reorder) over a bounded LRU source map. Producer/consumer interop cross-checked with Sound's AudioWorklet consumer." },
  { area: "audio", capability: "Take -> sample-domain schedule seam with contiguous block polling and voice pairing", maturity: "native-tested", detail: "buildAudioSchedule / LiveAudioScheduler: exact rational-beat-to-sample onsets, half-open block windows with offsetInBlock, note-on/off pairing, budgeted events, explicit non-contiguity refusal. Host synthesis stays outside this module; real-time device timing remains host-measured." },
  { area: "lighting", capability: "Semantic fixtures, groups, cues, fades, preview, blackout, override, disconnect policy", maturity: "native-tested", detail: "Fixture safety validation refuses lasers/pyrotechnics; strobe off by default; output limits enforced." },
  { area: "lighting", capability: "DMX512 / Art-Net / sACN / DDP / WLED encoders", maturity: "native-tested", detail: "Pure packet encoders; UDP/serial host transmission in src/live-host/lighting-node.ts." },
  { area: "media", capability: "WebSocket bounded control frame validation", maturity: "native-tested", detail: "Pure frame validation/encoding with allowlist and size/depth bounds; transport in host." },
  { area: "media", capability: "Spout / Syphon / PipeWire video / CLAP / GStreamer / network audio / virtual cameras", maturity: "planned", detail: "Investigated and dispositioned in MEDIA_CANDIDATES; gateway/interop recommended, no speculative implementation." },
]);
