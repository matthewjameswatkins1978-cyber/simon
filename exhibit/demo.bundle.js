// examples/exhibit_cross_media.simon
var exhibit_cross_media_default = '// SIMON-004 Integrated Cross-Media Exhibit:\n// One Euclidean pulse pattern transformed by rotate_k, reverse_pat, and invert_pitch\n// drives (1) a 2D turtle motif, (2) a tuned musical phrase with explicit onset/rest\n// policy on an exact rational beat clock, and (3) synchronized finite animation keyframes.\n\ntype Config = {\n  hits: num,\n  steps: num,\n  rotate_k: num,\n  reverse_pat: bool,\n  invert_pitch: bool,\n  tuning: text,\n  seed: num\n}\n\ntype PulseCtx = {\n  pat: list<bool>,\n  steps: num,\n  invert_pitch: bool,\n  tuning: text,\n  hue_base: num\n}\n\nfn pulse_to_cmd(active: bool, idx: num) -> { kind: text, val: num } {\n  if active { { kind: "fwd", val: 26 + (idx % 3) * 8 } } else { { kind: "turn", val: 45 } }\n}\n\nfn pulse_pair(active: bool, idx: num) -> list<{ kind: text, val: num }> {\n  let step_cmd = pulse_to_cmd(active, idx)\n  let turn_cmd = { kind: "turn", val: if active { 135 } else { 30 } }\n  [step_cmd, turn_cmd]\n}\n\nfn idx_to_cmd(idx: num, pat: list<bool>) -> list<{ kind: text, val: num }> {\n  let active = at_or(pat, idx, false)\n  pulse_pair(active, idx)\n}\n\nfn seg_to_action(seg: { x1: num, y1: num, x2: num, y2: num }, color: text) -> action {\n  gfx.segment(seg.x1, seg.y1, seg.x2, seg.y2, color, 2.2)\n}\n\nfn step_event(idx: num, ctx: PulseCtx) -> list<action> {\n  let active = at_or(ctx.pat, idx, false)\n  let beat_dur = time.rat(1, 2)\n  let t_start = time.mul(time.rat(idx, 1), beat_dur)\n  let deg = idx * 2 - 2\n  let base_step = music.scale_degree(0, [0, 2, 4, 7, 9], deg)\n  let pitch_step = if ctx.invert_pitch { music.invert(base_step, 4) } else { base_step }\n  let hz = music.step_to_hz(pitch_step, ctx.tuning)\n  let angle = idx * (360 / ctx.steps)\n  let rad = angle * math.pi() / 180\n  let radius = if active { 56 } else { 22 }\n  let kx = cos(rad) * radius\n  let ky = sin(rad) * radius\n  let scale = if active { 1.35 + (idx % 3) * 0.2 } else { 0.55 }\n  let rot = if active { angle + 45 } else { angle }\n  let color = if active {\n    gfx.hsl_hex(math.mod(ctx.hue_base + idx * 28, 360), 0.85, 0.64)\n  } else {\n    gfx.hsl_hex(math.mod(ctx.hue_base + 180, 360), 0.25, 0.36)\n  }\n  let kf = anim.keyframe(t_start.n, t_start.d, kx, ky, scale, rot, color)\n  if active {\n    [\n      music.tone(hz, t_start.n, t_start.d, beat_dur.n, beat_dur.d, 0.82, pitch_step, ctx.tuning),\n      kf\n    ]\n  } else {\n    [kf]\n  }\n}\n\non compose(e: Config) -> list<action> {\n  let base_pat = euclid(e.hits, e.steps)\n  let rot_pat = base_pat |> rotate(e.rotate_k)\n  let pat = if e.reverse_pat { rot_pat |> reverse() } else { rot_pat }\n  let indices = range(0, e.steps)\n  let cmds = if e.hits > 0 { indices |> map_ctx(pat, idx_to_cmd) |> flatten() } else { [] }\n  let segs = gfx.turtle_path(cmds, gfx.mat_id())\n  let r0 = rand.next(e.seed)\n  let hue_base = floor(r0.value * 360)\n  let motif_color = gfx.hsl_hex(hue_base, 0.8, 0.64)\n  let gfx_actions = segs |> map_ctx(motif_color, seg_to_action)\n  let pctx = {\n    pat,\n    steps: e.steps,\n    invert_pitch: e.invert_pitch,\n    tuning: e.tuning,\n    hue_base\n  }\n  let media_actions = indices |> map_ctx(pctx, step_event) |> flatten()\n  concat(gfx_actions, media_actions)\n}\n';

// src/core/types.ts
var TYPE_NUM = { kind: "num" };
var TYPE_BOOL = { kind: "bool" };
var TYPE_TEXT = { kind: "text" };
var TYPE_UNIT = { kind: "unit" };
var TYPE_ACTION = { kind: "action" };
var TYPE_NEVER = { kind: "never" };
var TYPE_HOLE = { kind: "hole" };
function typeList(item) {
  return { kind: "list", item };
}
function typeRecord(fields) {
  return { kind: "record", fields };
}
function typeToString(t) {
  switch (t.kind) {
    case "list":
      return `list<${typeToString(t.item)}>`;
    case "record": {
      const entries = Object.keys(t.fields).sort().map((k) => `${k}: ${typeToString(t.fields[k])}`);
      return `{ ${entries.join(", ")} }`;
    }
    default:
      return t.kind;
  }
}
function containsTypeKind(t, kind) {
  if (t.kind === kind) return true;
  if (t.kind === "list") return containsTypeKind(t.item, kind);
  if (t.kind === "record") {
    return Object.values(t.fields).some((f) => containsTypeKind(f, kind));
  }
  return false;
}
function isAssignable(from, to) {
  if (from.kind === "never" || from.kind === "hole" || to.kind === "hole") return true;
  if (from.kind !== to.kind) return false;
  if (from.kind === "list" && to.kind === "list") {
    return isAssignable(from.item, to.item);
  }
  if (from.kind === "record" && to.kind === "record") {
    const fromKeys = Object.keys(from.fields);
    const toKeys = Object.keys(to.fields);
    if (fromKeys.length !== toKeys.length) return false;
    return toKeys.every((k) => k in from.fields && isAssignable(from.fields[k], to.fields[k]));
  }
  return true;
}
function unifyTypes(a, b) {
  if (a.kind === "hole") return b;
  if (b.kind === "hole") return a;
  if (a.kind === "never") return b;
  if (b.kind === "never") return a;
  if (a.kind !== b.kind) return null;
  if (a.kind === "list" && b.kind === "list") {
    const inner = unifyTypes(a.item, b.item);
    return inner ? typeList(inner) : null;
  }
  if (a.kind === "record" && b.kind === "record") {
    const aKeys = Object.keys(a.fields);
    const bKeys = Object.keys(b.fields);
    if (aKeys.length !== bKeys.length) return null;
    const merged = /* @__PURE__ */ Object.create(null);
    for (const k of aKeys) {
      if (!(k in b.fields)) return null;
      const u = unifyTypes(a.fields[k], b.fields[k]);
      if (!u) return null;
      merged[k] = u;
    }
    return typeRecord(merged);
  }
  return a;
}
var UNIT_VALUE = Object.freeze({ __simon: "unit" });
function isUnitValue(v) {
  return typeof v === "object" && v !== null && v.__simon === "unit";
}
function isActionValue(v) {
  return typeof v === "object" && v !== null && v.__simon === "action";
}
var FORBIDDEN_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype", "__simon"]);
var DEFAULT_LIMITS = Object.freeze({
  maxSourceBytes: 32768,
  maxNesting: 32,
  maxAstNodes: 2e3,
  maxFuel: 5e4,
  maxCallDepth: 32,
  maxListLength: 2e3,
  maxRecordFields: 64,
  maxStringLength: 8192,
  maxAllocations: 1e4,
  maxActions: 1e3,
  maxActionPayloadBytes: 65536,
  maxStateBytes: 65536,
  maxDiagnostics: 50
});

// src/core/builtins.ts
var BUILTINS = [
  // Combinators
  { name: "map", category: "combinator", arity: 2, signature: "map(list<A>, fn(A) -> B) -> list<B>", summary: "Transform each element using a named function" },
  { name: "map_ctx", category: "combinator", arity: 3, signature: "map_ctx(list<A>, C, fn(A, C) -> B) -> list<B>", summary: "Transform each element with explicit context record/value" },
  { name: "filter", category: "combinator", arity: 2, signature: "filter(list<A>, fn(A) -> bool) -> list<A>", summary: "Keep elements matching a named predicate" },
  { name: "filter_ctx", category: "combinator", arity: 3, signature: "filter_ctx(list<A>, C, fn(A, C) -> bool) -> list<A>", summary: "Keep elements matching a predicate with explicit context" },
  { name: "fold", category: "combinator", arity: 3, signature: "fold(list<A>, Acc, fn(Acc, A) -> Acc) -> Acc", summary: "Reduce a list from left to right" },
  { name: "repeat", category: "combinator", arity: 2, signature: "repeat(count: num, value: T) -> list<T>", summary: "Repeat value count times (integer >= 0)" },
  { name: "concat", category: "combinator", arity: 2, signature: "concat(list<T>, list<T>) -> list<T>", summary: "Concatenate two lists" },
  { name: "flatten", category: "combinator", arity: 1, signature: "flatten(list<list<T>>) -> list<T>", summary: "Flatten one level of nested lists" },
  { name: "range", category: "combinator", arity: 2, signature: "range(start: num, end: num) -> list<num>", summary: "Integer sequence [start, end)" },
  { name: "reverse", category: "combinator", arity: 1, signature: "reverse(list<T>) -> list<T>", summary: "Reverse list order" },
  { name: "slice", category: "combinator", arity: 3, signature: "slice(list<T>, start: num, end: num) -> list<T>", summary: "Half-open slice [start, end)" },
  { name: "contains", category: "combinator", arity: 2, signature: "contains(list<T>, value: T) -> bool", summary: "True if value equals an element of list" },
  { name: "zip_with", category: "combinator", arity: 3, signature: "zip_with(list<A>, list<B>, fn(A, B) -> C) -> list<C>", summary: "Combine equal-length lists pairwise" },
  { name: "scan", category: "combinator", arity: 3, signature: "scan(list<A>, Acc, fn(Acc, A) -> Acc) -> list<Acc>", summary: "Prefix reductions including initial value" },
  { name: "rotate", category: "combinator", arity: 2, signature: "rotate(list<T>, k: num) -> list<T>", summary: "Rotate list left by k (negative rotates right)" },
  { name: "interleave", category: "combinator", arity: 2, signature: "interleave(list<T>, list<T>) -> list<T>", summary: "Alternate elements of two lists, appending tail" },
  { name: "cycle", category: "combinator", arity: 2, signature: "cycle(list<T>, n: num) -> list<T>", summary: "Repeat non-empty list to exact length n" },
  { name: "euclid", category: "combinator", arity: 2, signature: "euclid(hits: num, steps: num) -> list<bool>", summary: "Euclidean rhythm pattern of hits in steps", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: typeList(TYPE_BOOL) },
  // List access
  { name: "len", category: "list", arity: 1, signature: "len(list<T>) -> num", summary: "Number of elements in list" },
  { name: "at", category: "list", arity: 2, signature: "at(list<T>, index: num) -> T", summary: "Element at integer index (0 <= index < len)" },
  { name: "at_or", category: "list", arity: 3, signature: "at_or(list<T>, index: num, fallback: T) -> T", summary: "Element at integer index or fallback if out of bounds" },
  // Math
  { name: "abs", category: "math", arity: 1, signature: "abs(num) -> num", summary: "Absolute value", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "min", category: "math", arity: 2, signature: "min(num, num) -> num", summary: "Smaller of two numbers", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: TYPE_NUM },
  { name: "max", category: "math", arity: 2, signature: "max(num, num) -> num", summary: "Larger of two numbers", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: TYPE_NUM },
  { name: "clamp", category: "math", arity: 3, signature: "clamp(x: num, lo: num, hi: num) -> num", summary: "Clamp x to [lo, hi]", paramTypes: [TYPE_NUM, TYPE_NUM, TYPE_NUM], returnType: TYPE_NUM },
  { name: "floor", category: "math", arity: 1, signature: "floor(num) -> num", summary: "Round down to integer", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "ceil", category: "math", arity: 1, signature: "ceil(num) -> num", summary: "Round up to integer", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "round", category: "math", arity: 1, signature: "round(num) -> num", summary: "Round to nearest integer (half towards +inf)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "sqrt", category: "math", arity: 1, signature: "sqrt(num) -> num", summary: "Square root (requires x >= 0)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "sin", category: "math", arity: 1, signature: "sin(num) -> num", summary: "Sine (radians)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "cos", category: "math", arity: 1, signature: "cos(num) -> num", summary: "Cosine (radians)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  // Text
  { name: "num_to_text", category: "text", arity: 1, signature: "num_to_text(num) -> text", summary: "Format number as decimal text", paramTypes: [TYPE_NUM], returnType: TYPE_TEXT },
  { name: "bool_to_text", category: "text", arity: 1, signature: "bool_to_text(bool) -> text", summary: 'Format boolean as "true" or "false"', paramTypes: [TYPE_BOOL], returnType: TYPE_TEXT },
  { name: "str_len", category: "text", arity: 1, signature: "str_len(text) -> num", summary: "Length of text in UTF-16 code units", paramTypes: [TYPE_TEXT], returnType: TYPE_NUM }
];
var BUILTIN_MAP = new Map(
  BUILTINS.map((b) => [b.name, b])
);

// src/core/data.ts
var ENCODER = new TextEncoder();
function utf8ByteLength(s) {
  return ENCODER.encode(s).byteLength;
}
var DataBoundaryError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
  code;
};
function addBytes(budget, delta, label) {
  budget.bytes += delta;
  if (budget.bytes > budget.maxBytes) {
    throw new DataBoundaryError(
      budget.errorCode,
      `${label} exceeds byte budget (${budget.bytes} > ${budget.maxBytes})`
    );
  }
}
function validateScalarConstraint(p, val, path) {
  if (typeof val === "number") {
    if (!Number.isFinite(val)) {
      return { code: "NON_FINITE_NUMBER", message: `${path}: non-finite number` };
    }
    if (p.integer && !Number.isInteger(val)) {
      return { code: "CAPABILITY_ARG_NOT_INTEGER", message: `${path}: parameter '${p.name}' requires an integer, got ${val}` };
    }
    if (p.min !== void 0 && val < p.min || p.max !== void 0 && val > p.max) {
      return { code: "CAPABILITY_ARG_OUT_OF_RANGE", message: `${path}: parameter '${p.name}' value ${val} is outside [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]` };
    }
    if (p.enum && !p.enum.includes(val)) {
      return { code: "CAPABILITY_ARG_ENUM", message: `${path}: parameter '${p.name}' must be one of: ${p.enum.join(", ")}` };
    }
  } else {
    if (p.maxLength !== void 0 && val.length > p.maxLength) {
      return { code: "CAPABILITY_ARG_TOO_LONG", message: `${path}: parameter '${p.name}' exceeds maxLength ${p.maxLength}` };
    }
    if (p.format === "hex_color" && !/^#[0-9a-fA-F]{6}$/.test(val)) {
      return { code: "CAPABILITY_ARG_FORMAT", message: `${path}: parameter '${p.name}' must match #rrggbb hex color` };
    }
    if (p.enum && !p.enum.includes(val)) {
      return { code: "CAPABILITY_ARG_ENUM", message: `${path}: parameter '${p.name}' must be one of: ${p.enum.join(", ")}` };
    }
  }
  return null;
}
function isPlainObject(v) {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function readOwnDataProperty(obj, key, path) {
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) {
    throw new DataBoundaryError("INVALID_INPUT", `${path}: missing property '${key}'`);
  }
  if ("get" in desc || "set" in desc) {
    throw new DataBoundaryError("ACCESSOR_FORBIDDEN", `${path}.${key}: accessor getter/setter forbidden`);
  }
  return desc.value;
}
function jsonStringBytes(s) {
  return utf8ByteLength(JSON.stringify(s));
}
function snapshotPlainValue(raw, expected, budget, path, opts, seen = /* @__PURE__ */ new Set(), depth = 0) {
  if (depth > opts.maxDepth) {
    throw new DataBoundaryError("INPUT_TOO_DEEP", `${path} exceeds maxNesting (${opts.maxDepth})`);
  }
  opts.onStep?.();
  if (typeof raw === "function" || typeof raw === "symbol") {
    throw new DataBoundaryError("INVALID_INPUT", `${path}: executable or symbol value forbidden`);
  }
  if (isActionValue(raw)) {
    throw new DataBoundaryError("NESTED_ACTION_FORBIDDEN", `${path}: action value forbidden`);
  }
  if (typeof raw === "object" && raw !== null && seen.has(raw)) {
    throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic reference forbidden`);
  }
  switch (expected.kind) {
    case "num": {
      if (typeof raw !== "number") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected finite num`);
      }
      if (!Number.isFinite(raw)) {
        throw new DataBoundaryError("NON_FINITE_NUMBER", `${path}: non-finite number`);
      }
      const n = raw === 0 ? 0 : raw;
      addBytes(budget, String(n).length, path);
      return n;
    }
    case "bool": {
      if (typeof raw !== "boolean") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected bool`);
      }
      addBytes(budget, raw ? 4 : 5, path);
      return raw;
    }
    case "text": {
      if (typeof raw !== "string") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected text`);
      }
      if (opts.maxStringLength !== void 0 && raw.length > opts.maxStringLength) {
        throw new DataBoundaryError("STRING_TOO_LONG", `${path} exceeds maxStringLength (${opts.maxStringLength})`);
      }
      addBytes(budget, jsonStringBytes(raw), path);
      return raw;
    }
    case "unit": {
      if (raw !== null && raw !== void 0 && !isUnitValue(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected unit (null)`);
      }
      addBytes(budget, 4, path);
      return UNIT_VALUE;
    }
    case "list": {
      if (!Array.isArray(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected list`);
      }
      if (opts.maxListLength !== void 0 && raw.length > opts.maxListLength) {
        throw new DataBoundaryError("LIST_TOO_LONG", `${path} exceeds maxListLength (${opts.maxListLength})`);
      }
      if (seen.has(raw)) {
        throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic array reference forbidden`);
      }
      seen.add(raw);
      addBytes(budget, 2, path);
      opts.onAlloc?.();
      const arr = [];
      try {
        for (let i = 0; i < raw.length; i++) {
          if (i > 0) addBytes(budget, 1, path);
          const item = readOwnDataProperty(raw, String(i), path);
          arr.push(snapshotPlainValue(item, expected.item, budget, `${path}[${i}]`, opts, seen, depth + 1));
        }
      } finally {
        seen.delete(raw);
      }
      return opts.freeze ? Object.freeze(arr) : arr;
    }
    case "record": {
      if (!isPlainObject(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected plain record object`);
      }
      if (seen.has(raw)) {
        throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic object reference forbidden`);
      }
      const keys = Object.keys(raw);
      if (opts.maxRecordFields !== void 0 && keys.length > opts.maxRecordFields) {
        throw new DataBoundaryError("RECORD_TOO_LARGE", `${path} exceeds maxRecordFields (${opts.maxRecordFields})`);
      }
      for (const k of keys) {
        if (FORBIDDEN_KEYS.has(k)) {
          throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}' in ${path}`);
        }
      }
      const expectedKeys = Object.keys(expected.fields);
      if (keys.length !== expectedKeys.length) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} field count mismatch`);
      }
      seen.add(raw);
      addBytes(budget, 2, path);
      opts.onAlloc?.();
      const rec = /* @__PURE__ */ Object.create(null);
      try {
        for (let i = 0; i < expectedKeys.length; i++) {
          const field = expectedKeys[i];
          const ftype = expected.fields[field];
          const val = readOwnDataProperty(raw, field, path);
          if (i > 0) addBytes(budget, 1, path);
          addBytes(budget, jsonStringBytes(field) + 1, path);
          rec[field] = snapshotPlainValue(val, ftype, budget, `${path}.${field}`, opts, seen, depth + 1);
        }
      } finally {
        seen.delete(raw);
      }
      return opts.freeze ? Object.freeze(rec) : rec;
    }
    default:
      throw new DataBoundaryError("INVALID_INPUT", `${path} has unsupported type '${typeToString(expected)}'`);
  }
}
function snapshotUntypedPlainData(raw, maxBytes, maxDepth) {
  const budget = { bytes: 0, maxBytes, errorCode: "STATE_TOO_LARGE" };
  const visit = (v, path, seen, depth) => {
    if (depth > maxDepth) throw new DataBoundaryError("INPUT_TOO_DEEP", `${path} exceeds maxNesting`);
    if (v === null || v === void 0) {
      addBytes(budget, 4, path);
      return null;
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v)) throw new DataBoundaryError("NON_FINITE_NUMBER", `${path}: non-finite number`);
      const n = v === 0 ? 0 : v;
      addBytes(budget, String(n).length, path);
      return n;
    }
    if (typeof v === "boolean") {
      addBytes(budget, v ? 4 : 5, path);
      return v;
    }
    if (typeof v === "string") {
      addBytes(budget, jsonStringBytes(v), path);
      return v;
    }
    if (typeof v !== "object" || isActionValue(v)) {
      throw new DataBoundaryError("INVALID_INPUT", `${path}: unsupported or executable value in state`);
    }
    if (seen.has(v)) throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic reference`);
    seen.add(v);
    try {
      if (Array.isArray(v)) {
        addBytes(budget, 2, path);
        const out2 = [];
        for (let i = 0; i < v.length; i++) {
          if (i > 0) addBytes(budget, 1, path);
          out2.push(visit(readOwnDataProperty(v, String(i), path), `${path}[${i}]`, seen, depth + 1));
        }
        return Object.freeze(out2);
      }
      if (!isPlainObject(v)) throw new DataBoundaryError("INVALID_INPUT", `${path}: non-plain object`);
      addBytes(budget, 2, path);
      const out = /* @__PURE__ */ Object.create(null);
      const keys = Object.keys(v);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (FORBIDDEN_KEYS.has(k)) throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}'`);
        if (i > 0) addBytes(budget, 1, path);
        addBytes(budget, jsonStringBytes(k) + 1, path);
        out[k] = visit(readOwnDataProperty(v, k, path), `${path}.${k}`, seen, depth + 1);
      }
      return Object.freeze(out);
    } finally {
      seen.delete(v);
    }
  };
  return visit(raw, "state", /* @__PURE__ */ new Set(), 0);
}
function exportBoundedJsonWithBudget(v, budget, maxDepth, onStep, depth = 0) {
  if (depth > maxDepth) {
    throw new DataBoundaryError("INPUT_TOO_DEEP", `Output exceeds maxNesting (${maxDepth})`);
  }
  onStep?.();
  if (typeof v === "number") {
    if (!Number.isFinite(v)) {
      throw new DataBoundaryError("NON_FINITE_NUMBER", `Output contains non-finite number (${String(v)})`);
    }
    const n = v === 0 ? 0 : v;
    addBytes(budget, String(n).length, "output");
    return n;
  }
  if (typeof v === "boolean") {
    addBytes(budget, v ? 4 : 5, "output");
    return v;
  }
  if (typeof v === "string") {
    addBytes(budget, jsonStringBytes(v), "output");
    return v;
  }
  if (isUnitValue(v)) {
    addBytes(budget, 4, "output");
    return null;
  }
  if (isActionValue(v)) {
    throw new DataBoundaryError("ACTION_NOT_ALLOWED_IN_STATE", "Action values cannot be serialized into state");
  }
  if (Array.isArray(v)) {
    addBytes(budget, 2, "output");
    const out2 = [];
    for (let i = 0; i < v.length; i++) {
      if (i > 0) addBytes(budget, 1, "output");
      out2.push(exportBoundedJsonWithBudget(v[i], budget, maxDepth, onStep, depth + 1));
    }
    return out2;
  }
  addBytes(budget, 2, "output");
  const out = {};
  const keys = Object.keys(v);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (i > 0) addBytes(budget, 1, "output");
    addBytes(budget, jsonStringBytes(k) + 1, "output");
    out[k] = exportBoundedJsonWithBudget(v[k], budget, maxDepth, onStep, depth + 1);
  }
  return out;
}

// src/core/hash.ts
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var INIT_H = new Uint32Array([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]);
function rotr(x, n) {
  return x >>> n | x << 32 - n;
}
function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 128;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 4294967296), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  const h = new Uint32Array(INIT_H);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ w[i - 15] >>> 3;
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ w[i - 2] >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3];
    let e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const temp1 = hh + S1 + ch + K[i] + w[i] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & b ^ a & c ^ b & c;
      const temp2 = S0 + maj >>> 0;
      hh = g;
      g = f;
      f = e;
      e = d + temp1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2 >>> 0;
    }
    h[0] = h[0] + a >>> 0;
    h[1] = h[1] + b >>> 0;
    h[2] = h[2] + c >>> 0;
    h[3] = h[3] + d >>> 0;
    h[4] = h[4] + e >>> 0;
    h[5] = h[5] + f >>> 0;
    h[6] = h[6] + g >>> 0;
    h[7] = h[7] + hh >>> 0;
  }
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += h[i].toString(16).padStart(8, "0");
  }
  return out;
}

// src/core/lexer.ts
var KEYWORDS = {
  type: "KW_TYPE",
  fn: "KW_FN",
  on: "KW_ON",
  let: "KW_LET",
  if: "KW_IF",
  else: "KW_ELSE",
  true: "BOOL",
  false: "BOOL"
};
var TWO_CHAR_OPS = {
  "->": "ARROW",
  "|>": "PIPE",
  "..": "DOTDOT",
  "++": "CONCAT",
  "==": "EQ",
  "!=": "NEQ",
  "<=": "LTE",
  ">=": "GTE",
  "&&": "AND",
  "||": "OR"
};
var ONE_CHAR_OPS = {
  "+": "PLUS",
  "-": "MINUS",
  "*": "STAR",
  "/": "SLASH",
  "%": "PERCENT",
  "<": "LT",
  ">": "GT",
  "!": "BANG",
  "=": "ASSIGN",
  "(": "LPAREN",
  ")": "RPAREN",
  "{": "LBRACE",
  "}": "RBRACE",
  "[": "LBRACKET",
  "]": "RBRACKET",
  ",": "COMMA",
  ":": "COLON",
  ".": "DOT"
};
function isIdentStart(ch) {
  return ch >= "a" && ch <= "z" || ch >= "A" && ch <= "Z" || ch === "_";
}
function isIdentCont(ch) {
  return isIdentStart(ch) || ch >= "0" && ch <= "9";
}
function isDigit(ch) {
  return ch >= "0" && ch <= "9";
}
function lex(source, limits = DEFAULT_LIMITS) {
  const byteLen = new TextEncoder().encode(source).byteLength;
  if (byteLen > limits.maxSourceBytes) {
    return {
      tokens: [{ kind: "EOF", value: "", span: { start: 0, end: 0, line: 1, col: 1 } }],
      diagnostics: [
        {
          code: "SOURCE_TOO_LARGE",
          severity: "error",
          message: `Source size ${byteLen} bytes exceeds maxSourceBytes (${limits.maxSourceBytes})`,
          span: { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 }
        }
      ]
    };
  }
  const tokens = [];
  const diagnostics = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const pushError = (code, message, start, end, sLine, sCol) => {
    if (diagnostics.length < limits.maxDiagnostics) {
      diagnostics.push({ code, severity: "error", message, span: { start, end, line: sLine, col: sCol } });
    }
  };
  while (i < source.length) {
    const ch = source[i];
    if (ch === " " || ch === "	" || ch === "\r") {
      i++;
      col++;
      continue;
    }
    if (ch === "\n") {
      tokens.push({ kind: "NEWLINE", value: "\n", span: { start: i, end: i + 1, line, col } });
      i++;
      line++;
      col = 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") {
        i++;
        col++;
      }
      continue;
    }
    const start = i;
    const sLine = line;
    const sCol = col;
    if (ch === '"') {
      i++;
      col++;
      let text = "";
      let closed = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '"') {
          i++;
          col++;
          closed = true;
          break;
        }
        if (c === "\n") break;
        if (c === "\\") {
          i++;
          col++;
          if (i >= source.length) break;
          const esc = source[i];
          if (esc === '"') text += '"';
          else if (esc === "\\") text += "\\";
          else if (esc === "n") text += "\n";
          else if (esc === "t") text += "	";
          else if (esc === "r") text += "\r";
          else if (esc === "u") {
            if (source[i + 1] === "{") {
              const closeBrace = source.indexOf("}", i + 2);
              const hex = closeBrace !== -1 ? source.slice(i + 2, closeBrace) : "";
              if (closeBrace === -1 || !/^[0-9a-fA-F]{1,6}$/.test(hex)) {
                pushError("INVALID_ESCAPE", "Invalid \\u{...} Unicode escape", i - 1, i + 2, line, col - 1);
              } else {
                const cp = parseInt(hex, 16);
                if (cp > 1114111 || cp >= 55296 && cp <= 57343) {
                  pushError("INVALID_ESCAPE", `Invalid Unicode scalar value U+${hex}`, i - 1, closeBrace + 1, line, col - 1);
                } else {
                  text += String.fromCodePoint(cp);
                }
                const advanceCount = closeBrace - i;
                i += advanceCount;
                col += advanceCount;
              }
            } else {
              const hex = source.slice(i + 1, i + 5);
              if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
                pushError("INVALID_ESCAPE", "Invalid \\uXXXX Unicode escape", i - 1, i + 1, line, col - 1);
              } else {
                text += String.fromCharCode(parseInt(hex, 16));
                i += 4;
                col += 4;
              }
            }
          } else {
            pushError("INVALID_ESCAPE", `Unsupported escape sequence \\${esc}`, i - 1, i + 1, line, col - 1);
          }
          i++;
          col++;
        } else {
          text += c;
          i++;
          col++;
        }
      }
      if (!closed) {
        pushError("UNTERMINATED_STRING", "Unterminated string literal", start, i, sLine, sCol);
      } else if (text.length > limits.maxStringLength) {
        pushError("STRING_TOO_LONG", `String length ${text.length} exceeds maxStringLength (${limits.maxStringLength})`, start, i, sLine, sCol);
      } else {
        tokens.push({ kind: "TEXT", value: text, span: { start, end: i, line: sLine, col: sCol } });
      }
      continue;
    }
    if (ch === "?") {
      i++;
      col++;
      let name = "";
      if (i < source.length && isIdentStart(source[i])) {
        while (i < source.length && isIdentCont(source[i])) {
          name += source[i];
          i++;
          col++;
        }
        tokens.push({ kind: "HOLE", value: name, span: { start, end: i, line: sLine, col: sCol } });
      } else {
        pushError("INVALID_HOLE", "Expected identifier after '?'", start, i, sLine, sCol);
      }
      continue;
    }
    if (isDigit(ch)) {
      let raw = "";
      while (i < source.length && isDigit(source[i])) {
        raw += source[i];
        i++;
        col++;
      }
      if (source[i] === "." && i + 1 < source.length && isDigit(source[i + 1])) {
        raw += ".";
        i++;
        col++;
        while (i < source.length && isDigit(source[i])) {
          raw += source[i];
          i++;
          col++;
        }
      }
      if (source[i] === "e" || source[i] === "E") {
        const next1 = source[i + 1];
        const next2 = source[i + 2];
        const hasExpDigits = next1 !== void 0 && isDigit(next1) || (next1 === "+" || next1 === "-") && next2 !== void 0 && isDigit(next2);
        if (hasExpDigits) {
          raw += source[i];
          i++;
          col++;
          if (source[i] === "+" || source[i] === "-") {
            raw += source[i];
            i++;
            col++;
          }
          while (i < source.length && isDigit(source[i])) {
            raw += source[i];
            i++;
            col++;
          }
        }
      }
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        pushError("NON_FINITE_NUMBER", `Numeric literal '${raw}' is not finite`, start, i, sLine, sCol);
      } else {
        tokens.push({ kind: "NUM", value: raw, span: { start, end: i, line: sLine, col: sCol } });
      }
      continue;
    }
    if (isIdentStart(ch)) {
      let ident = "";
      while (i < source.length && isIdentCont(source[i])) {
        ident += source[i];
        i++;
        col++;
      }
      const kw = Object.prototype.hasOwnProperty.call(KEYWORDS, ident) ? KEYWORDS[ident] : void 0;
      tokens.push({ kind: kw ?? "IDENT", value: ident, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    const two = source.slice(i, i + 2);
    const twoKind = Object.prototype.hasOwnProperty.call(TWO_CHAR_OPS, two) ? TWO_CHAR_OPS[two] : void 0;
    if (twoKind) {
      i += 2;
      col += 2;
      tokens.push({ kind: twoKind, value: two, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    const oneKind = Object.prototype.hasOwnProperty.call(ONE_CHAR_OPS, ch) ? ONE_CHAR_OPS[ch] : void 0;
    if (oneKind) {
      i++;
      col++;
      tokens.push({ kind: oneKind, value: ch, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    i++;
    col++;
    pushError("UNEXPECTED_CHAR", `Unexpected character '${ch}'`, start, i, sLine, sCol);
  }
  tokens.push({ kind: "EOF", value: "", span: { start: i, end: i, line, col } });
  return { tokens, diagnostics };
}

// src/core/parser.ts
var INFIX_PRECEDENCE = {
  OR: { prec: 1, op: "||" },
  AND: { prec: 2, op: "&&" },
  EQ: { prec: 3, op: "==" },
  NEQ: { prec: 3, op: "!=" },
  LT: { prec: 4, op: "<" },
  LTE: { prec: 4, op: "<=" },
  GT: { prec: 4, op: ">" },
  GTE: { prec: 4, op: ">=" },
  PLUS: { prec: 5, op: "+" },
  MINUS: { prec: 5, op: "-" },
  CONCAT: { prec: 5, op: "++" },
  STAR: { prec: 6, op: "*" },
  SLASH: { prec: 6, op: "/" },
  PERCENT: { prec: 6, op: "%" }
};
var Parser = class {
  constructor(tokens, limits) {
    this.tokens = tokens;
    this.limits = limits;
  }
  tokens;
  limits;
  pos = 0;
  nextId = 1;
  depth = 0;
  delimiterDepth = 0;
  diagnostics = [];
  allocId(span) {
    if (this.nextId > this.limits.maxAstNodes) {
      this.error("AST_TOO_LARGE", `AST node count exceeds maxAstNodes (${this.limits.maxAstNodes})`, span);
      throw new ParseAbort();
    }
    return this.nextId++;
  }
  enterNesting(span) {
    this.depth++;
    if (this.depth > this.limits.maxNesting) {
      this.error("NESTING_TOO_DEEP", `Syntax nesting exceeds maxNesting (${this.limits.maxNesting})`, span);
      throw new ParseAbort();
    }
  }
  leaveNesting() {
    this.depth--;
  }
  peek() {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1];
  }
  skipNewlines() {
    while (this.peek().kind === "NEWLINE") this.pos++;
  }
  peekSkippingNewlines() {
    let p = this.pos;
    while (this.tokens[p]?.kind === "NEWLINE") p++;
    return this.tokens[p] ?? this.tokens[this.tokens.length - 1];
  }
  advance() {
    const t = this.peek();
    if (t.kind !== "EOF") this.pos++;
    return t;
  }
  error(code, message, span) {
    if (this.diagnostics.length < this.limits.maxDiagnostics) {
      this.diagnostics.push({ code, severity: "error", message, span });
    }
  }
  expect(kind, what) {
    if (this.delimiterDepth > 0) this.skipNewlines();
    const t = this.peek();
    if (t.kind === kind) return this.advance();
    this.error("UNEXPECTED_TOKEN", `Expected ${what}, found '${t.value || t.kind}'`, t.span);
    throw new ParseAbort();
  }
  spanFrom(start, end) {
    return { start: start.start, end: end.end, line: start.line, col: start.col };
  }
  parseProgram() {
    const typeAliases = [];
    const functions = [];
    const handlers = [];
    try {
      while (true) {
        this.skipNewlines();
        const t = this.peek();
        if (t.kind === "EOF") break;
        if (t.kind === "KW_TYPE") {
          typeAliases.push(this.parseTypeAlias());
        } else if (t.kind === "KW_FN") {
          functions.push(this.parseFnDecl());
        } else if (t.kind === "KW_ON") {
          handlers.push(this.parseHandlerDecl());
        } else {
          this.error("EXPECTED_DECL", `Expected 'type', 'fn', or 'on' declaration, found '${t.value || t.kind}'`, t.span);
          this.advance();
        }
      }
      return { typeAliases, functions, handlers, nodeCount: this.nextId - 1 };
    } catch (e) {
      if (e instanceof ParseAbort) return null;
      throw e;
    }
  }
  parseTypeAlias() {
    const kw = this.expect("KW_TYPE", "'type'");
    const nameTok = this.expect("IDENT", "type name");
    this.expect("ASSIGN", "'='");
    const typeExpr = this.parseTypeExpr();
    return {
      id: this.allocId(kw.span),
      name: nameTok.value,
      typeExpr,
      span: this.spanFrom(kw.span, typeExpr.span)
    };
  }
  parseFnDecl() {
    const kw = this.expect("KW_FN", "'fn'");
    const nameTok = this.expect("IDENT", "function name");
    const params = this.parseParams();
    this.expect("ARROW", "'->'");
    const returnType = this.parseTypeExpr();
    const body = this.parseBlock();
    return {
      id: this.allocId(kw.span),
      name: nameTok.value,
      params,
      returnType,
      body,
      span: this.spanFrom(kw.span, body.span)
    };
  }
  parseHandlerDecl() {
    const kw = this.expect("KW_ON", "'on'");
    const eventTok = this.expect("IDENT", "event name");
    const params = this.parseParams();
    this.expect("ARROW", "'->'");
    const returnType = this.parseTypeExpr();
    const body = this.parseBlock();
    return {
      id: this.allocId(kw.span),
      event: eventTok.value,
      params,
      returnType,
      body,
      span: this.spanFrom(kw.span, body.span)
    };
  }
  parseParams() {
    this.expect("LPAREN", "'('");
    this.delimiterDepth++;
    const params = [];
    this.skipNewlines();
    if (this.peek().kind !== "RPAREN") {
      while (true) {
        this.skipNewlines();
        const nameTok = this.expect("IDENT", "parameter name");
        this.expect("COLON", "':'");
        const typeExpr = this.parseTypeExpr();
        params.push({
          id: this.allocId(nameTok.span),
          name: nameTok.value,
          typeExpr,
          span: this.spanFrom(nameTok.span, typeExpr.span)
        });
        this.skipNewlines();
        if (this.peek().kind === "COMMA") {
          this.advance();
          this.skipNewlines();
          if (this.peek().kind === "RPAREN") break;
        } else {
          break;
        }
      }
    }
    this.delimiterDepth--;
    this.expect("RPAREN", "')'");
    return params;
  }
  parseTypeExpr() {
    const t = this.peek();
    this.enterNesting(t.span);
    try {
      if (t.kind === "LBRACE") {
        const lbrace = this.advance();
        this.delimiterDepth++;
        const fields = [];
        const seen = /* @__PURE__ */ new Set();
        this.skipNewlines();
        while (this.peek().kind !== "RBRACE") {
          const fname = this.expect("IDENT", "field name");
          if (FORBIDDEN_KEYS.has(fname.value)) {
            this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
          }
          if (seen.has(fname.value)) {
            this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}' in record type`, fname.span);
          }
          seen.add(fname.value);
          this.expect("COLON", "':'");
          const ftype = this.parseTypeExpr();
          fields.push({ name: fname.value, typeExpr: ftype, span: this.spanFrom(fname.span, ftype.span) });
          if (fields.length > this.limits.maxRecordFields) {
            this.error("RECORD_TOO_LARGE", `Record type exceeds maxRecordFields (${this.limits.maxRecordFields})`, fname.span);
          }
          this.skipNewlines();
          if (this.peek().kind === "COMMA") {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.delimiterDepth--;
        const rbrace = this.expect("RBRACE", "'}'");
        return { id: this.allocId(lbrace.span), kind: "RecordType", fields, span: this.spanFrom(lbrace.span, rbrace.span) };
      }
      const ident = this.expect("IDENT", "type name");
      if (ident.value === "list") {
        this.expect("LT", "'<'");
        const item = this.parseTypeExpr();
        const gt = this.expect("GT", "'>'");
        return { id: this.allocId(ident.span), kind: "ListType", item, span: this.spanFrom(ident.span, gt.span) };
      }
      return { id: this.allocId(ident.span), kind: "NamedType", name: ident.value, span: ident.span };
    } finally {
      this.leaveNesting();
    }
  }
  parseBlock() {
    const lbrace = this.expect("LBRACE", "'{'");
    this.enterNesting(lbrace.span);
    const savedDelim = this.delimiterDepth;
    this.delimiterDepth = 0;
    try {
      const lets = [];
      while (true) {
        this.skipNewlines();
        if (this.peek().kind !== "KW_LET") break;
        const letKw = this.advance();
        const nameTok = this.expect("IDENT", "variable name");
        this.expect("ASSIGN", "'='");
        const value = this.parseExpr(0);
        lets.push({
          id: this.allocId(letKw.span),
          name: nameTok.value,
          value,
          span: this.spanFrom(letKw.span, value.span)
        });
      }
      this.skipNewlines();
      if (this.peek().kind === "RBRACE") {
        this.error("EMPTY_BLOCK", "Block must end with a result expression", this.peek().span);
        throw new ParseAbort();
      }
      const result = this.parseExpr(0);
      this.skipNewlines();
      const rbrace = this.expect("RBRACE", "'}'");
      return { id: this.allocId(lbrace.span), lets, result, span: this.spanFrom(lbrace.span, rbrace.span) };
    } finally {
      this.delimiterDepth = savedDelim;
      this.leaveNesting();
    }
  }
  parseExpr(minPrec) {
    if (this.delimiterDepth > 0) this.skipNewlines();
    let left = this.parseUnary();
    while (true) {
      if (this.delimiterDepth > 0) this.skipNewlines();
      else if (minPrec === 0 && this.peekSkippingNewlines().kind === "PIPE") {
        this.skipNewlines();
      }
      const next = this.peek();
      if (next.kind === "PIPE" && minPrec <= 0) {
        this.advance();
        this.skipNewlines();
        const right2 = this.parseExpr(1);
        left = {
          id: this.allocId(left.span),
          kind: "PipeExpr",
          left,
          target: right2,
          span: this.spanFrom(left.span, right2.span)
        };
        continue;
      }
      const info = INFIX_PRECEDENCE[next.kind];
      if (!info || info.prec < minPrec) break;
      this.advance();
      this.skipNewlines();
      const right = this.parseExpr(info.prec + 1);
      left = {
        id: this.allocId(left.span),
        kind: "BinaryExpr",
        op: info.op,
        left,
        right,
        span: this.spanFrom(left.span, right.span)
      };
    }
    return left;
  }
  parseUnary() {
    const t = this.peek();
    if (t.kind === "MINUS" || t.kind === "BANG") {
      this.advance();
      this.enterNesting(t.span);
      try {
        const operand = this.parseUnary();
        return {
          id: this.allocId(t.span),
          kind: "UnaryExpr",
          op: t.kind === "MINUS" ? "-" : "!",
          operand,
          span: this.spanFrom(t.span, operand.span)
        };
      } finally {
        this.leaveNesting();
      }
    }
    return this.parsePostfix();
  }
  parsePostfix() {
    let expr = this.parsePrimary();
    while (true) {
      if (this.peek().kind === "DOT") {
        this.advance();
        const field = this.expect("IDENT", "field or capability name");
        if (expr.kind === "Ident" && this.peek().kind === "LPAREN") {
          const { args, endSpan } = this.parseArgList();
          expr = {
            id: this.allocId(expr.span),
            kind: "CapCallExpr",
            capability: `${expr.name}.${field.value}`,
            args,
            span: this.spanFrom(expr.span, endSpan)
          };
        } else {
          expr = {
            id: this.allocId(expr.span),
            kind: "FieldAccess",
            target: expr,
            field: field.value,
            span: this.spanFrom(expr.span, field.span)
          };
        }
      } else if (expr.kind === "Ident" && this.peek().kind === "LPAREN") {
        const { args, endSpan } = this.parseArgList();
        expr = {
          id: this.allocId(expr.span),
          kind: "CallExpr",
          callee: expr.name,
          args,
          span: this.spanFrom(expr.span, endSpan)
        };
      } else {
        break;
      }
    }
    return expr;
  }
  parseArgList() {
    this.expect("LPAREN", "'('");
    this.delimiterDepth++;
    const args = [];
    this.skipNewlines();
    if (this.peek().kind !== "RPAREN") {
      while (true) {
        this.skipNewlines();
        args.push(this.parseExpr(0));
        this.skipNewlines();
        if (this.peek().kind === "COMMA") {
          this.advance();
          this.skipNewlines();
          if (this.peek().kind === "RPAREN") break;
        } else {
          break;
        }
      }
    }
    this.delimiterDepth--;
    const rp = this.expect("RPAREN", "')'");
    return { args, endSpan: rp.span };
  }
  parsePrimary() {
    const t = this.peek();
    this.enterNesting(t.span);
    try {
      if (t.kind === "NUM") {
        this.advance();
        const v = Number(t.value);
        return { id: this.allocId(t.span), kind: "NumLit", value: v === 0 ? 0 : v, span: t.span };
      }
      if (t.kind === "BOOL") {
        this.advance();
        return { id: this.allocId(t.span), kind: "BoolLit", value: t.value === "true", span: t.span };
      }
      if (t.kind === "TEXT") {
        this.advance();
        return { id: this.allocId(t.span), kind: "TextLit", value: t.value, span: t.span };
      }
      if (t.kind === "HOLE") {
        this.advance();
        return { id: this.allocId(t.span), kind: "HoleExpr", name: t.value, span: t.span };
      }
      if (t.kind === "IDENT") {
        this.advance();
        return { id: this.allocId(t.span), kind: "Ident", name: t.value, span: t.span };
      }
      if (t.kind === "KW_IF") {
        const kw = this.advance();
        const cond = this.parseExpr(0);
        this.skipNewlines();
        const thenBranch = this.parseBlock();
        this.skipNewlines();
        this.expect("KW_ELSE", "'else'");
        this.skipNewlines();
        const elseBranch = this.parseBlock();
        return {
          id: this.allocId(kw.span),
          kind: "IfExpr",
          cond,
          thenBranch,
          elseBranch,
          span: this.spanFrom(kw.span, elseBranch.span)
        };
      }
      if (t.kind === "LPAREN") {
        const lp = this.advance();
        if (this.peekSkippingNewlines().kind === "RPAREN") {
          this.skipNewlines();
          const rp = this.advance();
          return { id: this.allocId(lp.span), kind: "UnitLit", span: this.spanFrom(lp.span, rp.span) };
        }
        this.delimiterDepth++;
        const inner = this.parseExpr(0);
        this.delimiterDepth--;
        this.expect("RPAREN", "')'");
        return inner;
      }
      if (t.kind === "LBRACKET") {
        const lb = this.advance();
        this.delimiterDepth++;
        const items = [];
        this.skipNewlines();
        while (this.peek().kind !== "RBRACKET") {
          items.push(this.parseExpr(0));
          if (items.length > this.limits.maxListLength) {
            this.error("LIST_TOO_LONG", `List literal exceeds maxListLength (${this.limits.maxListLength})`, lb.span);
            throw new ParseAbort();
          }
          this.skipNewlines();
          if (this.peek().kind === "COMMA") {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.delimiterDepth--;
        const rb = this.expect("RBRACKET", "']'");
        return { id: this.allocId(lb.span), kind: "ListLit", items, span: this.spanFrom(lb.span, rb.span) };
      }
      if (t.kind === "LBRACE") {
        const lb = this.advance();
        this.delimiterDepth++;
        this.skipNewlines();
        let updateBase = null;
        if (this.peek().kind === "DOTDOT") {
          this.advance();
          const baseTok = this.expect("IDENT", "base record identifier");
          updateBase = { id: this.allocId(baseTok.span), kind: "Ident", name: baseTok.value, span: baseTok.span };
          this.skipNewlines();
          this.expect("COMMA", "',' after record update base");
          this.skipNewlines();
        }
        const fields = [];
        const seen = /* @__PURE__ */ new Set();
        while (this.peek().kind !== "RBRACE") {
          if (this.peek().kind === "DOTDOT") {
            this.error("MULTIPLE_RECORD_BASES", "Record update supports only one '..base'", this.peek().span);
            throw new ParseAbort();
          }
          const fname = this.expect("IDENT", "record field name");
          if (FORBIDDEN_KEYS.has(fname.value)) {
            this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
          }
          if (seen.has(fname.value)) {
            this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}' in record literal`, fname.span);
          }
          seen.add(fname.value);
          this.skipNewlines();
          if (this.peek().kind === "COLON") {
            this.advance();
            const value = this.parseExpr(0);
            fields.push({ name: fname.value, value, shorthand: false, span: this.spanFrom(fname.span, value.span) });
          } else {
            const value = { id: this.allocId(fname.span), kind: "Ident", name: fname.value, span: fname.span };
            fields.push({ name: fname.value, value, shorthand: true, span: fname.span });
          }
          if (fields.length > this.limits.maxRecordFields) {
            this.error("RECORD_TOO_LARGE", `Record literal exceeds maxRecordFields (${this.limits.maxRecordFields})`, fname.span);
          }
          this.skipNewlines();
          if (this.peek().kind === "COMMA") {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.delimiterDepth--;
        const rb = this.expect("RBRACE", "'}'");
        if (updateBase) {
          if (fields.length === 0) {
            this.error("EMPTY_RECORD_UPDATE", "Record update must specify at least one updated field", lb.span);
          }
          return {
            id: this.allocId(lb.span),
            kind: "RecordUpdateExpr",
            base: updateBase,
            fields,
            span: this.spanFrom(lb.span, rb.span)
          };
        }
        return { id: this.allocId(lb.span), kind: "RecordLit", fields, span: this.spanFrom(lb.span, rb.span) };
      }
      this.error("EXPECTED_EXPR", `Expected expression, found '${t.value || t.kind}'`, t.span);
      throw new ParseAbort();
    } finally {
      this.leaveNesting();
    }
  }
};
var ParseAbort = class extends Error {
};
function parse(source, limits = DEFAULT_LIMITS) {
  const { tokens, diagnostics } = lex(source, limits);
  if (diagnostics.length > 0) {
    return { ast: null, diagnostics };
  }
  const parser = new Parser(tokens, limits);
  const ast = parser.parseProgram();
  return { ast: parser.diagnostics.length > 0 ? null : ast, diagnostics: parser.diagnostics };
}

// src/core/checker.ts
var VALID_CHECKED_PROGRAMS = /* @__PURE__ */ new WeakSet();
function isCheckedProgramAuthentic(cp) {
  return VALID_CHECKED_PROGRAMS.has(cp);
}
function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}
function closestNames(target, candidates) {
  const scored = [];
  for (const name of candidates) {
    const d = levenshtein(target, name);
    if (d <= Math.max(2, Math.floor(target.length / 2))) scored.push({ name, d });
  }
  scored.sort((a, b) => a.d - b.d || a.name.localeCompare(b.name));
  return scored.slice(0, 3).map((s) => s.name);
}
var PRIMITIVE_TYPES = {
  num: TYPE_NUM,
  bool: TYPE_BOOL,
  text: TYPE_TEXT,
  unit: TYPE_UNIT,
  action: TYPE_ACTION
};
function makeInvalidResult(revision, source, syntax, diagnostics, context, limits) {
  const cp = Object.freeze({
    status: "invalid",
    revision,
    source,
    syntax,
    ast: null,
    diagnostics: Object.freeze(diagnostics.slice(0, limits.maxDiagnostics)),
    holes: Object.freeze([]),
    functions: /* @__PURE__ */ new Map(),
    handlers: /* @__PURE__ */ new Map(),
    requiredCapabilities: Object.freeze([]),
    nodeMap: /* @__PURE__ */ new Map(),
    manifest: context.manifest,
    pureFunctions: /* @__PURE__ */ new Map(),
    libraryIds: Object.freeze([]),
    limits
  });
  VALID_CHECKED_PROGRAMS.add(cp);
  return cp;
}
function check(source, context) {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const parsed = parse(source, limits);
  const revision = `sha256:${sha256Hex(source)}`;
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return makeInvalidResult(revision, source, "canonical", parsed.diagnostics, context, limits);
  }
  return checkAst(parsed.ast, source, "canonical", context, revision);
}
function checkAst(ast, source, syntax, context, precomputedRevision) {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const revision = precomputedRevision ?? `sha256:${sha256Hex(source)}`;
  if (ast.nodeCount > limits.maxAstNodes) {
    return makeInvalidResult(
      revision,
      source,
      syntax,
      [
        {
          code: "AST_TOO_LARGE",
          severity: "error",
          message: `AST node count ${ast.nodeCount} exceeds maxAstNodes (${limits.maxAstNodes})`,
          span: { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 }
        }
      ],
      context,
      limits
    );
  }
  const diagnostics = [];
  const holes = [];
  const nodeMap = /* @__PURE__ */ new Map();
  const capSpans = /* @__PURE__ */ new Map();
  const callEdges = /* @__PURE__ */ new Map();
  let currentFnName = null;
  const err = (code, message, span, extra) => {
    if (diagnostics.length < limits.maxDiagnostics) {
      diagnostics.push({ code, severity: "error", message, span, ...extra });
    }
  };
  const pureFunctions = /* @__PURE__ */ new Map();
  const libraryIds = [];
  const zeroSpan = { start: 0, end: 0, line: 1, col: 1 };
  for (const lib of context.libraries ?? []) {
    libraryIds.push(`${lib.id}@${lib.version}`);
    for (const fn of lib.functions) {
      if (pureFunctions.has(fn.name)) {
        err("DUPLICATE_PURE_FN", `Duplicate pure library function '${fn.name}'`, zeroSpan);
      } else if (context.manifest.capabilities.has(fn.name)) {
        err("CAPABILITY_LIBRARY_COLLISION", `Pure library function '${fn.name}' collides with host capability`, zeroSpan);
      } else if (containsTypeKind(fn.returnType, "action") || fn.params.some((p) => containsTypeKind(p.type, "action"))) {
        err("ACTION_NOT_ALLOWED_IN_PURE_LIB", `Pure library function '${fn.name}' cannot accept or return action values`, zeroSpan);
      } else {
        pureFunctions.set(fn.name, fn);
      }
    }
  }
  const aliasDecls = /* @__PURE__ */ new Map();
  for (const ta of ast.typeAliases) {
    if (ta.name in PRIMITIVE_TYPES || ta.name === "list" || FORBIDDEN_KEYS.has(ta.name)) {
      err("RESERVED_TYPE_NAME", `Cannot redefine type '${ta.name}'`, ta.span);
    } else if (aliasDecls.has(ta.name)) {
      err("DUPLICATE_TYPE", `Duplicate type alias '${ta.name}'`, ta.span);
    } else {
      aliasDecls.set(ta.name, ta.typeExpr);
    }
  }
  const resolvedAliases = /* @__PURE__ */ new Map();
  const resolving = /* @__PURE__ */ new Set();
  const resolveType = (te, depth = 0) => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Type nesting exceeds maxNesting (${limits.maxNesting})`, te.span);
      return TYPE_HOLE;
    }
    switch (te.kind) {
      case "NamedType": {
        if (te.name in PRIMITIVE_TYPES) return PRIMITIVE_TYPES[te.name];
        if (resolvedAliases.has(te.name)) return resolvedAliases.get(te.name);
        const decl = aliasDecls.get(te.name);
        if (!decl) {
          err("UNKNOWN_TYPE", `Unknown type '${te.name}'`, te.span, {
            suggestions: closestNames(te.name, [...Object.keys(PRIMITIVE_TYPES), ...aliasDecls.keys()])
          });
          return TYPE_HOLE;
        }
        if (resolving.has(te.name)) {
          err("RECURSIVE_TYPE_ALIAS", `Recursive type alias '${te.name}' is not allowed`, te.span);
          return TYPE_HOLE;
        }
        resolving.add(te.name);
        const t = resolveType(decl, depth + 1);
        resolving.delete(te.name);
        resolvedAliases.set(te.name, t);
        return t;
      }
      case "ListType":
        return typeList(resolveType(te.item, depth + 1));
      case "RecordType": {
        const fields = /* @__PURE__ */ Object.create(null);
        for (const f of te.fields) fields[f.name] = resolveType(f.typeExpr, depth + 1);
        return typeRecord(fields);
      }
    }
  };
  for (const ta of ast.typeAliases) {
    if (!resolvedAliases.has(ta.name) && aliasDecls.has(ta.name)) {
      resolvedAliases.set(ta.name, resolveType(ta.typeExpr));
    }
  }
  const functions = /* @__PURE__ */ new Map();
  for (const fn of ast.functions) {
    if (BUILTIN_MAP.has(fn.name) || FORBIDDEN_KEYS.has(fn.name)) {
      err("RESERVED_NAME", `Function name '${fn.name}' is reserved`, fn.span);
      continue;
    }
    if (functions.has(fn.name)) {
      err("DUPLICATE_FN", `Duplicate function '${fn.name}'`, fn.span);
      continue;
    }
    const seenParams = /* @__PURE__ */ new Set();
    const params = [];
    for (const p of fn.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
      } else {
        seenParams.add(p.name);
        params.push({ name: p.name, type: resolveType(p.typeExpr) });
      }
    }
    functions.set(fn.name, { name: fn.name, params, returnType: resolveType(fn.returnType), decl: fn });
    callEdges.set(fn.name, /* @__PURE__ */ new Set());
  }
  const handlers = /* @__PURE__ */ new Map();
  for (const h of ast.handlers) {
    if (handlers.has(h.event)) {
      err("DUPLICATE_HANDLER", `Duplicate handler for event '${h.event}'`, h.span);
      continue;
    }
    const seenParams = /* @__PURE__ */ new Set();
    const paramTypes = [];
    for (const p of h.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
      } else {
        seenParams.add(p.name);
        const pt = resolveType(p.typeExpr);
        if (containsTypeKind(pt, "action")) {
          err("ACTION_NOT_ALLOWED_IN_DATA", `Handler input '${p.name}' cannot contain action values`, p.span);
        }
        paramTypes.push(pt);
      }
    }
    const ret = resolveType(h.returnType);
    let mode = "stateless";
    let stateType = null;
    const eventType = h.params.length <= 1 ? paramTypes[0] ?? null : paramTypes[1] ?? null;
    const isTransitionRec = ret.kind === "record" && "state" in ret.fields && "actions" in ret.fields && Object.keys(ret.fields).length === 2 && ret.fields.actions.kind === "list" && ret.fields.actions.item.kind === "action";
    if (h.params.length <= 1) {
      if (ret.kind === "list" && ret.item.kind === "action") {
        mode = "stateless";
      } else if (isTransitionRec) {
        mode = "event_transition";
        stateType = ret.fields.state;
        if (containsTypeKind(stateType, "action")) {
          err("ACTION_NOT_ALLOWED_IN_STATE", "Handler state cannot contain action values", h.returnType.span);
        }
      } else {
        err("INVALID_HANDLER_RETURN", "0/1-arg handler must return list<action> or { state: S, actions: list<action> }", h.returnType.span);
      }
    } else if (h.params.length === 2) {
      mode = "stateful";
      stateType = paramTypes[0];
      if (!isTransitionRec || !isAssignable(ret.fields.state, stateType)) {
        err("INVALID_HANDLER_RETURN", `2-arg handler must return { state: ${typeToString(stateType)}, actions: list<action> }`, h.returnType.span);
      }
    } else {
      err("INVALID_HANDLER_ARITY", "Handlers take 0, 1 (event), or 2 (state, event) parameters", h.span);
    }
    handlers.set(h.event, { event: h.event, mode, stateType, eventType, returnType: ret, decl: h });
  }
  const snapshotScope = (scope) => Array.from(scope.entries()).map(([name, type]) => ({ name, type: typeToString(type) }));
  const recordNode = (id, kind, span, type, scope) => {
    nodeMap.set(id, { nodeId: id, kind, span, type, scope: snapshotScope(scope) });
  };
  const expectType = (actual, expected, span, scope, msg) => {
    if (!isAssignable(actual, expected)) {
      err("TYPE_MISMATCH", msg ?? `Expected '${typeToString(expected)}', found '${typeToString(actual)}'`, span, {
        expected: typeToString(expected),
        found: typeToString(actual),
        scope: snapshotScope(scope)
      });
    }
  };
  const expectList = (expr, scope, depth) => {
    const t = checkExpr(expr, scope, void 0, depth + 1);
    if (t.kind === "list") return t;
    if (t.kind !== "hole") {
      err("TYPE_MISMATCH", `Expected list, found '${typeToString(t)}'`, expr.span, {
        expected: "list<T>",
        found: typeToString(t)
      });
    }
    return null;
  };
  const checkBlock = (block, parentScope, expected, depth = 0) => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Block nesting exceeds maxNesting (${limits.maxNesting})`, block.span);
      return TYPE_HOLE;
    }
    const scope = new Map(parentScope);
    for (const l of block.lets) {
      if (BUILTIN_MAP.has(l.name) || functions.has(l.name) || FORBIDDEN_KEYS.has(l.name)) {
        err("RESERVED_NAME", `Cannot bind reserved or function name '${l.name}'`, l.span);
      }
      const valType = checkExpr(l.value, scope, void 0, depth + 1);
      scope.set(l.name, valType);
      recordNode(l.id, "LetStmt", l.span, valType, scope);
    }
    const resType = checkExpr(block.result, scope, expected, depth + 1);
    recordNode(block.id, "BlockExpr", block.span, resType, scope);
    return resType;
  };
  const checkNamedFnArg = (arg, scope, expectedArity) => {
    if (arg.kind !== "Ident") {
      err("EXPECTED_FN_NAME", "Combinator argument must be a named pure function", arg.span);
      return null;
    }
    const sig = functions.get(arg.name);
    if (!sig) {
      err("UNKNOWN_FUNCTION", `Unknown function '${arg.name}'`, arg.span, { suggestions: closestNames(arg.name, functions.keys()) });
      return null;
    }
    if (currentFnName) callEdges.get(currentFnName)?.add(arg.name);
    if (sig.params.length !== expectedArity) {
      err("FN_ARITY_MISMATCH", `Function '${arg.name}' expects ${sig.params.length} parameters, combinator requires ${expectedArity}`, arg.span);
      return null;
    }
    recordNode(arg.id, "FnRef", arg.span, sig.returnType, scope);
    return sig;
  };
  const checkBuiltinCall = (callee, args, span, scope, depth, pipedFirst) => {
    const spec = BUILTIN_MAP.get(callee);
    const offset = pipedFirst ? 1 : 0;
    const totalArgs = offset + args.length;
    const argSpan = (i) => pipedFirst && i === 0 ? pipedFirst.span : args[i - offset].span;
    const checkArg = (i, exp) => pipedFirst && i === 0 ? pipedFirst.type : checkExpr(args[i - offset], scope, exp, depth + 1);
    const argExprAt = (i) => args[i - offset];
    const expectListArg = (i) => {
      const t = checkArg(i, void 0);
      if (t.kind === "list") return t;
      if (t.kind !== "hole") {
        err("TYPE_MISMATCH", `Expected list, found '${typeToString(t)}'`, argSpan(i), {
          expected: "list<T>",
          found: typeToString(t)
        });
      }
      return null;
    };
    if (totalArgs !== spec.arity) {
      err("ARITY_MISMATCH", `'${callee}' expects ${spec.arity} arguments, got ${totalArgs}`, span);
      for (const a of args) checkExpr(a, scope, void 0, depth + 1);
      return TYPE_HOLE;
    }
    if (spec.paramTypes && spec.returnType) {
      for (let i = 0; i < totalArgs; i++) {
        const pt = spec.paramTypes[i];
        expectType(checkArg(i, pt), pt, argSpan(i), scope);
      }
      return spec.returnType;
    }
    switch (callee) {
      case "map":
      case "filter": {
        const listT = expectListArg(0);
        const fnSig = checkNamedFnArg(argExprAt(1), scope, 1);
        if (fnSig) {
          if (listT?.kind === "list") expectType(listT.item, fnSig.params[0].type, argSpan(0), scope);
          if (callee === "filter") {
            expectType(fnSig.returnType, TYPE_BOOL, argSpan(1), scope);
            return listT ?? TYPE_HOLE;
          }
          return typeList(fnSig.returnType);
        }
        return callee === "filter" ? listT ?? TYPE_HOLE : TYPE_HOLE;
      }
      case "map_ctx":
      case "filter_ctx": {
        const listT = expectListArg(0);
        const ctxT = checkArg(1, void 0);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          if (listT?.kind === "list") expectType(listT.item, fnSig.params[0].type, argSpan(0), scope);
          expectType(ctxT, fnSig.params[1].type, argSpan(1), scope);
          if (callee === "filter_ctx") {
            expectType(fnSig.returnType, TYPE_BOOL, argSpan(2), scope);
            return listT ?? TYPE_HOLE;
          }
          return typeList(fnSig.returnType);
        }
        return callee === "filter_ctx" ? listT ?? TYPE_HOLE : TYPE_HOLE;
      }
      case "fold": {
        const listT = expectListArg(0);
        const initT = checkArg(1, void 0);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          expectType(initT, fnSig.params[0].type, argSpan(1), scope);
          if (listT?.kind === "list") expectType(listT.item, fnSig.params[1].type, argSpan(0), scope);
          expectType(fnSig.returnType, fnSig.params[0].type, argSpan(2), scope);
          return fnSig.returnType;
        }
        return initT;
      }
      case "repeat":
        expectType(checkArg(0, TYPE_NUM), TYPE_NUM, argSpan(0), scope);
        return typeList(checkArg(1, void 0));
      case "concat": {
        const a = expectListArg(0);
        const b = expectListArg(1);
        if (!a || !b) return TYPE_HOLE;
        const u = unifyTypes(a, b);
        if (!u) {
          err("TYPE_MISMATCH", `Cannot concat '${typeToString(a)}' and '${typeToString(b)}'`, span, {
            expected: typeToString(a),
            found: typeToString(b)
          });
          return a;
        }
        return u;
      }
      case "flatten": {
        const a = checkArg(0, void 0);
        if (a.kind === "list" && a.item.kind === "list") return a.item;
        if (a.kind === "list" && a.item.kind === "never") return typeList(TYPE_NEVER);
        if (a.kind !== "hole") err("TYPE_MISMATCH", `Expected list<list<T>>, found '${typeToString(a)}'`, argSpan(0));
        return TYPE_HOLE;
      }
      case "range":
        expectType(checkArg(0, TYPE_NUM), TYPE_NUM, argSpan(0), scope);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        return typeList(TYPE_NUM);
      case "len":
        expectListArg(0);
        return TYPE_NUM;
      case "at": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        return a?.kind === "list" ? a.item : TYPE_HOLE;
      }
      case "at_or": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        const itemT = a?.kind === "list" ? a.item : void 0;
        const fbT = checkArg(2, itemT);
        return itemT ? unifyTypes(itemT, fbT) ?? itemT : fbT;
      }
      case "reverse":
        return expectListArg(0) ?? TYPE_HOLE;
      case "slice": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        expectType(checkArg(2, TYPE_NUM), TYPE_NUM, argSpan(2), scope);
        return a ?? TYPE_HOLE;
      }
      case "rotate":
      case "cycle": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        return a ?? TYPE_HOLE;
      }
      case "contains": {
        const a = expectListArg(0);
        const vT = checkArg(1, a?.kind === "list" ? a.item : void 0);
        if (a?.kind === "list" && !unifyTypes(a.item, vT)) {
          err("TYPE_MISMATCH", `Cannot search list<${typeToString(a.item)}> for '${typeToString(vT)}'`, argSpan(1), {
            expected: typeToString(a.item),
            found: typeToString(vT)
          });
        }
        return TYPE_BOOL;
      }
      case "interleave": {
        const a = expectListArg(0);
        const b = expectListArg(1);
        if (!a || !b) return TYPE_HOLE;
        const u = unifyTypes(a, b);
        if (!u) {
          err("TYPE_MISMATCH", `Cannot interleave '${typeToString(a)}' and '${typeToString(b)}'`, span, {
            expected: typeToString(a),
            found: typeToString(b)
          });
          return a;
        }
        return u;
      }
      case "zip_with": {
        const a = expectListArg(0);
        const b = expectListArg(1);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          if (a?.kind === "list") expectType(a.item, fnSig.params[0].type, argSpan(0), scope);
          if (b?.kind === "list") expectType(b.item, fnSig.params[1].type, argSpan(1), scope);
          return typeList(fnSig.returnType);
        }
        return TYPE_HOLE;
      }
      case "scan": {
        const a = expectListArg(0);
        const initT = checkArg(1, void 0);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          expectType(initT, fnSig.params[0].type, argSpan(1), scope);
          if (a?.kind === "list") expectType(a.item, fnSig.params[1].type, argSpan(0), scope);
          expectType(fnSig.returnType, fnSig.params[0].type, argSpan(2), scope);
          return typeList(fnSig.returnType);
        }
        return typeList(initT);
      }
      default:
        return TYPE_HOLE;
    }
  };
  const checkExpr = (expr, scope, expected, depth = 0) => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Expression nesting exceeds maxNesting (${limits.maxNesting})`, expr.span);
      return TYPE_HOLE;
    }
    let resultType = TYPE_HOLE;
    switch (expr.kind) {
      case "NumLit":
        resultType = TYPE_NUM;
        break;
      case "BoolLit":
        resultType = TYPE_BOOL;
        break;
      case "TextLit":
        resultType = TYPE_TEXT;
        break;
      case "UnitLit":
        resultType = TYPE_UNIT;
        break;
      case "HoleExpr":
        holes.push({ nodeId: expr.id, name: expr.name, span: expr.span, expectedType: expected ? typeToString(expected) : "unknown", scope: snapshotScope(scope) });
        resultType = TYPE_HOLE;
        break;
      case "Ident": {
        const t = scope.get(expr.name);
        if (!t) {
          err("UNDEFINED_IDENTIFIER", `Undefined identifier '${expr.name}'`, expr.span, {
            scope: snapshotScope(scope),
            suggestions: closestNames(expr.name, scope.keys())
          });
        } else {
          resultType = t;
        }
        break;
      }
      case "ListLit": {
        const itemExpected = expected?.kind === "list" ? expected.item : void 0;
        if (expr.items.length === 0) {
          resultType = typeList(itemExpected ?? TYPE_NEVER);
        } else {
          let elemType = checkExpr(expr.items[0], scope, itemExpected, depth + 1);
          for (let i = 1; i < expr.items.length; i++) {
            const it = checkExpr(expr.items[i], scope, itemExpected ?? elemType, depth + 1);
            const u = unifyTypes(elemType, it);
            if (!u) {
              err("LIST_ELEMENT_MISMATCH", `List element ${i} has type '${typeToString(it)}', expected '${typeToString(elemType)}'`, expr.items[i].span, {
                expected: typeToString(elemType),
                found: typeToString(it)
              });
            } else elemType = u;
          }
          resultType = typeList(elemType);
        }
        break;
      }
      case "RecordLit": {
        const fields = /* @__PURE__ */ Object.create(null);
        const recExpected = expected?.kind === "record" ? expected.fields : void 0;
        for (const f of expr.fields) fields[f.name] = checkExpr(f.value, scope, recExpected?.[f.name], depth + 1);
        resultType = typeRecord(fields);
        break;
      }
      case "RecordUpdateExpr": {
        const baseT = checkExpr(expr.base, scope, expected, depth + 1);
        if (baseT.kind === "hole") {
          for (const f of expr.fields) checkExpr(f.value, scope, void 0, depth + 1);
          resultType = TYPE_HOLE;
        } else if (baseT.kind !== "record") {
          err("NOT_A_RECORD", `Cannot update non-record type '${typeToString(baseT)}'`, expr.base.span, { found: typeToString(baseT) });
          for (const f of expr.fields) checkExpr(f.value, scope, void 0, depth + 1);
        } else {
          for (const f of expr.fields) {
            if (!(f.name in baseT.fields)) {
              err("UNKNOWN_FIELD", `Record has no field '${f.name}'`, f.span, {
                suggestions: closestNames(f.name, Object.keys(baseT.fields))
              });
              checkExpr(f.value, scope, void 0, depth + 1);
            } else {
              const valT = checkExpr(f.value, scope, baseT.fields[f.name], depth + 1);
              expectType(valT, baseT.fields[f.name], f.value.span, scope);
            }
          }
          resultType = baseT;
        }
        break;
      }
      case "PipeExpr": {
        let lhsExpected;
        if (expr.target.kind === "CallExpr") {
          const spec = BUILTIN_MAP.get(expr.target.callee);
          if (spec) {
            if (spec.paramTypes?.[0]) {
              lhsExpected = spec.paramTypes[0];
            } else if (expr.target.callee === "repeat" || expr.target.callee === "range") {
              lhsExpected = TYPE_NUM;
            } else if (expr.target.callee === "map" || expr.target.callee === "filter") {
              const fnArg = expr.target.args[0];
              const fnSig = fnArg?.kind === "Ident" ? functions.get(fnArg.name) : void 0;
              if (fnSig && fnSig.params.length === 1) lhsExpected = typeList(fnSig.params[0].type);
            } else if (expr.target.callee === "map_ctx" || expr.target.callee === "filter_ctx" || expr.target.callee === "zip_with") {
              const fnArg = expr.target.args[1];
              const fnSig = fnArg?.kind === "Ident" ? functions.get(fnArg.name) : void 0;
              if (fnSig && fnSig.params.length === 2) lhsExpected = typeList(fnSig.params[0].type);
            } else if (expr.target.callee === "fold" || expr.target.callee === "scan") {
              const fnArg = expr.target.args[1];
              const fnSig = fnArg?.kind === "Ident" ? functions.get(fnArg.name) : void 0;
              if (fnSig && fnSig.params.length === 2) lhsExpected = typeList(fnSig.params[1].type);
            } else if ((expr.target.callee === "reverse" || expr.target.callee === "slice" || expr.target.callee === "rotate" || expr.target.callee === "cycle" || expr.target.callee === "concat" || expr.target.callee === "interleave") && expected?.kind === "list") {
              lhsExpected = expected;
            }
          } else {
            const fnSig = functions.get(expr.target.callee);
            if (fnSig) lhsExpected = fnSig.params[0]?.type;
          }
        } else if (expr.target.kind === "CapCallExpr") {
          const pureFn = pureFunctions.get(expr.target.capability);
          if (pureFn) lhsExpected = pureFn.params[0]?.type;
        }
        const leftT = checkExpr(expr.left, scope, lhsExpected, depth + 1);
        if (expr.target.kind === "CallExpr") {
          if (BUILTIN_MAP.has(expr.target.callee)) {
            resultType = checkBuiltinCall(
              expr.target.callee,
              expr.target.args,
              expr.target.span,
              scope,
              depth,
              { type: leftT, span: expr.left.span }
            );
            recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
          } else {
            const fnSig = functions.get(expr.target.callee);
            if (!fnSig) {
              err("UNKNOWN_FUNCTION", `Unknown function '${expr.target.callee}'`, expr.target.span, {
                suggestions: closestNames(expr.target.callee, [...BUILTIN_MAP.keys(), ...functions.keys()])
              });
              for (const a of expr.target.args) checkExpr(a, scope, void 0, depth + 1);
            } else {
              if (currentFnName) callEdges.get(currentFnName)?.add(expr.target.callee);
              if (1 + expr.target.args.length !== fnSig.params.length) {
                err("ARITY_MISMATCH", `Function '${expr.target.callee}' expects ${fnSig.params.length} arguments, got ${1 + expr.target.args.length}`, expr.target.span);
              }
              if (fnSig.params[0]) expectType(leftT, fnSig.params[0].type, expr.left.span, scope);
              for (let i = 0; i < expr.target.args.length; i++) {
                const paramT = fnSig.params[i + 1]?.type;
                const argT = checkExpr(expr.target.args[i], scope, paramT, depth + 1);
                if (paramT) expectType(argT, paramT, expr.target.args[i].span, scope);
              }
              resultType = fnSig.returnType;
              recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
            }
          }
        } else if (expr.target.kind === "CapCallExpr") {
          const pureFn = pureFunctions.get(expr.target.capability);
          if (pureFn) {
            if (1 + expr.target.args.length !== pureFn.params.length) {
              err("ARITY_MISMATCH", `Pure function '${pureFn.name}' expects ${pureFn.params.length} arguments, got ${1 + expr.target.args.length}`, expr.target.span);
            }
            if (pureFn.params[0]) expectType(leftT, pureFn.params[0].type, expr.left.span, scope);
            for (let i = 0; i < expr.target.args.length; i++) {
              const paramT = pureFn.params[i + 1]?.type;
              const argT = checkExpr(expr.target.args[i], scope, paramT, depth + 1);
              if (paramT) expectType(argT, paramT, expr.target.args[i].span, scope);
            }
            resultType = pureFn.returnType;
            recordNode(expr.target.id, "PureLibCall", expr.target.span, resultType, scope);
          } else if (context.manifest.capabilities.has(expr.target.capability)) {
            err("PIPE_CAPABILITY_FORBIDDEN", `Cannot pipe into capability constructor '${expr.target.capability}'; call capabilities directly`, expr.target.span);
            for (const a of expr.target.args) checkExpr(a, scope, void 0, depth + 1);
          } else {
            err("PIPE_TARGET_INVALID", `Unknown pipe target '${expr.target.capability}'`, expr.target.span);
            for (const a of expr.target.args) checkExpr(a, scope, void 0, depth + 1);
          }
        } else {
          err("PIPE_TARGET_INVALID", "Right-hand side of '|>' must be a named function or pure library call", expr.target.span);
          checkExpr(expr.target, scope, void 0, depth + 1);
        }
        break;
      }
      case "FieldAccess": {
        const targetT = checkExpr(expr.target, scope, void 0, depth + 1);
        if (targetT.kind === "hole") resultType = TYPE_HOLE;
        else if (targetT.kind !== "record") {
          err("NOT_A_RECORD", `Cannot access field '${expr.field}' on type '${typeToString(targetT)}'`, expr.span, { found: typeToString(targetT) });
        } else if (!(expr.field in targetT.fields)) {
          err("UNKNOWN_FIELD", `Record has no field '${expr.field}'`, expr.span, { suggestions: closestNames(expr.field, Object.keys(targetT.fields)) });
        } else {
          resultType = targetT.fields[expr.field];
        }
        break;
      }
      case "UnaryExpr": {
        const reqT = expr.op === "-" ? TYPE_NUM : TYPE_BOOL;
        expectType(checkExpr(expr.operand, scope, reqT, depth + 1), reqT, expr.operand.span, scope);
        resultType = reqT;
        break;
      }
      case "BinaryExpr": {
        if (expr.op === "++") {
          expectType(checkExpr(expr.left, scope, TYPE_TEXT, depth + 1), TYPE_TEXT, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_TEXT, depth + 1), TYPE_TEXT, expr.right.span, scope);
          resultType = TYPE_TEXT;
        } else if (expr.op === "&&" || expr.op === "||") {
          expectType(checkExpr(expr.left, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.right.span, scope);
          resultType = TYPE_BOOL;
        } else if (expr.op === "==" || expr.op === "!=") {
          const lt = checkExpr(expr.left, scope, void 0, depth + 1);
          const rt = checkExpr(expr.right, scope, lt, depth + 1);
          if (!unifyTypes(lt, rt)) {
            err("TYPE_MISMATCH", `Cannot compare '${typeToString(lt)}' and '${typeToString(rt)}'`, expr.span, { expected: typeToString(lt), found: typeToString(rt) });
          }
          resultType = TYPE_BOOL;
        } else {
          expectType(checkExpr(expr.left, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.right.span, scope);
          resultType = expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" ? TYPE_BOOL : TYPE_NUM;
        }
        break;
      }
      case "IfExpr": {
        expectType(checkExpr(expr.cond, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.cond.span, scope);
        const thenT = checkBlock(expr.thenBranch, scope, expected, depth + 1);
        const elseT = checkBlock(expr.elseBranch, scope, expected, depth + 1);
        const unified = unifyTypes(thenT, elseT);
        if (!unified) {
          err("BRANCH_TYPE_MISMATCH", `'if' branches have incompatible types '${typeToString(thenT)}' and '${typeToString(elseT)}'`, expr.span, {
            expected: typeToString(thenT),
            found: typeToString(elseT)
          });
        } else resultType = unified;
        break;
      }
      case "CallExpr": {
        if (BUILTIN_MAP.has(expr.callee)) {
          resultType = checkBuiltinCall(expr.callee, expr.args, expr.span, scope, depth);
        } else {
          const fnSig = functions.get(expr.callee);
          if (!fnSig) {
            err("UNKNOWN_FUNCTION", `Unknown function '${expr.callee}'`, expr.span, {
              suggestions: closestNames(expr.callee, [...BUILTIN_MAP.keys(), ...functions.keys()])
            });
            for (const a of expr.args) checkExpr(a, scope, void 0, depth + 1);
          } else {
            if (currentFnName) callEdges.get(currentFnName)?.add(expr.callee);
            if (expr.args.length !== fnSig.params.length) {
              err("ARITY_MISMATCH", `Function '${expr.callee}' expects ${fnSig.params.length} arguments, got ${expr.args.length}`, expr.span);
            }
            for (let i = 0; i < expr.args.length; i++) {
              const paramT = fnSig.params[i]?.type;
              const argT = checkExpr(expr.args[i], scope, paramT, depth + 1);
              if (paramT) expectType(argT, paramT, expr.args[i].span, scope);
            }
            resultType = fnSig.returnType;
          }
        }
        break;
      }
      case "CapCallExpr": {
        const pureFn = pureFunctions.get(expr.capability);
        if (pureFn) {
          if (expr.args.length !== pureFn.params.length) {
            err("ARITY_MISMATCH", `Pure function '${pureFn.name}' expects ${pureFn.params.length} arguments, got ${expr.args.length}`, expr.span);
          }
          for (let i = 0; i < expr.args.length; i++) {
            const p = pureFn.params[i];
            const argT = checkExpr(expr.args[i], scope, p?.type, depth + 1);
            if (p) expectType(argT, p.type, expr.args[i].span, scope);
          }
          resultType = pureFn.returnType;
          recordNode(expr.id, "PureLibCall", expr.span, resultType, scope);
          return resultType;
        }
        const contract = context.manifest.capabilities.get(expr.capability);
        if (!contract) {
          err("CAPABILITY_UNKNOWN", `Unknown capability '${expr.capability}'`, expr.span, {
            suggestions: closestNames(expr.capability, context.manifest.capabilities.keys())
          });
          for (const a of expr.args) checkExpr(a, scope, void 0, depth + 1);
          resultType = TYPE_ACTION;
          break;
        }
        const entry = capSpans.get(contract.name) ?? { effect: contract.effect, spans: [] };
        entry.spans.push(expr.span);
        capSpans.set(contract.name, entry);
        if (expr.args.length !== contract.parameters.length) {
          err("CAPABILITY_ARITY", `Capability '${contract.name}' expects ${contract.parameters.length} arguments, got ${expr.args.length}`, expr.span);
        }
        for (let i = 0; i < expr.args.length; i++) {
          const argExpr = expr.args[i];
          const p = contract.parameters[i];
          const argT = checkExpr(argExpr, scope, p?.type, depth + 1);
          if (!p) continue;
          if (containsTypeKind(argT, "action")) {
            err("NESTED_ACTION_FORBIDDEN", "Capability arguments cannot contain action values", argExpr.span);
          } else {
            expectType(argT, p.type, argExpr.span, scope);
          }
          const staticNum = argExpr.kind === "NumLit" ? argExpr.value : argExpr.kind === "UnaryExpr" && argExpr.op === "-" && argExpr.operand.kind === "NumLit" ? -argExpr.operand.value : null;
          if (staticNum !== null) {
            const vErr = validateScalarConstraint(p, staticNum, contract.name);
            if (vErr) err(vErr.code, vErr.message, argExpr.span);
          } else if (argExpr.kind === "TextLit") {
            const vErr = validateScalarConstraint(p, argExpr.value, contract.name);
            if (vErr) err(vErr.code, vErr.message, argExpr.span);
          }
        }
        resultType = TYPE_ACTION;
        break;
      }
    }
    recordNode(expr.id, expr.kind, expr.span, resultType, scope);
    return resultType;
  };
  for (const sig of functions.values()) {
    currentFnName = sig.name;
    const scope = /* @__PURE__ */ new Map();
    for (const p of sig.params) scope.set(p.name, p.type);
    const actualRet = checkBlock(sig.decl.body, scope, sig.returnType);
    expectType(actualRet, sig.returnType, sig.decl.body.result.span, scope, `Function '${sig.name}' returns '${typeToString(actualRet)}', expected '${typeToString(sig.returnType)}'`);
  }
  currentFnName = null;
  const color = /* @__PURE__ */ new Map();
  const dfsCycle = (fnName, stack) => {
    color.set(fnName, 1);
    for (const next of callEdges.get(fnName) ?? []) {
      const c = color.get(next) ?? 0;
      if (c === 1) {
        const cycle = [...stack.slice(stack.indexOf(next)), next].join(" -> ");
        err("RECURSION_FORBIDDEN", `Recursive call cycle detected: ${cycle}`, functions.get(fnName).decl.span);
      } else if (c === 0) dfsCycle(next, [...stack, next]);
    }
    color.set(fnName, 2);
  };
  for (const fnName of functions.keys()) {
    if ((color.get(fnName) ?? 0) === 0) dfsCycle(fnName, [fnName]);
  }
  for (const h of handlers.values()) {
    const scope = /* @__PURE__ */ new Map();
    if (h.decl.params.length === 1 && h.eventType) scope.set(h.decl.params[0].name, h.eventType);
    else if (h.decl.params.length === 2 && h.stateType && h.eventType) {
      scope.set(h.decl.params[0].name, h.stateType);
      scope.set(h.decl.params[1].name, h.eventType);
    }
    const actualRet = checkBlock(h.decl.body, scope, h.returnType);
    expectType(actualRet, h.returnType, h.decl.body.result.span, scope, `Handler '${h.event}' returns '${typeToString(actualRet)}', expected '${typeToString(h.returnType)}'`);
  }
  const requiredCapabilities = Array.from(capSpans.entries()).map(([name, v]) => ({
    name,
    effect: v.effect,
    spans: Object.freeze(v.spans)
  }));
  const status = diagnostics.length > 0 ? "invalid" : holes.length > 0 ? "incomplete" : "valid";
  const cp = Object.freeze({
    status,
    revision,
    source,
    syntax,
    ast,
    diagnostics: Object.freeze(diagnostics),
    holes: Object.freeze(holes),
    functions,
    handlers,
    requiredCapabilities: Object.freeze(requiredCapabilities),
    nodeMap,
    manifest: context.manifest,
    pureFunctions,
    libraryIds: Object.freeze(libraryIds),
    limits
  });
  VALID_CHECKED_PROGRAMS.add(cp);
  return cp;
}

// src/core/eval.ts
var EvalError = class extends Error {
  constructor(code, message, span) {
    super(message);
    this.code = code;
    this.span = span;
  }
  code;
  span;
};
function normNum(n) {
  if (!Number.isFinite(n)) {
    throw new EvalError("NON_FINITE_NUMBER", `Numeric result is not finite (${String(n)})`);
  }
  return n === 0 ? 0 : n;
}
var Tracker = class {
  constructor(limits) {
    this.limits = limits;
  }
  limits;
  fuelUsed = 0;
  allocationsUsed = 0;
  callDepth = 0;
  maxCallDepthReached = 0;
  actionCount = 0;
  burnFuel(amount = 1, span) {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new EvalError("INVALID_METERING", `Invalid fuel increment (${String(amount)})`, span);
    }
    this.fuelUsed += amount;
    if (this.fuelUsed > this.limits.maxFuel) {
      throw new EvalError("FUEL_EXHAUSTED", `Evaluation exceeded maxFuel (${this.limits.maxFuel})`, span);
    }
  }
  alloc(count = 1, span) {
    if (!Number.isInteger(count) || count < 0) {
      throw new EvalError("INVALID_METERING", `Invalid allocation increment (${String(count)})`, span);
    }
    this.allocationsUsed += count;
    if (this.allocationsUsed > this.limits.maxAllocations) {
      throw new EvalError("ALLOCATION_LIMIT", `Allocations exceeded maxAllocations (${this.limits.maxAllocations})`, span);
    }
  }
  enterCall(span) {
    this.callDepth++;
    if (this.callDepth > this.maxCallDepthReached) this.maxCallDepthReached = this.callDepth;
    if (this.callDepth > this.limits.maxCallDepth) {
      throw new EvalError("CALL_DEPTH_EXCEEDED", `Call depth exceeded maxCallDepth (${this.limits.maxCallDepth})`, span);
    }
  }
  leaveCall() {
    this.callDepth--;
  }
  metrics() {
    return {
      fuelUsed: this.fuelUsed,
      fuelLimit: this.limits.maxFuel,
      allocationsUsed: this.allocationsUsed,
      allocationsLimit: this.limits.maxAllocations,
      maxCallDepthReached: this.maxCallDepthReached,
      actionCount: this.actionCount
    };
  }
};
function valuesEqual(a, b, tracker, depth = 0) {
  if (depth > tracker.limits.maxNesting) {
    throw new EvalError("INPUT_TOO_DEEP", `Equality comparison exceeds maxNesting (${tracker.limits.maxNesting})`);
  }
  tracker.burnFuel();
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (isUnitValue(a) && isUnitValue(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!valuesEqual(a[i], b[i], tracker, depth + 1)) return false;
    }
    return true;
  }
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
    if (isActionValue(a) || isActionValue(b)) {
      if (!isActionValue(a) || !isActionValue(b)) return false;
      return a.capability === b.capability && a.version === b.version && valuesEqual(a.args, b.args, tracker, depth + 1);
    }
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (const k of ak) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!valuesEqual(a[k], b[k], tracker, depth + 1)) return false;
    }
    return true;
  }
  return false;
}
function validateCapabilityArgValue(contract, idx, val, span, depth = 0, maxDepth = 32) {
  if (depth > maxDepth) {
    throw new EvalError("INPUT_TOO_DEEP", `Capability argument exceeds maxNesting (${maxDepth})`, span);
  }
  const p = contract.parameters[idx];
  const checkNested = (v, d) => {
    if (d > maxDepth) throw new EvalError("INPUT_TOO_DEEP", `Capability argument exceeds maxNesting (${maxDepth})`, span);
    if (isActionValue(v)) {
      throw new EvalError("NESTED_ACTION_FORBIDDEN", "Action values cannot be nested inside capability arguments", span);
    }
    if (typeof v === "number" && !Number.isFinite(v)) {
      throw new EvalError("NON_FINITE_NUMBER", `Non-finite argument for '${p.name}'`, span);
    }
    if (Array.isArray(v)) {
      for (const item of v) checkNested(item, d + 1);
    } else if (typeof v === "object" && v !== null && !isUnitValue(v)) {
      for (const k of Object.keys(v)) checkNested(v[k], d + 1);
    }
  };
  checkNested(val, depth);
  if (typeof val === "number" || typeof val === "string") {
    const err = validateScalarConstraint(p, val, contract.name);
    if (err) throw new EvalError(err.code, err.message, span);
  }
}
function plan(checked, eventName, eventPayload = null, state = null, overrideLimits) {
  const limits = { ...checked.limits, ...overrideLimits };
  const tracker = new Tracker(limits);
  if (!isCheckedProgramAuthentic(checked)) {
    return {
      ok: false,
      error: { code: "UNVERIFIED_PROGRAM", message: "Program was not produced by Simon's checker" },
      metrics: tracker.metrics()
    };
  }
  if (checked.status !== "valid" || !checked.ast) {
    return {
      ok: false,
      error: {
        code: checked.status === "incomplete" ? "PROGRAM_INCOMPLETE" : "PROGRAM_INVALID",
        message: `Cannot plan ${checked.status} program`
      },
      metrics: tracker.metrics()
    };
  }
  const handler = checked.handlers.get(eventName);
  if (!handler) {
    return {
      ok: false,
      error: { code: "UNKNOWN_EVENT", message: `No handler registered for event '${eventName}'` },
      metrics: tracker.metrics()
    };
  }
  try {
    const scope = /* @__PURE__ */ new Map();
    let inputStatePlain = null;
    const importOpts = {
      maxDepth: limits.maxNesting,
      maxListLength: limits.maxListLength,
      maxRecordFields: limits.maxRecordFields,
      maxStringLength: limits.maxStringLength,
      freeze: true,
      onStep: () => tracker.burnFuel(1)
    };
    if (handler.mode === "stateless") {
      if (state !== null && state !== void 0) {
        inputStatePlain = snapshotUntypedPlainData(state, limits.maxStateBytes, limits.maxNesting);
      }
      if (handler.eventType && handler.decl.params[0]) {
        const evBudget = { bytes: 0, maxBytes: limits.maxActionPayloadBytes, errorCode: "INVALID_INPUT" };
        scope.set(handler.decl.params[0].name, snapshotPlainValue(eventPayload, handler.eventType, evBudget, "event", importOpts));
      }
    } else if (handler.mode === "event_transition") {
      if (handler.eventType && handler.decl.params[0]) {
        const evBudget = { bytes: 0, maxBytes: limits.maxActionPayloadBytes, errorCode: "INVALID_INPUT" };
        scope.set(handler.decl.params[0].name, snapshotPlainValue(eventPayload, handler.eventType, evBudget, "event", importOpts));
      }
    } else {
      const stateBudget = { bytes: 0, maxBytes: limits.maxStateBytes, errorCode: "STATE_TOO_LARGE" };
      const sVal = snapshotPlainValue(state, handler.stateType, stateBudget, "state", importOpts);
      const evBudget = { bytes: 0, maxBytes: limits.maxActionPayloadBytes, errorCode: "INVALID_INPUT" };
      scope.set(handler.decl.params[0].name, sVal);
      scope.set(handler.decl.params[1].name, snapshotPlainValue(eventPayload, handler.eventType, evBudget, "event", importOpts));
      const outStateBudget = { bytes: 0, maxBytes: limits.maxStateBytes, errorCode: "STATE_TOO_LARGE" };
      inputStatePlain = exportBoundedJsonWithBudget(sVal, outStateBudget, limits.maxNesting);
    }
    const invokeUserFn = (sig, args, span) => {
      tracker.enterCall(span);
      try {
        const fnScope = /* @__PURE__ */ new Map();
        for (let i = 0; i < sig.params.length; i++) {
          fnScope.set(sig.params[i].name, args[i]);
        }
        return evalBlock(sig.decl.body, fnScope);
      } finally {
        tracker.leaveCall();
      }
    };
    const invokePureLibFn = (fn, args, span) => {
      tracker.burnFuel(1, span);
      try {
        const res = fn.impl(args, {
          burnFuel: (amt = 1) => tracker.burnFuel(amt, span),
          alloc: (cnt = 1) => tracker.alloc(cnt, span),
          limits
        });
        const outBudget = {
          bytes: 0,
          maxBytes: Math.max(limits.maxStateBytes, limits.maxActionPayloadBytes),
          errorCode: "PURE_LIB_OUTPUT_TOO_LARGE"
        };
        try {
          return snapshotPlainValue(res, fn.returnType, outBudget, fn.name, {
            maxDepth: limits.maxNesting,
            maxListLength: limits.maxListLength,
            maxRecordFields: limits.maxRecordFields,
            maxStringLength: limits.maxStringLength,
            freeze: true,
            onStep: () => tracker.burnFuel(1, span),
            onAlloc: () => tracker.alloc(1, span)
          });
        } catch (e) {
          if (e instanceof DataBoundaryError && e.code === "INVALID_INPUT") {
            throw new EvalError("PURE_LIB_CONTRACT_VIOLATION", e.message, span);
          }
          throw e;
        }
      } catch (e) {
        if (e instanceof EvalError || e instanceof DataBoundaryError) throw e;
        throw new EvalError("PURE_LIB_ERROR", e instanceof Error ? e.message : String(e), span);
      }
    };
    const evalBlock = (block, env) => {
      const local = new Map(env);
      for (const l of block.lets) {
        local.set(l.name, evalExpr(l.value, local));
      }
      return evalExpr(block.result, local);
    };
    const evalBuiltin = (name, args, env, span, pipedFirst) => {
      const offset = pipedFirst ? 1 : 0;
      const evalArg = (i) => pipedFirst && i === 0 ? pipedFirst.value : evalExpr(args[i - offset], env);
      const fnArgName = (i) => args[i - offset].name;
      switch (name) {
        case "map":
        case "filter": {
          const list = evalArg(0);
          const fnSig = checked.functions.get(fnArgName(1));
          const out = [];
          for (const item of list) {
            tracker.burnFuel(1, span);
            const r = invokeUserFn(fnSig, [item], span);
            if (name === "map") out.push(r);
            else if (r === true) out.push(item);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "map_ctx":
        case "filter_ctx": {
          const list = evalArg(0);
          const ctx = evalArg(1);
          const fnSig = checked.functions.get(fnArgName(2));
          const out = [];
          for (const item of list) {
            tracker.burnFuel(1, span);
            const r = invokeUserFn(fnSig, [item, ctx], span);
            if (name === "map_ctx") out.push(r);
            else if (r === true) out.push(item);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "fold": {
          const list = evalArg(0);
          let acc = evalArg(1);
          const fnSig = checked.functions.get(fnArgName(2));
          for (const item of list) {
            tracker.burnFuel(1, span);
            acc = invokeUserFn(fnSig, [acc, item], span);
          }
          return acc;
        }
        case "repeat": {
          const count = evalArg(0);
          const val = evalArg(1);
          if (!Number.isInteger(count) || count < 0) {
            throw new EvalError("INVALID_ARGUMENT", `repeat count must be a non-negative integer, got ${count}`, span);
          }
          if (count > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `repeat(${count}) exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out = [];
          for (let i = 0; i < count; i++) {
            tracker.burnFuel(1, span);
            out.push(val);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "concat": {
          const a = evalArg(0);
          const b = evalArg(1);
          if (a.length + b.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `concat length ${a.length + b.length} exceeds maxListLength (${limits.maxListLength})`, span);
          }
          tracker.burnFuel(Math.max(1, a.length + b.length), span);
          tracker.alloc(1, span);
          return Object.freeze([...a, ...b]);
        }
        case "flatten": {
          const lists = evalArg(0);
          const out = [];
          for (const sub of lists) {
            tracker.burnFuel(1, span);
            if (out.length + sub.length > limits.maxListLength) {
              throw new EvalError("LIST_TOO_LONG", `flatten exceeds maxListLength (${limits.maxListLength})`, span);
            }
            for (const item of sub) {
              tracker.burnFuel(1, span);
              out.push(item);
            }
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "range": {
          const start = evalArg(0);
          const end = evalArg(1);
          if (!Number.isInteger(start) || !Number.isInteger(end)) {
            throw new EvalError("INVALID_ARGUMENT", `range bounds must be integers`, span);
          }
          const len = Math.max(0, end - start);
          if (len > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `range(${start}, ${end}) exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out = [];
          for (let v = start; v < end; v++) {
            tracker.burnFuel(1, span);
            out.push(v === 0 ? 0 : v);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "len":
          return evalArg(0).length;
        case "at": {
          const list = evalArg(0);
          const idx = evalArg(1);
          if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
            throw new EvalError("INDEX_OUT_OF_BOUNDS", `Index ${idx} out of bounds for list of length ${list.length}`, span);
          }
          return list[idx];
        }
        case "at_or": {
          const list = evalArg(0);
          const idx = evalArg(1);
          const fallback = evalArg(2);
          if (!Number.isInteger(idx)) {
            throw new EvalError("INVALID_ARGUMENT", `at_or index must be an integer, got ${idx}`, span);
          }
          return idx >= 0 && idx < list.length ? list[idx] : fallback;
        }
        case "reverse": {
          const list = evalArg(0);
          tracker.burnFuel(Math.max(1, list.length), span);
          tracker.alloc(1, span);
          return Object.freeze([...list].reverse());
        }
        case "slice": {
          const list = evalArg(0);
          const start = evalArg(1);
          const end = evalArg(2);
          if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > list.length) {
            throw new EvalError("INDEX_OUT_OF_BOUNDS", `Invalid slice [${start}, ${end}) for list of length ${list.length}`, span);
          }
          tracker.burnFuel(Math.max(1, end - start), span);
          tracker.alloc(1, span);
          return Object.freeze(list.slice(start, end));
        }
        case "contains": {
          const list = evalArg(0);
          const target = evalArg(1);
          for (const item of list) {
            tracker.burnFuel(1, span);
            if (valuesEqual(item, target, tracker)) return true;
          }
          return false;
        }
        case "zip_with": {
          const a = evalArg(0);
          const b = evalArg(1);
          if (a.length !== b.length) {
            throw new EvalError("LENGTH_MISMATCH", `zip_with requires equal-length lists (${a.length} != ${b.length})`, span);
          }
          const fnSig = checked.functions.get(fnArgName(2));
          const out = [];
          for (let i = 0; i < a.length; i++) {
            tracker.burnFuel(1, span);
            out.push(invokeUserFn(fnSig, [a[i], b[i]], span));
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "scan": {
          const list = evalArg(0);
          let acc = evalArg(1);
          const fnSig = checked.functions.get(fnArgName(2));
          if (list.length + 1 > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `scan output exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out = [acc];
          for (const item of list) {
            tracker.burnFuel(1, span);
            acc = invokeUserFn(fnSig, [acc, item], span);
            out.push(acc);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "rotate": {
          const list = evalArg(0);
          const k = evalArg(1);
          if (!Number.isInteger(k)) {
            throw new EvalError("INVALID_ARGUMENT", `rotate shift must be an integer, got ${k}`, span);
          }
          tracker.burnFuel(Math.max(1, list.length), span);
          tracker.alloc(1, span);
          if (list.length === 0) return Object.freeze([]);
          const shift = (k % list.length + list.length) % list.length;
          return Object.freeze([...list.slice(shift), ...list.slice(0, shift)]);
        }
        case "interleave": {
          const a = evalArg(0);
          const b = evalArg(1);
          if (a.length + b.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `interleave exceeds maxListLength (${limits.maxListLength})`, span);
          }
          tracker.burnFuel(Math.max(1, a.length + b.length), span);
          tracker.alloc(1, span);
          const out = [];
          const n = Math.max(a.length, b.length);
          for (let i = 0; i < n; i++) {
            if (i < a.length) out.push(a[i]);
            if (i < b.length) out.push(b[i]);
          }
          return Object.freeze(out);
        }
        case "cycle": {
          const list = evalArg(0);
          const n = evalArg(1);
          if (!Number.isInteger(n) || n < 0) {
            throw new EvalError("INVALID_ARGUMENT", `cycle count must be non-negative integer, got ${n}`, span);
          }
          if (n > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `cycle(${n}) exceeds maxListLength (${limits.maxListLength})`, span);
          }
          if (list.length === 0 && n > 0) {
            throw new EvalError("EMPTY_CYCLE", "Cannot cycle an empty list to positive length", span);
          }
          const out = [];
          for (let i = 0; i < n; i++) {
            tracker.burnFuel(1, span);
            out.push(list[i % list.length]);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "euclid": {
          const hits = evalArg(0);
          const steps = evalArg(1);
          if (!Number.isInteger(hits) || !Number.isInteger(steps) || steps <= 0 || hits < 0 || hits > steps) {
            throw new EvalError("INVALID_ARGUMENT", `euclid(${hits}, ${steps}) requires 0 <= hits <= steps and steps >= 1`, span);
          }
          if (steps > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `euclid steps ${steps} exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out = [];
          for (let i = 0; i < steps; i++) {
            tracker.burnFuel(1, span);
            out.push(i * hits % steps < hits);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "abs":
          return normNum(Math.abs(evalArg(0)));
        case "min":
          return normNum(Math.min(evalArg(0), evalArg(1)));
        case "max":
          return normNum(Math.max(evalArg(0), evalArg(1)));
        case "clamp": {
          const x = evalArg(0);
          const lo = evalArg(1);
          const hi = evalArg(2);
          if (lo > hi) throw new EvalError("INVALID_RANGE", `clamp min ${lo} > max ${hi}`, span);
          return normNum(Math.min(Math.max(x, lo), hi));
        }
        case "floor":
          return normNum(Math.floor(evalArg(0)));
        case "ceil":
          return normNum(Math.ceil(evalArg(0)));
        case "round":
          return normNum(Math.round(evalArg(0)));
        case "sqrt": {
          const x = evalArg(0);
          if (x < 0) throw new EvalError("NON_FINITE_NUMBER", `sqrt(${x}) is not a real finite number`, span);
          return normNum(Math.sqrt(x));
        }
        case "sin":
          return normNum(Math.sin(evalArg(0)));
        case "cos":
          return normNum(Math.cos(evalArg(0)));
        case "num_to_text":
          return String(normNum(evalArg(0)));
        case "bool_to_text":
          return evalArg(0) ? "true" : "false";
        case "str_len":
          return evalArg(0).length;
        default:
          throw new EvalError("UNKNOWN_BUILTIN", `Unknown builtin '${name}'`, span);
      }
    };
    const evalExpr = (expr, env) => {
      tracker.burnFuel(1, expr.span);
      switch (expr.kind) {
        case "NumLit":
          return expr.value;
        case "BoolLit":
          return expr.value;
        case "TextLit":
          return expr.value;
        case "UnitLit":
          return UNIT_VALUE;
        case "Ident":
          return env.get(expr.name);
        case "HoleExpr":
          throw new EvalError("UNRESOLVED_HOLE", `Cannot evaluate hole ?${expr.name}`, expr.span);
        case "ListLit": {
          if (expr.items.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `List exceeds maxListLength (${limits.maxListLength})`, expr.span);
          }
          tracker.alloc(1, expr.span);
          return Object.freeze(expr.items.map((it) => evalExpr(it, env)));
        }
        case "RecordLit": {
          if (expr.fields.length > limits.maxRecordFields) {
            throw new EvalError("RECORD_TOO_LARGE", `Record exceeds maxRecordFields (${limits.maxRecordFields})`, expr.span);
          }
          const rec = /* @__PURE__ */ Object.create(null);
          for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env);
          tracker.alloc(1, expr.span);
          return Object.freeze(rec);
        }
        case "RecordUpdateExpr": {
          const base = evalExpr(expr.base, env);
          const keys = Object.keys(base);
          tracker.burnFuel(keys.length, expr.span);
          const rec = /* @__PURE__ */ Object.create(null);
          for (const k of keys) rec[k] = base[k];
          for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env);
          tracker.alloc(1, expr.span);
          return Object.freeze(rec);
        }
        case "PipeExpr": {
          const lhs = evalExpr(expr.left, env);
          if (expr.target.kind === "CallExpr") {
            const fnSig = checked.functions.get(expr.target.callee);
            if (!fnSig) {
              return evalBuiltin(expr.target.callee, expr.target.args, env, expr.target.span, { value: lhs });
            }
            const rest2 = expr.target.args.map((a) => evalExpr(a, env));
            return invokeUserFn(fnSig, [lhs, ...rest2], expr.target.span);
          }
          const capTarget = expr.target;
          const pureFn = checked.pureFunctions.get(capTarget.capability);
          const rest = capTarget.args.map((a) => evalExpr(a, env));
          return invokePureLibFn(pureFn, [lhs, ...rest], capTarget.span);
        }
        case "FieldAccess":
          return evalExpr(expr.target, env)[expr.field];
        case "UnaryExpr": {
          const v = evalExpr(expr.operand, env);
          return expr.op === "-" ? normNum(-v) : !v;
        }
        case "BinaryExpr": {
          if (expr.op === "&&") return evalExpr(expr.left, env) && evalExpr(expr.right, env);
          if (expr.op === "||") return evalExpr(expr.left, env) || evalExpr(expr.right, env);
          const l = evalExpr(expr.left, env);
          const r = evalExpr(expr.right, env);
          switch (expr.op) {
            case "+":
              return normNum(l + r);
            case "-":
              return normNum(l - r);
            case "*":
              return normNum(l * r);
            case "/":
              if (r === 0) throw new EvalError("DIVISION_BY_ZERO", "Division by zero", expr.span);
              return normNum(l / r);
            case "%":
              if (r === 0) throw new EvalError("DIVISION_BY_ZERO", "Modulo by zero", expr.span);
              return normNum(l % r);
            case "++": {
              const s = l + r;
              if (s.length > limits.maxStringLength) {
                throw new EvalError("STRING_TOO_LONG", `String exceeds maxStringLength (${limits.maxStringLength})`, expr.span);
              }
              tracker.burnFuel(Math.max(1, Math.ceil(s.length / 64)), expr.span);
              tracker.alloc(1, expr.span);
              return s;
            }
            case "==":
              return valuesEqual(l, r, tracker);
            case "!=":
              return !valuesEqual(l, r, tracker);
            case "<":
              return l < r;
            case "<=":
              return l <= r;
            case ">":
              return l > r;
            case ">=":
              return l >= r;
          }
        }
        case "IfExpr":
          return evalExpr(expr.cond, env) === true ? evalBlock(expr.thenBranch, env) : evalBlock(expr.elseBranch, env);
        case "CallExpr": {
          const fnSig = checked.functions.get(expr.callee);
          if (!fnSig) return evalBuiltin(expr.callee, expr.args, env, expr.span);
          const args = expr.args.map((a) => evalExpr(a, env));
          return invokeUserFn(fnSig, args, expr.span);
        }
        case "CapCallExpr": {
          const pureFn = checked.pureFunctions.get(expr.capability);
          if (pureFn) {
            const args2 = expr.args.map((a) => evalExpr(a, env));
            return invokePureLibFn(pureFn, args2, expr.span);
          }
          const contract = checked.manifest.capabilities.get(expr.capability);
          const args = expr.args.map((a, idx) => {
            const val = evalExpr(a, env);
            validateCapabilityArgValue(contract, idx, val, a.span, 0, limits.maxNesting);
            return val;
          });
          tracker.alloc(1, expr.span);
          const action = Object.freeze({
            __simon: "action",
            capability: contract.name,
            version: contract.version,
            effect: contract.effect,
            args: Object.freeze(args)
          });
          return action;
        }
      }
    };
    const rawResult = evalBlock(handler.decl.body, scope);
    let nextStatePlain = inputStatePlain;
    let actionList;
    if (handler.mode === "stateless") {
      actionList = rawResult;
    } else {
      const rec = rawResult;
      const stateBudget = { bytes: 0, maxBytes: limits.maxStateBytes, errorCode: "STATE_TOO_LARGE" };
      nextStatePlain = exportBoundedJsonWithBudget(rec.state, stateBudget, limits.maxNesting, () => tracker.burnFuel(1));
      actionList = rec.actions;
    }
    if (actionList.length > limits.maxActions) {
      throw new EvalError("ACTION_LIMIT_EXCEEDED", `Planned action count ${actionList.length} exceeds maxActions (${limits.maxActions})`);
    }
    const payloadBudget = { bytes: 2, maxBytes: limits.maxActionPayloadBytes, errorCode: "ACTION_PAYLOAD_TOO_LARGE" };
    const actions = actionList.map((a, index) => {
      if (!isActionValue(a)) {
        throw new EvalError("INVALID_ACTION_VALUE", `Expected action value at index ${index}`);
      }
      addBytes(payloadBudget, utf8ByteLength(a.capability) + utf8ByteLength(a.version) + utf8ByteLength(a.effect) + 40, "actions");
      const exportedArgs = a.args.map(
        (arg) => exportBoundedJsonWithBudget(arg, payloadBudget, limits.maxNesting, () => tracker.burnFuel(1))
      );
      return {
        index,
        capability: a.capability,
        version: a.version,
        effect: a.effect,
        args: exportedArgs
      };
    });
    tracker.actionCount = actions.length;
    return {
      ok: true,
      revision: checked.revision,
      event: eventName,
      state: nextStatePlain,
      actions,
      metrics: tracker.metrics()
    };
  } catch (e) {
    if (e instanceof EvalError || e instanceof DataBoundaryError) {
      return {
        ok: false,
        error: {
          code: e.code,
          message: e.message,
          span: e instanceof EvalError ? e.span : void 0
        },
        metrics: tracker.metrics()
      };
    }
    throw e;
  }
}

// src/host/registry.ts
var CANONICAL_CAP_NAME = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
function createManifest(contracts) {
  const map = /* @__PURE__ */ new Map();
  for (const c of contracts) {
    if (!CANONICAL_CAP_NAME.test(c.name)) {
      throw new Error(`Invalid capability name '${c.name}'; expected canonical 'namespace.verb'`);
    }
    if (map.has(c.name)) {
      throw new Error(`Duplicate capability '${c.name}' in manifest`);
    }
    for (const p of c.parameters) {
      if (FORBIDDEN_KEYS.has(p.name)) {
        throw new Error(`Forbidden parameter name '${p.name}' in capability '${c.name}'`);
      }
      if (containsTypeKind(p.type, "action")) {
        throw new Error(`Capability '${c.name}' parameter '${p.name}' cannot have action type`);
      }
    }
    map.set(c.name, c);
  }
  return { capabilities: map };
}

// src/host/exhibit-capabilities.ts
var HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function assertHexColor(val, label) {
  if (typeof val !== "string" || !HEX_COLOR_RE.test(val)) {
    throw new Error(`${label}: invalid hex color '${String(val)}'`);
  }
  return val;
}
function escapeXmlAttr(s) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&apos;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
var EXHIBIT_CAPABILITIES = [
  {
    name: "gfx.segment",
    version: "1",
    effect: "graphics",
    description: "Emit a styled 2D vector line segment",
    parameters: [
      { name: "x1", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y1", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "x2", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y2", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" },
      { name: "width", type: TYPE_NUM, min: 0.1, max: 20 }
    ],
    result: "action"
  },
  {
    name: "music.tone",
    version: "1",
    effect: "audio",
    description: "Schedule a tuned musical tone at exact rational beat time",
    parameters: [
      { name: "hz", type: TYPE_NUM, min: 20, max: 2e4 },
      { name: "start_n", type: TYPE_NUM, min: -1e5, max: 1e5, integer: true },
      { name: "start_d", type: TYPE_NUM, min: 1, max: 1e5, integer: true },
      { name: "dur_n", type: TYPE_NUM, min: 1, max: 1e5, integer: true },
      { name: "dur_d", type: TYPE_NUM, min: 1, max: 1e5, integer: true },
      { name: "velocity", type: TYPE_NUM, min: 0, max: 1 },
      { name: "step", type: TYPE_NUM, min: -60, max: 60, integer: true },
      { name: "tuning", type: TYPE_TEXT, enum: ["12-edo", "19-edo", "31-edo", "just-5limit"] }
    ],
    result: "action"
  },
  {
    name: "anim.keyframe",
    version: "1",
    effect: "animation",
    description: "Schedule a finite animation keyframe at exact rational beat time",
    parameters: [
      { name: "t_n", type: TYPE_NUM, min: -1e5, max: 1e5, integer: true },
      { name: "t_d", type: TYPE_NUM, min: 1, max: 1e5, integer: true },
      { name: "x", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "scale", type: TYPE_NUM, min: 0.05, max: 10 },
      { name: "rotation_deg", type: TYPE_NUM, min: -3600, max: 3600 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" }
    ],
    result: "action"
  }
];
var EXHIBIT_MANIFEST = createManifest(EXHIBIT_CAPABILITIES);
function createExhibitHost() {
  const segments = [];
  const tones = [];
  const keyframes = [];
  const executors = {
    "gfx.segment": ([x1, y1, x2, y2, color, width]) => {
      const safeColor = assertHexColor(color, "gfx.segment.color");
      const seg = { x1, y1, x2, y2, color: safeColor, width };
      segments.push(seg);
      return seg;
    },
    "music.tone": ([hz, startN, startD, durN, durD, velocity, step, tuning]) => {
      const tone = {
        hz,
        startN,
        startD,
        durN,
        durD,
        velocity,
        step,
        tuning
      };
      tones.push(tone);
      return tone;
    },
    "anim.keyframe": ([tN, tD, x, y, scale, rotationDeg, color]) => {
      const safeColor = assertHexColor(color, "anim.keyframe.color");
      const kf = {
        tN,
        tD,
        x,
        y,
        scale,
        rotationDeg,
        color: safeColor
      };
      keyframes.push(kf);
      return kf;
    }
  };
  const grants = {
    allowedCapabilities: new Set(EXHIBIT_CAPABILITIES.map((c) => c.name)),
    allowedEffects: /* @__PURE__ */ new Set(["graphics", "audio", "animation"]),
    maxActions: 500,
    maxPayloadBytes: 65536
  };
  const toSvg = () => {
    const lines = segments.map((s) => {
      const safeColor = escapeXmlAttr(assertHexColor(s.color, "gfx.segment.color"));
      return `  <line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" stroke="${safeColor}" stroke-width="${s.width.toFixed(2)}" stroke-linecap="round"/>`;
    });
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-120 -120 240 240" width="360" height="360">`,
      `  <rect x="-120" y="-120" width="240" height="240" fill="#111318"/>`,
      ...lines,
      `</svg>`
    ].join("\n");
  };
  return { segments, tones, keyframes, executors, grants, manifest: EXHIBIT_MANIFEST, toSvg };
}

// src/host/runner.ts
function isStale(options) {
  return options?.expectedGeneration !== void 0 && options.getCurrentGeneration !== void 0 && options.getCurrentGeneration() !== options.expectedGeneration;
}
function validateAndSnapshotAction(action, index, manifest, budget) {
  if (!isPlainObject(action)) {
    return { violation: `action[${index}]: must be a plain object` };
  }
  for (const k of Object.keys(action)) {
    if (FORBIDDEN_KEYS.has(k)) {
      return { violation: `action[${index}]: forbidden key '${k}'` };
    }
  }
  let capRaw;
  let verRaw;
  let argsRaw;
  try {
    capRaw = readOwnDataProperty(action, "capability", `action[${index}]`);
    verRaw = readOwnDataProperty(action, "version", `action[${index}]`);
    argsRaw = readOwnDataProperty(action, "args", `action[${index}]`);
  } catch (e) {
    return { violation: e instanceof DataBoundaryError ? e.message : `action[${index}]: invalid properties` };
  }
  if (typeof capRaw !== "string" || typeof verRaw !== "string" || !Array.isArray(argsRaw)) {
    return { violation: `action[${index}]: missing capability, version, or args array` };
  }
  const contract = manifest.capabilities.get(capRaw);
  if (!contract) {
    return { violation: `action[${index}]: unknown capability '${capRaw}'` };
  }
  if (verRaw !== contract.version) {
    return { violation: `action[${index}]: version mismatch for '${capRaw}' (expected ${contract.version}, got ${verRaw})` };
  }
  if (argsRaw.length !== contract.parameters.length) {
    return { violation: `action[${index}]: arity mismatch for '${capRaw}' (expected ${contract.parameters.length}, got ${argsRaw.length})` };
  }
  try {
    addBytes(budget, utf8ByteLength(capRaw) + utf8ByteLength(verRaw) + 32, `action[${index}]`);
    const snapshotArgs = [];
    for (let i = 0; i < contract.parameters.length; i++) {
      const p = contract.parameters[i];
      const rawArg = readOwnDataProperty(argsRaw, String(i), `action[${index}].args`);
      const snap = snapshotPlainValue(
        rawArg,
        p.type,
        budget,
        `action[${index}].args[${i}](${p.name})`,
        { maxDepth: 32, freeze: true }
      );
      if (typeof snap === "number" || typeof snap === "string") {
        const cErr = validateScalarConstraint(p, snap, `action[${index}]`);
        if (cErr) return { violation: cErr.message };
      }
      snapshotArgs.push(snap);
    }
    return { contract, snapshotArgs: Object.freeze(snapshotArgs) };
  } catch (e) {
    if (e instanceof DataBoundaryError) {
      if (e.code === "PAYLOAD_TOO_LARGE") {
        return { violation: e.message, denied: true };
      }
      return { violation: e.message };
    }
    throw e;
  }
}
function run(proposedPlan, manifest, grants, executors, options) {
  if (isStale(options)) {
    return {
      status: "stale_event",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Event generation is stale; plan discarded before execution"]
    };
  }
  if (!isPlainObject(proposedPlan)) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Plan must be a plain non-null object"]
    };
  }
  let okVal;
  let actionsVal;
  try {
    for (const k of Object.keys(proposedPlan)) {
      if (FORBIDDEN_KEYS.has(k)) {
        throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}' in plan`);
      }
    }
    okVal = Object.prototype.hasOwnProperty.call(proposedPlan, "ok") ? readOwnDataProperty(proposedPlan, "ok", "plan") : true;
    actionsVal = readOwnDataProperty(proposedPlan, "actions", "plan");
  } catch (e) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: [e instanceof DataBoundaryError ? e.message : "Invalid plan envelope"]
    };
  }
  if (okVal === false || !Array.isArray(actionsVal)) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions: 0,
      unexecutedCount: 0,
      rolledBack: false,
      results: [],
      violations: ["Plan is not a valid executable plan"]
    };
  }
  const totalActions = actionsVal.length;
  if (totalActions > grants.maxActions) {
    return {
      status: "denied",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: [`Action count ${totalActions} exceeds grant maxActions (${grants.maxActions})`]
    };
  }
  const budget = { bytes: 2, maxBytes: grants.maxPayloadBytes, errorCode: "PAYLOAD_TOO_LARGE" };
  const invalidViolations = [];
  const grantViolations = [];
  const validated = [];
  for (let i = 0; i < totalActions; i++) {
    let rawAction;
    try {
      rawAction = readOwnDataProperty(actionsVal, String(i), "plan.actions");
    } catch (e) {
      invalidViolations.push(e instanceof DataBoundaryError ? e.message : `action[${i}]: invalid`);
      continue;
    }
    const res = validateAndSnapshotAction(rawAction, i, manifest, budget);
    if (res.violation || !res.contract || !res.snapshotArgs) {
      if (res.denied) {
        grantViolations.push(res.violation ?? `action[${i}]: payload limit exceeded`);
        break;
      }
      invalidViolations.push(res.violation ?? `action[${i}]: invalid`);
      continue;
    }
    const contract = res.contract;
    if (!grants.allowedCapabilities.has(contract.name)) {
      grantViolations.push(`action[${i}]: capability '${contract.name}' is not granted`);
    } else if (grants.allowedEffects && !grants.allowedEffects.has(contract.effect)) {
      grantViolations.push(`action[${i}]: effect '${contract.effect}' is not granted`);
    } else if (!Object.prototype.hasOwnProperty.call(executors, contract.name)) {
      invalidViolations.push(`action[${i}]: no host executor registered for '${contract.name}'`);
    } else {
      validated.push({ contract, args: res.snapshotArgs });
    }
  }
  if (invalidViolations.length > 0) {
    return {
      status: "invalid_plan",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: invalidViolations
    };
  }
  if (grantViolations.length > 0) {
    return {
      status: "denied",
      executedCount: 0,
      totalActions,
      unexecutedCount: totalActions,
      rolledBack: false,
      results: [],
      violations: grantViolations
    };
  }
  const checkPerAction = options?.generationCheck !== "before_start";
  const results = [];
  for (let i = 0; i < validated.length; i++) {
    if (checkPerAction && isStale(options)) {
      return {
        status: "stale_event",
        executedCount: i,
        totalActions,
        failedIndex: i > 0 ? i : void 0,
        unexecutedCount: totalActions - i,
        rolledBack: false,
        results,
        violations: [`Event generation became stale before action ${i}`]
      };
    }
    const { contract, args } = validated[i];
    try {
      results.push(executors[contract.name](args));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: i === 0 ? "failed" : "partial_failure",
        executedCount: i,
        totalActions,
        failedIndex: i,
        unexecutedCount: totalActions - i - 1,
        rolledBack: false,
        results,
        violations: [],
        error: msg
      };
    }
  }
  return {
    status: "ok",
    executedCount: totalActions,
    totalActions,
    unexecutedCount: 0,
    rolledBack: false,
    results,
    violations: []
  };
}

// src/stdlib/gfx.ts
var TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
var TYPE_MAT2D = typeRecord({ a: TYPE_NUM, b: TYPE_NUM, c: TYPE_NUM, d: TYPE_NUM, tx: TYPE_NUM, ty: TYPE_NUM });
var TYPE_SEG = typeRecord({ x1: TYPE_NUM, y1: TYPE_NUM, x2: TYPE_NUM, y2: TYPE_NUM });
var TYPE_CMD = typeRecord({ kind: TYPE_TEXT, val: TYPE_NUM });
function assertFinite(v, label) {
  if (!Number.isFinite(v)) {
    throw new DataBoundaryError("NON_FINITE_NUMBER", `${label}: non-finite number (${String(v)})`);
  }
  return v === 0 ? 0 : v;
}
function mkPt(x, y) {
  return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), {
    x: assertFinite(x, "gfx.pt.x"),
    y: assertFinite(y, "gfx.pt.y")
  }));
}
function mkMat(a, b, c, d, tx, ty) {
  return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), {
    a: assertFinite(a, "gfx.mat.a"),
    b: assertFinite(b, "gfx.mat.b"),
    c: assertFinite(c, "gfx.mat.c"),
    d: assertFinite(d, "gfx.mat.d"),
    tx: assertFinite(tx, "gfx.mat.tx"),
    ty: assertFinite(ty, "gfx.mat.ty")
  }));
}
var STD_GFX = {
  id: "std.gfx",
  version: "1",
  functions: [
    {
      name: "gfx.mat_id",
      library: "std.gfx",
      version: "1",
      params: [],
      returnType: TYPE_MAT2D,
      summary: "2x3 identity affine matrix",
      impl: () => mkMat(1, 0, 0, 1, 0, 0)
    },
    {
      name: "gfx.mat_translate",
      library: "std.gfx",
      version: "1",
      params: [{ name: "tx", type: TYPE_NUM }, { name: "ty", type: TYPE_NUM }],
      returnType: TYPE_MAT2D,
      summary: "2x3 translation matrix",
      impl: ([tx, ty]) => mkMat(1, 0, 0, 1, tx, ty)
    },
    {
      name: "gfx.mat_scale",
      library: "std.gfx",
      version: "1",
      params: [{ name: "sx", type: TYPE_NUM }, { name: "sy", type: TYPE_NUM }],
      returnType: TYPE_MAT2D,
      summary: "2x3 scale matrix",
      impl: ([sx, sy]) => mkMat(sx, 0, 0, sy, 0, 0)
    },
    {
      name: "gfx.mat_rotate",
      library: "std.gfx",
      version: "1",
      params: [{ name: "deg", type: TYPE_NUM }],
      returnType: TYPE_MAT2D,
      summary: "2x3 rotation matrix (degrees)",
      impl: ([deg]) => {
        const rad = assertFinite(deg * Math.PI / 180, "gfx.mat_rotate.rad");
        const c = assertFinite(Math.cos(rad), "gfx.mat_rotate.cos");
        const s = assertFinite(Math.sin(rad), "gfx.mat_rotate.sin");
        return mkMat(c, s, -s, c, 0, 0);
      }
    },
    {
      name: "gfx.mat_mul",
      library: "std.gfx",
      version: "1",
      params: [{ name: "m1", type: TYPE_MAT2D }, { name: "m2", type: TYPE_MAT2D }],
      returnType: TYPE_MAT2D,
      summary: "Compose two 2x3 affine matrices (m1 * m2)",
      impl: ([m1Raw, m2Raw]) => {
        const m1 = m1Raw;
        const m2 = m2Raw;
        return mkMat(
          m1.a * m2.a + m1.c * m2.b,
          m1.b * m2.a + m1.d * m2.b,
          m1.a * m2.c + m1.c * m2.d,
          m1.b * m2.c + m1.d * m2.d,
          m1.a * m2.tx + m1.c * m2.ty + m1.tx,
          m1.b * m2.tx + m1.d * m2.ty + m1.ty
        );
      }
    },
    {
      name: "gfx.mat_inv",
      library: "std.gfx",
      version: "1",
      params: [{ name: "m", type: TYPE_MAT2D }],
      returnType: TYPE_MAT2D,
      summary: "Inverse of 2x3 affine matrix (fails on singular matrix)",
      impl: ([mRaw]) => {
        const m = mRaw;
        const det = assertFinite(m.a * m.d - m.b * m.c, "gfx.mat_inv.det");
        if (Math.abs(det) < 1e-12) {
          throw new DataBoundaryError("SINGULAR_MATRIX", "Cannot invert singular 2x3 matrix");
        }
        const invDet = assertFinite(1 / det, "gfx.mat_inv.invDet");
        const a = m.d * invDet;
        const b = -m.b * invDet;
        const c = -m.c * invDet;
        const d = m.a * invDet;
        return mkMat(a, b, c, d, -(a * m.tx + c * m.ty), -(b * m.tx + d * m.ty));
      }
    },
    {
      name: "gfx.apply_pt",
      library: "std.gfx",
      version: "1",
      params: [{ name: "m", type: TYPE_MAT2D }, { name: "pt", type: TYPE_PT }],
      returnType: TYPE_PT,
      summary: "Transform 2D point by 2x3 affine matrix",
      impl: ([mRaw, ptRaw]) => {
        const m = mRaw;
        const pt = ptRaw;
        return mkPt(m.a * pt.x + m.c * pt.y + m.tx, m.b * pt.x + m.d * pt.y + m.ty);
      }
    },
    {
      name: "gfx.turtle_path",
      library: "std.gfx",
      version: "1",
      params: [{ name: "cmds", type: typeList(TYPE_CMD) }, { name: "m", type: TYPE_MAT2D }],
      returnType: typeList(TYPE_SEG),
      summary: 'Pure turtle fold over { kind: "fwd"|"turn"|"pen", val } transformed by matrix m',
      impl: ([cmdsRaw, mRaw], ctx) => {
        const cmds = cmdsRaw;
        const m = mRaw;
        let x = 0, y = 0, heading = 0, pen = true;
        const segs = [];
        for (const cmd of cmds) {
          ctx.burnFuel(1);
          if (cmd.kind === "fwd") {
            const rad = assertFinite(heading * Math.PI / 180, "gfx.turtle_path.rad");
            const nx = assertFinite(x + cmd.val * Math.cos(rad), "gfx.turtle_path.nx");
            const ny = assertFinite(y + cmd.val * Math.sin(rad), "gfx.turtle_path.ny");
            if (pen) {
              if (segs.length >= ctx.limits.maxListLength) {
                throw new DataBoundaryError("LIST_TOO_LONG", "gfx.turtle_path exceeded maxListLength");
              }
              if (segs.length + 2 > ctx.limits.maxAllocations) {
                throw new DataBoundaryError("ALLOCATION_LIMIT", "gfx.turtle_path exceeded maxAllocations");
              }
              const x1 = assertFinite(m.a * x + m.c * y + m.tx, "gfx.turtle_path.x1");
              const y1 = assertFinite(m.b * x + m.d * y + m.ty, "gfx.turtle_path.y1");
              const x2 = assertFinite(m.a * nx + m.c * ny + m.tx, "gfx.turtle_path.x2");
              const y2 = assertFinite(m.b * nx + m.d * ny + m.ty, "gfx.turtle_path.y2");
              segs.push(Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { x1, y1, x2, y2 })));
            }
            x = nx;
            y = ny;
          } else if (cmd.kind === "turn") {
            heading = assertFinite((heading + cmd.val) % 360, "gfx.turtle_path.heading");
          } else if (cmd.kind === "pen") {
            pen = cmd.val !== 0;
          } else {
            throw new DataBoundaryError("INVALID_ARGUMENT", `Unknown turtle command kind '${cmd.kind}'`);
          }
        }
        return Object.freeze(segs);
      }
    },
    {
      name: "gfx.bezier_pts",
      library: "std.gfx",
      version: "1",
      params: [
        { name: "p0", type: TYPE_PT },
        { name: "p1", type: TYPE_PT },
        { name: "p2", type: TYPE_PT },
        { name: "p3", type: TYPE_PT },
        { name: "steps", type: TYPE_NUM }
      ],
      returnType: typeList(TYPE_PT),
      summary: "Sample cubic Bezier curve via de Casteljau (1 <= steps <= 512)",
      impl: ([p0r, p1r, p2r, p3r, stepsRaw], ctx) => {
        const p0 = p0r;
        const p1 = p1r;
        const p2 = p2r;
        const p3 = p3r;
        const steps = stepsRaw;
        if (!Number.isInteger(steps) || steps < 1 || steps > 512) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.bezier_pts steps must be integer in [1, 512], got ${steps}`);
        }
        if (steps + 1 > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", `gfx.bezier_pts output (${steps + 1}) exceeds maxListLength`);
        }
        if (steps + 2 > ctx.limits.maxAllocations) {
          throw new DataBoundaryError("ALLOCATION_LIMIT", `gfx.bezier_pts allocations (${steps + 2}) exceed maxAllocations`);
        }
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          ctx.burnFuel(1);
          const t = i / steps;
          const u = 1 - t;
          const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
          const y = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
          pts.push(mkPt(x, y));
        }
        return Object.freeze(pts);
      }
    },
    {
      name: "gfx.hsl_hex",
      library: "std.gfx",
      version: "1",
      params: [{ name: "h", type: TYPE_NUM }, { name: "s", type: TYPE_NUM }, { name: "l", type: TYPE_NUM }],
      returnType: TYPE_TEXT,
      summary: "Convert HSL (h in [0,360), s/l in [0,1]) to #rrggbb hex string",
      impl: ([hRaw, sRaw, lRaw]) => {
        const h = (hRaw % 360 + 360) % 360;
        const s = Math.min(Math.max(sRaw, 0), 1);
        const l = Math.min(Math.max(lRaw, 0), 1);
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs(h / 60 % 2 - 1));
        const m = l - c / 2;
        const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        const hex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
        return `#${hex(r1)}${hex(g1)}${hex(b1)}`;
      }
    }
  ]
};

// src/stdlib/math.ts
var STD_MATH = {
  id: "std.math",
  version: "1",
  functions: [
    {
      name: "math.pi",
      library: "std.math",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Pi constant",
      impl: () => Math.PI
    },
    {
      name: "math.tau",
      library: "std.math",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Tau constant (2 * pi)",
      impl: () => 2 * Math.PI
    },
    {
      name: "math.mod",
      library: "std.math",
      version: "1",
      params: [{ name: "x", type: TYPE_NUM }, { name: "m", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Non-negative mathematical modulo for positive integer m",
      impl: ([xRaw, mRaw]) => {
        const x = xRaw;
        const m = mRaw;
        if (!Number.isSafeInteger(m) || m <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `math.mod requires positive safe integer modulus, got ${m}`);
        }
        const r = (x % m + m) % m;
        if (!Number.isFinite(r)) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", "math.mod produced non-finite result");
        }
        return r === 0 ? 0 : r;
      }
    },
    {
      name: "math.lerp",
      library: "std.math",
      version: "1",
      params: [{ name: "a", type: TYPE_NUM }, { name: "b", type: TYPE_NUM }, { name: "t", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Linear interpolation a + (b - a) * t",
      impl: ([a, b, t]) => {
        const res = a + (b - a) * t;
        if (!Number.isFinite(res)) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", "math.lerp produced non-finite result");
        }
        return res === 0 ? 0 : res;
      }
    },
    {
      name: "math.atan2",
      library: "std.math",
      version: "1",
      params: [{ name: "y", type: TYPE_NUM }, { name: "x", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Two-argument arctangent in radians",
      impl: ([y, x]) => {
        const res = Math.atan2(y, x);
        return res === 0 ? 0 : res;
      }
    }
  ]
};

// src/stdlib/music.ts
var JUST_5_LIMIT_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];
function requireSafeInt(v, label) {
  if (!Number.isSafeInteger(v)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a safe integer, got ${v}`);
  }
  return v === 0 ? 0 : v;
}
var STD_MUSIC = {
  id: "std.music",
  version: "1",
  functions: [
    {
      name: "music.scale_degree",
      library: "std.music",
      version: "1",
      params: [{ name: "root_step", type: TYPE_NUM }, { name: "intervals", type: typeList(TYPE_NUM) }, { name: "degree", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Map integer scale degree (12-step octave wrap) to integer pitch step",
      impl: ([rootRaw, intervalsRaw, degRaw], ctx) => {
        const root = requireSafeInt(rootRaw, "root_step");
        const intervals = intervalsRaw;
        const deg = requireSafeInt(degRaw, "degree");
        if (intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_degree requires non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        for (let i = 0; i < intervals.length; i++) {
          requireSafeInt(intervals[i], `intervals[${i}]`);
        }
        const n = intervals.length;
        const octave = Math.floor(deg / n);
        const idx = (deg % n + n) % n;
        const step = root + octave * 12 + intervals[idx];
        return requireSafeInt(step, "music.scale_degree result");
      }
    },
    {
      name: "music.scale_degree_edo",
      library: "std.music",
      version: "1",
      params: [
        { name: "root_step", type: TYPE_NUM },
        { name: "intervals", type: typeList(TYPE_NUM) },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "degree", type: TYPE_NUM }
      ],
      returnType: TYPE_NUM,
      summary: "Map integer scale degree with explicit octave_steps division to integer pitch step",
      impl: ([rootRaw, intervalsRaw, octRaw, degRaw], ctx) => {
        const root = requireSafeInt(rootRaw, "root_step");
        const intervals = intervalsRaw;
        const octaveSteps = requireSafeInt(octRaw, "octave_steps");
        const deg = requireSafeInt(degRaw, "degree");
        if (octaveSteps <= 0 || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_degree_edo requires positive octave_steps and non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        for (let i = 0; i < intervals.length; i++) {
          requireSafeInt(intervals[i], `intervals[${i}]`);
        }
        const n = intervals.length;
        const octave = Math.floor(deg / n);
        const idx = (deg % n + n) % n;
        const step = root + octave * octaveSteps + intervals[idx];
        return requireSafeInt(step, "music.scale_degree_edo result");
      }
    },
    {
      name: "music.transpose",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "shift", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Transpose integer pitch step by integer shift",
      impl: ([stepRaw, shiftRaw]) => {
        const s = requireSafeInt(stepRaw, "step") + requireSafeInt(shiftRaw, "shift");
        return requireSafeInt(s, "music.transpose result");
      }
    },
    {
      name: "music.invert",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "axis", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Invert integer pitch step around integer axis (2 * axis - step)",
      impl: ([stepRaw, axisRaw]) => {
        const s = 2 * requireSafeInt(axisRaw, "axis") - requireSafeInt(stepRaw, "step");
        return requireSafeInt(s, "music.invert result");
      }
    },
    {
      name: "music.step_to_midi",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "tuning", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Convert integer step (0 = C4 = MIDI 60) to MIDI note [0..127] under explicit tuning",
      impl: ([stepRaw, tuningRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const tuning = tuningRaw;
        if (tuning !== "12-edo") {
          throw new DataBoundaryError("UNSUPPORTED_TUNING", `music.step_to_midi only supports '12-edo', got '${tuning}'`);
        }
        const midi = 60 + step;
        if (midi < 0 || midi > 127) {
          throw new DataBoundaryError("OUT_OF_RANGE", `MIDI note ${midi} outside [0, 127]`);
        }
        return midi;
      }
    },
    {
      name: "music.step_to_hz",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "tuning", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Convert integer step (0 = C4 = 261.625565 Hz) to frequency in Hz under '12-edo', '19-edo', '31-edo', or 'just-5limit'",
      impl: ([stepRaw, tuningRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const tuning = tuningRaw;
        const c4 = 440 * Math.pow(2, -9 / 12);
        let hz;
        if (tuning === "12-edo") hz = c4 * Math.pow(2, step / 12);
        else if (tuning === "19-edo") hz = c4 * Math.pow(2, step / 19);
        else if (tuning === "31-edo") hz = c4 * Math.pow(2, step / 31);
        else if (tuning === "just-5limit") {
          const oct = Math.floor(step / 12);
          const idx = (step % 12 + 12) % 12;
          hz = c4 * Math.pow(2, oct) * JUST_5_LIMIT_RATIOS[idx];
        } else {
          throw new DataBoundaryError("UNSUPPORTED_TUNING", `Unsupported tuning '${tuning}'`);
        }
        if (!Number.isFinite(hz) || hz <= 0) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", `music.step_to_hz(${step}, '${tuning}') out of finite positive range`);
        }
        return hz;
      }
    }
  ]
};

// src/stdlib/rand.ts
var TYPE_RAND_RES = typeRecord({ value: TYPE_NUM, seed: TYPE_NUM });
function mulberryStep(seedRaw) {
  if (!Number.isSafeInteger(seedRaw)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `Seed must be a safe integer, got ${seedRaw}`);
  }
  const nextSeed = seedRaw + 1831565813 >>> 0;
  let t = Math.imul(nextSeed ^ nextSeed >>> 15, 1 | nextSeed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  const u = (t ^ t >>> 14) >>> 0;
  return { value: u / 4294967296, seed: nextSeed };
}
var STD_RAND = {
  id: "std.rand",
  version: "1",
  functions: [
    {
      name: "rand.next",
      library: "std.rand",
      version: "1",
      params: [{ name: "seed", type: TYPE_NUM }],
      returnType: TYPE_RAND_RES,
      summary: "Deterministic Mulberry32 step returning { value in [0,1), seed }",
      impl: ([seed]) => {
        const r = mulberryStep(seed);
        return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), r));
      }
    },
    {
      name: "rand.int",
      library: "std.rand",
      version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "min", type: TYPE_NUM }, { name: "max", type: TYPE_NUM }],
      returnType: TYPE_RAND_RES,
      summary: "Deterministic integer in [min, max] returning { value, seed }",
      impl: ([seed, minRaw, maxRaw]) => {
        const min = minRaw;
        const max = maxRaw;
        if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `rand.int requires safe integer min <= max, got [${min}, ${max}]`);
        }
        const span = max - min + 1;
        if (!Number.isSafeInteger(span) || span <= 0 || span > 4294967296) {
          throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `rand.int range [${min}, ${max}] exceeds 32-bit uniform span`);
        }
        const r = mulberryStep(seed);
        const val = min + Math.floor(r.value * span);
        return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { value: val === 0 ? 0 : val, seed: r.seed }));
      }
    },
    {
      name: "rand.hash",
      library: "std.rand",
      version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "x", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Deterministic 32-bit hash in [0, 1) from (seed, integer x)",
      impl: ([seedRaw, xRaw]) => {
        if (!Number.isSafeInteger(seedRaw) || !Number.isSafeInteger(xRaw)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "rand.hash requires safe integer seed and x");
        }
        let h = (seedRaw ^ Math.imul(xRaw, 2654435761)) >>> 0;
        h = Math.imul(h ^ h >>> 16, 2246822507) >>> 0;
        h = Math.imul(h ^ h >>> 13, 3266489909) >>> 0;
        return ((h ^ h >>> 16) >>> 0) / 4294967296;
      }
    }
  ]
};

// src/stdlib/text.ts
function isHighSurrogate(code) {
  return code >= 55296 && code <= 56319;
}
function isLowSurrogate(code) {
  return code >= 56320 && code <= 57343;
}
var STD_TEXT = {
  id: "std.text",
  version: "1",
  functions: [
    {
      name: "text.slice",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "start", type: TYPE_NUM }, { name: "end", type: TYPE_NUM }],
      returnType: TYPE_TEXT,
      summary: "Slice text by UTF-16 code units [start, end), rejecting split surrogate pairs",
      impl: ([sRaw, startRaw, endRaw], ctx) => {
        const s = sRaw;
        const start = startRaw;
        const end = endRaw;
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > s.length) {
          throw new DataBoundaryError("INDEX_OUT_OF_BOUNDS", `Invalid text.slice [${start}, ${end}) for length ${s.length}`);
        }
        if (start > 0 && isLowSurrogate(s.charCodeAt(start)) && isHighSurrogate(s.charCodeAt(start - 1))) {
          throw new DataBoundaryError("INVALID_UNICODE_BOUNDARY", `text.slice start=${start} splits a surrogate pair`);
        }
        if (end < s.length && isLowSurrogate(s.charCodeAt(end)) && isHighSurrogate(s.charCodeAt(end - 1))) {
          throw new DataBoundaryError("INVALID_UNICODE_BOUNDARY", `text.slice end=${end} splits a surrogate pair`);
        }
        ctx.burnFuel(Math.max(1, Math.ceil((end - start) / 64)));
        return s.slice(start, end);
      }
    },
    {
      name: "text.contains",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "part", type: TYPE_TEXT }],
      returnType: TYPE_BOOL,
      summary: "True if s contains part",
      impl: ([sRaw, partRaw], ctx) => {
        const s = sRaw;
        const part = partRaw;
        ctx.burnFuel(Math.max(1, Math.ceil((s.length + part.length) / 64)));
        return s.includes(part);
      }
    },
    {
      name: "text.split",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "sep", type: TYPE_TEXT }],
      returnType: typeList(TYPE_TEXT),
      summary: "Split text by non-empty separator",
      impl: ([sRaw, sepRaw], ctx) => {
        const s = sRaw;
        const sep = sepRaw;
        if (sep.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "text.split separator must be non-empty");
        }
        ctx.burnFuel(Math.max(1, Math.ceil(s.length / 32)));
        const parts = [];
        let start = 0;
        while (true) {
          if (parts.length >= ctx.limits.maxListLength) {
            throw new DataBoundaryError("LIST_TOO_LONG", `text.split output exceeds maxListLength (${ctx.limits.maxListLength})`);
          }
          const idx = s.indexOf(sep, start);
          if (idx === -1) {
            parts.push(s.slice(start));
            break;
          }
          parts.push(s.slice(start, idx));
          start = idx + sep.length;
        }
        return Object.freeze(parts);
      }
    },
    {
      name: "text.join",
      library: "std.text",
      version: "1",
      params: [{ name: "xs", type: typeList(TYPE_TEXT) }, { name: "sep", type: TYPE_TEXT }],
      returnType: TYPE_TEXT,
      summary: "Join list of strings with separator",
      impl: ([xsRaw, sepRaw], ctx) => {
        const xs = xsRaw;
        const sep = sepRaw;
        let totalLen = xs.length > 1 ? (xs.length - 1) * sep.length : 0;
        for (let i = 0; i < xs.length; i++) {
          totalLen += xs[i].length;
        }
        ctx.burnFuel(Math.max(1, xs.length + Math.ceil(totalLen / 64)));
        if (totalLen > ctx.limits.maxStringLength) {
          throw new DataBoundaryError("STRING_TOO_LONG", `text.join output (${totalLen}) exceeds maxStringLength (${ctx.limits.maxStringLength})`);
        }
        return xs.join(sep);
      }
    },
    {
      name: "text.trim",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }],
      returnType: TYPE_TEXT,
      summary: "Trim leading and trailing ASCII whitespace (space, tab, LF, CR)",
      impl: ([sRaw], ctx) => {
        const s = sRaw;
        ctx.burnFuel(Math.max(1, Math.ceil(s.length / 64)));
        return s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
      }
    },
    {
      name: "text.parse_num_or",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "fallback", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Parse strict finite decimal/scientific number or return fallback",
      impl: ([sRaw, fbRaw], ctx) => {
        const raw = sRaw;
        const fb = fbRaw;
        ctx.burnFuel(Math.max(1, Math.ceil(raw.length / 64)));
        const s = raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
        if (!/^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(s)) {
          return fb === 0 ? 0 : fb;
        }
        const n = Number(s);
        if (!Number.isFinite(n)) return fb === 0 ? 0 : fb;
        return n === 0 ? 0 : n;
      }
    }
  ]
};

// src/stdlib/time.ts
var TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
function gcdInt(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}
function makeRat(nRaw, dRaw) {
  if (!Number.isSafeInteger(nRaw) || !Number.isSafeInteger(dRaw)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Rational component out of safe integer range (${nRaw}/${dRaw})`);
  }
  if (dRaw === 0) {
    throw new DataBoundaryError("DIVISION_BY_ZERO", "Rational denominator cannot be zero");
  }
  const sign = dRaw < 0 ? -1 : 1;
  const nSigned = nRaw * sign;
  const dPos = Math.abs(dRaw);
  const g = gcdInt(nSigned, dPos);
  const n = nSigned / g;
  const d = dPos / g;
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Normalized rational overflow");
  }
  return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { n: n === 0 ? 0 : n, d }));
}
function readRat(raw) {
  const r = raw;
  if (!Number.isSafeInteger(r.n) || !Number.isSafeInteger(r.d) || r.d <= 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `Invalid rational { n: ${r.n}, d: ${r.d} }`);
  }
  return r;
}
function safeMul(a, b) {
  const p = a * b;
  if (!Number.isSafeInteger(p)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational multiplication (${a} * ${b})`);
  }
  return p;
}
function safeAdd(a, b) {
  const s = a + b;
  if (!Number.isSafeInteger(s)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational addition (${a} + ${b})`);
  }
  return s;
}
function cmpRat(a, b) {
  const lhs = safeMul(a.n, b.d);
  const rhs = safeMul(b.n, a.d);
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}
var STD_TIME = {
  id: "std.time",
  version: "1",
  functions: [
    {
      name: "time.rat",
      library: "std.time",
      version: "1",
      params: [{ name: "n", type: TYPE_NUM }, { name: "d", type: TYPE_NUM }],
      returnType: TYPE_RAT,
      summary: "Construct normalized exact rational { n, d } with d > 0",
      impl: ([n, d]) => makeRat(n, d)
    },
    {
      name: "time.add",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational addition",
      impl: ([aRaw, bRaw]) => {
        const a = readRat(aRaw);
        const b = readRat(bRaw);
        const g = gcdInt(a.d, b.d);
        const bdg = b.d / g;
        const adg = a.d / g;
        return makeRat(safeAdd(safeMul(a.n, bdg), safeMul(b.n, adg)), safeMul(a.d, bdg));
      }
    },
    {
      name: "time.sub",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational subtraction",
      impl: ([aRaw, bRaw]) => {
        const a = readRat(aRaw);
        const b = readRat(bRaw);
        const g = gcdInt(a.d, b.d);
        const bdg = b.d / g;
        const adg = a.d / g;
        return makeRat(safeAdd(safeMul(a.n, bdg), -safeMul(b.n, adg)), safeMul(a.d, bdg));
      }
    },
    {
      name: "time.mul",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational multiplication",
      impl: ([aRaw, bRaw]) => {
        const a = readRat(aRaw);
        const b = readRat(bRaw);
        const g1 = gcdInt(a.n, b.d);
        const g2 = gcdInt(b.n, a.d);
        return makeRat(safeMul(a.n / g1, b.n / g2), safeMul(a.d / g2, b.d / g1));
      }
    },
    {
      name: "time.cmp",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_NUM,
      summary: "Compare rationals: -1, 0, or 1",
      impl: ([aRaw, bRaw]) => cmpRat(readRat(aRaw), readRat(bRaw))
    },
    {
      name: "time.eq",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_BOOL,
      summary: "Exact rational equality",
      impl: ([aRaw, bRaw]) => cmpRat(readRat(aRaw), readRat(bRaw)) === 0
    },
    {
      name: "time.to_ticks",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT }, { name: "ppq", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Convert rational beat time to exact integer ticks at PPQ; rejects inexact conversion",
      impl: ([tRaw, ppqRaw]) => {
        const t = readRat(tRaw);
        const ppq = ppqRaw;
        if (!Number.isSafeInteger(ppq) || ppq <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `ppq must be positive safe integer, got ${ppq}`);
        }
        const num = safeMul(t.n, ppq);
        if (num % t.d !== 0) {
          throw new DataBoundaryError("INEXACT_TICK_CONVERSION", `${t.n}/${t.d} at ppq=${ppq} is not an exact integer tick`);
        }
        const ticks = num / t.d;
        return ticks === 0 ? 0 : ticks;
      }
    },
    {
      name: "time.in_window",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT }, { name: "start", type: TYPE_RAT }, { name: "end", type: TYPE_RAT }],
      returnType: TYPE_BOOL,
      summary: "Half-open window check start <= t < end",
      impl: ([tRaw, sRaw, eRaw]) => {
        const t = readRat(tRaw);
        const s = readRat(sRaw);
        const e = readRat(eRaw);
        return cmpRat(t, s) >= 0 && cmpRat(t, e) < 0;
      }
    }
  ]
};

// src/stdlib/index.ts
var ALL_STD_LIBRARIES = [
  STD_TEXT,
  STD_MATH,
  STD_TIME,
  STD_RAND,
  STD_GFX,
  STD_MUSIC
];

// exhibit/demo.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var HEX_COLOR_RE2 = /^#[0-9a-fA-F]{6}$/;
var BEAT_SECONDS = 0.5;
function evaluateKeyframeAtBeat(keyframes, beatPos) {
  if (keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.tN / a.tD - b.tN / b.tD);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const firstT = first.tN / first.tD;
  const lastT = last.tN / last.tD;
  if (beatPos <= firstT) {
    return { x: first.x, y: first.y, scale: first.scale, rotationDeg: first.rotationDeg, color: first.color };
  }
  if (beatPos >= lastT) {
    return { x: last.x, y: last.y, scale: last.scale, rotationDeg: last.rotationDeg, color: last.color };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const ta = a.tN / a.tD;
    const tb = b.tN / b.tD;
    if (beatPos >= ta && beatPos <= tb) {
      const span = tb - ta;
      const u = span > 0 ? (beatPos - ta) / span : 0;
      return {
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        scale: a.scale + (b.scale - a.scale) * u,
        rotationDeg: a.rotationDeg + (b.rotationDeg - a.rotationDeg) * u,
        color: u < 0.5 ? a.color : b.color
      };
    }
  }
  return { x: last.x, y: last.y, scale: last.scale, rotationDeg: last.rotationDeg, color: last.color };
}
function renderSafeSvgDom(svgContainer, host) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "-120 -120 240 240");
  svg.setAttribute("width", "360");
  svg.setAttribute("height", "360");
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "-120");
  bg.setAttribute("y", "-120");
  bg.setAttribute("width", "240");
  bg.setAttribute("height", "240");
  bg.setAttribute("fill", "#111318");
  svg.appendChild(bg);
  for (const s of host.segments) {
    if (!HEX_COLOR_RE2.test(s.color)) continue;
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", s.x1.toFixed(2));
    line.setAttribute("y1", s.y1.toFixed(2));
    line.setAttribute("x2", s.x2.toFixed(2));
    line.setAttribute("y2", s.y2.toFixed(2));
    line.setAttribute("stroke", s.color);
    line.setAttribute("stroke-width", s.width.toFixed(2));
    line.setAttribute("stroke-linecap", "round");
    svg.appendChild(line);
  }
  for (const kf of host.keyframes) {
    if (!HEX_COLOR_RE2.test(kf.color)) continue;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", kf.x.toFixed(2));
    dot.setAttribute("cy", kf.y.toFixed(2));
    dot.setAttribute("r", (2.5 * kf.scale).toFixed(2));
    dot.setAttribute("fill", kf.color);
    dot.setAttribute("fill-opacity", "0.45");
    svg.appendChild(dot);
  }
  let cursorGroup = null;
  const initial = evaluateKeyframeAtBeat(host.keyframes, 0);
  if (initial && HEX_COLOR_RE2.test(initial.color)) {
    cursorGroup = document.createElementNS(SVG_NS, "g");
    cursorGroup.setAttribute("id", "anim-cursor");
    const marker = document.createElementNS(SVG_NS, "polygon");
    marker.setAttribute("points", "0,-8 6,6 -6,6");
    marker.setAttribute("fill", initial.color);
    marker.setAttribute("stroke", "#ffffff");
    marker.setAttribute("stroke-width", "1.2");
    cursorGroup.appendChild(marker);
    applyCursorTransform(cursorGroup, initial);
    svg.appendChild(cursorGroup);
  }
  svgContainer.replaceChildren(svg);
  return cursorGroup;
}
function applyCursorTransform(cursorGroup, cur) {
  cursorGroup.setAttribute(
    "transform",
    `translate(${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}) rotate(${cur.rotationDeg.toFixed(1)}) scale(${cur.scale.toFixed(2)})`
  );
  const poly = cursorGroup.firstElementChild;
  if (poly && HEX_COLOR_RE2.test(cur.color)) {
    poly.setAttribute("fill", cur.color);
  }
}
function runExhibitRender(svgContainer, statusEl, config) {
  const host = createExhibitHost();
  const checked = check(exhibit_cross_media_default, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  if (checked.status !== "valid") {
    statusEl.textContent = `Check failed: ${JSON.stringify(checked.diagnostics)}`;
    return null;
  }
  const planned = plan(checked, "compose", config, null);
  if (!planned.ok) {
    statusEl.textContent = `Plan failed: ${planned.error.code} ${planned.error.message}`;
    return null;
  }
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  const cursor = renderSafeSvgDom(svgContainer, host);
  statusEl.textContent = `status=${outcome.status} | segments=${host.segments.length} | tones=${host.tones.length} | keyframes=${host.keyframes.length} | fuel=${planned.metrics.fuelUsed}`;
  return { host, cursor };
}
if (typeof document !== "undefined") {
  const svgEl = document.getElementById("svg-stage");
  const statusEl = document.getElementById("status");
  const hitsEl = document.getElementById("hits");
  const rotEl = document.getElementById("rotate_k");
  const revEl = document.getElementById("reverse_pat");
  const invEl = document.getElementById("invert_pitch");
  const tuningEl = document.getElementById("tuning");
  const seedEl = document.getElementById("seed");
  const playBtn = document.getElementById("play-btn");
  const stopBtn = document.getElementById("stop-btn");
  let latest = null;
  let activeSession = null;
  let activeSessionCount = 0;
  const updatePlaybackAttrs = (state, frames, beat) => {
    svgEl.setAttribute("data-playback-state", state);
    svgEl.setAttribute("data-active-sessions", String(activeSessionCount));
    svgEl.setAttribute("data-anim-frames", String(frames));
    svgEl.setAttribute("data-anim-beat", beat.toFixed(3));
  };
  const stopPlayback = (nextState = "stopped") => {
    if (activeSession) {
      activeSession.cancel();
      activeSession = null;
    }
    if (latest?.cursor) {
      const init = evaluateKeyframeAtBeat(latest.host.keyframes, 0);
      if (init) applyCursorTransform(latest.cursor, init);
    }
    updatePlaybackAttrs(nextState, Number(svgEl.getAttribute("data-anim-frames") ?? "0"), 0);
  };
  const refresh = () => {
    stopPlayback("idle");
    latest = runExhibitRender(svgEl, statusEl, {
      hits: Number(hitsEl.value),
      steps: 8,
      rotate_k: Number(rotEl.value),
      reverse_pat: revEl.checked,
      invert_pitch: invEl.checked,
      tuning: tuningEl.value,
      seed: Number(seedEl.value)
    });
    updatePlaybackAttrs("idle", 0, 0);
  };
  for (const el of [hitsEl, rotEl, revEl, invEl, tuningEl, seedEl]) {
    el.addEventListener("change", refresh);
  }
  stopBtn.addEventListener("click", () => stopPlayback("stopped"));
  playBtn.addEventListener("click", () => {
    if (!latest) return;
    stopPlayback("stopped");
    const { host, cursor } = latest;
    const maxBeat = host.keyframes.reduce((acc, k) => Math.max(acc, k.tN / k.tD), 0) + 0.5;
    const totalDurSec = Math.max(0.25, maxBeat * BEAT_SECONDS);
    let cancelled = false;
    let rafId = 0;
    let frameCount = 0;
    const oscillators = [];
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ac = AudioCtx && host.tones.length > 0 ? new AudioCtx() : null;
    const audioStart = ac ? ac.currentTime + 0.04 : 0;
    const perfStart = performance.now() + 40;
    if (ac) {
      for (const t of host.tones) {
        const startSec = t.startN / t.startD * BEAT_SECONDS;
        const durSec = t.durN / t.durD * BEAT_SECONDS * 0.9;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(t.hz, audioStart + startSec);
        gain.gain.setValueAtTime(1e-3, audioStart + startSec);
        gain.gain.exponentialRampToValueAtTime(Math.max(2e-3, t.velocity * 0.18), audioStart + startSec + 0.02);
        gain.gain.exponentialRampToValueAtTime(1e-3, audioStart + startSec + durSec);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(audioStart + startSec);
        osc.stop(audioStart + startSec + durSec + 0.02);
        oscillators.push(osc);
      }
    }
    activeSessionCount = 1;
    updatePlaybackAttrs("playing", 0, 0);
    const cleanup = () => {
      if (cancelled) return;
      cancelled = true;
      cancelAnimationFrame(rafId);
      for (const osc of oscillators) {
        try {
          osc.stop();
        } catch {
        }
        try {
          osc.disconnect();
        } catch {
        }
      }
      if (ac && ac.state !== "closed") {
        void ac.close().catch(() => {
        });
      }
      activeSessionCount = 0;
    };
    activeSession = { cancel: cleanup };
    const tick = () => {
      if (cancelled) return;
      const elapsedSec = ac ? Math.max(0, ac.currentTime - audioStart) : Math.max(0, (performance.now() - perfStart) / 1e3);
      const beatPos = elapsedSec / BEAT_SECONDS;
      frameCount++;
      if (cursor) {
        const cur = evaluateKeyframeAtBeat(host.keyframes, beatPos);
        if (cur) applyCursorTransform(cursor, cur);
      }
      if (elapsedSec >= totalDurSec) {
        cleanup();
        activeSession = null;
        updatePlaybackAttrs("completed", frameCount, maxBeat);
        return;
      }
      updatePlaybackAttrs("playing", frameCount, beatPos);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  });
  refresh();
}
export {
  evaluateKeyframeAtBeat,
  runExhibitRender
};
