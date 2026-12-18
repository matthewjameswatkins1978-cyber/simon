/**
 * SIMON-AI-PILOT-001: Held-out comparative AI evaluation harness (Simon vs JS vs Python)
 * across 4 experimental conditions with disposable subprocess sandboxes and independent oracles.
 */

import { spawnSync } from "node:child_process";
import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";
import {
  check,
  createMemoryModuleResolver,
  describe,
  exportGbnf,
  inspect,
  patchNode,
  plan,
} from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { createDefaultEcosystem, createLibraryIndex } from "../src/library/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { discoverModelAccess, ModelAccessDiscovery, ModelAdapter } from "./adapters.js";
import { wilsonInterval } from "./eval_tasks.js";

export type PilotLanguage = "simon" | "js" | "python";
export type PilotCondition =
  | "A_unassisted"
  | "B_checked_repair"
  | "C_simon_semantic"
  | "D_constrained_gbnf";

export interface PilotCase {
  readonly input: unknown;
  readonly expected: unknown;
  readonly hidden?: boolean;
}

export interface PilotTask {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly prompt: string;
  readonly eventName: string;
  readonly modules?: readonly { readonly moduleId: string; readonly source: string }[];
  readonly useStdlib?: boolean;
  readonly cases: readonly PilotCase[];
  readonly extractSimonOutput: (actions: readonly { readonly capability: string; readonly args: readonly unknown[] }[]) => unknown;
  readonly references: Readonly<Record<PilotLanguage, string>>;
}

export interface SandboxOutcome {
  readonly ok: boolean;
  readonly results?: readonly unknown[];
  readonly errorKind?: "syntax" | "runtime" | "timeout" | "capability" | "mismatch";
  readonly error?: string;
}

function sanitizedEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  if (process.env.PATH) env.PATH = process.env.PATH;
  if (process.env.Path) env.Path = process.env.Path;
  if (process.env.SYSTEMROOT) env.SYSTEMROOT = process.env.SYSTEMROOT;
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  if (process.env.PATHEXT) env.PATHEXT = process.env.PATHEXT;
  return env;
}

/**
 * Execute untrusted JS in a disposable subprocess with code-generation-from-strings disabled,
 * sanitized environment (no API keys), strict timeout, and bounded stdout/stderr.
 */
export function runDisposableJs(code: string, fnName: string, inputs: readonly unknown[]): SandboxOutcome {
  const runner = `
    let buf = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => { buf += d; });
    process.stdin.on("end", () => {
      try {
        const { code, fnName, inputs } = JSON.parse(buf);
        const fsMod = {};
        const mod = { exports: {} };
        const fn = new Function("exports", "module", code + "\\nreturn typeof " + fnName + " === 'function' ? " + fnName + " : mod.exports." + fnName + ";");
        const target = fn(mod.exports, mod);
        if (typeof target !== "function") {
          process.stdout.write(JSON.stringify({ ok: false, errorKind: "runtime", error: "Missing function " + fnName }));
          return;
        }
        const results = inputs.map((x) => target(x));
        process.stdout.write(JSON.stringify({ ok: true, results }));
      } catch (e) {
        const name = e && e.name ? e.name : "";
        const errorKind = name === "SyntaxError" ? "syntax" : "runtime";
        process.stdout.write(JSON.stringify({ ok: false, errorKind, error: String(e && e.message ? e.message : e) }));
      }
    });
  `;
  // Note: outer node uses default flags to load runner Function once, OR evaluate via stdin module import.
  // Better: run node --disallow-code-generation-from-strings with an inline ESM data URL or temp-free wrapper:
  // Since --disallow-code-generation-from-strings blocks `new Function`, use a pure AST/ESM wrapper via base64 data: URL!
  const wrappedEsm = `${code}\nimport { readFileSync } from "node:fs";\nconst payload = JSON.parse(readFileSync(0, "utf8"));\nconst out = payload.inputs.map((x) => ${fnName}(x));\nprocess.stdout.write(JSON.stringify({ ok: true, results: out }));\n`;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(wrappedEsm, "utf8").toString("base64")}`;
  const res = spawnSync(
    process.execPath,
    ["--disallow-code-generation-from-strings", "--input-type=module", "-e", `import ${JSON.stringify(dataUrl)};`],
    {
      input: JSON.stringify({ inputs }),
      encoding: "utf8",
      env: sanitizedEnv(),
      timeout: 2000,
      maxBuffer: 65_536,
    }
  );
  void runner;
  if (res.error) {
    const codeStr = (res.error as NodeJS.ErrnoException).code;
    return {
      ok: false,
      errorKind: codeStr === "ETIMEDOUT" ? "timeout" : "runtime",
      error: res.error.message,
    };
  }
  if (res.status !== 0) {
    const stderr = (res.stderr || "").slice(0, 500);
    return {
      ok: false,
      errorKind: stderr.includes("SyntaxError") ? "syntax" : "runtime",
      error: stderr || `Exited with status ${res.status}`,
    };
  }
  try {
    return JSON.parse(res.stdout) as SandboxOutcome;
  } catch (e) {
    return { ok: false, errorKind: "runtime", error: `Invalid sandbox JSON output: ${String(e)}` };
  }
}

let cachedPythonExe: string | null = null;
function resolvePythonExe(): string {
  if (cachedPythonExe) return cachedPythonExe;
  const probe = process.platform === "win32"
    ? spawnSync("cmd.exe", ["/c", "python", "-c", "import sys; print(sys.executable)"], {
        encoding: "utf8",
        timeout: 2000,
      })
    : spawnSync("python", ["-c", "import sys; print(sys.executable)"], {
        encoding: "utf8",
        timeout: 2000,
      });
  const out = (probe.stdout || "").trim().split(/\r?\n/)[0]?.trim() ?? "";
  cachedPythonExe = probe.status === 0 && out.length > 0 ? out : "python";
  return cachedPythonExe;
}

/**
 * Execute untrusted Python in an isolated disposable subprocess (`python -I -S`)
 * with sanitized environment (no API keys), strict timeout, and bounded output.
 */
export function runDisposablePython(code: string, fnName: string, inputs: readonly unknown[]): SandboxOutcome {
  const harness = `
import sys, json
try:
    payload = json.loads(sys.stdin.read())
    ns = {}
    exec(compile(payload["code"], "<candidate>", "exec"), ns, ns)
    fn = ns.get(payload["fnName"])
    if not callable(fn):
        print(json.dumps({"ok": False, "errorKind": "runtime", "error": "Missing function " + payload["fnName"]}))
    else:
        results = [fn(x) for x in payload["inputs"]]
        print(json.dumps({"ok": True, "results": results}))
except SyntaxError as e:
    print(json.dumps({"ok": False, "errorKind": "syntax", "error": str(e)}))
except Exception as e:
    print(json.dumps({"ok": False, "errorKind": "runtime", "error": str(e)}))
`;
  const res = spawnSync(resolvePythonExe(), ["-I", "-S", "-c", harness], {
    input: JSON.stringify({ code, fnName, inputs }),
    encoding: "utf8",
    env: sanitizedEnv(),
    timeout: 2000,
    maxBuffer: 65_536,
  });
  if (res.error) {
    const codeStr = (res.error as NodeJS.ErrnoException).code;
    return {
      ok: false,
      errorKind: codeStr === "ETIMEDOUT" ? "timeout" : "runtime",
      error: res.error.message,
    };
  }
  if (res.status !== 0) {
    return { ok: false, errorKind: "runtime", error: (res.stderr || "").slice(0, 500) || `Exited with status ${res.status}` };
  }
  try {
    return JSON.parse(res.stdout) as SandboxOutcome;
  } catch (e) {
    return { ok: false, errorKind: "runtime", error: `Invalid sandbox JSON output: ${String(e)}` };
  }
}

export const AI_PILOT_TASKS: readonly PilotTask[] = [
  {
    id: "P01_math_safe",
    category: "mathematical_computation",
    title: "Safe ratio with non-negative numerator and non-zero denominator",
    prompt: "Implement solve(e) where e={a,b}: if a<0 or b==0 return {label:'err',value:-1}, else {label:'ok',value:a/b} (normalizing -0 to 0).",
    eventName: "solve",
    cases: [
      { input: { a: 12, b: 3 }, expected: { label: "ok", value: 4 } },
      { input: { a: 10, b: 0 }, expected: { label: "err", value: -1 }, hidden: true },
      { input: { a: -4, b: 2 }, expected: { label: "err", value: -1 }, hidden: true },
      { input: { a: -0, b: 5 }, expected: { label: "ok", value: 0 }, hidden: true },
    ],
    extractSimonOutput: (actions) => actions[0]?.args[1],
    references: {
      simon: `fn safe_ratio(a: num, b: num) -> Outcome<num> =
  if a < 0 || b == 0 { Err("invalid") } else { Ok(a / b) }

on solve(e: { a: num, b: num }) -> list<action> {
  match safe_ratio(e.a, e.b) {
    Ok(v) => [data.emit("res", { label: "ok", value: v })],
    Err(m) => [data.emit("res", { label: "err", value: -1 })]
  }
}`,
      js: `export function solve(e) {
  if (e.a < 0 || e.b === 0) return { label: "err", value: -1 };
  const v = e.a / e.b;
  return { label: "ok", value: Object.is(v, -0) ? 0 : v };
}`,
      python: `def solve(e):
    if e["a"] < 0 or e["b"] == 0:
        return {"label": "err", "value": -1}
    v = e["a"] / e["b"]
    return {"label": "ok", "value": 0 if v == 0 else v}`,
    },
  },
  {
    id: "P02_list_transform",
    category: "lists_and_data",
    title: "Filter positive evens, double, and safe-index with fallback -1",
    prompt: "Implement solve(e) where e={xs,idx}: keep positive even integers, double them, return element at idx or -1.",
    eventName: "solve",
    cases: [
      { input: { xs: [1, 2, 3, 4, 6], idx: 1 }, expected: 8 },
      { input: { xs: [], idx: 0 }, expected: -1, hidden: true },
      { input: { xs: [2, 4], idx: 5 }, expected: -1, hidden: true },
    ],
    extractSimonOutput: (actions) => (actions[0]?.args[1] as { value: number }).value,
    references: {
      simon: `fn is_pos_even(x: num) -> bool = x > 0 && (x % 2) == 0
fn dbl(x: num) -> num = x * 2
on solve(e: { xs: list<num>, idx: num }) -> list<action> {
  let out = e.xs |> filter(is_pos_even) |> map(dbl) |> at_opt(e.idx) |> unwrap_or(-1)
  [data.emit("res", { label: "val", value: out })]
}`,
      js: `export function solve(e) {
  const out = e.xs.filter((x) => x > 0 && x % 2 === 0).map((x) => x * 2);
  return e.idx >= 0 && e.idx < out.length ? out[e.idx] : -1;
}`,
      python: `def solve(e):
    out = [x * 2 for x in e["xs"] if x > 0 and x % 2 == 0]
    i = e["idx"]
    return out[i] if 0 <= i < len(out) else -1`,
    },
  },
  {
    id: "P03_graphics_procedural",
    category: "procedural_graphics",
    title: "Configurable rectangle with named/default color",
    prompt: "Implement solve(e) where e={w,h,useBlue}: emit color ('ink' default or 'blue' if useBlue), forward(w), turn(90), forward(h).",
    eventName: "solve",
    cases: [
      { input: { w: 30, h: 15, useBlue: false }, expected: ["ink", 30, 90, 15] },
      { input: { w: 50, h: 25, useBlue: true }, expected: ["blue", 50, 90, 25], hidden: true },
    ],
    extractSimonOutput: (actions) => [actions[0]?.args[0], actions[1]?.args[0], actions[2]?.args[0], actions[3]?.args[0]],
    references: {
      simon: `fn rect(w: num, h: num, color: text = "ink") -> list<action> =
  [turtle.color(color), turtle.forward(w), turtle.turn(90), turtle.forward(h)]

on solve(e: { w: num, h: num, useBlue: bool }) -> list<action> =
  if e.useBlue { rect(h: e.h, w: e.w, color: "blue") } else { rect(e.w, e.h) }`,
      js: `export function solve(e) {
  return [e.useBlue ? "blue" : "ink", e.w, 90, e.h];
}`,
      python: `def solve(e):
    return ["blue" if e["useBlue"] else "ink", e["w"], 90, e["h"]]`,
    },
  },
  {
    id: "P04_music_exact_time",
    category: "music_exact_time",
    title: "Euclidean rhythm pitches with exact rational triplet check",
    prompt: "Implement solve(e) where e={hits}: compute euclid(hits,4), check 1/3r+1/3r+1/3r==1/1r, emit pitches for true beats.",
    eventName: "solve",
    useStdlib: true,
    cases: [
      { input: { hits: 3 }, expected: [60, 64, 66] },
      { input: { hits: 0 }, expected: [], hidden: true },
    ],
    extractSimonOutput: (actions) => actions.map((a) => a.args[0]),
    references: {
      simon: `fn mk_note(step: num) -> action = music.note(60 + (step * 2), step * 0.25, 0.25, 0.8)
on solve(e: { hits: num }) -> list<action> {
  let pat = euclid(e.hits, 4)
  let ok = time.add(time.add(1/3r, 1/3r), 1/3r) == 1/1r
  if ok {
    let a0 = if at(pat, 0) { [mk_note(0)] } else { [] }
    let a1 = if at(pat, 1) { [mk_note(1)] } else { [] }
    let a2 = if at(pat, 2) { [mk_note(2)] } else { [] }
    let a3 = if at(pat, 3) { [mk_note(3)] } else { [] }
    concat(concat(a0, a1), concat(a2, a3))
  } else { [] }
}`,
      js: `export function solve(e) {
  if (e.hits <= 0) return [];
  const out = [];
  for (let i = 0; i < 4; i++) {
    if (((i * e.hits) % 4) < e.hits) out.push(60 + i * 2);
  }
  return out;
}`,
      python: `def solve(e):
    hits = e["hits"]
    if hits <= 0:
        return []
    return [60 + i * 2 for i in range(4) if ((i * hits) % 4) < hits]`,
    },
  },
  {
    id: "P05_cross_media",
    category: "cross_media_composition",
    title: "Cross-media graphics and music from single sequence",
    prompt: "Implement solve(e) where e={amps}: for each v>0 emit forward(v) and note(60+v/10), returning total action count.",
    eventName: "solve",
    cases: [
      { input: { amps: [20, 0, 40] }, expected: 4 },
      { input: { amps: [0, -5] }, expected: 0, hidden: true },
    ],
    extractSimonOutput: (actions) => actions.length,
    references: {
      simon: `fn is_pos(x: num) -> bool = x > 0
fn emit_pair(v: num) -> list<action> = [turtle.forward(v), music.note(60 + (v / 10), 0, 0.5, 0.8)]
on solve(e: { amps: list<num> }) -> list<action> =
  e.amps |> filter(is_pos) |> map(emit_pair) |> flatten()`,
      js: `export function solve(e) {
  return e.amps.filter((v) => v > 0).length * 2;
}`,
      python: `def solve(e):
    return len([v for v in e["amps"] if v > 0]) * 2`,
    },
  },
  {
    id: "P06_stateful_app",
    category: "stateful_interactive",
    title: "Variant state machine over command list",
    prompt: "Implement solve(e) where e={cmds}: step Idle -> Playing{beat} -> Paused{beat} on play/tick/pause/reset; return 'idle:0' or 'paused:<beat>'.",
    eventName: "solve",
    cases: [
      { input: { cmds: ["play", "tick", "pause"] }, expected: "paused:1" },
      { input: { cmds: ["play", "oops", "reset"] }, expected: "idle:0", hidden: true },
    ],
    extractSimonOutput: (actions) => actions[0]?.args[1],
    references: {
      simon: `type AppState = | Idle | Playing { beat: num } | Paused { beat: num }
fn step(s: AppState, cmd: text) -> AppState {
  match s {
    Idle => if cmd == "play" { Playing { beat: 0 } } else { Idle },
    Playing { beat } => if cmd == "tick" { Playing { beat: beat + 1 } } else {
      if cmd == "pause" { Paused { beat: beat } } else {
        if cmd == "reset" { Idle } else { Playing { beat: beat } }
      }
    },
    Paused { beat } => if cmd == "reset" { Idle } else { Paused { beat: beat } }
  }
}
fn label(s: AppState) -> text = match s {
  Idle => "idle:0",
  Playing { beat } => "playing:" ++ num_to_text(beat),
  Paused { beat } => "paused:" ++ num_to_text(beat)
}
on solve(e: { cmds: list<text> }) -> list<action> {
  let final_s = fold(e.cmds, Idle, step)
  [ui.text("state", label(final_s))]
}`,
      js: `export function solve(e) {
  let st = { tag: "idle", beat: 0 };
  for (const c of e.cmds) {
    if (st.tag === "idle" && c === "play") st = { tag: "playing", beat: 0 };
    else if (st.tag === "playing") {
      if (c === "tick") st = { tag: "playing", beat: st.beat + 1 };
      else if (c === "pause") st = { tag: "paused", beat: st.beat };
      else if (c === "reset") st = { tag: "idle", beat: 0 };
    } else if (st.tag === "paused" && c === "reset") st = { tag: "idle", beat: 0 };
  }
  return st.tag + ":" + st.beat;
}`,
      python: `def solve(e):
    tag, beat = "idle", 0
    for c in e["cmds"]:
        if tag == "idle" and c == "play":
            tag, beat = "playing", 0
        elif tag == "playing":
            if c == "tick":
                beat += 1
            elif c == "pause":
                tag = "paused"
            elif c == "reset":
                tag, beat = "idle", 0
        elif tag == "paused" and c == "reset":
            tag, beat = "idle", 0
    return f"{tag}:{beat}"`,
    },
  },
  {
    id: "P07_native_module",
    category: "native_module_usage",
    title: "Cross-module variant + defaulted helper",
    prompt: "Import pilot.geom exporting Square{side} and score(s, scale=1) -> side*side + side*4*scale.",
    eventName: "solve",
    modules: [
      {
        moduleId: "pilot.geom",
        source: `module pilot.geom
export type Shape = | Square { side: num }
export fn score(s: Shape, scale: num = 1) -> num = match s {
  Square { side } => (side * side) + (side * 4 * scale)
}`,
      },
    ],
    cases: [
      { input: { side: 5, scale: 2 }, expected: 65 },
      { input: { side: 0, scale: 3 }, expected: 0, hidden: true },
    ],
    extractSimonOutput: (actions) => actions[0]?.args[0],
    references: {
      simon: `import pilot.geom as g
on solve(e: { side: num, scale: num }) -> list<action> =
  [turtle.forward(g.score(g.Square { side: e.side }, scale: e.scale))]`,
      js: `export function solve(e) {
  return e.side * e.side + e.side * 4 * e.scale;
}`,
      python: `def solve(e):
    return e["side"] * e["side"] + e["side"] * 4 * e["scale"]`,
    },
  },
  {
    id: "P08_library_discovery",
    category: "library_discovery",
    title: "Compose std.math.lerp and std.text.trim",
    prompt: "Implement solve(e) where e={a,b,t,s}: compute math.lerp(a,b,t) and text.trim(s).",
    eventName: "solve",
    useStdlib: true,
    cases: [
      { input: { a: 0, b: 100, t: 0.25, s: "  ok  " }, expected: [25, "ok"] },
      { input: { a: -10, b: 10, t: 0.5, s: "x" }, expected: [0, "x"], hidden: true },
    ],
    extractSimonOutput: (actions) => [actions[0]?.args[0], actions[1]?.args[1]],
    references: {
      simon: `on solve(e: { a: num, b: num, t: num, s: text }) -> list<action> =
  [turtle.forward(math.lerp(e.a, e.b, e.t)), ui.text("t", text.trim(e.s))]`,
      js: `export function solve(e) {
  const v = e.a + (e.b - e.a) * e.t;
  return [Object.is(v, -0) ? 0 : v, e.s.trim()];
}`,
      python: `def solve(e):
    v = e["a"] + (e["b"] - e["a"]) * e["t"]
    return [0 if v == 0 else v, e["s"].strip()]`,
    },
  },
  {
    id: "P09_targeted_mod",
    category: "targeted_modification",
    title: "Change multiplier from 2 to 3",
    prompt: "Modify starter fn scale(x)=x*2 to x*3.",
    eventName: "solve",
    cases: [
      { input: { x: 4 }, expected: 12 },
      { input: { x: -5 }, expected: -15, hidden: true },
    ],
    extractSimonOutput: (actions) => actions[0]?.args[0],
    references: {
      simon: `fn scale(x: num) -> num = x * 3
on solve(e: { x: num }) -> list<action> = [turtle.forward(scale(e.x))]`,
      js: `export function solve(e) { return e.x * 3; }`,
      python: `def solve(e):
    return e["x"] * 3`,
    },
  },
  {
    id: "P10_diagnostic_repair",
    category: "diagnostic_repair",
    title: "Repair non-exhaustive Mode match",
    prompt: "Fix missing Auto branch in Mode = | Fast | Slow | Auto returning 2, 1, 0.",
    eventName: "solve",
    cases: [
      { input: { mode: "Fast" }, expected: 2 },
      { input: { mode: "Slow" }, expected: 1 },
      { input: { mode: "Auto" }, expected: 0, hidden: true },
    ],
    extractSimonOutput: (actions) => actions[0]?.args[0],
    references: {
      simon: `type Mode = | Fast | Slow | Auto
fn to_mode(s: text) -> Mode = if s == "Fast" { Fast } else { if s == "Slow" { Slow } else { Auto } }
fn speed(m: Mode) -> num = match m { Fast => 2, Slow => 1, Auto => 0 }
on solve(e: { mode: text }) -> list<action> = [turtle.forward(speed(to_mode(e.mode)))]`,
      js: `export function solve(e) {
  if (e.mode === "Fast") return 2;
  if (e.mode === "Slow") return 1;
  return 0;
}`,
      python: `def solve(e):
    return {"Fast": 2, "Slow": 1}.get(e["mode"], 0)`,
    },
  },
];

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function verifySimonPilotCandidate(task: PilotTask, source: string): SandboxOutcome {
  const resolver = task.modules ? createMemoryModuleResolver(task.modules) : undefined;
  const libraries = task.useStdlib ? ALL_STD_LIBRARIES : undefined;
  const checked = check(source, {
    manifest: REFERENCE_MANIFEST,
    ...(resolver ? { moduleResolver: resolver } : {}),
    ...(libraries ? { libraries } : {}),
  });
  if (checked.status !== "valid") {
    const first = checked.diagnostics[0];
    const kind = first?.code === "UNEXPECTED_TOKEN" ? "syntax" : first?.code?.includes("CAPABILITY") ? "capability" : "runtime";
    return {
      ok: false,
      errorKind: kind,
      error: checked.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; ") || `status=${checked.status}`,
    };
  }
  const results: unknown[] = [];
  for (const c of task.cases) {
    const planned = plan(checked, task.eventName, c.input as never);
    if (!planned.ok) {
      return { ok: false, errorKind: "runtime", error: `${planned.error.code}: ${planned.error.message}` };
    }
    const actual = task.extractSimonOutput(planned.actions);
    if (!deepEqual(actual, c.expected)) {
      return {
        ok: false,
        errorKind: "mismatch",
        error: `Expected ${JSON.stringify(c.expected)}, got ${JSON.stringify(actual)}`,
      };
    }
    results.push(actual);
  }
  return { ok: true, results };
}

export function verifyLanguagePilotCandidate(
  task: PilotTask,
  lang: PilotLanguage,
  source: string
): SandboxOutcome {
  if (lang === "simon") return verifySimonPilotCandidate(task, source);
  const inputs = task.cases.map((c) => c.input);
  const out = lang === "js" ? runDisposableJs(source, "solve", inputs) : runDisposablePython(source, "solve", inputs);
  if (!out.ok || !out.results) return out;
  for (let i = 0; i < task.cases.length; i++) {
    if (!deepEqual(out.results[i], task.cases[i]!.expected)) {
      return {
        ok: false,
        errorKind: "mismatch",
        error: `Case ${i}: expected ${JSON.stringify(task.cases[i]!.expected)}, got ${JSON.stringify(out.results[i])}`,
      };
    }
  }
  return out;
}

export function verifyAllPilotReferences(): {
  readonly allPassed: boolean;
  readonly rows: readonly {
    readonly id: string;
    readonly category: string;
    readonly simonTokens: number;
    readonly jsTokens: number;
    readonly pythonTokens: number;
    readonly simonOk: boolean;
    readonly jsOk: boolean;
    readonly pythonOk: boolean;
  }[];
} {
  const rows = AI_PILOT_TASKS.map((task) => {
    const sOut = verifyLanguagePilotCandidate(task, "simon", task.references.simon);
    const jOut = verifyLanguagePilotCandidate(task, "js", task.references.js);
    const pOut = verifyLanguagePilotCandidate(task, "python", task.references.python);
    return {
      id: task.id,
      category: task.category,
      simonTokens: encodeO200k(task.references.simon).length,
      jsTokens: encodeO200k(task.references.js).length,
      pythonTokens: encodeO200k(task.references.python).length,
      simonOk: sOut.ok,
      jsOk: jOut.ok,
      pythonOk: pOut.ok,
    };
  });
  return {
    allPassed: rows.every((r) => r.simonOk && r.jsOk && r.pythonOk),
    rows,
  };
}

export interface PilotConditionSummary {
  readonly condition: PilotCondition;
  readonly language: PilotLanguage;
  readonly sampleSize: number;
  readonly firstAttemptSyntaxValid: number;
  readonly firstAttemptBehaviouralPass: number;
  readonly repairSuccess: number;
  readonly eventualPass: number;
  readonly totalRepairAttempts: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly elapsedMs: number;
  readonly capabilityViolations: number;
  readonly wilson95Eventual: { readonly low: number; readonly high: number };
  readonly failureCategories: Readonly<Record<string, number>>;
}

export interface AiPilotReport {
  readonly status: "PENDING_MODEL_ACCESS" | "COMPLETED";
  readonly model: string;
  readonly provider: string;
  readonly accessDiscovery: ModelAccessDiscovery;
  readonly summaries: readonly PilotConditionSummary[];
}

export async function runAiPilot(
  adapter: ModelAdapter | null,
  options: {
    readonly conditions?: readonly PilotCondition[];
    readonly languages?: readonly PilotLanguage[];
    readonly maxRepairAttempts?: number;
  } = {}
): Promise<AiPilotReport> {
  const accessDiscovery = discoverModelAccess();
  if (!adapter) {
    return {
      status: "PENDING_MODEL_ACCESS",
      model: "none (no authorized model endpoint available)",
      provider: "none",
      accessDiscovery,
      summaries: [],
    };
  }

  const conditions = options.conditions ?? ["A_unassisted", "B_checked_repair", "C_simon_semantic", "D_constrained_gbnf"];
  const languages = options.languages ?? ["simon", "js", "python"];
  const maxRepairs = options.maxRepairAttempts ?? 3;
  const summaries: PilotConditionSummary[] = [];

  const simonRefDoc = describe({ manifest: REFERENCE_MANIFEST });
  const simonGbnf = exportGbnf(REFERENCE_MANIFEST);
  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco, { manifest: REFERENCE_MANIFEST });

  for (const condition of conditions) {
    for (const language of languages) {
      if ((condition === "C_simon_semantic" || condition === "D_constrained_gbnf") && language !== "simon") {
        continue;
      }
      let firstAttemptSyntaxValid = 0;
      let firstAttemptBehaviouralPass = 0;
      let repairSuccess = 0;
      let eventualPass = 0;
      let totalRepairAttempts = 0;
      let inputTokens = 0;
      let outputTokens = 0;
      let elapsedMs = 0;
      let capabilityViolations = 0;
      const failureCategories: Record<string, number> = {};

      for (const task of AI_PILOT_TASKS) {
        let basePrompt = `Language: ${language}\nTask ${task.id}: ${task.prompt}`;
        if (condition === "C_simon_semantic") basePrompt += `\n\n${simonRefDoc}`;
        if (condition === "D_constrained_gbnf") basePrompt += `\n\nGBNF Grammar:\n${simonGbnf}`;

        const r0 = await adapter.generate(basePrompt);
        inputTokens += r0.promptTokens;
        outputTokens += r0.completionTokens;
        elapsedMs += r0.elapsedMs;

        let out = verifyLanguagePilotCandidate(task, language, r0.text);
        if (out.errorKind !== "syntax") firstAttemptSyntaxValid++;
        if (out.ok) {
          firstAttemptBehaviouralPass++;
          eventualPass++;
          continue;
        }

        if (condition === "A_unassisted") {
          if (out.errorKind === "capability") capabilityViolations++;
          const k = out.errorKind ?? "runtime";
          failureCategories[k] = (failureCategories[k] ?? 0) + 1;
          continue;
        }

        // Bounded repair loop for B/C/D
        let solved = false;
        let lastCode = r0.text;
        for (let attempt = 1; attempt <= maxRepairs; attempt++) {
          totalRepairAttempts++;
          let feedback = `Previous attempt failed (${out.errorKind}): ${out.error ?? "error"}`;
          if (condition === "C_simon_semantic" && language === "simon") {
            const c = check(lastCode, { manifest: REFERENCE_MANIFEST });
            if (c.diagnostics[0]) {
              const g = idx.diagnoseWithContract(c.diagnostics[0], undefined, c.revision);
              feedback += `\nGuidance: ${g.why} Next: ${g.suggestedNextSteps.join("; ")}`;
            } else {
              void inspect;
              void patchNode;
            }
          }
          const rr = await adapter.generate(`${basePrompt}\n\n${feedback}\nRepair and output code only.`);
          inputTokens += rr.promptTokens;
          outputTokens += rr.completionTokens;
          elapsedMs += rr.elapsedMs;
          lastCode = rr.text;
          out = verifyLanguagePilotCandidate(task, language, lastCode);
          if (out.ok) {
            solved = true;
            repairSuccess++;
            eventualPass++;
            break;
          }
        }
        if (!solved) {
          if (out.errorKind === "capability") capabilityViolations++;
          const k = out.errorKind ?? "runtime";
          failureCategories[k] = (failureCategories[k] ?? 0) + 1;
        }
      }

      summaries.push({
        condition,
        language,
        sampleSize: AI_PILOT_TASKS.length,
        firstAttemptSyntaxValid,
        firstAttemptBehaviouralPass,
        repairSuccess,
        eventualPass,
        totalRepairAttempts,
        inputTokens,
        outputTokens,
        elapsedMs,
        capabilityViolations,
        wilson95Eventual: wilsonInterval(eventualPass, AI_PILOT_TASKS.length),
        failureCategories,
      });
    }
  }

  return {
    status: "COMPLETED",
    model: adapter.name,
    provider: adapter.provider,
    accessDiscovery,
    summaries,
  };
}
