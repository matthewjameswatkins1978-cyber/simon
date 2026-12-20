import { CapabilityManifest, Limits, PureLibrary } from "../core/types.js";
import { CapabilityExecutor, HostGrants } from "../host/runner.js";
import { SessionManager } from "../repl/session.js";
import { exportCartridge } from "./codec.js";
import { loadCartridge, LoadedCartridge } from "./loader.js";
import {
  CARTRIDGE_SCHEMA_VERSION,
  CartridgeAsset,
  CartridgeErrorCode,
  CartridgeLimits,
  CartridgeMetadata,
  CartridgePresentation,
  CartridgeResources,
  createCartridgeModule,
  SimonCartridge,
} from "./schema.js";

export interface LoadCartridgeIntoSessionOptions {
  readonly manifest: CapabilityManifest;
  readonly grants: HostGrants;
  readonly executors?: Readonly<Record<string, CapabilityExecutor>>;
  readonly libraries?: readonly PureLibrary[];
  readonly limits?: Partial<Limits>;
  readonly cartridgeLimits?: Partial<CartridgeLimits>;
  readonly sessionId?: string;
  readonly profile?: "reference" | "exhibit" | "pure" | "console";
  readonly withStdlib?: boolean;
}

export type LoadCartridgeIntoSessionResult =
  | {
      readonly ok: true;
      readonly sessionId: string;
      readonly revision: string;
      readonly loaded: LoadedCartridge;
    }
  | {
      readonly ok: false;
      readonly code: CartridgeErrorCode;
      readonly message: string;
    };

export function loadCartridgeIntoSession(
  manager: SessionManager,
  cartridgeOrJson: string | unknown,
  options: LoadCartridgeIntoSessionOptions
): LoadCartridgeIntoSessionResult {
  const loadedRes = loadCartridge(cartridgeOrJson, {
    manifest: options.manifest,
    grants: options.grants,
    executors: options.executors,
    libraries: options.libraries,
    limits: options.limits,
    cartridgeLimits: options.cartridgeLimits,
  });
  if (!loadedRes.ok) {
    return { ok: false, code: loadedRes.code, message: loadedRes.message };
  }
  const loaded = loadedRes.loaded;
  const c = loaded.cartridge;
  const reqId = `cartridge-open-${loaded.digest.slice(7, 19)}`;

  const openRes = manager.handle({
    requestId: reqId,
    ...(options.sessionId ? { sessionId: options.sessionId } : {}),
    operation: "open",
    arguments: {
      profile: options.profile ?? c.presentation.role ?? "console",
      withStdlib: options.withStdlib ?? true,
      moduleResolver: loaded.moduleResolver,
    },
  });
  if (openRes.status !== "ok") {
    return {
      ok: false,
      code: "SESSION_ERROR",
      message: openRes.error?.message ?? `Failed to open session (${openRes.status})`,
    };
  }

  const defRes = manager.handle({
    requestId: `${reqId}-def`,
    sessionId: openRes.sessionId,
    expectedRevision: openRes.revision,
    operation: "define",
    arguments: { source: c.source },
  });
  if (defRes.status !== "ok") {
    return {
      ok: false,
      code: "SESSION_ERROR",
      message: defRes.error?.message ?? defRes.diagnostics?.[0]?.message ?? `Failed to load cartridge source (${defRes.status})`,
    };
  }

  return {
    ok: true,
    sessionId: openRes.sessionId,
    revision: defRes.revision,
    loaded,
  };
}

export interface ExportSessionCartridgeOptions {
  readonly metadata: CartridgeMetadata;
  readonly presentation: CartridgePresentation;
  readonly capabilities: { readonly required: readonly string[]; readonly optional?: readonly string[] };
  readonly seed?: number;
  readonly initialState?: unknown;
  readonly assets?: Readonly<Record<string, CartridgeAsset>>;
  readonly resources?: CartridgeResources;
  readonly libraries?: readonly string[];
  readonly modules?: readonly { readonly moduleId: string; readonly version: string; readonly source: string }[];
  readonly cartridgeLimits?: Partial<CartridgeLimits>;
}

export function exportSessionToCartridge(
  manager: SessionManager,
  sessionId: string,
  options: ExportSessionCartridgeOptions
) {
  const exp = manager.handle({
    requestId: `cartridge-export-${sessionId}`,
    sessionId,
    operation: "export",
  });
  if (exp.status !== "ok" || typeof exp.exportedSource !== "string") {
    return {
      ok: false as const,
      code: "SESSION_ERROR" as const,
      message: exp.error?.message ?? `Failed to export session '${sessionId}'`,
      issues: [{ code: "SESSION_ERROR" as const, path: "$", message: "Session export failed" }],
    };
  }
  const cartridge: SimonCartridge = {
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: options.metadata,
    source: exp.exportedSource,
    modules: (options.modules ?? []).map((m) => createCartridgeModule(m.moduleId, m.version, m.source)),
    ...(options.libraries ? { libraries: options.libraries } : {}),
    capabilities: options.capabilities,
    presentation: options.presentation,
    ...(options.resources ? { resources: options.resources } : {}),
    seed: options.seed ?? 0,
    initialState: options.initialState ?? null,
    assets: options.assets ?? {},
  };
  return exportCartridge(cartridge, options.cartridgeLimits);
}
