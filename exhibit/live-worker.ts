import { clockLibrary } from "./clock.js";
import { BABY_CONNECT_LIBRARY } from "../src/baby/connect/library.js";
import { CONTROL_INFO } from "../src/baby/connect/controls.js";
import { BABY_MATHS_LIBRARY, MATHS_CALLABLE_OVERLAYS } from "../src/baby/maths/callables.js";
import { createExhibitHost, EXHIBIT_CAPABILITIES } from "../src/host/exhibit-capabilities.js";
import { createManifest } from "../src/host/registry.js";
import { BUILTINS, check, plan, typeToString } from "../src/core/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { CARTRIDGE_SCHEMA_VERSION, exportCartridge, loadCartridge } from "../src/cartridge/index.js";
import { lex } from "../src/core/lexer.js";
import { buildModuleSource } from "../src/repl/session.js";
import type { SessionResponse } from "../src/repl/index.js";
import { createConsoleHost, CONSOLE_CAPABILITIES } from "../src/host/console-capabilities.js";
import { createSessionManager, splitTopLevelDefinitions } from "../src/repl/index.js";
import type { SessionDefinition, SessionOperation } from "../src/repl/index.js";
import { run } from "../src/host/runner.js";

type Job = {
  operation: "run" | "eval" | "check" | "describe" | "define" | "catalog" | "inspect" | "cartridge";
  source: string;
  definitions: SessionDefinition[];
  parameters?: Record<string,number>;
  event?:string;
};

// An authoring-only profile. Neither the public worker nor its grants are modified.
const lineContracts = EXHIBIT_CAPABILITIES.filter(c => c.name === "gfx.segment");
const lineManifest = createManifest(lineContracts);

function plate(source: string, supplied: Record<string,number> = {},event="render") {
  const c = check(source, { manifest:lineManifest, libraries:[...ALL_STD_LIBRARIES,clockLibrary] });
  if (c.status !== "valid") return {status:"validation_error",diagnostics:c.diagnostics};
  const handler = c.handlers.get(event);
  if (!handler || handler.stateType || (handler.eventType && handler.eventType.kind !== "record")) {
    throw Error("A plate requires on render() or a numeric record event.");
  }
  const parameters: Record<string,number> = Object.create(null);
  if (handler.eventType?.kind === "record") {
    const fields = Object.entries(handler.eventType.fields);
    if (fields.length > 16) throw Error("Use up to 16 numeric controls.");
    for (const [name, type] of fields) {
      const value = Object.hasOwn(supplied,name) ? supplied[name]! : 0;
      if (type.kind !== "num" || !Number.isFinite(value)) throw Error("Expected a finite numeric control: "+name);
      parameters[name] = value;
    }
  }
  const result = plan(c,event,handler.eventType ? parameters : null);
  if (!result.ok) return {status:"validation_error",error:result.error};
  const host = createExhibitHost();
  const outcome = run(result,lineManifest,{
    ...host.grants,allowedCapabilities:new Set(["gfx.segment"]),allowedEffects:new Set(["graphics"])
  },host.executors);
  if (outcome.status !== "ok") throw Error(outcome.violations.join(", ") || outcome.status);
  return {status:"ok",operation:"plate",parameters,actions:result.actions,metrics:result.metrics,
    value:result.state, actionSpans:result.actionSpans, segments:host.segments,definitions:[]};
}

// Session checks group top-level lets into a handler. Translate diagnostics
// back to editor offsets rather than displaying locations in that wrapper.
function locate(r: SessionResponse, input: string, defs: SessionDefinition[], expr?: string) {
  if (!r.diagnostics?.length) return r;
  const generated = expr ?? buildModuleSource(defs);
  const entries = expr ? [expr] : defs.map(d => d.source);
  const ranges = entries.map(text => ({
    length: text.length, from: generated.indexOf(text), to: expr ? input.lastIndexOf(text) : input.indexOf(text)
  }));
  const diagnostics = r.diagnostics.map(d => {
    const range = ranges.find(x => x.from >= 0 && x.to >= 0 && d.span.start >= x.from && d.span.start <= x.from + x.length);
    if (!range || d.moduleId || d.span.moduleId) return d;
    const start = d.span.start - range.from + range.to;
    const prefix = input.slice(0,start);
    const span = { start, end: Math.min(input.length, start + d.span.end - d.span.start),
      line: prefix.split("\n").length, col: start - prefix.lastIndexOf("\n") };
    return { ...d, span };
  });
  return { ...r, diagnostics };
}

// A fresh candidate isolates failed edits. The caller retains only accepted definitions.
export function evaluate(job: Job) {
  if (job.operation === "catalog") {
    return { status: "ok", controlInfo:CONTROL_INFO, catalog: [
      ...BUILTINS.map(b => ({ name:b.name, signature:b.signature, summary:b.summary, module:"core" })),
      ...[...ALL_STD_LIBRARIES,BABY_MATHS_LIBRARY,BABY_CONNECT_LIBRARY,clockLibrary].flatMap(lib => lib.functions.map(f => ({
        ...(lib === BABY_MATHS_LIBRARY ? {contract:MATHS_CALLABLE_OVERLAYS[f.name]} : {}),
        name:f.name, module:lib.id, version:lib.version, summary:f.summary,
        signature:f.name+"("+f.params.map(p => p.name+": "+typeToString(p.type)).join(", ")+") -> "+typeToString(f.returnType)
      }))),
      ...[...CONSOLE_CAPABILITIES,...lineContracts].map(c => ({ name:c.name, module:c.name==="gfx.segment"?"plate":"cap.console", effect:c.effect,
        signature:c.name+"("+c.parameters.map(p => p.name+": "+typeToString(p.type)).join(", ")+") -> action", summary:c.description }))
    ] };
  }
  if (job.operation === "run") {
    // Detect the qualified call using SIMON tokens. Strings and comments
    // mentioning the editorial API do not switch capability profiles.
    const { tokens } = lex(job.source);
    if (tokens.some((t,i) => t.kind === "IDENT" && t.value === "gfx" &&
      tokens[i+1]?.kind === "DOT" && tokens[i+2]?.value === "segment" &&
      tokens[i+3]?.kind === "LPAREN")) return plate(job.source,job.parameters,job.event);
  }
  const manager = createSessionManager({additionalLibraries:[BABY_MATHS_LIBRARY,BABY_CONNECT_LIBRARY,clockLibrary]});
  let sequence = 0;
  let sessionId: string | undefined, revision: string | undefined;
  function send(operation: SessionOperation, args: Record<string, unknown>) {
    const res = manager.handle({ operation, arguments: args, sessionId,
      requestId: String(++sequence), requestSeq: sequence, expectedRevision: revision });
    sessionId = res.sessionId;
    revision = res.revision;
    return res;
  }
  const opened = send("open", { profile: "console", withStdlib: true });
  if (opened.status !== "ok") return opened;
  const input = job.source.replace(/\r\n/g,"\n");
  const source = input.trim();
  if (source.length > 65536) throw Error("Source exceeds 65536 characters");
  let definitions = job.definitions;
  let expr = source;
  const program = job.operation === "run" || job.operation === "define" || job.operation === "cartridge";
  if (program) {
    const clean = source.replace(/^(?:[ \t]*\/\/[^\n]*\n|\s*\n)*/, "");
    if (/^(fn|type|let|on)\s/.test(clean)) {
      // A blank line separates declarations from a final expression.
      const blocks = clean.split(/\r?\n[ \t]*\r?\n/);
      const tail = blocks.at(-1)!;
      expr = blocks.length > 1 && !/^(?:(?:fn|type|let|on)\b|\/\/|[}|])/.test(tail) && !/^\s/.test(tail) ? blocks.pop()! : "";
      const fresh = splitTopLevelDefinitions(blocks.join("\n\n"));
      if (!fresh.length) throw Error("Expected a named definition");
      definitions = job.operation !== "define" ? fresh :
        [...definitions.filter(d => !fresh.some(f => f.name === d.name && f.kind === d.kind)), ...fresh];
    } else if (job.operation !== "define") definitions = [];
  }
  const restored = send("restore", { definitions });
  if (restored.status !== "ok") return locate(restored, input, definitions);
  if (job.operation === "inspect") return send("inspect", { kind: "summary" });
  if (job.operation === "cartridge") {
    const host = createConsoleHost();
    const top = definitions.filter(d => d.kind !== "let").map(d => d.source);
    const body = definitions.filter(d => d.kind === "let").map(d => d.source);
    if (expr) {
      const type = send("check",{expr}).typeString;
      if (type !== "action" && type !== "list<action>") throw Error("Export an action, action list or on render() handler.");
      body.push(type === "action" ? "["+expr+"\n]" : expr);
      top.push("on render() -> list<action> {\n"+body.join("\n")+"\n}");
    } else if (!definitions.some(d => d.kind==="on" && d.name==="render") || body.length)
      throw Error("Use a final action expression or standalone render handler.");
    const program = top.join("\n\n");
    const libraries = [...ALL_STD_LIBRARIES,BABY_MATHS_LIBRARY,BABY_CONNECT_LIBRARY,clockLibrary];
    const checked = check(program, {manifest:host.manifest, libraries});
    if (checked.status !== "valid") throw Error(checked.diagnostics[0]?.message);
    const exported = exportCartridge({
      schema: CARTRIDGE_SCHEMA_VERSION, source:program, modules:[], assets:{},
      metadata:{ title:"SIMON sketch", author:"Unspecified", license:"Unspecified" },
      capabilities:{required:checked.requiredCapabilities.map(c=>c.name)},
      libraries:libraries.filter(l=>l.functions.some(f=>program.includes(f.name))).map(l=>l.id),
      seed:0,initialState:null,presentation:{entryEvent:"render",role:"console",canvas:{width:320,height:220}}
    });
    if (!exported.ok) throw Error(exported.message);
    const loaded = loadCartridge(exported.json, {...host,libraries});
    if (!loaded.ok) throw Error(loaded.message);
    return {status:"ok",json:exported.json};
  }
  if (job.operation === "describe") {
    const result = send("describe", { symbol: source, full: true });
    return result.status === "ok" ? result : send("describe", { query: source, full: true });
  }
  if (job.operation === "check") return locate(send("check", { expr }), input, definitions, expr);
  if (!expr && job.operation === "define") return { ...restored, definitions };
  const res = expr ? send("eval", { expr }) :
    definitions.some(d => d.kind === "on" && d.name === (job.event??"render"))
      ? send("plan", { event: job.event??"render", payload: job.parameters??null, state: null, execute: false }) : restored;
  if (res.status !== "ok") return locate(res, input, definitions, expr || undefined);
  if (res.actions?.length) {
    const host = createConsoleHost();
    const checked = run({ actions: res.actions }, host.manifest, host.grants, host.executors);
    if (checked.status !== "ok") throw Error(checked.violations?.join(", ") || checked.status);
  }
  return { ...res, definitions };
}

if (typeof self !== "undefined" && typeof document === "undefined") {
  self.onmessage = ({ data }) => {
    try { self.postMessage(evaluate(data)); }
    catch (e) { self.postMessage({ status: "validation_error", error: { code: "INPUT", message: String(e) } }); }
  };
}
