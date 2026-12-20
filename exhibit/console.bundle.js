// examples/demo_01_first_marks.simon
var demo_01_first_marks_default = '// Demo 01: First Marks \u2014 basic drawing & immutable scene composition\nfn build_marks(cx: num, cy: num) -> {\n  kind: text,\n  background: text,\n  elements: list<{\n    shape: text, x: num, y: num, x1: num, y1: num, x2: num, y2: num,\n    cx: num, cy: num, r: num, width: num, height: num,\n    strokeWidth: num, size: num, opacity: num,\n    fill: text, stroke: text, content: text, transform: text,\n    points: list<{ x: num, y: num }>\n  }>\n} {\n  let s0 = scene.empty("#111318")\n  let bg_rect = scene.rect(20, 20, 200, 200, "#191d26", "#2f3748")\n  let sun = scene.circle(cx, cy, 42, "#f4b942", "#ffffff")\n  let ring = scene.circle(cx, cy, 68, "none", "#88c0d0")\n  let horizon = scene.line(20, 175, 220, 175, "#a3be8c", 3)\n  let title = scene.text(32, 42, "FIRST MARKS", "#eef1f7", 12)\n  s0\n    |> scene.add(bg_rect)\n    |> scene.add(ring)\n    |> scene.add(sun)\n    |> scene.add(horizon)\n    |> scene.add(title)\n}\n\non render(e: { cx: num, cy: num }) -> {\n  state: {\n    kind: text,\n    background: text,\n    elements: list<{\n      shape: text, x: num, y: num, x1: num, y1: num, x2: num, y2: num,\n      cx: num, cy: num, r: num, width: num, height: num,\n      strokeWidth: num, size: num, opacity: num,\n      fill: text, stroke: text, content: text, transform: text,\n      points: list<{ x: num, y: num }>\n    }>\n  },\n  actions: list<action>\n} = {\n  state: build_marks(e.cx, e.cy),\n  actions: []\n}\n';

// examples/demo_02_first_sounds.simon
var demo_02_first_sounds_default = '// Demo 02: First Sounds \u2014 notes, chords, explicit tuning, and waveform selection\ntype Rat = { n: num, d: num }\ntype EventVal = { kind: text, step: num, value: num }\ntype TimedEvent = { onset: Rat, duration: Rat, value: EventVal }\ntype Track = { name: text, instrument: text, tuning: text, events: list<TimedEvent> }\ntype Score = { kind: text, tempo: num, tuning: text, tracks: list<Track> }\n\nfn build_sounds(tuning: text) -> Score {\n  let mel = [pattern.note(0, 0.85, 1/2r), pattern.note(4, 0.8, 1/2r), pattern.note(7, 0.9, 1/1r)]\n  let mel_ev = pattern.onsets(mel, 0/1r)\n  let chord_ev = pattern.chord([0, 4, 7], 2/1r, 0.55)\n  let t1 = pattern.track("lead", "triangle", tuning, mel_ev)\n  let t2 = pattern.track("pad", "sine", tuning, chord_ev)\n  pattern.arrange(110, [t1, t2])\n}\n\non render(e: { tuning: text }) -> { state: Score, actions: list<action> } = {\n  state: build_sounds(e.tuning),\n  actions: []\n}\n';

// examples/demo_03_four_voices.simon
var demo_03_four_voices_default = '// Demo 03: Four Voices \u2014 four-track arrangement with scale chords & voice leading\ntype Rat = { n: num, d: num }\ntype EventVal = { kind: text, step: num, value: num }\ntype TimedEvent = { onset: Rat, duration: Rat, value: EventVal }\ntype Track = { name: text, instrument: text, tuning: text, events: list<TimedEvent> }\ntype Score = { kind: text, tempo: num, tuning: text, tracks: list<Track> }\n\nfn major_intervals() -> list<num> = [0, 2, 4, 5, 7, 9, 11]\n\nfn build_four_voices(tempo: num, tuning: text) -> Score {\n  let iv = major_intervals()\n  let c1 = music.scale_chord(-12, iv, 12, 0)\n  let c2 = music.voice_lead(c1, music.scale_chord(-12, iv, 12, 5)).steps\n  let c3 = music.voice_lead(c2, music.scale_chord(-12, iv, 12, 3)).steps\n  let c4 = music.voice_lead(c3, music.scale_chord(-12, iv, 12, 4)).steps\n\n  let bass = pattern.onsets([\n    pattern.note(at(c1, 0) - 12, 0.9, 1/1r),\n    pattern.note(at(c2, 0) - 12, 0.85, 1/1r),\n    pattern.note(at(c3, 0) - 12, 0.85, 1/1r),\n    pattern.note(at(c4, 0) - 12, 0.9, 1/1r)\n  ], 0/1r)\n\n  let alto = pattern.onsets([\n    pattern.note(at(c1, 1), 0.65, 1/1r),\n    pattern.note(at(c2, 1), 0.65, 1/1r),\n    pattern.note(at(c3, 1), 0.65, 1/1r),\n    pattern.note(at(c4, 1), 0.65, 1/1r)\n  ], 0/1r)\n\n  let lead = pattern.onsets(\n    pattern.euclid(5, 8, 4/1r, [12, 14, 16, 19, 16]),\n    0/1r\n  )\n\n  let pulse = pattern.onsets(\n    pattern.euclid(4, 8, 4/1r, [-24, -24, -24, -24]),\n    0/1r\n  )\n\n  pattern.arrange(tempo, [\n    pattern.track("bass", "sawtooth", tuning, bass),\n    pattern.track("alto", "triangle", tuning, alto),\n    pattern.track("lead", "sine", tuning, lead),\n    pattern.track("pulse", "noise", tuning, pulse)\n  ])\n}\n\non render(e: { tempo: num, tuning: text }) -> { state: Score, actions: list<action> } = {\n  state: build_four_voices(e.tempo, e.tuning),\n  actions: []\n}\n';

// examples/demo_04_living_geometry.simon
var demo_04_living_geometry_default = '// Demo 04: Living Geometry \u2014 symplectic harmonic oscillator driving scene geometry\nfn osc_step(st: { x: num, v: num }, _i: num) -> { x: num, v: num } =\n  math.step_verlet_harmonic(st.x, st.v, 1.5, 0.18)\n\nfn orbit_dot(i: num) -> {\n  shape: text, x: num, y: num, x1: num, y1: num, x2: num, y2: num,\n  cx: num, cy: num, r: num, width: num, height: num,\n  strokeWidth: num, size: num, opacity: num,\n  fill: text, stroke: text, content: text, transform: text,\n  points: list<{ x: num, y: num }>\n} {\n  let st = fold(0..i, { x: 1, v: 0 }, osc_step)\n  let px = 120 + st.x * 65\n  let py = 120 + st.v * 52\n  scene.circle(px, py, 4 + (i % 4) * 1.5, gfx.hsl_hex(i * 15, 0.85, 0.6), "#ffffff")\n}\n\non render(e: { steps: num }) -> {\n  state: {\n    kind: text,\n    background: text,\n    elements: list<{\n      shape: text, x: num, y: num, x1: num, y1: num, x2: num, y2: num,\n      cx: num, cy: num, r: num, width: num, height: num,\n      strokeWidth: num, size: num, opacity: num,\n      fill: text, stroke: text, content: text, transform: text,\n      points: list<{ x: num, y: num }>\n    }>\n  },\n  actions: list<action>\n} {\n  let n = clamp(e.steps, 4, 24)\n  let dots = 0..n |> map(orbit_dot)\n  {\n    state: {\n      kind: "scene",\n      background: "#111318",\n      elements: dots\n    },\n    actions: []\n  }\n}\n';

// examples/demo_05_rhythm_made_visible.simon
var demo_05_rhythm_made_visible_default = '// Demo 05: Rhythm Made Visible \u2014 one Euclidean pattern drives music, scene, and animation\ntype Rat = { n: num, d: num }\ntype EventVal = { kind: text, step: num, value: num }\ntype Segment = { value: EventVal, duration: Rat }\ntype TimedEvent = { onset: Rat, duration: Rat, value: EventVal }\ntype Track = { name: text, instrument: text, tuning: text, events: list<TimedEvent> }\ntype Score = { kind: text, tempo: num, tuning: text, tracks: list<Track> }\n\nfn note_pitches(k: num) -> list<num> {\n  let base = [0, 4, 7, 11, 14, 16, 19, 23]\n  slice(base, 0, k)\n}\n\nfn seg_to_bar(ev: TimedEvent) -> {\n  shape: text, x: num, y: num, x1: num, y1: num, x2: num, y2: num,\n  cx: num, cy: num, r: num, width: num, height: num,\n  strokeWidth: num, size: num, opacity: num,\n  fill: text, stroke: text, content: text, transform: text,\n  points: list<{ x: num, y: num }>\n} {\n  let x = 20 + (ev.onset.n / ev.onset.d) * 50\n  let w = max(6, (ev.duration.n / ev.duration.d) * 46)\n  if ev.value.kind == "note" {\n    scene.rect(x, 120 - ev.value.step * 3, w, 18 + ev.value.step * 3, "#f4b942", "#ffffff")\n  } else {\n    scene.rect(x, 134, w, 6, "#2f3748", "none")\n  }\n}\n\non render(e: { hits: num, rotate_k: num, reverse_pat: bool, tuning: text }) -> {\n  state: {\n    scene: {\n      kind: text,\n      background: text,\n      elements: list<{\n        shape: text, x: num, y: num, x1: num, y1: num, x2: num, y2: num,\n        cx: num, cy: num, r: num, width: num, height: num,\n        strokeWidth: num, size: num, opacity: num,\n        fill: text, stroke: text, content: text, transform: text,\n        points: list<{ x: num, y: num }>\n      }>\n    },\n    score: Score\n  },\n  actions: list<action>\n} {\n  let k = clamp(e.hits, 0, 8)\n  let raw = pattern.euclid(k, 8, 4/1r, note_pitches(k))\n  let rot = pattern.rotate(raw, e.rotate_k)\n  let pat = if e.reverse_pat { pattern.reverse(rot) } else { rot }\n  let evs = pattern.onsets(pat, 0/1r)\n  {\n    state: {\n      scene: {\n        kind: "scene",\n        background: "#111318",\n        elements: evs |> map(seg_to_bar)\n      },\n      score: pattern.arrange(120, [pattern.track("euclid", "triangle", e.tuning, evs)])\n    },\n    actions: []\n  }\n}\n';

// examples/demo_06_moving_machine.simon
var demo_06_moving_machine_default = '// Demo 06: The Moving Machine \u2014 stateful interactive step transition & scene\ntype MachineState = { x: num, y: num, heading: num, step_count: num }\n\non step(s: MachineState, input: { turn: num, speed: num }) -> {\n  state: MachineState,\n  actions: list<action>\n} {\n  let next_heading = (s.heading + input.turn) % 360\n  let rad = (next_heading * math.pi()) / 180\n  let nx = clamp(s.x + cos(rad) * input.speed, 20, 220)\n  let ny = clamp(s.y + sin(rad) * input.speed, 20, 220)\n  let next = { x: nx, y: ny, heading: next_heading, step_count: s.step_count + 1 }\n  {\n    state: next,\n    actions: [\n      console.draw_line(s.x, s.y, nx, ny, "#88c0d0"),\n      console.draw_circle(nx, ny, 8, "#f4b942")\n    ]\n  }\n}\n';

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

// src/repl/presentation.ts
var HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function safeJsonByteLength(v) {
  try {
    return JSON.stringify(v)?.length ?? 0;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}
function escapeUnsafeText(s) {
  return s.replace(
    /[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}
function formatValueFallback(v) {
  if (v === null || v === void 0) return "()";
  if (typeof v === "boolean") return String(v);
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "non-finite";
  if (typeof v === "string") return escapeUnsafeText(JSON.stringify(v));
  if (typeof v === "object" && v.__simon === "unit") return "()";
  try {
    const s = escapeUnsafeText(JSON.stringify(v));
    return s.length > 240 ? `${s.slice(0, 237)}...` : s;
  } catch {
    return escapeUnsafeText(String(v));
  }
}
function createDefaultPresentationRegistry() {
  const map = /* @__PURE__ */ new Map();
  map.set("scalar", {
    role: "scalar",
    acceptedType: "num | bool | text | unit",
    maxBytes: 16384,
    maxElements: 1,
    mechanisms: ["text"],
    validate: (v) => {
      const t = typeof v;
      if (t === "boolean" || t === "string") return { ok: true };
      if (t === "number") return Number.isFinite(v) ? { ok: true } : { ok: false, reason: "Non-finite scalar" };
      if (v && typeof v === "object" && v.__simon === "unit") return { ok: true };
      return { ok: false, reason: "Expected scalar value" };
    },
    textFallback: formatValueFallback
  });
  map.set("sequence", {
    role: "sequence",
    acceptedType: "list<T>",
    maxBytes: 65536,
    maxElements: 2e3,
    mechanisms: ["text", "list"],
    validate: (v) => {
      if (!Array.isArray(v)) return { ok: false, reason: "Expected list" };
      if (v.length > 2e3) return { ok: false, reason: "Sequence exceeds 2000 elements" };
      return { ok: true };
    },
    textFallback: (v) => `[list(${Array.isArray(v) ? v.length : 0})] ${formatValueFallback(v)}`
  });
  map.set("record", {
    role: "record",
    acceptedType: "{ ... }",
    maxBytes: 65536,
    maxElements: 64,
    mechanisms: ["text", "inspector"],
    validate: (v) => v !== null && typeof v === "object" && !Array.isArray(v) ? { ok: true } : { ok: false, reason: "Expected record" },
    textFallback: formatValueFallback
  });
  const ALLOWED_SCENE_TAGS = /* @__PURE__ */ new Set(["line", "circle", "rect", "polyline", "polygon", "text", "group"]);
  const ALLOWED_WAVEFORMS = /* @__PURE__ */ new Set(["sine", "triangle", "square", "sawtooth", "noise"]);
  const isSafeColor = (c) => typeof c === "string" && (c === "none" || HEX_COLOR_RE.test(c));
  const isFiniteBound = (n, maxAbs = 1e5) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= maxAbs;
  const validateSceneEl = (el, depth) => {
    if (depth > 4) return "Scene group nesting exceeds max depth 4";
    if (!el || typeof el !== "object" || Array.isArray(el)) return "Scene element must be a record";
    const r = el;
    const elTag = r.shape ?? r.type;
    if (typeof elTag !== "string" || !ALLOWED_SCENE_TAGS.has(elTag)) {
      return `Unsupported scene element type '${String(elTag)}'`;
    }
    if (r.fill !== void 0 && !isSafeColor(r.fill)) return `Invalid fill color '${String(r.fill)}'`;
    if (r.stroke !== void 0 && !isSafeColor(r.stroke)) return `Invalid stroke color '${String(r.stroke)}'`;
    if (r.opacity !== void 0 && (!isFiniteBound(r.opacity, 1) || r.opacity < 0)) {
      return "Opacity must be in [0, 1]";
    }
    if (r.content !== void 0 && (typeof r.content !== "string" || r.content.length > 64)) {
      return "Text content must be string of length <= 64";
    }
    for (const k of ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "size", "strokeWidth"]) {
      if (r[k] !== void 0 && !isFiniteBound(r[k])) return `Invalid numeric field '${k}'`;
    }
    if (r.r !== void 0 && r.r < 0) return "Circle radius must be >= 0";
    if (r.width !== void 0 && r.width < 0) return "Rect width must be >= 0";
    if (r.height !== void 0 && r.height < 0) return "Rect height must be >= 0";
    if (r.points !== void 0) {
      if (!Array.isArray(r.points) || r.points.length < 2 || r.points.length > 256) return "Invalid points array";
      for (const pt of r.points) {
        if (!pt || typeof pt !== "object" || !isFiniteBound(pt.x) || !isFiniteBound(pt.y)) {
          return "Invalid point coordinate";
        }
      }
    }
    if (r.children !== void 0) {
      if (!Array.isArray(r.children) || r.children.length > 64) return "Invalid group children";
      for (const ch of r.children) {
        const err4 = validateSceneEl(ch, depth + 1);
        if (err4) return err4;
      }
    }
    return null;
  };
  map.set("scene", {
    role: "scene",
    acceptedType: "{ kind: 'scene', background: text, elements: list<...> }",
    requiredTagField: "kind",
    requiredTagValue: "scene",
    maxBytes: 65536,
    maxElements: 500,
    requiredCapability: "gfx.segment",
    mechanisms: ["text", "svg_dom"],
    validate: (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "Scene must be a record" };
      const r = v;
      if (r.kind !== "scene") return { ok: false, reason: "Missing explicit tag kind='scene'" };
      if (typeof r.background !== "string" || !HEX_COLOR_RE.test(r.background)) {
        return { ok: false, reason: "Scene background must be strict #rrggbb hex color" };
      }
      if (!Array.isArray(r.elements) || r.elements.length > 500) {
        return { ok: false, reason: "Scene elements must be list of length <= 500" };
      }
      for (let i = 0; i < r.elements.length; i++) {
        const err4 = validateSceneEl(r.elements[i], 0);
        if (err4) return { ok: false, reason: `Element[${i}]: ${err4}` };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v;
      return `[scene bg=${escapeUnsafeText(String(r.background ?? "?"))} elements=${r.elements?.length ?? 0}]`;
    }
  });
  map.set("musical_pattern", {
    role: "musical_pattern",
    acceptedType: "{ kind: 'musical_pattern', tuning: text, ... }",
    requiredTagField: "kind",
    requiredTagValue: "musical_pattern",
    maxBytes: 65536,
    maxElements: 512,
    requiredCapability: "music.tone",
    mechanisms: ["text", "timeline_ribbon", "audio_gate"],
    validate: (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "Pattern must be a record" };
      const r = v;
      if (r.kind !== "musical_pattern") return { ok: false, reason: "Missing explicit tag kind='musical_pattern'" };
      if (typeof r.tuning !== "string" || r.tuning.length === 0) return { ok: false, reason: "Missing explicit tuning" };
      if (r.tempo !== void 0 && (!isFiniteBound(r.tempo, 600) || r.tempo <= 0)) {
        return { ok: false, reason: "Tempo BPM must be in (0, 600]" };
      }
      if (r.tracks !== void 0) {
        if (!Array.isArray(r.tracks) || r.tracks.length === 0 || r.tracks.length > 4) {
          return { ok: false, reason: "tracks must have 1..4 tracks" };
        }
        let totalEvents = 0;
        for (const tr of r.tracks) {
          if (!tr || typeof tr !== "object") return { ok: false, reason: "Invalid track record" };
          const t = tr;
          if (typeof t.instrument !== "string" || !ALLOWED_WAVEFORMS.has(t.instrument)) {
            return { ok: false, reason: `Unsupported instrument '${String(t.instrument)}'` };
          }
          if (!Array.isArray(t.events)) return { ok: false, reason: "Track events must be a list" };
          totalEvents += t.events.length;
          if (totalEvents > 512) return { ok: false, reason: "Total events across tracks exceeds 512" };
        }
      } else if (!Array.isArray(r.segments) || r.segments.length > 512) {
        return { ok: false, reason: "segments must be list of length <= 512" };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v;
      if (Array.isArray(r.tracks)) {
        return `[musical_pattern tempo=${r.tempo ?? 120} tuning=${escapeUnsafeText(String(r.tuning ?? "?"))} tracks=${r.tracks.length}]`;
      }
      return `[musical_pattern tuning=${escapeUnsafeText(String(r.tuning ?? "?"))} segments=${r.segments?.length ?? 0}]`;
    }
  });
  map.set("mathematical_field", {
    role: "mathematical_field",
    acceptedType: "{ kind: 'field', sort: text, dim: num, root: ... }",
    requiredTagField: "kind",
    requiredTagValue: "field",
    maxBytes: 65536,
    maxElements: 512,
    mechanisms: ["text", "field_preview"],
    validate: (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "Field must be a record" };
      const r = v;
      if (r.kind !== "field") return { ok: false, reason: "Missing explicit tag kind='field'" };
      if (typeof r.dim !== "number" || !Number.isInteger(r.dim) || r.dim < 1 || r.dim > 4) {
        return { ok: false, reason: "Field dim must be integer in [1, 4]" };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v;
      return `[mathematical_field sort=${r.sort ?? "S"} dim=${r.dim ?? "?"}]`;
    }
  });
  return map;
}
function resolvePresentation(value, type, registry, grants, explicitRole) {
  let role = explicitRole ?? "scalar";
  if (!explicitRole) {
    if (value !== null && typeof value === "object" && !Array.isArray(value) && value.__simon !== "unit") {
      const rec = value;
      let matchedTagged = false;
      for (const c of registry.values()) {
        if (c.requiredTagField && rec[c.requiredTagField] === c.requiredTagValue) {
          role = c.role;
          matchedTagged = true;
          break;
        }
      }
      if (!matchedTagged) role = "record";
    } else if (Array.isArray(value) || type?.kind === "list") {
      role = "sequence";
    } else {
      role = "scalar";
    }
  }
  const contract = registry.get(role);
  if (!contract) {
    return {
      role,
      valid: false,
      renderPermitted: false,
      mechanisms: ["text"],
      textFallback: formatValueFallback(value),
      refusalReason: `Unregistered presentation role '${role}'`
    };
  }
  const bytes = safeJsonByteLength(value);
  if (bytes > contract.maxBytes) {
    return {
      role,
      valid: false,
      renderPermitted: false,
      mechanisms: ["text"],
      textFallback: formatValueFallback(value),
      refusalReason: `Presentation payload (${bytes} B) exceeds maxBytes (${contract.maxBytes})`
    };
  }
  const vRes = contract.validate(value);
  if (!vRes.ok) {
    return {
      role,
      valid: false,
      renderPermitted: false,
      mechanisms: ["text"],
      textFallback: formatValueFallback(value),
      refusalReason: vRes.reason
    };
  }
  let renderPermitted = true;
  let refusalReason;
  if (contract.requiredCapability) {
    if (!grants || !grants.allowedCapabilities.has(contract.requiredCapability)) {
      renderPermitted = false;
      refusalReason = `Presentation role '${role}' requires capability '${contract.requiredCapability}'`;
    }
  }
  return {
    role,
    valid: true,
    renderPermitted,
    mechanisms: renderPermitted ? contract.mechanisms : ["text"],
    textFallback: contract.textFallback(value),
    ...refusalReason ? { refusalReason } : {}
  };
}

// src/repl/protocol.ts
var DEFAULT_SESSION_LIMITS = {
  maxSessions: 16,
  maxSourceBytes: 65536,
  maxDefinitions: 128,
  maxHistory: 64,
  maxRetainedResultBytes: 65536,
  maxDiagnostics: 32,
  maxExportBytes: 65536,
  maxRequestCache: 128,
  maxCancelledRequests: 128,
  maxEffectLedger: 256,
  maxEvictedRequestIds: 512
};
function splitTopLevelDefinitions(source) {
  const lines = source.split(/\r?\n/);
  const blocks = [];
  let current = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let inString = false;
  const isTopDecl = (line) => /^(type|let|fn|on)\s+[a-zA-Z_][a-zA-Z0-9_]*/.test(line.trim());
  for (const line of lines) {
    const trimmed = line.trim();
    if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0 && !inString && isTopDecl(line) && current.length > 0) {
      const joined = current.join("\n").trim();
      if (joined.length > 0) blocks.push(joined);
      current = [];
    }
    if (current.length === 0 && (trimmed.length === 0 || trimmed.startsWith("//"))) {
      continue;
    }
    current.push(line);
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === "/" && line[i + 1] === "/" && !inString) break;
      if (ch === '"' && line[i - 1] !== "\\") inString = !inString;
      if (inString) continue;
      if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === "(") parenDepth++;
      else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === "[") bracketDepth++;
      else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    }
  }
  const tail = current.join("\n").trim();
  if (tail.length > 0) blocks.push(tail);
  const defs = [];
  for (const b of blocks) {
    const m = b.match(/^(type|let|fn|on)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
    if (m) {
      defs.push({ kind: m[1], name: m[2], source: b });
    }
  }
  return defs;
}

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
  { name: "rat", category: "math", arity: 2, signature: "rat(n: num, d: num) -> { n: num, d: num }", summary: "Exact normalized safe-integer rational (d != 0)", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: typeRecord({ n: TYPE_NUM, d: TYPE_NUM }) },
  { name: "hold", category: "combinator", arity: 2, signature: "hold(value: T, duration: { n: num, d: num }) -> { value: T, duration: { n: num, d: num } }", summary: "Timed segment pairing value with strictly positive rational duration" },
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
function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 55296 && code <= 56319) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next < 56320 || next > 57343) return true;
      i++;
    } else if (code >= 56320 && code <= 57343) {
      return true;
    }
  }
  return false;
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
      if (hasLoneSurrogate(raw)) {
        throw new DataBoundaryError("INVALID_UNICODE", `${path}: unpaired UTF-16 surrogate forbidden`);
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
      if (hasLoneSurrogate(v)) throw new DataBoundaryError("INVALID_UNICODE", `${path}: unpaired UTF-16 surrogate forbidden`);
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
    if (hasLoneSurrogate(v)) {
      throw new DataBoundaryError("INVALID_UNICODE", "Output contains unpaired UTF-16 surrogate");
    }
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
  ".": "DOT",
  "@": "AT"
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
      let hadEscapeError = false;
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
                hadEscapeError = true;
                pushError("INVALID_ESCAPE", "Invalid \\u{...} Unicode escape", i - 1, i + 2, line, col - 1);
              } else {
                const cp = parseInt(hex, 16);
                if (cp > 1114111 || cp >= 55296 && cp <= 57343) {
                  hadEscapeError = true;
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
                hadEscapeError = true;
                pushError("INVALID_ESCAPE", "Invalid \\uXXXX Unicode escape", i - 1, i + 1, line, col - 1);
              } else {
                text += String.fromCharCode(parseInt(hex, 16));
                i += 4;
                col += 4;
              }
            }
          } else {
            hadEscapeError = true;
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
      } else if (!hadEscapeError && hasLoneSurrogate(text)) {
        pushError("INVALID_ESCAPE", "Unpaired UTF-16 surrogate in string literal", start, i, sLine, sCol);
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
      if (source[i] === "/" && i + 1 < source.length && isDigit(source[i + 1])) {
        let j = i + 1;
        let denPart = "";
        while (j < source.length && isDigit(source[j])) {
          denPart += source[j];
          j++;
        }
        if (source[j] === "." && j + 1 < source.length && isDigit(source[j + 1])) {
          let k = j + 1;
          while (k < source.length && isDigit(source[k])) k++;
          if (source[k] === "r") {
            while (source[k] === "r") k++;
            col += k - i;
            i = k;
            pushError("MALFORMED_RATIONAL", `Decimal denominator in rational literal '${source.slice(start, i)}'`, start, i, sLine, sCol);
            continue;
          }
        }
        if (source[j] === "r") {
          if (source[j + 1] === "r") {
            let k = j;
            while (source[k] === "r") k++;
            col += k - i;
            i = k;
            pushError("MALFORMED_RATIONAL", `Invalid double 'r' suffix in rational literal '${source.slice(start, i)}'`, start, i, sLine, sCol);
            continue;
          }
          if (j + 1 >= source.length || !isIdentCont(source[j + 1])) {
            const end = j + 1;
            col += end - i;
            i = end;
            const n2 = Number(raw);
            const d = Number(denPart);
            if (!Number.isSafeInteger(n2) || !Number.isSafeInteger(d)) {
              pushError("SAFE_INTEGER_OVERFLOW", `Rational literal '${raw}/${denPart}r' exceeds safe integer bounds`, start, i, sLine, sCol);
            } else if (d === 0) {
              pushError("INVALID_RATIONAL", `Rational literal '${raw}/${denPart}r' cannot have zero denominator`, start, i, sLine, sCol);
            } else {
              tokens.push({ kind: "RAT", value: `${raw}/${denPart}r`, span: { start, end: i, line: sLine, col: sCol } });
            }
            continue;
          }
        }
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
      if (source[i] === "r" && (i + 1 >= source.length || !isIdentCont(source[i + 1]) || source[i + 1] === "r")) {
        while (source[i] === "r") {
          i++;
          col++;
        }
        pushError("MALFORMED_RATIONAL", `Malformed rational literal '${source.slice(start, i)}'`, start, i, sLine, sCol);
        continue;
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
    if (source.slice(i, i + 3) === "...") {
      i += 3;
      col += 3;
      pushError("MALFORMED_RANGE", "Unexpected '...' (use '..' for half-open range)", start, i, sLine, sCol);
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
  PLUS: { prec: 7, op: "+" },
  MINUS: { prec: 7, op: "-" },
  CONCAT: { prec: 7, op: "++" },
  STAR: { prec: 8, op: "*" },
  SLASH: { prec: 8, op: "/" },
  PERCENT: { prec: 8, op: "%" }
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
  error(code, message, span, suggestions) {
    if (this.diagnostics.length < this.limits.maxDiagnostics) {
      this.diagnostics.push({ code, severity: "error", message, span, ...suggestions ? { suggestions } : {} });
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
    const { body, exprBody } = this.parseBody();
    return {
      id: this.allocId(kw.span),
      name: nameTok.value,
      params,
      returnType,
      body,
      ...exprBody ? { exprBody: true } : {},
      span: this.spanFrom(kw.span, body.span)
    };
  }
  parseHandlerDecl() {
    const kw = this.expect("KW_ON", "'on'");
    const eventTok = this.expect("IDENT", "event name");
    const params = this.parseParams();
    this.expect("ARROW", "'->'");
    const returnType = this.parseTypeExpr();
    const { body, exprBody } = this.parseBody();
    return {
      id: this.allocId(kw.span),
      event: eventTok.value,
      params,
      returnType,
      body,
      ...exprBody ? { exprBody: true } : {},
      span: this.spanFrom(kw.span, body.span)
    };
  }
  parseBody() {
    if (this.peek().kind === "ASSIGN") {
      const eq = this.advance();
      this.skipNewlines();
      const first = this.peek();
      if (first.kind === "EOF" || first.kind === "KW_FN" || first.kind === "KW_ON" || first.kind === "KW_TYPE" || first.kind === "RBRACE") {
        this.error("EXPR_BODY_EMPTY", "Expected expression after '=' in expression-bodied declaration", eq.span);
        throw new ParseAbort();
      }
      const result = this.parseExpr(0);
      if (this.peek().kind === "NEWLINE") {
        const afterNl = this.peekSkippingNewlines();
        if (INFIX_PRECEDENCE[afterNl.kind] || afterNl.kind === "DOTDOT" || afterNl.kind === "AT") {
          this.error(
            "EXPR_BODY_CONTINUATION_BEFORE_OPERATOR",
            `Newline before '${afterNl.value}' ends expression body; place the operator at the end of the previous line`,
            afterNl.span
          );
          throw new ParseAbort();
        }
      }
      return {
        body: { id: this.allocId(eq.span), lets: [], result, span: result.span },
        exprBody: true
      };
    }
    return { body: this.parseBlock(), exprBody: false };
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
      if (next.kind === "AT" && minPrec <= 5) {
        if (left.kind === "TimedExpr") {
          this.error("CHAINED_TIMING", "Timed '@' operator is non-associative and cannot be chained", next.span);
          throw new ParseAbort();
        }
        const atTok = this.advance();
        this.skipNewlines();
        const afterAt = this.peek();
        if (afterAt.kind === "EOF" || afterAt.kind === "RBRACE" || afterAt.kind === "RPAREN" || afterAt.kind === "RBRACKET" || afterAt.kind === "COMMA") {
          this.error("MALFORMED_TIMED", "Expected duration expression after '@'", atTok.span);
          throw new ParseAbort();
        }
        const duration = this.parseExpr(6);
        if (this.peek().kind === "AT") {
          this.error("CHAINED_TIMING", "Timed '@' operator is non-associative and cannot be chained", this.peek().span);
          throw new ParseAbort();
        }
        left = {
          id: this.allocId(left.span),
          kind: "TimedExpr",
          value: left,
          duration,
          span: this.spanFrom(left.span, duration.span)
        };
        continue;
      }
      if (next.kind === "DOTDOT" && minPrec <= 6) {
        if (left.kind === "RangeExpr") {
          this.error("CHAINED_RANGE", "Range '..' operator is non-associative and cannot be chained", next.span);
          throw new ParseAbort();
        }
        const dotTok = this.advance();
        this.skipNewlines();
        const afterDot = this.peek();
        if (afterDot.kind === "EOF" || afterDot.kind === "RBRACE" || afterDot.kind === "RPAREN" || afterDot.kind === "RBRACKET" || afterDot.kind === "COMMA") {
          this.error("MALFORMED_RANGE", "Expected upper bound expression after '..'", dotTok.span);
          throw new ParseAbort();
        }
        const end = this.parseExpr(7);
        if (this.peek().kind === "DOTDOT") {
          this.error("CHAINED_RANGE", "Range '..' operator is non-associative and cannot be chained", this.peek().span);
          throw new ParseAbort();
        }
        left = {
          id: this.allocId(left.span),
          kind: "RangeExpr",
          start: left,
          end,
          span: this.spanFrom(left.span, end.span)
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
        if (t.kind === "MINUS" && operand.kind === "RatLit") {
          this.error(
            "UNARY_RATIONAL_UNSUPPORTED",
            `Unary '-' on rational literal '${operand.raw}' is not supported; use rat(-${operand.num}, ${operand.den})`,
            this.spanFrom(t.span, operand.span),
            [`use rat(-${operand.num},${operand.den})`]
          );
          throw new ParseAbort();
        }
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
      if (t.kind === "RAT") {
        this.advance();
        const slash = t.value.indexOf("/");
        const num = Number(t.value.slice(0, slash));
        const den = Number(t.value.slice(slash + 1, -1));
        return { id: this.allocId(t.span), kind: "RatLit", num, den, raw: t.value, span: t.span };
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
var TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
function extractStaticInt(e) {
  if (!e) return null;
  if (e.kind === "NumLit") return e.value;
  if (e.kind === "UnaryExpr" && e.op === "-" && e.operand.kind === "NumLit") return -e.operand.value;
  return null;
}
function extractStaticRat(e) {
  if (!e) return null;
  if (e.kind === "RatLit") return { n: e.num, d: e.den };
  if (e.kind === "CallExpr" && e.callee === "rat" && e.args.length === 2) {
    const n = extractStaticInt(e.args[0]);
    const d = extractStaticInt(e.args[1]);
    if (n !== null && d !== null) return { n, d };
  }
  return null;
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
  const err4 = (code, message, span, extra) => {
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
        err4("DUPLICATE_PURE_FN", `Duplicate pure library function '${fn.name}'`, zeroSpan);
      } else if (context.manifest.capabilities.has(fn.name)) {
        err4("CAPABILITY_LIBRARY_COLLISION", `Pure library function '${fn.name}' collides with host capability`, zeroSpan);
      } else if (containsTypeKind(fn.returnType, "action") || fn.params.some((p) => containsTypeKind(p.type, "action"))) {
        err4("ACTION_NOT_ALLOWED_IN_PURE_LIB", `Pure library function '${fn.name}' cannot accept or return action values`, zeroSpan);
      } else {
        pureFunctions.set(fn.name, fn);
      }
    }
  }
  const aliasDecls = /* @__PURE__ */ new Map();
  for (const ta of ast.typeAliases) {
    if (ta.name in PRIMITIVE_TYPES || ta.name === "list" || FORBIDDEN_KEYS.has(ta.name)) {
      err4("RESERVED_TYPE_NAME", `Cannot redefine type '${ta.name}'`, ta.span);
    } else if (aliasDecls.has(ta.name)) {
      err4("DUPLICATE_TYPE", `Duplicate type alias '${ta.name}'`, ta.span);
    } else {
      aliasDecls.set(ta.name, ta.typeExpr);
    }
  }
  const resolvedAliases = /* @__PURE__ */ new Map();
  const resolving = /* @__PURE__ */ new Set();
  const resolveType = (te, depth = 0) => {
    if (depth > limits.maxNesting) {
      err4("NESTING_TOO_DEEP", `Type nesting exceeds maxNesting (${limits.maxNesting})`, te.span);
      return TYPE_HOLE;
    }
    switch (te.kind) {
      case "NamedType": {
        if (te.name in PRIMITIVE_TYPES) return PRIMITIVE_TYPES[te.name];
        if (resolvedAliases.has(te.name)) return resolvedAliases.get(te.name);
        const decl = aliasDecls.get(te.name);
        if (!decl) {
          err4("UNKNOWN_TYPE", `Unknown type '${te.name}'`, te.span, {
            suggestions: closestNames(te.name, [...Object.keys(PRIMITIVE_TYPES), ...aliasDecls.keys()])
          });
          return TYPE_HOLE;
        }
        if (resolving.has(te.name)) {
          err4("RECURSIVE_TYPE_ALIAS", `Recursive type alias '${te.name}' is not allowed`, te.span);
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
      err4("RESERVED_NAME", `Function name '${fn.name}' is reserved`, fn.span);
      continue;
    }
    if (functions.has(fn.name)) {
      err4("DUPLICATE_FN", `Duplicate function '${fn.name}'`, fn.span);
      continue;
    }
    const seenParams = /* @__PURE__ */ new Set();
    const params = [];
    for (const p of fn.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err4("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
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
      err4("DUPLICATE_HANDLER", `Duplicate handler for event '${h.event}'`, h.span);
      continue;
    }
    const seenParams = /* @__PURE__ */ new Set();
    const paramTypes = [];
    for (const p of h.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err4("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
      } else {
        seenParams.add(p.name);
        const pt = resolveType(p.typeExpr);
        if (containsTypeKind(pt, "action")) {
          err4("ACTION_NOT_ALLOWED_IN_DATA", `Handler input '${p.name}' cannot contain action values`, p.span);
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
          err4("ACTION_NOT_ALLOWED_IN_STATE", "Handler state cannot contain action values", h.returnType.span);
        }
      } else {
        err4("INVALID_HANDLER_RETURN", "0/1-arg handler must return list<action> or { state: S, actions: list<action> }", h.returnType.span);
      }
    } else if (h.params.length === 2) {
      mode = "stateful";
      stateType = paramTypes[0];
      if (!isTransitionRec || !isAssignable(ret.fields.state, stateType)) {
        err4("INVALID_HANDLER_RETURN", `2-arg handler must return { state: ${typeToString(stateType)}, actions: list<action> }`, h.returnType.span);
      }
    } else {
      err4("INVALID_HANDLER_ARITY", "Handlers take 0, 1 (event), or 2 (state, event) parameters", h.span);
    }
    handlers.set(h.event, { event: h.event, mode, stateType, eventType, returnType: ret, decl: h });
  }
  const snapshotScope = (scope) => Array.from(scope.entries()).map(([name, type]) => ({ name, type: typeToString(type) }));
  const recordNode = (id, kind, span, type, scope) => {
    nodeMap.set(id, { nodeId: id, kind, span, type, scope: snapshotScope(scope) });
  };
  const expectType = (actual, expected, span, scope, msg) => {
    if (!isAssignable(actual, expected)) {
      err4("TYPE_MISMATCH", msg ?? `Expected '${typeToString(expected)}', found '${typeToString(actual)}'`, span, {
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
      err4("TYPE_MISMATCH", `Expected list, found '${typeToString(t)}'`, expr.span, {
        expected: "list<T>",
        found: typeToString(t)
      });
    }
    return null;
  };
  const checkBlock = (block, parentScope, expected, depth = 0) => {
    if (depth > limits.maxNesting) {
      err4("NESTING_TOO_DEEP", `Block nesting exceeds maxNesting (${limits.maxNesting})`, block.span);
      return TYPE_HOLE;
    }
    const scope = new Map(parentScope);
    for (const l of block.lets) {
      if (BUILTIN_MAP.has(l.name) || functions.has(l.name) || FORBIDDEN_KEYS.has(l.name)) {
        err4("RESERVED_NAME", `Cannot bind reserved or function name '${l.name}'`, l.span);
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
      err4("EXPECTED_FN_NAME", "Combinator argument must be a named pure function", arg.span);
      return null;
    }
    const sig = functions.get(arg.name);
    if (!sig) {
      err4("UNKNOWN_FUNCTION", `Unknown function '${arg.name}'`, arg.span, { suggestions: closestNames(arg.name, functions.keys()) });
      return null;
    }
    if (currentFnName) callEdges.get(currentFnName)?.add(arg.name);
    if (sig.params.length !== expectedArity) {
      err4("FN_ARITY_MISMATCH", `Function '${arg.name}' expects ${sig.params.length} parameters, combinator requires ${expectedArity}`, arg.span);
      return null;
    }
    recordNode(arg.id, "FnRef", arg.span, sig.returnType, scope);
    return sig;
  };
  const checkBuiltinCall = (callee, args, span, scope, depth, pipedFirst, expected) => {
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
        err4("TYPE_MISMATCH", `Expected list, found '${typeToString(t)}'`, argSpan(i), {
          expected: "list<T>",
          found: typeToString(t)
        });
      }
      return null;
    };
    if (totalArgs !== spec.arity) {
      err4("ARITY_MISMATCH", `'${callee}' expects ${spec.arity} arguments, got ${totalArgs}`, span);
      for (const a of args) checkExpr(a, scope, void 0, depth + 1);
      return TYPE_HOLE;
    }
    if (spec.paramTypes && spec.returnType) {
      for (let i = 0; i < totalArgs; i++) {
        const pt = spec.paramTypes[i];
        expectType(checkArg(i, pt), pt, argSpan(i), scope);
      }
      if (callee === "rat") {
        const n = extractStaticInt(argExprAt(0));
        const d = extractStaticInt(argExprAt(1));
        if (n !== null && !Number.isSafeInteger(n)) {
          err4("SAFE_INTEGER_OVERFLOW", `Rational numerator '${n}' exceeds safe integer bounds`, argSpan(0));
        }
        if (d !== null && !Number.isSafeInteger(d)) {
          err4("SAFE_INTEGER_OVERFLOW", `Rational denominator '${d}' exceeds safe integer bounds`, argSpan(1));
        } else if (d === 0) {
          err4("INVALID_RATIONAL", "Rational denominator cannot be zero", argSpan(1));
        }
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
          err4("TYPE_MISMATCH", `Cannot concat '${typeToString(a)}' and '${typeToString(b)}'`, span, {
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
        if (a.kind !== "hole") err4("TYPE_MISMATCH", `Expected list<list<T>>, found '${typeToString(a)}'`, argSpan(0));
        return TYPE_HOLE;
      }
      case "range": {
        expectType(checkArg(0, TYPE_NUM), TYPE_NUM, argSpan(0), scope);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        const s0 = extractStaticInt(argExprAt(0));
        const s1 = extractStaticInt(argExprAt(1));
        if (s0 !== null && !Number.isSafeInteger(s0)) {
          err4("UNSAFE_RANGE_BOUND", `Range start '${s0}' exceeds safe integer bounds`, argSpan(0));
        }
        if (s1 !== null && !Number.isSafeInteger(s1)) {
          err4("UNSAFE_RANGE_BOUND", `Range end '${s1}' exceeds safe integer bounds`, argSpan(1));
        }
        return typeList(TYPE_NUM);
      }
      case "hold": {
        const valExpected = expected?.kind === "record" && "value" in expected.fields ? expected.fields.value : void 0;
        const valT = checkArg(0, valExpected);
        if (containsTypeKind(valT, "action")) {
          err4("NESTED_ACTION_FORBIDDEN", "Timed segment value cannot contain action values", argSpan(0));
        }
        const durExpr = argExprAt(1);
        const durT = checkArg(1, TYPE_RAT);
        if (durT.kind === "num") {
          err4("NUM_DURATION", "Timed duration must be an exact rational (e.g. 1/4r or rat(1,4)), not num", argSpan(1), {
            expected: typeToString(TYPE_RAT),
            found: "num",
            suggestions: ["use an exact rational duration, e.g. 1/4r or rat(1,4)"]
          });
        } else {
          expectType(durT, TYPE_RAT, argSpan(1), scope);
        }
        const sr = extractStaticRat(durExpr);
        if (sr && Number.isSafeInteger(sr.n) && Number.isSafeInteger(sr.d) && sr.d !== 0) {
          const signedN = sr.d < 0 ? -sr.n : sr.n;
          if (signedN <= 0) {
            err4("NON_POSITIVE_DURATION", `Timed duration must be strictly positive, got ${sr.n}/${sr.d}`, argSpan(1));
          }
        }
        return typeRecord({ value: valT, duration: TYPE_RAT });
      }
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
          err4("TYPE_MISMATCH", `Cannot search list<${typeToString(a.item)}> for '${typeToString(vT)}'`, argSpan(1), {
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
          err4("TYPE_MISMATCH", `Cannot interleave '${typeToString(a)}' and '${typeToString(b)}'`, span, {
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
      err4("NESTING_TOO_DEEP", `Expression nesting exceeds maxNesting (${limits.maxNesting})`, expr.span);
      return TYPE_HOLE;
    }
    let resultType = TYPE_HOLE;
    switch (expr.kind) {
      case "NumLit":
        resultType = TYPE_NUM;
        break;
      case "RatLit":
        if (!Number.isSafeInteger(expr.num) || !Number.isSafeInteger(expr.den)) {
          err4("SAFE_INTEGER_OVERFLOW", `Rational literal '${expr.raw}' exceeds safe integer bounds`, expr.span);
        } else if (expr.den === 0) {
          err4("INVALID_RATIONAL", `Rational literal '${expr.raw}' cannot have zero denominator`, expr.span);
        }
        resultType = TYPE_RAT;
        break;
      case "RangeExpr": {
        expectType(checkExpr(expr.start, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.start.span, scope);
        expectType(checkExpr(expr.end, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.end.span, scope);
        const s0 = extractStaticInt(expr.start);
        const s1 = extractStaticInt(expr.end);
        if (s0 !== null && !Number.isSafeInteger(s0)) {
          err4("UNSAFE_RANGE_BOUND", `Range start '${s0}' exceeds safe integer bounds`, expr.start.span);
        }
        if (s1 !== null && !Number.isSafeInteger(s1)) {
          err4("UNSAFE_RANGE_BOUND", `Range end '${s1}' exceeds safe integer bounds`, expr.end.span);
        }
        resultType = typeList(TYPE_NUM);
        break;
      }
      case "TimedExpr": {
        const valExpected = expected?.kind === "record" && "value" in expected.fields ? expected.fields.value : void 0;
        const valT = checkExpr(expr.value, scope, valExpected, depth + 1);
        if (containsTypeKind(valT, "action")) {
          err4("NESTED_ACTION_FORBIDDEN", "Timed segment value cannot contain action values", expr.value.span);
        }
        const durT = checkExpr(expr.duration, scope, TYPE_RAT, depth + 1);
        if (durT.kind === "num") {
          err4("NUM_DURATION", "Timed duration must be an exact rational (e.g. 1/4r or rat(1,4)), not num", expr.duration.span, {
            expected: typeToString(TYPE_RAT),
            found: "num",
            suggestions: ["use an exact rational duration, e.g. 1/4r or rat(1,4)"]
          });
        } else {
          expectType(durT, TYPE_RAT, expr.duration.span, scope);
        }
        const sr = extractStaticRat(expr.duration);
        if (sr && Number.isSafeInteger(sr.n) && Number.isSafeInteger(sr.d) && sr.d !== 0) {
          const signedN = sr.d < 0 ? -sr.n : sr.n;
          if (signedN <= 0) {
            err4("NON_POSITIVE_DURATION", `Timed duration must be strictly positive, got ${sr.n}/${sr.d}`, expr.duration.span);
          }
        }
        resultType = typeRecord({ value: valT, duration: TYPE_RAT });
        break;
      }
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
          err4("UNDEFINED_IDENTIFIER", `Undefined identifier '${expr.name}'`, expr.span, {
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
              err4("LIST_ELEMENT_MISMATCH", `List element ${i} has type '${typeToString(it)}', expected '${typeToString(elemType)}'`, expr.items[i].span, {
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
          err4("NOT_A_RECORD", `Cannot update non-record type '${typeToString(baseT)}'`, expr.base.span, { found: typeToString(baseT) });
          for (const f of expr.fields) checkExpr(f.value, scope, void 0, depth + 1);
        } else {
          for (const f of expr.fields) {
            if (!(f.name in baseT.fields)) {
              err4("UNKNOWN_FIELD", `Record has no field '${f.name}'`, f.span, {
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
            } else if (expr.target.callee === "hold") {
              if (expected?.kind === "record" && "value" in expected.fields) {
                lhsExpected = expected.fields.value;
              }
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
              { type: leftT, span: expr.left.span },
              expected
            );
            recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
          } else {
            const fnSig = functions.get(expr.target.callee);
            if (!fnSig) {
              err4("UNKNOWN_FUNCTION", `Unknown function '${expr.target.callee}'`, expr.target.span, {
                suggestions: closestNames(expr.target.callee, [...BUILTIN_MAP.keys(), ...functions.keys()])
              });
              for (const a of expr.target.args) checkExpr(a, scope, void 0, depth + 1);
            } else {
              if (currentFnName) callEdges.get(currentFnName)?.add(expr.target.callee);
              if (1 + expr.target.args.length !== fnSig.params.length) {
                err4("ARITY_MISMATCH", `Function '${expr.target.callee}' expects ${fnSig.params.length} arguments, got ${1 + expr.target.args.length}`, expr.target.span);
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
              err4("ARITY_MISMATCH", `Pure function '${pureFn.name}' expects ${pureFn.params.length} arguments, got ${1 + expr.target.args.length}`, expr.target.span);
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
            err4("PIPE_CAPABILITY_FORBIDDEN", `Cannot pipe into capability constructor '${expr.target.capability}'; call capabilities directly`, expr.target.span);
            for (const a of expr.target.args) checkExpr(a, scope, void 0, depth + 1);
          } else {
            err4("PIPE_TARGET_INVALID", `Unknown pipe target '${expr.target.capability}'`, expr.target.span);
            for (const a of expr.target.args) checkExpr(a, scope, void 0, depth + 1);
          }
        } else {
          err4("PIPE_TARGET_INVALID", "Right-hand side of '|>' must be a named function or pure library call", expr.target.span);
          checkExpr(expr.target, scope, void 0, depth + 1);
        }
        break;
      }
      case "FieldAccess": {
        const targetT = checkExpr(expr.target, scope, void 0, depth + 1);
        if (targetT.kind === "hole") resultType = TYPE_HOLE;
        else if (targetT.kind !== "record") {
          err4("NOT_A_RECORD", `Cannot access field '${expr.field}' on type '${typeToString(targetT)}'`, expr.span, { found: typeToString(targetT) });
        } else if (!(expr.field in targetT.fields)) {
          err4("UNKNOWN_FIELD", `Record has no field '${expr.field}'`, expr.span, { suggestions: closestNames(expr.field, Object.keys(targetT.fields)) });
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
        const hasTimedOperand = expr.left.kind === "TimedExpr" || expr.right.kind === "TimedExpr";
        if (expr.op === "++") {
          expectType(checkExpr(expr.left, scope, TYPE_TEXT, depth + 1), TYPE_TEXT, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_TEXT, depth + 1), TYPE_TEXT, expr.right.span, scope);
          resultType = TYPE_TEXT;
        } else if (expr.op === "&&" || expr.op === "||") {
          if (hasTimedOperand) {
            err4(
              "TIMED_BOOLEAN_REQUIRES_PARENS",
              "Boolean or comparison expression with '@' requires parentheses around the boolean operand",
              expr.span
            );
          }
          expectType(checkExpr(expr.left, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.right.span, scope);
          resultType = TYPE_BOOL;
        } else if (expr.op === "==" || expr.op === "!=") {
          const lt = checkExpr(expr.left, scope, void 0, depth + 1);
          const rt = checkExpr(expr.right, scope, lt, depth + 1);
          if (!unifyTypes(lt, rt)) {
            if (expr.left.kind === "TimedExpr" !== (expr.right.kind === "TimedExpr")) {
              err4(
                "TIMED_BOOLEAN_REQUIRES_PARENS",
                "Boolean or comparison expression with '@' requires parentheses around the boolean operand",
                expr.span
              );
            } else {
              err4("TYPE_MISMATCH", `Cannot compare '${typeToString(lt)}' and '${typeToString(rt)}'`, expr.span, { expected: typeToString(lt), found: typeToString(rt) });
            }
          }
          resultType = TYPE_BOOL;
        } else {
          if (hasTimedOperand && (expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=")) {
            err4(
              "TIMED_BOOLEAN_REQUIRES_PARENS",
              "Boolean or comparison expression with '@' requires parentheses around the boolean operand",
              expr.span
            );
          }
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
          err4("BRANCH_TYPE_MISMATCH", `'if' branches have incompatible types '${typeToString(thenT)}' and '${typeToString(elseT)}'`, expr.span, {
            expected: typeToString(thenT),
            found: typeToString(elseT)
          });
        } else resultType = unified;
        break;
      }
      case "CallExpr": {
        if (BUILTIN_MAP.has(expr.callee)) {
          resultType = checkBuiltinCall(expr.callee, expr.args, expr.span, scope, depth, void 0, expected);
        } else {
          const fnSig = functions.get(expr.callee);
          if (!fnSig) {
            err4("UNKNOWN_FUNCTION", `Unknown function '${expr.callee}'`, expr.span, {
              suggestions: closestNames(expr.callee, [...BUILTIN_MAP.keys(), ...functions.keys()])
            });
            for (const a of expr.args) checkExpr(a, scope, void 0, depth + 1);
          } else {
            if (currentFnName) callEdges.get(currentFnName)?.add(expr.callee);
            if (expr.args.length !== fnSig.params.length) {
              err4("ARITY_MISMATCH", `Function '${expr.callee}' expects ${fnSig.params.length} arguments, got ${expr.args.length}`, expr.span);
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
            err4("ARITY_MISMATCH", `Pure function '${pureFn.name}' expects ${pureFn.params.length} arguments, got ${expr.args.length}`, expr.span);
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
          err4("CAPABILITY_UNKNOWN", `Unknown capability '${expr.capability}'`, expr.span, {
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
          err4("CAPABILITY_ARITY", `Capability '${contract.name}' expects ${contract.parameters.length} arguments, got ${expr.args.length}`, expr.span);
        }
        for (let i = 0; i < expr.args.length; i++) {
          const argExpr = expr.args[i];
          const p = contract.parameters[i];
          const argT = checkExpr(argExpr, scope, p?.type, depth + 1);
          if (!p) continue;
          if (containsTypeKind(argT, "action")) {
            err4("NESTED_ACTION_FORBIDDEN", "Capability arguments cannot contain action values", argExpr.span);
          } else {
            expectType(argT, p.type, argExpr.span, scope);
          }
          const staticNum = argExpr.kind === "NumLit" ? argExpr.value : argExpr.kind === "UnaryExpr" && argExpr.op === "-" && argExpr.operand.kind === "NumLit" ? -argExpr.operand.value : null;
          if (staticNum !== null) {
            const vErr = validateScalarConstraint(p, staticNum, contract.name);
            if (vErr) err4(vErr.code, vErr.message, argExpr.span);
          } else if (argExpr.kind === "TextLit") {
            const vErr = validateScalarConstraint(p, argExpr.value, contract.name);
            if (vErr) err4(vErr.code, vErr.message, argExpr.span);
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
        err4("RECURSION_FORBIDDEN", `Recursive call cycle detected: ${cycle}`, functions.get(fnName).decl.span);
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

// src/core/rational.ts
function gcdInt(a, b, onStep) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    onStep?.();
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}
function safeMulInt(a, b) {
  const p = a * b;
  if (!Number.isSafeInteger(p)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational multiplication (${a} * ${b})`);
  }
  return p === 0 ? 0 : p;
}
function safeAddInt(a, b) {
  const s = a + b;
  if (!Number.isSafeInteger(s)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational addition (${a} + ${b})`);
  }
  return s === 0 ? 0 : s;
}
function makeRat(nRaw, dRaw, onStep, zeroDenomCode = "INVALID_RATIONAL") {
  if (!Number.isSafeInteger(nRaw) || !Number.isSafeInteger(dRaw)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Rational component out of safe integer range (${nRaw}/${dRaw})`);
  }
  if (dRaw === 0) {
    throw new DataBoundaryError(zeroDenomCode, "Rational denominator cannot be zero");
  }
  if (nRaw === 0) {
    return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { n: 0, d: 1 }));
  }
  const sign = dRaw < 0 ? -1 : 1;
  const nSigned = nRaw * sign;
  const dPos = Math.abs(dRaw);
  const g = gcdInt(nSigned, dPos, onStep);
  const n = nSigned / g;
  const d = dPos / g;
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Normalized rational overflow");
  }
  return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { n: n === 0 ? 0 : n, d }));
}
function assertCanonicalRat(raw, onStep) {
  if (typeof raw !== "object" || raw === null) {
    throw new DataBoundaryError("INVALID_RATIONAL", "Expected rational record { n, d }");
  }
  const r = raw;
  if (typeof r.n !== "number" || typeof r.d !== "number" || !Number.isSafeInteger(r.n) || !Number.isSafeInteger(r.d) || r.d <= 0) {
    throw new DataBoundaryError("INVALID_RATIONAL", `Invalid rational { n: ${String(r.n)}, d: ${String(r.d)} }`);
  }
  if (r.n === 0 && r.d !== 1) {
    throw new DataBoundaryError("INVALID_RATIONAL", `Non-canonical zero rational { n: ${r.n}, d: ${r.d} }`);
  }
  if (r.n !== 0 && gcdInt(r.n, r.d, onStep) !== 1) {
    throw new DataBoundaryError("INVALID_RATIONAL", `Non-canonical rational { n: ${r.n}, d: ${r.d} }`);
  }
  return { n: r.n === 0 ? 0 : r.n, d: r.d };
}
function assertPositiveRat(raw, onStep) {
  const r = assertCanonicalRat(raw, onStep);
  if (r.n <= 0) {
    throw new DataBoundaryError("NON_POSITIVE_DURATION", `Duration must be strictly positive, got ${r.n}/${r.d}`);
  }
  return r;
}
function addRat(a, b, onStep) {
  const g = gcdInt(a.d, b.d, onStep);
  const bdg = b.d / g;
  const adg = a.d / g;
  return makeRat(safeAddInt(safeMulInt(a.n, bdg), safeMulInt(b.n, adg)), safeMulInt(a.d, bdg), onStep);
}
function subRat(a, b, onStep) {
  return addRat(a, { n: -b.n, d: b.d }, onStep);
}
function mulRat(a, b, onStep) {
  const g1 = gcdInt(a.n, b.d, onStep);
  const g2 = gcdInt(b.n, a.d, onStep);
  return makeRat(safeMulInt(a.n / g1, b.n / g2), safeMulInt(a.d / g2, b.d / g1), onStep);
}
function cmpRat(a, b) {
  const lhs = safeMulInt(a.n, b.d);
  const rhs = safeMulInt(b.n, a.d);
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}
function eqRat(a, b) {
  return a.n === b.n && a.d === b.d;
}
function ratToTicks(t, ppq) {
  if (!Number.isSafeInteger(ppq) || ppq <= 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `ppq must be positive safe integer, got ${ppq}`);
  }
  const num = safeMulInt(t.n, ppq);
  if (num % t.d !== 0) {
    throw new DataBoundaryError("INEXACT_TICK_CONVERSION", `${t.n}/${t.d} at ppq=${ppq} is not an exact integer tick`);
  }
  const ticks = num / t.d;
  return ticks === 0 ? 0 : ticks;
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
    const err4 = validateScalarConstraint(p, val, contract.name);
    if (err4) throw new EvalError(err4.code, err4.message, span);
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
          return evalRange(start, end, span);
        }
        case "rat": {
          const n = evalArg(0);
          const d = evalArg(1);
          const r = makeRat(n, d, () => tracker.burnFuel(1, span));
          tracker.alloc(1, span);
          return r;
        }
        case "hold": {
          const val = evalArg(0);
          const dur = evalArg(1);
          return evalHold(val, dur, span);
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
    const evalRange = (start, end, span) => {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
        throw new EvalError("UNSAFE_RANGE_BOUND", `Range bounds must be safe integers (${start}..${end})`, span);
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
    };
    const evalHold = (val, dur, span) => {
      if (isActionValue(val)) {
        throw new EvalError("NESTED_ACTION_FORBIDDEN", "Timed segment value cannot contain action values", span);
      }
      const canonicalDur = assertPositiveRat(dur, () => tracker.burnFuel(1, span));
      tracker.alloc(1, span);
      return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), {
        value: val,
        duration: Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), canonicalDur))
      }));
    };
    const evalExpr = (expr, env) => {
      tracker.burnFuel(1, expr.span);
      switch (expr.kind) {
        case "NumLit":
          return expr.value;
        case "RatLit": {
          const r = makeRat(expr.num, expr.den, () => tracker.burnFuel(1, expr.span));
          tracker.alloc(1, expr.span);
          return r;
        }
        case "RangeExpr": {
          const start = evalExpr(expr.start, env);
          const end = evalExpr(expr.end, env);
          return evalRange(start, end, expr.span);
        }
        case "TimedExpr": {
          const val = evalExpr(expr.value, env);
          const dur = evalExpr(expr.duration, env);
          return evalHold(val, dur, expr.span);
        }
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
            args: Object.freeze(args),
            sourceSpan: expr.span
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
    const actionSpans = Object.freeze(
      actionList.map((a) => isActionValue(a) ? a.sourceSpan ?? null : null)
    );
    return {
      ok: true,
      revision: checked.revision,
      event: eventName,
      state: nextStatePlain,
      actions,
      actionSpans,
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

// src/core/inspect.ts
function inspect(checked, query) {
  switch (query.kind) {
    case "summary":
      return {
        status: checked.status,
        revision: checked.revision,
        syntax: checked.syntax,
        functions: Array.from(checked.functions.values()).map((f) => ({
          name: f.name,
          params: f.params.map((p) => ({ name: p.name, type: typeToString(p.type) })),
          returnType: typeToString(f.returnType)
        })),
        handlers: Array.from(checked.handlers.values()).map((h) => ({
          event: h.event,
          mode: h.mode,
          stateType: h.stateType ? typeToString(h.stateType) : null,
          eventType: h.eventType ? typeToString(h.eventType) : null,
          returnType: typeToString(h.returnType)
        })),
        capabilities: checked.requiredCapabilities.map((c) => c.name),
        holes: checked.holes.length,
        diagnosticCount: checked.diagnostics.length
      };
    case "holes":
      return checked.holes;
    case "capabilities":
      return checked.requiredCapabilities;
    case "at": {
      let best = null;
      for (const meta of checked.nodeMap.values()) {
        if (query.offset >= meta.span.start && query.offset <= meta.span.end) {
          if (!best || meta.span.end - meta.span.start <= best.span.end - best.span.start) {
            best = meta;
          }
        }
      }
      if (!best) return null;
      return {
        nodeId: best.nodeId,
        kind: best.kind,
        span: best.span,
        type: typeToString(best.type),
        scope: best.scope
      };
    }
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

// src/host/console-capabilities.ts
var HEX_COLOR_RE2 = /^#[0-9a-fA-F]{6}$/;
function assertHexColor(val, label) {
  if (typeof val !== "string" || !HEX_COLOR_RE2.test(val)) {
    throw new Error(`${label}: invalid hex color '${String(val)}'`);
  }
  return val;
}
var CONSOLE_CAPABILITIES = [
  {
    name: "console.draw_circle",
    version: "1",
    effect: "graphics",
    description: "Draw a circle on the active console canvas",
    parameters: [
      { name: "cx", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "cy", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "r", type: TYPE_NUM, min: 0, max: 1e3 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" }
    ],
    result: "action"
  },
  {
    name: "console.draw_rect",
    version: "1",
    effect: "graphics",
    description: "Draw a rectangle on the active console canvas",
    parameters: [
      { name: "x", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "width", type: TYPE_NUM, min: 0, max: 1e3 },
      { name: "height", type: TYPE_NUM, min: 0, max: 1e3 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" }
    ],
    result: "action"
  },
  {
    name: "console.draw_line",
    version: "1",
    effect: "graphics",
    description: "Draw a line segment on the active console canvas",
    parameters: [
      { name: "x1", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y1", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "x2", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y2", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" }
    ],
    result: "action"
  },
  {
    name: "console.play_tone",
    version: "1",
    effect: "audio",
    description: "Schedule a bounded tone on the console audio engine",
    parameters: [
      { name: "hz", type: TYPE_NUM, min: 20, max: 16e3 },
      { name: "dur_n", type: TYPE_NUM, integer: true, min: 1, max: 1e3 },
      { name: "dur_d", type: TYPE_NUM, integer: true, min: 1, max: 1e3 },
      { name: "waveform", type: TYPE_TEXT, enum: ["sine", "triangle", "square", "sawtooth", "noise"] },
      { name: "gain", type: TYPE_NUM, min: 0, max: 1 }
    ],
    result: "action"
  },
  {
    name: "console.clear",
    version: "1",
    effect: "graphics",
    description: "Clear the console canvas",
    parameters: [],
    result: "action"
  }
];
var CONSOLE_MANIFEST = createManifest(CONSOLE_CAPABILITIES);
function createConsoleHost() {
  const shapes = [];
  const tones = [];
  const grants = {
    allowedCapabilities: new Set(CONSOLE_CAPABILITIES.map((c) => c.name)),
    allowedEffects: /* @__PURE__ */ new Set(["graphics", "audio"]),
    maxActions: 256,
    maxPayloadBytes: 65536
  };
  const executors = {
    "console.draw_circle": ([cx, cy, r, color]) => {
      shapes.push({ type: "circle", cx, cy, r, fill: assertHexColor(color, "color"), stroke: "none" });
      return "ok";
    },
    "console.draw_rect": ([x, y, width, height, color]) => {
      shapes.push({ type: "rect", x, y, width, height, fill: assertHexColor(color, "color"), stroke: "none" });
      return "ok";
    },
    "console.draw_line": ([x1, y1, x2, y2, color]) => {
      shapes.push({ type: "line", x1, y1, x2, y2, stroke: assertHexColor(color, "color"), strokeWidth: 2 });
      return "ok";
    },
    "console.play_tone": ([hz, durN, durD, waveform, gain]) => {
      tones.push({
        hz,
        durN,
        durD,
        waveform: String(waveform),
        gain
      });
      return "ok";
    },
    "console.clear": () => {
      shapes.length = 0;
      return "ok";
    }
  };
  return { manifest: CONSOLE_MANIFEST, grants, executors, shapes, tones };
}

// src/host/exhibit-capabilities.ts
var HEX_COLOR_RE3 = /^#[0-9a-fA-F]{6}$/;
function assertHexColor2(val, label) {
  if (typeof val !== "string" || !HEX_COLOR_RE3.test(val)) {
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
      const safeColor = assertHexColor2(color, "gfx.segment.color");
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
      const safeColor = assertHexColor2(color, "anim.keyframe.color");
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
    const MAX_SVG_SEGMENTS = 500;
    const MAX_SVG_BYTES = 65536;
    if (segments.length > MAX_SVG_SEGMENTS) {
      throw new Error(`SVG_ELEMENT_LIMIT: ${segments.length} segments exceeds max ${MAX_SVG_SEGMENTS}`);
    }
    const lines = segments.map((s) => {
      const safeColor = escapeXmlAttr(assertHexColor2(s.color, "gfx.segment.color"));
      return `  <line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" stroke="${safeColor}" stroke-width="${s.width.toFixed(2)}" stroke-linecap="round"/>`;
    });
    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-120 -120 240 240" width="360" height="360">`,
      `  <rect x="-120" y="-120" width="240" height="240" fill="#111318"/>`,
      ...lines,
      `</svg>`
    ].join("\n");
    if (new TextEncoder().encode(svg).byteLength > MAX_SVG_BYTES) {
      throw new Error(`SVG_BYTE_LIMIT: serialized SVG exceeds ${MAX_SVG_BYTES} bytes`);
    }
    return svg;
  };
  return { segments, tones, keyframes, executors, grants, manifest: EXHIBIT_MANIFEST, toSvg };
}

// src/host/reference-capabilities.ts
var TURTLE_CAPABILITIES = [
  {
    name: "turtle.forward",
    version: "1",
    effect: "graphics",
    description: "Move turtle forward by distance units",
    parameters: [{ name: "distance", type: TYPE_NUM, min: -1e3, max: 1e3 }],
    result: "action"
  },
  {
    name: "turtle.turn",
    version: "1",
    effect: "graphics",
    description: "Turn turtle clockwise by degrees",
    parameters: [{ name: "degrees", type: TYPE_NUM, min: -360, max: 360 }],
    result: "action"
  },
  {
    name: "turtle.pen",
    version: "1",
    effect: "graphics",
    description: "Set pen down (true) or up (false)",
    parameters: [{ name: "down", type: TYPE_BOOL }],
    result: "action"
  },
  {
    name: "turtle.move",
    version: "1",
    effect: "graphics",
    description: "Move turtle to coordinates without drawing",
    parameters: [
      { name: "x", type: TYPE_NUM, min: -1e3, max: 1e3 },
      { name: "y", type: TYPE_NUM, min: -1e3, max: 1e3 }
    ],
    result: "action"
  },
  {
    name: "turtle.color",
    version: "1",
    effect: "graphics",
    description: "Set ink color name",
    parameters: [{ name: "name", type: TYPE_TEXT, maxLength: 32, enum: ["ink", "blue", "grey", "rust"] }],
    result: "action"
  }
];
var MUSIC_CAPABILITIES = [
  {
    name: "music.note",
    version: "1",
    effect: "audio",
    description: "Schedule a MIDI note event",
    parameters: [
      { name: "pitch", type: TYPE_NUM, min: 0, max: 127, integer: true },
      { name: "start", type: TYPE_NUM, min: 0, max: 1e4 },
      { name: "duration", type: TYPE_NUM, min: 0.01, max: 64 },
      { name: "velocity", type: TYPE_NUM, min: 0, max: 1 }
    ],
    result: "action"
  },
  {
    name: "music.tempo",
    version: "1",
    effect: "audio",
    description: "Set playback tempo in BPM",
    parameters: [{ name: "bpm", type: TYPE_NUM, min: 20, max: 300 }],
    result: "action"
  }
];
var UI_CAPABILITIES = [
  {
    name: "ui.text",
    version: "1",
    effect: "ui",
    description: "Set text of a named UI slot",
    parameters: [
      { name: "slot", type: TYPE_TEXT, maxLength: 64 },
      { name: "value", type: TYPE_TEXT, maxLength: 512 }
    ],
    result: "action"
  },
  {
    name: "ui.badge",
    version: "1",
    effect: "ui",
    description: "Set badge label and tone",
    parameters: [
      { name: "slot", type: TYPE_TEXT, maxLength: 64 },
      { name: "label", type: TYPE_TEXT, maxLength: 64 },
      { name: "tone", type: TYPE_TEXT, enum: ["neutral", "ok", "warn"] }
    ],
    result: "action"
  },
  {
    name: "ui.enable",
    version: "1",
    effect: "ui",
    description: "Enable or disable a UI control",
    parameters: [
      { name: "control", type: TYPE_TEXT, maxLength: 64 },
      { name: "enabled", type: TYPE_BOOL }
    ],
    result: "action"
  }
];
var DATA_CAPABILITIES = [
  {
    name: "data.emit",
    version: "1",
    effect: "data",
    description: "Emit a labeled numeric/text summary record",
    parameters: [
      { name: "channel", type: TYPE_TEXT, maxLength: 64 },
      { name: "payload", type: typeRecord({ label: TYPE_TEXT, value: TYPE_NUM }) }
    ],
    result: "action"
  }
];
var ALL_REFERENCE_CAPABILITIES = [
  ...TURTLE_CAPABILITIES,
  ...MUSIC_CAPABILITIES,
  ...UI_CAPABILITIES,
  ...DATA_CAPABILITIES
];
var REFERENCE_MANIFEST = createManifest(ALL_REFERENCE_CAPABILITIES);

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
    } catch (err4) {
      const msg = err4 instanceof Error ? err4.message : String(err4);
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

// src/library/contract.ts
function makeSymbolId(moduleId, name) {
  return `${moduleId}#${name}`;
}
function computeModuleDigest(moduleId, version, entries) {
  const canonical = entries.slice().sort((a, b) => a.symbolId.localeCompare(b.symbolId)).map((e) => ({
    id: e.symbolId,
    kind: e.symbolKind,
    modKind: e.moduleKind,
    sig: e.signature,
    params: e.paramTypes?.map(typeToString) ?? null,
    ret: e.returnType ? typeToString(e.returnType) : null,
    auth: e.authority
  }));
  return `sha256:${sha256Hex(JSON.stringify({ moduleId, version, entries: canonical }))}`;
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
var MAX_ANGLE_MAG = 67108864;
function assertAngle(theta, label) {
  const f = assertFinite(theta, label);
  if (Math.abs(f) > MAX_ANGLE_MAG) {
    throw new DataBoundaryError("ANGLE_OUT_OF_DOMAIN", `${label}: |angle| (${Math.abs(f)}) exceeds 2^26 domain limit`);
  }
  return f;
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
        const degChecked = assertAngle(deg, "gfx.mat_rotate.deg");
        const rad = assertFinite(degChecked * Math.PI / 180, "gfx.mat_rotate.rad");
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
    },
    {
      name: "gfx.sd_circle",
      library: "std.gfx",
      version: "1",
      params: [{ name: "px", type: TYPE_NUM }, { name: "py", type: TYPE_NUM }, { name: "r", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "2D signed distance to circle of radius r >= 0 centered at origin",
      impl: ([pxRaw, pyRaw, rRaw]) => {
        const px = assertFinite(pxRaw, "gfx.sd_circle.px");
        const py = assertFinite(pyRaw, "gfx.sd_circle.py");
        const r = assertFinite(rRaw, "gfx.sd_circle.r");
        if (r < 0) throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.sd_circle requires r >= 0, got ${r}`);
        return assertFinite(Math.hypot(px, py) - r, "gfx.sd_circle");
      }
    },
    {
      name: "gfx.sd_box",
      library: "std.gfx",
      version: "1",
      params: [
        { name: "px", type: TYPE_NUM },
        { name: "py", type: TYPE_NUM },
        { name: "hx", type: TYPE_NUM },
        { name: "hy", type: TYPE_NUM }
      ],
      returnType: TYPE_NUM,
      summary: "2D signed distance to axis-aligned box with half-extents (hx, hy) >= 0",
      impl: ([pxRaw, pyRaw, hxRaw, hyRaw]) => {
        const px = assertFinite(pxRaw, "gfx.sd_box.px");
        const py = assertFinite(pyRaw, "gfx.sd_box.py");
        const hx = assertFinite(hxRaw, "gfx.sd_box.hx");
        const hy = assertFinite(hyRaw, "gfx.sd_box.hy");
        if (hx < 0 || hy < 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.sd_box requires hx >= 0 and hy >= 0, got (${hx}, ${hy})`);
        }
        const dx = Math.abs(px) - hx;
        const dy = Math.abs(py) - hy;
        return assertFinite(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0), "gfx.sd_box");
      }
    },
    {
      name: "gfx.smin",
      library: "std.gfx",
      version: "1",
      params: [{ name: "a", type: TYPE_NUM }, { name: "b", type: TYPE_NUM }, { name: "k", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Polynomial smooth minimum of two signed distances with smoothing k > 0",
      impl: ([aRaw, bRaw, kRaw]) => {
        const a = assertFinite(aRaw, "gfx.smin.a");
        const b = assertFinite(bRaw, "gfx.smin.b");
        const k = assertFinite(kRaw, "gfx.smin.k");
        if (k <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.smin requires k > 0, got ${k}`);
        const h = Math.min(Math.max(0.5 + 0.5 * (b - a) / k, 0), 1);
        return assertFinite(b * (1 - h) + a * h - k * h * (1 - h), "gfx.smin");
      }
    }
  ]
};

// src/stdlib/math.ts
var TYPE_PHASE_STATE = typeRecord({ x: TYPE_NUM, v: TYPE_NUM });
function assertFiniteNum(v, label) {
  if (!Number.isFinite(v)) {
    throw new DataBoundaryError("NON_FINITE_NUMBER", `${label} produced non-finite result`);
  }
  return v === 0 ? 0 : v;
}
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
    },
    {
      name: "math.step_symplectic_euler",
      library: "std.math",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "v", type: TYPE_NUM },
        { name: "a", type: TYPE_NUM },
        { name: "dt", type: TYPE_NUM }
      ],
      returnType: TYPE_PHASE_STATE,
      summary: "One symplectic Euler step: nv = v + a*dt, nx = x + nv*dt",
      impl: ([xRaw, vRaw, aRaw, dtRaw], ctx) => {
        const x = assertFiniteNum(xRaw, "math.step_symplectic_euler.x");
        const v = assertFiniteNum(vRaw, "math.step_symplectic_euler.v");
        const a = assertFiniteNum(aRaw, "math.step_symplectic_euler.a");
        const dt = assertFiniteNum(dtRaw, "math.step_symplectic_euler.dt");
        ctx.alloc(1);
        const nv = assertFiniteNum(v + a * dt, "math.step_symplectic_euler.nv");
        const nx = assertFiniteNum(x + nv * dt, "math.step_symplectic_euler.nx");
        return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { x: nx, v: nv }));
      }
    },
    {
      name: "math.step_verlet_harmonic",
      library: "std.math",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "v", type: TYPE_NUM },
        { name: "k", type: TYPE_NUM },
        { name: "dt", type: TYPE_NUM }
      ],
      returnType: TYPE_PHASE_STATE,
      summary: "One velocity-Verlet step for harmonic oscillator x'' = -k*x",
      impl: ([xRaw, vRaw, kRaw, dtRaw], ctx) => {
        const x = assertFiniteNum(xRaw, "math.step_verlet_harmonic.x");
        const v = assertFiniteNum(vRaw, "math.step_verlet_harmonic.v");
        const k = assertFiniteNum(kRaw, "math.step_verlet_harmonic.k");
        const dt = assertFiniteNum(dtRaw, "math.step_verlet_harmonic.dt");
        ctx.alloc(1);
        const a0 = assertFiniteNum(-k * x, "math.step_verlet_harmonic.a0");
        const nx = assertFiniteNum(x + v * dt + 0.5 * a0 * dt * dt, "math.step_verlet_harmonic.nx");
        const a1 = assertFiniteNum(-k * nx, "math.step_verlet_harmonic.a1");
        const nv = assertFiniteNum(v + 0.5 * (a0 + a1) * dt, "math.step_verlet_harmonic.nv");
        return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { x: nx, v: nv }));
      }
    }
  ]
};

// src/stdlib/music.ts
var JUST_5_LIMIT_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];
var JUST_5_LIMIT_NUMS = [
  [1, 1],
  [16, 15],
  [9, 8],
  [6, 5],
  [5, 4],
  [4, 3],
  [45, 32],
  [3, 2],
  [8, 5],
  [5, 3],
  [9, 5],
  [15, 8]
];
var TYPE_RAT2 = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
var TYPE_WRAP = typeRecord({ pc: TYPE_NUM, octave: TYPE_NUM });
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
    },
    {
      name: "music.wrap_step",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "octave_steps", type: TYPE_NUM }],
      returnType: TYPE_WRAP,
      summary: "Euclidean pitch-class and octave decomposition { pc, octave } for explicit octave_steps",
      impl: ([stepRaw, octRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const s = requireSafeInt(octRaw, "octave_steps");
        if (s <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "octave_steps must be positive");
        const octave = Math.floor(step / s);
        const pc = (step % s + s) % s;
        return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { pc: pc === 0 ? 0 : pc, octave: octave === 0 ? 0 : octave }));
      }
    },
    {
      name: "music.cents_of",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "tuning", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Pitch in cents relative to step 0 under explicit tuning",
      impl: ([stepRaw, tuningRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const tuning = tuningRaw;
        if (tuning === "12-edo") return step * 1200 / 12;
        if (tuning === "19-edo") return step * 1200 / 19;
        if (tuning === "31-edo") return step * 1200 / 31;
        if (tuning === "just-5limit") {
          const oct = Math.floor(step / 12);
          const idx = (step % 12 + 12) % 12;
          return 1200 * (oct + Math.log2(JUST_5_LIMIT_RATIOS[idx]));
        }
        throw new DataBoundaryError("UNSUPPORTED_TUNING", `Unsupported tuning '${tuning}'`);
      }
    },
    {
      name: "music.just_ratio",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }],
      returnType: TYPE_RAT2,
      summary: "Exact rational frequency ratio relative to step 0 in 5-limit just intonation",
      impl: ([stepRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const oct = Math.floor(step / 12);
        const idx = (step % 12 + 12) % 12;
        const [rn, rd] = JUST_5_LIMIT_NUMS[idx];
        if (oct >= 0) {
          if (oct > 40) throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Octave shift overflows safe integer");
          return makeRat(rn * 2 ** oct, rd);
        }
        if (-oct > 40) throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Octave shift overflows safe integer");
        return makeRat(rn, rd * 2 ** -oct);
      }
    },
    {
      name: "music.degree_of_step",
      library: "std.music",
      version: "1",
      params: [
        { name: "root_step", type: TYPE_NUM },
        { name: "intervals", type: typeList(TYPE_NUM) },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "step", type: TYPE_NUM }
      ],
      returnType: TYPE_NUM,
      summary: "Inverse of music.scale_degree_edo: find degree for step or throw NOT_IN_SCALE",
      impl: ([rootRaw, intervalsRaw, octRaw, stepRaw], ctx) => {
        const root = requireSafeInt(rootRaw, "root_step");
        const intervals = intervalsRaw;
        const s = requireSafeInt(octRaw, "octave_steps");
        const step = requireSafeInt(stepRaw, "step");
        if (s <= 0 || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.degree_of_step requires positive octave_steps and non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        const rel = step - root;
        const oct = Math.floor(rel / s);
        const pc = (rel % s + s) % s;
        const idx = intervals.indexOf(pc);
        if (idx === -1) {
          throw new DataBoundaryError("NOT_IN_SCALE", `Step ${step} (pc=${pc}) is not in scale`);
        }
        const deg = oct * intervals.length + idx;
        return deg === 0 ? 0 : deg;
      }
    },
    {
      name: "music.cents_of_edo",
      library: "std.music",
      version: "1",
      params: [{ name: "step", type: TYPE_NUM }, { name: "octave_steps", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Pitch in cents relative to step 0 in arbitrary N-EDO (octave_steps > 0)",
      impl: ([stepRaw, octRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const s = requireSafeInt(octRaw, "octave_steps");
        if (s <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "octave_steps must be positive");
        const c = step * 1200 / s;
        if (!Number.isFinite(c)) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", `music.cents_of_edo(${step}, ${s}) produced non-finite result`);
        }
        return c === 0 ? 0 : c;
      }
    },
    {
      name: "music.step_to_hz_edo",
      library: "std.music",
      version: "1",
      params: [
        { name: "step", type: TYPE_NUM },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "ref_hz", type: TYPE_NUM }
      ],
      returnType: TYPE_NUM,
      summary: "Convert integer step to Hz in arbitrary N-EDO relative to ref_hz at step 0",
      impl: ([stepRaw, octRaw, refRaw]) => {
        const step = requireSafeInt(stepRaw, "step");
        const s = requireSafeInt(octRaw, "octave_steps");
        const refHz = refRaw;
        if (s <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "octave_steps must be positive");
        if (!Number.isFinite(refHz) || refHz <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `ref_hz must be finite and positive, got ${refHz}`);
        }
        const hz = refHz * Math.pow(2, step / s);
        if (!Number.isFinite(hz) || hz <= 0) {
          throw new DataBoundaryError("NON_FINITE_NUMBER", `music.step_to_hz_edo(${step}, ${s}, ${refHz}) out of finite positive range`);
        }
        return hz;
      }
    },
    {
      name: "music.scale_chord",
      library: "std.music",
      version: "1",
      params: [
        { name: "root_step", type: TYPE_NUM },
        { name: "intervals", type: typeList(TYPE_NUM) },
        { name: "octave_steps", type: TYPE_NUM },
        { name: "degree", type: TYPE_NUM }
      ],
      returnType: typeList(TYPE_NUM),
      summary: "Build a diatonic triad (degrees +0, +2, +4) in arbitrary N-EDO",
      impl: ([rootRaw, intervalsRaw, octRaw, degRaw], ctx) => {
        const root = requireSafeInt(rootRaw, "root_step");
        const intervals = intervalsRaw;
        const octaveSteps = requireSafeInt(octRaw, "octave_steps");
        const deg = requireSafeInt(degRaw, "degree");
        if (octaveSteps <= 0 || intervals.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "music.scale_chord requires positive octave_steps and non-empty intervals");
        }
        ctx.burnFuel(Math.max(1, intervals.length));
        ctx.alloc(1);
        for (let i = 0; i < intervals.length; i++) requireSafeInt(intervals[i], `intervals[${i}]`);
        const n = intervals.length;
        const out = [0, 2, 4].map((offset) => {
          const d = deg + offset;
          const oct = Math.floor(d / n);
          const idx = (d % n + n) % n;
          return requireSafeInt(root + oct * octaveSteps + intervals[idx], "chord step");
        });
        return Object.freeze(out);
      }
    },
    {
      name: "music.voice_lead",
      library: "std.music",
      version: "1",
      params: [
        { name: "from_steps", type: typeList(TYPE_NUM) },
        { name: "to_steps", type: typeList(TYPE_NUM) }
      ],
      returnType: typeRecord({ cost: TYPE_NUM, steps: typeList(TYPE_NUM) }),
      summary: "Economical sorted L1 voice-leading assignment from from_steps to to_steps",
      impl: ([fromRaw, toRaw], ctx) => {
        const from = fromRaw.map((x) => requireSafeInt(x, "from_step"));
        const to = toRaw.map((x) => requireSafeInt(x, "to_step"));
        if (from.length !== to.length) {
          throw new DataBoundaryError("LENGTH_MISMATCH", `music.voice_lead requires equal voice counts (${from.length} != ${to.length})`);
        }
        ctx.burnFuel(Math.max(1, from.length * 2));
        ctx.alloc(2);
        const fromIdx = from.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
        const toSorted = to.slice().sort((a, b) => a - b);
        const assigned = new Array(from.length);
        let cost = 0;
        for (let k = 0; k < fromIdx.length; k++) {
          const src = fromIdx[k];
          const dst = toSorted[k];
          assigned[src.i] = dst;
          cost += Math.abs(dst - src.v);
        }
        return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), { cost, steps: Object.freeze(assigned) }));
      }
    }
  ]
};

// src/stdlib/pattern.ts
var TYPE_RAT3 = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
var TYPE_EVENT_VAL = typeRecord({ kind: TYPE_TEXT, step: TYPE_NUM, value: TYPE_NUM });
var TYPE_SEGMENT = typeRecord({ value: TYPE_EVENT_VAL, duration: TYPE_RAT3 });
var TYPE_TIMED_EVENT = typeRecord({ onset: TYPE_RAT3, duration: TYPE_RAT3, value: TYPE_EVENT_VAL });
var TYPE_TRACK = typeRecord({
  name: TYPE_TEXT,
  instrument: TYPE_TEXT,
  tuning: TYPE_TEXT,
  events: typeList(TYPE_TIMED_EVENT)
});
var TYPE_SCORE = typeRecord({
  kind: TYPE_TEXT,
  tempo: TYPE_NUM,
  tuning: TYPE_TEXT,
  tracks: typeList(TYPE_TRACK)
});
var ALLOWED_INSTRUMENTS = /* @__PURE__ */ new Set(["sine", "triangle", "square", "sawtooth", "noise"]);
function requireSafeInt2(v, label) {
  if (!Number.isSafeInteger(v)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a safe integer, got ${v}`);
  }
  return v === 0 ? 0 : v;
}
function freezeRec(obj) {
  return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), obj));
}
function mkEventVal(kind, step, value) {
  if (kind !== "note" && kind !== "rest") {
    throw new DataBoundaryError("INVALID_ARGUMENT", `EventVal kind must be 'note' or 'rest', got '${kind}'`);
  }
  if (!Number.isFinite(value)) {
    throw new DataBoundaryError("NON_FINITE_NUMBER", "EventVal value must be finite");
  }
  return freezeRec({ kind, step: requireSafeInt2(step, "step"), value: value === 0 ? 0 : value });
}
function mkSegment(valRaw, durRaw, onStep) {
  const v = valRaw;
  const val = mkEventVal(v.kind, v.step, v.value);
  const dur = assertPositiveRat(durRaw, onStep);
  return freezeRec({ value: val, duration: freezeRec({ n: dur.n, d: dur.d }) });
}
function mkTimedEvent(onset, duration, val) {
  return freezeRec({
    onset: freezeRec({ n: onset.n, d: onset.d }),
    duration: freezeRec({ n: duration.n, d: duration.d }),
    value: val
  });
}
var STD_PATTERN = {
  id: "std.pattern",
  version: "1",
  functions: [
    {
      name: "pattern.note",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "step", type: TYPE_NUM },
        { name: "value", type: TYPE_NUM },
        { name: "duration", type: TYPE_RAT3 }
      ],
      returnType: TYPE_SEGMENT,
      summary: "Construct a note segment { value: { kind: 'note', step, value }, duration }",
      impl: ([stepRaw, valRaw, durRaw], ctx) => {
        ctx.alloc(2);
        return mkSegment(mkEventVal("note", stepRaw, valRaw), durRaw, () => ctx.burnFuel(1));
      }
    },
    {
      name: "pattern.rest",
      library: "std.pattern",
      version: "1",
      params: [{ name: "duration", type: TYPE_RAT3 }],
      returnType: TYPE_SEGMENT,
      summary: "Construct an explicit rest segment { value: { kind: 'rest', step: 0, value: 0 }, duration }",
      impl: ([durRaw], ctx) => {
        ctx.alloc(2);
        return mkSegment(mkEventVal("rest", 0, 0), durRaw, () => ctx.burnFuel(1));
      }
    },
    {
      name: "pattern.total_duration",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }],
      returnType: TYPE_RAT3,
      summary: "Exact rational sum of all segment durations in pat",
      impl: ([patRaw], ctx) => {
        const pat = patRaw;
        let total = { n: 0, d: 1 };
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          const dur = assertPositiveRat(pat[i].duration, () => ctx.burnFuel(1));
          total = addRat(total, dur, () => ctx.burnFuel(1));
        }
        ctx.alloc(1);
        return freezeRec({ n: total.n, d: total.d });
      }
    },
    {
      name: "pattern.onsets",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "pickup", type: TYPE_RAT3 }],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Derive exact rational prefix-sum onset trace starting at pickup (may be negative)",
      impl: ([patRaw, pickupRaw], ctx) => {
        const pat = patRaw;
        let cur = assertCanonicalRat(pickupRaw, () => ctx.burnFuel(1));
        const out = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i];
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const val = mkEventVal(seg.value.kind, seg.value.step, seg.value.value);
          out.push(mkTimedEvent(cur, dur, val));
          cur = addRat(cur, dur, () => ctx.burnFuel(1));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.rotate",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "k", type: TYPE_NUM }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Rotate pattern left by k (preserving each segment's value and duration)",
      impl: ([patRaw, kRaw], ctx) => {
        const pat = patRaw;
        const k = requireSafeInt2(kRaw, "k");
        if (pat.length === 0) return Object.freeze([]);
        const shift = (k % pat.length + pat.length) % pat.length;
        const out = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(1);
          out.push(pat[(i + shift) % pat.length]);
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.reverse",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Retrograde pattern (preserving each segment's value and duration)",
      impl: ([patRaw], ctx) => {
        const pat = patRaw;
        const out = [];
        for (let i = pat.length - 1; i >= 0; i--) {
          ctx.burnFuel(1);
          ctx.alloc(1);
          out.push(pat[i]);
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.transpose",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "shift", type: TYPE_NUM }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Transpose note steps by shift, leaving rests unchanged",
      impl: ([patRaw, shiftRaw], ctx) => {
        const pat = patRaw;
        const shift = requireSafeInt2(shiftRaw, "shift");
        const out = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i];
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const v = seg.value;
          const nextVal = v.kind === "note" ? mkEventVal("note", requireSafeInt2(v.step + shift, "step"), v.value) : mkEventVal("rest", 0, 0);
          out.push(freezeRec({ value: nextVal, duration: freezeRec({ n: dur.n, d: dur.d }) }));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.invert",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "axis", type: TYPE_NUM }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Invert note steps around axis (2 * axis - step), leaving rests unchanged",
      impl: ([patRaw, axisRaw], ctx) => {
        const pat = patRaw;
        const axis = requireSafeInt2(axisRaw, "axis");
        const out = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i];
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const v = seg.value;
          const nextVal = v.kind === "note" ? mkEventVal("note", requireSafeInt2(2 * axis - v.step, "step"), v.value) : mkEventVal("rest", 0, 0);
          out.push(freezeRec({ value: nextVal, duration: freezeRec({ n: dur.n, d: dur.d }) }));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.euclid",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "hits", type: TYPE_NUM },
        { name: "steps", type: TYPE_NUM },
        { name: "total", type: TYPE_RAT3 },
        { name: "pitches", type: typeList(TYPE_NUM) }
      ],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Euclidean rhythm pattern of segments over total duration (hits == pitches.length; hits == 0 => all rests)",
      impl: ([hitsRaw, stepsRaw, totalRaw, pitchesRaw], ctx) => {
        const hits = requireSafeInt2(hitsRaw, "hits");
        const steps = requireSafeInt2(stepsRaw, "steps");
        const total = assertPositiveRat(totalRaw, () => ctx.burnFuel(1));
        const pitches = pitchesRaw;
        if (steps <= 0 || steps > ctx.limits.maxListLength) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.euclid steps must be in [1, ${ctx.limits.maxListLength}], got ${steps}`);
        }
        if (hits < 0 || hits > steps) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.euclid requires 0 <= hits <= steps (${hits} vs ${steps})`);
        }
        if (pitches.length !== hits) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.euclid requires pitches.length (${pitches.length}) == hits (${hits})`);
        }
        const stepDur = mulRat(total, makeRat(1, steps, () => ctx.burnFuel(1)), () => ctx.burnFuel(1));
        const out = [];
        let pitchIdx = 0;
        for (let i = 0; i < steps; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const b0 = Math.floor(i * hits / steps);
          const b1 = Math.floor((i + 1) * hits / steps);
          const isHit = hits > 0 && b1 > b0;
          const val = isHit ? mkEventVal("note", requireSafeInt2(pitches[pitchIdx++], "pitch"), 1) : mkEventVal("rest", 0, 0);
          out.push(freezeRec({ value: val, duration: freezeRec({ n: stepDur.n, d: stepDur.d }) }));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.query_window",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "events", type: typeList(TYPE_TIMED_EVENT) },
        { name: "start", type: TYPE_RAT3 },
        { name: "end", type: TYPE_RAT3 }
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Query events overlapping half-open window [start, end), clipping to window bounds",
      impl: ([eventsRaw, startRaw, endRaw], ctx) => {
        const events = eventsRaw;
        const wStart = assertCanonicalRat(startRaw, () => ctx.burnFuel(1));
        const wEnd = assertCanonicalRat(endRaw, () => ctx.burnFuel(1));
        if (cmpRat(wStart, wEnd) >= 0) return Object.freeze([]);
        const out = [];
        for (let i = 0; i < events.length; i++) {
          ctx.burnFuel(1);
          const ev = events[i];
          const onset = assertCanonicalRat(ev.onset, () => ctx.burnFuel(1));
          const dur = assertPositiveRat(ev.duration, () => ctx.burnFuel(1));
          const evEnd = addRat(onset, dur, () => ctx.burnFuel(1));
          if (cmpRat(evEnd, wStart) <= 0 || cmpRat(onset, wEnd) >= 0) continue;
          const clippedStart = cmpRat(onset, wStart) >= 0 ? onset : wStart;
          const clippedEnd = cmpRat(evEnd, wEnd) <= 0 ? evEnd : wEnd;
          const clippedDur = subRat(clippedEnd, clippedStart, () => ctx.burnFuel(1));
          if (clippedDur.n <= 0) continue;
          ctx.alloc(2);
          out.push(mkTimedEvent(clippedStart, clippedDur, mkEventVal(ev.value.kind, ev.value.step, ev.value.value)));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.stack",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "a", type: typeList(TYPE_TIMED_EVENT) },
        { name: "b", type: typeList(TYPE_TIMED_EVENT) }
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Merge two timed event traces sorted by exact rational onset",
      impl: ([aRaw, bRaw], ctx) => {
        const a = aRaw;
        const b = bRaw;
        if (a.length + b.length > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", `pattern.stack output (${a.length + b.length}) exceeds maxListLength`);
        }
        const merged = [...a, ...b].map((ev) => {
          ctx.burnFuel(1);
          ctx.alloc(1);
          const onset = assertCanonicalRat(ev.onset, () => ctx.burnFuel(1));
          const dur = assertPositiveRat(ev.duration, () => ctx.burnFuel(1));
          return mkTimedEvent(onset, dur, mkEventVal(ev.value.kind, ev.value.step, ev.value.value));
        });
        merged.sort((x, y) => {
          ctx.burnFuel(1);
          return cmpRat(x.onset, y.onset);
        });
        return Object.freeze(merged);
      }
    },
    {
      name: "pattern.with_pitches",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "pat", type: typeList(TYPE_SEGMENT) },
        { name: "pitches", type: typeList(TYPE_NUM) }
      ],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Replace note steps in order with pitches, leaving rests and durations unchanged",
      impl: ([patRaw, pitchesRaw], ctx) => {
        const pat = patRaw;
        const pitches = pitchesRaw;
        let pIdx = 0;
        const out = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i];
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const v = seg.value;
          if (v.kind === "note") {
            if (pIdx >= pitches.length) {
              throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.with_pitches: expected more pitches than ${pitches.length}`);
            }
            const nextStep = requireSafeInt2(pitches[pIdx++], "pitch");
            out.push(freezeRec({ value: mkEventVal("note", nextStep, v.value), duration: freezeRec({ n: dur.n, d: dur.d }) }));
          } else {
            out.push(freezeRec({ value: mkEventVal("rest", 0, 0), duration: freezeRec({ n: dur.n, d: dur.d }) }));
          }
        }
        if (pIdx !== pitches.length) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.with_pitches: expected ${pIdx} pitches for note segments, got ${pitches.length}`);
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.scale_time",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "pat", type: typeList(TYPE_SEGMENT) },
        { name: "factor", type: TYPE_RAT3 }
      ],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Scale every segment duration by strictly positive rational factor (augmentation/diminution)",
      impl: ([patRaw, factorRaw], ctx) => {
        const pat = patRaw;
        const factor = assertPositiveRat(factorRaw, () => ctx.burnFuel(1));
        const out = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i];
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const scaled = mulRat(dur, factor, () => ctx.burnFuel(1));
          const val = mkEventVal(seg.value.kind, seg.value.step, seg.value.value);
          out.push(freezeRec({ value: val, duration: freezeRec({ n: scaled.n, d: scaled.d }) }));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.canon",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "events", type: typeList(TYPE_TIMED_EVENT) },
        { name: "shift", type: TYPE_NUM },
        { name: "delay", type: TYPE_RAT3 }
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Merge events with a transposed (+shift) and delayed (+delay) canonical voice sorted by onset",
      impl: ([eventsRaw, shiftRaw, delayRaw], ctx) => {
        const events = eventsRaw;
        const shift = requireSafeInt2(shiftRaw, "shift");
        const delay = assertCanonicalRat(delayRaw, () => ctx.burnFuel(1));
        if (events.length * 2 > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", `pattern.canon output (${events.length * 2}) exceeds maxListLength`);
        }
        const merged = [];
        for (let i = 0; i < events.length; i++) {
          ctx.burnFuel(2);
          ctx.alloc(4);
          const ev = events[i];
          const onset = assertCanonicalRat(ev.onset, () => ctx.burnFuel(1));
          const dur = assertPositiveRat(ev.duration, () => ctx.burnFuel(1));
          const val = mkEventVal(ev.value.kind, ev.value.step, ev.value.value);
          merged.push(mkTimedEvent(onset, dur, val));
          const shiftedOnset = addRat(onset, delay, () => ctx.burnFuel(1));
          const shiftedVal = val.kind === "note" ? mkEventVal("note", requireSafeInt2(val.step + shift, "step"), val.value) : mkEventVal("rest", 0, 0);
          merged.push(mkTimedEvent(shiftedOnset, dur, shiftedVal));
        }
        merged.sort((x, y) => {
          ctx.burnFuel(1);
          return cmpRat(x.onset, y.onset);
        });
        return Object.freeze(merged);
      }
    },
    {
      name: "pattern.chord",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "steps", type: typeList(TYPE_NUM) },
        { name: "duration", type: TYPE_RAT3 },
        { name: "velocity", type: TYPE_NUM }
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Construct simultaneous chord TimedEvents at onset 0/1",
      impl: ([stepsRaw, durRaw, velRaw], ctx) => {
        const steps = stepsRaw;
        const dur = assertPositiveRat(durRaw, () => ctx.burnFuel(1));
        const vel = velRaw;
        if (!Number.isFinite(vel) || vel < 0 || vel > 1) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.chord velocity must be in [0, 1], got ${vel}`);
        }
        if (steps.length > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", "pattern.chord exceeds maxListLength");
        }
        const onset0 = { n: 0, d: 1 };
        const out = [];
        for (let i = 0; i < steps.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          out.push(mkTimedEvent(onset0, dur, mkEventVal("note", requireSafeInt2(steps[i], "step"), vel)));
        }
        return Object.freeze(out);
      }
    },
    {
      name: "pattern.track",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "name", type: TYPE_TEXT },
        { name: "instrument", type: TYPE_TEXT },
        { name: "tuning", type: TYPE_TEXT },
        { name: "events", type: typeList(TYPE_TIMED_EVENT) }
      ],
      returnType: TYPE_TRACK,
      summary: "Tag a TimedEvent trace with track name, waveform ('sine'|'triangle'|'square'|'sawtooth'|'noise'), and explicit tuning",
      impl: ([nameRaw, instRaw, tuningRaw, eventsRaw], ctx) => {
        const name = nameRaw;
        const instrument = instRaw;
        const tuning = tuningRaw;
        if (!ALLOWED_INSTRUMENTS.has(instrument)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `Unsupported instrument '${instrument}'; expected sine|triangle|square|sawtooth|noise`);
        }
        if (tuning.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "pattern.track requires explicit non-empty tuning");
        }
        const events = eventsRaw;
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, events.length));
        return freezeRec({ name, instrument, tuning, events });
      }
    },
    {
      name: "pattern.arrange",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "tempo_bpm", type: TYPE_NUM },
        { name: "tracks", type: typeList(TYPE_TRACK) }
      ],
      returnType: TYPE_SCORE,
      summary: "Combine 1..4 tracks into a tagged musical_pattern score at explicit tempo_bpm",
      impl: ([tempoRaw, tracksRaw], ctx) => {
        const tempo = tempoRaw;
        if (!Number.isFinite(tempo) || tempo <= 0 || tempo > 600) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.arrange tempo_bpm must be in (0, 600], got ${tempo}`);
        }
        const tracks = tracksRaw;
        if (tracks.length === 0 || tracks.length > 4) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.arrange requires 1..4 tracks, got ${tracks.length}`);
        }
        let total = 0;
        for (const tr of tracks) {
          total += tr.events.length;
          if (total > 512) {
            throw new DataBoundaryError("LIST_TOO_LONG", "pattern.arrange total events across tracks exceeds 512");
          }
        }
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, tracks.length));
        return freezeRec({
          kind: "musical_pattern",
          tempo,
          tuning: tracks[0].tuning,
          tracks
        });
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

// src/stdlib/scene.ts
var HEX_COLOR_RE4 = /^#[0-9a-fA-F]{6}$/;
var MAX_SCENE_ELEMENTS = 500;
var MAX_POINTS = 256;
var MAX_TEXT = 64;
var TYPE_PT2 = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
var TYPE_SCENE_EL = typeRecord({
  shape: TYPE_TEXT,
  x: TYPE_NUM,
  y: TYPE_NUM,
  x1: TYPE_NUM,
  y1: TYPE_NUM,
  x2: TYPE_NUM,
  y2: TYPE_NUM,
  cx: TYPE_NUM,
  cy: TYPE_NUM,
  r: TYPE_NUM,
  width: TYPE_NUM,
  height: TYPE_NUM,
  strokeWidth: TYPE_NUM,
  size: TYPE_NUM,
  opacity: TYPE_NUM,
  fill: TYPE_TEXT,
  stroke: TYPE_TEXT,
  content: TYPE_TEXT,
  transform: TYPE_TEXT,
  points: typeList(TYPE_PT2)
});
var TYPE_SCENE = typeRecord({
  kind: TYPE_TEXT,
  background: TYPE_TEXT,
  elements: typeList(TYPE_SCENE_EL)
});
function freezeRec2(obj) {
  return Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), obj));
}
function assertFinite2(v, label) {
  if (!Number.isFinite(v) || Math.abs(v) > 1e5) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be finite within [-100000, 100000], got ${v}`);
  }
  return v === 0 ? 0 : v;
}
function assertColor(c, label) {
  if (c === "none" || HEX_COLOR_RE4.test(c)) return c;
  throw new DataBoundaryError("INVALID_HEX_COLOR", `${label} must be #rrggbb or 'none', got '${c}'`);
}
function mkBaseEl(fields) {
  return freezeRec2({
    shape: "circle",
    x: 0,
    y: 0,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    cx: 0,
    cy: 0,
    r: 0,
    width: 0,
    height: 0,
    strokeWidth: 1.5,
    size: 14,
    opacity: 1,
    fill: "none",
    stroke: "none",
    content: "",
    transform: "",
    points: Object.freeze([]),
    ...fields
  });
}
function checkPoints(ptsRaw, label) {
  if (ptsRaw.length < 2 || ptsRaw.length > MAX_POINTS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} requires 2..${MAX_POINTS} points, got ${ptsRaw.length}`);
  }
  return Object.freeze(
    ptsRaw.map((p) => freezeRec2({ x: assertFinite2(p.x, `${label}.x`), y: assertFinite2(p.y, `${label}.y`) }))
  );
}
var STD_SCENE = {
  id: "std.scene",
  version: "1",
  functions: [
    {
      name: "scene.empty",
      library: "std.scene",
      version: "1",
      params: [{ name: "background", type: TYPE_TEXT }],
      returnType: TYPE_SCENE,
      summary: "Create an empty tagged scene with #rrggbb background",
      impl: ([bg], ctx) => {
        ctx.alloc(1);
        const background = assertColor(bg, "background");
        if (background === "none") {
          throw new DataBoundaryError("INVALID_HEX_COLOR", "Scene background must be #rrggbb");
        }
        return freezeRec2({ kind: "scene", background, elements: Object.freeze([]) });
      }
    },
    {
      name: "scene.circle",
      library: "std.scene",
      version: "1",
      params: [
        { name: "cx", type: TYPE_NUM },
        { name: "cy", type: TYPE_NUM },
        { name: "r", type: TYPE_NUM },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a circle element",
      impl: ([cx, cy, r, fill, stroke], ctx) => {
        ctx.alloc(1);
        const rv = assertFinite2(r, "r");
        if (rv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Circle radius must be >= 0");
        return mkBaseEl({
          shape: "circle",
          cx: assertFinite2(cx, "cx"),
          cy: assertFinite2(cy, "cy"),
          r: rv,
          fill: assertColor(fill, "fill"),
          stroke: assertColor(stroke, "stroke")
        });
      }
    },
    {
      name: "scene.rect",
      library: "std.scene",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "y", type: TYPE_NUM },
        { name: "width", type: TYPE_NUM },
        { name: "height", type: TYPE_NUM },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a rectangle element",
      impl: ([x, y, w, h, fill, stroke], ctx) => {
        ctx.alloc(1);
        const wv = assertFinite2(w, "width");
        const hv = assertFinite2(h, "height");
        if (wv < 0 || hv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Rectangle width and height must be >= 0");
        return mkBaseEl({
          shape: "rect",
          x: assertFinite2(x, "x"),
          y: assertFinite2(y, "y"),
          width: wv,
          height: hv,
          fill: assertColor(fill, "fill"),
          stroke: assertColor(stroke, "stroke")
        });
      }
    },
    {
      name: "scene.line",
      library: "std.scene",
      version: "1",
      params: [
        { name: "x1", type: TYPE_NUM },
        { name: "y1", type: TYPE_NUM },
        { name: "x2", type: TYPE_NUM },
        { name: "y2", type: TYPE_NUM },
        { name: "stroke", type: TYPE_TEXT },
        { name: "stroke_width", type: TYPE_NUM }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a line segment element",
      impl: ([x1, y1, x2, y2, stroke, sw], ctx) => {
        ctx.alloc(1);
        const swv = assertFinite2(sw, "stroke_width");
        if (swv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "stroke_width must be >= 0");
        return mkBaseEl({
          shape: "line",
          x1: assertFinite2(x1, "x1"),
          y1: assertFinite2(y1, "y1"),
          x2: assertFinite2(x2, "x2"),
          y2: assertFinite2(y2, "y2"),
          stroke: assertColor(stroke, "stroke"),
          strokeWidth: swv
        });
      }
    },
    {
      name: "scene.polygon",
      library: "std.scene",
      version: "1",
      params: [
        { name: "points", type: typeList(TYPE_PT2) },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a closed polygon element from points",
      impl: ([pts, fill, stroke], ctx) => {
        ctx.alloc(1);
        const checkedPts = checkPoints(pts, "polygon.points");
        ctx.burnFuel(checkedPts.length);
        return mkBaseEl({
          shape: "polygon",
          points: checkedPts,
          fill: assertColor(fill, "fill"),
          stroke: assertColor(stroke, "stroke")
        });
      }
    },
    {
      name: "scene.polyline",
      library: "std.scene",
      version: "1",
      params: [
        { name: "points", type: typeList(TYPE_PT2) },
        { name: "stroke", type: TYPE_TEXT },
        { name: "stroke_width", type: TYPE_NUM }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct an open polyline element from points",
      impl: ([pts, stroke, sw], ctx) => {
        ctx.alloc(1);
        const checkedPts = checkPoints(pts, "polyline.points");
        ctx.burnFuel(checkedPts.length);
        const swv = assertFinite2(sw, "stroke_width");
        if (swv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "stroke_width must be >= 0");
        return mkBaseEl({
          shape: "polyline",
          points: checkedPts,
          stroke: assertColor(stroke, "stroke"),
          strokeWidth: swv
        });
      }
    },
    {
      name: "scene.text",
      library: "std.scene",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "y", type: TYPE_NUM },
        { name: "content", type: TYPE_TEXT },
        { name: "fill", type: TYPE_TEXT },
        { name: "size", type: TYPE_NUM }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a bounded text element (max 64 chars)",
      impl: ([x, y, content, fill, size], ctx) => {
        ctx.alloc(1);
        const txt = content;
        if (txt.length > MAX_TEXT) {
          throw new DataBoundaryError("STRING_TOO_LONG", `scene.text content exceeds ${MAX_TEXT} chars`);
        }
        const sz = assertFinite2(size, "size");
        if (sz <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Text size must be > 0");
        return mkBaseEl({
          shape: "text",
          x: assertFinite2(x, "x"),
          y: assertFinite2(y, "y"),
          content: txt,
          fill: assertColor(fill, "fill"),
          size: sz
        });
      }
    },
    {
      name: "scene.style",
      library: "std.scene",
      version: "1",
      params: [
        { name: "el", type: TYPE_SCENE_EL },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT },
        { name: "opacity", type: TYPE_NUM },
        { name: "stroke_width", type: TYPE_NUM }
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Return element with updated fill, stroke, opacity [0..1], and strokeWidth",
      impl: ([elRaw, fill, stroke, opacity, sw], ctx) => {
        ctx.alloc(1);
        const el = elRaw;
        const op = assertFinite2(opacity, "opacity");
        if (op < 0 || op > 1) throw new DataBoundaryError("INVALID_ARGUMENT", "opacity must be in [0, 1]");
        const swv = assertFinite2(sw, "stroke_width");
        if (swv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "stroke_width must be >= 0");
        return freezeRec2({
          ...el,
          fill: assertColor(fill, "fill"),
          stroke: assertColor(stroke, "stroke"),
          opacity: op,
          strokeWidth: swv
        });
      }
    },
    {
      name: "scene.translate",
      library: "std.scene",
      version: "1",
      params: [{ name: "el", type: TYPE_SCENE_EL }, { name: "dx", type: TYPE_NUM }, { name: "dy", type: TYPE_NUM }],
      returnType: TYPE_SCENE_EL,
      summary: "Append translate(dx, dy) transform to element",
      impl: ([elRaw, dx, dy], ctx) => {
        ctx.alloc(1);
        const el = elRaw;
        const t = `translate(${assertFinite2(dx, "dx").toFixed(2)}, ${assertFinite2(dy, "dy").toFixed(2)})`;
        const prev = typeof el.transform === "string" && el.transform ? `${el.transform} ` : "";
        return freezeRec2({ ...el, transform: `${prev}${t}` });
      }
    },
    {
      name: "scene.rotate",
      library: "std.scene",
      version: "1",
      params: [{ name: "el", type: TYPE_SCENE_EL }, { name: "deg", type: TYPE_NUM }],
      returnType: TYPE_SCENE_EL,
      summary: "Append rotate(deg) transform to element",
      impl: ([elRaw, deg], ctx) => {
        ctx.alloc(1);
        const el = elRaw;
        const t = `rotate(${assertFinite2(deg, "deg").toFixed(2)})`;
        const prev = typeof el.transform === "string" && el.transform ? `${el.transform} ` : "";
        return freezeRec2({ ...el, transform: `${prev}${t}` });
      }
    },
    {
      name: "scene.scale",
      library: "std.scene",
      version: "1",
      params: [{ name: "el", type: TYPE_SCENE_EL }, { name: "sx", type: TYPE_NUM }, { name: "sy", type: TYPE_NUM }],
      returnType: TYPE_SCENE_EL,
      summary: "Append scale(sx, sy) transform to element",
      impl: ([elRaw, sx, sy], ctx) => {
        ctx.alloc(1);
        const el = elRaw;
        const t = `scale(${assertFinite2(sx, "sx").toFixed(2)}, ${assertFinite2(sy, "sy").toFixed(2)})`;
        const prev = typeof el.transform === "string" && el.transform ? `${el.transform} ` : "";
        return freezeRec2({ ...el, transform: `${prev}${t}` });
      }
    },
    {
      name: "scene.add",
      library: "std.scene",
      version: "1",
      params: [{ name: "sc", type: TYPE_SCENE }, { name: "el", type: TYPE_SCENE_EL }],
      returnType: TYPE_SCENE,
      summary: "Append element to scene (bounded to max 500 elements)",
      impl: ([scRaw, elRaw], ctx) => {
        const sc = scRaw;
        if (sc.elements.length >= MAX_SCENE_ELEMENTS) {
          throw new DataBoundaryError("SCENE_ELEMENT_LIMIT", `Scene exceeds ${MAX_SCENE_ELEMENTS} elements`);
        }
        ctx.alloc(1);
        ctx.burnFuel(1);
        return freezeRec2({
          kind: "scene",
          background: assertColor(sc.background, "background"),
          elements: Object.freeze([...sc.elements, elRaw])
        });
      }
    },
    {
      name: "scene.replace",
      library: "std.scene",
      version: "1",
      params: [{ name: "sc", type: TYPE_SCENE }, { name: "index", type: TYPE_NUM }, { name: "el", type: TYPE_SCENE_EL }],
      returnType: TYPE_SCENE,
      summary: "Replace element at integer index in scene",
      impl: ([scRaw, idxRaw, elRaw], ctx) => {
        const sc = scRaw;
        const idx = idxRaw;
        if (!Number.isSafeInteger(idx) || idx < 0 || idx >= sc.elements.length) {
          throw new DataBoundaryError("INDEX_OUT_OF_BOUNDS", `scene.replace index ${idx} out of bounds [0, ${sc.elements.length})`);
        }
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, sc.elements.length));
        const next = sc.elements.slice();
        next[idx] = elRaw;
        return freezeRec2({
          kind: "scene",
          background: assertColor(sc.background, "background"),
          elements: Object.freeze(next)
        });
      }
    },
    {
      name: "scene.clear",
      library: "std.scene",
      version: "1",
      params: [{ name: "sc", type: TYPE_SCENE }],
      returnType: TYPE_SCENE,
      summary: "Remove all elements from scene while preserving background",
      impl: ([scRaw], ctx) => {
        ctx.alloc(1);
        const sc = scRaw;
        return freezeRec2({
          kind: "scene",
          background: assertColor(sc.background, "background"),
          elements: Object.freeze([])
        });
      }
    },
    {
      name: "scene.compose",
      library: "std.scene",
      version: "1",
      params: [{ name: "base", type: TYPE_SCENE }, { name: "overlay", type: TYPE_SCENE }],
      returnType: TYPE_SCENE,
      summary: "Compose two scenes by appending overlay elements onto base",
      impl: ([aRaw, bRaw], ctx) => {
        const a = aRaw;
        const b = bRaw;
        const total = a.elements.length + b.elements.length;
        if (total > MAX_SCENE_ELEMENTS) {
          throw new DataBoundaryError("SCENE_ELEMENT_LIMIT", `Composed scene (${total}) exceeds ${MAX_SCENE_ELEMENTS} elements`);
        }
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, total));
        return freezeRec2({
          kind: "scene",
          background: assertColor(a.background, "background"),
          elements: Object.freeze([...a.elements, ...b.elements])
        });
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
var TYPE_RAT4 = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
var STD_TIME = {
  id: "std.time",
  version: "1",
  functions: [
    {
      name: "time.rat",
      library: "std.time",
      version: "1",
      params: [{ name: "n", type: TYPE_NUM }, { name: "d", type: TYPE_NUM }],
      returnType: TYPE_RAT4,
      summary: "Construct normalized exact rational { n, d } with d > 0",
      impl: ([n, d], ctx) => makeRat(n, d, () => ctx.burnFuel(1), "DIVISION_BY_ZERO")
    },
    {
      name: "time.add",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT4 }, { name: "b", type: TYPE_RAT4 }],
      returnType: TYPE_RAT4,
      summary: "Exact rational addition",
      impl: ([aRaw, bRaw], ctx) => addRat(assertCanonicalRat(aRaw), assertCanonicalRat(bRaw), () => ctx.burnFuel(1))
    },
    {
      name: "time.sub",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT4 }, { name: "b", type: TYPE_RAT4 }],
      returnType: TYPE_RAT4,
      summary: "Exact rational subtraction",
      impl: ([aRaw, bRaw], ctx) => subRat(assertCanonicalRat(aRaw), assertCanonicalRat(bRaw), () => ctx.burnFuel(1))
    },
    {
      name: "time.mul",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT4 }, { name: "b", type: TYPE_RAT4 }],
      returnType: TYPE_RAT4,
      summary: "Exact rational multiplication",
      impl: ([aRaw, bRaw], ctx) => mulRat(assertCanonicalRat(aRaw), assertCanonicalRat(bRaw), () => ctx.burnFuel(1))
    },
    {
      name: "time.cmp",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT4 }, { name: "b", type: TYPE_RAT4 }],
      returnType: TYPE_NUM,
      summary: "Compare rationals: -1, 0, or 1",
      impl: ([aRaw, bRaw], ctx) => cmpRat(assertCanonicalRat(aRaw, () => ctx.burnFuel(1)), assertCanonicalRat(bRaw, () => ctx.burnFuel(1)))
    },
    {
      name: "time.eq",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT4 }, { name: "b", type: TYPE_RAT4 }],
      returnType: TYPE_BOOL,
      summary: "Exact rational equality",
      impl: ([aRaw, bRaw], ctx) => eqRat(assertCanonicalRat(aRaw, () => ctx.burnFuel(1)), assertCanonicalRat(bRaw, () => ctx.burnFuel(1)))
    },
    {
      name: "time.to_ticks",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT4 }, { name: "ppq", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Convert rational beat time to exact integer ticks at PPQ; rejects inexact conversion",
      impl: ([tRaw, ppqRaw], ctx) => ratToTicks(assertCanonicalRat(tRaw, () => ctx.burnFuel(1)), ppqRaw)
    },
    {
      name: "time.in_window",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT4 }, { name: "start", type: TYPE_RAT4 }, { name: "end", type: TYPE_RAT4 }],
      returnType: TYPE_BOOL,
      summary: "Half-open window check start <= t < end",
      impl: ([tRaw, sRaw, eRaw], ctx) => {
        const t = assertCanonicalRat(tRaw, () => ctx.burnFuel(1));
        const s = assertCanonicalRat(sRaw, () => ctx.burnFuel(1));
        const e = assertCanonicalRat(eRaw, () => ctx.burnFuel(1));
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
  STD_MUSIC,
  STD_PATTERN,
  STD_SCENE
];

// src/library/registry.ts
var DEFAULT_COST_PURE = {
  kind: "constant",
  fuelFormula: "1",
  allocationsFormula: "0..1",
  refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT"],
  measured: true
};
function capParamConstraints(p) {
  const out = [];
  if (p.integer) out.push("safe integer");
  if (p.min !== void 0 || p.max !== void 0) out.push(`range [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]`);
  if (p.maxLength !== void 0) out.push(`maxLength <= ${p.maxLength}`);
  if (p.format) out.push(`format: ${p.format}`);
  if (p.enum) out.push(`enum: ${p.enum.join(" | ")}`);
  return out;
}
function defaultBuiltinCost(b) {
  if (b.name === "map" || b.name === "filter" || b.name === "map_ctx" || b.name === "filter_ctx" || b.name === "fold" || b.name === "zip_with" || b.name === "scan" || b.name === "reverse" || b.name === "rotate" || b.name === "interleave" || b.name === "contains") {
    return {
      kind: "linear",
      fuelFormula: "1 + len(list) * fn_cost",
      allocationsFormula: "1",
      outputBound: "len(out) <= maxListLength",
      refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT", "LIST_TOO_LONG"],
      measured: true
    };
  }
  if (b.name === "range" || b.name === "repeat" || b.name === "cycle") {
    return {
      kind: "linear",
      fuelFormula: "1 + n",
      allocationsFormula: "1",
      outputBound: "n <= maxListLength",
      refusalConditions: ["LIST_TOO_LONG", "INVALID_ARGUMENT", "FUEL_EXHAUSTED"],
      measured: true
    };
  }
  if (b.name === "rat" || b.name === "hold") {
    return {
      kind: "constant",
      fuelFormula: "1 + gcd_steps (<= 54)",
      allocationsFormula: "1..2",
      refusalConditions: b.name === "rat" ? ["SAFE_INTEGER_OVERFLOW", "INVALID_RATIONAL"] : ["NON_POSITIVE_DURATION", "NUM_DURATION", "NESTED_ACTION_FORBIDDEN"],
      measured: true
    };
  }
  return DEFAULT_COST_PURE;
}
function projectBuiltinsModule(overlays = {}) {
  const moduleId = "core.builtins";
  const version = "1";
  const entries = [];
  const contracts = /* @__PURE__ */ new Map();
  for (const b of BUILTINS) {
    const symbolId = makeSymbolId(moduleId, b.name);
    const ov = overlays[b.name] ?? overlays[symbolId];
    const domains = ov?.domains ?? [b.category === "combinator" || b.category === "list" ? "sequences" : b.category];
    const roles = ov?.roles ?? [b.category];
    const entry = {
      symbolId,
      moduleId,
      moduleKind: "core_builtin",
      name: b.name,
      symbolKind: b.category === "combinator" ? "combinator" : "function",
      signature: b.signature,
      paramTypes: b.paramTypes,
      returnType: b.returnType,
      domains,
      roles,
      authority: { kind: "pure", requiresGrant: false }
    };
    entries.push(entry);
    const contract = {
      symbolId,
      params: (b.paramTypes ?? []).map((pt, i) => {
        const pname = `arg${i}`;
        return {
          name: pname,
          type: typeToString(pt),
          meaning: ov?.paramMeanings?.[pname] ?? `${pname} parameter`,
          constraints: ov?.paramConstraints?.[pname] ?? []
        };
      }),
      guarantees: ov?.guarantees ?? [b.summary],
      invariants: ov?.invariants ?? ["Pure, deterministic, finite-result normalized (-0 -> 0)"],
      failureCodes: ov?.failureCodes ?? defaultBuiltinCost(b).refusalConditions,
      cost: ov?.cost ?? defaultBuiltinCost(b),
      composition: {
        pure: true,
        pipeFriendly: b.arity >= 1,
        deterministic: true,
        notes: ov?.compositionNotes
      }
    };
    contracts.set(symbolId, contract);
  }
  const mod = {
    moduleId,
    version,
    digest: computeModuleDigest(moduleId, version, entries),
    moduleKind: "core_builtin",
    domains: ["sequences", "math", "text"],
    summary: "Built-in combinators, list helpers, math, exact rationals, and text primitives",
    symbolIds: entries.map((e) => e.symbolId)
  };
  return { module: mod, entries, contracts };
}
function defaultPureLibCost(fn) {
  const n = fn.name;
  if (n.startsWith("pattern.") || n === "text.split" || n === "text.join" || n === "gfx.turtle_path" || n === "gfx.bezier_pts") {
    return {
      kind: "linear",
      fuelFormula: "1 + O(len(input))",
      allocationsFormula: "O(len(output))",
      outputBound: "bounded by maxListLength / maxStringLength / maxAllocations",
      refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT", "LIST_TOO_LONG", "INVALID_ARGUMENT"],
      measured: true
    };
  }
  if (n.startsWith("time.")) {
    return {
      kind: "constant",
      fuelFormula: "1 + gcd_steps (<= 54)",
      allocationsFormula: "0..1",
      refusalConditions: ["SAFE_INTEGER_OVERFLOW", "INVALID_RATIONAL", "DIVISION_BY_ZERO", "INEXACT_TICK_CONVERSION"],
      measured: true
    };
  }
  return DEFAULT_COST_PURE;
}
function projectPureLibraryModule(lib, meta = {}, overlays = {}) {
  const entries = [];
  const contracts = /* @__PURE__ */ new Map();
  const domainSet = new Set(meta.domains ?? []);
  for (const fn of lib.functions) {
    const symbolId = makeSymbolId(lib.id, fn.name);
    const ov = overlays[fn.name] ?? overlays[symbolId];
    const ns = fn.name.split(".")[0] ?? lib.id;
    const domains = ov?.domains ?? (meta.domains?.length ? meta.domains : [ns]);
    for (const d of domains) domainSet.add(d);
    const sig = `${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> ${typeToString(fn.returnType)}`;
    const entry = {
      symbolId,
      moduleId: lib.id,
      moduleKind: "host_pure",
      name: fn.name,
      symbolKind: "function",
      signature: sig,
      paramTypes: fn.params.map((p) => p.type),
      returnType: fn.returnType,
      domains,
      roles: ov?.roles ?? [ns],
      authority: { kind: "pure", requiresGrant: false }
    };
    entries.push(entry);
    const cost = ov?.cost ?? defaultPureLibCost(fn);
    const params = fn.params.map((p) => ({
      name: p.name,
      type: typeToString(p.type),
      meaning: ov?.paramMeanings?.[p.name] ?? `${p.name} input`,
      constraints: ov?.paramConstraints?.[p.name] ?? []
    }));
    contracts.set(symbolId, {
      symbolId,
      params,
      guarantees: ov?.guarantees ?? [fn.summary],
      invariants: ov?.invariants ?? ["Pure host-provided library function; no side effects; finite outputs"],
      failureCodes: ov?.failureCodes ?? cost.refusalConditions,
      cost,
      composition: {
        pure: true,
        pipeFriendly: fn.params.length >= 1,
        deterministic: true,
        notes: ov?.compositionNotes
      }
    });
  }
  const mod = {
    moduleId: lib.id,
    version: lib.version,
    digest: computeModuleDigest(lib.id, lib.version, entries),
    moduleKind: "host_pure",
    domains: Array.from(domainSet),
    summary: meta.summary ?? `Host pure library ${lib.id}@${lib.version}`,
    symbolIds: entries.map((e) => e.symbolId)
  };
  return { module: mod, entries, contracts };
}
function projectCapabilityManifestModule(moduleId, version, manifest, meta = {}, overlays = {}) {
  const entries = [];
  const contracts = /* @__PURE__ */ new Map();
  const domainSet = new Set(meta.domains ?? []);
  const sortedCaps = Array.from(manifest.capabilities.values()).sort(
    (a, b) => a.name.localeCompare(b.name)
  );
  for (const cap of sortedCaps) {
    const symbolId = makeSymbolId(moduleId, cap.name);
    const ov = overlays[cap.name] ?? overlays[symbolId];
    const domains = ov?.domains ?? [cap.effect, "capabilities"];
    for (const d of domains) domainSet.add(d);
    const sig = `${cap.name}(${cap.parameters.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> action`;
    const entry = {
      symbolId,
      moduleId,
      moduleKind: "host_capability",
      name: cap.name,
      symbolKind: "capability",
      signature: sig,
      paramTypes: cap.parameters.map((p) => p.type),
      returnType: TYPE_ACTION,
      domains,
      roles: ov?.roles ?? [cap.effect, "action_emitter"],
      authority: { kind: "capability", effect: cap.effect, requiresGrant: true }
    };
    entries.push(entry);
    const cost = ov?.cost ?? {
      kind: "bounded_host",
      fuelFormula: "1",
      allocationsFormula: "1",
      outputBound: "actions <= maxActions; payload <= maxActionPayloadBytes",
      refusalConditions: ["CAPABILITY_NOT_GRANTED", "EFFECT_NOT_GRANTED", "ACTION_LIMIT_EXCEEDED", "STALE_GENERATION"],
      hostNotes: `Requires host grant for capability '${cap.name}' and effect '${cap.effect}'`,
      measured: true
    };
    contracts.set(symbolId, {
      symbolId,
      params: cap.parameters.map((p) => ({
        name: p.name,
        type: typeToString(p.type),
        meaning: ov?.paramMeanings?.[p.name] ?? `${p.name} argument`,
        constraints: [...capParamConstraints(p), ...ov?.paramConstraints?.[p.name] ?? []]
      })),
      guarantees: ov?.guarantees ?? [cap.description],
      invariants: ov?.invariants ?? [
        "Constructs immutable action value during plan(); executes zero side effects until host run()",
        "Host re-validates capability grants, effect grants, arity, and bounds before executing action 0"
      ],
      failureCodes: ov?.failureCodes ?? cost.refusalConditions,
      cost,
      composition: {
        pure: false,
        pipeFriendly: false,
        deterministic: true,
        notes: ov?.compositionNotes ?? "Cannot pipe into capability constructors; cannot nest actions inside data or state"
      }
    });
  }
  const mod = {
    moduleId,
    version,
    digest: computeModuleDigest(moduleId, version, entries),
    moduleKind: "host_capability",
    domains: Array.from(domainSet),
    summary: meta.summary ?? `Host capability manifest ${moduleId}@${version}`,
    symbolIds: entries.map((e) => e.symbolId)
  };
  return { module: mod, entries, contracts };
}
var CURATED_CONTRACT_OVERLAYS = {
  "math.step_verlet_harmonic": {
    domains: ["math", "physics", "simulation"],
    roles: ["integrator", "symplectic"],
    guarantees: ["Advances harmonic oscillator (x'' = -k*x) by one velocity-Verlet step with bounded energy drift"],
    invariants: ["Symplectic time-reversible step; all inputs/outputs finite and -0 normalized"],
    failureCodes: ["NON_FINITE_NUMBER", "FUEL_EXHAUSTED", "ALLOCATION_LIMIT"]
  },
  "text.slice": {
    domains: ["text"],
    roles: ["substring", "unicode_safe"],
    failureCodes: ["INVALID_ARGUMENT", "INDEX_OUT_OF_BOUNDS", "UNPAIRED_SURROGATE", "FUEL_EXHAUSTED"]
  },
  "time.rat": {
    domains: ["time", "math", "exact_time"],
    roles: ["rational_constructor"],
    failureCodes: ["SAFE_INTEGER_OVERFLOW", "DIVISION_BY_ZERO", "FUEL_EXHAUSTED"]
  },
  "time.to_ticks": {
    domains: ["time", "music", "exact_time"],
    roles: ["tick_codec"],
    failureCodes: ["INVALID_ARGUMENT", "INEXACT_TICK_CONVERSION", "SAFE_INTEGER_OVERFLOW"]
  },
  "rand.int": {
    domains: ["rand", "generative"],
    roles: ["prng"],
    failureCodes: ["INVALID_ARGUMENT", "SAFE_INTEGER_OVERFLOW"]
  },
  "gfx.mat_rotate": {
    domains: ["gfx", "geometry", "math"],
    roles: ["transform"],
    failureCodes: ["NON_FINITE_NUMBER", "ANGLE_OUT_OF_DOMAIN"]
  },
  "gfx.smin": {
    domains: ["gfx", "sdf", "math"],
    roles: ["field_combinator"],
    failureCodes: ["NON_FINITE_NUMBER", "INVALID_ARGUMENT"]
  },
  "music.step_to_hz": {
    domains: ["music", "tuning"],
    roles: ["pitch_codec"],
    failureCodes: ["INVALID_ARGUMENT", "UNSUPPORTED_TUNING", "NON_FINITE_NUMBER"]
  },
  "pattern.euclid": {
    domains: ["pattern", "music", "rhythm"],
    roles: ["generator"],
    failureCodes: ["INVALID_ARGUMENT", "NON_POSITIVE_DURATION", "SAFE_INTEGER_OVERFLOW", "LIST_TOO_LONG", "FUEL_EXHAUSTED"]
  },
  "pattern.canon": {
    domains: ["pattern", "music", "counterpoint"],
    roles: ["combinator", "canonical"],
    failureCodes: ["INVALID_ARGUMENT", "INVALID_RATIONAL", "NON_POSITIVE_DURATION", "LIST_TOO_LONG", "SAFE_INTEGER_OVERFLOW", "FUEL_EXHAUSTED"]
  },
  "gfx.segment": {
    domains: ["graphics", "capabilities", "exhibit"],
    roles: ["vector_draw", "action_emitter"],
    failureCodes: ["CAPABILITY_NOT_GRANTED", "EFFECT_NOT_GRANTED", "INVALID_ARGUMENT", "ACTION_LIMIT_EXCEEDED"]
  },
  "turtle.forward": {
    domains: ["graphics", "capabilities", "turtle"],
    roles: ["turtle_draw", "action_emitter"],
    failureCodes: ["CAPABILITY_NOT_GRANTED", "EFFECT_NOT_GRANTED", "VALUE_OUT_OF_RANGE", "ACTION_LIMIT_EXCEEDED"]
  }
};
var STDLIB_META = {
  "std.text": { domains: ["text"], summary: "Surrogate-safe UTF-16 string slicing, splitting, joining, trimming, and parsing" },
  "std.math": { domains: ["math", "physics"], summary: "Constants, mathematical modulo, interpolation, atan2, and symplectic integrators" },
  "std.time": { domains: ["time", "exact_time"], summary: "Safe-integer exact rational arithmetic, tick conversion, and half-open windows" },
  "std.rand": { domains: ["rand", "generative"], summary: "Deterministic seeded Mulberry32 PRNG and 32-bit integer hashing" },
  "std.gfx": { domains: ["gfx", "geometry", "sdf"], summary: "2x3 affine transforms, turtle fold, cubic Bezier sampling, HSL hex, and SDF primitives" },
  "std.music": { domains: ["music", "tuning"], summary: "Integer pitch steps, explicit EDO/just tunings, scale degrees, chords, and voice leading" },
  "std.pattern": { domains: ["pattern", "music", "rhythm"], summary: "Exact-rational timed Segment/TimedEvent algebra, Euclidean rhythms, chords, tracks, and canons" },
  "std.scene": { domains: ["graphics", "scene", "geometry"], summary: "Immutable retained scene constructors, styling, transforms, and composition" }
};
function buildEcosystemFromSources(opts) {
  const overlays = opts.overlays ?? CURATED_CONTRACT_OVERLAYS;
  const modules = [];
  const entries = [];
  const contracts = /* @__PURE__ */ new Map();
  if (opts.includeBuiltins ?? true) {
    const b = projectBuiltinsModule(overlays);
    modules.push(b.module);
    entries.push(...b.entries);
    for (const [k, v] of b.contracts) contracts.set(k, v);
  }
  for (const lib of opts.pureLibraries ?? []) {
    const p = projectPureLibraryModule(lib, STDLIB_META[lib.id], overlays);
    modules.push(p.module);
    entries.push(...p.entries);
    for (const [k, v] of p.contracts) contracts.set(k, v);
  }
  for (const cm of opts.capabilityModules ?? []) {
    const c = projectCapabilityManifestModule(cm.moduleId, cm.version, cm.manifest, cm.meta, overlays);
    modules.push(c.module);
    entries.push(...c.entries);
    for (const [k, v] of c.contracts) contracts.set(k, v);
  }
  return { modules, entries, contracts };
}
function createDefaultEcosystem() {
  return buildEcosystemFromSources({
    includeBuiltins: true,
    pureLibraries: ALL_STD_LIBRARIES,
    capabilityModules: [
      {
        moduleId: "cap.reference",
        version: "1",
        manifest: REFERENCE_MANIFEST,
        meta: { domains: ["graphics", "music", "ui", "state", "capabilities"], summary: "Reference host capabilities (turtle, music, ui, state)" }
      },
      {
        moduleId: "cap.exhibit",
        version: "1",
        manifest: EXHIBIT_MANIFEST,
        meta: { domains: ["graphics", "music", "animation", "capabilities"], summary: "Cross-media exhibit capabilities (gfx.segment, music.tone, anim.keyframe)" }
      },
      {
        moduleId: "cap.console",
        version: "1",
        manifest: CONSOLE_MANIFEST,
        meta: { domains: ["graphics", "audio", "console", "capabilities"], summary: "Creative console drawing and tone capabilities" }
      }
    ]
  });
}

// src/library/discovery.ts
function formatModulesCompact(modules) {
  return modules.map(
    (m) => `${m.moduleId}@${m.version} [${m.moduleKind}|${m.availability}|${m.symbolCount}] (${m.domains.join(",")}) - ${m.summary}`
  ).join("\n");
}
function formatSearchHitsCompact(hits) {
  if (hits.length === 0) return "(no matching symbols)";
  return hits.map(
    (h) => `${h.entry.symbolId} [${h.availability}${h.typeMatch !== "unconstrained" ? `|${h.typeMatch}` : ""}] : ${h.entry.signature}`
  ).join("\n");
}
function formatSymbolCompact(desc) {
  const e = desc.entry;
  const c = desc.contract;
  const prov = c.provenance ? `${c.provenance.signature}/${c.provenance.constraints}` : "mechanically_derived/author_documented";
  const lines = [
    `${e.symbolId} [${e.moduleKind}|${desc.availability}|${prov}]`,
    `sig: ${e.signature}`,
    `guarantees: ${c.guarantees.join("; ")}`,
    `cost: ${c.cost.kind} fuel=${c.cost.fuelFormula} alloc=${c.cost.allocationsFormula}`
  ];
  const constrainedParams = c.params.filter((p) => p.constraints.length > 0);
  if (constrainedParams.length > 0) {
    lines.push(`constraints: ${constrainedParams.map((p) => `${p.name}: ${p.constraints.join(", ")}`).join("; ")}`);
  }
  if (c.failureCodes.length > 0) {
    lines.push(`failures: ${c.failureCodes.join(", ")}`);
  }
  if (desc.extendedDoc) {
    lines.push(`doc: ${desc.extendedDoc.explanation}`);
    if (desc.extendedDoc.examples[0]) {
      lines.push(`example(${desc.extendedDoc.examples[0].title}): ${desc.extendedDoc.examples[0].source}`);
    }
  }
  return lines.join("\n");
}
function resolveEntryAvailability(entry, view) {
  if (entry.moduleKind === "core_builtin") return "loaded";
  if (entry.moduleKind === "host_pure" || entry.moduleKind === "native_simon") {
    const loadedIds = new Set((view?.loadedLibraries ?? []).map((l) => l.id));
    return loadedIds.has(entry.moduleId) ? "loaded" : "available";
  }
  if (!view?.manifest) return "restricted";
  const cap = view.manifest.capabilities.get(entry.name);
  if (!cap) return "unavailable";
  if (!view.grants) return "restricted";
  const hasCap = view.grants.allowedCapabilities.has(cap.name);
  const hasEff = view.grants.allowedEffects ? view.grants.allowedEffects.has(cap.effect) : true;
  return hasCap && hasEff ? "permitted" : "restricted";
}
function resolveModuleAvailability(mod, entries, view) {
  if (mod.moduleKind === "core_builtin") return "loaded";
  if (mod.moduleKind === "host_pure" || mod.moduleKind === "native_simon") {
    const loadedIds = new Set((view?.loadedLibraries ?? []).map((l) => l.id));
    return loadedIds.has(mod.moduleId) ? "loaded" : "available";
  }
  const modEntries = entries.filter((e) => e.moduleId === mod.moduleId);
  if (modEntries.length === 0) return "unavailable";
  const states = modEntries.map((e) => resolveEntryAvailability(e, view));
  if (states.some((s) => s === "permitted")) return "permitted";
  if (states.some((s) => s === "restricted")) return "restricted";
  return "unavailable";
}
function matchTypeScore(entry, inputType, outputType) {
  if (!inputType && !outputType) return { kind: "unconstrained", score: 0 };
  let score = 0;
  let exactAll = true;
  if (inputType) {
    const pts = entry.paramTypes ?? [];
    const exactMatch = pts.some((pt) => typeToString(pt) === typeToString(inputType));
    const assignMatch = pts.some((pt) => isAssignable(inputType, pt));
    if (!assignMatch) return { kind: "none", score: -1 };
    if (exactMatch) score += 100;
    else {
      score += 60;
      exactAll = false;
    }
  }
  if (outputType) {
    if (!entry.returnType || !isAssignable(entry.returnType, outputType)) {
      return { kind: "none", score: -1 };
    }
    if (typeToString(entry.returnType) === typeToString(outputType)) {
      score += 100;
    } else {
      score += 60;
      exactAll = false;
    }
  }
  return { kind: exactAll ? "exact" : "assignable", score };
}
function createLibraryIndex(ecosystem, view) {
  const bySymbolId = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const e of ecosystem.entries) {
    bySymbolId.set(e.symbolId, e);
    const list = byName.get(e.name) ?? [];
    list.push(e);
    byName.set(e.name, list);
  }
  return {
    availabilityOf(entry) {
      return resolveEntryAvailability(entry, view);
    },
    listModules(filter) {
      return ecosystem.modules.filter((m) => (!filter?.kind || m.moduleKind === filter.kind) && (!filter?.domain || m.domains.includes(filter.domain))).slice().sort((a, b) => a.moduleId.localeCompare(b.moduleId)).map((m) => ({
        moduleId: m.moduleId,
        version: m.version,
        digest: m.digest,
        moduleKind: m.moduleKind,
        domains: m.domains,
        summary: m.summary,
        symbolCount: m.symbolIds.length,
        availability: resolveModuleAvailability(m, ecosystem.entries, view)
      }));
    },
    searchSymbols(query) {
      const limit = Math.max(1, Math.min(query.limit ?? 8, 50));
      const tokens = (query.text ?? "").toLowerCase().split(/\s+/).filter((t) => t.length > 0);
      const hasTypeConstraint = Boolean(query.inputType || query.outputType);
      const hits = [];
      for (const entry of ecosystem.entries) {
        if (query.moduleId && entry.moduleId !== query.moduleId) continue;
        if (query.domain && !entry.domains.includes(query.domain)) continue;
        if (query.role && !entry.roles.includes(query.role)) continue;
        const availability = resolveEntryAvailability(entry, view);
        if (query.onlyAvailable && availability !== "loaded" && availability !== "permitted") continue;
        const tm = matchTypeScore(entry, query.inputType, query.outputType);
        if (hasTypeConstraint && tm.kind === "none") continue;
        let textScore = 0;
        if (tokens.length > 0) {
          const contract = ecosystem.contracts.get(entry.symbolId);
          const haystack = [
            entry.name,
            entry.symbolId,
            entry.signature,
            ...entry.domains,
            ...entry.roles,
            ...contract?.guarantees ?? []
          ].join(" ").toLowerCase();
          let matchedAll = true;
          for (const tok of tokens) {
            if (entry.name.toLowerCase() === tok) textScore += 40;
            else if (entry.name.toLowerCase().includes(tok)) textScore += 20;
            else if (haystack.includes(tok)) textScore += 8;
            else matchedAll = false;
          }
          if (!matchedAll && !hasTypeConstraint) continue;
        }
        const availBoost = availability === "loaded" || availability === "permitted" ? 5 : 0;
        const score = tm.score * 10 + textScore + availBoost;
        hits.push({ entry, availability, typeMatch: tm.kind, score });
      }
      hits.sort((a, b) => b.score - a.score || a.entry.symbolId.localeCompare(b.entry.symbolId));
      return hits.slice(0, limit);
    },
    describeSymbol(symbolIdOrName, opts) {
      const direct = bySymbolId.get(symbolIdOrName);
      const entry = direct ?? (byName.get(symbolIdOrName) ?? [])[0];
      if (!entry) return null;
      const contract = ecosystem.contracts.get(entry.symbolId);
      if (!contract) return null;
      const availability = resolveEntryAvailability(entry, view);
      const extendedDoc = opts?.docs?.get(entry.symbolId);
      return extendedDoc ? { entry, availability, contract, extendedDoc } : { entry, availability, contract };
    },
    diagnoseWithContract(diagnostic, symbolName, revision) {
      const related = [];
      if (symbolName) {
        for (const entry of byName.get(symbolName) ?? []) {
          const c = ecosystem.contracts.get(entry.symbolId);
          if (c) related.push(c);
        }
      }
      if (related.length === 0) {
        for (const c of ecosystem.contracts.values()) {
          if (c.failureCodes.includes(diagnostic.code)) {
            related.push(c);
            if (related.length >= 4) break;
          }
        }
      }
      related.sort((a, b) => a.symbolId.localeCompare(b.symbolId));
      const suggestions = [...diagnostic.suggestions ?? []];
      for (const c of related.slice(0, 2)) {
        for (const p of c.params) {
          if (p.constraints.length > 0) {
            suggestions.push(`${c.symbolId} parameter '${p.name}' requires: ${p.constraints.join(", ")}`);
          }
        }
        if (c.cost.refusalConditions.includes(diagnostic.code)) {
          suggestions.push(`${c.symbolId} refuses '${diagnostic.code}': ${c.guarantees[0] ?? "check contract constraints"}`);
        }
      }
      const repairConfidence = diagnostic.code === "UNEXPECTED_TOKEN" || diagnostic.code === "MALFORMED_RATIONAL" || diagnostic.code === "MALFORMED_TIMED" ? "syntactic" : diagnostic.code === "TYPE_MISMATCH" || diagnostic.code === "NUM_DURATION" ? "type_valid" : "contract_validated";
      return {
        code: diagnostic.code,
        ...revision ? { revision } : {},
        message: diagnostic.message,
        where: {
          line: diagnostic.span.line,
          col: diagnostic.span.col,
          start: diagnostic.span.start,
          end: diagnostic.span.end
        },
        why: related[0]?.invariants[0] ?? diagnostic.message,
        expected: diagnostic.expected,
        found: diagnostic.found,
        relatedSymbolIds: related.map((r) => r.symbolId),
        suggestedNextSteps: suggestions,
        repairConfidence
      };
    }
  };
}

// src/repl/session.ts
function emptyManifest() {
  return { capabilities: /* @__PURE__ */ new Map() };
}
function parseDefinitionHeader(rawSource) {
  const src = rawSource.trim();
  const letMatch = src.match(/^let\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
  if (letMatch) return { ok: true, kind: "let", name: letMatch[1], source: src };
  const fnMatch = src.match(/^fn\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
  if (fnMatch) return { ok: true, kind: "fn", name: fnMatch[1], source: src };
  const typeMatch = src.match(/^type\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
  if (typeMatch) return { ok: true, kind: "type", name: typeMatch[1], source: src };
  const onMatch = src.match(/^on\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
  if (onMatch) return { ok: true, kind: "on", name: onMatch[1], source: src };
  return { ok: false, message: "Definition must begin with 'let <name> =', 'fn <name>(', 'type <Name> =', or 'on <event>('" };
}
function buildModuleSource(defs, evalExpr) {
  const topDecls = defs.filter((d) => d.kind !== "let").map((d) => d.source);
  const letDecls = defs.filter((d) => d.kind === "let").map((d) => d.source);
  const parts = [...topDecls];
  if (evalExpr !== void 0) {
    const bodyLines = [...letDecls, `let __repl_probe = ${evalExpr}`, `{ state: __repl_probe, actions: [] }`];
    parts.push(`on __repl_eval() -> { state: __repl_type, actions: list<action> } {
  ${bodyLines.join("\n  ")}
}`);
  } else if (letDecls.length > 0 || !defs.some((d) => d.kind === "on")) {
    const bodyLines = [...letDecls, `{ state: (), actions: [] }`];
    const fnName = defs.some((d) => d.kind === "on") ? "__repl_lets" : "__repl_idle";
    parts.push(`on ${fnName}() -> { state: unit, actions: list<action> } {
  ${bodyLines.join("\n  ")}
}`);
  }
  return parts.join("\n\n");
}
function buildExportSource(defs) {
  const topDecls = defs.filter((d) => d.kind !== "let").map((d) => d.source);
  const letDecls = defs.filter((d) => d.kind === "let").map((d) => d.source);
  if (letDecls.length === 0) {
    return topDecls.join("\n\n");
  }
  const hasOn = defs.some((d) => d.kind === "on");
  if (hasOn) {
    return [...topDecls, `// Session let bindings
fn __session_bindings() -> unit {
  ${letDecls.join("\n  ")}
  ()
}`].join("\n\n");
  }
  return [...topDecls, `on main() -> { state: unit, actions: list<action> } {
  ${letDecls.join("\n  ")}
  { state: (), actions: [] }
}`].join("\n\n");
}
function computeSnapshotHash(defs) {
  return `sha256:${sha256Hex(buildExportSource(defs))}`;
}
function makeRevisionToken(incarnationId, generation, contentHash) {
  const shortHex = contentHash.startsWith("sha256:") ? contentHash.slice(7, 19) : contentHash.slice(0, 12);
  return `rev:${incarnationId}:${generation}:${shortHex}`;
}
function isValidRequestId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 128 && !/[\u0000-\u001f\u007f]/.test(id);
}
function canonicalRequestFingerprint(req) {
  return JSON.stringify({
    op: req.operation,
    seq: req.requestSeq ?? null,
    sid: req.sessionId ?? "",
    exp: req.expectedRevision ?? null,
    args: req.arguments ?? null
  });
}
function inferExprTypeAndCheck(defs, expr, manifest, libraries) {
  const topDecls = defs.filter((d) => d.kind !== "let").map((d) => d.source);
  const letDecls = defs.filter((d) => d.kind === "let").map((d) => d.source);
  const probeLines = [...letDecls, `let __repl_probe = ${expr}`, `()`];
  const probeSrc = [...topDecls, `fn __repl_typecheck() -> unit {
  ${probeLines.join("\n  ")}
}`].join("\n\n");
  const probeChecked = check(probeSrc, { manifest, libraries });
  let inferredType;
  for (const meta of probeChecked.nodeMap.values()) {
    if (meta.kind === "LetStmt" && probeChecked.source.slice(meta.span.start, meta.span.end).startsWith("let __repl_probe")) {
      inferredType = meta.type;
      break;
    }
  }
  if (probeChecked.status !== "valid" || !inferredType) {
    return { checked: probeChecked, inferredType };
  }
  const typeStr = typeToString(inferredType);
  if (typeStr === "action") {
    const actSrc = [...topDecls, `on __repl_eval() -> list<action> {
  ${[...letDecls, `[${expr}]`].join("\n  ")}
}`].join("\n\n");
    return { checked: check(actSrc, { manifest, libraries }), inferredType };
  }
  if (inferredType.kind === "list" && inferredType.item.kind === "action") {
    const listActSrc = [...topDecls, `on __repl_eval() -> list<action> {
  ${[...letDecls, expr].join("\n  ")}
}`].join("\n\n");
    return { checked: check(listActSrc, { manifest, libraries }), inferredType };
  }
  const evalSrc = [
    ...topDecls,
    `on __repl_eval() -> { state: ${typeStr}, actions: list<action> } {
  ${[...letDecls, `let __repl_res = ${expr}`, `{ state: __repl_res, actions: [] }`].join("\n  ")}
}`
  ].join("\n\n");
  return { checked: check(evalSrc, { manifest, libraries }), inferredType };
}
function createSessionManager(opts = {}) {
  const limits = { ...DEFAULT_SESSION_LIMITS, ...opts.limits };
  const presentationRegistry = opts.presentationRegistry ?? createDefaultPresentationRegistry();
  const defaultEco = createDefaultEcosystem();
  const sessions = /* @__PURE__ */ new Map();
  const openRequestCache = /* @__PURE__ */ new Map();
  const evictedOpenRequestIds = /* @__PURE__ */ new Set();
  const managerNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let nextSessionNum = 1;
  let nextIncarnationNum = 1;
  function recordEvicted(set, id, maxEntries) {
    if (maxEntries <= 0) return true;
    let overflowed = false;
    if (set.size >= maxEntries) {
      overflowed = true;
      const oldest = set.values().next().value;
      if (oldest !== void 0) set.delete(oldest);
    }
    set.add(id);
    return overflowed;
  }
  function isMutatingOperation(op) {
    return op === "define" || op === "replace" || op === "delete" || op === "reset" || op === "undo" || op === "redo" || op === "restore";
  }
  function recordCancelled(s, id) {
    if (limits.maxCancelledRequests <= 0) return;
    if (s.cancelledRequests.size >= limits.maxCancelledRequests) {
      const oldest = s.cancelledRequests.values().next().value;
      if (oldest !== void 0) s.cancelledRequests.delete(oldest);
    }
    s.cancelledRequests.add(id);
  }
  function makeIndex(s) {
    return opts.libraryIndex ?? createLibraryIndex(defaultEco, {
      loadedLibraries: s.libraries,
      manifest: s.manifest,
      grants: s.grants
    });
  }
  function errResp(req, sessionId, revision, status, code, message, s) {
    return {
      requestId: req.requestId,
      sessionId,
      operation: req.operation,
      status,
      revision,
      ...s ? { incarnationId: s.incarnationId } : {},
      committed: false,
      canUndo: s ? s.historyIndex > 0 : false,
      canRedo: s ? s.historyIndex < s.history.length - 1 : false,
      error: { code, message }
    };
  }
  function pushSnapshot(s, defs, summary) {
    s.generation += 1;
    const contentHash = computeSnapshotHash(defs);
    const revision = makeRevisionToken(s.incarnationId, s.generation, contentHash);
    const snap = { revision, generation: s.generation, contentHash, definitions: defs, lastEvaluatedSummary: summary };
    const nextHistory = s.history.slice(0, s.historyIndex + 1);
    nextHistory.push(snap);
    while (nextHistory.length > limits.maxHistory) {
      nextHistory.shift();
    }
    s.history = nextHistory;
    s.historyIndex = s.history.length - 1;
    return snap;
  }
  function cacheResponse(s, req, res) {
    if (req.requestSeq !== void 0 && req.requestSeq > s.highWaterSeq) {
      s.highWaterSeq = req.requestSeq;
    }
    const withInc = {
      ...res,
      incarnationId: res.incarnationId ?? s.incarnationId,
      highWaterSeq: s.highWaterSeq
    };
    if (req.operation === "interrupt") return withInc;
    if (s.requestCache.size >= limits.maxRequestCache) {
      const oldest = s.requestCache.keys().next().value;
      if (oldest !== void 0) {
        s.requestCache.delete(oldest);
        if (recordEvicted(s.evictedRequestIds, oldest, limits.maxEvictedRequestIds)) {
          s.dedupOverflowed = true;
        }
      }
    }
    s.requestCache.set(req.requestId, { fingerprint: canonicalRequestFingerprint(req), response: withInc });
    return withInc;
  }
  function checkCandidate(defs, s) {
    const src = buildModuleSource(defs);
    if (src.trim().length === 0) {
      return check("on __repl_idle() -> { state: unit, actions: list<action> } { { state: (), actions: [] } }", {
        manifest: s.manifest,
        libraries: s.libraries
      });
    }
    return check(src, { manifest: s.manifest, libraries: s.libraries });
  }
  return {
    getSessionCount: () => sessions.size,
    hasSession: (id) => sessions.has(id),
    handle(req) {
      if (!isValidRequestId(req.requestId)) {
        return errResp(req, req.sessionId ?? "", "rev:0:none", "validation_error", "INVALID_REQUEST_ID", "requestId must be non-empty <= 128 chars without control characters");
      }
      if (req.operation === "open") {
        const cachedOpen = openRequestCache.get(req.requestId);
        if (cachedOpen) {
          const fp = canonicalRequestFingerprint(req);
          if (cachedOpen.fingerprint !== fp) {
            return errResp(req, req.sessionId ?? "", "rev:0:none", "validation_error", "REQUEST_ID_CONFLICT", `RequestId '${req.requestId}' already used with a different open payload`);
          }
          return { ...cachedOpen.response, duplicate: true, effectsAdded: 0 };
        }
        if (evictedOpenRequestIds.has(req.requestId)) {
          return errResp(req, req.sessionId ?? "", "rev:0:none", "validation_error", "REQUEST_ID_EXPIRED", `RequestId '${req.requestId}' was evicted from bounded openRequestCache; issue a fresh requestId`);
        }
        if (sessions.size >= limits.maxSessions) {
          return errResp(req, req.sessionId ?? "", "rev:0:none", "resource_exhausted", "SESSION_LIMIT", `Active sessions (${sessions.size}) reached maxSessions (${limits.maxSessions})`);
        }
        if (req.sessionId !== void 0 && req.sessionId.length > 0 && sessions.has(req.sessionId)) {
          return errResp(
            req,
            req.sessionId,
            "rev:0:none",
            "validation_error",
            "SESSION_ID_CONFLICT",
            `Session '${req.sessionId}' already exists`
          );
        }
        let sessionId = req.sessionId;
        if (!sessionId) {
          while (sessions.has(`repl-${nextSessionNum}`)) nextSessionNum++;
          sessionId = `repl-${nextSessionNum++}`;
        }
        if (req.requestSeq !== void 0 && (!Number.isSafeInteger(req.requestSeq) || req.requestSeq <= 0)) {
          return errResp(req, sessionId, "rev:0:none", "validation_error", "INVALID_REQUEST_SEQ", "requestSeq must be a positive safe integer");
        }
        const incarnationId = `${managerNonce}-${nextIncarnationNum++}`;
        const args = req.arguments ?? {};
        const profile = args.profile ?? "reference";
        const withStdlib = args.withStdlib !== false;
        const manifest = profile === "pure" ? emptyManifest() : profile === "exhibit" ? EXHIBIT_MANIFEST : profile === "console" ? CONSOLE_MANIFEST : REFERENCE_MANIFEST;
        const libraries = withStdlib ? ALL_STD_LIBRARIES : [];
        let grants = opts.grants;
        let executors = opts.executors;
        if (!grants && !executors && profile === "exhibit") {
          const eh = createExhibitHost();
          grants = eh.grants;
          executors = eh.executors;
        } else if (!grants && !executors && profile === "console") {
          const ch = createConsoleHost();
          grants = ch.grants;
          executors = ch.executors;
        }
        const initHash = computeSnapshotHash([]);
        const initRev = makeRevisionToken(incarnationId, 1, initHash);
        const initSnap = { revision: initRev, generation: 1, contentHash: initHash, definitions: [] };
        const st = {
          sessionId,
          incarnationId,
          profile,
          withStdlib,
          manifest,
          libraries,
          grants,
          executors,
          generation: 1,
          history: [initSnap],
          historyIndex: 0,
          pendingRequestId: null,
          cancelledRequests: /* @__PURE__ */ new Set(),
          requestCache: /* @__PURE__ */ new Map(),
          evictedRequestIds: /* @__PURE__ */ new Set(),
          dedupOverflowed: false,
          highWaterSeq: req.requestSeq ?? 0,
          effectLedger: [],
          closed: false
        };
        sessions.set(sessionId, st);
        const openResp = {
          requestId: req.requestId,
          sessionId,
          incarnationId,
          operation: "open",
          status: "ok",
          revision: initSnap.revision,
          generation: initSnap.generation,
          contentHash: initSnap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: false,
          canRedo: false,
          definitions: []
        };
        if (openRequestCache.size >= limits.maxRequestCache) {
          const oldest = openRequestCache.keys().next().value;
          if (oldest !== void 0) {
            openRequestCache.delete(oldest);
            recordEvicted(evictedOpenRequestIds, oldest, limits.maxEvictedRequestIds);
          }
        }
        openRequestCache.set(req.requestId, { fingerprint: canonicalRequestFingerprint(req), response: openResp });
        return cacheResponse(st, req, openResp);
      }
      const sid = req.sessionId ?? "";
      const s = sessions.get(sid);
      if (!s || s.closed) {
        return errResp(req, sid, "rev:0:none", "not_found", "SESSION_NOT_FOUND", `Session '${sid}' is not open`);
      }
      const current = s.history[s.historyIndex];
      const cached = s.requestCache.get(req.requestId);
      if (cached) {
        const fp = canonicalRequestFingerprint(req);
        if (cached.fingerprint !== fp) {
          return errResp(req, sid, current.revision, "validation_error", "REQUEST_ID_CONFLICT", `RequestId '${req.requestId}' already used with a different payload`, s);
        }
        return { ...cached.response, duplicate: true, effectsAdded: 0 };
      }
      if (req.operation !== "interrupt") {
        if (req.requestSeq !== void 0) {
          if (!Number.isSafeInteger(req.requestSeq) || req.requestSeq <= 0) {
            return errResp(req, sid, current.revision, "validation_error", "INVALID_REQUEST_SEQ", "requestSeq must be a positive safe integer", s);
          }
          if (req.requestSeq <= s.highWaterSeq) {
            return errResp(
              req,
              sid,
              current.revision,
              "validation_error",
              "REQUEST_ID_EXPIRED",
              `Request sequence ${req.requestSeq} <= highWaterSeq ${s.highWaterSeq}`,
              s
            );
          }
        } else {
          if (s.evictedRequestIds.has(req.requestId) || s.effectLedger.some((e) => e.requestId === req.requestId)) {
            return errResp(
              req,
              sid,
              current.revision,
              "validation_error",
              "REQUEST_ID_EXPIRED",
              `RequestId '${req.requestId}' is outside the bounded deduplication window and cannot be safely retried`,
              s
            );
          }
          const isEffectExec = req.operation === "plan" && Boolean(req.arguments?.execute);
          if (s.dedupOverflowed && (isMutatingOperation(req.operation) || isEffectExec)) {
            return errResp(
              req,
              sid,
              current.revision,
              "validation_error",
              "DEDUP_WINDOW_EXHAUSTED",
              "Bounded deduplication window overflowed; supply monotonic requestSeq > highWaterSeq or open a new session incarnation",
              s
            );
          }
        }
      }
      if (req.operation === "interrupt") {
        const targetId = req.arguments?.targetRequestId ?? s.pendingRequestId;
        if (targetId) recordCancelled(s, targetId);
        s.pendingRequestId = null;
        return {
          requestId: req.requestId,
          sessionId: sid,
          incarnationId: s.incarnationId,
          operation: "interrupt",
          status: "cancelled",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1
        };
      }
      if (s.cancelledRequests.has(req.requestId)) {
        return errResp(req, sid, current.revision, "cancelled", "REQUEST_CANCELLED", "Request was cancelled", s);
      }
      if (req.expectedIncarnationId !== void 0 && req.expectedIncarnationId !== s.incarnationId) {
        return errResp(
          req,
          sid,
          current.revision,
          "stale_revision",
          "STALE_INCARNATION",
          `Expected incarnation ${req.expectedIncarnationId}, current is ${s.incarnationId}`,
          s
        );
      }
      const requiresRevision = isMutatingOperation(req.operation) || req.operation === "plan" && Boolean(req.arguments?.execute);
      if (requiresRevision && req.expectedRevision === void 0) {
        return errResp(
          req,
          sid,
          current.revision,
          "validation_error",
          "MISSING_REVISION",
          `Operation '${req.operation}' requires expectedRevision for incarnation/revision protection`,
          s
        );
      }
      if (req.expectedRevision !== void 0 && req.expectedRevision !== current.revision) {
        return errResp(
          req,
          sid,
          current.revision,
          "stale_revision",
          "STALE_REVISION",
          `Expected revision ${req.expectedRevision}, current is ${current.revision}`,
          s
        );
      }
      if (s.pendingRequestId !== null && s.pendingRequestId !== req.requestId) {
        return errResp(req, sid, current.revision, "resource_exhausted", "CONCURRENT_REQUEST", "Another operation is already pending on this session", s);
      }
      if (req.operation === "close") {
        s.closed = true;
        s.history = [];
        s.cancelledRequests.clear();
        s.evictedRequestIds.clear();
        sessions.delete(sid);
        return {
          requestId: req.requestId,
          sessionId: sid,
          incarnationId: s.incarnationId,
          operation: "close",
          status: "ok",
          revision: current.revision,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: false,
          canRedo: false
        };
      }
      if (req.operation === "reset") {
        const snap = pushSnapshot(s, []);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          incarnationId: s.incarnationId,
          operation: "reset",
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: []
        });
      }
      if (req.operation === "undo") {
        if (s.historyIndex === 0) {
          return errResp(req, sid, current.revision, "validation_error", "NOTHING_TO_UNDO", "Already at initial revision", s);
        }
        s.historyIndex -= 1;
        s.generation += 1;
        const prevSnap = s.history[s.historyIndex];
        const newRev = makeRevisionToken(s.incarnationId, s.generation, prevSnap.contentHash);
        const updatedSnap = { ...prevSnap, revision: newRev, generation: s.generation };
        s.history[s.historyIndex] = updatedSnap;
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "undo",
          status: "ok",
          revision: updatedSnap.revision,
          generation: updatedSnap.generation,
          contentHash: updatedSnap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          definitions: updatedSnap.definitions
        });
      }
      if (req.operation === "redo") {
        if (s.historyIndex >= s.history.length - 1) {
          return errResp(req, sid, current.revision, "validation_error", "NOTHING_TO_REDO", "No redo revision available", s);
        }
        s.historyIndex += 1;
        s.generation += 1;
        const nextSnap = s.history[s.historyIndex];
        const newRev = makeRevisionToken(s.incarnationId, s.generation, nextSnap.contentHash);
        const updatedSnap = { ...nextSnap, revision: newRev, generation: s.generation };
        s.history[s.historyIndex] = updatedSnap;
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "redo",
          status: "ok",
          revision: updatedSnap.revision,
          generation: updatedSnap.generation,
          contentHash: updatedSnap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          definitions: updatedSnap.definitions
        });
      }
      if (req.operation === "restore") {
        const rawDefs = req.arguments?.definitions;
        if (!Array.isArray(rawDefs) || rawDefs.length > limits.maxDefinitions) {
          return errResp(req, sid, current.revision, "validation_error", "INVALID_RESTORE", "restore requires bounded definitions array", s);
        }
        const restoredDefs = [];
        for (const item of rawDefs) {
          if (!item || typeof item !== "object") return errResp(req, sid, current.revision, "validation_error", "INVALID_RESTORE", "Invalid definition entry", s);
          const parsed = parseDefinitionHeader(String(item.source ?? ""));
          if (!parsed.ok) return cacheResponse(s, req, errResp(req, sid, current.revision, "validation_error", "INVALID_RESTORE", parsed.message, s));
          restoredDefs.push({ name: parsed.name, kind: parsed.kind, source: parsed.source });
        }
        const totalBytes = utf8ByteLength(buildModuleSource(restoredDefs));
        if (totalBytes > limits.maxSourceBytes) {
          return cacheResponse(
            s,
            req,
            errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Restored source (${totalBytes} B) exceeds maxSourceBytes (${limits.maxSourceBytes})`, s)
          );
        }
        const checked = checkCandidate(restoredDefs, s);
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "restore",
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked.diagnostics.slice(0, limits.maxDiagnostics),
            guidance: checked.diagnostics.slice(0, limits.maxDiagnostics).map((d) => idx.diagnoseWithContract(d, void 0, current.revision)),
            error: {
              code: checked.status === "incomplete" ? "CHECK_INCOMPLETE" : "INVALID_RESTORE",
              message: "Restored definitions failed check()"
            }
          });
        }
        const snap = pushSnapshot(s, restoredDefs);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "restore",
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: restoredDefs
        });
      }
      if (req.operation === "export") {
        const exportedSource = buildExportSource(current.definitions);
        if (utf8ByteLength(exportedSource) > limits.maxExportBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "EXPORT_TOO_LARGE", "Exported source exceeds maxExportBytes", s);
        }
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "export",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          exportedSource,
          definitions: current.definitions
        };
      }
      if (req.operation === "inspect") {
        const checked = checkCandidate(current.definitions, s);
        const queryKind = req.arguments?.kind ?? "summary";
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "inspect",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          definitions: current.definitions,
          value: inspect(checked, { kind: queryKind })
        };
      }
      if (req.operation === "describe") {
        const idx = makeIndex(s);
        const symbol = req.arguments?.symbol;
        const queryText = req.arguments?.query;
        const domain = req.arguments?.domain;
        const includeFull = Boolean(req.arguments?.full);
        if (symbol) {
          const desc = idx.describeSymbol(symbol);
          if (!desc) {
            return errResp(req, sid, current.revision, "not_found", "SYMBOL_NOT_FOUND", `Symbol '${symbol}' not found`, s);
          }
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "describe",
            status: "ok",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            discovery: { compact: formatSymbolCompact(desc), ...includeFull ? { full: desc } : {} }
          };
        }
        if (queryText || domain) {
          const hits = idx.searchSymbols({ text: queryText, domain, limit: 8 });
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "describe",
            status: "ok",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            discovery: { compact: formatSearchHitsCompact(hits), ...includeFull ? { full: hits } : {} }
          };
        }
        const mods = idx.listModules();
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "describe",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          discovery: { compact: formatModulesCompact(mods), ...includeFull ? { full: mods } : {} }
        };
      }
      if (req.operation === "define" || req.operation === "replace" || req.operation === "delete") {
        if (req.operation === "delete") {
          const name = String(req.arguments?.name ?? "");
          const exists = current.definitions.some((d) => d.name === name);
          if (!exists) {
            return errResp(req, sid, current.revision, "not_found", "DEFINITION_NOT_FOUND", `Definition '${name}' not found`, s);
          }
          const nextDefs2 = current.definitions.filter((d) => d.name !== name);
          const checked2 = checkCandidate(nextDefs2, s);
          if (checked2.status !== "valid") {
            const idx = makeIndex(s);
            return {
              requestId: req.requestId,
              sessionId: sid,
              operation: "delete",
              status: "validation_error",
              revision: current.revision,
              committed: false,
              canUndo: s.historyIndex > 0,
              canRedo: s.historyIndex < s.history.length - 1,
              diagnostics: checked2.diagnostics,
              guidance: checked2.diagnostics.map((d) => idx.diagnoseWithContract(d, void 0, current.revision))
            };
          }
          const snap2 = pushSnapshot(s, nextDefs2);
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "delete",
            status: "ok",
            revision: snap2.revision,
            generation: snap2.generation,
            contentHash: snap2.contentHash,
            committed: true,
            commitStatus: "committed",
            hostEffectStatus: "none",
            effectsAdded: 0,
            canUndo: s.historyIndex > 0,
            canRedo: false,
            definitions: nextDefs2
          });
        }
        const rawSource = String(req.arguments?.source ?? "");
        if (utf8ByteLength(rawSource) > limits.maxSourceBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Definition exceeds maxSourceBytes (${limits.maxSourceBytes})`, s);
        }
        const parsedDef = parseDefinitionHeader(rawSource);
        if (!parsedDef.ok) {
          return errResp(req, sid, current.revision, "validation_error", "INVALID_DEFINITION", parsedDef.message, s);
        }
        const existingIdx = current.definitions.findIndex((d) => d.name === parsedDef.name && d.kind === parsedDef.kind);
        if (req.operation === "define" && existingIdx !== -1) {
          return errResp(req, sid, current.revision, "validation_error", "DUPLICATE_DEFINITION", `Definition '${parsedDef.name}' already exists; use 'replace'`, s);
        }
        if (req.operation === "replace" && existingIdx === -1) {
          return errResp(req, sid, current.revision, "not_found", "DEFINITION_NOT_FOUND", `Definition '${parsedDef.name}' does not exist to replace`, s);
        }
        if (req.operation === "define" && current.definitions.length >= limits.maxDefinitions) {
          return errResp(req, sid, current.revision, "resource_exhausted", "DEFINITION_LIMIT", `Reached maxDefinitions (${limits.maxDefinitions})`, s);
        }
        const newDef = { name: parsedDef.name, kind: parsedDef.kind, source: parsedDef.source };
        const nextDefs = req.operation === "replace" ? current.definitions.map((d, i) => i === existingIdx ? newDef : d) : [...current.definitions, newDef];
        const totalBytes = utf8ByteLength(buildModuleSource(nextDefs));
        if (totalBytes > limits.maxSourceBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Session source (${totalBytes} B) exceeds maxSourceBytes (${limits.maxSourceBytes})`, s);
        }
        const checked = checkCandidate(nextDefs, s);
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: req.operation,
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked.diagnostics.slice(0, limits.maxDiagnostics),
            guidance: checked.diagnostics.slice(0, limits.maxDiagnostics).map((d) => idx.diagnoseWithContract(d, void 0, current.revision))
          };
        }
        const snap = pushSnapshot(s, nextDefs);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: req.operation,
          status: "ok",
          revision: snap.revision,
          generation: snap.generation,
          contentHash: snap.contentHash,
          committed: true,
          commitStatus: "committed",
          hostEffectStatus: "none",
          effectsAdded: 0,
          canUndo: s.historyIndex > 0,
          canRedo: false,
          definitions: nextDefs
        });
      }
      if (req.operation === "check" || req.operation === "eval" || req.operation === "plan") {
        const expr = req.arguments?.expr !== void 0 ? String(req.arguments.expr) : void 0;
        if (expr !== void 0 && utf8ByteLength(expr) > limits.maxSourceBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "SOURCE_TOO_LARGE", `Expression exceeds maxSourceBytes (${limits.maxSourceBytes})`, s);
        }
        if (req.operation === "check") {
          const checked2 = expr !== void 0 ? inferExprTypeAndCheck(current.definitions, expr, s.manifest, s.libraries).checked : checkCandidate(current.definitions, s);
          const idx = makeIndex(s);
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "check",
            status: checked2.status === "valid" ? "ok" : "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked2.diagnostics,
            guidance: checked2.diagnostics.map((d) => idx.diagnoseWithContract(d, void 0, current.revision))
          };
        }
        if (req.operation === "plan") {
          const eventName = String(req.arguments?.event ?? "");
          const payload = req.arguments?.payload ?? null;
          const state = req.arguments?.state ?? null;
          const execute = Boolean(req.arguments?.execute);
          const checked2 = checkCandidate(current.definitions, s);
          if (checked2.status !== "valid") {
            const idx = makeIndex(s);
            return {
              requestId: req.requestId,
              sessionId: sid,
              operation: "plan",
              status: "validation_error",
              revision: current.revision,
              committed: false,
              canUndo: s.historyIndex > 0,
              canRedo: s.historyIndex < s.history.length - 1,
              diagnostics: checked2.diagnostics,
              guidance: checked2.diagnostics.map((d) => idx.diagnoseWithContract(d, void 0, current.revision))
            };
          }
          const planned2 = plan(checked2, eventName, payload, state);
          if (!planned2.ok) {
            const isResource = planned2.error.code === "FUEL_EXHAUSTED" || planned2.error.code === "ALLOCATION_LIMIT" || planned2.error.code === "CALL_DEPTH_EXCEEDED";
            return {
              requestId: req.requestId,
              sessionId: sid,
              operation: "plan",
              status: isResource ? "resource_exhausted" : "validation_error",
              revision: current.revision,
              committed: false,
              canUndo: s.historyIndex > 0,
              canRedo: s.historyIndex < s.history.length - 1,
              metrics: planned2.metrics,
              error: { code: planned2.error.code, message: planned2.error.message }
            };
          }
          let effectOutcome = void 0;
          if (execute) {
            if (!s.grants || !s.executors) {
              return {
                requestId: req.requestId,
                sessionId: sid,
                operation: "plan",
                status: "host_effect_error",
                revision: current.revision,
                committed: false,
                canUndo: s.historyIndex > 0,
                canRedo: s.historyIndex < s.history.length - 1,
                value: planned2.state,
                actions: planned2.actions,
                actionSpans: planned2.actionSpans,
                metrics: planned2.metrics,
                error: { code: "NO_HOST_GRANTS", message: "Host execution requested without configured HostGrants/executors" }
              };
            }
            effectOutcome = run(planned2, s.manifest, s.grants, s.executors);
            if (s.effectLedger.length >= limits.maxEffectLedger) s.effectLedger.shift();
            s.effectLedger.push({
              requestId: req.requestId,
              revision: current.revision,
              executedCount: effectOutcome.executedCount,
              status: effectOutcome.status
            });
          }
          const hostEffectStatus = !execute ? planned2.actions.length > 0 ? "planned" : "none" : effectOutcome.status === "ok" ? "ok" : effectOutcome.status === "denied" ? "denied" : effectOutcome.status === "partial_failure" ? "partial_failure" : "failed";
          return cacheResponse(s, req, {
            requestId: req.requestId,
            sessionId: sid,
            operation: "plan",
            status: effectOutcome && effectOutcome.status !== "ok" ? "host_effect_error" : "ok",
            revision: current.revision,
            generation: current.generation,
            contentHash: current.contentHash,
            committed: false,
            commitStatus: "unchanged",
            hostEffectStatus,
            effectsAdded: effectOutcome ? effectOutcome.executedCount : 0,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            value: planned2.state,
            actions: planned2.actions,
            actionSpans: planned2.actionSpans,
            effectOutcome,
            metrics: planned2.metrics
          });
        }
        if (!expr || expr.trim().length === 0) {
          return errResp(req, sid, current.revision, "validation_error", "EMPTY_EXPR", "Expected expression to evaluate", s);
        }
        const { checked, inferredType } = inferExprTypeAndCheck(current.definitions, expr, s.manifest, s.libraries);
        if (checked.status !== "valid") {
          const idx = makeIndex(s);
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "eval",
            status: "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            diagnostics: checked.diagnostics.slice(0, limits.maxDiagnostics),
            guidance: checked.diagnostics.slice(0, limits.maxDiagnostics).map((d) => idx.diagnoseWithContract(d, void 0, current.revision))
          };
        }
        const planned = plan(checked, "__repl_eval", null, null);
        if (!planned.ok) {
          const isResource = planned.error.code === "FUEL_EXHAUSTED" || planned.error.code === "ALLOCATION_LIMIT" || planned.error.code === "CALL_DEPTH_EXCEEDED" || planned.error.code === "LIST_TOO_LONG" || planned.error.code === "STATE_TOO_LARGE";
          return {
            requestId: req.requestId,
            sessionId: sid,
            operation: "eval",
            status: isResource ? "resource_exhausted" : "validation_error",
            revision: current.revision,
            committed: false,
            canUndo: s.historyIndex > 0,
            canRedo: s.historyIndex < s.history.length - 1,
            metrics: planned.metrics,
            error: { code: planned.error.code, message: planned.error.message }
          };
        }
        const resultValue = planned.actions.length > 0 ? planned.actions : planned.state;
        const resultBytes = utf8ByteLength(JSON.stringify(resultValue) ?? "");
        if (resultBytes > limits.maxRetainedResultBytes) {
          return errResp(req, sid, current.revision, "resource_exhausted", "RESULT_TOO_LARGE", `Evaluated result (${resultBytes} B) exceeds maxRetainedResultBytes (${limits.maxRetainedResultBytes})`, s);
        }
        const explicitRole = req.arguments?.presentationRole;
        const presentation = resolvePresentation(resultValue, inferredType, presentationRegistry, s.grants, explicitRole);
        return cacheResponse(s, req, {
          requestId: req.requestId,
          sessionId: sid,
          operation: "eval",
          status: "ok",
          revision: current.revision,
          generation: current.generation,
          contentHash: current.contentHash,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          value: resultValue,
          typeString: inferredType ? typeToString(inferredType) : void 0,
          presentation,
          actions: planned.actions,
          actionSpans: planned.actionSpans,
          metrics: planned.metrics
        });
      }
      if (req.operation === "diff") {
        const targetIdx = Math.max(0, s.historyIndex - 1);
        const prev = s.history[targetIdx];
        const prevMap = new Map(prev.definitions.map((d) => [`${d.kind}:${d.name}`, d.source]));
        const curMap = new Map(current.definitions.map((d) => [`${d.kind}:${d.name}`, d.source]));
        const added = [];
        const removed = [];
        const changed = [];
        for (const [k, src] of curMap) {
          if (!prevMap.has(k)) added.push(k);
          else if (prevMap.get(k) !== src) changed.push(k);
        }
        for (const k of prevMap.keys()) {
          if (!curMap.has(k)) removed.push(k);
        }
        return {
          requestId: req.requestId,
          sessionId: sid,
          operation: "diff",
          status: "ok",
          revision: current.revision,
          committed: false,
          canUndo: s.historyIndex > 0,
          canRedo: s.historyIndex < s.history.length - 1,
          diff: { added, removed, changed }
        };
      }
      return errResp(req, sid, current.revision, "unsupported_operation", "UNSUPPORTED_OPERATION", `Unsupported operation '${String(req.operation)}'`, s);
    }
  };
}

// exhibit/console-worker.ts
var manager = createSessionManager();
function handleConsoleWorkerRequest(req) {
  return manager.handle(req);
}
if (typeof self !== "undefined" && typeof self.postMessage === "function") {
  self.onmessage = (ev) => {
    const data = ev.data;
    if (data && typeof data === "object" && data.type === "run" && data.payload && data.id !== void 0) {
      const res2 = handleConsoleWorkerRequest(data.payload);
      self.postMessage({ type: "result", id: data.id, value: res2 });
      return;
    }
    const res = handleConsoleWorkerRequest(data);
    self.postMessage(res);
  };
}

// exhibit/lib/audio-gate.ts
function err(code, message) {
  return { ok: false, error: { code, message: message ?? code } };
}
function createAudioGate(options) {
  if (!options || typeof options.createEngine !== "function") return err("AUDIO_NO_FACTORY");
  const maxNotes = options.maxNotes === void 0 ? 256 : options.maxNotes;
  const maxNotesPerTick = options.maxNotesPerTick === void 0 ? 16 : options.maxNotesPerTick;
  if (!Number.isSafeInteger(maxNotes) || maxNotes < 1) return err("AUDIO_MAX_NOTES");
  if (!Number.isSafeInteger(maxNotesPerTick) || maxNotesPerTick < 1) return err("AUDIO_MAX_PER_TICK");
  let state = "muted";
  let engine = null;
  let factoryCalls = 0;
  let notesScheduled = 0;
  let clockHandle = null;
  function scheduleOnset(onset, note) {
    if (state !== "enabled" || !engine) return err("AUDIO_NOT_ENABLED");
    if (notesScheduled >= maxNotes) return err("AUDIO_NOTE_BUDGET");
    if (!note || typeof note !== "object") return err("AUDIO_NOTE_SHAPE");
    if (typeof note.hz !== "number" || !Number.isFinite(note.hz) || note.hz <= 0 || note.hz > 2e4) {
      return err("AUDIO_HZ_INVALID");
    }
    engine.scheduleNote({ hz: note.hz, at: onset, duration: note.duration, gain: note.gain });
    notesScheduled += 1;
    return { ok: true, notesScheduled };
  }
  const gate = {
    state: () => state,
    factoryCalls: () => factoryCalls,
    notesScheduled: () => notesScheduled,
    enable(gestureEvent) {
      if (state === "disposed") return err("AUDIO_DISPOSED");
      if (state === "enabled") return { ok: true, state, alreadyEnabled: true };
      if (!gestureEvent || gestureEvent.isTrusted !== true) return err("AUDIO_GESTURE_NOT_TRUSTED");
      factoryCalls += 1;
      try {
        engine = options.createEngine();
      } catch {
        engine = null;
        return err("AUDIO_ENGINE_FACTORY_FAILED");
      }
      if (!engine || typeof engine.scheduleNote !== "function" || typeof engine.dispose !== "function") {
        engine = null;
        return err("AUDIO_ENGINE_SHAPE");
      }
      state = "enabled";
      return { ok: true, state };
    },
    disable() {
      if (state === "disposed") return err("AUDIO_DISPOSED");
      if (state === "muted") return { ok: true, state };
      try {
        engine?.stopAll?.();
      } catch {
      }
      try {
        engine?.dispose();
      } catch {
      }
      engine = null;
      state = "muted";
      return { ok: true, state };
    },
    attachClock(clock, noteMapper) {
      if (!clock || typeof clock.attach !== "function") return err("AUDIO_CLOCK_SHAPE");
      if (typeof noteMapper !== "function") return err("AUDIO_MAPPER_SHAPE");
      if (clockHandle) return err("AUDIO_ALREADY_ATTACHED");
      const res = clock.attach({
        id: "audio-gate",
        onFrame(frame) {
          if (state !== "enabled" || !engine) return;
          let notes;
          try {
            notes = noteMapper(frame) ?? [];
          } catch {
            return;
          }
          if (!Array.isArray(notes)) return;
          for (const n of notes.slice(0, maxNotesPerTick)) {
            const sRes = scheduleOnset(frame.t, n);
            if (!sRes.ok && sRes.error.code === "AUDIO_NOTE_BUDGET") break;
          }
        },
        onState(s) {
          if (!engine) return;
          if (s === "cancelled" || s === "finished") {
            try {
              engine.stopAll?.();
            } catch {
            }
          }
        }
      });
      if (!res.ok) return res;
      clockHandle = res.handle;
      return { ok: true };
    },
    detachClock() {
      if (clockHandle) {
        clockHandle.detach();
        clockHandle = null;
      }
      return { ok: true };
    },
    dispose() {
      if (state === "disposed") return { ok: true, alreadyDisposed: true };
      if (engine) {
        try {
          engine.stopAll?.();
        } catch {
        }
        try {
          engine.dispose();
        } catch {
        }
        engine = null;
      }
      if (clockHandle) {
        clockHandle.detach();
        clockHandle = null;
      }
      state = "disposed";
      return { ok: true };
    }
  };
  return { ok: true, gate: Object.freeze(gate) };
}

// exhibit/lib/bounded-runner.ts
var MAX_PAYLOAD_BYTES = 65536;
var MAX_DEPTH = 8;
function err2(code, message) {
  return { ok: false, error: { code, message: message ?? code } };
}
function isBoundedPlainData(v, depth = 0, seen = /* @__PURE__ */ new Set()) {
  if (depth > MAX_DEPTH) return false;
  if (v === null) return true;
  const t = typeof v;
  if (t === "boolean") return true;
  if (t === "number") return Number.isFinite(v);
  if (t === "string") return v.length <= 16384;
  if (t !== "object") return false;
  const obj = v;
  if (seen.has(obj)) return false;
  seen.add(obj);
  let ok = false;
  if (Array.isArray(obj)) {
    ok = obj.every((item) => isBoundedPlainData(item, depth + 1, seen));
  } else {
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      seen.delete(obj);
      return false;
    }
    const rec = obj;
    ok = Object.keys(rec).every((k) => k.length <= 64 && isBoundedPlainData(rec[k], depth + 1, seen));
  }
  seen.delete(obj);
  return ok;
}
function createBoundedRunner(options) {
  if (!options || typeof options.createWorker !== "function") return err2("RUNNER_NO_FACTORY");
  const timeoutMs = options.timeoutMs === void 0 ? 2e3 : options.timeoutMs;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return err2("RUNNER_TIMEOUT_INVALID");
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((h) => clearTimeout(h));
  let worker = null;
  let pending = null;
  let nextId = 1;
  let protocolViolations = 0;
  let terminatedWorkers = 0;
  let disposed = false;
  function settle(result) {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimer(p.timer);
    p.resolve(result);
  }
  function terminate(reasonCode, message) {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimer(p.timer);
    if (worker) {
      try {
        worker.terminate();
      } catch {
      }
      terminatedWorkers += 1;
      worker = null;
    }
    p.resolve(err2(reasonCode, message));
  }
  function ensureWorker() {
    if (worker) return worker;
    const w = options.createWorker();
    if (!w || typeof w.postMessage !== "function" || typeof w.terminate !== "function") {
      throw new Error("RUNNER_WORKER_SHAPE");
    }
    w.onmessage = (ev) => {
      const msg = ev && typeof ev === "object" && "data" in ev ? ev.data : ev;
      if (!pending) return;
      if (!msg || typeof msg !== "object" || msg.id !== pending.id) {
        protocolViolations += 1;
        return;
      }
      if (msg.type === "result") {
        settle({ ok: true, value: msg.value });
      } else if (msg.type === "error") {
        settle(err2(`WORKER_ERROR:${String(msg.code ?? "UNKNOWN")}`, String(msg.message ?? "")));
      } else {
        protocolViolations += 1;
      }
    };
    w.onerror = (e) => {
      if (!pending) return;
      const msg = e && typeof e === "object" && "message" in e ? String(e.message) : "worker error";
      settle(err2("WORKER_CRASH", msg));
    };
    worker = w;
    return w;
  }
  const runner = {
    run(payload) {
      if (disposed) return Promise.resolve(err2("RUNNER_DISPOSED"));
      if (pending) return Promise.resolve(err2("RUNNER_BUSY"));
      if (!isBoundedPlainData(payload)) return Promise.resolve(err2("RUNNER_PAYLOAD_UNCLONABLE"));
      let size = 0;
      try {
        size = JSON.stringify(payload).length;
      } catch {
        return Promise.resolve(err2("RUNNER_PAYLOAD_UNCLONABLE"));
      }
      if (size > MAX_PAYLOAD_BYTES) return Promise.resolve(err2("RUNNER_PAYLOAD_TOO_LARGE"));
      const id = nextId;
      nextId += 1;
      return new Promise((resolve) => {
        const timer = setTimer(() => {
          terminate("WORKER_TIMEOUT", `budget ${timeoutMs}ms exceeded`);
        }, timeoutMs);
        pending = { id, resolve, timer };
        try {
          ensureWorker().postMessage({ type: "run", id, payload });
        } catch (e) {
          terminate("WORKER_LAUNCH_FAILED", e instanceof Error ? e.message : String(e));
        }
      });
    },
    cancel() {
      if (!pending) return err2("RUNNER_NOTHING_TO_CANCEL");
      terminate("WORKER_CANCELLED", "cancelled by host");
      return { ok: true };
    },
    state: () => disposed ? "disposed" : pending ? "running" : "idle",
    protocolViolations: () => protocolViolations,
    terminatedWorkers: () => terminatedWorkers,
    dispose() {
      if (disposed) return { ok: true };
      disposed = true;
      terminate("RUNNER_DISPOSED", "runner disposed");
      if (worker) {
        try {
          worker.terminate();
        } catch {
        }
        terminatedWorkers += 1;
        worker = null;
      }
      return { ok: true };
    }
  };
  return { ok: true, runner: Object.freeze(runner) };
}

// exhibit/lib/console-keys.ts
function handleConsoleKeydown(ev, controls) {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  const tag = ev.target?.tagName?.toUpperCase();
  if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT" || ev.target?.isContentEditable) return null;
  if (ev.code === "Space" || ev.key === " ") {
    ev.preventDefault?.();
    if (controls.isPlaying()) {
      controls.onPause();
      return "pause";
    }
    controls.onPlay();
    return "play";
  }
  if (ev.code === "KeyS" || ev.key === "s" || ev.key === "S") {
    ev.preventDefault?.();
    controls.onStop();
    return "stop";
  }
  if (ev.code === "KeyR" || ev.key === "r" || ev.key === "R") {
    ev.preventDefault?.();
    controls.onReset();
    return "reset";
  }
  return null;
}

// exhibit/lib/lookahead-scheduler.ts
function beatToSeconds(beat, bpm) {
  return beat * 60 / bpm;
}
function secondsToBeat(sec, bpm) {
  return sec * bpm / 60;
}
function createLookaheadScheduler(opts) {
  let currentBpm = Math.max(20, Math.min(600, opts.bpm));
  let total = Math.max(0.25, opts.totalBeats);
  let activeNotes = opts.notes.slice();
  const lookaheadSec = opts.lookaheadSec ?? 0.12;
  const maxNotesPerTick = Math.max(1, opts.maxNotesPerTick ?? 32);
  const maxSessionNotes = Math.max(1, opts.maxSessionNotes ?? 512);
  const transitionPolicy = opts.transitionPolicy ?? "truncate";
  const sessionId = opts.sessionId ?? "default";
  let st = "ready";
  let gen = 1;
  let anchorAudioSec = 0;
  let anchorBeat = 0;
  let cursorBeat = 0;
  let scheduledCount = 0;
  const scheduledNotes = /* @__PURE__ */ new Map();
  let pendingReplacement = null;
  function beatAt(audioNowSec) {
    if (st !== "playing") return anchorBeat;
    const elapsedSec = Math.max(0, audioNowSec - anchorAudioSec);
    return anchorBeat + secondsToBeat(elapsedSec, currentBpm);
  }
  return {
    state: () => st,
    bpm: () => currentBpm,
    generation: () => gen,
    currentBeat: () => anchorBeat,
    totalBeats: () => total,
    scheduledCount: () => scheduledCount,
    pendingBoundaryBeat: () => pendingReplacement ? pendingReplacement.boundaryBeat : null,
    setNotes(notes, totalBeats) {
      activeNotes = notes.slice();
      total = Math.max(0.25, totalBeats);
      scheduledNotes.clear();
      pendingReplacement = null;
    },
    queueReplacement(notes, totalBeats, boundaryBeats) {
      if (!Number.isFinite(totalBeats) || totalBeats <= 0 || !Number.isFinite(boundaryBeats) || boundaryBeats <= 0) {
        return false;
      }
      if (st === "finished" || st === "cancelled" || anchorBeat >= total) {
        return false;
      }
      let nextBoundary = Math.ceil(Math.max(cursorBeat, anchorBeat) / boundaryBeats) * boundaryBeats;
      if (nextBoundary <= anchorBeat) {
        nextBoundary += boundaryBeats;
      }
      const effectiveBoundary = Math.min(nextBoundary, total);
      pendingReplacement = {
        notes: notes.slice(),
        totalBeats,
        boundaryBeat: effectiveBoundary
      };
      if (st === "playing" && transitionPolicy === "truncate" && opts.engine.cancelAfter) {
        const boundarySec = anchorAudioSec + beatToSeconds(Math.max(0, effectiveBoundary - anchorBeat), currentBpm);
        opts.engine.cancelAfter(boundarySec, { sessionId, genBelow: gen + 1, truncateActive: true });
      }
      return true;
    },
    setTempo(nextBpm, audioNowSec) {
      const clamped = Math.max(20, Math.min(600, nextBpm));
      if (st === "playing") {
        anchorBeat = beatAt(audioNowSec);
        anchorAudioSec = audioNowSec;
      }
      currentBpm = clamped;
    },
    play(audioNowSec) {
      if (st === "finished" || st === "cancelled") {
        anchorBeat = 0;
        cursorBeat = 0;
        scheduledNotes.clear();
      }
      anchorAudioSec = audioNowSec;
      st = "playing";
    },
    pause(audioNowSec) {
      if (st !== "playing") return;
      const pauseBeat = beatAt(audioNowSec);
      anchorBeat = pauseBeat;
      cursorBeat = pauseBeat;
      st = "paused";
      opts.engine.stopAll();
      for (const [idx, onset] of scheduledNotes.entries()) {
        if (onset >= pauseBeat) {
          scheduledNotes.delete(idx);
        }
      }
    },
    resume(audioNowSec) {
      if (st !== "paused") return;
      anchorAudioSec = audioNowSec;
      st = "playing";
    },
    stop() {
      st = "cancelled";
      pendingReplacement = null;
      opts.engine.stopAll();
    },
    reset() {
      st = "ready";
      anchorBeat = 0;
      anchorAudioSec = 0;
      cursorBeat = 0;
      scheduledNotes.clear();
      pendingReplacement = null;
      opts.engine.stopAll();
    },
    tick(audioNowSec) {
      if (st !== "playing") {
        return { beat: anchorBeat, finished: st === "finished", scheduledThisTick: 0, deferredThisTick: 0, limitExhausted: null };
      }
      const prevAnchorBeat = anchorBeat;
      const prevAnchorAudioSec = anchorAudioSec;
      let nowBeat = beatAt(audioNowSec);
      anchorBeat = nowBeat;
      anchorAudioSec = audioNowSec;
      if (pendingReplacement && nowBeat >= pendingReplacement.boundaryBeat) {
        const boundarySec = prevAnchorAudioSec + beatToSeconds(Math.max(0, pendingReplacement.boundaryBeat - prevAnchorBeat), currentBpm);
        gen += 1;
        if (transitionPolicy === "truncate") {
          if (opts.engine.cancelAfter) {
            opts.engine.cancelAfter(boundarySec, { sessionId, genBelow: gen, truncateActive: true });
          } else {
            opts.engine.stopAll();
          }
        }
        const overshootBeats = Math.max(0, nowBeat - pendingReplacement.boundaryBeat);
        activeNotes = pendingReplacement.notes.slice();
        total = Math.max(0.25, pendingReplacement.totalBeats);
        scheduledNotes.clear();
        anchorBeat = overshootBeats;
        anchorAudioSec = audioNowSec;
        cursorBeat = 0;
        nowBeat = overshootBeats;
        pendingReplacement = null;
      }
      const baseEndBeat = Math.min(total, nowBeat + secondsToBeat(lookaheadSec, currentBpm));
      const windowEndBeat = pendingReplacement ? Math.min(baseEndBeat, pendingReplacement.boundaryBeat) : baseEndBeat;
      const eligible = [];
      for (let i = 0; i < activeNotes.length; i++) {
        if (scheduledNotes.has(i)) continue;
        const n = activeNotes[i];
        const onset = n.onsetBeat.n / n.onsetBeat.d;
        if (onset >= cursorBeat && onset < windowEndBeat) {
          eligible.push({ idx: i, note: n, onset });
        }
      }
      eligible.sort((a, b) => a.onset - b.onset || a.idx - b.idx);
      let scheduledThisTick = 0;
      let deferredThisTick = 0;
      let limitExhausted = null;
      let earliestDeferredOnset = windowEndBeat;
      for (let k = 0; k < eligible.length; k++) {
        if (scheduledCount >= maxSessionNotes) {
          limitExhausted = "max_session_notes";
          deferredThisTick = eligible.length - k;
          earliestDeferredOnset = windowEndBeat;
          break;
        }
        if (scheduledThisTick >= maxNotesPerTick) {
          limitExhausted = "max_notes_per_tick";
          deferredThisTick = eligible.length - k;
          earliestDeferredOnset = eligible[k].onset;
          break;
        }
        const { idx, note, onset } = eligible[k];
        scheduledNotes.set(idx, onset);
        const delaySec = Math.max(0, beatToSeconds(onset - nowBeat, currentBpm));
        let noteDurBeats = note.durBeat.n / note.durBeat.d;
        if (transitionPolicy === "truncate" && pendingReplacement && onset + noteDurBeats > pendingReplacement.boundaryBeat) {
          noteDurBeats = Math.max(0.02, pendingReplacement.boundaryBeat - onset);
        }
        const durSec = Math.max(0.02, beatToSeconds(noteDurBeats, currentBpm));
        opts.engine.scheduleNoteAt({
          hz: note.hz,
          atSec: audioNowSec + delaySec,
          durSec,
          gain: note.gain,
          waveform: note.waveform,
          sessionId,
          gen
        });
        scheduledThisTick++;
        scheduledCount++;
      }
      cursorBeat = limitExhausted === "max_notes_per_tick" ? Math.min(windowEndBeat, earliestDeferredOnset) : windowEndBeat;
      if (nowBeat >= total && !pendingReplacement) {
        st = "finished";
        return { beat: total, finished: true, scheduledThisTick, deferredThisTick, limitExhausted };
      }
      return { beat: nowBeat, finished: false, scheduledThisTick, deferredThisTick, limitExhausted };
    }
  };
}

// exhibit/lib/safe-dom.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var HEX_COLOR_RE5 = /^#[0-9a-fA-F]{6}$/;
var SAFE_DOM_CAPS = {
  maxElements: 500,
  maxPathPoints: 256,
  maxTextChars: 64,
  maxCoordAbs: 1e5
};
function err3(code, message) {
  return { ok: false, error: { code, message: message ?? code } };
}
function checkSafeColor(value) {
  if (typeof value !== "string") return err3("SVG_INVALID_COLOR", "Color must be string");
  if (value === "none" || HEX_COLOR_RE5.test(value)) {
    return { ok: true, value };
  }
  return err3("SVG_INVALID_COLOR", `Color '${value}' must be #rrggbb or 'none'`);
}
function checkSafeText(value) {
  if (typeof value !== "string") return err3("SVG_INVALID_TEXT", "Text must be string");
  if (value.length > SAFE_DOM_CAPS.maxTextChars) {
    return err3("SVG_TEXT_LIMIT", `Text exceeds ${SAFE_DOM_CAPS.maxTextChars} chars`);
  }
  return { ok: true, value };
}
var ALLOWED_TAGS = /* @__PURE__ */ new Set(["line", "circle", "rect", "polyline", "polygon", "path", "text", "g"]);
var ALLOWED_ATTRS = {
  line: /* @__PURE__ */ new Set(["x1", "y1", "x2", "y2", "stroke", "stroke-width", "stroke-linecap", "className", "actionIndex"]),
  circle: /* @__PURE__ */ new Set(["cx", "cy", "r", "stroke", "fill", "stroke-width", "fill-opacity", "className", "actionIndex"]),
  rect: /* @__PURE__ */ new Set(["x", "y", "width", "height", "stroke", "fill", "stroke-width", "fill-opacity", "className", "actionIndex"]),
  polyline: /* @__PURE__ */ new Set(["points", "stroke", "fill", "stroke-width", "stroke-linecap", "className", "actionIndex"]),
  polygon: /* @__PURE__ */ new Set(["points", "stroke", "fill", "stroke-width", "transform", "className", "actionIndex"]),
  path: /* @__PURE__ */ new Set(["segments", "stroke", "fill", "stroke-width", "stroke-linecap", "className", "actionIndex"]),
  text: /* @__PURE__ */ new Set(["x", "y", "fill", "font-size", "content", "className", "actionIndex"]),
  g: /* @__PURE__ */ new Set(["id", "transform", "className", "actionIndex"])
};
var COLOR_ATTRS = /* @__PURE__ */ new Set(["stroke", "fill"]);
var NUM_ATTRS = /* @__PURE__ */ new Set(["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "stroke-width", "fill-opacity", "font-size"]);
var SAFE_TRANSFORM_RE = /^(?:(?:translate|scale|rotate)\(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)*\s*\)\s*)+$/;
var SAFE_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/;
var SAFE_CLASS_RE = /^[a-zA-Z0-9 _-]{1,64}$/;
function checkFiniteNum(v, name) {
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > SAFE_DOM_CAPS.maxCoordAbs) return null;
  if ((name === "r" || name === "width" || name === "height" || name === "stroke-width" || name === "font-size") && v < 0) return null;
  return v;
}
function buildPointsAttr(kind, value) {
  if (!Array.isArray(value) || value.length < 2 || value.length > SAFE_DOM_CAPS.maxPathPoints) return null;
  const pts = [];
  for (const p of value) {
    if (!p || typeof p !== "object") return null;
    const x = checkFiniteNum(p.x, "x");
    const y = checkFiniteNum(p.y, "y");
    if (x === null || y === null) return null;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return kind === "points" ? pts.join(" ") : `M${pts.join("L")}`;
}
function validateSvgScene(scene) {
  if (!scene || typeof scene !== "object") return err3("SVG_SCENE_INVALID");
  if (checkFiniteNum(scene.width, "width") === null || checkFiniteNum(scene.height, "height") === null) {
    return err3("SVG_DIMENSIONS_INVALID");
  }
  const bg = checkSafeColor(scene.background);
  if (!bg.ok) return bg;
  if (!Array.isArray(scene.elements)) return err3("SVG_ELEMENTS_INVALID");
  if (scene.elements.length > SAFE_DOM_CAPS.maxElements) {
    return err3("SVG_ELEMENT_LIMIT", `Element count ${scene.elements.length} exceeds ${SAFE_DOM_CAPS.maxElements}`);
  }
  for (const el of scene.elements) {
    if (!el || typeof el !== "object" || !ALLOWED_TAGS.has(el.type)) {
      return err3("SVG_UNKNOWN_ELEMENT", `Unsupported element '${String(el?.type)}'`);
    }
    const allowed = ALLOWED_ATTRS[el.type];
    for (const key of Object.keys(el)) {
      if (key === "type") continue;
      if (!allowed.has(key)) return err3("SVG_ATTR_FORBIDDEN", `Forbidden attribute '${key}' on <${el.type}>`);
      const val = el[key];
      if (val === void 0) continue;
      if (COLOR_ATTRS.has(key)) {
        const c = checkSafeColor(val);
        if (!c.ok) return c;
      } else if (NUM_ATTRS.has(key)) {
        if (checkFiniteNum(val, key) === null) return err3("SVG_ATTR_INVALID", `Invalid numeric attribute '${key}'`);
      } else if (key === "points" || key === "segments") {
        if (buildPointsAttr(key, val) === null) return err3("SVG_POINTS_INVALID", `Invalid ${key} list`);
      } else if (key === "content") {
        const t = checkSafeText(val);
        if (!t.ok) return t;
      } else if (key === "stroke-linecap") {
        if (val !== "round" && val !== "butt" && val !== "square") return err3("SVG_ATTR_INVALID", "Invalid stroke-linecap");
      } else if (key === "transform") {
        if (typeof val !== "string" || !SAFE_TRANSFORM_RE.test(val)) return err3("SVG_ATTR_INVALID", "Invalid transform");
      } else if (key === "id") {
        if (typeof val !== "string" || !SAFE_ID_RE.test(val)) return err3("SVG_ATTR_INVALID", "Invalid id");
      } else if (key === "className") {
        if (typeof val !== "string" || !SAFE_CLASS_RE.test(val)) return err3("SVG_ATTR_INVALID", "Invalid className");
      } else if (key === "actionIndex") {
        if (typeof val !== "number" || !Number.isSafeInteger(val) || val < 0) return err3("SVG_ATTR_INVALID", "Invalid actionIndex");
      }
    }
  }
  return { ok: true, count: scene.elements.length };
}
function renderSceneDom(container, scene, doc, opts) {
  if (!container || typeof container.replaceChildren !== "function") return err3("DOM_CONTAINER");
  if (!doc || typeof doc.createElementNS !== "function" || typeof doc.createTextNode !== "function") return err3("DOM_DOCUMENT");
  const valid = validateSvgScene(scene);
  if (!valid.ok) return valid;
  const responsive = opts?.responsive ?? true;
  const vx = scene.viewBoxX ?? 0;
  const vy = scene.viewBoxY ?? 0;
  try {
    const root = doc.createElementNS(SVG_NS, "svg");
    root.setAttribute("viewBox", `${vx} ${vy} ${scene.width} ${scene.height}`);
    root.setAttribute("preserveAspectRatio", "xMidYMid meet");
    if (responsive) {
      root.setAttribute("width", "100%");
      root.setAttribute("role", "img");
    } else {
      root.setAttribute("width", String(scene.width));
      root.setAttribute("height", String(scene.height));
    }
    if (opts?.label) root.setAttribute("aria-label", opts.label);
    const bg = doc.createElementNS(SVG_NS, "rect");
    bg.setAttribute("x", String(vx));
    bg.setAttribute("y", String(vy));
    bg.setAttribute("width", String(scene.width));
    bg.setAttribute("height", String(scene.height));
    bg.setAttribute("fill", scene.background);
    root.appendChild(bg);
    for (const el of scene.elements) {
      const node = doc.createElementNS(SVG_NS, el.type);
      for (const [key, val] of Object.entries(el)) {
        if (key === "type" || val === void 0) continue;
        if (key === "points" || key === "segments") {
          node.setAttribute(key === "points" ? "points" : "d", buildPointsAttr(key, val));
        } else if (key === "content") {
          node.appendChild(doc.createTextNode(String(val)));
        } else if (key === "className") {
          node.setAttribute("class", String(val));
        } else if (key === "actionIndex") {
          node.setAttribute("data-action-index", String(val));
        } else if (NUM_ATTRS.has(key)) {
          node.setAttribute(key, val.toFixed(2));
        } else {
          node.setAttribute(key, String(val));
        }
      }
      root.appendChild(node);
    }
    container.replaceChildren(root);
    return { ok: true, root, count: valid.count };
  } catch (e) {
    return err3("DOM_CONSTRUCTION", e instanceof Error ? e.message : String(e));
  }
}

// exhibit/console.ts
var CONSOLE_DEMOS = [
  {
    id: "demo_01",
    title: "01. First Marks",
    subtitle: "Basic drawing & scene composition",
    source: demo_01_first_marks_default,
    event: "render",
    payload: { cx: 160, cy: 110 }
  },
  {
    id: "demo_02",
    title: "02. First Sounds",
    subtitle: "Notes, chords & instrument waveforms",
    source: demo_02_first_sounds_default,
    event: "render",
    payload: { tuning: "12-edo" }
  },
  {
    id: "demo_03",
    title: "03. Four Voices",
    subtitle: "Four-track musical arrangement & voice leading",
    source: demo_03_four_voices_default,
    event: "render",
    payload: { tempo: 120, tuning: "12-edo" }
  },
  {
    id: "demo_04",
    title: "04. Living Geometry",
    subtitle: "Harmonic oscillator orbit & procedural marks",
    source: demo_04_living_geometry_default,
    event: "render",
    payload: { steps: 18 }
  },
  {
    id: "demo_05",
    title: "05. Rhythm Made Visible",
    subtitle: "Single Euclidean pattern driving graphics & music",
    source: demo_05_rhythm_made_visible_default,
    event: "render",
    payload: { hits: 5, rotate_k: 0, reverse_pat: false, tuning: "12-edo" }
  },
  {
    id: "demo_06",
    title: "06. The Moving Machine",
    subtitle: "Stateful turtle stepper & console capabilities",
    source: demo_06_moving_machine_default,
    event: "step",
    payload: { turn: 45, speed: 36 },
    initialState: { x: 160, y: 110, heading: 0, step_count: 0 }
  }
];
var WORKER_TIMEOUT_MS = 1800;
function makeWorkerRunner() {
  const res = createBoundedRunner({
    timeoutMs: WORKER_TIMEOUT_MS,
    createWorker: () => {
      if (typeof Worker === "undefined") {
        return {
          onmessage: null,
          onerror: null,
          postMessage(msg) {
            const m = msg;
            const out = handleConsoleWorkerRequest(m.payload);
            queueMicrotask(() => this.onmessage?.({ data: { type: "result", id: m.id, value: out } }));
          },
          terminate() {
          }
        };
      }
      return new Worker("./console-worker.bundle.js", { type: "module" });
    }
  });
  return res.ok ? res.runner : null;
}
function asRat(v, fallbackN = 0, fallbackD = 1) {
  if (v && typeof v === "object") {
    const r = v;
    const n = typeof r.n === "number" ? r.n : r.num;
    const d = typeof r.d === "number" ? r.d : r.den;
    if (typeof n === "number" && typeof d === "number" && d > 0) {
      return { n: Math.trunc(n), d: Math.trunc(d) };
    }
  }
  return { n: fallbackN, d: fallbackD };
}
function normalizeWaveform(w) {
  if (w === "sine" || w === "triangle" || w === "square" || w === "sawtooth" || w === "noise") return w;
  return "triangle";
}
function extractScore(val) {
  if (!val || typeof val !== "object") return null;
  const obj = val;
  const score = obj.score && typeof obj.score === "object" ? obj.score : obj;
  if (!Array.isArray(score.tracks)) return null;
  const rawTempo = typeof score.tempo === "number" ? score.tempo : score.tempo_bpm;
  const bpm = typeof rawTempo === "number" && Number.isFinite(rawTempo) ? Math.max(20, Math.min(400, rawTempo)) : 120;
  const notes = [];
  let maxEndBeat = 4;
  for (const tr of score.tracks) {
    if (!tr || typeof tr !== "object") continue;
    const t = tr;
    const waveform = normalizeWaveform(t.instrument);
    const evs = Array.isArray(t.events) ? t.events : [];
    for (const ev of evs) {
      if (!ev || typeof ev !== "object") continue;
      const e = ev;
      const valRec = e.value && typeof e.value === "object" ? e.value : null;
      const hz = typeof e.hz === "number" && Number.isFinite(e.hz) ? e.hz : valRec && typeof valRec.step === "number" && Number.isFinite(valRec.step) ? 440 * Math.pow(2, valRec.step / 12) : 0;
      const rawVel = typeof e.vel === "number" && Number.isFinite(e.vel) ? e.vel : valRec && typeof valRec.value === "number" && Number.isFinite(valRec.value) ? valRec.value : 0.6;
      if (hz <= 0 || rawVel <= 0) continue;
      const onset = asRat(e.onset ?? e.at, 0, 1);
      const dur = asRat(e.duration ?? e.dur, 1, 4);
      const endBeat = onset.n / onset.d + dur.n / dur.d;
      if (endBeat > maxEndBeat) maxEndBeat = Math.ceil(endBeat);
      notes.push({
        hz,
        onsetBeat: onset,
        durBeat: dur,
        gain: Math.max(0.01, Math.min(0.45, rawVel * 0.28)),
        waveform
      });
    }
  }
  return { bpm, totalBeats: Math.max(4, maxEndBeat), notes };
}
function toSvgElements(rawList) {
  const out = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const r = item;
    const rawShape = r.shape ?? r.type;
    if (!rawShape) continue;
    const shape = rawShape === "group" ? "g" : rawShape;
    const fill = typeof r.fill === "string" && r.fill ? r.fill : void 0;
    const stroke = typeof r.stroke === "string" && r.stroke ? r.stroke : void 0;
    const sw = typeof r.strokeWidth === "number" ? r.strokeWidth : typeof r["stroke-width"] === "number" ? r["stroke-width"] : void 0;
    const fo = typeof r.opacity === "number" ? r.opacity : typeof r["fill-opacity"] === "number" ? r["fill-opacity"] : void 0;
    const tr = typeof r.transform === "string" && r.transform.trim().length > 0 ? r.transform.trim() : void 0;
    if (shape === "circle") {
      out.push({
        type: "circle",
        cx: Number(r.cx ?? 0),
        cy: Number(r.cy ?? 0),
        r: Number(r.r ?? 1),
        ...fill ? { fill } : {},
        ...stroke ? { stroke } : {},
        ...sw !== void 0 ? { "stroke-width": sw } : {},
        ...fo !== void 0 ? { "fill-opacity": fo } : {}
      });
    } else if (shape === "rect") {
      out.push({
        type: "rect",
        x: Number(r.x ?? 0),
        y: Number(r.y ?? 0),
        width: Number(r.width ?? 1),
        height: Number(r.height ?? 1),
        ...fill ? { fill } : {},
        ...stroke ? { stroke } : {},
        ...sw !== void 0 ? { "stroke-width": sw } : {},
        ...fo !== void 0 ? { "fill-opacity": fo } : {}
      });
    } else if (shape === "line") {
      out.push({
        type: "line",
        x1: Number(r.x1 ?? 0),
        y1: Number(r.y1 ?? 0),
        x2: Number(r.x2 ?? 0),
        y2: Number(r.y2 ?? 0),
        ...stroke ? { stroke } : {},
        ...sw !== void 0 ? { "stroke-width": sw } : {}
      });
    } else if (shape === "polyline") {
      out.push({
        type: "polyline",
        points: Array.isArray(r.points) ? r.points : [],
        ...fill ? { fill } : {},
        ...stroke ? { stroke } : {},
        ...sw !== void 0 ? { "stroke-width": sw } : {}
      });
    } else if (shape === "polygon") {
      out.push({
        type: "polygon",
        points: Array.isArray(r.points) ? r.points : [],
        ...fill ? { fill } : {},
        ...stroke ? { stroke } : {},
        ...sw !== void 0 ? { "stroke-width": sw } : {},
        ...tr ? { transform: tr } : {}
      });
    } else if (shape === "text") {
      out.push({
        type: "text",
        x: Number(r.x ?? 0),
        y: Number(r.y ?? 0),
        content: String(r.content ?? ""),
        ...fill ? { fill } : {},
        ...typeof r.size === "number" ? { "font-size": r.size } : typeof r["font-size"] === "number" ? { "font-size": r["font-size"] } : {}
      });
    }
  }
  return out;
}
function extractSceneFromValueAndActions(val, actions, priorElements) {
  if (val && typeof val === "object") {
    const obj = val;
    const sceneObj = obj.scene && typeof obj.scene === "object" ? obj.scene : obj;
    if (Array.isArray(sceneObj.elements)) {
      return {
        elements: toSvgElements(sceneObj.elements),
        width: typeof sceneObj.width === "number" ? sceneObj.width : 320,
        height: typeof sceneObj.height === "number" ? sceneObj.height : 220,
        background: typeof sceneObj.background === "string" && sceneObj.background ? sceneObj.background : "#ffffff"
      };
    }
  }
  if (actions && actions.length > 0) {
    const acc = [...priorElements];
    for (const act of actions) {
      const args = act.args;
      if (act.capability === "console.clear") {
        acc.length = 0;
      } else if (act.capability === "console.draw_circle") {
        acc.push({
          type: "circle",
          cx: Number(args[0]),
          cy: Number(args[1]),
          r: Number(args[2]),
          fill: String(args[3] ?? "#38bdf8"),
          stroke: "#0f172a",
          "stroke-width": 1.5
        });
      } else if (act.capability === "console.draw_rect") {
        acc.push({
          type: "rect",
          x: Number(args[0]),
          y: Number(args[1]),
          width: Number(args[2]),
          height: Number(args[3]),
          fill: String(args[4] ?? "#38bdf8"),
          stroke: "#0f172a",
          "stroke-width": 1.5
        });
      } else if (act.capability === "console.draw_line") {
        acc.push({
          type: "line",
          x1: Number(args[0]),
          y1: Number(args[1]),
          x2: Number(args[2]),
          y2: Number(args[3]),
          stroke: String(args[4] ?? "#f59e0b"),
          "stroke-width": 2.5
        });
      }
    }
    if (acc.length > 0) {
      return { elements: acc.slice(-200), width: 320, height: 220, background: "#ffffff" };
    }
  }
  return null;
}
function createWebAudioEngine(getCtx) {
  const activeNodes = /* @__PURE__ */ new Set();
  return {
    scheduleNoteAt(note) {
      const ctx = getCtx();
      if (!ctx || ctx.state !== "running") return;
      const start = Math.max(ctx.currentTime, note.atSec);
      const dur = Math.max(0.02, Math.min(4, note.durSec));
      const endSec = start + dur;
      const sessionId = note.sessionId ?? "default";
      const gen = note.gen ?? 1;
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(1e-4, start);
      gainNode.gain.linearRampToValueAtTime(note.gain, start + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(1e-4, endSec);
      gainNode.connect(ctx.destination);
      if (note.waveform === "noise") {
        const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * Math.min(dur, 0.25)));
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.sin(i * 12.9898) * 0.5;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gainNode);
        const entry2 = { node: src, startSec: start, endSec, gainNode, sessionId, gen };
        activeNodes.add(entry2);
        src.onended = () => {
          activeNodes.delete(entry2);
          gainNode.disconnect();
        };
        src.start(start);
        src.stop(endSec);
        return;
      }
      const osc = ctx.createOscillator();
      osc.type = note.waveform;
      osc.frequency.setValueAtTime(note.hz, start);
      osc.connect(gainNode);
      const entry = { node: osc, startSec: start, endSec, gainNode, sessionId, gen };
      activeNodes.add(entry);
      osc.onended = () => {
        activeNodes.delete(entry);
        gainNode.disconnect();
      };
      osc.start(start);
      osc.stop(endSec);
    },
    cancelAfter(boundarySec, opts) {
      const ctx = getCtx();
      const nowSec = ctx ? ctx.currentTime : boundarySec;
      const stopAt = Math.max(nowSec, boundarySec);
      let cancelled = 0;
      for (const entry of Array.from(activeNodes)) {
        if (opts?.sessionId !== void 0 && entry.sessionId !== opts.sessionId) continue;
        if (opts?.genBelow !== void 0 && entry.gen >= opts.genBelow) continue;
        if (entry.startSec >= boundarySec) {
          try {
            entry.node.stop(stopAt);
          } catch {
          }
          entry.gainNode.disconnect();
          activeNodes.delete(entry);
          cancelled++;
        } else if (opts?.truncateActive && entry.endSec > boundarySec) {
          try {
            entry.gainNode.gain.cancelScheduledValues(stopAt);
            entry.gainNode.gain.setValueAtTime(1e-4, stopAt);
            entry.node.stop(stopAt);
          } catch {
          }
          cancelled++;
        }
      }
      return cancelled;
    },
    stopAll() {
      for (const entry of activeNodes) {
        try {
          entry.node.stop();
        } catch {
        }
        entry.gainNode.disconnect();
      }
      activeNodes.clear();
    }
  };
}
function mountCreativeConsole(root) {
  let runner = makeWorkerRunner();
  let sessionId = null;
  let revision = "rev:0:none";
  let reqSeq = 1;
  let incarnationSeq = 1;
  let lastCommittedDefs = [];
  let activeDemo = CONSOLE_DEMOS[0];
  let activeState = activeDemo.initialState ?? null;
  let accumulatedScene = [];
  let activeScore = {
    bpm: 120,
    totalBeats: 4,
    notes: []
  };
  let audioCtx = null;
  let audioEnabled = false;
  let rafId = 0;
  let disposed = false;
  const reducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
  const engine = createWebAudioEngine(() => audioEnabled ? audioCtx : null);
  const scheduler = createLookaheadScheduler({
    bpm: 120,
    totalBeats: 4,
    notes: [],
    lookaheadSec: 0.12,
    engine
  });
  const gateRes = createAudioGate({
    createEngine: () => ({
      scheduleNote() {
      },
      stopAll: () => engine.stopAll(),
      dispose() {
        engine.stopAll();
      }
    })
  });
  const audioGate = gateRes.ok ? gateRes.gate : null;
  const getAudioNowSec = () => {
    if (audioEnabled && audioCtx) return audioCtx.currentTime;
    return performance.now() / 1e3;
  };
  const demoSelect = root.querySelector("#cc-demo-select");
  const revBadge = root.querySelector("#cc-revision");
  const statusEl = root.querySelector("#cc-status");
  const editorEl = root.querySelector("#cc-editor");
  const cmdInput = root.querySelector("#cc-cmd-input");
  const runBtn = root.querySelector("#cc-run-btn");
  const cmdBtn = root.querySelector("#cc-cmd-btn");
  const cancelBtn = root.querySelector("#cc-cancel-btn");
  const undoBtn = root.querySelector("#cc-undo-btn");
  const redoBtn = root.querySelector("#cc-redo-btn");
  const exportBtn = root.querySelector("#cc-export-btn");
  const helpBtn = root.querySelector("#cc-help-btn");
  const playBtn = root.querySelector("#cc-play-btn");
  const pauseBtn = root.querySelector("#cc-pause-btn");
  const stopBtn = root.querySelector("#cc-stop-btn");
  const resetBtn = root.querySelector("#cc-reset-btn");
  const audioBtn = root.querySelector("#cc-audio-btn");
  const canvasBox = root.querySelector("#cc-canvas");
  const timelineEl = root.querySelector("#cc-timeline");
  const beatEl = root.querySelector("#cc-beat-readout");
  const diagEl = root.querySelector("#cc-diagnostics");
  const outEl = root.querySelector("#cc-output");
  const motionBadge = root.querySelector("#cc-motion-badge");
  if (motionBadge) {
    motionBadge.textContent = reducedMotion ? "Reduced motion: ON" : "Motion: standard";
  }
  for (const d of CONSOLE_DEMOS) {
    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = `${d.title} \u2014 ${d.subtitle}`;
    demoSelect.appendChild(opt);
  }
  async function sendReq(operation, args, expectedRevision) {
    if (!runner) runner = makeWorkerRunner();
    if (!runner) {
      return {
        requestId: `err-${reqSeq++}`,
        sessionId: sessionId ?? "",
        operation,
        status: "resource_exhausted",
        revision,
        committed: false,
        canUndo: false,
        canRedo: false,
        error: { code: "NO_RUNNER", message: "Worker runner unavailable" }
      };
    }
    if (operation === "open") {
      incarnationSeq = 1;
    }
    const seq = incarnationSeq++;
    const req = {
      requestId: `cc-${reqSeq++}`,
      requestSeq: seq,
      operation,
      ...sessionId ? { sessionId } : {},
      ...expectedRevision !== void 0 ? { expectedRevision } : {},
      ...args ? { arguments: args } : {}
    };
    const rr = await runner.run(req);
    if (!rr.ok) {
      runner.dispose();
      runner = makeWorkerRunner();
      if (runner && lastCommittedDefs.length > 0 && operation !== "open") {
        incarnationSeq = 1;
        const reopen = await runner.run({
          requestId: `cc-${reqSeq++}`,
          requestSeq: incarnationSeq++,
          operation: "open",
          arguments: { profile: "console", withStdlib: true }
        });
        if (reopen.ok && reopen.value.status === "ok") {
          sessionId = reopen.value.sessionId;
          const restored = await runner.run({
            requestId: `cc-${reqSeq++}`,
            requestSeq: incarnationSeq++,
            sessionId,
            expectedRevision: reopen.value.revision,
            operation: "restore",
            arguments: { definitions: lastCommittedDefs }
          });
          if (restored.ok && restored.value.status === "ok") {
            revision = restored.value.revision;
            revBadge.textContent = revision;
          }
        }
      }
      return {
        requestId: req.requestId,
        sessionId: sessionId ?? "",
        operation,
        status: rr.error.code === "CANCELLED" ? "cancelled" : "resource_exhausted",
        revision,
        committed: false,
        canUndo: false,
        canRedo: false,
        error: rr.error
      };
    }
    const res = rr.value;
    if (res.committed) {
      sessionId = res.sessionId;
      revision = res.revision;
      if (res.definitions) lastCommittedDefs = [...res.definitions];
      revBadge.textContent = revision;
      undoBtn.disabled = !res.canUndo;
      redoBtn.disabled = !res.canRedo;
    }
    return res;
  }
  function renderTimeline() {
    timelineEl.textContent = "";
    const curBeat = scheduler.currentBeat();
    beatEl.textContent = `State: ${scheduler.state()} | Beat: ${curBeat.toFixed(2)} / ${activeScore.totalBeats} | Tempo: ${scheduler.bpm()} BPM | Notes: ${activeScore.notes.length}`;
    if (activeScore.notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cc-muted";
      empty.textContent = "No musical score in current output.";
      timelineEl.appendChild(empty);
      return;
    }
    const maxPreview = activeScore.notes.slice(0, 24);
    for (const n of maxPreview) {
      const start = n.onsetBeat.n / n.onsetBeat.d;
      const dur = n.durBeat.n / n.durBeat.d;
      const bar = document.createElement("div");
      bar.className = "cc-note-row";
      const active = scheduler.state() === "playing" && curBeat >= start && curBeat < start + dur;
      if (active) bar.classList.add("active");
      bar.textContent = `${n.waveform.padEnd(8, " ")} | ${n.hz.toFixed(1)} Hz | beat ${start.toFixed(2)} (+${dur.toFixed(2)})`;
      timelineEl.appendChild(bar);
    }
  }
  function showDiag(res) {
    if (res.status === "ok") {
      diagEl.textContent = "OK \u2014 valid revision committed.";
      diagEl.className = "cc-diag ok";
      return;
    }
    const lines = [];
    if (res.error) lines.push(`[${res.error.code}] ${res.error.message}`);
    if (res.diagnostics) {
      for (const d of res.diagnostics) {
        lines.push(`Line ${d.span.line}:${d.span.col} [${d.code}] ${d.message}`);
      }
    }
    if (res.guidance && res.guidance.length > 0) {
      const g = res.guidance[0];
      lines.push(`Why: ${g.why}`);
      if (g.suggestedNextSteps.length > 0) lines.push(`Next: ${g.suggestedNextSteps[0]}`);
    }
    diagEl.textContent = lines.join("\n") || `Status: ${res.status}`;
    diagEl.className = "cc-diag err";
  }
  function applyVisualAndMusic(res) {
    const sceneInfo = extractSceneFromValueAndActions(res.value, res.actions, accumulatedScene);
    if (sceneInfo) {
      accumulatedScene = sceneInfo.elements;
      const domRes = renderSceneDom(
        canvasBox,
        {
          width: sceneInfo.width,
          height: sceneInfo.height,
          background: sceneInfo.background,
          viewBoxX: 0,
          viewBoxY: 0,
          viewBoxWidth: sceneInfo.width,
          viewBoxHeight: sceneInfo.height,
          elements: sceneInfo.elements
        },
        document
      );
      if (!domRes.ok) {
        diagEl.textContent = `Scene render rejected: ${domRes.error.code} ${domRes.error.message}`;
        diagEl.className = "cc-diag err";
      }
    }
    const score = extractScore(res.value);
    if (score) {
      activeScore = score;
      if (scheduler.state() === "playing") {
        scheduler.setTempo(score.bpm, getAudioNowSec());
        scheduler.queueReplacement(score.notes, score.totalBeats, 4);
      } else {
        scheduler.setNotes(score.notes, score.totalBeats);
        scheduler.setTempo(score.bpm, getAudioNowSec());
      }
    }
    renderTimeline();
  }
  async function applySourceAndRun(source, spec) {
    statusEl.textContent = "Checking & running...";
    const defs = splitTopLevelDefinitions(source);
    if (defs.length === 0) {
      diagEl.textContent = "No top-level Simon definitions (type/let/fn/on) found in source editor.";
      diagEl.className = "cc-diag err";
      statusEl.textContent = "Validation error";
      return;
    }
    const resRestore = await sendReq("restore", { definitions: defs }, revision);
    showDiag(resRestore);
    if (resRestore.status !== "ok") {
      statusEl.textContent = "Invalid edit (kept previous valid output)";
      return;
    }
    const payload = spec.payload;
    const stateArg = spec.id === "demo_06" ? activeState : null;
    const resPlan = await sendReq("plan", { event: spec.event, payload, state: stateArg, execute: false });
    showDiag(resPlan);
    if (resPlan.status !== "ok") {
      statusEl.textContent = "Plan error";
      return;
    }
    if (spec.id === "demo_06" && resPlan.value !== void 0) {
      activeState = resPlan.value;
    }
    applyVisualAndMusic(resPlan);
    outEl.textContent = JSON.stringify(
      {
        revision: resPlan.revision,
        actions: resPlan.actions?.length ?? 0,
        metrics: resPlan.metrics,
        value: resPlan.value
      },
      null,
      2
    );
    statusEl.textContent = `Ready (${resPlan.revision})`;
  }
  async function runConsoleCommand(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed === ":undo") {
      const r2 = await sendReq("undo", void 0, revision);
      showDiag(r2);
      outEl.textContent = JSON.stringify(r2, null, 2);
      return;
    }
    if (trimmed === ":redo") {
      const r2 = await sendReq("redo", void 0, revision);
      showDiag(r2);
      outEl.textContent = JSON.stringify(r2, null, 2);
      return;
    }
    if (trimmed === ":export") {
      const r2 = await sendReq("export");
      showDiag(r2);
      outEl.textContent = r2.exportedSource ?? "";
      return;
    }
    if (trimmed === ":reset") {
      accumulatedScene = [];
      const r2 = await sendReq("reset", void 0, revision);
      showDiag(r2);
      canvasBox.textContent = "";
      outEl.textContent = "Session reset.";
      return;
    }
    if (trimmed.startsWith(":find ")) {
      const q = trimmed.slice(6).trim();
      const r2 = await sendReq("describe", { query: q, compact: true });
      showDiag(r2);
      outEl.textContent = r2.discovery?.compact ?? JSON.stringify(r2.discovery, null, 2);
      return;
    }
    if (trimmed.startsWith(":help")) {
      const sym = trimmed.slice(5).trim() || "scene.circle";
      const r2 = await sendReq("describe", { symbolId: sym, compact: true });
      showDiag(r2);
      outEl.textContent = r2.discovery?.compact ?? JSON.stringify(r2.discovery, null, 2);
      return;
    }
    if (/^(let|fn|type|on)\s+/.test(trimmed)) {
      const r2 = await sendReq("define", { source: trimmed }, revision);
      showDiag(r2);
      outEl.textContent = JSON.stringify(r2, null, 2);
      return;
    }
    const r = await sendReq("eval", { expr: trimmed });
    showDiag(r);
    if (r.status === "ok") {
      applyVisualAndMusic(r);
    }
    outEl.textContent = JSON.stringify({ status: r.status, value: r.value, typeString: r.typeString, presentation: r.presentation, error: r.error }, null, 2);
  }
  demoSelect.onchange = () => {
    const found = CONSOLE_DEMOS.find((d) => d.id === demoSelect.value) ?? CONSOLE_DEMOS[0];
    activeDemo = found;
    activeState = found.initialState ?? null;
    accumulatedScene = [];
    canvasBox.textContent = "";
    editorEl.value = found.source;
    demoSelect.blur();
    root.focus?.({ preventScroll: true });
    void applySourceAndRun(found.source, found);
  };
  runBtn.onclick = () => {
    void applySourceAndRun(editorEl.value, activeDemo);
  };
  cmdBtn.onclick = () => {
    void runConsoleCommand(cmdInput.value);
  };
  cmdInput.onkeydown = (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      void runConsoleCommand(cmdInput.value);
    }
  };
  cancelBtn.onclick = () => {
    const savedDefs = [...lastCommittedDefs];
    if (runner) {
      runner.cancel();
      runner.dispose();
      runner = makeWorkerRunner();
    }
    statusEl.textContent = "Worker cancelled; restoring committed session...";
    void (async () => {
      const openRes = await sendReq("open", { profile: "console", withStdlib: true });
      if (openRes.status === "ok" && savedDefs.length > 0) {
        const rest = await sendReq("restore", { definitions: savedDefs }, openRes.revision);
        showDiag(rest);
        statusEl.textContent = `Recovered (${rest.revision})`;
      } else if (openRes.status === "ok") {
        statusEl.textContent = `Recovered (${openRes.revision})`;
      }
    })();
  };
  undoBtn.onclick = () => void runConsoleCommand(":undo");
  redoBtn.onclick = () => void runConsoleCommand(":redo");
  exportBtn.onclick = () => void runConsoleCommand(":export");
  helpBtn.onclick = () => void runConsoleCommand(":find draw");
  playBtn.onclick = () => {
    scheduler.play(getAudioNowSec());
    renderTimeline();
  };
  pauseBtn.onclick = () => {
    scheduler.pause(getAudioNowSec());
    renderTimeline();
  };
  stopBtn.onclick = () => {
    scheduler.stop();
    renderTimeline();
  };
  resetBtn.onclick = () => {
    scheduler.reset();
    renderTimeline();
  };
  audioBtn.onclick = (ev) => {
    if (!audioEnabled) {
      if (audioGate) {
        const res = audioGate.enable(ev);
        if (!res.ok) {
          diagEl.textContent = `Audio enable blocked: ${res.error.code}`;
          diagEl.className = "cc-diag err";
          return;
        }
      }
      if (!audioCtx && typeof AudioContext !== "undefined") {
        audioCtx = new AudioContext();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        void audioCtx.resume();
      }
      audioEnabled = true;
      audioBtn.textContent = "Audio: ON (Mute)";
      audioBtn.setAttribute("aria-pressed", "true");
    } else {
      audioEnabled = false;
      engine.stopAll();
      audioGate?.disable();
      audioBtn.textContent = "Audio: OFF (Enable)";
      audioBtn.setAttribute("aria-pressed", "false");
    }
  };
  const onKeyDown = (ev) => {
    handleConsoleKeydown(ev, {
      isPlaying: () => scheduler.state() === "playing",
      onPlay: () => {
        scheduler.play(getAudioNowSec());
        renderTimeline();
      },
      onPause: () => {
        scheduler.pause(getAudioNowSec());
        renderTimeline();
      },
      onStop: () => {
        scheduler.stop();
        renderTimeline();
      },
      onReset: () => {
        scheduler.reset();
        renderTimeline();
      }
    });
  };
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKeyDown, true);
  }
  const loop = () => {
    if (disposed) return;
    if (scheduler.state() === "playing") {
      scheduler.tick(getAudioNowSec());
      renderTimeline();
    }
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(loop);
    }
  };
  if (typeof requestAnimationFrame === "function") {
    rafId = requestAnimationFrame(loop);
  }
  void (async () => {
    const openRes = await sendReq("open", { profile: "console", withStdlib: true });
    if (openRes.status === "ok") {
      editorEl.value = activeDemo.source;
      await applySourceAndRun(activeDemo.source, activeDemo);
    } else {
      showDiag(openRes);
    }
  })();
  return {
    dispose() {
      disposed = true;
      if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
      if (typeof window !== "undefined") window.removeEventListener("keydown", onKeyDown, true);
      scheduler.stop();
      engine.stopAll();
      audioGate?.dispose();
      if (audioCtx) {
        void audioCtx.close();
        audioCtx = null;
      }
      runner?.dispose();
    }
  };
}
if (typeof document !== "undefined") {
  const mount = document.getElementById("creative-console-root");
  if (mount) {
    mountCreativeConsole(mount);
  }
}
export {
  CONSOLE_DEMOS,
  mountCreativeConsole
};
