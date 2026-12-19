/**
 * Simon Baby Connect — universal modulation evaluation.
 *
 * Deterministic, topologically ordered application of `ModulationRoute`s with
 * mandatory clamping and bounded 1-pole smoothing. Routes apply sequentially to
 * the running value in canonical order (target node topo index, target port, id).
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { compareTimedEvents } from "../shared/index.js";
import type { ModulationRoute } from "../shared/index.js";

export type PortKey = string; // "nodeId.port"

export interface ModulationState {
  /** Route id -> smoothed value (1-pole filter state). */
  readonly smoothing: ReadonlyMap<string, number>;
}

export interface ModulationInput {
  readonly routes: readonly ModulationRoute[];
  /** Base numeric values for modulatable target ports ("nodeId.port"). */
  readonly baseValues: ReadonlyMap<PortKey, number>;
  /** Source numeric values ("nodeId.port"); non-finite sources are refused. */
  readonly sourceValues: ReadonlyMap<PortKey, number>;
  /** Validated node topological order (node ids). */
  readonly order: readonly string[];
  /** Per-step time delta in ms for smoothing. */
  readonly dtMs: number;
  readonly smoothing?: ReadonlyMap<string, number>;
}

export type ModulationOutcome =
  | { readonly ok: true; readonly values: ReadonlyMap<PortKey, number>; readonly smoothing: ReadonlyMap<string, number> }
  | { readonly ok: false; readonly code: "NON_FINITE_SOURCE" | "MODULATION_SOURCE_MISSING"; readonly message: string; readonly routeId: string };

function clamp(x: number, min: number, max: number): number {
  return x < min ? min : x > max ? max : x;
}

function applyMode(mode: ModulationRoute["mode"], base: number, src: number, depth: number, outRange: { min: number; max: number }): number {
  const span = outRange.max - outRange.min;
  const mid = (outRange.max + outRange.min) / 2;
  switch (mode) {
    case "add":
      return base + depth * src;
    case "mul":
      return base * (1 + depth * src);
    case "replace":
      return depth * src;
    case "bipolar_scale":
      // Source in [-1, 1] positions within outRange scaled by depth; base ignored.
      return mid + depth * src * (span / 2);
  }
}

function smooth(route: ModulationRoute, prev: number, current: number, dtMs: number): number {
  const smoothingMs = route.smoothingMs ?? 0;
  if (!(smoothingMs > 0) || !(dtMs > 0)) return current;
  const alpha = 1 - Math.exp(-dtMs / smoothingMs);
  return prev + (current - prev) * clamp(alpha, 0, 1);
}

/**
 * Evaluate all modulation routes for one step. Deterministic: routes are sorted
 * by (target node topological index, target port, route id) and applied in order.
 */
export function evaluateModulationRoutes(input: ModulationInput): ModulationOutcome {
  const rank = new Map<string, number>(input.order.map((id, i) => [id, i]));
  const sorted = [...input.routes].sort((a, b) => {
    const ra = rank.get(a.target.nodeId) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b.target.nodeId) ?? Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    if (a.target.port !== b.target.port) return a.target.port < b.target.port ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const values = new Map<PortKey, number>(input.baseValues);
  const smoothing = new Map<string, number>(input.smoothing ?? []);

  for (const route of sorted) {
    const sourceKey = `${route.source.nodeId}.${route.source.port}`;
    const targetKey = `${route.target.nodeId}.${route.target.port}`;
    const src = input.sourceValues.get(sourceKey);
    if (src === undefined) {
      return {
        ok: false,
        code: "MODULATION_SOURCE_MISSING",
        message: `ModulationRoute '${route.id}' source '${sourceKey}' has no numeric value`,
        routeId: route.id,
      };
    }
    if (!Number.isFinite(src)) {
      return {
        ok: false,
        code: "NON_FINITE_SOURCE",
        message: `ModulationRoute '${route.id}' source '${sourceKey}' produced a non-finite value`,
        routeId: route.id,
      };
    }
    const base = values.get(targetKey);
    if (base === undefined || !Number.isFinite(base)) {
      return {
        ok: false,
        code: "MODULATION_SOURCE_MISSING",
        message: `ModulationRoute '${route.id}' target '${targetKey}' has no finite base value`,
        routeId: route.id,
      };
    }
    const raw = applyMode(route.mode, base, src, route.depth, route.outRange);
    const prev = smoothing.get(route.id) ?? raw;
    const smoothed = smooth(route, prev, raw, input.dtMs);
    smoothing.set(route.id, smoothed);
    values.set(targetKey, clamp(smoothed, route.outRange.min, route.outRange.max));
  }

  return { ok: true, values, smoothing };
}
