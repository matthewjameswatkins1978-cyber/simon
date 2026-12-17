/**
 * Idiomatic, concise JavaScript baselines for W1-W5 + W6 (modified W3).
 * Used for BPE token-economy comparison and verified against the same oracles.
 */

export const JS_W1 = `export function draw(e) {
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

export const JS_W2 = `export function render(e) {
  const actions = [{ capability: "music.tempo", args: [e.bpm] }];
  for (const n of e.notes) {
    const inverted = 2 * e.axis - n.pitch;
    const shifted = inverted + e.shift;
    const clamped = Math.min(Math.max(shifted, 21), 108);
    actions.push({ capability: "music.note", args: [clamped, n.start, n.dur, n.vel] });
  }
  return actions;
}
`;

export const JS_W3 = `export function click(s, e) {
  const raw = e.op === "add" ? s.count + e.delta : e.op === "reset" ? 0 : s.count;
  const nextCount = Math.min(Math.max(raw, s.min), s.max);
  const nextState = { count: nextCount, min: s.min, max: s.max };
  const tone = nextCount === s.max || nextCount === s.min ? "warn" : "ok";
  return {
    state: nextState,
    actions: [
      { capability: "ui.text", args: ["counter_value", String(nextCount)] },
      { capability: "ui.badge", args: ["bounds", "clamped", tone] },
      { capability: "ui.enable", args: ["dec", nextCount > s.min] },
      { capability: "ui.enable", args: ["inc", nextCount < s.max] },
    ],
  };
}
`;

export const JS_W4 = `export function simulate(s, e) {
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

export const JS_W5 = `export function summarize(e) {
  let count = 0, total = 0, max_subtotal = 0;
  const names = [];
  for (const it of e.items) {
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

export function runJsW1(e: { steps: number }) {
  const actions: { capability: string; args: unknown[] }[] = [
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

export function runJsW2(e: { bpm: number; axis: number; shift: number; notes: { pitch: number; start: number; dur: number; vel: number }[] }) {
  const actions: { capability: string; args: unknown[] }[] = [{ capability: "music.tempo", args: [e.bpm] }];
  for (const n of e.notes) {
    const inverted = 2 * e.axis - n.pitch;
    const shifted = inverted + e.shift;
    const clamped = Math.min(Math.max(shifted, 21), 108);
    actions.push({ capability: "music.note", args: [clamped, n.start, n.dur, n.vel] });
  }
  return actions;
}

export function runJsW3(s: { count: number; min: number; max: number }, e: { op: string; delta: number }) {
  const raw = e.op === "add" ? s.count + e.delta : e.op === "reset" ? 0 : s.count;
  const nextCount = Math.min(Math.max(raw, s.min), s.max);
  const nextState = { count: nextCount, min: s.min, max: s.max };
  const tone = nextCount === s.max || nextCount === s.min ? "warn" : "ok";
  return {
    state: nextState,
    actions: [
      { capability: "ui.text", args: ["counter_value", String(nextCount)] },
      { capability: "ui.badge", args: ["bounds", "clamped", tone] },
      { capability: "ui.enable", args: ["dec", nextCount > s.min] },
      { capability: "ui.enable", args: ["inc", nextCount < s.max] },
    ],
  };
}

export function runJsW4(s: { pos: number; vel: number; energy: number; step: number }, e: { steps: number; dt: number; k: number; damping: number }) {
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

export function runJsW5(e: { discount: number; items: { name: string; price: number; qty: number; active: boolean }[] }) {
  let count = 0, total = 0, max_subtotal = 0;
  const names: string[] = [];
  for (const it of e.items) {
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
