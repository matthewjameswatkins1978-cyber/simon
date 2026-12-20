/**
 * Simon Baby Connect — bounded deterministic event queues.
 *
 * Explicit capacity and overflow policy; deterministic tie-break order
 * (timeRat, priority, sourceNodeId, eventIndex) per simon.baby.v1.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { compareTimedEvents, type TimedEventKey } from "../shared/index.js";

export type OverflowPolicy = "reject" | "drop_oldest" | "drop_newest";
export const DEFAULT_QUEUE_CAPACITY = 1024;

export interface QueuedEvent<T = unknown> {
  readonly key: TimedEventKey;
  readonly payload: T;
}

export type PushOutcome = "accepted" | "rejected" | "dropped_oldest" | "dropped_newest";

export interface QueueStats {
  readonly accepted: number;
  readonly dropped: number;
  readonly rejected: number;
  readonly overflow: number;
}

export class BoundedEventQueue<T = unknown> {
  readonly capacity: number;
  readonly overflowPolicy: OverflowPolicy;
  private items: QueuedEvent<T>[] = [];
  private counts = { accepted: 0, dropped: 0, rejected: 0, overflow: 0 };

  constructor(options: { capacity?: number; overflowPolicy?: OverflowPolicy } = {}) {
    const capacity = options.capacity ?? DEFAULT_QUEUE_CAPACITY;
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new Error(`INVALID_QUEUE_CAPACITY: capacity must be a positive safe integer, got ${String(capacity)}`);
    }
    const policy = options.overflowPolicy ?? "reject";
    if (policy !== "reject" && policy !== "drop_oldest" && policy !== "drop_newest") {
      throw new Error(`INVALID_OVERFLOW_POLICY: '${String(policy)}'`);
    }
    this.capacity = capacity;
    this.overflowPolicy = policy;
  }

  get size(): number {
    return this.items.length;
  }

  get stats(): QueueStats {
    return { ...this.counts };
  }

  /** Deterministic insertion: kept sorted by (timeRat, priority, sourceNodeId, eventIndex). */
  push(key: TimedEventKey, payload: T): PushOutcome {
    if (this.items.length < this.capacity) {
      this.insertSorted({ key, payload });
      this.counts.accepted += 1;
      return "accepted";
    }
    this.counts.overflow += 1;
    switch (this.overflowPolicy) {
      case "reject":
        this.counts.rejected += 1;
        return "rejected";
      case "drop_newest":
        this.counts.dropped += 1;
        return "dropped_newest";
      case "drop_oldest": {
        // "oldest" = earliest in canonical order (head of the sorted queue).
        this.items.shift();
        this.counts.dropped += 1;
        this.insertSorted({ key, payload });
        return "dropped_oldest";
      }
    }
  }

  /** Peek at the earliest event without removing it. */
  peek(): QueuedEvent<T> | undefined {
    return this.items[0];
  }

  /** Pop the earliest event in canonical order. */
  pop(): QueuedEvent<T> | undefined {
    return this.items.shift();
  }

  /** Drain all events in canonical order. */
  drain(): readonly QueuedEvent<T>[] {
    const out = this.items;
    this.items = [];
    return out;
  }

  /** Canonical snapshot (read-only copy, ordered). */
  snapshot(): readonly QueuedEvent<T>[] {
    return [...this.items];
  }

  private insertSorted(item: QueuedEvent<T>): void {
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const c = compareTimedEvents(this.items[mid]!.key, item.key);
      if (c <= 0) lo = mid + 1;
      else hi = mid;
    }
    this.items.splice(lo, 0, item);
  }
}
