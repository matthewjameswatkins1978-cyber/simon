/**
 * Central opt-in registration and discovery wiring for the Simon Baby Collection.
 *
 * Browser + Node pure (zero node:*, eval, Function, or runtime dependencies).
 * Excluded from embedded/runtime/core-host default bundles.
 */

import { createDefaultEcosystem } from "../library/registry.js";
import { BABY_CONNECT_CONTRIBUTION } from "./connect/index.js";
import { BABY_GRAPHICS_CONTRIBUTION } from "./graphics/index.js";
import { BABY_MATHS_CONTRIBUTION } from "./maths/index.js";
import { registerBabyContributions, type IntegratedBabyRegistry } from "./registration.js";
import type { BabyFrameworkContribution } from "./shared/contracts.js";
import { BABY_SOUND_CONTRIBUTION } from "./sound/index.js";
export const ALL_BABY_CONTRIBUTIONS: readonly BabyFrameworkContribution[] = Object.freeze([
  BABY_MATHS_CONTRIBUTION,
  BABY_CONNECT_CONTRIBUTION,
  BABY_SOUND_CONTRIBUTION,
  BABY_GRAPHICS_CONTRIBUTION,
]);

export { registerBabyContributions };
export type { IntegratedBabyRegistry };
export function createIntegratedBabyEcosystem(
  contributions: readonly BabyFrameworkContribution[] = ALL_BABY_CONTRIBUTIONS
): IntegratedBabyRegistry {
  return registerBabyContributions(createDefaultEcosystem(), contributions);
}
