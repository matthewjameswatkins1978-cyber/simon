import { Context, Diagnostic, PlannedAction, ResourceMetrics, SimonValue } from "../core/types.js";

export type OracleKind =
  | "explicit_expected"
  | "independent_oracle"
  | "generated_probe"
  | "verified_property"
  | "exhaustive_domain";

export type TestStatus =
  | "passed"
  | "failed"
  | "invalid_spec"
  | "exhausted"
  | "cancelled"
  | "untested";

export type DeclarativeInvariant =
  | "no_error"
  | "true"
  | "false"
  | "non_negative_num"
  | "finite_num"
  | "non_empty_text"
  | "non_empty_list";

export interface StateTraceEntry {
  readonly stepIndex: number;
  readonly event: string;
  readonly ok: boolean;
  readonly state?: unknown;
  readonly actions?: readonly PlannedAction[];
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

export interface TestBudgets {
  readonly maxTests: number;
  readonly maxTrialsPerProperty: number;
  readonly maxShrinkSteps: number;
  readonly maxGeneratedNodes: number;
  readonly maxDiagnosticsPerReport: number;
  readonly maxRetainedResults: number;
  readonly maxExecutions: number;
  readonly maxReportBytes: number;
}

export const DEFAULT_TEST_BUDGETS: TestBudgets = Object.freeze({
  maxTests: 128,
  maxTrialsPerProperty: 100,
  maxShrinkSteps: 64,
  maxGeneratedNodes: 20_000,
  maxDiagnosticsPerReport: 50,
  maxRetainedResults: 256,
  maxExecutions: 5_000,
  maxReportBytes: 262_144,
});

export type ValueExpectation =
  | { readonly kind: "equals"; readonly value: unknown }
  | { readonly kind: "approx"; readonly value: number; readonly tolerance: number }
  | { readonly kind: "error"; readonly code: string }
  | { readonly kind: "diagnostic"; readonly code: string }
  | { readonly kind: "actions"; readonly actions: readonly { readonly capability: string; readonly args?: readonly unknown[] }[] }
  | { readonly kind: "predicate"; readonly description: string; readonly check: (actual: { readonly state: unknown; readonly actions: readonly PlannedAction[] }) => boolean | string };

export interface TestCaseSpec {
  readonly id: string;
  readonly name: string;
  readonly source?: string;
  readonly event?: string;
  readonly payload?: unknown;
  readonly state?: unknown;
  readonly expect: ValueExpectation;
  readonly oracleKind?: OracleKind;
  readonly tags?: readonly string[];
}

export type GeneratorSpec =
  | { readonly kind: "int"; readonly min: number; readonly max: number }
  | { readonly kind: "num"; readonly min: number; readonly max: number; readonly integer?: boolean }
  | { readonly kind: "bool" }
  | { readonly kind: "text"; readonly minLen?: number; readonly maxLen?: number; readonly alphabet?: string }
  | { readonly kind: "list"; readonly item: GeneratorSpec; readonly minLen?: number; readonly maxLen?: number }
  | { readonly kind: "record"; readonly fields: Readonly<Record<string, GeneratorSpec>> }
  | { readonly kind: "oneOf"; readonly values: readonly unknown[] }
  | { readonly kind: "variant"; readonly type: string; readonly cases: readonly { readonly tag: string; readonly fields?: Readonly<Record<string, GeneratorSpec>> }[] }
  | { readonly kind: "rational"; readonly maxDen?: number; readonly positive?: boolean };

export interface PropertyTestSpec {
  readonly id: string;
  readonly name: string;
  readonly source?: string;
  readonly event?: string;
  readonly state?: unknown;
  readonly generator: GeneratorSpec;
  readonly trials?: number;
  readonly exhaustive?: boolean;
  readonly invariant:
    | string
    | ((input: SimonValue, outcome: { readonly ok: boolean; readonly state?: unknown; readonly actions?: readonly PlannedAction[]; readonly errorCode?: string }) => boolean | string);
  readonly invariantDescription?: string;
}

export interface StateMachineStep {
  readonly event: string;
  readonly payload: unknown;
  readonly expect?: ValueExpectation;
}

export interface StateMachineTestSpec {
  readonly id: string;
  readonly name: string;
  readonly source?: string;
  readonly initialState: unknown;
  readonly steps: readonly StateMachineStep[];
  readonly invariant?: (state: unknown, stepIndex: number, actions: readonly PlannedAction[]) => boolean | string;
  readonly invariantDescription?: string;
  readonly verifyDeterministicReplay?: boolean;
}

export interface TestSuiteSpec {
  readonly name: string;
  readonly source?: string;
  readonly context: Context;
  readonly seed?: number;
  readonly budgets?: Partial<TestBudgets>;
  readonly cases?: readonly TestCaseSpec[];
  readonly properties?: readonly PropertyTestSpec[];
  readonly stateMachines?: readonly StateMachineTestSpec[];
}

export interface TestCaseReport {
  readonly id: string;
  readonly name: string;
  readonly kind: "case" | "property" | "state_machine";
  readonly status: TestStatus;
  readonly oracleKind: OracleKind;
  readonly revision: string;
  readonly what: string;
  readonly why: string;
  readonly where?: { readonly line: number; readonly col: number; readonly start: number; readonly end: number; readonly moduleId?: string };
  readonly whatNext: readonly string[];
  readonly expected?: unknown;
  readonly actual?: unknown;
  readonly diagnosticCodes?: readonly string[];
  readonly diagnostics?: readonly Diagnostic[];
  readonly seed?: number;
  readonly attempts?: number;
  readonly exhaustiveComplete?: boolean;
  readonly originalCounterexample?: unknown;
  readonly reducedCounterexample?: unknown;
  readonly shrinkSteps?: number;
  readonly metrics?: ResourceMetrics;
  readonly stepTrace?: readonly StateTraceEntry[];
  readonly elapsedMs: number;
}

export interface TestSuiteReport {
  readonly suiteName: string;
  readonly seed: number;
  readonly status: TestStatus;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly invalidSpec: number;
  readonly exhausted: number;
  readonly cancelled: number;
  readonly untested: number;
  readonly omittedResults: number;
  readonly results: readonly TestCaseReport[];
  readonly untestedNotice: string;
  readonly elapsedMs: number;
}
