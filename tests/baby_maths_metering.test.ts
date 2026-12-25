// SIMON-TERRABAT-MATHS-METER tests: evaluator resource accounting for the
// maths callable surface. TerraBat proved repeated wrapper calls could sail
// past plan-time budgets because impls ignored ctx: 100 maths.stats_quantile
// calls over a permuted 2000-element list reported fuel 2606 / alloc 2 under
// maxFuel 3000 while performing 100 copies and sorts (single call: 2012).
// Every wrapper now precharges the evaluator budget proportionally to
// validated input size, cell counts and iteration bounds. Evidence:
//   M1: TerraBat shape — repeated stats_quantile calls hit FUEL_EXHAUSTED
//       under a budget where one call succeeds, and the single call's
//       reported fuel now accounts for the sort;
//   M2: the same shape hits ALLOCATION_LIMIT;
//   M3: the valid default-budget examples plan unchanged;
//   M4: direct trusted TypeScript engine calls stay unmetered;
//   M5: impl-level precharge is proportional to input size and integrally safe;
//   M6: out-of-range arguments meter nothing and keep the engine's own refusal.
import test from "node:test";
import assert from "node:assert/strict";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { DEFAULT_LIMITS, type PureFnContext, type SimonValue } from "../src/core/types.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import {
  BABY_MATHS_LIBRARY,
  MATHS_CALLABLE_EXAMPLES,
  MATHS_FUNCTIONS,
} from "../src/baby/maths/callables.js";
import { DataBoundaryError } from "../src/core/data.js";
import { gamutMapOklch } from "../src/baby/maths/gamut.js";
import { quantile, summarize } from "../src/baby/maths/stats.js";
import { springTrajectory } from "../src/baby/maths/spring.js";

/** Deterministic permuted 2000-element sample (TerraBat's shape). */
const VALUES_2000 = Array.from({ length: 2000 }, (_, i) => ((i * 7919) % 2000) + 1);

function letsSource(lets: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= lets; i++) lines.push(`  let q${i} = maths.stats_quantile(e.values, 0.5)`);
  lines.push(`  { state: q${lets}, actions: [] }`);
  return `on go(e: { values: list<num> }) -> { state: num, actions: list<action> } {\n${lines.join("\n")}\n}`;
}

function planLets(lets: number, overrideLimits: Record<string, number>) {
  const checked = check(letsSource(lets), {
    manifest: REFERENCE_MANIFEST,
    libraries: [BABY_MATHS_LIBRARY],
  });
  assert.equal(checked.status, "valid", "metering probe source must type-check");
  return plan(checked, "go", { values: VALUES_2000 }, null, overrideLimits);
}

function countingCtx(): { ctx: PureFnContext; used: () => { fuel: number; alloc: number } } {
  let fuel = 0;
  let alloc = 0;
  const ctx: PureFnContext = {
    burnFuel: (amt = 1) => {
      assert.ok(Number.isInteger(amt) && amt >= 0, "fuel charge must be a non-negative integer");
      fuel += amt;
    },
    alloc: (cnt = 1) => {
      assert.ok(Number.isInteger(cnt) && cnt >= 0, "alloc charge must be a non-negative integer");
      alloc += cnt;
    },
    limits: DEFAULT_LIMITS,
  };
  return { ctx, used: () => ({ fuel, alloc }) };
}

function fnOf(name: string) {
  const fn = MATHS_FUNCTIONS.find((f) => f.name === name);
  assert.ok(fn, `missing ${name}`);
  return fn!;
}

test("M1: repeated stats_quantile calls hit FUEL_EXHAUSTED while one succeeds (TerraBat shape)", () => {
  const limits = { maxFuel: 40_000 };

  const single = planLets(1, limits);
  assert.equal(single.ok, true, `single call must succeed: ${JSON.stringify((single as { error?: unknown }).error ?? {})}`);

  // The reported fuel now accounts for the 2000-element sort (~26k), where
  // TerraBat measured 2012 for the same call before the fix.
  const metrics = (single as { metrics: { fuelUsed: number } }).metrics;
  assert.ok(metrics.fuelUsed > 25_000, `single call fuel should account the sort, got ${metrics.fuelUsed}`);

  const repeated = planLets(100, limits);
  assert.equal(repeated.ok, false, "100 repeated calls must exceed the budget");
  const err = (repeated as { error?: { code: string } }).error;
  assert.equal(err?.code, "FUEL_EXHAUSTED", "repeated calls must refuse with FUEL_EXHAUSTED");
});

test("M2: repeated stats_quantile calls hit ALLOCATION_LIMIT while one succeeds", () => {
  const limits = { maxAllocations: 4_000, maxFuel: 10_000_000 };

  const single = planLets(1, limits);
  assert.equal(single.ok, true, `single call must succeed: ${JSON.stringify((single as { error?: unknown }).error ?? {})}`);

  const repeated = planLets(100, limits);
  assert.equal(repeated.ok, false, "100 repeated calls must exceed the allocation budget");
  const err = (repeated as { error?: { code: string } }).error;
  assert.equal(err?.code, "ALLOCATION_LIMIT", "repeated calls must refuse with ALLOCATION_LIMIT");
});

test("M3: valid default-budget examples plan unchanged", () => {
  for (const ex of MATHS_CALLABLE_EXAMPLES) {
    const checked = check(ex.source, {
      manifest: REFERENCE_MANIFEST,
      libraries: [BABY_MATHS_LIBRARY],
    });
    assert.equal(checked.status, ex.expectedStatus, `${ex.title}: check status`);
    const planned = plan(checked, ex.event!, ex.payload ?? null, null);
    assert.equal(planned.ok, true, `${ex.title}: default-budget plan must succeed: ${JSON.stringify((planned as { error?: unknown }).error ?? {})}`);
  }
});

test("M4: direct trusted TypeScript engine calls stay unmetered", () => {
  // No ctx exists on these paths at all: the engines are pure trusted API.
  assert.equal(quantile([3, 1, 2], 0.5), 2);
  assert.equal(summarize([1, 2, 3]).count, 3);
  assert.equal(typeof gamutMapOklch({ L: 0.7, C: 0.4, h: 30 }).hex, "string");
  const spring = springTrajectory({
    from: 0,
    to: 1,
    velocity0: 0,
    smoothTime: 0.5,
    dt: 1 / 60,
    steps: 5,
    response: 1,
  });
  assert.equal(spring.xs.length, 6);
});

test("M5: impl precharge is proportional to input size and integrally safe", () => {
  const q = fnOf("maths.stats_quantile");
  const at = (n: number) => {
    const c = countingCtx();
    q.impl([Array.from({ length: n }, (_, i) => i + 1) as unknown as SimonValue, 0.5 as unknown as SimonValue], c.ctx);
    return c.used();
  };
  const f100 = at(100);
  const f2000 = at(2000);
  assert.ok(f2000.fuel / f100.fuel > 15, `fuel must scale superlinearly (sort), got ${f2000.fuel}/${f100.fuel}`);
  assert.ok(f2000.alloc >= 2000, `alloc must account the sorted copy, got ${f2000.alloc}`);

  const g = fnOf("maths.gamut_is_in_srgb");
  const c = countingCtx();
  g.impl([0.7 as unknown as SimonValue, 0.4 as unknown as SimonValue, 30 as unknown as SimonValue], c.ctx);
  assert.ok(c.used().fuel >= 1, "even constant work must meter at least one fuel");
});

test("M6: out-of-range arguments meter nothing and keep the engine's own refusal", () => {
  const s = fnOf("maths.stats_sample_uniform");
  const c = countingCtx();
  try {
    s.impl(
      [1 as unknown as SimonValue, 65_537 as unknown as SimonValue, 0 as unknown as SimonValue, 1 as unknown as SimonValue],
      c.ctx
    );
    assert.fail("oversized n must be refused");
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `unexpected error kind ${String(e)}`);
    assert.ok((e as unknown as { code: string }).code.length > 0, "refusal must carry a code");
  }
  assert.ok(c.used().fuel <= 16, `out-of-range input must not meter sample work, got ${c.used().fuel}`);
});
