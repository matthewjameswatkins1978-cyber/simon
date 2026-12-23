/**
 * Simon Baby Connect — Live Instrument bounded error types.
 * Browser + Node pure.
 */

export class LiveContractError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = "LiveContractError";
    this.code = code;
  }
}

export class MidiAuthorizationError extends LiveContractError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = "MidiAuthorizationError";
  }
}

export class OscError extends LiveContractError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = "OscError";
  }
}

export class LightingSafetyError extends LiveContractError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = "LightingSafetyError";
  }
}
