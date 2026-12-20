import { assertPositiveRat, cmpRat, makeRat, RatValue } from "../../src/core/rational.js";

export type ClockState = "ready" | "running" | "paused" | "finished" | "cancelled";

export interface ClockFrame {
  readonly frameIndex: number;
  readonly t: RatValue;
  readonly finished: boolean;
}

export interface ClockView {
  readonly id?: string;
  readonly onFrame?: (frame: ClockFrame) => void;
  readonly onState?: (state: ClockState) => void;
}

export interface ClockError {
  readonly phase: "onFrame" | "onState";
  readonly message: string;
}

export interface ClockAttachment {
  readonly id: string;
  readonly detach: () => { readonly ok: true };
  readonly errors: readonly ClockError[];
}

export type ClockResult<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };

export interface SharedClock {
  readonly state: () => ClockState;
  readonly fps: number;
  readonly total: RatValue;
  readonly frameCount: number;
  readonly lastFrame: () => ClockFrame | null;
  readonly attach: (view: ClockView) => ClockResult<{ readonly handle: ClockAttachment }>;
  readonly subscriberCount: () => number;
  readonly play: (hostMs: number) => ClockResult<{ readonly state: ClockState }>;
  readonly pause: () => ClockResult<{ readonly state: ClockState }>;
  readonly stop: () => ClockResult<{ readonly state: ClockState }>;
  readonly reset: () => ClockResult<{ readonly state: ClockState }>;
  readonly seek: (frameIndex: number) => ClockResult<{ readonly frame: ClockFrame }>;
  readonly tick: (hostMs: number) => ClockResult<{ readonly finished: boolean; readonly frame: ClockFrame | null }>;
}

const DEFAULT_MAX_DURATION_SEC = 120;
const DEFAULT_MAX_FRAMES = 4096;

function err(code: string, message?: string): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  return { ok: false, error: { code, message: message ?? code } };
}

export function createSharedClock(opts: {
  readonly total: RatValue;
  readonly fps?: number;
  readonly maxSubscribers?: number;
  readonly maxFrames?: number;
  readonly maxDuration?: number;
}): ClockResult<{ readonly clock: SharedClock }> {
  if (!opts || typeof opts !== "object") return err("CLOCK_OPTS");
  let total: RatValue;
  try {
    total = assertPositiveRat(opts.total);
  } catch {
    return err("CLOCK_TOTAL_INVALID");
  }

  const fps = opts.fps === undefined ? 12 : opts.fps;
  if (!Number.isSafeInteger(fps) || fps <= 0 || fps > 120) return err("CLOCK_FPS_INVALID");
  const maxSubscribers = opts.maxSubscribers === undefined ? 32 : opts.maxSubscribers;
  if (!Number.isSafeInteger(maxSubscribers) || maxSubscribers < 1) return err("CLOCK_MAX_SUBSCRIBERS");
  const maxFrames = opts.maxFrames === undefined ? DEFAULT_MAX_FRAMES : opts.maxFrames;
  if (!Number.isSafeInteger(maxFrames) || maxFrames < 1) return err("CLOCK_MAX_FRAMES");
  const maxDuration = opts.maxDuration === undefined ? DEFAULT_MAX_DURATION_SEC : opts.maxDuration;

  const spanSeconds = total.n / total.d;
  if (!(spanSeconds > 0) || spanSeconds > maxDuration) return err("CLOCK_TOTAL_RANGE");

  const requiredFrames = Math.ceil(spanSeconds * fps) + 1;
  if (requiredFrames > maxFrames) {
    return err("CLOCK_FRAMES_RANGE", `Timeline requires ${requiredFrames} frames, exceeding maxFrames ${maxFrames}`);
  }
  const frameCount = requiredFrames;
  const framePlan: ClockFrame[] = [];
  for (let k = 0; k < frameCount; k++) {
    const t = makeRat(k, fps);
    const clamped = cmpRat(t, total) <= 0 ? t : total;
    framePlan.push({ frameIndex: k, t: clamped, finished: false });
  }

  let state: ClockState = "ready";
  let startMs: number | null = null;
  let offsetMs = 0;
  let lastFrame: ClockFrame | null = null;
  let nextSubId = 1;

  const subscribers = new Map<
    string,
    {
      readonly id: string;
      readonly onFrame: ((frame: ClockFrame) => void) | null;
      readonly onState: ((state: ClockState) => void) | null;
      readonly errors: ClockError[];
    }
  >();

  function notifyState(): void {
    for (const sub of subscribers.values()) {
      if (sub.onState) {
        try {
          sub.onState(state);
        } catch (e) {
          sub.errors.push({ phase: "onState", message: e instanceof Error ? e.message : String(e) });
        }
      }
    }
  }

  function notifyFrame(frame: ClockFrame): void {
    lastFrame = frame;
    for (const sub of subscribers.values()) {
      if (sub.onFrame) {
        try {
          sub.onFrame(frame);
        } catch (e) {
          sub.errors.push({ phase: "onFrame", message: e instanceof Error ? e.message : String(e) });
        }
      }
    }
  }

  const clock: SharedClock = {
    state: () => state,
    fps,
    total,
    frameCount,
    lastFrame: () => lastFrame,

    attach(view: ClockView) {
      if (!view || typeof view !== "object") return err("CLOCK_VIEW_SHAPE");
      if (typeof view.onFrame !== "function" && typeof view.onState !== "function") {
        return err("CLOCK_VIEW_NO_CALLBACKS");
      }
      const id = view.id !== undefined ? String(view.id) : `sub-${nextSubId}`;
      if (subscribers.has(id)) return err("CLOCK_SUBSCRIBER_ID_TAKEN");
      if (subscribers.size >= maxSubscribers) return err("CLOCK_TOO_MANY_SUBSCRIBERS");
      nextSubId += 1;
      const errors: ClockError[] = [];
      subscribers.set(id, {
        id,
        onFrame: view.onFrame ?? null,
        onState: view.onState ?? null,
        errors,
      });
      return {
        ok: true,
        handle: {
          id,
          detach() {
            subscribers.delete(id);
            return { ok: true as const };
          },
          errors,
        },
      };
    },

    subscriberCount: () => subscribers.size,

    play(hostMs: number) {
      if (state !== "ready" && state !== "paused") return err("CLOCK_STATE_PLAY");
      if (!Number.isFinite(hostMs)) return err("CLOCK_HOST_TIME_INVALID");
      startMs = hostMs - offsetMs;
      state = "running";
      notifyState();
      return { ok: true, state };
    },

    pause() {
      if (state !== "running") return err("CLOCK_STATE_PAUSE");
      state = "paused";
      if (lastFrame) {
        offsetMs = Math.round((lastFrame.t.n / lastFrame.t.d) * 1000);
      }
      notifyState();
      return { ok: true, state };
    },

    stop() {
      if (state === "finished" || state === "cancelled") return { ok: true, state };
      state = "cancelled";
      notifyState();
      return { ok: true, state };
    },

    reset() {
      state = "ready";
      startMs = null;
      offsetMs = 0;
      lastFrame = null;
      notifyState();
      return { ok: true, state };
    },

    seek(frameIndex: number) {
      if (state === "running") return err("CLOCK_STATE_SEEK");
      if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= frameCount) {
        return err("CLOCK_SEEK_RANGE");
      }
      const base = framePlan[frameIndex]!;
      const frame: ClockFrame = {
        frameIndex,
        t: base.t,
        finished: state === "finished" && frameIndex === frameCount - 1,
      };
      offsetMs = Math.round((frame.t.n / frame.t.d) * 1000);
      notifyFrame(frame);
      return { ok: true, frame };
    },

    tick(hostMs: number) {
      if (state === "cancelled") return err("CLOCK_CANCELLED");
      if (state === "finished") return { ok: true, finished: true, frame: lastFrame };
      if (state !== "running" || startMs === null) return err("CLOCK_STATE_TICK");
      if (!Number.isFinite(hostMs)) return err("CLOCK_HOST_TIME_INVALID");
      const ms = Math.round(hostMs - startMs);
      const tRat = makeRat(Math.max(0, ms), 1000);
      if (cmpRat(tRat, total) >= 0) {
        state = "finished";
        const frame: ClockFrame = { frameIndex: frameCount - 1, t: total, finished: true };
        notifyFrame(frame);
        notifyState();
        return { ok: true, finished: true, frame };
      }
      const idx = Math.min(Math.floor((tRat.n / tRat.d) * fps), frameCount - 1);
      const frame: ClockFrame = { frameIndex: idx, t: framePlan[idx]!.t, finished: false };
      notifyFrame(frame);
      return { ok: true, finished: false, frame };
    },
  };

  return { ok: true, clock: Object.freeze(clock) };
}
