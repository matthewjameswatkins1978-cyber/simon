/**
 * Simon Baby Sound — reusable DSP surface (SIMON-SOUND-REUSE-001).
 * Re-exports the audited effects library/rack, oscillator bank and granular
 * processor. All modules are pure TypeScript, browser + Node compatible,
 * zero runtime dependencies. See THIRD_PARTY_NOTICES.md.
 */
export * from "./baby-sound-effects.js";
export * from "./baby-sound-oscillators.js";
export * from "./baby-sound-granular.js";

export const DSP_REUSE_VERSION = "simon-sound-reuse-001";
