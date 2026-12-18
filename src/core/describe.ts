import { BUILTINS } from "./builtins.js";
import { CapabilityManifest, CapabilityParam, Context, DEFAULT_LIMITS, PureLibrary, typeToString } from "./types.js";

function formatParam(p: CapabilityParam): string {
  const bounds: string[] = [];
  if (p.integer) bounds.push("int");
  if (p.min !== undefined || p.max !== undefined) {
    bounds.push(`${p.min ?? "-inf"}..${p.max ?? "+inf"}`);
  }
  if (p.maxLength !== undefined) bounds.push(`len<=${p.maxLength}`);
  if (p.format) bounds.push(p.format);
  if (p.enum) bounds.push(`enum[${p.enum.join("|")}]`);
  const suffix = bounds.length > 0 ? ` (${bounds.join(", ")})` : "";
  return `${p.name}: ${typeToString(p.type)}${suffix}`;
}

export function describe(context: Context): string {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const caps = Array.from(context.manifest.capabilities.values())
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => `- ${c.name}(${c.parameters.map(formatParam).join(", ")}) -> action [${c.effect}]`);

  const pureFns = (context.libraries ?? [])
    .flatMap((lib) => lib.functions)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((fn) => `- ${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> ${typeToString(fn.returnType)}`);

  const builtins = BUILTINS.map((b) => `- ${b.signature}`);

  return [
    "# Simon Language Reference",
    "",
    "Simon is a pure, deterministic, statically typed language. Programs compute state transitions and ordered `action` values; the host validates and executes actions.",
    "",
    "## Rules",
    "- Types: `num` (finite IEEE-754; `-0`->`0`; `/0` and non-finite results fail), `bool`, `text`, `unit` (`()`), `action`, `list<T>`, `{ k: T, ... }`.",
    "- No implicit coercion, no truthiness, no mutation, no loops, no recursion, no closures.",
    "- Operators: `+ - * / %` (num), `++` (text), `..` (half-open range), `@` (timed segment `hold`), `== != < <= > >=` (cmp), `&& || !` (bool), `|>` (pipe).",
    "- Literals & records: `1/4r` (`rat(1,4)`), `{ a, b: x }`, `{ ..s, a: x }` (closed update). Conditionals: `if cond { ... } else { ... }`.",
    "- Declarations: `type Name = Type`, `fn name(p: T) -> R = expr` (or `{ ... }`), `on event(...) -> R { ... }`.",
    "- Modules: `module id [version \"v\"]`, `import id [@ \"sha256:...\"] [as alias] [{ sym [as local] }]`, `export type|fn` (private by default).",
    "- Handlers: stateless `on ev(e: E) -> list<action>` (or 0 params), or stateful `on ev(s: S, e: E) -> { state: S, actions: list<action> }`.",
    "- Typed holes: `?name` marks an incomplete expression; incomplete programs type-check but cannot execute.",
    `- Limits: fuel=${limits.maxFuel}, callDepth=${limits.maxCallDepth}, listLen=${limits.maxListLength}, actions=${limits.maxActions}.`,
    "",
    "## Built-ins (pass named `fn` to combinators; use `map_ctx`/`filter_ctx` for extra context)",
    ...builtins,
    ...(pureFns.length > 0 ? ["", "## Active Pure Libraries", ...pureFns] : []),
    "",
    "## Active Capabilities (construct immutable `action` values)",
    ...(caps.length > 0 ? caps : ["- (none)"]),
    "",
    "## Example",
    "```simon",
    "fn step(i: num) -> action { turtle.forward(10 + i) }",
    "on draw(e: { n: num }) -> list<action> {",
    "  range(0, e.n) |> map(step)",
    "}",
    "```",
  ].join("\n");
}

export function exportGbnf(manifest: CapabilityManifest, libraries: readonly PureLibrary[] = []): string {
  const capNames = Array.from(manifest.capabilities.keys()).sort();
  const pureNames = libraries.flatMap((l) => l.functions.map((f) => f.name)).sort();
  const capRule = capNames.length > 0 ? capNames.map((n) => `"${n}"`).join(" | ") : 'ident "." ident';
  const pureRule = pureNames.length > 0 ? pureNames.map((n) => `"${n}"`).join(" | ") : "";
  const pipeTargetRule = pureNames.length > 0 ? "pure-call | fn-call" : "fn-call";
  const qualRule = pureNames.length > 0 ? "cap-call | pure-call" : "cap-call";

  return [
    "# Simon surface syntax GBNF (syntax + active qualified names only; semantic checks such as types, arity, bounds, scope, and recursion remain in check(); not validated against an external C++ GBNF engine)",
    'root ::= ws module-decl? ws import-decl* ws decl* ws',
    'module-decl ::= "module" ws1 module-id (ws1 "version" ws1 string)? ws',
    'import-decl ::= "import" ws1 module-id (ws "@" ws string)? (ws1 "as" ws1 ident)? (ws "{" ws import-items? ws "}")? ws',
    'import-items ::= import-item (ws "," ws import-item)* (ws ",")?',
    'import-item ::= ident (ws1 "as" ws1 ident)?',
    'module-id ::= ident ("." ident)*',
    'decl ::= ("export" ws1)? (type-decl | fn-decl) | on-decl',
    'type-decl ::= "type" ws1 ident ws "=" ws type-expr ws',
    'fn-decl ::= "fn" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws ("=" ws expr | block)',
    'on-decl ::= "on" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws ("=" ws expr | block)',
    'param-list ::= param (ws "," ws param)* (ws ",")?',
    'param ::= ident ws ":" ws type-expr',
    'type-expr ::= "list" ws "<" ws type-expr ws ">" | "{" ws type-fields? ws "}" | ident ("." ident)?',
    'type-fields ::= param (ws "," ws param)* (ws ",")?',
    'block ::= "{" ws let-stmt* expr ws "}"',
    'let-stmt ::= "let" ws1 ident ws "=" ws expr ws1',
    'expr ::= pipe-expr',
    'pipe-expr ::= bin-expr (ws "|>" ws pipe-target)*',
    `pipe-target ::= ${pipeTargetRule}`,
    'bin-expr ::= unary-expr (ws bin-op ws unary-expr)*',
    'if-expr ::= "if" ws1 expr ws block ws "else" ws block',
    'unary-expr ::= ("-" | "!")* postfix-expr',
    'postfix-expr ::= primary ("." ident)*',
    `primary ::= rational | number | string | "true" | "false" | "()" | hole | if-expr | list-lit | record-lit | qual-call | fn-call | ident | "(" ws expr ws ")"`,
    'fn-call ::= ident "(" ws arg-list? ws ")"',
    `qual-call ::= ${qualRule}`,
    'cap-call ::= cap-name "(" ws arg-list? ws ")"',
    `cap-name ::= ${capRule}`,
    ...(pureNames.length > 0 ? ['pure-call ::= pure-name "(" ws arg-list? ws ")"', `pure-name ::= ${pureRule}`] : []),
    'arg-list ::= expr (ws "," ws expr)* (ws ",")?',
    'list-lit ::= "[" ws arg-list? ws "]"',
    'record-lit ::= "{" ws record-fields? ws "}" | "{" ws ".." ident ws "," ws record-fields ws "}"',
    'record-fields ::= record-field (ws "," ws record-field)* (ws ",")?',
    'record-field ::= ident (ws ":" ws expr)?',
    'hole ::= "?" ident',
    'bin-op ::= "+" | "-" | "*" | "/" | "%" | "++" | ".." | "@" | "==" | "!=" | "<=" | ">=" | "<" | ">" | "&&" | "||"',
    'ident ::= [a-zA-Z_][a-zA-Z0-9_]*',
    'rational ::= [0-9]+ "/" [0-9]+ "r"',
    'number ::= [0-9]+ ("." [0-9]+)? ([eE] [+-]? [0-9]+)?',
    'string ::= "\\"" ([^"\\\\\\n] | "\\\\" (["\\\\ntr] | "u" [0-9a-fA-F]{4} | "u{" [0-9a-fA-F]{1,6} "}"))* "\\""',
    'ws ::= [ \\t\\r\\n]*',
    'ws1 ::= [ \\t\\r\\n]+',
  ].join("\n");
}
