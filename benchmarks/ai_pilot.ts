/**
 * SIMON-AI-PILOT-001 / 001A: Held-out comparative AI evaluation harness (Simon vs JS vs Python).
 *
 * IMPORTANT SECURITY BOUNDARY:
 * - Simon candidates always execute deterministically through Simon's pure check()/plan() kernel.
 * - `runTrustedReferenceJs` and `runTrustedReferencePython` are bounded child-process runners
 *   for TRUSTED reference-solution verification only. They share the host filesystem and
 *   network stack and DO NOT constitute a security sandbox.
 * - Untrusted model-generated JS and Python default to fail-closed refusal (`isolation_unavailable`)
 *   unless an independently qualified `IsolationBackend` (`qualifiedForUntrusted: true`) is supplied.
 */

import { spawn, spawnSync } from "node:child_process";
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
export type ExecutionTrust = "trusted_reference" | "untrusted_generated";
export type PilotCondition =
  | "A_unassisted"
  | "B_checked_repair"
  | "C_simon_semantic"
  | "D_constrained_gbnf";

export interface SubprocessLimits {
  readonly timeoutMs?: number;
  readonly maxOutputBytes?: number;
}

export interface IsolationBackend {
  readonly id: string;
  readonly qualifiedForUntrusted: boolean;
  executeJs(
    code: string,
    fnName: string,
    inputs: readonly unknown[],
    limits?: SubprocessLimits
  ): Promise<SandboxOutcome>;
  executePython(
    code: string,
    fnName: string,
    inputs: readonly unknown[],
    limits?: SubprocessLimits
  ): Promise<SandboxOutcome>;
}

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
  readonly extractSimonOutput: (
    actions: readonly { readonly capability: string; readonly args: readonly unknown[] }[]
  ) => unknown;
  readonly references: Readonly<Record<PilotLanguage, string>>;
}

export interface SandboxOutcome {
  readonly ok: boolean;
  readonly results?: readonly unknown[];
  readonly errorKind?:
    | "syntax"
    | "runtime"
    | "timeout"
    | "output_limit"
    | "capability"
    | "mismatch"
    | "isolation_unavailable";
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

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      stdio: "ignore",
      timeout: 1500,
    });
  } else {
    // POSIX: killing the direct PID only; descendant termination is not guaranteed without a process-group/cgroup.
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // process may have already exited
    }
  }
}

/**
 * Bounded async child-process runner that enforces per-stream stdout/stderr byte limits
 * incrementally DURING execution and kills the target process on overflow or timeout.
 */
function runBoundedChildProcess(
  exe: string,
  args: readonly string[],
  stdinData: string,
  limits: SubprocessLimits = {}
): Promise<SandboxOutcome> {
  const timeoutMs = limits.timeoutMs ?? 2000;
  const maxOutputBytes = limits.maxOutputBytes ?? 65_536;

  return new Promise((resolve) => {
    const child = spawn(exe, args, {
      env: sanitizedEnv(),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;

    const finish = (outcome: SandboxOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };

    const timer = setTimeout(() => {
      killProcessTree(child.pid);
      child.stdout?.destroy();
      child.stderr?.destroy();
      finish({
        ok: false,
        errorKind: "timeout",
        error: `Subprocess exceeded ${timeoutMs}ms timeout`,
      });
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.byteLength;
      if (stdoutBytes > maxOutputBytes) {
        killProcessTree(child.pid);
        child.stdout.destroy();
        child.stderr.destroy();
        finish({
          ok: false,
          errorKind: "output_limit",
          error: `Subprocess stdout exceeded maxOutputBytes (${maxOutputBytes}) during execution`,
        });
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes += chunk.byteLength;
      if (stderrBytes > maxOutputBytes) {
        killProcessTree(child.pid);
        child.stdout.destroy();
        child.stderr.destroy();
        finish({
          ok: false,
          errorKind: "output_limit",
          error: `Subprocess stderr exceeded maxOutputBytes (${maxOutputBytes}) during execution`,
        });
        return;
      }
      stderrChunks.push(chunk);
    });

    child.on("error", (err) => {
      finish({
        ok: false,
        errorKind: "runtime",
        error: err.message,
      });
    });

    child.on("close", (code) => {
      if (settled) return;
      const stdout = Buffer.concat(stdoutChunks).toString("utf8");
      const stderr = Buffer.concat(stderrChunks).toString("utf8");
      if (code !== 0) {
        const snippet = stderr.slice(0, 500);
        finish({
          ok: false,
          errorKind: snippet.includes("SyntaxError") ? "syntax" : "runtime",
          error: snippet || `Exited with status ${code}`,
        });
        return;
      }
      try {
        finish(JSON.parse(stdout) as SandboxOutcome);
      } catch (e) {
        finish({
          ok: false,
          errorKind: "runtime",
          error: `Invalid runner JSON output: ${String(e)}`,
        });
      }
    });

    child.stdin.on("error", () => {
      // ignore EPIPE if child exits early
    });
    child.stdin.end(stdinData, "utf8");
  });
}

/**
 * Trusted reference-solution JS runner (NOT a security sandbox).
 * Runs with sanitized env, `--disallow-code-generation-from-strings`, streaming output cap, and process-tree kill.
 */
export function runTrustedReferenceJs(
  code: string,
  fnName: string,
  inputs: readonly unknown[],
  limits?: SubprocessLimits
): Promise<SandboxOutcome> {
  const wrappedEsm = `${code}\nimport { readFileSync } from "node:fs";\nconst payload = JSON.parse(readFileSync(0, "utf8"));\nconst out = payload.inputs.map((x) => ${fnName}(x));\nprocess.stdout.write(JSON.stringify({ ok: true, results: out }));\n`;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(wrappedEsm, "utf8").toString("base64")}`;
  return runBoundedChildProcess(
    process.execPath,
    ["--disallow-code-generation-from-strings", "--input-type=module", "-e", `import ${JSON.stringify(dataUrl)};`],
    JSON.stringify({ inputs }),
    limits
  );
}

let cachedPythonExe: string | null = null;
function resolvePythonExe(): string {
  if (cachedPythonExe) return cachedPythonExe;
  const probe =
    process.platform === "win32"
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
 * Trusted reference-solution Python runner (NOT a security sandbox).
 * Runs with `python -I -S`, sanitized env, streaming output cap, and process-tree kill.
 */
export function runTrustedReferencePython(
  code: string,
  fnName: string,
  inputs: readonly unknown[],
  limits?: SubprocessLimits
): Promise<SandboxOutcome> {
  const harness = `
import sys, json
try:
    payload = json.loads(sys.stdin.read())
    ns = {}
    exec(compile(payload["code"], "<reference>", "exec"), ns, ns)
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
  return runBoundedChildProcess(
    resolvePythonExe(),
    ["-I", "-S", "-c", harness],
    JSON.stringify({ code, fnName, inputs }),
    limits
  );
}

export const AI_PILOT_TASKS: readonly PilotTask[] = [
  {
    id: "P01_math_safe",
    category: "mathematical_computation",
    title: "Safe ratio with non-negative numerator and non-zero denominator",
    prompt:
      "Implement solve(e) where e={a,b}: if a<0 or b==0 return {label:'err',value:-1}, else {label:'ok',value:a/b} (normalizing -0 to 0).",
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
    prompt:
      "Implement solve(e) where e={xs,idx}: keep positive even integers, double them, return element at idx or -1.",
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
    title: "Configurable rectangle helper with default color",
    prompt:
      "Define rect(w, h, color='ink') returning color, forward(w), turn(90), forward(h); solve(e) uses default when !useBlue else 'blue'.",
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
      js: `function rect(w, h, color = "ink") {
  return [color, w, 90, h];
}
export function solve(e) {
  return e.useBlue ? rect(e.w, e.h, "blue") : rect(e.w, e.h);
}`,
      python: `def rect(w, h, color="ink"):
    return [color, w, 90, h]

def solve(e):
    return rect(e["w"], e["h"], color="blue") if e["useBlue"] else rect(e["w"], e["h"])`,
    },
  },
  {
    id: "P04_music_exact_time",
    category: "music_exact_time",
    title: "Euclidean rhythm pitches with exact rational triplet check",
    prompt:
      "Compute euclid(hits,4), verify exact rational 1/3 + 1/3 + 1/3 == 1/1, emit pitches for true beats.",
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
      js: `function gcd(a, b) { return b === 0 ? Math.abs(a) : gcd(b, a % b); }
function addRat(x, y) {
  const n = x.n * y.d + y.n * x.d, d = x.d * y.d, g = gcd(n, d);
  return { n: n / g, d: d / g };
}
export function solve(e) {
  const t = addRat(addRat({ n: 1, d: 3 }, { n: 1, d: 3 }), { n: 1, d: 3 });
  if (t.n !== 1 || t.d !== 1 || e.hits <= 0) return [];
  const out = [];
  for (let i = 0; i < 4; i++) {
    if (((i * e.hits) % 4) < e.hits) out.push(60 + i * 2);
  }
  return out;
}`,
      python: `from fractions import Fraction
def solve(e):
    hits = e["hits"]
    if Fraction(1, 3) + Fraction(1, 3) + Fraction(1, 3) != Fraction(1, 1) or hits <= 0:
        return []
    return [60 + i * 2 for i in range(4) if ((i * hits) % 4) < hits]`,
    },
  },
  {
    id: "P05_cross_media",
    category: "cross_media_composition",
    title: "Cross-media graphics and music action sequence from single source",
    prompt:
      "For each v>0 in e.amps emit [forward, v] and [note, 60+v/10, 0, 0.5, 0.8].",
    eventName: "solve",
    cases: [
      {
        input: { amps: [20, 0, 40] },
        expected: [
          ["turtle.forward", 20],
          ["music.note", 62, 0, 0.5, 0.8],
          ["turtle.forward", 40],
          ["music.note", 64, 0, 0.5, 0.8],
        ],
      },
      { input: { amps: [0, -5] }, expected: [], hidden: true },
    ],
    extractSimonOutput: (actions) => actions.map((a) => [a.capability, ...a.args]),
    references: {
      simon: `fn is_pos(x: num) -> bool = x > 0
fn emit_pair(v: num) -> list<action> = [turtle.forward(v), music.note(60 + (v / 10), 0, 0.5, 0.8)]
on solve(e: { amps: list<num> }) -> list<action> =
  e.amps |> filter(is_pos) |> map(emit_pair) |> flatten()`,
      js: `export function solve(e) {
  return e.amps
    .filter((v) => v > 0)
    .flatMap((v) => [["turtle.forward", v], ["music.note", 60 + v / 10, 0, 0.5, 0.8]]);
}`,
      python: `def solve(e):
    out = []
    for v in e["amps"]:
        if v > 0:
            out.append(["turtle.forward", v])
            out.append(["music.note", 60 + v / 10, 0, 0.5, 0.8])
    return out`,
    },
  },
  {
    id: "P06_stateful_app",
    category: "stateful_interactive",
    title: "Variant state machine over command list",
    prompt:
      "Step Idle -> Playing{beat} -> Paused{beat} on play/tick/pause/reset; return 'idle:0' or 'paused:<beat>'.",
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
    prompt:
      "Construct Square{side} and compute score(s, scale=1) -> side*side + side*4*scale.",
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
      js: `function score(s, scale = 1) {
  return s.side * s.side + s.side * 4 * scale;
}
export function solve(e) {
  return score({ tag: "Square", side: e.side }, e.scale);
}`,
      python: `def score(s, scale=1):
    return s["side"] * s["side"] + s["side"] * 4 * scale

def solve(e):
    return score({"tag": "Square", "side": e["side"]}, scale=e["scale"])`,
    },
  },
  {
    id: "P08_library_discovery",
    category: "library_discovery",
    title: "Compose std.math.lerp and std.text.trim",
    prompt: "Compute math.lerp(a,b,t) and text.trim(s).",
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
      js: `function scale(x) { return x * 3; }
export function solve(e) { return scale(e.x); }`,
      python: `def scale(x):
    return x * 3

def solve(e):
    return scale(e["x"])`,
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

/**
 * Evaluate a task candidate. Defaults to fail-closed `trust: "untrusted_generated"`.
 * Untrusted JS/Python MUST NOT execute without an `isolationBackend` marked `qualifiedForUntrusted: true`.
 */
export async function verifyLanguagePilotCandidate(
  task: PilotTask,
  lang: PilotLanguage,
  source: string,
  options: {
    readonly trust?: ExecutionTrust;
    readonly isolationBackend?: IsolationBackend;
    readonly limits?: SubprocessLimits;
  } = {}
): Promise<SandboxOutcome> {
  if (lang === "simon") return verifySimonPilotCandidate(task, source);

  const trust: ExecutionTrust = options.trust ?? "untrusted_generated";
  const inputs = task.cases.map((c) => c.input);

  let out: SandboxOutcome;
  if (trust === "trusted_reference") {
    out =
      lang === "js"
        ? await runTrustedReferenceJs(source, "solve", inputs, options.limits)
        : await runTrustedReferencePython(source, "solve", inputs, options.limits);
  } else {
    const backend = options.isolationBackend;
    if (!backend || backend.qualifiedForUntrusted !== true) {
      return {
        ok: false,
        errorKind: "isolation_unavailable",
        error: "Untrusted JS/Python execution disabled: no independently qualified OS/container isolation backend configured",
      };
    }
    out =
      lang === "js"
        ? await backend.executeJs(source, "solve", inputs, options.limits)
        : await backend.executePython(source, "solve", inputs, options.limits);
  }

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

export async function verifyAllPilotReferences(): Promise<{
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
}> {
  const rows = [];
  for (const task of AI_PILOT_TASKS) {
    const sOut = await verifyLanguagePilotCandidate(task, "simon", task.references.simon, { trust: "trusted_reference" });
    const jOut = await verifyLanguagePilotCandidate(task, "js", task.references.js, { trust: "trusted_reference" });
    const pOut = await verifyLanguagePilotCandidate(task, "python", task.references.python, { trust: "trusted_reference" });
    rows.push({
      id: task.id,
      category: task.category,
      simonTokens: encodeO200k(task.references.simon).length,
      jsTokens: encodeO200k(task.references.js).length,
      pythonTokens: encodeO200k(task.references.python).length,
      simonOk: sOut.ok,
      jsOk: jOut.ok,
      pythonOk: pOut.ok,
    });
  }
  return {
    allPassed: rows.every((r) => r.simonOk && r.jsOk && r.pythonOk),
    rows,
  };
}

export interface PilotConditionSummary {
  readonly condition: PilotCondition;
  readonly language: PilotLanguage;
  readonly decodingConstraint: "prompt_only" | "none";
  readonly sampleSize: number;
  readonly attemptedEvaluations: number;
  readonly unavailableEvaluations: number;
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
    readonly isolationBackend?: IsolationBackend;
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
      let attemptedEvaluations = 0;
      let unavailableEvaluations = 0;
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

        let out = await verifyLanguagePilotCandidate(task, language, r0.text, {
          trust: "untrusted_generated",
          isolationBackend: options.isolationBackend,
        });
        if (out.errorKind === "isolation_unavailable") {
          unavailableEvaluations++;
        } else {
          attemptedEvaluations++;
        }
        if (out.errorKind !== "syntax" && out.errorKind !== "isolation_unavailable") {
          firstAttemptSyntaxValid++;
        }
        if (out.ok) {
          firstAttemptBehaviouralPass++;
          eventualPass++;
          continue;
        }

        if (condition === "A_unassisted" || out.errorKind === "isolation_unavailable") {
          if (out.errorKind === "capability") capabilityViolations++;
          const k = out.errorKind ?? "runtime";
          failureCategories[k] = (failureCategories[k] ?? 0) + 1;
          continue;
        }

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
          out = await verifyLanguagePilotCandidate(task, language, lastCode, {
            trust: "untrusted_generated",
            isolationBackend: options.isolationBackend,
          });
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
        decodingConstraint: condition === "D_constrained_gbnf" ? "prompt_only" : "none",
        sampleSize: AI_PILOT_TASKS.length,
        attemptedEvaluations,
        unavailableEvaluations,
        firstAttemptSyntaxValid,
        firstAttemptBehaviouralPass,
        repairSuccess,
        eventualPass,
        totalRepairAttempts,
        inputTokens,
        outputTokens,
        elapsedMs,
        capabilityViolations,
        wilson95Eventual: wilsonInterval(eventualPass, attemptedEvaluations),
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
