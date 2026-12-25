/**
 * Simon Baby Connect — Live Instrument shared vocabulary.
 *
 * Maturity labels are explicit so capability claims never overreach what was
 * actually implemented, fixture-tested, or hardware-tested.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

export type Maturity =
  | "native-tested" // pure/native implementation covered by deterministic tests
  | "fixture" // exercised through bounded in-memory fixtures or simulations
  | "virtual" // clearly labelled software/virtual endpoint (no physical hardware)
  | "hardware-unverified" // real OS/hardware I/O path implemented but NOT hardware-tested here
  | "planned"; // documented investigation / deferred surface

export interface CapabilityRow {
  readonly area: string;
  readonly capability: string;
  readonly maturity: Maturity;
  readonly detail: string;
}

export interface Violation {
  readonly code: string;
  readonly message: string;
}

export type Result<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly code: string; readonly message: string };
