import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createLookaheadScheduler, LookaheadAudioEngine, ScheduledNoteEvent } from "../exhibit/lib/lookahead-scheduler.js";
import {
  createDefaultPresentationRegistry,
  createSessionManager,
  escapeUnsafeText,
  resolvePresentation,
  splitTopLevelDefinitions,
} from "../src/repl/index.js";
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
  for (let i = 0; i < 6; i++) {
    const r = mgr.handle({
      requestId: `hist-${i}`,
      sessionId: sid,
      operation: "define",
      arguments: { source: `let v_${i} = ${i}` },
    });
    assert.equal(r.status, "ok");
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
    const r = mgr.handle({ requestId: `r-${cfg.file}`, sessionId: o.sessionId, operation: "restore", arguments: { definitions: defs } });
    assert.equal(r.status, "ok", `${cfg.file} session restore failed: ${JSON.stringify(r.diagnostics)}`);
  }
});
