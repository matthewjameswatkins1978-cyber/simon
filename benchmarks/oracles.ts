/**
 * Independent correctness oracles for Workloads W1-W6.
 * Contains zero imports from Simon's interpreter or checker.
 */

export interface OracleAction {
  readonly capability: string;
  readonly args: readonly unknown[];
}

export const W1_STEPS = 36;

export function oracleW1(steps = W1_STEPS) {
  const actions: OracleAction[] = [
    { capability: "turtle.pen", args: [true] },
    { capability: "turtle.color", args: ["ink"] },
  ];
  let x = 0;
  let y = 0;
  let heading = 0;
  const segments: { x1: number; y1: number; x2: number; y2: number; color: string }[] = [];

  for (let i = 0; i < steps; i++) {
    const len = 40 + (i % 4) * 15;
    actions.push({ capability: "turtle.forward", args: [len] });
    const rad = (heading * Math.PI) / 180;
    const nx = x + len * Math.cos(rad);
    const ny = y + len * Math.sin(rad);
    segments.push({ x1: x, y1: y, x2: nx, y2: ny, color: "ink" });
    x = nx;
    y = ny;

    actions.push({ capability: "turtle.turn", args: [170] });
    heading = (heading + 170) % 360;
  }

  return { actions, segments, finalPose: { x, y, heading } };
}

export const W2_INPUT = {
  bpm: 120,
  axis: 67,
  shift: 5,
  notes: [
    { pitch: 60, start: 0, dur: 0.5, vel: 0.8 },
    { pitch: 64, start: 0.5, dur: 0.5, vel: 0.8 },
    { pitch: 67, start: 1.0, dur: 0.5, vel: 0.9 },
    { pitch: 72, start: 1.5, dur: 0.5, vel: 0.9 },
    { pitch: 76, start: 2.0, dur: 0.5, vel: 0.85 },
    { pitch: 79, start: 2.5, dur: 0.5, vel: 0.85 },
    { pitch: 120, start: 3.0, dur: 0.5, vel: 0.7 },
    { pitch: 10, start: 3.5, dur: 0.5, vel: 0.7 },
  ],
};

export function oracleW2(input = W2_INPUT) {
  const actions: OracleAction[] = [{ capability: "music.tempo", args: [input.bpm] }];
  const notes: { pitch: number; start: number; duration: number; velocity: number }[] = [];
  for (const n of input.notes) {
    const inverted = 2 * input.axis - n.pitch;
    const shifted = inverted + input.shift;
    const pitch = Math.min(Math.max(shifted, 21), 108);
    actions.push({ capability: "music.note", args: [pitch, n.start, n.dur, n.vel] });
    notes.push({ pitch, start: n.start, duration: n.dur, velocity: n.vel });
  }
  return { tempo: input.bpm, actions, notes };
}

export const W3_INITIAL_STATE = { count: 0, min: -2, max: 10 };
export const W3_EVENTS = [
  { op: "add", delta: 3 },
  { op: "add", delta: 10 },
  { op: "add", delta: -4 },
  { op: "noop", delta: 99 },
  { op: "reset", delta: 0 },
  { op: "add", delta: -5 },
];

export function oracleW3Step(
  state: { count: number; min: number; max: number },
  event: { op: string; delta: number }
) {
  const raw =
    event.op === "add"
      ? state.count + event.delta
      : event.op === "reset"
        ? 0
        : state.count;
  const count = Math.min(Math.max(raw, state.min), state.max);
  const nextState = { count, min: state.min, max: state.max };
  const tone = count === state.max || count === state.min ? "warn" : "ok";
  const actions: OracleAction[] = [
    { capability: "ui.text", args: ["counter_value", String(count)] },
    { capability: "ui.badge", args: ["bounds", "clamped", tone] },
    { capability: "ui.enable", args: ["dec", count > state.min] },
    { capability: "ui.enable", args: ["inc", count < state.max] },
  ];
  return { state: nextState, actions };
}

export const W4_INITIAL_STATE = { pos: 1, vel: 0, energy: 1, step: 0 };
export const W4_EVENT = { steps: 50, dt: 0.05, k: 2, damping: 0.15 };

export function oracleW4(init = W4_INITIAL_STATE, ev = W4_EVENT) {
  let pos = init.pos;
  let vel = init.vel;
  let energy = init.energy;
  let step = init.step;
  for (let i = 0; i < ev.steps; i++) {
    const acc = -ev.k * pos - ev.damping * vel;
    vel = vel + acc * ev.dt;
    pos = pos + vel * ev.dt;
    energy = 0.5 * ev.k * pos * pos + 0.5 * vel * vel;
    step += 1;
  }
  const state = { pos, vel, energy, step };
  const actions: OracleAction[] = [
    { capability: "data.emit", args: ["sim", { label: "pos_milli", value: Math.round(pos * 1000) }] },
    { capability: "data.emit", args: ["sim", { label: "energy_milli", value: Math.round(energy * 1000) }] },
  ];
  return { state, actions };
}

export const W5_EVENT = {
  discount: 0.1,
  items: [
    { name: "pen", price: 2.5, qty: 4, active: true },
    { name: "ink", price: 12.0, qty: 0, active: true },
    { name: "paper", price: 8.25, qty: 2, active: true },
    { name: "ruler", price: 5.0, qty: 3, active: false },
    { name: "compass", price: 15.5, qty: 1, active: true },
    { name: "eraser", price: 1.2, qty: 5, active: true },
    { name: "tape", price: 3.0, qty: 0, active: false },
    { name: "folder", price: 4.5, qty: 2, active: true },
  ],
};

export function oracleW5(ev = W5_EVENT) {
  let count = 0;
  let total = 0;
  let maxSubtotal = 0;
  const names: string[] = [];
  for (const it of ev.items) {
    if (it.active && it.qty > 0) {
      const subtotal = Math.round(it.price * it.qty * (1 - ev.discount) * 100) / 100;
      count += 1;
      total = Math.round((total + subtotal) * 100) / 100;
      maxSubtotal = Math.max(maxSubtotal, subtotal);
      names.push(it.name);
    }
  }
  const state = { count, total, max_subtotal: maxSubtotal, names };
  const actions: OracleAction[] = [
    { capability: "data.emit", args: ["billing", { label: "count", value: count }] },
    { capability: "data.emit", args: ["billing", { label: "total_cents", value: Math.round(total * 100) }] },
  ];
  return { state, actions };
}
