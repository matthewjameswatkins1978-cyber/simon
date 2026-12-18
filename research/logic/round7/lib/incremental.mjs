// SIMON-LOGIC-007 prototype P1: content-addressed incremental evaluation with bounded memoisation.
// Research only. Pure deterministic workload model; no production imports.
//
// Key idea (Unison-style function hashing + Salsa/Adapton-style demand-driven reuse):
//   node content key = sha256(opDigest + ordered dep content keys)
// A node's value is a pure function of its content key, so invalidation is implicit:
// a changed subtree yields new keys (miss -> recompute); an unchanged subtree yields the
// same keys (hit -> reuse); a revert (ABA) returns to the old keys and re-hits the cache.
import { createHash } from "node:crypto";

export function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
export function valueDigest(value) {
  return sha256(stableStringify(value));
}
export function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
}

// ---------------- deterministic op vocabulary ----------------
export const OPS = {
  add: { cost: 1, apply: (a, b) => a + b },
  mul: { cost: 1, apply: (a, b) => a * b },
  sub: { cost: 1, apply: (a, b) => a - b },
  neg: { cost: 1, apply: (a) => -a },
  square: { cost: 1, apply: (a) => a * a },
  sumList: { cost: 3, apply: (xs) => xs.reduce((s, x) => s + x, 0) },
  scaleList: { cost: 3, apply: (xs, k) => xs.map((x) => x * k) },
  filterGt: { cost: 3, apply: (xs, t) => xs.filter((x) => x > t) },
  sortNums: { cost: 5, apply: (xs) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) },
  concatText: { cost: 2, apply: (a, b) => String(a) + String(b) },
  textLen: { cost: 1, apply: (a) => String(a).length },
  pair: { cost: 1, apply: (a, b) => [a, b] },
  hashMix: { cost: 4, apply: (a, b) => sha256(stableStringify([a, b])).slice(0, 16) },
  // Heavy deterministic op: sorts a 4000-element seeded array (models expensive pure compute).
  heavySort: {
    cost: 200,
    apply: (a, b) => {
      const seed = (Math.abs(Math.trunc(a ?? 0)) * 2654435761 + (b ?? 0)) >>> 0;
      const arr = new Array(4000);
      for (let i = 0; i < 4000; i++) arr[i] = (seed + i * 2654435761) % 65536;
      arr.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
      return arr[3999];
    },
  },
  // Deterministic failure op: fails when argument is negative (models a real failing branch).
  requireNonNeg: { cost: 1, apply: (a) => { if (a < 0) throw new Error("OP_FAIL:requireNonNeg"); return a; } },
};

export function opDigestOf(spec) {
  return sha256(`${spec.op}(${(spec.params ?? []).map((p) => stableStringify(p)).join(",")})`);
}

// ---------------- workload graph ----------------
// node = { id, kind: "input" | "compute", deps: [ids], spec: { op, params }, cost }
export function topoOrder(graph) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const order = [];
  const state = new Map();
  const visit = (id) => {
    const s = state.get(id);
    if (s === "done") return;
    if (s === "visiting") throw new Error(`GRAPH_CYCLE:${id}`);
    state.set(id, "visiting");
    for (const d of byId.get(id)?.deps ?? []) visit(d);
    state.set(id, "done");
    order.push(id);
  };
  for (const n of graph.nodes) visit(n.id);
  return order;
}
export function reverseClosure(graph, roots) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const needed = new Set();
  const stack = [...roots];
  while (stack.length) {
    const id = stack.pop();
    if (needed.has(id)) continue;
    needed.add(id);
    for (const d of byId.get(id)?.deps ?? []) stack.push(d);
  }
  return needed;
}
export function applyNode(node, depValues, inputs) {
  if (node.kind === "input") return inputs.get(node.id);
  const spec = node.spec;
  const args = node.deps.map((d) => depValues.get(d));
  for (const p of spec.params ?? []) args.push(p);
  return OPS[spec.op].apply(...args);
}

// Seeded PRNG (mulberry32) for reproducible graphs and edit schedules.
export function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateGraph({ seed, layers, width, inputCount, failRate = 0, ops = null }) {
  const rng = mulberry32(seed);
  const nodes = [];
  for (let i = 0; i < inputCount; i++) nodes.push({ id: `in${i}`, kind: "input", deps: [], spec: { op: "id" }, cost: 1 });
  let prev = nodes.map((n) => n.id);
  const computeOps = ops ?? ["add", "mul", "sub", "neg", "square", "sumList", "scaleList", "filterGt", "concatText", "textLen", "pair", "hashMix", "requireNonNeg"];
  for (let l = 0; l < layers; l++) {
    const cur = [];
    for (let w = 0; w < width; w++) {
      const depCount = 1 + Math.floor(rng() * Math.min(3, prev.length));
      const deps = [];
      for (let k = 0; k < depCount; k++) {
        const pick = prev[Math.floor(rng() * prev.length)];
        if (!deps.includes(pick)) deps.push(pick);
      }
      const op = computeOps[Math.floor(rng() * computeOps.length)];
      const id = `n${l}_${w}`;
      nodes.push({ id, kind: "compute", deps, spec: { op }, cost: OPS[op].cost });
      cur.push(id);
    }
    prev = cur;
  }
  return { nodes, failRate };
}
export function initialInputs(graph, seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const inputs = new Map();
  for (const n of graph.nodes) {
    if (n.kind !== "input") continue;
    inputs.set(n.id, Math.floor(rng() * 20) - 2);
  }
  return inputs;
}

// ---------------- reference evaluator (oracle) ----------------
export function evaluateFull(graph, inputs, roots = null, maxWork = Infinity) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const order = topoOrder(graph);
  const needed = roots ? reverseClosure(graph, roots) : new Set(order);
  const values = new Map();
  const errors = [];
  let workUnits = 0;
  for (const id of order) {
    if (!needed.has(id)) continue;
    const node = byId.get(id);
    if (workUnits + node.cost > maxWork) {
      errors.push({ nodeId: id, code: "WORK_BUDGET_EXHAUSTED", topoIndex: order.indexOf(id) });
      break;
    }
    const failedDep = node.deps.find((d) => errors.some((e) => e.nodeId === d));
    if (failedDep) {
      errors.push({ nodeId: id, code: `DEP_FAILED:${failedDep}`, topoIndex: order.indexOf(id) });
      continue;
    }
    workUnits += node.cost;
    try {
      values.set(id, applyNode(node, values, inputs));
    } catch (e) {
      errors.push({ nodeId: id, code: e.message.startsWith("OP_FAIL:") ? e.message : "OP_FAIL:unknown", topoIndex: order.indexOf(id) });
    }
  }
  errors.sort((a, b) => a.topoIndex - b.topoIndex || (a.nodeId < b.nodeId ? -1 : 1));
  return { values, errors: errors.map(({ nodeId, code }) => ({ nodeId, code })), workUnits };
}

// ---------------- baseline 1: full recompute (already above) ----------------
// ---------------- baseline 2: dirty-flag propagation (correct, ABA-unsafe performance) ----------------
export class DirtyEngine {
  constructor(graph) {
    this.graph = graph;
    this.byId = new Map(graph.nodes.map((n) => [n.id, n]));
    this.order = topoOrder(graph);
    this.revDeps = new Map();
    for (const n of graph.nodes) {
      for (const d of n.deps) {
        if (!this.revDeps.has(d)) this.revDeps.set(d, []);
        this.revDeps.get(d).push(n.id);
      }
    }
    this.values = new Map();
    this.dirty = new Set(graph.nodes.map((n) => n.id));
    this.inputs = new Map();
    this.workUnits = 0;
  }
  update(inputs) {
    for (const [id, v] of inputs) {
      if (this.inputs.get(id) !== v) {
        this.inputs.set(id, v);
        this.markDirty(id);
      }
    }
    return this;
  }
  markDirty(id) {
    if (this.dirty.has(id)) return;
    this.dirty.add(id);
    for (const r of this.revDeps.get(id) ?? []) this.markDirty(r);
  }
  evaluate(roots = null) {
    const needed = roots ? reverseClosure(this.graph, roots) : new Set(this.order);
    const values = new Map(this.values);
    const errors = [];
    let workUnits = 0;
    let recomputed = 0;
    for (const id of this.order) {
      if (!needed.has(id)) continue;
      const node = this.byId.get(id);
      const failedDep = node.deps.find((d) => errors.some((e) => e.nodeId === d));
      if (failedDep) {
        errors.push({ nodeId: id, code: `DEP_FAILED:${failedDep}`, topoIndex: this.order.indexOf(id) });
        this.dirty.delete(id);
        values.delete(id); // a failed node must not leave a stale value behind
        continue;
      }
      if (!this.dirty.has(id) && values.has(id)) continue;
      workUnits += node.cost;
      recomputed++;
      try {
        values.set(id, applyNode(node, values, this.inputs));
        this.dirty.delete(id);
      } catch (e) {
        errors.push({ nodeId: id, code: e.message.startsWith("OP_FAIL:") ? e.message : "OP_FAIL:unknown", topoIndex: this.order.indexOf(id) });
        this.dirty.delete(id);
        values.delete(id); // failed node: value undefined, never stale
      }
    }
    this.values = values;
    this.workUnits += workUnits;
    errors.sort((a, b) => a.topoIndex - b.topoIndex || (a.nodeId < b.nodeId ? -1 : 1));
    return { values, errors: errors.map(({ nodeId, code }) => ({ nodeId, code })), workUnits, recomputed };
  }
}

// ---------------- negative baseline 3: name-keyed memo, no invalidation (stale) ----------------
export class NameMemoEngine {
  constructor(graph) {
    this.graph = graph;
    this.byId = new Map(graph.nodes.map((n) => [n.id, n]));
    this.order = topoOrder(graph);
    this.values = new Map();
    this.inputs = new Map();
    this.workUnits = 0;
  }
  update(inputs) {
    for (const [id, v] of inputs) this.inputs.set(id, v);
    return this;
  }
  evaluate(roots = null) {
    const needed = roots ? reverseClosure(this.graph, roots) : new Set(this.order);
    const values = new Map();
    const errors = [];
    let workUnits = 0;
    for (const id of this.order) {
      if (!needed.has(id)) continue;
      const node = this.byId.get(id);
      if (this.values.has(id)) {
        values.set(id, this.values.get(id));
        continue;
      }
      const failedDep = node.deps.find((d) => errors.some((e) => e.nodeId === d));
      if (failedDep) {
        errors.push({ nodeId: id, code: `DEP_FAILED:${failedDep}`, topoIndex: this.order.indexOf(id) });
        continue;
      }
      workUnits += node.cost;
      try {
        const v = applyNode(node, values, this.inputs);
        values.set(id, v);
        this.values.set(id, v);
      } catch (e) {
        errors.push({ nodeId: id, code: e.message.startsWith("OP_FAIL:") ? e.message : "OP_FAIL:unknown", topoIndex: this.order.indexOf(id) });
      }
    }
    errors.sort((a, b) => a.topoIndex - b.topoIndex || (a.nodeId < b.nodeId ? -1 : 1));
    return { values, errors: errors.map(({ nodeId, code }) => ({ nodeId, code })), workUnits };
  }
}

// ---------------- prototype: content-addressed engine with bounded LRU memo ----------------
export class ContentAddressedEngine {
  constructor(graph, options = {}) {
    this.graph = graph;
    this.byId = new Map(graph.nodes.map((n) => [n.id, n]));
    this.order = topoOrder(graph);
    this.orderIndex = new Map(this.order.map((id, i) => [id, i]));
    this.inputs = new Map();
    this.maxEntries = options.maxEntries ?? Infinity;
    this.maxBytes = options.maxBytes ?? Infinity;
    this.cache = new Map(); // contentKey -> { value, bytes, seq }
    this.lruSeq = 0;
    this.stats = { cacheHits: 0, cacheMisses: 0, hashesComputed: 0, evictions: 0, bytes: 0 };
    this.nodeKeys = new Map(); // id -> contentKey (last seen)
    this.opDigests = new Map(graph.nodes.map((n) => [n.id, opDigestOf(n.spec)]));
    this._run = 0;
    this._cancelled = false;
  }
  update(inputs) {
    for (const [id, v] of inputs) this.inputs.set(id, v);
    return this;
  }
  cancel() {
    this._cancelled = true;
  }
  _contentKey(node, depKeys) {
    this.stats.hashesComputed++;
    if (node.kind === "input") return sha256(`input:${valueDigest(this.inputs.get(node.id))}`);
    return sha256(`${this.opDigests.get(node.id)}[${depKeys.join(",")}]`);
  }
  _cachePut(key, value) {
    const bytes = Math.max(1, stableStringify(value).length);
    this.cache.set(key, { value, bytes, seq: this.lruSeq++ });
    this.stats.bytes += bytes;
    while ((this.maxEntries !== Infinity && this.cache.size > this.maxEntries) || (this.maxBytes !== Infinity && this.stats.bytes > this.maxBytes)) {
      let victimKey = null;
      let victimSeq = Infinity;
      for (const [k, e] of this.cache) {
        if (e.seq < victimSeq) {
          victimSeq = e.seq;
          victimKey = k;
        }
      }
      if (victimKey === null) break;
      this.stats.bytes -= this.cache.get(victimKey).bytes;
      this.cache.delete(victimKey);
      this.stats.evictions++;
    }
  }
  _cacheGet(key) {
    const e = this.cache.get(key);
    if (e === undefined) return undefined;
    e.seq = this.lruSeq++;
    return e.value;
  }
  evaluate(roots = null) {
    const needed = roots ? reverseClosure(this.graph, roots) : new Set(this.order);
    this._run++;
    const runId = this._run;
    // Cancellation applies to the in-flight run only; a fresh evaluate() is never pre-cancelled.
    this._cancelled = false;
    const values = new Map();
    const keyOf = new Map();
    const errors = [];
    let workUnits = 0;
    for (const id of this.order) {
      if (!needed.has(id)) continue;
      if (this._cancelled) throw new Error("RUN_CANCELLED");
      const node = this.byId.get(id);
      const failedDep = node.deps.find((d) => errors.some((e) => e.nodeId === d));
      if (failedDep) {
        errors.push({ nodeId: id, code: `DEP_FAILED:${failedDep}`, topoIndex: this.orderIndex.get(id) });
        continue;
      }
      const depKeys = node.deps.map((d) => keyOf.get(d));
      const key = this._contentKey(node, depKeys);
      keyOf.set(id, key);
      this.nodeKeys.set(id, key);
      const hit = this._cacheGet(key);
      if (hit !== undefined) {
        this.stats.cacheHits++;
        values.set(id, hit);
        continue;
      }
      this.stats.cacheMisses++;
      workUnits += node.cost;
      try {
        const v = applyNode(node, values, this.inputs);
        values.set(id, v);
        this._cachePut(key, v);
      } catch (e) {
        errors.push({ nodeId: id, code: e.message.startsWith("OP_FAIL:") ? e.message : "OP_FAIL:unknown", topoIndex: this.orderIndex.get(id) });
      }
    }
    errors.sort((a, b) => a.topoIndex - b.topoIndex || (a.nodeId < b.nodeId ? -1 : 1));
    if (runId !== this._run) throw new Error("RUN_SUPERSEDED");
    return {
      values,
      errors: errors.map(({ nodeId, code }) => ({ nodeId, code })),
      workUnits,
      stats: { ...this.stats, keyHashes: this.stats.hashesComputed },
    };
  }
}

// ---------------- deterministic parallel scheduling (simulated workers) ----------------
// Pure + content-keyed nodes make completion order irrelevant to values and error order;
// this simulator proves the merge rule: results/errors are canonicalised before return.
export function evaluateParallelSim(graph, inputs, { workers = 4, shuffleSeed = 1, roots = null } = {}) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const order = topoOrder(graph);
  const orderIndex = new Map(order.map((id, i) => [id, i]));
  const needed = roots ? reverseClosure(graph, roots) : new Set(order);
  const values = new Map();
  const errors = [];
  const rng = mulberry32(shuffleSeed);
  let workUnits = 0;
  const pending = order.filter((id) => needed.has(id));
  const done = new Set();
  while (pending.length) {
    const ready = pending.filter((id) => byId.get(id).deps.every((d) => done.has(d) || errors.some((e) => e.nodeId === d)));
    if (ready.length === 0) throw new Error("SCHEDULE_STALLED");
    // Simulate unordered worker completion within the ready wave.
    const wave = ready.slice(0, workers);
    for (let i = wave.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [wave[i], wave[j]] = [wave[j], wave[i]];
    }
    for (const id of wave) {
      const node = byId.get(id);
      const failedDep = node.deps.find((d) => errors.some((e) => e.nodeId === d));
      if (failedDep) errors.push({ nodeId: id, code: `DEP_FAILED:${failedDep}`, topoIndex: orderIndex.get(id) });
      else {
        workUnits += node.cost;
        try {
          values.set(id, applyNode(node, values, inputs));
        } catch (e) {
          errors.push({ nodeId: id, code: e.message.startsWith("OP_FAIL:") ? e.message : "OP_FAIL:unknown", topoIndex: orderIndex.get(id) });
        }
      }
      done.add(id);
      pending.splice(pending.indexOf(id), 1);
    }
  }
  errors.sort((a, b) => a.topoIndex - b.topoIndex || (a.nodeId < b.nodeId ? -1 : 1));
  return { values, errors: errors.map(({ nodeId, code }) => ({ nodeId, code })), workUnits };
}

export function sameValues(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (!b.has(k) || stableStringify(b.get(k)) !== stableStringify(v)) return false;
  return true;
}
export function sameErrors(a, b) {
  return stableStringify(a) === stableStringify(b);
}
