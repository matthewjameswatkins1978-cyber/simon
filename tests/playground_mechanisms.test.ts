import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { makeRat } from "../src/core/rational.js";
import { createExhibitHost, REFERENCE_MANIFEST } from "../src/host/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { handleWorkerRequest } from "../exhibit/worker.js";
import { createAudioGate } from "../exhibit/lib/audio-gate.js";
import { createBoundedRunner, isBoundedPlainData, WorkerLike } from "../exhibit/lib/bounded-runner.js";
import { createEditSession } from "../exhibit/lib/edit-session.js";
import { createEmbed, EmbedContainerLike, EmbedDocumentLike, EmbedDomNode } from "../exhibit/lib/embed.js";
import { DomContainerLike, DomDocumentLike, DomNodeLike, renderSceneDom, serializeNode, validateSvgScene } from "../exhibit/lib/safe-dom.js";
import { createSharedClock } from "../exhibit/lib/shared-clock.js";

function makeFakeDoc(): { doc: EmbedDocumentLike; makeContainer: () => EmbedContainerLike & { readonly children: DomNodeLike[] } } {
  const mkNode = (tag: string, nodeType = 1, nodeValue: string | null = null): EmbedDomNode & { children: DomNodeLike[]; attrs: Record<string, string>; listeners: Record<string, ((ev: unknown) => void)[]> } => {
    const attrs: Record<string, string> = {};
    const children: DomNodeLike[] = [];
    const listeners: Record<string, ((ev: unknown) => void)[]> = {};
    const node: EmbedDomNode & { children: DomNodeLike[]; attrs: Record<string, string>; listeners: Record<string, ((ev: unknown) => void)[]> } = {
      nodeType,
      nodeValue,
      localName: tag,
      nodeName: tag,
      attributes: attrs,
      attrs,
      children,
      childNodes: children,
      listeners,
      setAttribute(name: string, value: string) {
        attrs[name] = value;
      },
      appendChild(child: DomNodeLike) {
        children.push(child);
        return child;
      },
      addEventListener(type: string, fn: (ev: unknown) => void) {
        (listeners[type] ??= []).push(fn);
      },
      removeEventListener(type: string, fn: (ev: unknown) => void) {
        const list = listeners[type];
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
    };
    (node as unknown as { replaceChildren: (...nodes: DomNodeLike[]) => void }).replaceChildren = (...nodes: DomNodeLike[]) => {
      children.splice(0, children.length, ...nodes);
    };
    return node;
  };
  const doc: EmbedDocumentLike = {
    createElement: (tag: string) => mkNode(tag),
    createElementNS: (_ns: string, tag: string) => mkNode(tag),
    createTextNode: (text: string) => mkNode("#text", 3, text),
  };
  const makeContainer = () => mkNode("div") as unknown as EmbedContainerLike & { readonly children: DomNodeLike[] };
  return { doc, makeContainer };
}

test("shared-clock: finite rational frame plan, subscriber error isolation, and terminal cancellation", () => {
  const res = createSharedClock({ total: makeRat(1, 1), fps: 4 });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const clock = res.clock;
  assert.equal(clock.frameCount, 5);

  const framesA: number[] = [];
  const subA = clock.attach({
    id: "view-a",
    onFrame: (f) => framesA.push(f.frameIndex),
  });
  const subB = clock.attach({
    id: "view-b-throws",
    onFrame: () => {
      throw new Error("boom");
    },
  });
  assert.equal(subA.ok && subB.ok, true);

  assert.equal(clock.play(1000).ok, true);
  const t1 = clock.tick(1250);
  assert.equal(t1.ok, true);
  assert.equal(framesA[0], 1);
  if (subB.ok) assert.equal(subB.handle.errors.length, 1);

  assert.equal(clock.stop().ok, true);
  assert.equal(clock.state(), "cancelled");
  assert.equal(clock.tick(1500).ok, false);
});

test("safe-dom: fail-closed validation leaves container untouched on hostile probes", () => {
  const { doc, makeContainer } = makeFakeDoc();
  const container = makeContainer();

  const okRes = renderSceneDom(
    container,
    {
      width: 100,
      height: 100,
      background: "#111318",
      elements: [{ type: "line", x1: 0, y1: 0, x2: 10, y2: 10, stroke: "#f4b942", "stroke-width": 2, actionIndex: 3 }],
    },
    doc as unknown as DomDocumentLike
  );
  assert.equal(okRes.ok, true);
  const snapshotBefore = serializeNode(container.children[0]);
  assert.ok(snapshotBefore.includes('data-action-index="3"'));

  // Hostile color, forbidden attribute, and script text must leave prior frame intact
  for (const bad of [
    { width: 100, height: 100, background: "#111318", elements: [{ type: "line" as const, stroke: 'a" onclick="x' }] },
    { width: 100, height: 100, background: "#111318", elements: [{ type: "rect" as const, onclick: "alert(1)" } as never] },
    { width: 100, height: 100, background: "#111318", elements: [{ type: "text" as const, x: 0, y: 10, content: "x".repeat(65) }] },
  ]) {
    const badRes = renderSceneDom(container as unknown as DomContainerLike, bad, doc as unknown as DomDocumentLike);
    assert.equal(badRes.ok, false);
    assert.equal(serializeNode(container.children[0]), snapshotBefore);
  }
  assert.equal(validateSvgScene({ width: 10, height: 10, background: "#000000", elements: [] }).ok, true);
});

test("bounded-runner: single in-flight, timeout/cancel termination, and protocol violation tracking", async () => {
  let activeWorker: (WorkerLike & { terminated: boolean }) | null = null;
  let scheduledTimeout: (() => void) | null = null;
  const r = createBoundedRunner<string, number>({
    timeoutMs: 100,
    setTimer: (fn) => {
      scheduledTimeout = fn;
      return 1;
    },
    clearTimer: () => {
      scheduledTimeout = null;
    },
    createWorker: () => {
      activeWorker = {
        terminated: false,
        onmessage: null,
        onerror: null,
        postMessage: () => {},
        terminate() {
          this.terminated = true;
        },
      };
      return activeWorker;
    },
  });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const runner = r.runner;

  assert.equal(isBoundedPlainData({ a: [1, "ok", true] }), true);
  assert.equal(isBoundedPlainData({ fn: () => 1 }), false);

  const p1 = runner.run("job1");
  // Second concurrent run refused
  const p2 = await runner.run("job2");
  assert.equal(p2.ok, false);
  if (!p2.ok) assert.equal(p2.error.code, "RUNNER_BUSY");

  // Malformed message ignored and counted
  activeWorker!.onmessage?.({ data: { type: "result", id: 999, value: 42 } });
  assert.equal(runner.protocolViolations(), 1);

  // Timeout terminates worker
  scheduledTimeout!();
  const res1 = await p1;
  assert.equal(res1.ok, false);
  if (!res1.ok) assert.equal(res1.error.code, "WORKER_TIMEOUT");
  assert.equal(activeWorker!.terminated, true);
  assert.equal(runner.terminatedWorkers(), 1);
});

test("audio-gate: requires trusted gesture, enforces note caps, and stops on clock cancel", () => {
  let created = 0;
  let stopped = 0;
  let disposed = 0;
  const scheduled: number[] = [];
  const gRes = createAudioGate({
    maxNotes: 2,
    maxNotesPerTick: 2,
    createEngine: () => {
      created++;
      return {
        scheduleNote: (n) => scheduled.push(n.hz),
        stopAll: () => {
          stopped++;
        },
        dispose: () => {
          disposed++;
        },
      };
    },
  });
  assert.equal(gRes.ok, true);
  if (!gRes.ok) return;
  const gate = gRes.gate;

  assert.equal(gate.enable({ isTrusted: false }).ok, false);
  assert.equal(created, 0);
  assert.equal(gate.enable({ isTrusted: true }).ok, true);
  assert.equal(created, 1);

  const clk = createSharedClock({ total: makeRat(1, 1), fps: 4 });
  assert.equal(clk.ok, true);
  if (!clk.ok) return;
  gate.attachClock(clk.clock, () => [
    { hz: 440, duration: makeRat(1, 4), gain: 0.5 },
    { hz: 550, duration: makeRat(1, 4), gain: 0.5 },
    { hz: 660, duration: makeRat(1, 4), gain: 0.5 },
  ]);
  clk.clock.play(0);
  clk.clock.tick(250);
  assert.deepEqual(scheduled, [440, 550]);
  clk.clock.stop();
  assert.ok(stopped >= 1);
  gate.dispose();
  assert.equal(disposed, 1);
});

test("edit-session: coalesces debounced edits, drops stale results, and isolates crashes", async () => {
  let pendingTimer: (() => void) | null = null;
  let resolveFirst: ((d: readonly { message: string }[]) => void) | null = null;
  let callCount = 0;
  const sRes = createEditSession({
    debounceMs: 100,
    setTimer: (fn) => {
      pendingTimer = fn;
      return 1;
    },
    clearTimer: () => {
      pendingTimer = null;
    },
    check: (src) => {
      callCount++;
      if (callCount === 1) {
        return new Promise((r) => {
          resolveFirst = r;
        });
      }
      return [{ message: `checked:${src}` }];
    },
  });
  assert.equal(sRes.ok, true);
  if (!sRes.ok) return;
  const session = sRes.session;
  const delivered: string[] = [];
  session.onDiagnostics((r) => delivered.push(r.diagnostics[0]?.message ?? ""));

  session.setSource("a");
  session.setSource("ab");
  pendingTimer!(); // triggers call 1 for "ab"
  session.checkNow("abc"); // triggers call 2 for "abc" immediately
  await Promise.resolve();
  resolveFirst!([{ message: "stale:ab" }]);
  await Promise.resolve();

  assert.deepEqual(delivered, ["checked:abc"]);
  assert.equal(session.stats().staleDropped, 1);
});

test("embed: accessible group, reduced motion, and idempotent dispose", () => {
  const { doc, makeContainer } = makeFakeDoc();
  const c = makeContainer();
  const clk = createSharedClock({ total: makeRat(1, 1), fps: 4 });
  assert.equal(clk.ok, true);
  if (!clk.ok) return;

  const eRes = createEmbed({
    container: c,
    doc,
    clock: clk.clock,
    hostTime: () => 0,
    label: "Test embed",
    matchMedia: () => ({ matches: true }),
    sceneAt: () => ({ width: 50, height: 50, background: "#000000", elements: [] }),
  });
  assert.equal(eRes.ok, true);
  if (!eRes.ok) return;
  assert.equal(eRes.embed.reducedMotion, true);
  assert.equal(eRes.embed.mount().ok, true);
  assert.equal((c as unknown as { attrs: Record<string, string> }).attrs.role, "group");
  assert.equal(eRes.embed.dispose().ok, true);
  assert.equal(eRes.embed.dispose().alreadyDisposed, true);
  assert.equal(clk.clock.subscriberCount(), 0);
});

test("actionSpans: Simon-P exhibit plan attaches valid source spans to every emitted action", () => {
  const src = fs.readFileSync("examples/exhibit_simon_p_motif.simon", "utf8");
  const host = createExhibitHost();
  const checked = check(src, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  assert.equal(checked.status, "valid");
  const planned = plan(checked, "compose", { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: "12-edo", seed: 42 }, null);
  assert.equal(planned.ok, true);
  if (!planned.ok) return;
  assert.ok(planned.actionSpans && planned.actionSpans.length === planned.actions.length);
  for (const sp of planned.actionSpans!) {
    assert.ok(sp !== null && sp.start >= 0 && sp.end > sp.start);
  }

  // Worker boundary preserves actionSpans
  const wRes = handleWorkerRequest({
    id: 10,
    kind: "plan",
    source: src,
    event: "compose",
    payload: { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: "12-edo", seed: 42 },
  });
  assert.equal(wRes.ok, true);
  assert.ok(wRes.planResult && wRes.planResult.ok && wRes.planResult.actionSpans?.length === wRes.planResult.actions.length);

  // sourceSpan does not alter structural equality & repeated map actions keep originating span
  const eqSrc = `
    fn mk(n: num) -> action = turtle.forward(n)
    on go() -> { state: { eq: bool, list_eq: bool }, actions: list<action> } = {
      state: {
        eq: turtle.forward(10) == turtle.forward(10),
        list_eq: map([1, 2, 3], mk) == [turtle.forward(1), turtle.forward(2), turtle.forward(3)]
      },
      actions: map([1, 2, 3], mk)
    }
  `;
  const cEq = check(eqSrc, { manifest: REFERENCE_MANIFEST });
  assert.equal(cEq.status, "valid", JSON.stringify(cEq.diagnostics));
  const pEq = plan(cEq, "go", null, null);
  assert.equal(pEq.ok, true);
  if (pEq.ok) {
    assert.deepEqual(pEq.state, { eq: true, list_eq: true });
    assert.equal(pEq.actions.length, 3);
    assert.equal(pEq.actionSpans?.length, 3);
    assert.deepEqual(pEq.actionSpans![0], pEq.actionSpans![1]);
    assert.deepEqual(pEq.actionSpans![1], pEq.actionSpans![2]);
  }
});
