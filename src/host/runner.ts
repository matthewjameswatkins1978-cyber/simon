import {
  CapabilityContract,
  CapabilityManifest,
  FORBIDDEN_KEYS,
  isActionValue,
  isUnitValue,
  SimonType,
  typeToString,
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

function validatePlainValue(val: unknown, expected: SimonType, path: string, depth = 0): string | null {
  if (depth > 32) return `${path}: nesting depth exceeded`;
  if (typeof val === "function" || typeof val === "symbol") {
    return `${path}: executable or symbol value forbidden`;
  }
  if (isActionValue(val)) {
    return `${path}: nested action value forbidden`;
  }
  switch (expected.kind) {
    case "num":
      return typeof val === "number" && Number.isFinite(val) ? null : `${path}: expected finite num`;
    case "bool":
      return typeof val === "boolean" ? null : `${path}: expected bool`;
    case "text":
      return typeof val === "string" ? null : `${path}: expected text`;
    case "unit":
      return val === null || isUnitValue(val) ? null : `${path}: expected unit (null)`;
    case "list": {
      if (!Array.isArray(val)) return `${path}: expected list`;
      for (let i = 0; i < val.length; i++) {
        const err = validatePlainValue(val[i], expected.item, `${path}[${i}]`, depth + 1);
        if (err) return err;
      }
      return null;
    }
    case "record": {
      if (typeof val !== "object" || val === null || Array.isArray(val)) {
        return `${path}: expected record`;
      }
      const proto = Object.getPrototypeOf(val);
      if (proto !== Object.prototype && proto !== null) {
        return `${path}: non-plain object forbidden`;
      }
      const keys = Object.keys(val);
      for (const k of keys) {
        if (FORBIDDEN_KEYS.has(k)) return `${path}: forbidden key '${k}'`;
      }
      for (const [f, ft] of Object.entries(expected.fields)) {
        if (!Object.prototype.hasOwnProperty.call(val, f)) return `${path}: missing field '${f}'`;
        const err = validatePlainValue((val as Record<string, unknown>)[f], ft, `${path}.${f}`, depth + 1);
        if (err) return err;
      }
      if (keys.length !== Object.keys(expected.fields).length) {
        return `${path}: unexpected extra fields`;
      }
      return null;
    }
    default:
      return `${path}: unsupported parameter type '${typeToString(expected)}'`;
  }
}

function validateActionAgainstContract(
  action: unknown,
  index: number,
  manifest: CapabilityManifest
): { contract?: CapabilityContract; violation?: string } {
  if (typeof action !== "object" || action === null || Array.isArray(action)) {
    return { violation: `action[${index}]: must be an object` };
  }
  const a = action as Record<string, unknown>;
  if (typeof a.capability !== "string" || typeof a.version !== "string" || !Array.isArray(a.args)) {
    return { violation: `action[${index}]: missing capability, version, or args array` };
  }
  const contract = manifest.capabilities.get(a.capability);
  if (!contract) {
    return { violation: `action[${index}]: unknown capability '${a.capability}'` };
  }
  if (a.version !== contract.version) {
    return { violation: `action[${index}]: version mismatch for '${a.capability}' (expected ${contract.version}, got ${a.version})` };
  }
  if (a.args.length !== contract.parameters.length) {
    return { violation: `action[${index}]: arity mismatch for '${a.capability}' (expected ${contract.parameters.length}, got ${a.args.length})` };
  }
  for (let i = 0; i < contract.parameters.length; i++) {
    const p = contract.parameters[i]!;
    const arg = a.args[i];
    const typeErr = validatePlainValue(arg, p.type, `action[${index}].args[${i}](${p.name})`);
    if (typeErr) return { violation: typeErr };
    if (typeof arg === "number") {
      if (p.integer && !Number.isInteger(arg)) {
        return { violation: `action[${index}].${p.name}: expected integer, got ${arg}` };
      }
      if ((p.min !== undefined && arg < p.min) || (p.max !== undefined && arg > p.max)) {
        return { violation: `action[${index}].${p.name}: ${arg} outside [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]` };
      }
      if (p.enum && !p.enum.includes(arg)) {
        return { violation: `action[${index}].${p.name}: ${arg} not in enum` };
      }
    } else if (typeof arg === "string") {
      if (p.maxLength !== undefined && arg.length > p.maxLength) {
        return { violation: `action[${index}].${p.name}: length ${arg.length} > ${p.maxLength}` };
      }
      if (p.enum && !p.enum.includes(arg)) {
        return { violation: `action[${index}].${p.name}: '${arg}' not in enum` };
      }
    }
  }
  return { contract };
}

export function run(
  proposedPlan: unknown,
  manifest: CapabilityManifest,
  grants: HostGrants,
  executors: Readonly<Record<string, CapabilityExecutor>>,
  options?: RunOptions
): RunOutcome {
  if (
    options?.expectedGeneration !== undefined &&
    options.getCurrentGeneration &&
    options.getCurrentGeneration() !== options.expectedGeneration
  ) {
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

  if (typeof proposedPlan !== "object" || proposedPlan === null) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Plan must be a non-null object"],
    };
  }

  const p = proposedPlan as Record<string, unknown>;
  if (p.ok === false || !Array.isArray(p.actions)) {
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

  const actions = p.actions;
  const totalActions = actions.length;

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

  let payloadBytes = 0;
  try {
    payloadBytes = new TextEncoder().encode(JSON.stringify(actions)).byteLength;
  } catch {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: ["Actions payload is not JSON-serializable"],
    };
  }

  if (payloadBytes > grants.maxPayloadBytes) {
    return {
      status: "denied",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: [`Payload size ${payloadBytes} bytes exceeds grant maxPayloadBytes (${grants.maxPayloadBytes})`],
    };
  }

  const invalidViolations: string[] = [];
  const grantViolations: string[] = [];
  const validated: { contract: CapabilityContract; args: readonly unknown[] }[] = [];

  for (let i = 0; i < totalActions; i++) {
    const res = validateActionAgainstContract(actions[i], i, manifest);
    if (res.violation || !res.contract) {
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
      validated.push({ contract, args: (actions[i] as { args: readonly unknown[] }).args });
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

  const results: unknown[] = [];
  for (let i = 0; i < validated.length; i++) {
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
