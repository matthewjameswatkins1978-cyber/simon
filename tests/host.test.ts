import assert from "node:assert/strict";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createCombinedReferenceHost, HostGrants, run } from "../src/host/index.js";

test("host rejects ungranted capability and ungranted effect before executing any action", () => {
  const host = createCombinedReferenceHost();
  const src = `
on draw() -> list<action> {
  [turtle.forward(10), music.tempo(120)]
}
`;
  const c = check(src, { manifest: host.manifest });
  assert.equal(c.status, "valid");
  const p = plan(c, "draw", null, null);
  assert.equal(p.ok, true);

  const restrictedGrants: HostGrants = {
    allowedCapabilities: new Set(["turtle.forward"]),
    allowedEffects: new Set(["graphics"]),
    maxActions: 100,
    maxPayloadBytes: 10_000,
  };
  const outcome = run(p, host.manifest, restrictedGrants, host.executors);
  assert.equal(outcome.status, "denied");
  assert.equal(outcome.executedCount, 0);
  assert.equal(outcome.rolledBack, false);
  // First action did NOT execute because validation runs over whole plan first
  assert.equal(host.turtle.segments.length, 0);
});

test("host reports partial_failure accurately without claiming rollback", () => {
  const host = createCombinedReferenceHost();
  const failingExecutors = {
    ...host.executors,
    "turtle.turn": () => {
      throw new Error("hardware servo jammed");
    },
  };
  const src = `
on draw() -> list<action> {
  [turtle.forward(25), turtle.turn(90), turtle.forward(25)]
}
`;
  const c = check(src, { manifest: host.manifest });
  const p = plan(c, "draw", null, null);
  assert.equal(p.ok, true);

  const outcome = run(p, host.manifest, host.grants, failingExecutors);
  assert.equal(outcome.status, "partial_failure");
  assert.equal(outcome.executedCount, 1);
  assert.equal(outcome.failedIndex, 1);
  assert.equal(outcome.unexecutedCount, 1);
  assert.equal(outcome.rolledBack, false);
  assert.equal(host.turtle.segments.length, 1);
  assert.match(outcome.error ?? "", /hardware servo jammed/);
});

test("host reports failed when first action fails", () => {
  const host = createCombinedReferenceHost();
  const failingExecutors = {
    ...host.executors,
    "turtle.forward": () => {
      throw new Error("boom");
    },
  };
  const c = check(`on draw() -> list<action> { [turtle.forward(10)] }`, { manifest: host.manifest });
  const p = plan(c, "draw", null, null);
  const outcome = run(p, host.manifest, host.grants, failingExecutors);
  assert.equal(outcome.status, "failed");
  assert.equal(outcome.executedCount, 0);
  assert.equal(outcome.failedIndex, 0);
  assert.equal(outcome.rolledBack, false);
});

test("host rejects stale event generation before execution", () => {
  const host = createCombinedReferenceHost();
  const c = check(`on draw() -> list<action> { [turtle.forward(10)] }`, { manifest: host.manifest });
  const p = plan(c, "draw", null, null);
  let currentGen = 5;
  const outcome = run(p, host.manifest, host.grants, host.executors, {
    expectedGeneration: 4,
    getCurrentGeneration: () => currentGen,
  });
  assert.equal(outcome.status, "stale_event");
  assert.equal(outcome.executedCount, 0);
  assert.equal(host.turtle.segments.length, 0);
});
