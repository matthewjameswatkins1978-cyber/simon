import { BUILTINS } from "./builtins.js";
import { CapabilityManifest, CapabilityParam, Context, DEFAULT_LIMITS, typeToString } from "./types.js";

function formatParam(p: CapabilityParam): string {
  const bounds: string[] = [];
  if (p.integer) bounds.push("int");
  if (p.min !== undefined || p.max !== undefined) {
    bounds.push(`${p.min ?? "-inf"}..${p.max ?? "+inf"}`);
  }
  if (p.maxLength !== undefined) bounds.push(`len<=${p.maxLength}`);
  if (p.enum) bounds.push(`enum[${p.enum.join("|")}]`);
  const suffix = bounds.length > 0 ? ` (${bounds.join(", ")})` : "";
  return `${p.name}: ${typeToString(p.type)}${suffix}`;
}

export function describe(context: Context): string {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const caps = Array.from(context.manifest.capabilities.values())
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => `- ${c.name}(${c.parameters.map(formatParam).join(", ")}) -> action [${c.effect}]`);

  const builtins = BUILTINS.map((b) => `- ${b.signature}`);

  return [
    "# Simon Language Reference",
    "",
    "Simon is a pure, deterministic, statically typed language. Programs compute state transitions and ordered `action` values; the host validates and executes actions.",
    "",
    "## Rules",
    "- Types: `num` (finite IEEE-754; `-0`->`0`; `/0` and non-finite results fail), `bool`, `text`, `unit` (`()`), `action`, `list<T>`, `{ k: T, ... }`.",
    "- No implicit coercion, no truthiness, no mutation, no loops, no recursion, no closures.",
    "- Operators: `+ - * / %` (num), `++` (text), `== !=` (same type), `< <= > >=` (num), `&& || !` (bool). Conditionals: `if cond { ... } else { ... }`.",
    "- Declarations: `type Name = Type`, `fn name(p: T) -> R { let x = ...; expr }`, `on event(...) -> R { ... }`.",
    "- Handlers: stateless `on ev(e: E) -> list<action>` (or 0 params), or stateful `on ev(s: S, e: E) -> { state: S, actions: list<action> }`.",
    "- Typed holes: `?name` marks an incomplete expression; incomplete programs type-check but cannot execute.",
    `- Limits: fuel=${limits.maxFuel}, callDepth=${limits.maxCallDepth}, listLen=${limits.maxListLength}, actions=${limits.maxActions}.`,
    "",
    "## Built-ins (pass named `fn` to combinators; use `map_ctx`/`filter_ctx` for extra context)",
    ...builtins,
    "",
    "## Active Capabilities (construct immutable `action` values)",
    ...(caps.length > 0 ? caps : ["- (none)"]),
    "",
    "## Example",
    "```simon",
    "fn step(i: num) -> action { turtle.forward(10 + i) }",
    "on draw(e: { n: num }) -> list<action> {",
    "  map(range(0, e.n), step)",
    "}",
    "```",
  ].join("\n");
}

export function exportGbnf(manifest: CapabilityManifest): string {
  const capNames = Array.from(manifest.capabilities.keys()).sort();
  const capRule =
    capNames.length > 0
      ? capNames.map((n) => `"${n}"`).join(" | ")
      : 'ident "." ident';

  return [
    'root ::= ws decl* ws',
    'decl ::= type-decl | fn-decl | on-decl',
    'type-decl ::= "type" ws1 ident ws "=" ws type-expr ws',
    'fn-decl ::= "fn" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws block',
    'on-decl ::= "on" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws block',
    'param-list ::= param (ws "," ws param)*',
    'param ::= ident ws ":" ws type-expr',
    'type-expr ::= "list" ws "<" ws type-expr ws ">" | "{" ws type-fields? ws "}" | ident',
    'type-fields ::= param (ws "," ws param)*',
    'block ::= "{" ws let-stmt* expr ws "}"',
    'let-stmt ::= "let" ws1 ident ws "=" ws expr ws',
    'expr ::= if-expr | bin-expr',
    'if-expr ::= "if" ws1 expr ws block ws "else" ws block',
    'bin-expr ::= unary-expr (ws bin-op ws unary-expr)*',
    'unary-expr ::= ("-" | "!")? postfix-expr',
    'postfix-expr ::= primary ("." ident | "(" ws arg-list? ws ")")*',
    'primary ::= number | string | "true" | "false" | "()" | hole | list-lit | record-lit | ident | "(" ws expr ws ")"',
    'cap-call ::= cap-name "(" ws arg-list? ws ")"',
    `cap-name ::= ${capRule}`,
    'arg-list ::= expr (ws "," ws expr)*',
    'list-lit ::= "[" ws arg-list? ws "]"',
    'record-lit ::= "{" ws record-fields? ws "}"',
    'record-fields ::= record-field (ws "," ws record-field)*',
    'record-field ::= ident ws ":" ws expr',
    'hole ::= "?" ident',
    'bin-op ::= "+" | "-" | "*" | "/" | "%" | "++" | "==" | "!=" | "<=" | ">=" | "<" | ">" | "&&" | "||"',
    'ident ::= [a-zA-Z_][a-zA-Z0-9_]*',
    'number ::= [0-9]+ ("." [0-9]+)? ([eE] [+-]? [0-9]+)?',
    'string ::= "\\"" ([^"\\\\\\n] | "\\\\" ["\\\\ntr])* "\\""',
    'ws ::= [ \\t\\r\\n]*',
    'ws1 ::= [ \\t\\r\\n]+',
  ].join("\n");
}
