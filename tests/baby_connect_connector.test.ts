/**
 * baby.connect — external connector bounded fixture tests (Priority 3).
 *
 * Tests the connector interface contract with bounded fixtures. No live
 * external connections. Authority rules verified: no self-authorization,
 * host credentials required, bounded I/O, inspectable status.
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_CONNECTOR_LIMITS,
  FixtureConnector,
  type ConnectorKind,
} from "../src/baby/connect/connector.js";

const KINDS: ConnectorKind[] = ["mcp", "file", "midi", "osc", "http", "websocket", "process", "serial"];

test("fixture connector: requires host token to connect (no self-authorization)", async () => {
  for (const kind of KINDS) {
    const c = new FixtureConnector(kind);
    // Without token: not connected.
    const noToken = await c.connect({});
    assert.equal(noToken.connected, false, `${kind} must not connect without host token`);
    assert.equal(noToken.authorized, false);
    // With token: connected.
    const ok = await c.connect({ token: "host-secret" });
    assert.equal(ok.connected, true, `${kind} must connect with host token`);
    assert.equal(ok.authorized, true);
  }
});

test("fixture connector: send refuses when not connected", async () => {
  const c = new FixtureConnector("midi");
  const result = await c.send({ kind: "midi", direction: "outbound", payload: "note_on" });
  assert.equal(result.ok, false);
  assert.ok(result.error?.includes("not connected"));
});

test("fixture connector: bounded message size", async () => {
  const c = new FixtureConnector("http", { ...DEFAULT_CONNECTOR_LIMITS, maxMessageBytes: 10 });
  await c.connect({ token: "t" });
  const small = await c.send({ kind: "http", direction: "outbound", payload: "ok" });
  assert.ok(small.ok);
  const big = await c.send({ kind: "http", direction: "outbound", payload: "x".repeat(100) });
  assert.equal(big.ok, false);
  assert.ok(big.error?.includes("too large"));
});

test("fixture connector: bounded total bytes", async () => {
  const c = new FixtureConnector("file", { ...DEFAULT_CONNECTOR_LIMITS, maxTotalBytes: 50 });
  await c.connect({ token: "t" });
  // Each send of "hello" is ~7 bytes JSON. 50 / 7 = 7 sends max.
  let ok = 0;
  for (let i = 0; i < 20; i++) {
    const r = await c.send({ kind: "file", direction: "outbound", payload: "hello" });
    if (r.ok) ok++;
    else break;
  }
  assert.ok(ok < 20, "must hit byte budget");
  assert.ok(ok > 0, "some sends must succeed");
});

test("fixture connector: bounded receive batch", async () => {
  const c = new FixtureConnector("osc", { ...DEFAULT_CONNECTOR_LIMITS, maxMessagesPerStep: 3 });
  await c.connect({ token: "t" });
  for (let i = 0; i < 10; i++) c.inject({ kind: "osc", direction: "inbound", payload: `msg${i}` });
  const batch = await c.receive();
  assert.equal(batch.length, 3, "receive batch limited to maxMessagesPerStep");
  const batch2 = await c.receive();
  assert.equal(batch2.length, 3);
});

test("fixture connector: status is inspectable", async () => {
  const c = new FixtureConnector("mcp");
  await c.connect({ token: "t" });
  await c.send({ kind: "mcp", direction: "outbound", payload: "query" });
  c.inject({ kind: "mcp", direction: "inbound", payload: "response" });
  await c.receive();
  const s = c.status();
  assert.equal(s.kind, "mcp");
  assert.equal(s.connected, true);
  assert.equal(s.authorized, true);
  assert.equal(s.messagesSent, 1);
  assert.equal(s.messagesReceived, 1);
  assert.ok(s.bytesTransferred > 0);
  assert.deepEqual(s.errors, []);
});

test("fixture connector: disconnect is idempotent", async () => {
  const c = new FixtureConnector("websocket");
  await c.connect({ token: "t" });
  await c.disconnect();
  await c.disconnect();
  const s = c.status();
  assert.equal(s.connected, false);
});

test("connector limits: defaults are bounded", () => {
  assert.ok(DEFAULT_CONNECTOR_LIMITS.maxMessageBytes > 0);
  assert.ok(DEFAULT_CONNECTOR_LIMITS.maxMessagesPerStep > 0);
  assert.ok(DEFAULT_CONNECTOR_LIMITS.maxTotalBytes > 0);
  assert.ok(DEFAULT_CONNECTOR_LIMITS.timeoutMs > 0);
});
