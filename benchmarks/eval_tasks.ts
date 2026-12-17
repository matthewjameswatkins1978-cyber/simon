/**
 * Contamination-free SIMON-003 evaluation tasks and fair validated-JS baselines.
 * Tasks cover generation (W1-W5), comprehension (C1-C2), modification (M1-M2), and hole repair (R1).
 */

import { W1_STEPS, W2_INPUT, W3_EVENTS, W3_INITIAL_STATE, W4_EVENT, W4_INITIAL_STATE, W5_EVENT, oracleW1, oracleW2, oracleW3Step, oracleW4, oracleW5 } from "./oracles.js";

export type EvalTaskKind = "generation" | "comprehension" | "modification" | "hole_repair";
export type EvalLanguage = "simon-a" | "simon-b" | "javascript";

export interface EvalTask {
  readonly id: string;
  readonly kind: EvalTaskKind;
  readonly title: string;
  readonly prompt: string;
  readonly eventName?: string;
  readonly verifySimon?: (checked: import("../src/core/types.js").CheckedProgram) => { ok: boolean; reason?: string };
  readonly verifyText?: (output: string) => boolean;
}

export const SIMON_003_TASKS: readonly EvalTask[] = [
  {
    id: "G-W1",
    kind: "generation",
    title: "W1 Procedural Turtle Star",
    prompt:
      "Write a Simon handler `on draw(e: { steps: num }) -> list<action>` that emits `turtle.pen(true)`, `turtle.color(\"ink\")`, and then for `i` in `0..e.steps-1` emits `turtle.forward(40 + (i % 4) * 15)` followed by `turtle.turn(170)`.",
    eventName: "draw",
    verifySimon: (c) => {
      const { plan } = globalThis as never;
      void plan;
      return c.status === "valid" ? { ok: true } : { ok: false, reason: "Program invalid" };
    },
  },
  {
    id: "G-W2",
    kind: "generation",
    title: "W2 Musical Pattern Transform",
    prompt:
      "Write a Simon handler `on render(e: { bpm: num, axis: num, shift: num, notes: list<{ pitch: num, start: num, dur: num, vel: num }> }) -> list<action>` that emits `music.tempo(e.bpm)` followed by `music.note` for each note with pitch inverted around `e.axis` (`2 * axis - pitch`), shifted by `e.shift`, and clamped to `[21, 108]`.",
    eventName: "render",
  },
  {
    id: "G-W3",
    kind: "generation",
    title: "W3 Stateful Counter Widget",
    prompt:
      "Write a stateful Simon handler `on click(s: { count: num, min: num, max: num }, e: { op: text, delta: num }) -> { state: ..., actions: list<action> }` handling `\"add\"`, `\"reset\"`, and unknown ops, clamping `count` to `[s.min, s.max]`, and emitting `ui.text`, `ui.badge`, and two `ui.enable` actions.",
    eventName: "click",
  },
  {
    id: "G-W4",
    kind: "generation",
    title: "W4 Damped Harmonic Oscillator",
    prompt:
      "Write a Simon handler `on simulate(s: { pos: num, vel: num, energy: num, step: num }, e: { steps: num, dt: num, k: num, damping: num })` stepping Euler integration `e.steps` times and emitting `data.emit(\"sim\", { label: \"pos_milli\", ... })` and `energy_milli`.",
    eventName: "simulate",
  },
  {
    id: "G-W5",
    kind: "generation",
    title: "W5 Structured Data Summary",
    prompt:
      "Write a Simon handler `on summarize(e: { items: list<{ name: text, price: num, qty: num, active: bool }>, discount: num })` filtering `active && qty > 0`, applying `discount` rounded to 2 decimals, folding `{ count, total, max_subtotal, names }`, and emitting `count` and `total_cents`.",
    eventName: "summarize",
  },
  {
    id: "C1",
    kind: "comprehension",
    title: "Comprehension: Clamp + Action Order",
    prompt:
      "Given `fn f(x: num) -> num { clamp(x * 2 - 10, 0, 10) }`, what is the exact list returned by `map([2, 6, 12], f)`? Reply with JSON array only.",
    verifyText: (out) => {
      try {
        return JSON.stringify(JSON.parse(out.trim())) === "[0,2,10]";
      } catch {
        return false;
      }
    },
  },
  {
    id: "C2",
    kind: "comprehension",
    title: "Comprehension: Stateful Transition",
    prompt:
      "Given `s = { count: 8, min: -2, max: 10 }` and `e = { op: \"add\", delta: 5 }`, if `next_count = clamp(s.count + e.delta, s.min, s.max)` and `tone = if next_count == s.max || next_count == s.min { \"warn\" } else { \"ok\" }`, what are `next_count` and `tone`? Reply with JSON `{\"next_count\":...,\"tone\":...}`.",
    verifyText: (out) => {
      try {
        const p = JSON.parse(out.trim()) as { next_count: number; tone: string };
        return p.next_count === 10 && p.tone === "warn";
      } catch {
        return false;
      }
    },
  },
  {
    id: "M1",
    kind: "modification",
    title: "Modification: Add double op to W3",
    prompt:
      "Modify the W3 counter handler to also support `e.op == \"double\"` (multiplying `s.count * 2` before clamping), preserving all existing `add`, `reset`, and fallback behaviors.",
    eventName: "click",
  },
  {
    id: "M2",
    kind: "modification",
    title: "Modification: Minimum subtotal filter in W5",
    prompt:
      "Modify W5 `is_billable` so items require `it.active && it.qty > 0 && it.price >= 2`, preserving all other aggregation and `data.emit` behavior.",
    eventName: "summarize",
  },
  {
    id: "R1",
    kind: "hole_repair",
    title: "Hole Repair: Fill ?angle in W6",
    prompt:
      "Inspect the incomplete program `fn star_step(i: num) -> list<action> { let dist = 40 + (i % 4) * 15; [turtle.forward(dist), turtle.turn(?angle)] }` where `?angle` has expected type `num`. Provide the replacement expression for `?angle` to draw a 36-step 170-degree star.",
    verifyText: (out) => out.trim() === "170",
  },
];

// Validated-boundary JS baselines (equivalent input/bounds checks to Simon's checked boundary)
export const VALIDATED_JS_W1 = `export function draw(e) {
  if (!e || typeof e.steps !== "number" || !Number.isInteger(e.steps) || e.steps < 0 || e.steps > 1000) {
    throw new Error("Invalid steps");
  }
  const actions = [
    { capability: "turtle.pen", args: [true] },
    { capability: "turtle.color", args: ["ink"] },
  ];
  for (let i = 0; i < e.steps; i++) {
    const len = 40 + (i % 4) * 15;
    actions.push({ capability: "turtle.forward", args: [len] });
    actions.push({ capability: "turtle.turn", args: [170] });
  }
  return actions;
}
`;

export const VALIDATED_JS_W2 = `export function render(e) {
  if (!e || !Number.isFinite(e.bpm) || !Number.isFinite(e.axis) || !Number.isFinite(e.shift) || !Array.isArray(e.notes)) {
    throw new Error("Invalid render event");
  }
  const actions = [{ capability: "music.tempo", args: [Math.min(Math.max(e.bpm, 20), 300)] }];
  for (const n of e.notes) {
    if (!n || !Number.isFinite(n.pitch) || !Number.isFinite(n.start) || !Number.isFinite(n.dur) || !Number.isFinite(n.vel)) {
      throw new Error("Invalid note");
    }
    const clamped = Math.min(Math.max(2 * e.axis - n.pitch + e.shift, 21), 108);
    actions.push({ capability: "music.note", args: [clamped, n.start, n.dur, n.vel] });
  }
  return actions;
}
`;

export const VALIDATED_JS_W3 = `export function click(s, e) {
  if (!s || !Number.isFinite(s.count) || !Number.isFinite(s.min) || !Number.isFinite(s.max) || s.min > s.max) {
    throw new Error("Invalid state");
  }
  if (!e || typeof e.op !== "string" || !Number.isFinite(e.delta)) throw new Error("Invalid event");
  const raw = e.op === "add" ? s.count + e.delta : e.op === "reset" ? 0 : s.count;
  const nextCount = Math.min(Math.max(raw, s.min), s.max);
  const tone = nextCount === s.max || nextCount === s.min ? "warn" : "ok";
  return {
    state: { count: nextCount, min: s.min, max: s.max },
    actions: [
      { capability: "ui.text", args: ["counter_value", String(nextCount)] },
      { capability: "ui.badge", args: ["bounds", "clamped", tone] },
      { capability: "ui.enable", args: ["dec", nextCount > s.min] },
      { capability: "ui.enable", args: ["inc", nextCount < s.max] },
    ],
  };
}
`;

export const VALIDATED_JS_W4 = `export function simulate(s, e) {
  if (!s || !Number.isFinite(s.pos) || !Number.isFinite(s.vel) || !Number.isFinite(s.energy) || !Number.isFinite(s.step)) {
    throw new Error("Invalid state");
  }
  if (!e || !Number.isInteger(e.steps) || e.steps < 0 || !Number.isFinite(e.dt) || !Number.isFinite(e.k) || !Number.isFinite(e.damping)) {
    throw new Error("Invalid event");
  }
  let { pos, vel, energy, step } = s;
  for (let i = 0; i < e.steps; i++) {
    const acc = -e.k * pos - e.damping * vel;
    vel = vel + acc * e.dt;
    pos = pos + vel * e.dt;
    energy = 0.5 * e.k * pos * pos + 0.5 * vel * vel;
    step += 1;
  }
  return {
    state: { pos, vel, energy, step },
    actions: [
      { capability: "data.emit", args: ["sim", { label: "pos_milli", value: Math.round(pos * 1000) }] },
      { capability: "data.emit", args: ["sim", { label: "energy_milli", value: Math.round(energy * 1000) }] },
    ],
  };
}
`;

export const VALIDATED_JS_W5 = `export function summarize(e) {
  if (!e || !Array.isArray(e.items) || !Number.isFinite(e.discount)) throw new Error("Invalid event");
  let count = 0, total = 0, max_subtotal = 0;
  const names = [];
  for (const it of e.items) {
    if (!it || typeof it.name !== "string" || typeof it.active !== "boolean" || !Number.isFinite(it.price) || !Number.isFinite(it.qty)) {
      throw new Error("Invalid item");
    }
    if (it.active && it.qty > 0) {
      const subtotal = Math.round(it.price * it.qty * (1 - e.discount) * 100) / 100;
      count += 1;
      total = Math.round((total + subtotal) * 100) / 100;
      max_subtotal = Math.max(max_subtotal, subtotal);
      names.push(it.name);
    }
  }
  return {
    state: { count, total, max_subtotal, names },
    actions: [
      { capability: "data.emit", args: ["billing", { label: "count", value: count }] },
      { capability: "data.emit", args: ["billing", { label: "total_cents", value: Math.round(total * 100) }] },
    ],
  };
}
`;

export function verifyGenerationTask(
  taskId: string,
  checked: import("../src/core/types.js").CheckedProgram,
  planFn: typeof import("../src/core/eval.js").plan
): { ok: boolean; reason?: string } {
  if (checked.status !== "valid") return { ok: false, reason: `status=${checked.status}` };
  if (taskId === "G-W1") {
    const p = planFn(checked, "draw", { steps: W1_STEPS }, null);
    if (!p.ok) return { ok: false, reason: p.error.code };
    const exp = oracleW1(W1_STEPS).actions;
    const got = p.actions.map((a) => ({ capability: a.capability, args: a.args }));
    return JSON.stringify(got) === JSON.stringify(exp) ? { ok: true } : { ok: false, reason: "W1 output mismatch" };
  }
  if (taskId === "G-W2") {
    const p = planFn(checked, "render", W2_INPUT, null);
    if (!p.ok) return { ok: false, reason: p.error.code };
    const exp = oracleW2(W2_INPUT).actions;
    const got = p.actions.map((a) => ({ capability: a.capability, args: a.args }));
    return JSON.stringify(got) === JSON.stringify(exp) ? { ok: true } : { ok: false, reason: "W2 output mismatch" };
  }
  if (taskId === "G-W3") {
    let s: unknown = W3_INITIAL_STATE;
    let o = W3_INITIAL_STATE;
    for (const ev of W3_EVENTS) {
      const p = planFn(checked, "click", ev, s);
      if (!p.ok) return { ok: false, reason: p.error.code };
      const exp = oracleW3Step(o, ev);
      if (JSON.stringify(p.state) !== JSON.stringify(exp.state)) return { ok: false, reason: "W3 state mismatch" };
      s = p.state;
      o = exp.state;
    }
    return { ok: true };
  }
  if (taskId === "G-W4") {
    const p = planFn(checked, "simulate", W4_EVENT, W4_INITIAL_STATE);
    if (!p.ok) return { ok: false, reason: p.error.code };
    const exp = oracleW4(W4_INITIAL_STATE, W4_EVENT);
    const st = p.state as typeof exp.state;
    const ok = Math.abs(st.pos - exp.state.pos) < 1e-12 && Math.abs(st.vel - exp.state.vel) < 1e-12;
    return ok ? { ok: true } : { ok: false, reason: "W4 state mismatch" };
  }
  if (taskId === "G-W5") {
    const p = planFn(checked, "summarize", W5_EVENT, null);
    if (!p.ok) return { ok: false, reason: p.error.code };
    const exp = oracleW5(W5_EVENT);
    return JSON.stringify(p.state) === JSON.stringify(exp.state) ? { ok: true } : { ok: false, reason: "W5 state mismatch" };
  }
  return { ok: true };
}
