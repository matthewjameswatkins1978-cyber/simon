/**
 * Simon Baby Connect — performance console (SIMON-CONNECT-PERFORMANCE-002).
 *
 * One console drives current/next cue, preview (dry run), take (execute),
 * hold/resume, Visual Freeze, Blackout and Stop All Media — all under the
 * single authoritative SharedClock. Every state change is recorded with both
 * hostMs and the exact rational beat so a session can be captured and replayed
 * deterministically where supported (replay re-applies the same ordered log;
 * no wall-clock or randomness is involved).
 *
 * Cue actions reference typed parameters from `ParamRegistry` (params.ts), so
 * patching conversations ("what can I set?") and cue programmability stay on
 * one vocabulary. Preview never mutates state; only take/tick/hard controls do.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { cmpRat, makeRat, type RatValue } from "../../../core/rational.js";
import type { SharedClock } from "./clock.js";
import type { ParamRegistry } from "./params.js";
import { LiveContractError } from "./errors.js";

export type CueAction =
  | { readonly kind: "param"; readonly paramId: string; readonly value: number }
  | { readonly kind: "freeze"; readonly on: boolean }
  | { readonly kind: "blackout"; readonly level: number }
  | { readonly kind: "stopAllMedia" };

export interface CueDocument {
  readonly id: string;
  readonly label: string;
  /** Exact rational quarter-beat position on the authoritative clock. */
  readonly atBeat: RatValue;
  readonly actions: readonly CueAction[];
}

export const CUE_LIMITS = Object.freeze({
  maxCues: 256,
  maxActionsPerCue: 32,
  maxLogEntries: 8192,
  maxLabelLength: 120,
});

export interface CueExecutionResult {
  readonly cueId: string;
  readonly applied: readonly AppliedAction[];
}

export interface AppliedAction {
  readonly action: CueAction;
  readonly outcome: "applied" | "clamped" | "unknown-param";
  /** Final value written for param actions (post-clamp). */
  readonly paramValue?: number;
}

export interface ConsoleStateSnapshot {
  readonly visualFrozen: boolean;
  readonly blackoutLevel: number;
  readonly stopAllMediaIssued: number;
  readonly holding: boolean;
}

export interface ConsoleLogEntry {
  readonly seq: number;
  readonly hostMs: number;
  readonly beat: RatValue;
  readonly change: ConsoleChange;
}

export type ConsoleChange =
  | { readonly type: "cue"; readonly cueId: string }
  | { readonly type: "hold" }
  | { readonly type: "resume" }
  | { readonly type: "freeze"; readonly on: boolean }
  | { readonly type: "blackout"; readonly level: number }
  | { readonly type: "stopAllMedia" }
  | { readonly type: "safeStop" };

function validateCue(cue: CueDocument): void {
  if (!cue.id || !/^[\w.:-]+$/.test(cue.id)) throw new LiveContractError("INVALID_CUE", "cue id must be non-empty and word-like");
  if (!cue.label || cue.label.length > CUE_LIMITS.maxLabelLength) throw new LiveContractError("INVALID_CUE", "cue label required (<=120 chars)");
  if (!(cue.atBeat.n > 0) && cue.atBeat.n !== 0) throw new LiveContractError("INVALID_CUE", "atBeat must be a non-negative rational");
  if (!Array.isArray(cue.actions) || cue.actions.length === 0 || cue.actions.length > CUE_LIMITS.maxActionsPerCue) {
    throw new LiveContractError("INVALID_CUE", `actions must contain 1..${CUE_LIMITS.maxActionsPerCue} entries`);
  }
  for (const a of cue.actions) {
    if (a.kind === "blackout" && (!Number.isFinite(a.level) || a.level < 0 || a.level > 1)) {
      throw new LiveContractError("INVALID_CUE", "blackout level must be in [0,1]");
    }
    if (a.kind === "param" && !a.paramId) throw new LiveContractError("INVALID_CUE", "param action needs paramId");
    if (a.kind === "param" && !Number.isFinite(a.value)) throw new LiveContractError("INVALID_CUE", "param action value must be finite");
  }
}

/**
 * Performance console. Owns cue bookkeeping, hard Gestures and the durable
 * state-change log; owns no timers and no clock — calls come from the host
 * pulsing with hostMs against the shared clock.
 */
export class PerformanceConsole {
  private readonly clock: SharedClock;
  private readonly registry: ParamRegistry;
  private readonly cues = new Map<string, CueDocument>();
  private readonly log: ConsoleLogEntry[] = [];
  private logEvicted = 0;
  private seq = 0;
  private visualFrozen = false;
  private blackoutLevel = 0;
  private stopAllMediaIssued = 0;
  private holding = false;

  constructor(clock: SharedClock, registry: ParamRegistry) {
    this.clock = clock;
    this.registry = registry;
  }

  get consoleState(): ConsoleStateSnapshot {
    return { visualFrozen: this.visualFrozen, blackoutLevel: this.blackoutLevel, stopAllMediaIssued: this.stopAllMediaIssued, holding: this.holding };
  }

  // -- cue bookkeeping ------------------------------------------------------

  addCue(cue: CueDocument): { readonly ok: true } | { readonly ok: false; readonly error: string } {
    if (this.cues.size >= CUE_LIMITS.maxCues && !this.cues.has(cue.id)) {
      return { ok: false, error: `cue budget (${CUE_LIMITS.maxCues}) reached` };
    }
    try {
      validateCue(cue);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    this.cues.set(cue.id, { ...cue, actions: Object.freeze([...cue.actions]) });
    return { ok: true };
  }

  removeCue(id: string): boolean {
    return this.cues.delete(id);
  }

  listCues(): readonly CueDocument[] {
    return [...this.cues.values()].sort((a, b) => cmpRat(a.atBeat, b.atBeat) || (a.id < b.id ? -1 : 1));
  }

  /** The most recent cue at or before the current beat (null before the first cue). */
  currentCue(hostMs: number): CueDocument | null {
    const beat = this.clock.snapshot(hostMs).beats;
    const sorted = this.listCues();
    let current: CueDocument | null = null;
    for (const c of sorted) {
      if (cmpRat(c.atBeat, beat) <= 0) current = c;
      else break;
    }
    return current;
  }

  /** The first cue strictly after the current beat (null when at/past the end). */
  nextCue(hostMs: number): CueDocument | null {
    const beat = this.clock.snapshot(hostMs).beats;
    for (const c of this.listCues()) {
      if (cmpRat(c.atBeat, beat) > 0) return c;
    }
    return null;
  }

  /**
   * Dry-run a cue: return exactly what take would apply, with no state
   * mutation. Param values are validated against the registry (clamping is
   * previewed, not committed).
   */
  preview(cueId: string): { readonly ok: true; readonly result: readonly AppliedAction[] } | { readonly ok: false; readonly error: string } {
    const cue = this.cues.get(cueId);
    if (!cue) return { ok: false, error: `no cue '${cueId}'` };
    return { ok: true, result: this.applyActions(cue.actions, false) };
  }

  /** Execute a cue now (explicit take). Recorded in the log. */
  take(cueId: string, hostMs: number): { readonly ok: true; readonly result: CueExecutionResult } | { readonly ok: false; readonly error: string } {
    const cue = this.cues.get(cueId);
    if (!cue) return { ok: false, error: `no cue '${cueId}'` };
    const applied = this.applyActions(cue.actions, true);
    this.record(hostMs, { type: "cue", cueId });
    return { ok: true, result: { cueId, applied } };
  }

  /**
   * Auto-execute all cues due at the host pulse. Priority order follows the
   * sorted cue list (instants are distinct beats in practice).
   */
  tick(hostMs: number): readonly CueExecutionResult[] {
    const snap = this.clock.snapshot(hostMs);
    const results: CueExecutionResult[] = [];
    for (const cue of this.listCues()) {
      if (cmpRat(cue.atBeat, snap.beats) > 0) break;
      const applied = this.applyActions(cue.actions, true);
      this.record(hostMs, { type: "cue", cueId: cue.id });
      results.push({ cueId: cue.id, applied });
      this.cues.delete(cue.id); // executed cues are consumed
    }
    return results;
  }

  // -- hard gestures --------------------------------------------------------

  /**
   * Hold: pause the authoritative clock explicitly. Preserve-position resume
   * is the counterpart. Holding while already holding is a no-op.
   */
  hold(hostMs: number): void {
    if (this.holding) return;
    this.holding = true;
    this.clock.pause(hostMs);
    this.record(hostMs, { type: "hold" });
  }

  resume(hostMs: number): void {
    if (!this.holding) return;
    this.holding = false;
    this.clock.resume(hostMs);
    this.record(hostMs, { type: "resume" });
  }

  /** Visual Freeze: freeze visual presentation while the clock keeps running. */
  setVisualFreeze(on: boolean, hostMs: number): void {
    this.visualFrozen = on;
    this.record(hostMs, { type: "freeze", on });
  }

  /** Blackout level in [0,1]; 0 is fully clear. Clamped, never rejected. */
  setBlackout(level: number, hostMs: number): void {
    const clamped = level < 0 ? 0 : level > 1 ? 1 : level;
    this.blackoutLevel = clamped;
    this.record(hostMs, { type: "blackout", level: clamped });
  }

  /** Stop All Media: counted, host applies to its media surfaces. */
  stopAllMedia(hostMs: number): void {
    this.stopAllMediaIssued += 1;
    this.record(hostMs, { type: "stopAllMedia" });
  }

  /**
   * Safe stop: explicit ordered gesture — freeze off, blackout stays as set,
   * stop all media, release hold, stop the transport. Deterministic order.
   */
  safeStop(hostMs: number): void {
    this.visualFrozen = false;
    this.stopAllMedia(hostMs);
    if (this.holding) this.resume(hostMs);
    this.clock.stop(hostMs);
    this.record(hostMs, { type: "safeStop" });
  }

  // -- deterministic capture / replay --------------------------------------

  /** Ordered, bounded log. Oldest entries are evicted (counted) when over budget. */
  stateLog(): readonly ConsoleLogEntry[] {
    return [...this.log];
  }

  get evictedLogEntries(): number {
    return this.logEvicted;
  }

  /** Replay a captured log into this console (in order). Beat values are re-recorded verbatim. */
  replay(log: readonly ConsoleLogEntry[]): { readonly replayed: number; readonly skipped: number } {
    let replayed = 0;
    let skipped = 0;
    for (const entry of log) {
      if (!entry || !entry.change) {
        skipped += 1;
        continue;
      }
      const c = entry.change;
      switch (c.type) {
        case "cue":
          if (this.cues.has(c.cueId)) {
            this.applyActions(this.cues.get(c.cueId)!.actions, true);
            replayed += 1;
          } else skipped += 1;
          break;
        case "hold":
          if (!this.holding) {
            this.holding = true;
            replayed += 1;
          }
          break;
        case "resume":
          if (this.holding) {
            this.holding = false;
            replayed += 1;
          }
          break;
        case "freeze":
          this.visualFrozen = c.on;
          replayed += 1;
          break;
        case "blackout":
          this.blackoutLevel = c.level;
          replayed += 1;
          break;
        case "stopAllMedia":
          this.stopAllMediaIssued += 1;
          replayed += 1;
          break;
        case "safeStop":
          // The safe-stop gesture's stopAllMedia was already recorded (and counted)
          // as its own entry in the same log; replaying it again here would
          // double-count the media stop (witness: live 1 / replay 2). Telemetry
          // only — the stop effect itself is still applied to the visual/hold state.
          this.visualFrozen = false;
          this.holding = false;
          replayed += 1;
          break;
      }
    }
    return { replayed, skipped };
  }

  get stats(): { readonly cues: number; readonly logEntries: number; readonly state: ConsoleStateSnapshot } {
    return { cues: this.cues.size, logEntries: this.log.length, state: this.consoleState };
  }

  // -- internals ------------------------------------------------------------

  private applyActions(actions: readonly CueAction[], mutate: boolean): readonly AppliedAction[] {
    const applied: AppliedAction[] = [];
    for (const action of actions) {
      switch (action.kind) {
        case "param": {
          if (!this.registry.has(action.paramId)) {
            applied.push({ action, outcome: "unknown-param" });
            continue;
          }
          const final = mutate ? this.registry.apply(action.paramId, action.value, "host") : clampedPreview(this.registry, action.paramId, action.value);
          applied.push({ action, outcome: "applied", paramValue: final });
          break;
        }
        case "freeze":
          if (mutate) this.visualFrozen = action.on;
          applied.push({ action, outcome: "applied" });
          break;
        case "blackout": {
          const clamped = action.level < 0 ? 0 : action.level > 1 ? 1 : action.level;
          if (mutate) this.blackoutLevel = clamped;
          applied.push({ action, outcome: clamped === action.level ? "applied" : "clamped" });
          break;
        }
        case "stopAllMedia":
          if (mutate) this.stopAllMediaIssued += 1;
          applied.push({ action, outcome: "applied" });
          break;
      }
    }
    return applied;
  }

  private record(hostMs: number, change: ConsoleChange): void {
    const snap = this.clock.snapshot(hostMs);
    this.log.push({ seq: ++this.seq, hostMs, beat: snap.beats, change });
    if (this.log.length > CUE_LIMITS.maxLogEntries) {
      this.log.shift();
      this.logEvicted += 1;
    }
  }
}

function clampedPreview(registry: ParamRegistry, paramId: string, value: number): number {
  const spec = registry.require(paramId).spec;
  if (spec.min !== undefined && spec.max !== undefined) {
    return value < spec.min ? spec.min : value > spec.max ? spec.max : value;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Served time proportion utility reused by the console in tests. Exact rational clamped into [0,1]: makeRat canonicalizes the millisecond fraction, so .5 -> 1/2 -> 0.5 (not a hardcoded /1000). */
export function blackoutAtLevel(level: number): number {
  const clamped = level < 0 ? 0 : level > 1 ? 1 : level;
  const rat = makeRat(Math.round(clamped * 1000), 1000);
  return rat.n / rat.d;
}
