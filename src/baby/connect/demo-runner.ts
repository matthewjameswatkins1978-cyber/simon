/**
 * Simon Baby Connect — integrated demonstration runner.
 *
 * Executes the Connect role of the Stage B audiovisual demonstration
 * (docs/baby/ARCHITECTURE.md §8) as one bounded, deterministic sequence:
 * explicit repair -> validation -> deterministic offline execution over the
 * shared window -> recording -> project save/reopen -> trace equality.
 *
 * Framework-agnostic by design: components, kernels and host kernels are passed
 * in as `PortSpec` contracts (no baby.maths / baby.sound / baby.graphics
 * internals are known here). Every refusal happens before any node executes.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { RatValue } from "../../core/rational.js";
import {
  DEFAULT_BABY_RESOURCE_LIMITS,
  type BabyResourceLimits,
  type AnalysisReport,
} from "../shared/index.js";
import { analysePatch } from "./analyse.js";
import { repairWires, validatePatchGraph } from "./graph.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "./execute.js";
import { recordExecution, verifyReplay, type ExecutionRecording } from "./record.js";
import {
  exportBabyProject,
  importBabyProject,
  runBabyProject,
  type BabyProjectState,
} from "./project.js";
import { frameCountForWindow } from "./time.js";
import type { OverflowPolicy } from "./queue.js";
import type {
  ComponentRegistry,
  PatchDiagnostic,
  PatchGraph,
} from "./types.js";
import type { SimonCartridge } from "../../cartridge/schema.js";

export interface ConnectDemoPlan {
  readonly title: string;
  readonly registry: ComponentRegistry;
  readonly graph: PatchGraph;
  readonly kernels: ReadonlyMap<string, NodeKernel>;
  readonly hostKernels?: ReadonlyMap<string, NodeKernel>;
  /** Host-owned grants decide; plan-supplied grants are requests only. */
  readonly grants?: readonly string[];
  /** Explicit adapter repairs applied before validation (batched repairWires). */
  readonly repairs?: readonly { readonly wireId: string; readonly adapterIds: readonly string[] }[];
  readonly externalInputs?: {
    readonly keys: readonly string[];
    readonly values: ReadonlyMap<string, readonly SignalValue[]>;
  };
  /** Half-open offline window on the patch timebase (e.g. 8 s = 4 bars at 120 bpm). */
  readonly window: { readonly durationSec: RatValue };
  readonly queue?: { readonly capacity?: number; readonly overflowPolicy?: OverflowPolicy };
  readonly limits?: BabyResourceLimits;
  readonly maxWorkUnits?: number;
  readonly signal?: AbortSignal;
}

export interface ConnectDemoSuccess {
  readonly ok: true;
  /** Half-open window framing: 8 s @ 24 fps = 192 frames [0..191]. */
  readonly frames: number;
  readonly steps: number;
  readonly analysis: AnalysisReport;
  readonly traceHash: string;
  readonly recording: ExecutionRecording | null;
  readonly project: { readonly state: BabyProjectState; readonly cartridge: SimonCartridge };
  /** Save/reopen through the accepted cartridge schema preserves exact execution. */
  readonly reloadTraceMatches: boolean;
  readonly replayVerified: boolean;
  readonly workUnits: number;
}

export interface ConnectDemoFailure {
  readonly ok: false;
  readonly code: "REPAIR_REFUSED" | "GRAPH_REFUSED" | "EXECUTION_REFUSED" | "PROJECT_REFUSED" | "REPLAY_MISMATCH";
  readonly message: string;
  readonly diagnostics?: readonly PatchDiagnostic[];
}

export type ConnectDemoResult = ConnectDemoSuccess | ConnectDemoFailure;

/**
 * Run the Connect side of the integrated demonstration. Deterministic and
 * seeded: identical plans produce identical trace hashes within a JS engine.
 * Denials (repair, validation, admission, grants, handles) happen before effects.
 */
export function runConnectDemo(plan: ConnectDemoPlan): ConnectDemoResult {
  const timebase = plan.graph.timebase;
  let frames: number;
  try {
    frames = frameCountForWindow(plan.window.durationSec, timebase);
  } catch (err) {
    return {
      ok: false,
      code: "GRAPH_REFUSED",
      message: `Invalid demo window: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  const steps = frames;
  const dtMs = 1000 / timebase.fps;

  // 1. Explicit structural repair (batched: multi-defect graphs refuse intermediates).
  let graph = plan.graph;
  if (plan.repairs && plan.repairs.length > 0) {
    const repaired = repairWires(graph, plan.repairs, plan.registry, {
      limits: plan.limits,
      grants: plan.grants,
      drivenInputs: new Set<string>(plan.externalInputs?.keys ?? []),
      signal: plan.signal,
    });
    if (!repaired.ok) {
      return {
        ok: false,
        code: "REPAIR_REFUSED",
        message: `Explicit adapter repair refused: ${repaired.diagnostics.map((d) => d.code).join(", ")}`,
        diagnostics: repaired.diagnostics,
      };
    }
    graph = repaired.graph;
  }

  // 2. Full validation before any execution.
  const validated = validatePatchGraph(graph, plan.registry, {
    limits: plan.limits,
    grants: plan.grants,
    drivenInputs: new Set<string>(plan.externalInputs?.keys ?? []),
    signal: plan.signal,
  });
  if (!validated.ok) {
    return {
      ok: false,
      code: "GRAPH_REFUSED",
      message: `Patch refused before execution: ${validated.diagnostics.map((d) => d.code).join(", ")}`,
      diagnostics: validated.diagnostics,
    };
  }

  // 3. Deterministic offline execution over the window (workload-derived admission).
  const request: ExecuteRequest = {
    graph,
    registry: plan.registry,
    kernels: plan.kernels,
    hostKernels: plan.hostKernels,
    grants: plan.grants,
    inputs: plan.externalInputs?.values,
    steps,
    dtMs,
    queue: plan.queue,
    limits: plan.limits,
    maxWorkUnits: plan.maxWorkUnits,
    signal: plan.signal,
  };
  const run = executePatch(request);
  if (!run.ok) {
    return {
      ok: false,
      code: "EXECUTION_REFUSED",
      message: `Execution refused: ${run.code} — ${run.message}`,
    };
  }

  // 4. Recording + replay verification (anti-ABA: identical request must reproduce).
  const recording = recordExecution(request, run);
  const replay = recording ? verifyReplay(recording, request) : { ok: false as const };
  const replayVerified = replay.ok === true;

  // 5. Save/reopen through the accepted cartridge schema, then rerun: trace equality.
  const exported = exportBabyProject({
    graph,
    registry: plan.registry,
    title: plan.title,
    render: { steps, dtMs },
    requestedCapabilities: plan.grants ?? [],
    externalInputs: plan.externalInputs ? [...plan.externalInputs.keys] : undefined,
  });
  if (!exported.ok) {
    return {
      ok: false,
      code: "PROJECT_REFUSED",
      message: `Project save refused: ${exported.code} — ${exported.message}`,
      diagnostics: exported.diagnostics,
    };
  }
  const loaded = importBabyProject(exported.cartridge.initialState, {
    registry: plan.registry,
    limits: plan.limits ?? DEFAULT_BABY_RESOURCE_LIMITS,
  });
  if (!loaded.ok) {
    return {
      ok: false,
      code: "PROJECT_REFUSED",
      message: `Project reload refused: ${loaded.code} — ${loaded.message}`,
      diagnostics: loaded.diagnostics,
    };
  }
  const rerun = runBabyProject(loaded, {
    registry: plan.registry,
    kernels: plan.kernels,
    hostKernels: plan.hostKernels,
    grants: plan.grants,
    inputs: plan.externalInputs?.values,
    steps,
    dtMs,
    queue: plan.queue,
    limits: plan.limits,
    maxWorkUnits: plan.maxWorkUnits,
    signal: plan.signal,
  });
  const reloadTraceMatches = rerun.ok && rerun.traceHash === run.traceHash;
  if (!reloadTraceMatches) {
    return {
      ok: false,
      code: "REPLAY_MISMATCH",
      message: `Save/reopen changed execution: original ${run.traceHash}, reloaded ${rerun.ok ? rerun.traceHash : rerun.code}`,
    };
  }

  return {
    ok: true,
    frames,
    steps,
    analysis: analysePatch(graph, plan.registry, { limits: plan.limits }),
    traceHash: run.traceHash,
    recording,
    project: { state: exported.state, cartridge: exported.cartridge },
    reloadTraceMatches,
    replayVerified,
    workUnits: run.workUnits,
  };
}
