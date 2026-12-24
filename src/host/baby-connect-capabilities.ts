/**
 * Simon Baby Connect — granted host adapter capabilities (R1-F01).
 *
 * Connect's executors wired through the EXISTING host grant/executor boundary
 * (`src/host/runner.ts`): constructing these capabilities in SIMON produces
 * immutable action values; `run()` verifies grants and executes only through
 * the executors below. Names are one-dot (`ns.symbol`) to match the current
 * grammar — no parser expansion, no duplicate registry.
 *
 * Honest availability labelling: real MIDI/OSC device I/O stays host-owned and
 * is NOT claimed here — those executors return a structured
 * DEVICE_UNAVAILABLE refusal (zero effects) rather than a fake effect.
 * Transport tempo, capture takes and envelope admission use the REAL
 * Connect owners (SharedClock.setTempo / CaptureEngine / live-envelope
 * validators + LiveEnvelopeSourceGate) so state changes are actual, bounded
 * and reproducible in tests.
 *
 * Host-time note: executors use hostMs 0 for bounded fixtures; a real host
 * integration drives SharedClock with its own host clock.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { DEFAULT_LIMITS } from "../core/types.js";
import type { CapabilityExecutor, HostGrants } from "./runner.js";
import { BABY_CONNECT_ADAPTERS, envelopeCheckValue } from "../baby/connect/library.js";
import { LiveEnvelopeSourceGate, type LiveEnvelopeEvent } from "../baby/connect/live/live-envelope.js";
import { CaptureEngine } from "../baby/connect/live/capture.js";
import { SharedClock } from "../baby/connect/live/clock.js";
import type { Timebase } from "../baby/shared/index.js";
import { envelopeRecordToEvent } from "../baby/connect/library.js";

export interface ConnectHostOptions {
  readonly timebase: Timebase;
  readonly clock?: SharedClock;
  readonly capture?: CaptureEngine;
}

export interface ConnectActionResult {
  readonly ok: boolean;
  readonly code: "OK" | "ADMISSION_REFUSED" | "DEVICE_UNAVAILABLE" | "WRONG_STATE" | "BOUNDS";
  readonly message: string;
}

const NO_CTX = { burnFuel: () => {}, alloc: () => {}, limits: DEFAULT_LIMITS };

/** Deterministic unavailable-device refusal: labelled explicitly, zero effects. */
const unavailable = (what: string): ConnectActionResult => ({
  ok: false,
  code: "DEVICE_UNAVAILABLE",
  message: `${what} is not available in this runtime: real device I/O is host-qualified separately and is explicitly NOT claimed here`,
});

export function createConnectHost(options: ConnectHostOptions) {
  const clock = options.clock ?? new SharedClock(options.timebase);
  const capture = options.capture ?? new CaptureEngine(options.timebase);
  const gate = new LiveEnvelopeSourceGate();
  const dispatches: { readonly messageId: string; readonly accepted: boolean; readonly reason: string }[] = [];
  let dispatchCounter = 0;

  const grants: HostGrants = {
    allowedCapabilities: new Set([
      "connect.clock_set_tempo",
      "connect.midi_open",
      "connect.midi_send",
      "connect.osc_send",
      "connect.capture_start",
      "connect.capture_stop",
      "connect.envelope_dispatch",
    ]),
    allowedEffects: new Set(["live.transport.open", "live.transport.send", "live.clock.transport", "live.capture.take", "live.dispatch"]),
    maxActions: 256,
    maxPayloadBytes: 65536,
  };

  const executors: Record<string, CapabilityExecutor> = {
    // Real state change: authoritative SharedClock live tempo (centi-BPM exact).
    "connect.clock_set_tempo": ([bpm]) => {
      const b = bpm as number;
      if (!(typeof b === "number" && b >= 10 && b <= 999)) {
        return { ok: false, code: "BOUNDS", message: "bpm must be a number 10..999" } as ConnectActionResult;
      }
      try {
        clock.setTempo(b, 0);
      } catch (e) {
        return { ok: false, code: "BOUNDS", message: e instanceof Error ? e.message : String(e) } as ConnectActionResult;
      }
      return { ok: true, code: "OK", message: `authoritative shared clock tempo set to ${b} bpm` } as ConnectActionResult;
    },
    // Explicit unavailability: granted adapters whose physical effect is NOT claimed here.
    "connect.midi_open": () => unavailable("MIDI port open"),
    "connect.midi_send": () => unavailable("MIDI byte send"),
    "connect.osc_send": () => unavailable("OSC UDP send"),
    // Real bounded state changes via the existing CaptureEngine owner.
    "connect.capture_start": ([countInBars]) => {
      const bars = countInBars as number;
      if (!(typeof bars === "number" && Number.isInteger(bars) && bars >= 1 && bars <= 8)) {
        return { ok: false, code: "BOUNDS", message: "count_in_bars must be an integer 1..8" } as ConnectActionResult;
      }
      if (clock.state !== "playing") {
        return { ok: false, code: "WRONG_STATE", message: `transport is ${clock.state}: start the shared clock first` } as ConnectActionResult;
      }
      const armed = capture.armImmediate(clock, 0, options.timebase.meter, "connect.host");
      if (!armed.ok) {
        return { ok: false, code: "WRONG_STATE", message: String(armed.code ?? "capture could not be armed") } as ConnectActionResult;
      }
      return {
        ok: true,
        code: "OK",
        message: `capture armed; recording starts at beat ${armed.result.recordingStartsAtBeat.n}/${armed.result.recordingStartsAtBeat.d}`,
      } as ConnectActionResult;
    },
    "connect.capture_stop": () => {
      const stopped = capture.stopReview(0);
      if (!stopped.ok) {
        return { ok: false, code: "WRONG_STATE", message: String(stopped.code ?? "no active take") } as ConnectActionResult;
      }
      return { ok: true, code: "OK", message: `take frozen: ${stopped.result.id} (${stopped.result.events.length} events)` } as ConnectActionResult;
    },
    // Real admission: canonical validation + acceptance gate; watermark state actually advances.
    "connect.envelope_dispatch": (args) => {
      const raw = args[0];
      const report = envelopeCheckValue(raw, NO_CTX) as { ok: boolean; error: string };
      if (report.ok !== true) {
        const messageId = `d${++dispatchCounter}`;
        dispatches.push({ messageId, accepted: false, reason: report.error });
        return { ok: false, code: "ADMISSION_REFUSED", message: report.error, messageId } as ConnectActionResult & { messageId: string };
      }
      // Gate and downstream consumers see the losslessly converted event, never the presence-annotation record.
      const conversion = envelopeRecordToEvent(raw);
      if (conversion.reject) {
        const messageId = `d${++dispatchCounter}`;
        dispatches.push({ messageId, accepted: false, reason: conversion.reject });
        return { ok: false, code: "ADMISSION_REFUSED", message: conversion.reject, messageId } as ConnectActionResult & { messageId: string };
      }
      const ev = conversion.event as LiveEnvelopeEvent;
      const gateReason = gate.check(ev);
      if (gateReason !== null) {
        const messageId = `d${++dispatchCounter}`;
        dispatches.push({ messageId, accepted: false, reason: gateReason });
        return { ok: false, code: "ADMISSION_REFUSED", message: gateReason, messageId } as ConnectActionResult & { messageId: string };
      }
      const messageId = `d${++dispatchCounter}`;
      dispatches.push({ messageId, accepted: true, reason: "" });
      return { ok: true, code: "OK", message: `admitted envelope seq ${ev.seq} from ${ev.sourceId}`, messageId } as ConnectActionResult & { messageId: string };
    },
  };

  return {
    manifest: BABY_CONNECT_ADAPTERS,
    grants,
    executors,
    clock,
    capture,
    gate,
    dispatches,
  };
}
