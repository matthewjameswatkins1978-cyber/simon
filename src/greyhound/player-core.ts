import { GreyhoundControlSpec } from "./descriptor.js";
import { GreyhoundPlayerState } from "./protocol.js";

export interface GreyhoundPlayerHandle {
  readonly id: string;
  readonly incarnation: number;
  readonly state: () => GreyhoundPlayerState;
  readonly load: () => Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string }>;
  readonly play: () => Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string }>;
  readonly pause: () => { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string };
  readonly stop: () => { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string };
  readonly reset: () => { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string };
  readonly seek: (tSec: number) => { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string };
  readonly setControl: (id: string, value: number | boolean | string) => { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string };
  readonly status: () => { readonly state: GreyhoundPlayerState; readonly playheadSec: number; readonly lastError: string | null };
  readonly dispose: () => { readonly ok: true; readonly alreadyDisposed?: boolean };
}

export interface ExclusiveLeaseManager {
  readonly acquire: (handle: { readonly id: string; readonly dispose: () => unknown }) => void;
  readonly release: (id: string) => void;
  readonly activeId: () => string | null;
}

export function createExclusiveLeaseManager(): ExclusiveLeaseManager {
  let active: { readonly id: string; readonly dispose: () => unknown } | null = null;
  return {
    acquire(handle) {
      if (active && active.id !== handle.id) {
        try {
          active.dispose();
        } catch {
          // disposal must never block new activation
        }
      }
      active = handle;
    },
    release(id) {
      if (active && active.id === id) {
        active = null;
      }
    },
    activeId: () => active?.id ?? null,
  };
}

export function validateControlUpdate(
  controls: readonly GreyhoundControlSpec[],
  id: string,
  value: unknown
): { readonly ok: true; readonly spec: GreyhoundControlSpec; readonly value: number | boolean | string } | { readonly ok: false; readonly code: string; readonly message: string } {
  const spec = controls.find((c) => c.id === id);
  if (!spec) {
    return { ok: false, code: "CONTROL_UNKNOWN", message: `Unknown control '${id}'` };
  }
  if (spec.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value) || value < spec.min || value > spec.max) {
      return { ok: false, code: "CONTROL_OUT_OF_RANGE", message: `Control '${id}' value out of [${spec.min}, ${spec.max}]` };
    }
    return { ok: true, spec, value };
  }
  if (spec.type === "boolean") {
    if (typeof value !== "boolean") {
      return { ok: false, code: "CONTROL_INVALID_TYPE", message: `Control '${id}' expects boolean` };
    }
    return { ok: true, spec, value };
  }
  if (typeof value !== "string" || !spec.options.includes(value)) {
    return { ok: false, code: "CONTROL_INVALID_OPTION", message: `Control '${id}' expects one of ${spec.options.join(", ")}` };
  }
  return { ok: true, spec, value };
}

export function buildInitialControlPayload(controls: readonly GreyhoundControlSpec[]): Record<string, number | boolean | string> {
  const payload: Record<string, number | boolean | string> = {};
  for (const c of controls) {
    payload[c.param] = c.initial;
  }
  return payload;
}
