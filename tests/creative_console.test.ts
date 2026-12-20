import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createLookaheadScheduler, LookaheadAudioEngine, ScheduledNoteEvent } from "../exhibit/lib/lookahead-scheduler.js";
import { handleConsoleKeydown } from "../exhibit/lib/console-keys.js";
import {
  createDefaultPresentationRegistry,
  createSessionManager,
  escapeUnsafeText,
  resolvePresentation,
  splitTopLevelDefinitions,
} from "../src/repl/index.js";
import { createTerminalCommandHandler } from "../src/repl/terminal.js";
import { check, plan } from "../src/core/index.js";
import { CONSOLE_MANIFEST, createConsoleHost, run } from "../src/host/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("REPL-002 Risk 1: monotonic anti-ABA revision tokens reject stale A token after A -> B -> A", () => {
  const mgr = createSessionManager();
  const open = mgr.handle({ requestId: "r1", operation: "open", arguments: { profile: "pure" } });
  assert.equal(open.status, "ok");
  const sid = open.sessionId;

  const defA = mgr.handle({
    requestId: "r2",
    sessionId: sid,
    expectedRevision: open.revision,
    operation: "define",
    arguments: { source: "let x = 10" },
  });
  assert.equal(defA.status, "ok");
  const revA1 = defA.revision;

  const repB = mgr.handle({
    requestId: "r3",
    sessionId: sid,
    expectedRevision: revA1,
    operation: "replace",
    arguments: { source: "let x = 20" },
  });
  assert.equal(repB.status, "ok");

  const repA2 = mgr.handle({
    requestId: "r4",
    sessionId: sid,
    expectedRevision: repB.revision,
    operation: "replace",
    arguments: { source: "let x = 10" },
  });
  assert.equal(repA2.status, "ok");
  assert.notEqual(repA2.revision, revA1, "identical content at later generation must have distinct revision token");
  assert.equal(repA2.contentHash, defA.contentHash);
  assert.ok((repA2.generation ?? 0) > (defA.generation ?? 0));

  // Stale request referencing revA1 must be rejected!
  const stale = mgr.handle({
    requestId: "r5",
    sessionId: sid,
    expectedRevision: revA1,
    operation: "replace",
    arguments: { source: "let x = 99" },
  });
  assert.equal(stale.status, "stale_revision");
  assert.equal(stale.error?.code, "STALE_REVISION");
});

test("REPL-002 Risk 2: deep presentation validation rejects malicious scene & musical_pattern payloads and escapes unsafe text", () => {
  const reg = createDefaultPresentationRegistry();
  const validate = (role: "scene" | "musical_pattern", val: unknown) => resolvePresentation(val, undefined, reg, undefined, role);

  // Valid scene passes
  const okScene = validate("scene", {
    kind: "scene",
    background: "#ffffff",
    elements: [{ shape: "circle", cx: 50, cy: 50, r: 20, fill: "#38bdf8", opacity: 0.9 }],
  });
  assert.equal(okScene.valid, true);

  // Bad shape rejected
  assert.equal(
    validate("scene", { kind: "scene", background: "#ffffff", elements: [{ shape: "script", cx: 1 }] }).valid,
    false
  );
  // Bad color rejected
  assert.equal(
    validate("scene", { kind: "scene", background: "#ffffff", elements: [{ shape: "circle", cx: 1, cy: 1, r: 5, fill: "javascript:alert(1)" }] }).valid,
    false
  );
  // Non-finite coord rejected
  assert.equal(
    validate("scene", { kind: "scene", background: "#ffffff", elements: [{ shape: "circle", cx: Number.NaN, cy: 1, r: 5 }] }).valid,
    false
  );
  // Excess nesting depth (> 4) rejected
  const deepGroup = {
    shape: "group",
    children: [{ shape: "group", children: [{ shape: "group", children: [{ shape: "group", children: [{ shape: "group", children: [{ shape: "circle", cx: 1, cy: 1, r: 1 }] }] }] }] }],
  };
  assert.equal(validate("scene", { kind: "scene", background: "#ffffff", elements: [deepGroup] }).valid, false);
  // Oversized points (> 256) rejected
  const bigPts = Array.from({ length: 260 }, (_, i) => ({ x: i, y: i }));
  assert.equal(
    validate("scene", { kind: "scene", background: "#ffffff", elements: [{ shape: "polyline", points: bigPts }] }).valid,
    false
  );

  // Musical pattern rejects unknown waveform
  assert.equal(
    validate("musical_pattern", {
      kind: "musical_pattern",
      tuning: "12-edo",
      tempo_bpm: 120,
      tracks: [{ instrument: "kazoo_evil", events: [{ hz: 440, at: { n: 0, d: 1 }, dur: { n: 1, d: 4 }, vel: 0.5 }] }],
    }).valid,
    false
  );

  // Text escaping removes ASCII controls, ESC, and bidi overrides
  const escaped = escapeUnsafeText("hello\x1b[31m\u202Eworld\n");
  assert.ok(!escaped.includes("\x1b"));
  assert.ok(!escaped.includes("\u202E"));
});

test("REPL-002 Risks 3-6: idempotency, conflict, effect ledger separation, bounded history, and restore recovery", () => {
  // Custom host where play_tone fails to verify commitStatus vs hostEffectStatus separation
  const mgr = createSessionManager({
    limits: { maxHistory: 4 },
    grants: { allowedCapabilities: new Set(["console.draw_circle", "console.play_tone"]), maxActions: 16, maxPayloadBytes: 65536 },
    executors: {
      "console.draw_circle": () => {},
      "console.play_tone": () => {
        throw new Error("Audio hardware offline");
      },
    },
  });
  const open = mgr.handle({ requestId: "o1", operation: "open", arguments: { profile: "console" } });
  const sid = open.sessionId;

  const def = mgr.handle({
    requestId: "d1",
    sessionId: sid,
    expectedRevision: open.revision,
    operation: "define",
    arguments: {
      source: `on go() -> { state: num, actions: list<action> } {
  { state: 1, actions: [console.draw_circle(10, 10, 5, "#38bdf8"), console.play_tone(440, 1, 4, "sine", 0.5)] }
}`,
    },
  });
  assert.equal(def.status, "ok");

  // Plan with execute=true -> first action succeeds, second fails -> partial_failure
  const p1 = mgr.handle({
    requestId: "p-idem-1",
    sessionId: sid,
    expectedRevision: def.revision,
    operation: "plan",
    arguments: { event: "go", payload: null, state: null, execute: true },
  });
  assert.equal(p1.status, "host_effect_error");
  assert.equal(p1.commitStatus, "unchanged");
  assert.equal(p1.hostEffectStatus, "partial_failure");
  assert.equal(p1.effectsAdded, 1);

  // Idempotent retry with same requestId & payload must NOT replay effects
  const p1Dup = mgr.handle({
    requestId: "p-idem-1",
    sessionId: sid,
    expectedRevision: def.revision,
    operation: "plan",
    arguments: { event: "go", payload: null, state: null, execute: true },
  });
  assert.equal(p1Dup.duplicate, true);
  assert.equal(p1Dup.effectsAdded, 0);

  // Reusing same requestId with different payload must fail with REQUEST_ID_CONFLICT
  const conflict = mgr.handle({
    requestId: "p-idem-1",
    sessionId: sid,
    operation: "eval",
    arguments: { expr: "1 + 1" },
  });
  assert.equal(conflict.status, "validation_error");
  assert.equal(conflict.error?.code, "REQUEST_ID_CONFLICT");

  // Bounded history (maxHistory=4) + restore recovery on a fresh session
  let histRev = def.revision;
  for (let i = 0; i < 6; i++) {
    const r = mgr.handle({
      requestId: `hist-${i}`,
      sessionId: sid,
      expectedRevision: histRev,
      operation: "define",
      arguments: { source: `let v_${i} = ${i}` },
    });
    assert.equal(r.status, "ok");
    histRev = r.revision;
  }
  const insp = mgr.handle({ requestId: "insp", sessionId: sid, operation: "inspect" });
  const savedDefs = insp.definitions!;
  assert.equal(savedDefs.length, 7);

  // Simulate worker loss -> open new session & restore saved definitions
  const mgr2 = createSessionManager();
  const o2 = mgr2.handle({ requestId: "o2", operation: "open", arguments: { profile: "console" } });
  const rest = mgr2.handle({
    requestId: "rest2",
    sessionId: o2.sessionId,
    expectedRevision: o2.revision,
    operation: "restore",
    arguments: { definitions: savedDefs },
  });
  assert.equal(rest.status, "ok");
  assert.equal(rest.committed, true);
  const evalCheck = mgr2.handle({ requestId: "ev2", sessionId: o2.sessionId, operation: "eval", arguments: { expr: "v_5" } });
  assert.equal(evalCheck.status, "ok");
  assert.equal(evalCheck.value, 5);
});

test("REPL-002 std.scene, music.scale_chord/voice_lead, and pattern.chord/track/arrange", () => {
  const mgr = createSessionManager();
  const open = mgr.handle({ requestId: "s-open", operation: "open", arguments: { profile: "console", withStdlib: true } });
  const sid = open.sessionId;

  const sceneRes = mgr.handle({
    requestId: "s-scene",
    sessionId: sid,
    operation: "eval",
    arguments: {
      expr: `scene.empty("#ffffff")
        |> scene.add(scene.circle(100, 100, 40, "#38bdf8", "#0f172a") |> scene.style("#38bdf8", "#0f172a", 0.9, 2))
        |> scene.add(scene.rect(10, 10, 30, 20, "#f59e0b", "#0f172a") |> scene.translate(5, 5) |> scene.rotate(0.5) |> scene.scale(1.1, 1.1))
        |> scene.add(scene.text(20, 30, "hello", "#0f172a", 14))
        |> scene.replace(0, scene.line(0, 0, 50, 50, "#0f172a", 2))`,
    },
  });
  assert.equal(sceneRes.status, "ok");
  const sc = sceneRes.value as { readonly background: string; readonly elements: readonly { readonly shape: string }[] };
  assert.equal(sc.background, "#ffffff");
  assert.equal(sc.elements.length, 3);
  assert.equal(sc.elements[0]?.shape, "line");

  const musicRes = mgr.handle({
    requestId: "s-music",
    sessionId: sid,
    operation: "eval",
    arguments: {
      expr: `{
        vl: music.voice_lead([0, 4, 7], music.scale_chord(0, [0, 2, 4, 5, 7, 9, 11], 12, 3)).steps,
        chord_pat: pattern.chord([0, 4, 7], 1/2r, 0.7),
        score: pattern.arrange(120, [pattern.track("lead", "sine", "12-edo", pattern.chord([0, 4, 7], 1/2r, 0.7))])
      }`,
    },
  });
  assert.equal(musicRes.status, "ok");
  const mv = musicRes.value as {
    readonly vl: readonly number[];
    readonly chord_pat: readonly unknown[];
    readonly score: { readonly tempo: number; readonly tracks: readonly unknown[] };
  };
  assert.equal(mv.vl.length, 3);
  assert.equal(mv.chord_pat.length, 3);
  assert.equal(mv.score.tempo, 120);
  assert.equal(mv.score.tracks.length, 1);
});

test("REPL-002 LookaheadScheduler virtual-clock tests: transport, bar-boundary replacement, and independence", () => {
  const firedA: { hz: number; atSec: number; waveform: string }[] = [];
  const firedB: { hz: number; atSec: number }[] = [];
  let stopCount = 0;

  const engineA: LookaheadAudioEngine = {
    scheduleNoteAt(n) {
      firedA.push({ hz: n.hz, atSec: n.atSec, waveform: n.waveform });
    },
    stopAll() {
      stopCount++;
    },
  };
  const engineB: LookaheadAudioEngine = {
    scheduleNoteAt(n) {
      firedB.push({ hz: n.hz, atSec: n.atSec });
    },
    stopAll() {},
  };

  const notes1: ScheduledNoteEvent[] = [
    { hz: 261.63, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "triangle" },
    { hz: 329.63, onsetBeat: { n: 2, d: 1 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "sine" },
  ];
  const notes2: ScheduledNoteEvent[] = [
    { hz: 440, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 1 }, gain: 0.2, waveform: "square" },
  ];

  // 120 BPM => 2 beats/sec
  const schedA = createLookaheadScheduler({ bpm: 120, totalBeats: 4, notes: notes1, lookaheadSec: 0.2, engine: engineA });
  const schedB = createLookaheadScheduler({ bpm: 60, totalBeats: 4, notes: notes2, lookaheadSec: 0.2, engine: engineB });

  schedA.play(10.0);
  schedB.play(10.0);
  const t1 = schedA.tick(10.0);
  schedB.tick(10.0);
  assert.equal(t1.scheduledThisTick, 1);
  assert.equal(firedA[0]?.hz, 261.63);
  assert.equal(firedB[0]?.hz, 440);

  // Queue live replacement at 4-beat boundary (beat 4 => 12.0s at 120 BPM)
  assert.equal(schedA.queueReplacement(notes2, 4, 4), true);

  // Pause & resume preserves beat position
  schedA.pause(10.5); // beat 1.0
  assert.equal(schedA.state(), "paused");
  assert.ok(Math.abs(schedA.currentBeat() - 1.0) < 1e-6);
  schedA.resume(15.0);
  assert.equal(schedA.state(), "playing");

  // Tick at 15.5s (beat 2.0) fires second note of notes1
  schedA.tick(15.5);
  assert.equal(firedA.length, 2);
  assert.equal(firedA[1]?.hz, 329.63);

  // Tick at 16.55s (beat 4.1 -> crosses boundaryBeat 4, swaps to notes2 at beat 0!)
  schedA.tick(16.55);
  assert.ok(firedA.some((n) => n.hz === 440 && n.waveform === "square"));

  // Stop & reset
  schedA.stop();
  assert.equal(schedA.state(), "cancelled");
  assert.ok(stopCount >= 1);
  schedA.reset();
  assert.equal(schedA.state(), "ready");
  assert.equal(schedA.currentBeat(), 0);
});

test("REPL-002 all 6 creative console demos execute cleanly and demo_05 derives graphics & music from one pattern", () => {
  const configs: readonly { file: string; event: string; payload: unknown; state: unknown }[] = [
    { file: "demo_01_first_marks.simon", event: "render", payload: { cx: 160, cy: 110 }, state: null },
    { file: "demo_02_first_sounds.simon", event: "render", payload: { tuning: "12-edo" }, state: null },
    { file: "demo_03_four_voices.simon", event: "render", payload: { tempo: 120, tuning: "12-edo" }, state: null },
    { file: "demo_04_living_geometry.simon", event: "render", payload: { steps: 18 }, state: null },
    { file: "demo_05_rhythm_made_visible.simon", event: "render", payload: { hits: 5, rotate_k: 0, reverse_pat: false, tuning: "12-edo" }, state: null },
    { file: "demo_06_moving_machine.simon", event: "step", payload: { turn: 45, speed: 36 }, state: { x: 160, y: 110, heading: 0, step_count: 0 } },
  ];

  for (const cfg of configs) {
    const src = fs.readFileSync(`examples/${cfg.file}`, "utf8");
    const checked = check(src, { manifest: CONSOLE_MANIFEST, libraries: ALL_STD_LIBRARIES });
    assert.equal(checked.status, "valid", `${cfg.file}: ${JSON.stringify(checked.diagnostics)}`);
    const planned = plan(checked, cfg.event, cfg.payload, cfg.state);
    assert.equal(planned.ok, true, `${cfg.file} plan failed`);

    if (cfg.file === "demo_05_rhythm_made_visible.simon" && planned.ok) {
      const val = planned.state as { readonly scene: { readonly elements: readonly unknown[] }; readonly score: { readonly tracks: readonly unknown[] } };
      assert.ok(val.scene.elements.length >= 6);
      assert.equal(val.score.tracks.length, 1);
    }

    if (cfg.file === "demo_06_moving_machine.simon" && planned.ok) {
      const ch = createConsoleHost();
      const out = run(planned, ch.manifest, ch.grants, ch.executors);
      assert.equal(out.status, "ok");
      assert.equal(out.executedCount, 2);
    }

    // Verify splitTopLevelDefinitions + SessionManager restore round-trip works for every demo
    const defs = splitTopLevelDefinitions(src);
    assert.ok(defs.length >= 1, `${cfg.file} splitTopLevelDefinitions`);
    const mgr = createSessionManager();
    const o = mgr.handle({ requestId: `o-${cfg.file}`, operation: "open", arguments: { profile: "console" } });
    const r = mgr.handle({ requestId: `r-${cfg.file}`, sessionId: o.sessionId, expectedRevision: o.revision, operation: "restore", arguments: { definitions: defs } });
    assert.equal(r.status, "ok", `${cfg.file} session restore failed: ${JSON.stringify(r.diagnostics)}`);
  }
});

test("REPL-002A Repair 1: pause before future note and resume reschedules future note without duplicating started note", () => {
  const scheduled: { hz: number; atSec: number; durSec: number }[] = [];
  let stopAllCount = 0;
  const engine: LookaheadAudioEngine = {
    scheduleNoteAt: (n) => scheduled.push({ hz: n.hz, atSec: n.atSec, durSec: n.durSec }),
    stopAll: () => {
      stopAllCount++;
    },
  };
  // 120 BPM => 2 beats/sec; lookahead 0.2s => 0.4 beats
  const notes: ScheduledNoteEvent[] = [
    { hz: 220, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "sine" },
    { hz: 330, onsetBeat: { n: 1, d: 4 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "sine" }, // future at t=0.05 (beat 0.1)
    { hz: 440, onsetBeat: { n: 2, d: 1 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "sine" },
  ];
  const sched = createLookaheadScheduler({ bpm: 120, totalBeats: 4, notes, lookaheadSec: 0.2, engine });
  sched.play(0.0);
  // First tick at t=0.0 (beat 0..0.4) schedules beat 0 (220Hz) and future beat 0.25 (330Hz at t=0.125s)
  const t1 = sched.tick(0.0);
  assert.equal(t1.scheduledThisTick, 2);

  // Pause at t=0.05 (beat 0.1) BEFORE 330Hz (beat 0.25) begins -> stopAll cancels 330Hz
  sched.pause(0.05);
  assert.equal(stopAllCount, 1);
  assert.ok(Math.abs(sched.currentBeat() - 0.1) < 1e-9);

  // Resume at t=5.0 -> 330Hz (beat 0.25) MUST be rescheduled, while 220Hz (beat 0 < 0.1) MUST NOT duplicate
  sched.resume(5.0);
  const t2 = sched.tick(5.0);
  assert.equal(t2.scheduledThisTick, 1);
  assert.equal(scheduled.filter((s) => s.hz === 220).length, 1, "started note must not duplicate on resume");
  assert.equal(scheduled.filter((s) => s.hz === 330).length, 2, "cancelled future note must reschedule on resume");
});

test("REPL-002A Repair 2: live replacement enforces boundary transition policy and blocks obsolete future notes", () => {
  const scheduled: { hz: number; atSec: number; durSec: number }[] = [];
  const cancelAfterCalls: number[] = [];
  const engine: LookaheadAudioEngine = {
    scheduleNoteAt: (n) => scheduled.push({ hz: n.hz, atSec: n.atSec, durSec: n.durSec }),
    cancelAfter: (atSec) => cancelAfterCalls.push(atSec),
    stopAll: () => {},
  };

  // Old score: sustained 2-beat note at beat 3 (crosses boundary 4!) and an obsolete note at beat 4.1
  const oldNotes: ScheduledNoteEvent[] = [
    { hz: 220, onsetBeat: { n: 3, d: 1 }, durBeat: { n: 2, d: 1 }, gain: 0.2, waveform: "triangle" },
    { hz: 999, onsetBeat: { n: 41, d: 10 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "triangle" },
  ];
  const newNotes: ScheduledNoteEvent[] = [
    { hz: 550, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 2 }, gain: 0.2, waveform: "sine" },
  ];

  // 120 BPM => 2 beats/sec; lookahead 0.6s => 1.2 beats
  const sched = createLookaheadScheduler({ bpm: 120, totalBeats: 8, notes: oldNotes, lookaheadSec: 0.6, transitionPolicy: "truncate", engine });
  sched.play(0.0);
  assert.equal(sched.queueReplacement(newNotes, 4, 4), true);
  assert.equal(sched.pendingBoundaryBeat(), 4);

  // Tick at t=1.5s (beat 3.0; raw window would be 3.0..4.2, clamped to boundary 4.0)
  sched.tick(1.5);
  assert.equal(scheduled.some((n) => n.hz === 999), false, "obsolete note at beat 4.1 must never schedule");
  const sustained = scheduled.find((n) => n.hz === 220);
  assert.ok(sustained);
  // Clamped from 2 beats (1.0s) to remaining 1 beat (0.5s) before boundary 4
  assert.ok(Math.abs(sustained.durSec - 0.5) < 1e-6, `expected clamped durSec 0.5, got ${sustained.durSec}`);

  // Cross boundary at t=2.0s (beat 4.0): triggers cancelAfter(2.0) and swaps to newNotes
  sched.tick(2.0);
  assert.ok(cancelAfterCalls.includes(2.0));
  assert.equal(sched.pendingBoundaryBeat(), null);
  assert.ok(scheduled.some((n) => n.hz === 550));
});

test("REPL-002A Repair 3: dense simultaneous chords under maxNotesPerTick and maxSessionNotes preserve notes or report exhaustion", () => {
  const scheduled: number[] = [];
  const engine: LookaheadAudioEngine = {
    scheduleNoteAt: (n) => scheduled.push(n.hz),
    stopAll: () => {},
  };
  const chord: ScheduledNoteEvent[] = [100, 200, 300, 400, 500].map((hz) => ({
    hz,
    onsetBeat: { n: 1, d: 2 },
    durBeat: { n: 1, d: 2 },
    gain: 0.2,
    waveform: "sine",
  }));

  const sched = createLookaheadScheduler({
    bpm: 120,
    totalBeats: 4,
    notes: chord,
    lookaheadSec: 0.5,
    maxNotesPerTick: 2,
    maxSessionNotes: 4,
    engine,
  });
  sched.play(0.0);
  const t1 = sched.tick(0.0);
  assert.equal(t1.scheduledThisTick, 2);
  assert.equal(t1.deferredThisTick, 3);
  assert.equal(t1.limitExhausted, "max_notes_per_tick");

  // Next tick schedules 2 more deferred chord notes at the exact same onset without dropping any
  const t2 = sched.tick(0.05);
  assert.equal(t2.scheduledThisTick, 2);
  assert.equal(t2.deferredThisTick, 1);
  assert.equal(t2.limitExhausted, "max_session_notes");
  assert.deepEqual(scheduled, [100, 200, 300, 400]);
});

test("REPL-002A Repairs 4-6: idempotent open/reset, incarnation isolation, and bounded request-cache exhaustion", () => {
  const mgr = createSessionManager({
    limits: { maxRequestCache: 3, maxCancelledRequests: 2, maxEvictedRequestIds: 4 },
  });

  // 1. Repeated identical open must NOT create a second session
  const o1 = mgr.handle({ requestId: "open-1", operation: "open", arguments: { profile: "pure" } });
  const o2 = mgr.handle({ requestId: "open-1", operation: "open", arguments: { profile: "pure" } });
  assert.equal(o1.status, "ok");
  assert.equal(o2.duplicate, true);
  assert.equal(o2.sessionId, o1.sessionId);
  assert.equal(o2.incarnationId, o1.incarnationId);
  assert.equal(mgr.getSessionCount(), 1);

  // Conflicting open requestId rejected
  const oConflict = mgr.handle({ requestId: "open-1", operation: "open", arguments: { profile: "console" } });
  assert.equal(oConflict.status, "validation_error");
  assert.equal(oConflict.error?.code, "REQUEST_ID_CONFLICT");

  // 2. Repeated identical reset must NOT advance revision twice
  const d1 = mgr.handle({ requestId: "def-1", sessionId: o1.sessionId, expectedRevision: o1.revision, operation: "define", arguments: { source: "let a = 1" } });
  assert.equal(d1.status, "ok");
  const r1 = mgr.handle({ requestId: "reset-1", sessionId: o1.sessionId, expectedRevision: d1.revision, operation: "reset" });
  const r2 = mgr.handle({ requestId: "reset-1", sessionId: o1.sessionId, expectedRevision: d1.revision, operation: "reset" });
  assert.equal(r1.status, "ok");
  assert.equal(r2.duplicate, true);
  assert.equal(r2.revision, r1.revision);

  // 3. Request-cache exhaustion (maxRequestCache=3): push 3 more requests so "def-1" is evicted
  mgr.handle({ requestId: "ev-a", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "1 + 1" } });
  mgr.handle({ requestId: "ev-b", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "2 + 2" } });
  mgr.handle({ requestId: "ev-c", sessionId: o1.sessionId, operation: "eval", arguments: { expr: "3 + 3" } });
  const expiredRetry = mgr.handle({ requestId: "def-1", sessionId: o1.sessionId, operation: "define", arguments: { source: "let a = 1" } });
  assert.equal(expiredRetry.status, "validation_error");
  assert.equal(expiredRetry.error?.code, "REQUEST_ID_EXPIRED");

  // 4. Close & reopen same sessionId -> distinct incarnationId & old revision rejected as STALE_REVISION
  const customOpen = mgr.handle({ requestId: "open-fixed", sessionId: "fixed-sid", operation: "open", arguments: { profile: "pure" } });
  const oldRev = customOpen.revision;
  mgr.handle({ requestId: "close-fixed", sessionId: "fixed-sid", operation: "close" });
  const reopened = mgr.handle({ requestId: "reopen-fixed", sessionId: "fixed-sid", operation: "open", arguments: { profile: "pure" } });
  assert.notEqual(reopened.incarnationId, customOpen.incarnationId);
  assert.notEqual(reopened.revision, oldRev);

  const staleAcrossIncarnation = mgr.handle({
    requestId: "stale-inc",
    sessionId: "fixed-sid",
    expectedRevision: oldRev,
    operation: "define",
    arguments: { source: "let x = 42" },
  });
  assert.equal(staleAcrossIncarnation.status, "stale_revision");
  assert.equal(staleAcrossIncarnation.error?.code, "STALE_REVISION");

  // 5. Repeated independent worker/manager recovery via restore produces distinct incarnations
  const mgr2 = createSessionManager();
  const recA = mgr2.handle({ requestId: "rec-o1", operation: "open", arguments: { profile: "pure" } });
  const recB = mgr2.handle({ requestId: "rec-o2", operation: "open", arguments: { profile: "pure" } });
  assert.notEqual(recA.incarnationId, recB.incarnationId);
});

test("REPL-002A Repair 7: handleConsoleKeydown handles Space/S/R and ignores form fields and modifiers", () => {
  let playing = false;
  const calls: string[] = [];
  const controls = {
    isPlaying: () => playing,
    onPlay: () => {
      playing = true;
      calls.push("play");
    },
    onPause: () => {
      playing = false;
      calls.push("pause");
    },
    onStop: () => {
      playing = false;
      calls.push("stop");
    },
    onReset: () => {
      playing = false;
      calls.push("reset");
    },
  };
  assert.equal(handleConsoleKeydown({ code: "Space", key: " " }, controls), "play");
  assert.equal(handleConsoleKeydown({ code: "Space", key: " " }, controls), "pause");
  assert.equal(handleConsoleKeydown({ code: "KeyS", key: "s" }, controls), "stop");
  assert.equal(handleConsoleKeydown({ code: "KeyR", key: "R" }, controls), "reset");
  assert.equal(handleConsoleKeydown({ code: "KeyS", key: "s", target: { tagName: "TEXTAREA" } }, controls), null);
  assert.equal(handleConsoleKeydown({ code: "KeyR", key: "r", ctrlKey: true }, controls), null);
  assert.deepEqual(calls, ["play", "pause", "stop", "reset"]);
});

test("REPL-002B F01: expired request replay never renews effect authority under tiny cache/eviction/ledger bounds", () => {
  let executedCount = 0;
  const makeMgr = () =>
    createSessionManager({
      limits: { maxRequestCache: 2, maxEvictedRequestIds: 2, maxEffectLedger: 1 },
      grants: { allowedCapabilities: new Set(["console.draw_circle"]), maxActions: 16, maxPayloadBytes: 65536 },
      executors: {
        "console.draw_circle": () => {
          executedCount++;
        },
      },
    });

  // Case A: unsequenced requests fail closed with DEDUP_WINDOW_EXHAUSTED once evictedRequestIds overflows
  executedCount = 0;
  const mgrA = makeMgr();
  const oA = mgrA.handle({ requestId: "open-a", operation: "open", arguments: { profile: "console" } });
  const defA = mgrA.handle({
    requestId: "def-a",
    sessionId: oA.sessionId,
    expectedRevision: oA.revision,
    operation: "define",
    arguments: { source: `on go() -> { state: num, actions: list<action> } = { state: 1, actions: [console.draw_circle(1, 1, 1, "#38bdf8")] }` },
  });
  assert.equal(defA.status, "ok");

  let sawExhausted = false;
  for (let i = 1; i <= 7; i++) {
    const r = mgrA.handle({
      requestId: `eff-${i}`,
      sessionId: oA.sessionId,
      expectedRevision: defA.revision,
      operation: "plan",
      arguments: { event: "go", execute: true },
    });
    if (r.error?.code === "DEDUP_WINDOW_EXHAUSTED") sawExhausted = true;
  }
  assert.equal(sawExhausted, true, "overflowing bounded unsequenced dedup window must fail closed");
  const retryA = mgrA.handle({
    requestId: "eff-1",
    sessionId: oA.sessionId,
    expectedRevision: defA.revision,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.notEqual(retryA.status, "ok");
  assert.ok(executedCount < 7);

  // Case B: sequenced requests (requestSeq: 1..7) execute all 7 distinct effects, and retrying eff-1 fails REQUEST_ID_EXPIRED
  executedCount = 0;
  const mgrB = makeMgr();
  const oB = mgrB.handle({ requestId: "open-b", requestSeq: 1, operation: "open", arguments: { profile: "console" } });
  const defB = mgrB.handle({
    requestId: "def-b",
    requestSeq: 2,
    sessionId: oB.sessionId,
    expectedRevision: oB.revision,
    operation: "define",
    arguments: { source: `on go() -> { state: num, actions: list<action> } = { state: 1, actions: [console.draw_circle(1, 1, 1, "#38bdf8")] }` },
  });
  assert.equal(defB.status, "ok");
  for (let i = 1; i <= 7; i++) {
    const r = mgrB.handle({
      requestId: `seq-eff-${i}`,
      requestSeq: 2 + i,
      sessionId: oB.sessionId,
      expectedRevision: defB.revision,
      operation: "plan",
      arguments: { event: "go", execute: true },
    });
    assert.equal(r.status, "ok");
  }
  assert.equal(executedCount, 7);
  const retrySeq1 = mgrB.handle({
    requestId: "seq-eff-1",
    requestSeq: 3,
    sessionId: oB.sessionId,
    expectedRevision: defB.revision,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.equal(retrySeq1.status, "validation_error");
  assert.equal(retrySeq1.error?.code, "REQUEST_ID_EXPIRED");
  assert.equal(executedCount, 7, "retrying forgotten eff-1 must never produce an 8th effect");
});

test("REPL-002B F02: session ID collision avoids overwriting explicit 'repl-1' and rejects duplicate explicit ID", () => {
  const mgr = createSessionManager();
  const s1 = mgr.handle({ requestId: "o1", sessionId: "repl-1", operation: "open" });
  assert.equal(s1.status, "ok");
  assert.equal(s1.sessionId, "repl-1");

  const s2 = mgr.handle({ requestId: "o2", operation: "open" });
  assert.equal(s2.status, "ok");
  assert.equal(s2.sessionId, "repl-2");
  assert.equal(mgr.getSessionCount(), 2);

  const dupExplicit = mgr.handle({ requestId: "o3", sessionId: "repl-1", operation: "open" });
  assert.equal(dupExplicit.status, "validation_error");
  assert.equal(dupExplicit.error?.code, "SESSION_ID_CONFLICT");
  assert.equal(mgr.getSessionCount(), 2);
});

test("REPL-002B F03: incarnation protection requires expectedRevision on mutations/effects and blocks old-incarnation requests", () => {
  const mgr = createSessionManager();
  const o1 = mgr.handle({ requestId: "o1", sessionId: "named-1", operation: "open" });
  assert.equal(o1.status, "ok");
  mgr.handle({ requestId: "c1", sessionId: "named-1", operation: "close" });

  const o2 = mgr.handle({ requestId: "o2", sessionId: "named-1", operation: "open" });
  assert.equal(o2.status, "ok");
  assert.notEqual(o2.incarnationId, o1.incarnationId);

  const missingRev = mgr.handle({
    requestId: "mut-no-rev",
    sessionId: "named-1",
    operation: "define",
    arguments: { source: "let x = 1" },
  });
  assert.equal(missingRev.status, "validation_error");
  assert.equal(missingRev.error?.code, "MISSING_REVISION");

  const staleInc = mgr.handle({
    requestId: "mut-old-inc",
    sessionId: "named-1",
    expectedRevision: o2.revision,
    expectedIncarnationId: o1.incarnationId,
    operation: "define",
    arguments: { source: "let x = 1" },
  });
  assert.equal(staleInc.status, "stale_revision");
  assert.equal(staleInc.error?.code, "STALE_INCARNATION");
});

test("REPL-002B F04: live replacement queued beyond end of 2-beat piece clamps to beat 2 and swaps before finish", () => {
  const scheduled: number[] = [];
  const engine: LookaheadAudioEngine = {
    scheduleNoteAt: (n) => scheduled.push(n.hz),
    stopAll: () => {},
  };
  const twoBeatNotes: ScheduledNoteEvent[] = [
    { hz: 220, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 1 }, gain: 0.2, waveform: "sine" },
  ];
  const nextNotes: ScheduledNoteEvent[] = [
    { hz: 550, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 1 }, gain: 0.2, waveform: "triangle" },
  ];

  // 60 BPM => 1 beat/sec
  const sched = createLookaheadScheduler({ bpm: 60, totalBeats: 2, notes: twoBeatNotes, lookaheadSec: 0.2, engine });
  sched.play(0.0);
  assert.equal(sched.queueReplacement(nextNotes, 4, 4), true);
  assert.equal(sched.pendingBoundaryBeat(), 2, "4-beat boundary must clamp to finite piece end (2 beats)");

  sched.tick(0.0);
  // Tick at t=2.0s (beat 2.0): swaps cleanly to nextNotes instead of entering finished state
  const swapTick = sched.tick(2.0);
  assert.equal(swapTick.finished, false);
  assert.equal(sched.state(), "playing");
  assert.ok(scheduled.includes(550));
});

test("REPL-002B F05: sustained note started before queueReplacement is truncated via Graphics R5 scoped cancelAfter", () => {
  const calls: { readonly boundarySec: number; readonly sessionId?: string; readonly genBelow?: number; readonly truncateActive?: boolean }[] = [];
  const engine: LookaheadAudioEngine = {
    scheduleNoteAt: () => {},
    cancelAfter: (boundarySec, opts) => {
      calls.push({ boundarySec, ...opts });
      return 1;
    },
    stopAll: () => {},
  };
  const sustained: ScheduledNoteEvent[] = [
    { hz: 220, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 8, d: 1 }, gain: 0.2, waveform: "sine" },
  ];
  const nextNotes: ScheduledNoteEvent[] = [
    { hz: 440, onsetBeat: { n: 0, d: 1 }, durBeat: { n: 1, d: 1 }, gain: 0.2, waveform: "sine" },
  ];

  // 60 BPM => 1 beat/sec
  const sched = createLookaheadScheduler({
    bpm: 60,
    totalBeats: 8,
    notes: sustained,
    lookaheadSec: 0.2,
    transitionPolicy: "truncate",
    sessionId: "sess-a",
    engine,
  });
  sched.play(0.0);
  sched.tick(0.0); // starts 8-beat note at t=0.0 BEFORE replacement is queued

  // At t=1.5s (beat 1.5), queue replacement at 4-beat boundary => exact boundarySec = 4.0s
  sched.tick(1.5);
  assert.equal(sched.queueReplacement(nextNotes, 4, 4), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.boundarySec, 4.0);
  assert.equal(calls[0]?.sessionId, "sess-a");
  assert.equal(calls[0]?.genBelow, 2);
  assert.equal(calls[0]?.truncateActive, true);

  // Late tick at t=4.08s (0.08s overshoot): swaps generation, calls scoped cancelAfter(4.0), and preserves 0.08s overshoot
  const late = sched.tick(4.08);
  assert.equal(late.finished, false);
  assert.equal(sched.generation(), 2);
  assert.ok(Math.abs(sched.currentBeat() - 0.08) < 1e-6);
  assert.equal(calls[1]?.boundarySec, 4.0);
});

test("REPL-002C long-session sequencing (>660 ops > 128+512) avoids DEDUP_WINDOW_EXHAUSTED and rejects evicted retries", () => {
  // 1. Terminal REPL extended interactive session (>660 commands)
  const term = createTerminalCommandHandler({ profile: "pure", withStdlib: false });
  for (let i = 1; i <= 665; i++) {
    const out = term.executeLine(`let v_term = ${i}`);
    assert.ok(out !== null);
    assert.equal(out.response.status, "ok", `Terminal failed at step ${i}: ${JSON.stringify(out.response.error)}`);
    assert.ok((out.response.highWaterSeq ?? 0) >= i + 1); // open was seq 1; replace after duplicate consumes 2 seqs
  }

  // 2. Direct SessionManager extended session with default limits (128 cache + 512 evicted = 640)
  let effects = 0;
  const mgr = createSessionManager({
    grants: { allowedCapabilities: new Set(["console.draw_circle"]), maxActions: 8, maxPayloadBytes: 65536 },
    executors: {
      "console.draw_circle": () => {
        effects++;
      },
    },
  });
  const o = mgr.handle({ requestId: "long-open", requestSeq: 1, operation: "open", arguments: { profile: "console" } });
  let rev = o.revision;
  const def = mgr.handle({
    requestId: "long-def",
    requestSeq: 2,
    sessionId: o.sessionId,
    expectedRevision: rev,
    operation: "define",
    arguments: { source: `on go() -> { state: num, actions: list<action> } = { state: 1, actions: [console.draw_circle(1, 1, 1, "#38bdf8")] }` },
  });
  assert.equal(def.status, "ok");
  rev = def.revision;

  let seq = 3;
  for (let i = 0; i < 660; i++) {
    const r = mgr.handle({
      requestId: `long-plan-${i}`,
      requestSeq: seq++,
      sessionId: o.sessionId,
      expectedRevision: rev,
      operation: "plan",
      arguments: { event: "go", execute: true },
    });
    assert.equal(r.status, "ok", `Failed at i=${i}: ${JSON.stringify(r.error)}`);
  }
  assert.equal(effects, 660);

  // Latest cached (requestId, requestSeq) retry is idempotent (0 new effects)
  const latestRetry = mgr.handle({
    requestId: "long-plan-659",
    requestSeq: seq - 1,
    sessionId: o.sessionId,
    expectedRevision: rev,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.equal(latestRetry.status, "ok");
  assert.equal(latestRetry.duplicate, true);
  assert.equal(latestRetry.effectsAdded, 0);
  assert.equal(effects, 660);

  // Evicted old requestSeq <= highWaterSeq fails safely with REQUEST_ID_EXPIRED
  const evictedRetry = mgr.handle({
    requestId: "long-plan-0",
    requestSeq: 3,
    sessionId: o.sessionId,
    expectedRevision: rev,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.equal(evictedRetry.status, "validation_error");
  assert.equal(evictedRetry.error?.code, "REQUEST_ID_EXPIRED");
  assert.equal(effects, 660);

  // Fresh incarnation (worker recovery) resets requestSeq cleanly to 1 and rejects prior-incarnation revision
  const oRec = mgr.handle({ requestId: "rec-open", requestSeq: 1, operation: "open", arguments: { profile: "console" } });
  assert.equal(oRec.status, "ok");
  assert.notEqual(oRec.incarnationId, o.incarnationId);
  const crossInc = mgr.handle({
    requestId: "rec-stale",
    requestSeq: 2,
    sessionId: oRec.sessionId,
    expectedRevision: rev,
    operation: "define",
    arguments: { source: "let x = 1" },
  });
  assert.equal(crossInc.status, "stale_revision");
});

test("REPL-002C direct production Logic R5 equivalence on SessionManager", () => {
  let execCount = 0;
  const mgr = createSessionManager({
    grants: {
      allowedCapabilities: new Set(["console.draw_circle"]),
      maxActions: 8,
      maxPayloadBytes: 65536,
    },
    executors: {
      "console.draw_circle": () => {
        execCount++;
        if (execCount === 2) throw new Error("fault\x1b[31m\u202Emsg");
      },
    },
  });

  const o = mgr.handle({ requestId: "eq-open", requestSeq: 1, operation: "open", arguments: { profile: "console" } });
  const d1 = mgr.handle({
    requestId: "eq-d1",
    requestSeq: 2,
    sessionId: o.sessionId,
    expectedRevision: o.revision,
    operation: "define",
    arguments: { source: `on go() -> { state: num, actions: list<action> } = { state: 1, actions: [console.draw_circle(1, 1, 1, "#38bdf8"), console.draw_circle(2, 2, 2, "#38bdf8")] }` },
  });
  assert.equal(d1.status, "ok");

  // 1. Atomic failed edit leaves revision, definitions, and effects untouched
  const bad = mgr.handle({
    requestId: "eq-bad",
    requestSeq: 3,
    sessionId: o.sessionId,
    expectedRevision: d1.revision,
    operation: "define",
    arguments: { source: "fn broken() -> num = 1 + \"x\"" },
  });
  assert.equal(bad.status, "validation_error");
  assert.equal(bad.committed, false);
  assert.equal(bad.revision, d1.revision);

  // 2. Host partial failure leaves source committed, zero rollback, and duplicate/undo/export never replay
  const runPartial = mgr.handle({
    requestId: "eq-run",
    requestSeq: 4,
    sessionId: o.sessionId,
    expectedRevision: d1.revision,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.equal(runPartial.status, "host_effect_error");
  assert.equal(runPartial.hostEffectStatus, "partial_failure");
  assert.equal(runPartial.effectOutcome?.executedCount, 1);

  const dupRun = mgr.handle({
    requestId: "eq-run",
    requestSeq: 4,
    sessionId: o.sessionId,
    expectedRevision: d1.revision,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.equal(dupRun.duplicate, true);
  assert.equal(dupRun.effectsAdded, 0);
  assert.equal(execCount, 2);

  // 3. Authority non-escalation: ungranted capability (console.draw_rect) denied with 0 effects
  const d2 = mgr.handle({
    requestId: "eq-d2",
    requestSeq: 5,
    sessionId: o.sessionId,
    expectedRevision: d1.revision,
    operation: "replace",
    arguments: { source: `on go() -> { state: num, actions: list<action> } = { state: 1, actions: [console.draw_rect(0, 0, 5, 5, "#38bdf8")] }` },
  });
  assert.equal(d2.status, "ok");
  const denied = mgr.handle({
    requestId: "eq-denied",
    requestSeq: 6,
    sessionId: o.sessionId,
    expectedRevision: d2.revision,
    operation: "plan",
    arguments: { event: "go", execute: true },
  });
  assert.equal(denied.status, "host_effect_error");
  assert.equal(denied.hostEffectStatus, "denied");
  assert.equal(denied.effectsAdded, 0);
  assert.equal(execCount, 2);

  // 4. Canonical export equivalence across divergent edit histories & safe presentation escaping
  const exp1 = mgr.handle({ requestId: "eq-exp1", sessionId: o.sessionId, operation: "export" }).exportedSource;
  const oAlt = mgr.handle({ requestId: "alt-open", requestSeq: 1, operation: "open", arguments: { profile: "console" } });
  mgr.handle({
    requestId: "alt-d1",
    requestSeq: 2,
    sessionId: oAlt.sessionId,
    expectedRevision: oAlt.revision,
    operation: "define",
    arguments: { source: `on go() -> { state: num, actions: list<action> } = { state: 1, actions: [console.draw_rect(0, 0, 5, 5, "#38bdf8")] }` },
  });
  const exp2 = mgr.handle({ requestId: "alt-exp", sessionId: oAlt.sessionId, operation: "export" }).exportedSource;
  assert.equal(exp1, exp2);
  const safe = escapeUnsafeText("err\x1b[31m\u202E");
  assert.ok(!safe.includes("\x1b") && !safe.includes("\u202E"));
});
