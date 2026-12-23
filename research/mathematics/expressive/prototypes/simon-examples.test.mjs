// Check the three readable SIMON examples against the unmodified kernel.
// Requires a built dist/ (npm run build). Run:
//   node --test research/mathematics/expressive/prototypes/simon-examples.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { check, plan } from "../../../../dist/src/core/index.js";
import { REFERENCE_MANIFEST } from "../../../../dist/src/host/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const examples = path.join(here, "..", "examples");
const ctx = { manifest: REFERENCE_MANIFEST };

test("three expressive SIMON examples check cleanly with no new syntax", () => {
  for (const name of ["gesture.simon", "memory.simon", "counterpoint_drift.simon"]) {
    const source = fs.readFileSync(path.join(examples, name), "utf8");
    const checked = check(source, ctx);
    assert.equal(checked.status, "valid", `${name}: ${JSON.stringify(checked.diagnostics)}`);
  }
});

test("gesture example realizes its impulse and interruption states through plan()", () => {
  const source = fs.readFileSync(path.join(examples, "gesture.simon"), "utf8");
  const checked = check(source, ctx);
  const atKick = plan(checked, "gesture", 30, null);
  assert.equal(atKick.ok, true);
  assert.equal(atKick.state, 0);
  const quarterCycle = plan(checked, "gesture", 30 + Math.round((Math.PI / 2) / 6.4 * 120), null);
  assert.ok(quarterCycle.ok && quarterCycle.state > 0.8);
  const stopped = plan(checked, "gesture", 60, null);
  assert.equal(stopped.ok, true);
  assert.equal(stopped.state, 0);
  const later = plan(checked, "gesture", 90, null);
  assert.equal(later.ok, true);
  assert.equal(later.state, 0);
});

test("memory example contracts an absent drive and accumulates a present one", () => {
  const source = fs.readFileSync(path.join(examples, "memory.simon"), "utf8");
  const checked = check(source, ctx);
  const idle = plan(checked, "memory", 0, 0.5);
  assert.ok(idle.ok);
  assert.ok(Math.abs(idle.state - 0.4875) < 1e-15);
  const mark = plan(checked, "memory", 0.65, 0);
  assert.ok(mark.ok);
  assert.equal(mark.state, 0.65);
  const decayed = plan(checked, "memory", 0, 0.65);
  assert.ok(decayed.ok && Math.abs(decayed.state - 0.63375) < 1e-15);
});

test("drift example clamps and updates deterministically", () => {
  const source = fs.readFileSync(path.join(examples, "counterpoint_drift.simon"), "utf8");
  const checked = check(source, ctx);
  const up = plan(checked, "drift", 1, 0);
  assert.ok(up.ok);
  assert.ok(Math.abs(up.state - 0.04) < 1e-15);
  const high = plan(checked, "drift", 1, 10);
  assert.ok(high.ok);
  assert.equal(high.state, 0.4);
  const low = plan(checked, "drift", 1, -10);
  assert.ok(low.ok);
  assert.equal(low.state, -0.4);
});
