/**
 * Isolated Lisp-inspired composition spike (SIMON-002).
 * Tests pipeline threading (|>), record field shorthand ({ a, b }),
 * immutable record update ({ ..rec, k: v }), and cross-media pattern primitives
 * (cycle, zipWith, scan) without altering Simon Core's canonical language.
 */

export function desugarPipelines(source: string): string {
  // Desugars `lhs |> fn(arg1, ...)` into `fn(lhs, arg1, ...)` with balanced parentheses
  return source
    .split("\n")
    .map((line) => {
      let cur = line;
      while (cur.includes("|>")) {
        const pipeIdx = cur.indexOf("|>");
        // Find lhs start on this line (after `= ` or line start)
        const eqIdx = cur.lastIndexOf("=", pipeIdx);
        const lhsStart = eqIdx !== -1 ? eqIdx + 1 : 0;
        const lhs = cur.slice(lhsStart, pipeIdx).trim();
        const afterPipe = cur.slice(pipeIdx + 2).trimStart();
        const openIdx = afterPipe.indexOf("(");
        if (openIdx === -1) break;
        let depth = 0;
        let closeIdx = -1;
        for (let k = openIdx; k < afterPipe.length; k++) {
          if (afterPipe[k] === "(") depth++;
          else if (afterPipe[k] === ")") {
            depth--;
            if (depth === 0) {
              closeIdx = k;
              break;
            }
          }
        }
        if (closeIdx === -1) break;
        const fnName = afterPipe.slice(0, openIdx).trim();
        const args = afterPipe.slice(openIdx + 1, closeIdx).trim();
        const call = args.length > 0 ? `${fnName}(${lhs}, ${args})` : `${fnName}(${lhs})`;
        const prefix = eqIdx !== -1 ? cur.slice(0, eqIdx + 1) + " " : "";
        cur = prefix + call + afterPipe.slice(closeIdx + 1);
      }
      return cur;
    })
    .join("\n");
}

export function desugarRecordShorthand(source: string): string {
  // Expands `{ state, actions }` -> `{ state: state, actions: actions }` inside record literals
  return source.replace(/\{([^{}\n]+)\}/g, (full, inner: string) => {
    // Skip type-like blocks or things containing `let ` or `if ` or `;`
    if (/\blet\b|\bif\b|\belse\b/.test(inner)) return full;
    // Only rewrite if at least one comma-separated bare identifier exists alongside `:` or bare idents
    const parts = inner.split(",").map((s) => s.trim());
    if (parts.length === 0) return full;
    const allValid = parts.every(
      (p) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(p) || /^[a-zA-Z_][a-zA-Z0-9_]*\s*:/.test(p)
    );
    if (!allValid) return full;
    const expanded = parts.map((p) => (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(p) ? `${p}: ${p}` : p));
    return `{ ${expanded.join(", ")} }`;
  });
}

export function desugarRecordUpdate(
  source: string,
  schemas: Readonly<Record<string, readonly string[]>>
): string {
  // Expands `{ ..s, field: expr }` using known schema keys for `s`
  return source.replace(
    /\{\s*\.\.([a-zA-Z_][a-zA-Z0-9_]*)\s*,\s*([^}]+)\}/g,
    (full, base: string, rest: string) => {
      const fields = schemas[base];
      if (!fields) return full;
      const overrides = new Map<string, string>();
      for (const part of rest.split(",")) {
        const idx = part.indexOf(":");
        if (idx === -1) continue;
        overrides.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
      }
      const merged = fields.map((f) => `${f}: ${overrides.get(f) ?? `${base}.${f}`}`);
      return `{ ${merged.join(", ")} }`;
    }
  );
}

export function desugarLispSpike(
  source: string,
  schemas: Readonly<Record<string, readonly string[]>> = {}
): string {
  return desugarRecordShorthand(desugarRecordUpdate(desugarPipelines(source), schemas));
}

// --- Cross-media pattern primitives (pure prototype) ---

export function cyclePattern<T>(pattern: readonly T[], count: number): readonly T[] {
  if (pattern.length === 0 || count <= 0) return [];
  const out: T[] = [];
  for (let i = 0; i < count; i++) {
    out.push(pattern[i % pattern.length]!);
  }
  return Object.freeze(out);
}

export function zipWith<A, B, R>(
  a: readonly A[],
  b: readonly B[],
  fn: (x: A, y: B, index: number) => R
): readonly R[] {
  const n = Math.min(a.length, b.length);
  const out: R[] = [];
  for (let i = 0; i < n; i++) out.push(fn(a[i]!, b[i]!, i));
  return Object.freeze(out);
}

export function scanList<T, Acc>(
  list: readonly T[],
  init: Acc,
  fn: (acc: Acc, item: T) => Acc
): readonly Acc[] {
  const out: Acc[] = [];
  let acc = init;
  for (const item of list) {
    acc = fn(acc, item);
    out.push(acc);
  }
  return Object.freeze(out);
}

/**
 * Demonstrates one shared numeric pattern driving three distinct media domains:
 * Turtle graphics segments, MIDI musical notes, and animation keyframes.
 */
export function runCrossMediaPatternDemo(basePattern: readonly number[], steps: number) {
  const seq = cyclePattern(basePattern, steps);
  const turtleActions = seq.flatMap((v) => [
    { capability: "turtle.forward", args: [40 + v * 15] },
    { capability: "turtle.turn", args: [170] },
  ]);
  const musicActions = zipWith(seq, Array.from({ length: steps }, (_, i) => i * 0.5), (v, t) => ({
    capability: "music.note",
    args: [60 + v * 2, t, 0.45, 0.85],
  }));
  const animationKeyframes = zipWith(seq, Array.from({ length: steps }, (_, i) => i * 100), (v, ms) => ({
    tMs: ms,
    scale: 1 + v * 0.15,
    hueDeg: (v * 60) % 360,
  }));
  return { seq, turtleActions, musicActions, animationKeyframes };
}

// Experimental W1-W5 rewrites using pipeline + shorthand + record-update syntax
export const LISP_SPIKE_W1 = `fn star_step(i: num) -> list<action> {
  [turtle.forward(40 + (i % 4) * 15), turtle.turn(170)]
}
on draw(e: { steps: num }) -> list<action> {
  let body = range(0, e.steps) |> map(star_step) |> flatten()
  concat([turtle.pen(true), turtle.color("ink")], body)
}
`;

export const LISP_SPIKE_W2 = `type NoteIn = { pitch: num, start: num, dur: num, vel: num }
fn xform(n: NoteIn, c: { axis: num, shift: num }) -> action {
  music.note(clamp(2 * c.axis - n.pitch + c.shift, 21, 108), n.start, n.dur, n.vel)
}
on render(e: { bpm: num, axis: num, shift: num, notes: list<NoteIn> }) -> list<action> {
  let body = map_ctx(e.notes, { axis: e.axis, shift: e.shift }, xform)
  concat([music.tempo(e.bpm)], body)
}
`;

export const LISP_SPIKE_W3 = `type State = { count: num, min: num, max: num }
on click(s: State, e: { op: text, delta: num }) -> { state: State, actions: list<action> } {
  let raw = if e.op == "add" { s.count + e.delta } else { if e.op == "reset" { 0 } else { s.count } }
  let c = clamp(raw, s.min, s.max)
  let state = { ..s, count: c }
  let tone = if c == s.max || c == s.min { "warn" } else { "ok" }
  let actions = [ui.text("counter_value", num_to_text(c)), ui.badge("bounds", "clamped", tone), ui.enable("dec", c > s.min), ui.enable("inc", c < s.max)]
  { state, actions }
}
`;

export const LISP_SPIKE_W4 = `type SimState = { pos: num, vel: num, energy: num, step: num }
fn sim_step(s: SimState, p: { dt: num, k: num, damping: num }) -> SimState {
  let vel = s.vel + (-p.k * s.pos - p.damping * s.vel) * p.dt
  let pos = s.pos + vel * p.dt
  let energy = 0.5 * p.k * pos * pos + 0.5 * vel * vel
  let step = s.step + 1
  { pos, vel, energy, step }
}
on simulate(s: SimState, e: { steps: num, dt: num, k: num, damping: num }) -> { state: SimState, actions: list<action> } {
  let state = fold(repeat(e.steps, { dt: e.dt, k: e.k, damping: e.damping }), s, sim_step)
  let actions = [data.emit("sim", { label: "pos_milli", value: round(state.pos * 1000) }), data.emit("sim", { label: "energy_milli", value: round(state.energy * 1000) })]
  { state, actions }
}
`;

export const LISP_SPIKE_W5 = `type Item = { name: text, price: num, qty: num, active: bool }
type Summary = { count: num, total: num, max_subtotal: num, names: list<text> }
fn billable(it: Item) -> bool { it.active && it.qty > 0 }
fn disc(it: Item, r: num) -> { name: text, subtotal: num } {
  { name: it.name, subtotal: round(it.price * it.qty * (1 - r) * 100) / 100 }
}
fn acc_row(a: Summary, r: { name: text, subtotal: num }) -> Summary {
  { count: a.count + 1, total: round((a.total + r.subtotal) * 100) / 100, max_subtotal: max(a.max_subtotal, r.subtotal), names: concat(a.names, [r.name]) }
}
on summarize(e: { items: list<Item>, discount: num }) -> { state: Summary, actions: list<action> } {
  let state = e.items |> filter(billable) |> map_ctx(e.discount, disc) |> fold({ count: 0, total: 0, max_subtotal: 0, names: [] }, acc_row)
  let actions = [data.emit("billing", { label: "count", value: state.count }), data.emit("billing", { label: "total_cents", value: round(state.total * 100) })]
  { state, actions }
}
`;
