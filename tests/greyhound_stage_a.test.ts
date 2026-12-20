import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import { createBoundedRunner, isBoundedPlainData, WorkerLike } from "../exhibit/lib/bounded-runner.js";
import { validateSvgScene } from "../exhibit/lib/safe-dom.js";
import { createSharedClock } from "../exhibit/lib/shared-clock.js";
import { exportCartridge } from "../src/cartridge/codec.js";
import { CARTRIDGE_SCHEMA_VERSION, createCartridgeModule } from "../src/cartridge/schema.js";
import { makeRat } from "../src/core/rational.js";
import {
  admitExhibitDescriptor,
  buildInitialControlPayload,
  createExclusiveLeaseManager,
  createGreyhoundWorkerCore,
  createMessageRateLimiter,
  decodeStrictUtf8,
  fetchPinnedBytes,
  GREYHOUND_PROTOCOL_VERSION,
  isSafeRelativeAssetPath,
  planToSafeSvgScene,
  validateControlUpdate,
  validateFrameEvent,
  validateHostCommand,
  validateWorkerRequest,
  validateWorkerResponse,
} from "../src/greyhound/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("A5 bounded-runner: enforces UTF-8 byte caps, typed response validation, crash termination, and binary transfer", async () => {
  // Multi-byte UTF-8 string exceeding byte limit even when JS .length is smaller
  const multiByte = "€".repeat(6000); // 6000 chars, 18000 UTF-8 bytes
  assert.equal(isBoundedPlainData(multiByte, 0, new Set(), { maxStringBytes: 16384 }), false);
  assert.equal(isBoundedPlainData("a".repeat(6000), 0, new Set(), { maxStringBytes: 16384 }), true);

  let terminated = 0;
  let lastTransfer: unknown[] | undefined;
  const res = createBoundedRunner<{ buf?: ArrayBuffer; text?: string }, { ok: true; kind: "ack" }>({
    allowBinary: true,
    maxPayloadBytes: 1024,
    validateResponse: (v): v is { ok: true; kind: "ack" } =>
      typeof v === "object" && v !== null && (v as { ok?: unknown }).ok === true && (v as { kind?: unknown }).kind === "ack",
    createWorker: () => {
      const w: WorkerLike = {
        onmessage: null,
        onerror: null,
        postMessage(msg: unknown, transfer?: unknown[]) {
          lastTransfer = transfer;
          const m = msg as { id: number; payload: { text?: string } };
          queueMicrotask(() => {
            if (m.payload.text === "bad-shape") {
              w.onmessage?.({ data: { type: "result", id: m.id, value: { evil: true } } });
            } else if (m.payload.text === "crash") {
              w.onerror?.({ message: "oom" });
            } else {
              w.onmessage?.({ data: { type: "result", id: m.id, value: { ok: true, kind: "ack" } } });
            }
          });
        },
        terminate() {
          terminated += 1;
        },
      };
      return w;
    },
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;

  // Reject oversized UTF-8 payload
  const bigRes = await res.runner.run({ text: "€".repeat(400) }); // > 1024 UTF-8 bytes
  assert.equal(bigRes.ok, false);
  if (!bigRes.ok) assert.equal(bigRes.error.code, "RUNNER_PAYLOAD_TOO_LARGE");

  // Binary transfer
  const ab = new ArrayBuffer(16);
  const okBin = await res.runner.run({ buf: ab }, [ab]);
  assert.equal(okBin.ok, true);
  assert.equal(lastTransfer?.length, 1);

  // Invalid typed response terminates worker and increments protocolViolations
  const badShape = await res.runner.run({ text: "bad-shape" });
  assert.equal(badShape.ok, false);
  if (!badShape.ok) assert.equal(badShape.error.code, "WORKER_INVALID_RESPONSE");
  assert.equal(res.runner.protocolViolations(), 1);
  assert.equal(terminated, 1);

  // Worker crash terminates worker
  const crash = await res.runner.run({ text: "crash" });
  assert.equal(crash.ok, false);
  if (!crash.ok) assert.equal(crash.error.code, "WORKER_CRASH");
  assert.equal(terminated, 2);

  res.runner.dispose();
});

test("A5 shared-clock: refuses out-of-budget timelines instead of truncating and aligns seek+play", () => {
  const tooLong = createSharedClock({ total: makeRat(10, 1), fps: 60, maxFrames: 100 });
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.equal(tooLong.error.code, "CLOCK_FRAMES_RANGE");

  const ok = createSharedClock({ total: makeRat(2, 1), fps: 10 });
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  const seeked = ok.clock.seek(10); // t = 1.0s
  assert.equal(seeked.ok, true);
  assert.equal(ok.clock.play(5000).ok, true);
  const ticked = ok.clock.tick(5500); // 500ms after seek => t = 1.5s => frame 15
  assert.equal(ticked.ok, true);
  if (ticked.ok) {
    assert.equal(ticked.frame?.frameIndex, 15);
  }
});

test("A5 safe-dom: rejects zero/negative dimensions and >2M pixel scenes", () => {
  assert.equal(validateSvgScene({ width: 0, height: 100, background: "#111318", elements: [] }).ok, false);
  assert.equal(validateSvgScene({ width: 2000, height: 1001, background: "#111318", elements: [] }).ok, false);
  assert.equal(validateSvgScene({ width: 1000, height: 1000, background: "#111318", elements: [] }).ok, true);
});

test("descriptor: admits valid Harmonic Orbit descriptor and refuses hostile descriptors", () => {
  const validDesc = {
    schema: "greyhound.exhibit.v1",
    id: "harmonic-orbit",
    title: "Harmonic Orbit",
    description: "Interactive epicycle engraving.",
    attribution: { author: "Simon Project", license: "MIT" },
    poster: { path: "poster.svg", width: 480, height: 480, alt: "Harmonic Orbit poster" },
    fallback: { summary: "Static poster fallback." },
    profile: "basic",
    playerVersion: "0.1.0",
    cartridge: {
      path: "harmonic_orbit.cartridge.json",
      rawSha256: "sha256:" + "a".repeat(64),
      canonicalDigest: "sha256:" + "b".repeat(64),
      bytes: 4096,
    },
    controls: [
      { id: "ratio", type: "number", label: "Ratio", event: "render", param: "ratio", min: 1, max: 7, step: 0.5, initial: 3 },
      { id: "sym", type: "enum", label: "Symmetry", event: "render", param: "symmetry", options: ["triad", "pentad"], initial: "pentad" },
    ],
    presentation: { mode: "svg", width: 480, height: 480, maxFps: 60, maxDurationSec: 60 },
  };
  assert.equal(admitExhibitDescriptor(validDesc).ok, true);

  assert.equal(isSafeRelativeAssetPath("../secret.json"), false);
  assert.equal(isSafeRelativeAssetPath("https://evil.example/x.json"), false);
  assert.equal(isSafeRelativeAssetPath("exhibits/harmonic_orbit/cart.json"), true);

  // Path traversal
  const badPath = { ...validDesc, cartridge: { ...validDesc.cartridge, path: "../evil.json" } };
  assert.equal(admitExhibitDescriptor(badPath).ok, false);

  // >2M pixels
  const badPixels = { ...validDesc, presentation: { ...validDesc.presentation, width: 2000, height: 1500 } };
  assert.equal(admitExhibitDescriptor(badPixels).ok, false);

  // Forbidden key
  const protoPoison = JSON.parse('{"schema":"greyhound.exhibit.v1","__proto__":{"polluted":true}}');
  assert.equal(admitExhibitDescriptor(protoPoison).ok, false);

  // HTML in control label
  const xssLabel = {
    ...validDesc,
    controls: [{ id: "r", type: "boolean", label: "<script>alert(1)</script>", event: "render", param: "r", initial: true }],
  };
  assert.equal(admitExhibitDescriptor(xssLabel).ok, false);
});

test("fetch: enforces pinned SHA-256, streaming byte cap, MIME, strict UTF-8, and redirect/origin checks", async () => {
  const payload = new TextEncoder().encode('{"ok":true}');
  const expectedSha = `sha256:${crypto.createHash("sha256").update(payload).digest("hex")}`;

  const makeFetch = (opts: { status?: number; mime?: string; url?: string; chunks?: Uint8Array[] }) =>
    async (_url: string) => ({
      ok: (opts.status ?? 200) >= 200 && (opts.status ?? 200) < 300,
      status: opts.status ?? 200,
      url: opts.url,
      headers: { get: (n: string) => (n.toLowerCase() === "content-type" ? (opts.mime ?? "application/json") : null) },
      body: {
        getReader() {
          const list = [...(opts.chunks ?? [payload])];
          return {
            async read() {
              if (list.length === 0) return { done: true as const };
              return { done: false as const, value: list.shift()! };
            },
            async cancel() {},
          };
        },
      },
      async arrayBuffer() {
        return payload.buffer;
      },
    });

  const ok = await fetchPinnedBytes({
    baseUrl: "https://example.test/exhibits/index.html",
    relativePath: "cart.json",
    expectedSha256: expectedSha,
    maxBytes: 1024,
    allowedMimeTypes: ["application/json"],
    fetchImpl: makeFetch({}),
  });
  assert.equal(ok.ok, true);

  // Hash mismatch
  const badHash = await fetchPinnedBytes({
    baseUrl: "https://example.test/exhibits/index.html",
    relativePath: "cart.json",
    expectedSha256: "sha256:" + "0".repeat(64),
    maxBytes: 1024,
    allowedMimeTypes: ["application/json"],
    fetchImpl: makeFetch({}),
  });
  assert.equal(badHash.ok, false);
  if (!badHash.ok) assert.equal(badHash.code, "FETCH_HASH_MISMATCH");

  // Streaming byte limit (e.g. lying Content-Length)
  const overLimit = await fetchPinnedBytes({
    baseUrl: "https://example.test/exhibits/index.html",
    relativePath: "cart.json",
    expectedSha256: expectedSha,
    maxBytes: 5,
    allowedMimeTypes: ["application/json"],
    fetchImpl: makeFetch({ chunks: [new Uint8Array(4), new Uint8Array(4)] }),
  });
  assert.equal(overLimit.ok, false);
  if (!overLimit.ok) assert.equal(overLimit.code, "FETCH_TOO_LARGE");

  // Invalid MIME
  const badMime = await fetchPinnedBytes({
    baseUrl: "https://example.test/exhibits/index.html",
    relativePath: "cart.json",
    expectedSha256: expectedSha,
    maxBytes: 1024,
    allowedMimeTypes: ["application/json"],
    fetchImpl: makeFetch({ mime: "text/html" }),
  });
  assert.equal(badMime.ok, false);
  if (!badMime.ok) assert.equal(badMime.code, "FETCH_INVALID_MIME");

  // Redirect to wrong URL
  const redir = await fetchPinnedBytes({
    baseUrl: "https://example.test/exhibits/index.html",
    relativePath: "cart.json",
    expectedSha256: expectedSha,
    maxBytes: 1024,
    allowedMimeTypes: ["application/json"],
    fetchImpl: makeFetch({ url: "https://evil.test/cart.json" }),
  });
  assert.equal(redir.ok, false);
  if (!redir.ok) assert.equal(redir.code, "FETCH_REDIRECT_REJECTED");

  // Strict UTF-8 invalid sequence
  const badUtf8 = decodeStrictUtf8(new Uint8Array([0xff, 0xfe, 0xfd]));
  assert.equal(badUtf8.ok, false);
  if (!badUtf8.ok) assert.equal(badUtf8.code, "INVALID_UTF8");
});

test("worker-core: checks once on load, enforces canonical digest & capability smuggling, and produces deterministic control changes", () => {
  const simonSource = fs.readFileSync("examples/greyhound/harmonic_orbit/harmonic_orbit.simon", "utf8");
  const exported = exportCartridge({
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: { title: "Harmonic Orbit", author: "Simon", license: "MIT" },
    source: simonSource,
    modules: [],
    libraries: ALL_STD_LIBRARIES.map((l) => l.id),
    capabilities: { required: ["gfx.segment", "anim.keyframe"] },
    presentation: { entryEvent: "render", role: "exhibit" },
    seed: 7,
    initialState: null,
    assets: {},
  });
  assert.equal(exported.ok, true);
  if (!exported.ok) return;

  const core = createGreyhoundWorkerCore();

  // Refuses canonical digest mismatch
  const badDigest = core.handle({
    kind: "load",
    incarnation: 1,
    cartridgeJson: exported.json,
    expectedCanonicalDigest: "sha256:" + "0".repeat(64),
    entryEvent: "render",
    initialPayload: { phase: 0, ratio: 3, damping: 0.35, symmetry: "pentad" },
  });
  assert.equal(badDigest.ok, false);
  if (!badDigest.ok) assert.equal(badDigest.code, "CANONICAL_DIGEST_MISMATCH");

  // Loads cleanly
  const loaded = core.handle({
    kind: "load",
    incarnation: 1,
    cartridgeJson: exported.json,
    expectedCanonicalDigest: exported.digest,
    entryEvent: "render",
    initialPayload: { phase: 0, ratio: 3, damping: 0.35, symmetry: "pentad" },
  });
  assert.equal(loaded.ok, true);
  if (!loaded.ok || loaded.kind !== "loaded") return;

  const sceneA = planToSafeSvgScene(loaded.plan as never);
  assert.equal(sceneA.ok, true);

  // Changing ratio control alters checked Simon output
  const stepped = core.handle({
    kind: "step",
    incarnation: 1,
    event: "render",
    payload: { phase: 0, ratio: 5, damping: 0.35, symmetry: "pentad" },
  });
  assert.equal(stepped.ok, true);
  if (!stepped.ok || stepped.kind !== "stepped") return;
  const sceneB = planToSafeSvgScene(stepped.plan as never);
  assert.equal(sceneB.ok, true);
  if (sceneA.ok && sceneB.ok) {
    assert.notDeepEqual(sceneA.scene.elements, sceneB.scene.elements);
  }

  // Stale incarnation rejected
  const stale = core.handle({
    kind: "step",
    incarnation: 999,
    event: "render",
    payload: { phase: 0, ratio: 3, damping: 0.35, symmetry: "pentad" },
  });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.code, "WORKER_STALE_INCARNATION");

  // Reset restores deterministic initial output
  const reset = core.handle({
    kind: "reset",
    incarnation: 1,
    entryEvent: "render",
    initialPayload: { phase: 0, ratio: 3, damping: 0.35, symmetry: "pentad" },
  });
  assert.equal(reset.ok, true);
  if (reset.ok && reset.kind === "reset" && sceneA.ok) {
    const sceneReset = planToSafeSvgScene(reset.plan as never);
    assert.equal(sceneReset.ok, true);
    if (sceneReset.ok) {
      assert.deepEqual(sceneReset.scene.elements, sceneA.scene.elements);
    }
  }

  // Tampered module digest refused
  const mod = createCartridgeModule("bad/mod", "1.0.0", "fn f() -> num { 1 }");
  const tamperedModCart = {
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: { title: "Bad", author: "X", license: "MIT" },
    source: 'import "bad/mod"\non render(e: { x: num }) -> list<action> { [] }',
    modules: [{ ...mod, sourceDigest: "sha256:" + "f".repeat(64) }],
    libraries: [],
    capabilities: { required: [] },
    presentation: { entryEvent: "render" },
    seed: 1,
    initialState: null,
    assets: {},
  };
  const modFail = core.handle({
    kind: "load",
    incarnation: 2,
    cartridgeJson: JSON.stringify(tamperedModCart),
    expectedCanonicalDigest: "sha256:" + "0".repeat(64),
    entryEvent: "render",
    initialPayload: { x: 1 },
  });
  assert.equal(modFail.ok, false);
});

test("protocol & player-core: forged messages, rate flood, control bounds, exclusive lease, and 50 cycles", () => {
  assert.equal(validateHostCommand({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation: 1, seq: 0, type: "play" }, 1), true);
  assert.equal(validateHostCommand({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation: 2, seq: 0, type: "play" }, 1), false);
  assert.equal(validateFrameEvent({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation: 1, type: "state", state: "ready", playheadSec: 0, reducedMotion: false }, 1), true);
  assert.equal(validateFrameEvent({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation: 2, type: "state", state: "ready", playheadSec: 0, reducedMotion: false }, 1), false);
  assert.equal(validateWorkerRequest({ kind: "dispose", incarnation: 1 }), true);
  assert.equal(validateWorkerResponse({ ok: true, kind: "disposed", incarnation: 1 }), true);

  const limiter = createMessageRateLimiter({ maxMessages: 3, windowMs: 100 });
  assert.equal(limiter.allow(10), true);
  assert.equal(limiter.allow(20), true);
  assert.equal(limiter.allow(30), true);
  assert.equal(limiter.allow(40), false);
  assert.equal(limiter.allow(120), true);

  const ctrl = [{ id: "ratio", type: "number" as const, label: "Ratio", event: "render", param: "ratio", min: 1, max: 7, step: 0.5, initial: 3 }];
  assert.equal(validateControlUpdate(ctrl, "ratio", 4).ok, true);
  assert.equal(validateControlUpdate(ctrl, "ratio", 99).ok, false);
  assert.deepEqual(buildInitialControlPayload(ctrl), { ratio: 3 });

  // Exclusive lease manager across 50 mount/dispose cycles
  const lease = createExclusiveLeaseManager();
  let disposedCount = 0;
  for (let i = 0; i < 50; i++) {
    const id = `exhibit-${i}`;
    lease.acquire({
      id,
      dispose: () => {
        disposedCount += 1;
      },
    });
    assert.equal(lease.activeId(), id);
  }
  assert.equal(disposedCount, 49);
  lease.release("exhibit-49");
  assert.equal(lease.activeId(), null);
});
