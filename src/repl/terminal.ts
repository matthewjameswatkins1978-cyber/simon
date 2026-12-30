import { lex, TokenKind } from "../core/lexer.js";
import readline from "node:readline";
import { ModuleResolver } from "../core/types.js";
import { createSessionManager, SessionManager } from "./session.js";
import { SessionResponse } from "./protocol.js";

export interface TerminalReplOptions {
  readonly manager?: SessionManager;
  readonly profile?: "reference" | "exhibit" | "pure";
  readonly withStdlib?: boolean;
  readonly moduleResolver?: ModuleResolver;
}

export interface TerminalStepOutput {
  readonly input: string;
  readonly response: SessionResponse;
  readonly text: string;
}

const closing: Partial<Record<TokenKind, TokenKind>> = {
  LPAREN: "RPAREN", LBRACE: "RBRACE", LBRACKET: "RBRACKET",
};

function inputState(src: string): "complete" | "incomplete" | "invalid" {
  const { tokens, diagnostics } = lex(src);
  if (diagnostics.length) return "invalid";
  const stack: TokenKind[] = [];
  for (const { kind } of tokens) {
    const end = closing[kind];
    if (end) stack.push(end);
    else if (kind === "RPAREN" || kind === "RBRACE" || kind === "RBRACKET") {
      if (stack.pop() !== kind) return "invalid";
    }
  }
  return stack.length ? "incomplete" : "complete";
}

export function isBalancedInput(src: string): boolean {
  return inputState(src) === "complete";
}

// Both scripted and interactive sessions must release invalid input to
// the parser immediately. Waiting for another line cannot repair it.
function createInputBuffer() {
  let pending = "";
  return (raw: string): string | undefined => {
    const command = raw.trim();
    if ([":cancel", ":q", ":quit", ":exit"].includes(command)) {
      pending = "";
      return command === ":cancel" ? "" : command;
    }
    pending = pending ? pending + "\n" + raw : raw;
    if (inputState(pending) === "incomplete") return undefined;
    const ready = pending;
    pending = "";
    return ready;
  };
}

export function formatTerminalResponse(res: SessionResponse): string {
  if (res.status !== "ok") {
    if (res.diagnostics && res.diagnostics.length > 0) {
      return res.diagnostics
        .map((d, i) => {
          const g = res.guidance?.[i];
          const hint = g?.suggestedNextSteps?.[0] ? ` | Next: ${g.suggestedNextSteps[0]}` : "";
          const loc = d.moduleId ? `${d.moduleId}:L${d.span.line}:${d.span.col}` : `L${d.span.line}:${d.span.col}`;
          return `Simon Says: [${d.code}] ${loc} ${d.message}${hint}`;
        })
        .join("\n");
    }
    return `Simon Says: [${res.error?.code ?? res.status}] ${res.error?.message ?? res.status}`;
  }

  if (res.discovery) return res.discovery.compact;
  if (res.exportedSource !== undefined) return res.exportedSource || "(empty session)";
  if (res.operation === "define" || res.operation === "replace" || res.operation === "delete" || res.operation === "undo" || res.operation === "redo" || res.operation === "reset") {
    return `${res.operation}: ok (rev=${res.revision.slice(0, 14)}..., defs=${res.definitions?.length ?? 0})`;
  }
  if (res.operation === "inspect") {
    return JSON.stringify(res.value, null, 2);
  }
  if (res.operation === "eval") {
    const pres = res.presentation ? res.presentation.textFallback : JSON.stringify(res.value);
    return `${pres} : ${res.typeString ?? "unknown"}`;
  }
  return "ok";
}

export function createTerminalCommandHandler(opts: TerminalReplOptions = {}) {
  const manager = opts.manager ?? createSessionManager(opts.moduleResolver ? { moduleResolver: opts.moduleResolver } : {});
  let reqCounter = 1;
  let requestSeq = 1;
  const openSeq = requestSeq++;
  const openRes = manager.handle({
    requestId: `term-${reqCounter++}`,
    requestSeq: openSeq,
    operation: "open",
    arguments: {
      profile: opts.profile ?? "reference",
      withStdlib: opts.withStdlib ?? true,
    },
  });
  const sessionId = openRes.sessionId;
  let currentRevision = openRes.revision;
  let closed = false;

  const track = (res: SessionResponse): SessionResponse => {
    if (res.committed && res.revision) currentRevision = res.revision;
    return res;
  };

  const nextId = () => `term-${reqCounter++}`;
  const nextSeq = () => requestSeq++;

  return {
    sessionId,
    manager,
    isClosed: () => closed,
    executeLine(rawLine: string): TerminalStepOutput | null {
      const line = rawLine.trim();
      if (line.length === 0 || line.split("\n").every(part => !part.trim() || part.trimStart().startsWith("//"))) return null;

      if (line === ":quit" || line === ":q" || line === ":exit") {
        const res = manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, operation: "close" });
        closed = true;
        return { input: line, response: res, text: "Session closed." };
      }

      if (line === ":undo") {
        const res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "undo" }));
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line === ":redo") {
        const res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "redo" }));
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line === ":export") {
        const res = manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, operation: "export" });
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line === ":reset") {
        const res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "reset" }));
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line === ":refresh") {
        const res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "refresh_dependencies" }));
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line === ":inspect") {
        const res = manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, operation: "inspect" });
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line.startsWith(":delete ")) {
        const name = line.slice(8).trim();
        const res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "delete", arguments: { name } }));
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line.startsWith(":type ")) {
        const expr = line.slice(6).trim();
        const res = manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, operation: "check", arguments: { expr } });
        const text = res.status === "ok" ? (res.typeString ?? "unknown") : formatTerminalResponse(res);
        return { input: line, response: res, text };
      }
      if (line.startsWith(":find ")) {
        const query = line.slice(6).trim();
        const res = manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, operation: "describe", arguments: { query } });
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }
      if (line === ":help" || line.startsWith(":help ")) {
        const sym = line.slice(5).trim();
        const res = manager.handle({
          requestId: nextId(),
          requestSeq: nextSeq(),
          sessionId,
          operation: "describe",
          arguments: sym ? { symbol: sym } : {},
        });
        const prefix = sym
          ? ""
          : "Commands: :type <expr> | :find <q> | :help [sym] | :inspect | :refresh | :delete <name> | :undo | :redo | :export | :reset | :cancel | :quit\n";
        return { input: line, response: res, text: prefix + formatTerminalResponse(res) };
      }

      if (/^(import|let|(?:export\s+)?(?:fn|type)|on)\b/.test(line)) {
        let res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "define", arguments: { source: line } }));
        if (res.status === "validation_error" && res.error?.code === "DUPLICATE_DEFINITION") {
          res = track(manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, expectedRevision: currentRevision, operation: "replace", arguments: { source: line } }));
        }
        return { input: line, response: res, text: formatTerminalResponse(res) };
      }

      const res = manager.handle({ requestId: nextId(), requestSeq: nextSeq(), sessionId, operation: "eval", arguments: { expr: line } });
      return { input: line, response: res, text: formatTerminalResponse(res) };
    },
  };
}

export function runTerminalCommands(lines: readonly string[], opts: TerminalReplOptions = {}): TerminalStepOutput[] {
  const handler = createTerminalCommandHandler(opts);
  const outputs: TerminalStepOutput[] = [];
  const collect = createInputBuffer();
  for (const raw of lines) {
    const buffer = collect(raw);
    if (buffer === undefined) continue;
    const out = handler.executeLine(buffer);
    if (out) outputs.push(out);
    if (handler.isClosed()) break;
  }
  return outputs;
}

export function startTerminalRepl(opts: TerminalReplOptions = {}): void {
  const handler = createTerminalCommandHandler(opts);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "simon> " });
  const collect = createInputBuffer();

  console.log(`Simon Interactive REPL (session=${handler.sessionId}). Type :help for commands, :cancel to discard input, :quit to exit.`);
  rl.prompt();

  rl.on("line", (line) => {
    const buffer = collect(line);
    if (buffer === undefined) {
      rl.setPrompt("...    ");
      rl.prompt();
      return;
    }
    rl.setPrompt("simon> ");
    const out = handler.executeLine(buffer);
    if (out) console.log(out.text);
    if (handler.isClosed()) {
      rl.close();
      return;
    }
    rl.prompt();
  });

  rl.on("close", () => {
    if (!handler.isClosed()) {
      handler.executeLine(":quit");
    }
  });
}
