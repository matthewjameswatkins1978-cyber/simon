// SIMON-BABY-MATHS-001: shared failure codes surfaced by this framework
// (diagnose/explain channel). Lives in its own module so the callable layer
// (callables.ts) and the contribution assembly (index.ts) share one frozen
// vocabulary without a circular import. Single source of truth.
//
// Zero runtime dependencies. Browser + Node pure.

export const MATHS_FAILURE_CODES: readonly string[] = Object.freeze([
  "BAD_INPUT",
  "BAD_DIM",
  "NON_FINITE",
  "DOMAIN",
  "FUEL",
  "ALLOC",
  "SORT",
  "NOT_POWER_OF_TWO",
  "EMPTY",
  "RANGE",
  "BAD_COUNT",
  "BAD_SEED",
  "BAD_STATE",
  "BAD_DT",
  "BAD_WAVEFORM",
  "BAD_MODE",
  "BAD_WINDOW",
  "BAD_PATH",
  "BAD_BEAT",
  "EMPTY_PATH",
  "DEGENERATE_PATH",
  "BAD_TOLERANCE",
]);
