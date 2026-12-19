/**
 * baby.connect — bounded file connector prototype tests (deliverable #4).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { FileConnector, MemoryFileOperations } from "../src/baby/connect/file-connector.js";

test("file connector: requires host token to connect", async () => {
  const ops = new MemoryFileOperations();
  const c = new FileConnector(ops);
  const noToken = await c.connect({});
  assert.equal(noToken.connected, false);
  const ok = await c.connect({ token: "host-secret" });
  assert.equal(ok.connected, true);
});

test("file connector: write requires { path, content } payload", async () => {
  const ops = new MemoryFileOperations();
  const c = new FileConnector(ops, { allowedPaths: ["/sandbox"] });
  await c.connect({ token: "t" });
  const bad = await c.send({ kind: "file", direction: "outbound", payload: "just a string" });
  assert.equal(bad.ok, false);
  assert.ok(bad.error?.includes("path"));
});

test("file connector: allowlist enforced (no path traversal)", async () => {
  const ops = new MemoryFileOperations();
  const c = new FileConnector(ops, { allowedPaths: ["/sandbox"] });
  await c.connect({ token: "t" });
  // Allowed path works.
  const ok = await c.send({ kind: "file", direction: "outbound", payload: { path: "/sandbox/data.txt", content: "hello" } });
  assert.ok(ok.ok);
  // Path traversal refused.
  const traversal = await c.send({ kind: "file", direction: "outbound", payload: { path: "/sandbox/../etc/passwd", content: "x" } });
  assert.equal(traversal.ok, false);
  assert.ok(traversal.error?.includes("allowlist"));
  // Outside sandbox refused.
  const outside = await c.send({ kind: "file", direction: "outbound", payload: { path: "/etc/passwd", content: "x" } });
  assert.equal(outside.ok, false);
});

test("file connector: bounded file size", async () => {
  const ops = new MemoryFileOperations();
  const c = new FileConnector(ops, { allowedPaths: ["/"], maxFileBytes: 10 });
  await c.connect({ token: "t" });
  const big = await c.send({ kind: "file", direction: "outbound", payload: { path: "/big.txt", content: "x".repeat(100) } });
  assert.equal(big.ok, false);
  assert.ok(big.error?.includes("exceeds"));
});

test("file connector: readFile through host with bounds", async () => {
  const ops = new MemoryFileOperations();
  ops.seed("/sandbox/data.txt", "hello world");
  const c = new FileConnector(ops, { allowedPaths: ["/sandbox"] });
  await c.connect({ token: "t" });
  const result = await c.readFile("/sandbox/data.txt");
  assert.ok(result.ok);
  assert.equal(result.content, "hello world");
  // Not found.
  const missing = await c.readFile("/sandbox/missing.txt");
  assert.equal(missing.ok, false);
  // Not allowed.
  const denied = await c.readFile("/etc/passwd");
  assert.equal(denied.ok, false);
});

test("file connector: listFiles is bounded and allowlisted", async () => {
  const ops = new MemoryFileOperations();
  for (let i = 0; i < 200; i++) ops.seed(`/sandbox/f${i}.txt`, "x");
  const c = new FileConnector(ops, { allowedPaths: ["/sandbox"] });
  await c.connect({ token: "t" });
  const files = await c.listFiles("/sandbox", 5);
  assert.ok(files.length <= 5, "bounded by maxEntries");
  const outside = await c.listFiles("/etc");
  assert.equal(outside.length, 0);
});

test("file connector: status is inspectable", async () => {
  const ops = new MemoryFileOperations();
  const c = new FileConnector(ops, { allowedPaths: ["/"] });
  await c.connect({ token: "t" });
  await c.send({ kind: "file", direction: "outbound", payload: { path: "/a.txt", content: "data" } });
  ops.seed("/a.txt", "data");
  await c.readFile("/a.txt");
  const s = c.status();
  assert.equal(s.kind, "file");
  assert.equal(s.connected, true);
  assert.equal(s.authorized, true);
  assert.equal(s.messagesSent, 1);
  assert.equal(s.messagesReceived, 1);
});

test("file connector: disconnect is idempotent", async () => {
  const ops = new MemoryFileOperations();
  const c = new FileConnector(ops);
  await c.connect({ token: "t" });
  await c.disconnect();
  await c.disconnect();
  assert.equal(c.status().connected, false);
});
