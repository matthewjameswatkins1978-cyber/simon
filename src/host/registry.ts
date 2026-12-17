import {
  CapabilityContract,
  CapabilityManifest,
  containsTypeKind,
  FORBIDDEN_KEYS,
} from "../core/types.js";

const CANONICAL_CAP_NAME = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

export function createManifest(contracts: readonly CapabilityContract[]): CapabilityManifest {
  const map = new Map<string, CapabilityContract>();
  for (const c of contracts) {
    if (!CANONICAL_CAP_NAME.test(c.name)) {
      throw new Error(`Invalid capability name '${c.name}'; expected canonical 'namespace.verb'`);
    }
    if (map.has(c.name)) {
      throw new Error(`Duplicate capability '${c.name}' in manifest`);
    }
    for (const p of c.parameters) {
      if (FORBIDDEN_KEYS.has(p.name)) {
        throw new Error(`Forbidden parameter name '${p.name}' in capability '${c.name}'`);
      }
      if (containsTypeKind(p.type, "action")) {
        throw new Error(`Capability '${c.name}' parameter '${p.name}' cannot have action type`);
      }
    }
    map.set(c.name, c);
  }
  return { capabilities: map };
}
