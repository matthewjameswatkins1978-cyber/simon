/**
 * Contamination-free SIMON-003 evaluation tasks across all 7 representations
 * (simon-a, simon-b, simon-c, simon-lisp, simon-ir, js-untyped, js-validated)
 * plus fair JS baselines, deterministic Mulberry32 shuffling, and Wilson 95% intervals.
 */

import vm from "node:vm";
import { check, plan } from "../src/core/index.js";
import { desugarLispSpike } from "../src/experiments/lisp_spike.js";
import { checkIr } from "../src/experiments/structured_ir.js";
import { checkCompact } from "../src/experiments/syntax_b.js";
import { checkSexp } from "../src/experiments/syntax_c_sexp.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import {
  W1_STEPS,
  W2_INPUT,
  W3_EVENTS,
  W3_INITIAL_STATE,
  W4_EVENT,
  W4_INITIAL_STATE,
  W5_EVENT,
  oracleW1,
  oracleW2,
  oracleW3Step,
  oracleW4,
  oracleW5,
} from "./oracles.js";

export type EvalTaskKind = "generation" | "comprehension" | "modification" | "hole_repair";
export type EvalRepresentation =
  | "simon-a"
  | "simon-p"
  | "simon-b"
  | "simon-c"
  | "simon-lisp"
  | "simon-ir"
  | "js-untyped"
  | "js-validated";

export interface EvalTask {
  readonly id: string;
  readonly kind: EvalTaskKind;
  readonly title: string;
  readonly prompt: string;
  readonly verifyText?: (output: string) => boolean;
}

export const SIMON_003_TASKS: readonly EvalTask[] = [
  {
    id: "G-W1",
    kind: "generation",
    title: "W1 Procedural Turtle Star",
    prompt:
      "Implement `draw(e)` taking `{ steps: num }` that emits `turtle.pen(true)`, `turtle.color(\"ink\")`, and then for `i` in `0..e.steps-1` emits `turtle.forward(40 + (i % 4) * 15)` followed by `turtle.turn(170)`.",
  },
  {
    id: "G-W2",
    kind: "generation",
    title: "W2 Musical Pattern Transform",
    prompt:
      "Implement `render(e)` taking `{ bpm, axis, shift, notes }` where each note has `{ pitch, start, dur, vel }`: emit `music.tempo(e.bpm)` followed by `music.note` for each note with pitch inverted around `e.axis` (`2 * axis - pitch`), shifted by `e.shift`, and clamped to `[21, 108]`.",
  },
  {
    id: "G-W3",
    kind: "generation",
    title: "W3 Stateful Counter Widget",
    prompt:
      "Implement stateful `click(s, e)` with `s = { count, min, max }` and `e = { op, delta }` handling `\"add\"`, `\"reset\"` (to 0), and fallback, clamping `count` to `[s.min, s.max]`, setting `tone = \"warn\"` at bounds else `\"ok\"`, and emitting `ui.text(\"counter_value\", ...)`, `ui.badge(\"bounds\", \"clamped\", tone)`, `ui.enable(\"dec\", count > min)`, `ui.enable(\"inc\", count < max)`.",
  },
  {
    id: "G-W4",
    kind: "generation",
    title: "W4 Damped Harmonic Oscillator",
    prompt:
      "Implement stateful `simulate(s, e)` with `s = { pos, vel, energy, step }` and `e = { steps, dt, k, damping }`: run `e.steps` semi-implicit Euler steps (`acc = -k*pos - damping*vel`, `vel += acc*dt`, `pos += vel*dt`, `energy = 0.5*k*pos^2 + 0.5*vel^2`, `step += 1`), and emit `data.emit(\"sim\", { label: \"pos_milli\", value: round(pos * 1000) })` and `energy_milli`.",
  },
  {
    id: "G-W5",
    kind: "generation",
    title: "W5 Structured Data Summary",
    prompt:
      "Implement `summarize(e)` with `e = { items, discount }` where items have `{ name, price, qty, active }`: keep `active && qty > 0`, compute `subtotal = round(price * qty * (1 - discount) * 100) / 100`, fold `{ count, total, max_subtotal, names }`, and emit `data.emit(\"billing\", { label: \"count\", value: count })` and `total_cents`.",
  },
  {
    id: "C1",
    kind: "comprehension",
    title: "Comprehension: Clamp + Map",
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
      "Given `s = { count: 8, min: -2, max: 10 }` and `e = { op: \"add\", delta: 5 }`, with `next_count = clamp(s.count + e.delta, s.min, s.max)` and `tone = if next_count == s.max || next_count == s.min { \"warn\" } else { \"ok\" }`, reply with JSON `{\"next_count\":...,\"tone\":...}` only.",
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
      "Modify the counter handler so `e.op == \"double\"` computes `s.count * 2` before clamping, preserving all existing `add`, `reset`, and fallback behaviors.",
  },
  {
    id: "M2",
    kind: "modification",
    title: "Modification: Minimum price filter in W5",
    prompt:
      "Modify the billing summary filter so items require `it.active && it.qty > 0 && it.price >= 2`, preserving all other aggregation and `data.emit` behavior.",
  },
  {
    id: "R1",
    kind: "hole_repair",
    title: "Hole Repair: Fill ?angle in W6",
    prompt:
      "An incomplete turtle star handler has `turtle.turn(?angle)` where `?angle` expects `num`. Provide the replacement expression for `?angle` to draw a 36-step 170-degree star.",
    verifyText: (out) => out.trim() === "170",
  },
  {
    id: "R2",
    kind: "hole_repair",
    title: "Hole Repair: Fill ?tone in W3",
    prompt:
      "In `ui.badge(\"bounds\", \"clamped\", ?tone)` where `?tone` expects `text` (enum `[\"neutral\", \"ok\", \"warn\"]`), provide the replacement expression when `next_count` is at bounds (`s.min` or `s.max`) vs otherwise.",
    verifyText: (out) => out.includes('"warn"') && out.includes('"ok"'),
  },
];

export function shuffleSeeded<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0;
  const nextRand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function wilsonInterval(successes: number, total: number, z = 1.96): { low: number; high: number } {
  if (total <= 0) return { low: 0, high: 0 };
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return {
    low: Number(Math.max(0, center - margin).toFixed(4)),
    high: Number(Math.min(1, center + margin).toFixed(4)),
  };
}

function verifyCheckedProgram(taskId: string, checked: import("../src/core/types.js").CheckedProgram): { ok: boolean; kind: "syntax" | "semantic" | "runtime" | "ok"; reason?: string } {
  if (!checked.ast) return { ok: false, kind: "syntax", reason: checked.diagnostics[0]?.message ?? "parse error" };
  if (checked.status !== "valid") return { ok: false, kind: "semantic", reason: checked.diagnostics[0]?.message ?? checked.status };

  if (taskId === "G-W1") {
    const p = plan(checked, "draw", { steps: W1_STEPS }, null);
    if (!p.ok) return { ok: false, kind: "runtime", reason: p.error.code };
    const exp = oracleW1(W1_STEPS).actions;
    const got = p.actions.map((a) => ({ capability: a.capability, args: a.args }));
    return JSON.stringify(got) === JSON.stringify(exp) ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W1 output mismatch" };
  }
  if (taskId === "G-W2") {
    const p = plan(checked, "render", W2_INPUT, null);
    if (!p.ok) return { ok: false, kind: "runtime", reason: p.error.code };
    const exp = oracleW2(W2_INPUT).actions;
    const got = p.actions.map((a) => ({ capability: a.capability, args: a.args }));
    return JSON.stringify(got) === JSON.stringify(exp) ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W2 output mismatch" };
  }
  if (taskId === "G-W3" || taskId === "M1") {
    let s: unknown = W3_INITIAL_STATE;
    let o = W3_INITIAL_STATE;
    for (const ev of W3_EVENTS) {
      const p = plan(checked, "click", ev, s);
      if (!p.ok) return { ok: false, kind: "runtime", reason: p.error.code };
      const exp = oracleW3Step(o, ev);
      if (JSON.stringify(p.state) !== JSON.stringify(exp.state)) return { ok: false, kind: "runtime", reason: "W3 state mismatch" };
      s = p.state;
      o = exp.state;
    }
    if (taskId === "M1") {
      const pd = plan(checked, "click", { op: "double", delta: 0 }, { count: 4, min: -2, max: 10 });
      if (!pd.ok || (pd.state as { count: number }).count !== 8) {
        return { ok: false, kind: "runtime", reason: "M1 double op mismatch" };
      }
    }
    return { ok: true, kind: "ok" };
  }
  if (taskId === "G-W4") {
    const p = plan(checked, "simulate", W4_EVENT, W4_INITIAL_STATE);
    if (!p.ok) return { ok: false, kind: "runtime", reason: p.error.code };
    const exp = oracleW4(W4_INITIAL_STATE, W4_EVENT);
    const st = p.state as typeof exp.state;
    const ok = Math.abs(st.pos - exp.state.pos) < 1e-12 && Math.abs(st.vel - exp.state.vel) < 1e-12;
    return ok ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W4 state mismatch" };
  }
  if (taskId === "G-W5" || taskId === "M2") {
    const p = plan(checked, "summarize", W5_EVENT, null);
    if (!p.ok) return { ok: false, kind: "runtime", reason: p.error.code };
    if (taskId === "G-W5") {
      const exp = oracleW5(W5_EVENT);
      return JSON.stringify(p.state) === JSON.stringify(exp.state) ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W5 state mismatch" };
    }
    // M2: eraser (price 1.2 < 2) must be excluded -> count = 4
    const st = p.state as { count: number };
    return st.count === 4 ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: `M2 expected count 4, got ${st.count}` };
  }
  return { ok: true, kind: "ok" };
}

function verifyJsInSandbox(taskId: string, jsSource: string): { ok: boolean; kind: "syntax" | "semantic" | "runtime" | "ok"; reason?: string } {
  const cleaned = jsSource.replace(/^\s*export\s+/gm, "");
  let fn: (...args: unknown[]) => unknown;
  try {
    const ctx = vm.createContext(Object.create(null));
    const script = new vm.Script(`"use strict";\n${cleaned}\n;({ draw: typeof draw === 'function' ? draw : null, render: typeof render === 'function' ? render : null, click: typeof click === 'function' ? click : null, simulate: typeof simulate === 'function' ? simulate : null, summarize: typeof summarize === 'function' ? summarize : null })`);
    const exportsObj = script.runInContext(ctx, { timeout: 200 }) as Record<string, ((...a: unknown[]) => unknown) | null>;
    const key = taskId === "G-W1" ? "draw" : taskId === "G-W2" ? "render" : taskId === "G-W3" || taskId === "M1" ? "click" : taskId === "G-W4" ? "simulate" : "summarize";
    const found = exportsObj[key];
    if (!found) return { ok: false, kind: "semantic", reason: `Missing function '${key}'` };
    fn = found;
  } catch (e) {
    return { ok: false, kind: "syntax", reason: e instanceof Error ? e.message : String(e) };
  }

  try {
    if (taskId === "G-W1") {
      const got = fn({ steps: W1_STEPS });
      return JSON.stringify(got) === JSON.stringify(oracleW1(W1_STEPS).actions) ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W1 JS mismatch" };
    }
    if (taskId === "G-W2") {
      const got = fn(W2_INPUT);
      return JSON.stringify(got) === JSON.stringify(oracleW2(W2_INPUT).actions) ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W2 JS mismatch" };
    }
    if (taskId === "G-W3" || taskId === "M1") {
      let s = W3_INITIAL_STATE;
      let o = W3_INITIAL_STATE;
      for (const ev of W3_EVENTS) {
        const res = fn(s, ev) as { state: typeof W3_INITIAL_STATE; actions: unknown[] };
        const exp = oracleW3Step(o, ev);
        if (JSON.stringify(res.state) !== JSON.stringify(exp.state)) return { ok: false, kind: "runtime", reason: "W3 JS mismatch" };
        s = res.state;
        o = exp.state;
      }
      if (taskId === "M1") {
        const resD = fn({ count: 4, min: -2, max: 10 }, { op: "double", delta: 0 }) as { state: { count: number } };
        if (resD.state.count !== 8) return { ok: false, kind: "runtime", reason: "M1 JS mismatch" };
      }
      return { ok: true, kind: "ok" };
    }
    if (taskId === "G-W4") {
      const res = fn(W4_INITIAL_STATE, W4_EVENT) as { state: { pos: number; vel: number } };
      const exp = oracleW4(W4_INITIAL_STATE, W4_EVENT).state;
      return Math.abs(res.state.pos - exp.pos) < 1e-12 && Math.abs(res.state.vel - exp.vel) < 1e-12
        ? { ok: true, kind: "ok" }
        : { ok: false, kind: "runtime", reason: "W4 JS mismatch" };
    }
    if (taskId === "G-W5" || taskId === "M2") {
      const res = fn(W5_EVENT) as { state: { count: number } };
      if (taskId === "G-W5") {
        return JSON.stringify(res.state) === JSON.stringify(oracleW5(W5_EVENT).state) ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "W5 JS mismatch" };
      }
      return res.state.count === 4 ? { ok: true, kind: "ok" } : { ok: false, kind: "runtime", reason: "M2 JS mismatch" };
    }
    return { ok: true, kind: "ok" };
  } catch (e) {
    return { ok: false, kind: "runtime", reason: e instanceof Error ? e.message : String(e) };
  }
}

export function verifyTaskForRepresentation(
  taskId: string,
  repr: EvalRepresentation,
  candidateOutput: string
): { ok: boolean; kind: "syntax" | "semantic" | "runtime" | "ok"; reason?: string; diagnostics?: unknown } {
  const ctx = { manifest: REFERENCE_MANIFEST };
  if (repr === "js-untyped" || repr === "js-validated") {
    return verifyJsInSandbox(taskId, candidateOutput);
  }
  if (repr === "simon-ir") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(candidateOutput);
    } catch {
      return { ok: false, kind: "syntax", reason: "Invalid JSON for Simon IR" };
    }
    const checked = checkIr(parsed, ctx);
    const v = verifyCheckedProgram(taskId, checked);
    return { ...v, diagnostics: checked.diagnostics };
  }
  if (repr === "simon-b") {
    const checked = checkCompact(candidateOutput, ctx);
    const v = verifyCheckedProgram(taskId, checked);
    return { ...v, diagnostics: checked.diagnostics };
  }
  if (repr === "simon-c") {
    const checked = checkSexp(candidateOutput, ctx);
    const v = verifyCheckedProgram(taskId, checked);
    return { ...v, diagnostics: checked.diagnostics };
  }
  const source = repr === "simon-lisp" ? desugarLispSpike(candidateOutput, { s: ["count", "min", "max"] }) : candidateOutput;
  const checked = check(source, ctx);
  const v = verifyCheckedProgram(taskId, checked);
  return { ...v, diagnostics: checked.diagnostics };
}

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
