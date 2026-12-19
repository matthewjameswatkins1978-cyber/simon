import { loadCartridge, LoadedCartridge } from "../cartridge/loader.js";
import { CartridgeLimits } from "../cartridge/schema.js";
import { Limits, PureLibrary } from "../core/types.js";
import { EXHIBIT_CAPABILITIES, EXHIBIT_MANIFEST } from "../host/exhibit-capabilities.js";
import { HostGrants } from "../host/runner.js";
import { ALL_STD_LIBRARIES } from "../stdlib/index.js";
import { GreyhoundWorkerRequest, GreyhoundWorkerResponse } from "./protocol.js";

export interface GreyhoundWorkerCoreOptions {
  readonly libraries?: readonly PureLibrary[];
  readonly grants?: HostGrants;
  readonly limits?: Partial<Limits>;
  readonly cartridgeLimits?: Partial<CartridgeLimits>;
}

const DEFAULT_GREYHOUND_GRANTS: HostGrants = Object.freeze({
  allowedCapabilities: new Set(EXHIBIT_CAPABILITIES.map((c) => c.name)),
  allowedEffects: new Set(["graphics", "audio", "animation"]),
  maxActions: 500,
  maxPayloadBytes: 65_536,
});

export function createGreyhoundWorkerCore(options: GreyhoundWorkerCoreOptions = {}) {
  const libraries = options.libraries ?? ALL_STD_LIBRARIES;
  const grants = options.grants ?? DEFAULT_GREYHOUND_GRANTS;

  let active: {
    readonly incarnation: number;
    readonly loaded: LoadedCartridge;
    currentState: unknown;
  } | null = null;

  function handle(req: GreyhoundWorkerRequest): GreyhoundWorkerResponse {
    try {
      if (req.kind === "dispose") {
        if (active && active.incarnation === req.incarnation) {
          active = null;
        }
        return { ok: true, kind: "disposed", incarnation: req.incarnation };
      }

      if (req.kind === "load") {
        active = null;
        const res = loadCartridge(req.cartridgeJson, {
          manifest: EXHIBIT_MANIFEST,
          grants,
          libraries,
          limits: options.limits,
          cartridgeLimits: options.cartridgeLimits,
        });
        if (!res.ok) {
          return {
            ok: false,
            kind: "refused",
            incarnation: req.incarnation,
            code: res.code,
            message: res.message,
          };
        }
        if (res.loaded.digest !== req.expectedCanonicalDigest) {
          return {
            ok: false,
            kind: "refused",
            incarnation: req.incarnation,
            code: "CANONICAL_DIGEST_MISMATCH",
            message: `Expected canonical digest ${req.expectedCanonicalDigest}, got ${res.loaded.digest}`,
          };
        }

        const initialPlan = res.loaded.planEvent(req.entryEvent, req.initialPayload, res.loaded.initialState);
        if (!initialPlan.ok) {
          return {
            ok: false,
            kind: "refused",
            incarnation: req.incarnation,
            code: initialPlan.error.code,
            message: initialPlan.error.message,
          };
        }

        active = {
          incarnation: req.incarnation,
          loaded: res.loaded,
          currentState: initialPlan.state,
        };

        return {
          ok: true,
          kind: "loaded",
          incarnation: req.incarnation,
          digest: res.loaded.digest,
          plan: initialPlan,
          nextState: initialPlan.state,
        };
      }

      if (!active || active.incarnation !== req.incarnation) {
        return {
          ok: false,
          kind: "refused",
          incarnation: req.incarnation,
          code: "WORKER_STALE_INCARNATION",
          message: "No active cartridge for this incarnation",
        };
      }

      if (req.kind === "reset") {
        const resetPlan = active.loaded.planEvent(req.entryEvent, req.initialPayload, active.loaded.initialState);
        if (!resetPlan.ok) {
          return {
            ok: false,
            kind: "refused",
            incarnation: req.incarnation,
            code: resetPlan.error.code,
            message: resetPlan.error.message,
          };
        }
        active.currentState = resetPlan.state;
        return {
          ok: true,
          kind: "reset",
          incarnation: req.incarnation,
          digest: active.loaded.digest,
          plan: resetPlan,
          nextState: resetPlan.state,
        };
      }

      if (req.kind === "step") {
        const stateInput = req.state !== undefined ? req.state : active.currentState;
        const stepPlan = active.loaded.planEvent(req.event, req.payload, stateInput);
        if (!stepPlan.ok) {
          return {
            ok: false,
            kind: "refused",
            incarnation: req.incarnation,
            code: stepPlan.error.code,
            message: stepPlan.error.message,
          };
        }
        active.currentState = stepPlan.state;
        return {
          ok: true,
          kind: "stepped",
          incarnation: req.incarnation,
          digest: active.loaded.digest,
          plan: stepPlan,
          nextState: stepPlan.state,
        };
      }

      return {
        ok: false,
        kind: "error",
        incarnation: (req as { incarnation?: number }).incarnation ?? 0,
        code: "WORKER_UNKNOWN_KIND",
        message: "Unknown worker request kind",
      };
    } catch (e) {
      return {
        ok: false,
        kind: "error",
        incarnation: req.incarnation,
        code: "WORKER_EXCEPTION",
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }

  return Object.freeze({
    handle,
    hasActive: () => active !== null,
    activeIncarnation: () => active?.incarnation ?? null,
  });
}
