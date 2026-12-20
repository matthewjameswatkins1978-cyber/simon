import { FunctionSummary } from "../core/index.js";

export interface WaveTask<T = unknown> {
  readonly id: string;
  readonly dependencies: readonly string[];
  readonly summary?: Pick<FunctionSummary, "parallelEligible" | "pure" | "deterministic" | "constructsActions">;
  readonly payload?: T;
}

export interface ScheduledWave<T = unknown> {
  readonly waveIndex: number;
  readonly parallelizable: boolean;
  readonly tasks: readonly WaveTask<T>[];
}

export type WaveSchedulePlan<T = unknown> =
  | {
      readonly ok: true;
      readonly waves: readonly ScheduledWave<T>[];
      readonly canonicalOrder: readonly string[];
    }
  | {
      readonly ok: false;
      readonly code: "DUPLICATE_TASK_ID" | "MISSING_DEPENDENCY" | "CYCLIC_DEPENDENCY";
      readonly message: string;
    };

export type WaveTaskOutcome<R = unknown> =
  | { readonly ok: true; readonly value: R }
  | { readonly ok: false; readonly code: string; readonly message: string };

export type WaveMergeResult<R = unknown> =
  | { readonly ok: true; readonly orderedResults: ReadonlyMap<string, R> }
  | { readonly ok: false; readonly failedTaskId: string; readonly code: string; readonly message: string };

export function planDeterministicWaves<T>(tasks: readonly WaveTask<T>[]): WaveSchedulePlan<T> {
  const byId = new Map<string, WaveTask<T>>();
  for (const t of tasks) {
    if (byId.has(t.id)) {
      return { ok: false, code: "DUPLICATE_TASK_ID", message: `Duplicate task id '${t.id}'` };
    }
    byId.set(t.id, t);
  }

  for (const t of tasks) {
    for (const dep of t.dependencies) {
      if (!byId.has(dep)) {
        return {
          ok: false,
          code: "MISSING_DEPENDENCY",
          message: `Task '${t.id}' depends on missing task '${dep}'`,
        };
      }
    }
  }

  const state = new Map<string, "visiting" | "done">();
  const level = new Map<string, number>();

  const visit = (id: string): boolean => {
    const st = state.get(id);
    if (st === "done") return true;
    if (st === "visiting") return false;
    state.set(id, "visiting");
    const task = byId.get(id)!;
    let maxDepLevel = -1;
    for (const dep of task.dependencies) {
      if (!visit(dep)) return false;
      const dl = level.get(dep)!;
      if (dl > maxDepLevel) maxDepLevel = dl;
    }
    state.set(id, "done");
    level.set(id, maxDepLevel + 1);
    return true;
  };

  for (const t of tasks) {
    if (!visit(t.id)) {
      return {
        ok: false,
        code: "CYCLIC_DEPENDENCY",
        message: `Cyclic dependency detected involving task '${t.id}'`,
      };
    }
  }

  const maxLevel = Math.max(-1, ...level.values());
  const waves: ScheduledWave<T>[] = [];
  const canonicalOrder: string[] = [];

  for (let l = 0; l <= maxLevel; l++) {
    const waveTasks = tasks
      .filter((t) => level.get(t.id) === l)
      .slice()
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (waveTasks.length === 0) continue;

    const allParallelEligible = waveTasks.every((t) => t.summary?.parallelEligible !== false);
    if (allParallelEligible || waveTasks.length === 1) {
      waves.push(
        Object.freeze({
          waveIndex: waves.length,
          parallelizable: allParallelEligible && waveTasks.length > 1,
          tasks: Object.freeze(waveTasks),
        })
      );
      for (const wt of waveTasks) canonicalOrder.push(wt.id);
    } else {
      // Split non-parallelizable tasks into deterministic single-task sequential waves
      const parallelBatch: WaveTask<T>[] = [];
      for (const wt of waveTasks) {
        if (wt.summary?.parallelEligible === false) {
          if (parallelBatch.length > 0) {
            waves.push(
              Object.freeze({
                waveIndex: waves.length,
                parallelizable: parallelBatch.length > 1,
                tasks: Object.freeze(parallelBatch.splice(0, parallelBatch.length)),
              })
            );
          }
          waves.push(
            Object.freeze({
              waveIndex: waves.length,
              parallelizable: false,
              tasks: Object.freeze([wt]),
            })
          );
        } else {
          parallelBatch.push(wt);
        }
        canonicalOrder.push(wt.id);
      }
      if (parallelBatch.length > 0) {
        waves.push(
          Object.freeze({
            waveIndex: waves.length,
            parallelizable: parallelBatch.length > 1,
            tasks: Object.freeze(parallelBatch),
          })
        );
      }
    }
  }

  return {
    ok: true,
    waves: Object.freeze(waves),
    canonicalOrder: Object.freeze(canonicalOrder),
  };
}

export function mergeWaveResults<R>(
  wave: ScheduledWave,
  outcomes: ReadonlyMap<string, WaveTaskOutcome<R>>
): WaveMergeResult<R> {
  const orderedResults = new Map<string, R>();
  for (const task of wave.tasks) {
    const out = outcomes.get(task.id);
    if (!out) {
      return {
        ok: false,
        failedTaskId: task.id,
        code: "MISSING_TASK_OUTCOME",
        message: `Missing outcome for task '${task.id}' in wave ${wave.waveIndex}`,
      };
    }
    if (!out.ok) {
      return {
        ok: false,
        failedTaskId: task.id,
        code: out.code,
        message: out.message,
      };
    }
    orderedResults.set(task.id, out.value);
  }
  return { ok: true, orderedResults };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateShuffledWaveSchedule<T, R>(
  tasks: readonly WaveTask<T>[],
  executor: (task: WaveTask<T>, depResults: ReadonlyMap<string, R>) => WaveTaskOutcome<R>,
  seed: number
):
  | {
      readonly ok: true;
      readonly waves: readonly ScheduledWave<T>[];
      readonly canonicalResults: ReadonlyMap<string, R>;
      readonly executionOrder: readonly string[];
    }
  | {
      readonly ok: false;
      readonly failedTaskId?: string;
      readonly code: string;
      readonly message: string;
      readonly executionOrder: readonly string[];
    } {
  const schedule = planDeterministicWaves(tasks);
  if (!schedule.ok) {
    return {
      ok: false,
      code: schedule.code,
      message: schedule.message,
      executionOrder: [],
    };
  }

  const rng = mulberry32(seed);
  const allResults = new Map<string, R>();
  const executionOrder: string[] = [];

  for (const wave of schedule.waves) {
    const shuffled = wave.tasks.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[j]!;
      shuffled[j] = tmp;
    }

    const waveOutcomes = new Map<string, WaveTaskOutcome<R>>();
    for (const task of shuffled) {
      executionOrder.push(task.id);
      waveOutcomes.set(task.id, executor(task, allResults));
    }

    const merged = mergeWaveResults(wave, waveOutcomes);
    if (!merged.ok) {
      return {
        ok: false,
        failedTaskId: merged.failedTaskId,
        code: merged.code,
        message: merged.message,
        executionOrder,
      };
    }
    for (const [k, v] of merged.orderedResults) {
      allResults.set(k, v);
    }
  }

  return {
    ok: true,
    waves: schedule.waves,
    canonicalResults: allResults,
    executionOrder,
  };
}
