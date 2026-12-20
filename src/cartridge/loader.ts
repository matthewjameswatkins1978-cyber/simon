import { check } from "../core/check_with_summary.js";
import { plan } from "../core/eval.js";
import { createMemoryModuleResolver } from "../core/modules.js";
import {
  CapabilityManifest,
  CheckedProgram,
  DEFAULT_LIMITS,
  Diagnostic,
  Limits,
  ModuleResolver,
  PlanResult,
  PureLibrary,
} from "../core/types.js";
import { CapabilityExecutor, HostGrants, run, RunOutcome } from "../host/runner.js";
import { importCartridge, validateCartridge } from "./codec.js";
import { CartridgeAsset, CartridgeErrorCode, CartridgeLimits, SimonCartridge } from "./schema.js";

export interface LoadCartridgeOptions {
  readonly manifest: CapabilityManifest;
  readonly grants: HostGrants;
  readonly executors?: Readonly<Record<string, CapabilityExecutor>>;
  readonly libraries?: readonly PureLibrary[];
  readonly limits?: Partial<Limits>;
  readonly cartridgeLimits?: Partial<CartridgeLimits>;
}

export interface LoadedCartridge {
  readonly cartridge: SimonCartridge;
  readonly digest: string;
  readonly checked: CheckedProgram;
  readonly effectiveLimits: Limits;
  readonly grantedCapabilities: ReadonlySet<string>;
  readonly seed: number;
  readonly initialState: unknown;
  readonly assets: Readonly<Record<string, CartridgeAsset>>;
  readonly moduleResolver: ModuleResolver;
  readonly planEvent: (event: string, payload?: unknown, state?: unknown) => PlanResult;
  readonly runEvent: (event: string, payload?: unknown, state?: unknown) => {
    readonly plan: PlanResult;
    readonly outcome?: RunOutcome;
  };
}

export type LoadCartridgeResult =
  | { readonly ok: true; readonly loaded: LoadedCartridge }
  | {
      readonly ok: false;
      readonly code: CartridgeErrorCode;
      readonly message: string;
      readonly diagnostics?: readonly Diagnostic[];
    };

function clampHostLimits(hostLimits: Limits, requested?: SimonCartridge["resources"]): Limits {
  if (!requested) return hostLimits;
  const clamp = (hostVal: number, reqVal?: number): number =>
    reqVal !== undefined && reqVal > 0 ? Math.min(hostVal, reqVal) : hostVal;
  return Object.freeze({
    ...hostLimits,
    maxFuel: clamp(hostLimits.maxFuel, requested.maxFuel),
    maxAllocations: clamp(hostLimits.maxAllocations, requested.maxAllocations),
    maxActions: clamp(hostLimits.maxActions, requested.maxActions),
    maxStateBytes: clamp(hostLimits.maxStateBytes, requested.maxStateBytes),
    maxActionPayloadBytes: clamp(hostLimits.maxActionPayloadBytes, requested.maxActionPayloadBytes),
    maxCallDepth: clamp(hostLimits.maxCallDepth, requested.maxCallDepth),
  });
}

function isCapabilityGranted(
  capName: string,
  manifest: CapabilityManifest,
  grants: HostGrants
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const contract = manifest.capabilities.get(capName);
  if (!contract) {
    return { ok: false, reason: `capability '${capName}' is not available on this host` };
  }
  if (!grants.allowedCapabilities.has(capName)) {
    return { ok: false, reason: `capability '${capName}' is not granted by host` };
  }
  if (grants.allowedEffects && !grants.allowedEffects.has(contract.effect)) {
    return { ok: false, reason: `effect '${contract.effect}' for capability '${capName}' is not granted by host` };
  }
  return { ok: true };
}

export function loadCartridge(
  cartridgeOrJson: string | unknown,
  options: LoadCartridgeOptions
): LoadCartridgeResult {
  const validated =
    typeof cartridgeOrJson === "string"
      ? importCartridge(cartridgeOrJson, options.cartridgeLimits)
      : validateCartridge(cartridgeOrJson, options.cartridgeLimits);
  if (!validated.ok) {
    return { ok: false, code: validated.code, message: validated.message };
  }
  const c = validated.cartridge;

  // Verify requested pure libraries are available
  const libs = options.libraries ?? [];
  const availableLibIds = new Set(libs.map((l) => l.id));
  for (const reqLib of c.libraries ?? []) {
    if (!availableLibIds.has(reqLib)) {
      return {
        ok: false,
        code: "MISSING_LIBRARY",
        message: `Cartridge requires pure library '${reqLib}', which is not loaded on this host`,
      };
    }
  }

  // Verify every required capability is both supported by host manifest and explicitly granted
  for (const reqCap of c.capabilities.required) {
    const g = isCapabilityGranted(reqCap, options.manifest, options.grants);
    if (!g.ok) {
      return {
        ok: false,
        code: "UNAUTHORIZED_CAPABILITY",
        message: `Unauthorized required capability '${reqCap}': ${g.reason}`,
      };
    }
  }

  const hostLimits: Limits = options.limits ? { ...DEFAULT_LIMITS, ...options.limits } : DEFAULT_LIMITS;
  const effectiveLimits = clampHostLimits(hostLimits, c.resources);

  const moduleResolver = createMemoryModuleResolver(
    c.modules.map((m) => ({
      moduleId: m.moduleId,
      version: m.version,
      source: m.source,
      expectedDigest: m.sourceDigest,
    }))
  );

  // Static check only: executes zero host effects
  const checked = check(c.source, {
    manifest: options.manifest,
    libraries: libs,
    moduleResolver,
    limits: effectiveLimits,
  });

  if (checked.status !== "valid") {
    const hasMissingMod = checked.diagnostics.some((d) => d.code === "MODULE_NOT_FOUND");
    const hasHashMismatch = checked.diagnostics.some((d) => d.code === "MODULE_HASH_MISMATCH");
    const code: CartridgeErrorCode = hasHashMismatch
      ? "MODULE_HASH_MISMATCH"
      : hasMissingMod
        ? "MISSING_DEPENDENCY"
        : "CHECK_FAILED";
    return {
      ok: false,
      code,
      message: checked.diagnostics[0]?.message ?? "Cartridge semantic check failed",
      diagnostics: checked.diagnostics,
    };
  }

  // Anti-authority-smuggling: program cannot use capabilities absent from cartridge declaration
  const declaredCaps = new Set<string>([
    ...c.capabilities.required,
    ...(c.capabilities.optional ?? []),
  ]);
  for (const used of checked.requiredCapabilities) {
    if (!declaredCaps.has(used.name)) {
      return {
        ok: false,
        code: "AUTHORITY_SMUGGLING",
        message: `Program uses undeclared capability '${used.name}'; declare it in cartridge.capabilities`,
      };
    }
    const g = isCapabilityGranted(used.name, options.manifest, options.grants);
    if (!g.ok) {
      return {
        ok: false,
        code: "UNAUTHORIZED_CAPABILITY",
        message: `Program uses ungranted capability '${used.name}': ${g.reason}`,
      };
    }
  }

  const grantedCapabilities = new Set<string>(
    [...declaredCaps].filter((cap) => isCapabilityGranted(cap, options.manifest, options.grants).ok)
  );

  const loaded: LoadedCartridge = Object.freeze({
    cartridge: c,
    digest: validated.digest,
    checked,
    effectiveLimits,
    grantedCapabilities,
    seed: c.seed,
    initialState: c.initialState,
    assets: c.assets,
    moduleResolver,
    planEvent: (event: string, payload: unknown = null, state: unknown = c.initialState) =>
      plan(checked, event, payload, state, effectiveLimits),
    runEvent: (event: string, payload: unknown = null, state: unknown = c.initialState) => {
      const p = plan(checked, event, payload, state, effectiveLimits);
      if (!p.ok || !options.executors) {
        return { plan: p };
      }
      const outcome = run(p, options.manifest, options.grants, options.executors);
      return { plan: p, outcome };
    },
  });

  return { ok: true, loaded };
}
