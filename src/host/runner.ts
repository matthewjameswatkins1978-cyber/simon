import {
  addBytes,
  ByteBudget,
  DataBoundaryError,
  isPlainObject,
  readOwnDataProperty,
  snapshotPlainValue,
  utf8ByteLength,
  validateScalarConstraint,
} from "../core/data.js";
import {
  CapabilityContract,
  CapabilityManifest,
  FORBIDDEN_KEYS,
  SimonValue,
} from "../core/types.js";

export interface HostGrants {
  readonly allowedCapabilities: ReadonlySet<string>;
  readonly allowedEffects?: ReadonlySet<string>;
  readonly maxActions: number;
  readonly maxPayloadBytes: number;
}

export type CapabilityExecutor = (args: readonly unknown[]) => unknown;

export interface RunOptions {
  readonly expectedGeneration?: number;
  readonly getCurrentGeneration?: () => number;
  readonly generationCheck?: "before_each_action" | "before_start";
}

export interface RunOutcome {
  readonly status: "ok" | "invalid_plan" | "denied" | "stale_event" | "failed" | "partial_failure";
  readonly executedCount: number;
  readonly totalActions: number;
  readonly failedIndex?: number;
  readonly unexecutedCount: number;
  readonly rolledBack: false;
  readonly results: readonly unknown[];
  readonly violations: readonly string[];
  readonly error?: string;
}

function isStale(options?: RunOptions): boolean {
  return (
    options?.expectedGeneration !== undefined &&
    options.getCurrentGeneration !== undefined &&
    options.getCurrentGeneration() !== options.expectedGeneration
  );
}

function validateAndSnapshotAction(
  action: unknown,
  index: number,
  manifest: CapabilityManifest,
  budget: ByteBudget
): { contract?: CapabilityContract; snapshotArgs?: readonly SimonValue[]; violation?: string; denied?: boolean } {
  if (!isPlainObject(action)) {
    return { violation: `action[${index}]: must be a plain object` };
  }
  for (const k of Object.keys(action)) {
    if (FORBIDDEN_KEYS.has(k)) {
      return { violation: `action[${index}]: forbidden key '${k}'` };
    }
  }

  let capRaw: unknown;
  let verRaw: unknown;
  let argsRaw: unknown;
  try {
    capRaw = readOwnDataProperty(action, "capability", `action[${index}]`);
    verRaw = readOwnDataProperty(action, "version", `action[${index}]`);
    argsRaw = readOwnDataProperty(action, "args", `action[${index}]`);
  } catch (e) {
    return { violation: e instanceof DataBoundaryError ? e.message : `action[${index}]: invalid properties` };
  }

  if (typeof capRaw !== "string" || typeof verRaw !== "string" || !Array.isArray(argsRaw)) {
    return { violation: `action[${index}]: missing capability, version, or args array` };
  }

  const contract = manifest.capabilities.get(capRaw);
  if (!contract) {
    return { violation: `action[${index}]: unknown capability '${capRaw}'` };
  }
  if (verRaw !== contract.version) {
    return { violation: `action[${index}]: version mismatch for '${capRaw}' (expected ${contract.version}, got ${verRaw})` };
  }
  if (argsRaw.length !== contract.parameters.length) {
    return { violation: `action[${index}]: arity mismatch for '${capRaw}' (expected ${contract.parameters.length}, got ${argsRaw.length})` };
  }

  try {
    // Incremental payload accounting (F01): charge action envelope + each arg during traversal
    addBytes(budget, utf8ByteLength(capRaw) + utf8ByteLength(verRaw) + 32, `action[${index}]`);
    const snapshotArgs: SimonValue[] = [];
    for (let i = 0; i < contract.parameters.length; i++) {
      const p = contract.parameters[i]!;
      const rawArg = readOwnDataProperty(argsRaw, String(i), `action[${index}].args`);
      const snap = snapshotPlainValue(
        rawArg,
        p.type,
        budget,
        `action[${index}].args[${i}](${p.name})`,
        { maxDepth: 32, freeze: true }
      );
      if (typeof snap === "number" || typeof snap === "string") {
        const cErr = validateScalarConstraint(p, snap, `action[${index}]`);
        if (cErr) return { violation: cErr.message };
      }
      snapshotArgs.push(snap);
    }
    return { contract, snapshotArgs: Object.freeze(snapshotArgs) };
  } catch (e) {
    if (e instanceof DataBoundaryError) {
      if (e.code === "PAYLOAD_TOO_LARGE") {
        return { violation: e.message, denied: true };
      }
      return { violation: e.message };
    }
    throw e;
  }
}

export function run(
  proposedPlan: unknown,
  manifest: CapabilityManifest,
  grants: HostGrants,
  executors: Readonly<Record<string, CapabilityExecutor>>,
  options?: RunOptions
): RunOutcome {
  if (isStale(options)) {
    return {
      status: "stale_event",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Event generation is stale; plan discarded before execution"],
    };
  }

  if (!isPlainObject(proposedPlan)) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Plan must be a plain non-null object"],
    };
  }

  let okVal: unknown;
  let actionsVal: unknown;
  try {
    for (const k of Object.keys(proposedPlan)) {
      if (FORBIDDEN_KEYS.has(k)) {
        throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}' in plan`);
      }
    }
    okVal = Object.prototype.hasOwnProperty.call(proposedPlan, "ok")
      ? readOwnDataProperty(proposedPlan, "ok", "plan")
      : true;
    actionsVal = readOwnDataProperty(proposedPlan, "actions", "plan");
  } catch (e) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: [e instanceof DataBoundaryError ? e.message : "Invalid plan envelope"],
    };
  }

  if (okVal === false || !Array.isArray(actionsVal)) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Plan is not a valid executable plan"],
    };
  }

  const totalActions = actionsVal.length;
  if (totalActions > grants.maxActions) {
    return {
      status: "denied",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: [`Action count ${totalActions} exceeds grant maxActions (${grants.maxActions})`],
    };
  }

  const budget: ByteBudget = { bytes: 2, maxBytes: grants.maxPayloadBytes, errorCode: "PAYLOAD_TOO_LARGE" };
  const invalidViolations: string[] = [];
  const grantViolations: string[] = [];
  const validated: { contract: CapabilityContract; args: readonly SimonValue[] }[] = [];

  for (let i = 0; i < totalActions; i++) {
    let rawAction: unknown;
    try {
      rawAction = readOwnDataProperty(actionsVal, String(i), "plan.actions");
    } catch (e) {
      invalidViolations.push(e instanceof DataBoundaryError ? e.message : `action[${i}]: invalid`);
      continue;
    }

    const res = validateAndSnapshotAction(rawAction, i, manifest, budget);
    if (res.violation || !res.contract || !res.snapshotArgs) {
      if (res.denied) {
        grantViolations.push(res.violation ?? `action[${i}]: payload limit exceeded`);
        break;
      }
      invalidViolations.push(res.violation ?? `action[${i}]: invalid`);
      continue;
    }

    const contract = res.contract;
    if (!grants.allowedCapabilities.has(contract.name)) {
      grantViolations.push(`action[${i}]: capability '${contract.name}' is not granted`);
    } else if (grants.allowedEffects && !grants.allowedEffects.has(contract.effect)) {
      grantViolations.push(`action[${i}]: effect '${contract.effect}' is not granted`);
    } else if (!Object.prototype.hasOwnProperty.call(executors, contract.name)) {
      invalidViolations.push(`action[${i}]: no host executor registered for '${contract.name}'`);
    } else {
      validated.push({ contract, args: res.snapshotArgs });
    }
  }

  if (invalidViolations.length > 0) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: invalidViolations,
    };
  }

  if (grantViolations.length > 0) {
    return {
      status: "denied",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: grantViolations,
    };
  }

  const checkPerAction = options?.generationCheck !== "before_start";
  const results: unknown[] = [];
  for (let i = 0; i < validated.length; i++) {
    if (checkPerAction && isStale(options)) {
      return {
        status: "stale_event",
        executedCount: i,
        totalActions,
        failedIndex: i > 0 ? i : undefined,
        unexecutedCount: totalActions - i,
        rolledBack: false,
        results,
        violations: [`Event generation became stale before action ${i}`],
      };
    }
    const { contract, args } = validated[i]!;
    try {
      results.push(executors[contract.name]!(args));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: i === 0 ? "failed" : "partial_failure",
        executedCount: i,
        totalActions,
        failedIndex: i,
        unexecutedCount: totalActions - i - 1,
        rolledBack: false,
        results,
        violations: [],
        error: msg,
      };
    }
  }

  return {
    status: "ok",
    executedCount: totalActions,
    totalActions,
    unexecutedCount: 0,
    rolledBack: false,
    results,
    violations: [],
  };
}

/**
 * Explicit serialized JSON boundary for cross-realm / untrusted plan strings (immune to JS Proxies).
 */
export function runJson(
  planJson: string,
  manifest: CapabilityManifest,
  grants: HostGrants,
  executors: Readonly<Record<string, CapabilityExecutor>>,
  options?: RunOptions
): RunOutcome {
  if (typeof planJson !== "string") {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Plan JSON must be a string"],
    };
  }
  const maxRawBytes = grants.maxPayloadBytes * 2 + 4096;
  if (utf8ByteLength(planJson) > maxRawBytes) {
    return {
      status: "denied",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: [`Serialized plan JSON exceeds maximum admitted byte budget (${maxRawBytes})`],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(planJson);
  } catch {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Malformed plan JSON"],
    };
  }
  return run(parsed, manifest, grants, executors, options);
}
