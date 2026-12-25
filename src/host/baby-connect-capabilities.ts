/**
 * Simon Baby Connect — granted host adapter capabilities (R1-F01, R1-F02).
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
 * Connect owners (SharedClock.setTempo / CaptureEngine.armCountIn /
 * live-envelope validators + LiveEnvelopeSourceGate) so state changes are
 * actual, bounded and reproducible in tests.
 *
 * Host-time note: executors use hostMs 0 for bounded fixtures; a real host
 * integration drives SharedClock with its own host clock.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { DEFAULT_LIMITS } from "../core/types.js";
import type { CapabilityExecutor, HostGrants } from "./runner.js";
import { BABY_CONNECT_ADAPTERS, envelopeCheckValue, envelopeRecordToEvent } from "../baby/connect/library.js";
import { LiveEnvelopeSourceGate, type LiveEnvelopeEvent } from "../baby/connect/live/live-envelope.js";
import { CaptureEngine } from "../baby/connect/live/capture.js";
import { SharedClock } from "../baby/connect/live/clock.js";
import type { Timebase } from "../baby/shared/index.js";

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

/**
 * Bounded receipt retention (SIMON-02-CONNECT-REVIEW-R2 F02): every dispatch
 * attempt gets a monotonic sequence number; at capacity the OLDEST receipts
 * are dropped (counted, never silently pruned from the counter) so the host
 * cannot grow without bound under sustained load. `drain()` returns and
 * clears the retained window explicitly.
 */
export class BoundedReceiptLog {
  private items: { readonly seq: number; readonly accepted: boolean; readonly reason: string }[] = [];
  private droppedCount = 0;
  private nextSeq = 0;

  constructor(private readonly capacity = 256) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("receipt capacity must be a positive safe integer");
  }

  add(receipt: { readonly accepted: boolean; readonly reason: string }): { readonly seq: number; readonly accepted: boolean; readonly reason: string } {
    const rec = { seq: this.nextSeq++, accepted: receipt.accepted, reason: receipt.reason }; // monotonic, never reused
    this.items.push(rec);
    if (this.items.length > this.capacity) {
      this.items.shift();
      this.droppedCount++;
    }
    return rec;
  }

  get all(): readonly { readonly seq: number; readonly accepted: boolean; readonly reason: string }[] {
    return this.items;
  }

  get overflowDropped(): number {
    return this.droppedCount;
  }

  get total(): number {
    return this.nextSeq;
  }

  /** Explicit drain: returns the retained window and counters, then clears the window and dropped counter. */
  drain(): { readonly retained: readonly { seq: number; accepted: boolean; reason: string }[]; readonly overflowDropped: number; readonly totalIssued: number } {
    const out = { retained: [...this.items], overflowDropped: this.droppedCount, totalIssued: this.nextSeq };
    this.items = [];
    this.droppedCount = 0;
    return out;
  }

  reset(): void {
    this.items = [];
    this.droppedCount = 0;
    this.nextSeq = 0;
  }
}

export function createConnectHost(options: ConnectHostOptions) {
  const clock = options.clock ?? new SharedClock(options.timebase);
  const capture = options.capture ?? new CaptureEngine(options.timebase);
  const gate = new LiveEnvelopeSourceGate();
  const receipts = new BoundedReceiptLog();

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
      if (capture.captureState !== "idle") {
        return { ok: false, code: "WRONG_STATE", message: `capture engine is '${capture.captureState}': cancel/resetToIdle before arming` } as ConnectActionResult;
      }
      // R2-F01: the requested count-in is honoured (armCountIn), not discarded — recording
      // starts exactly countInBars measures ahead of the authoritative clock position.
      const armed = capture.armCountIn(clock, { meter: options.timebase.meter, bars }, 0, "connect.host");
      if (!armed.ok) {
        return { ok: false, code: "WRONG_STATE", message: String(armed.code ?? "capture could not be armed") } as ConnectActionResult;
      }
      const start = armed.result.recordingStartsAtBeat;
      return {
        ok: true,
        code: "OK",
        message: `count-in armed: ${bars} bars; recording starts at beat ${start.n}/${start.d} (countInBeats ${armed.result.countInBeats.n}/${armed.result.countInBeats.d})`,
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
        const receipt = receipts.add({ accepted: false, reason: report.error });
        return { ok: false, code: "ADMISSION_REFUSED", message: report.error, receiptSeq: receipt.seq } as ConnectActionResult & { receiptSeq: number };
      }
      // Gate and downstream consumers see the losslessly converted event, never the presence-annotation record.
      const conversion = envelopeRecordToEvent(raw);
      if (conversion.reject !== null) {
        const receipt = receipts.add({ accepted: false, reason: String(conversion.reject) });
        return { ok: false, code: "ADMISSION_REFUSED", message: String(conversion.reject), receiptSeq: receipt.seq } as ConnectActionResult & { receiptSeq: number };
      }
      const ev = conversion.event as LiveEnvelopeEvent;
      const gateReason = gate.check(ev);
      if (gateReason !== null) {
        const receipt = receipts.add({ accepted: false, reason: gateReason });
        return { ok: false, code: "ADMISSION_REFUSED", message: gateReason, receiptSeq: receipt.seq } as ConnectActionResult & { receiptSeq: number };
      }
      const receipt = receipts.add({ accepted: true, reason: "" });
      return { ok: true, code: "OK", message: `admitted envelope seq ${ev.seq} from ${ev.sourceId}`, receiptSeq: receipt.seq } as ConnectActionResult & { receiptSeq: number };
    },
  };

  return {
    manifest: BABY_CONNECT_ADAPTERS,
    grants,
    executors,
    clock,
    capture,
    gate,
    receipts,
    /** Compat view for existing callers/tests: the current retained receipt window. */
    get dispatches() {
      return receipts.all;
    },
    drainReceipts: () => receipts.drain(),
  };
}
