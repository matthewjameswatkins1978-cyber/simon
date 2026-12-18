import { BUILTINS } from "./builtins.js";
import { describeCapabilityConstraints } from "./callables.js";
import { CapabilityManifest, CapabilityParam, Context, DEFAULT_LIMITS, PureLibrary, typeToString } from "./types.js";

function formatParam(p: CapabilityParam): string {
  const bounds = describeCapabilityConstraints(p);
  const suffix = bounds.length > 0 ? ` (${bounds.join(", ")})` : "";
  return `${p.name}: ${typeToString(p.type)}${suffix}`;
}

/**
 * Compact core language reference (~350-450 tokens) for contextual discovery workflows.
 * Lists language rules and active capability names without dumping all built-in/library catalogs.
 */
export function describeCore(context: Context): string {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const capNames = Array.from(context.manifest.capabilities.keys()).sort();
  const libNames = (context.libraries ?? []).map((l) => `${l.id}@${l.version}`).sort();
  return [
    "# Simon Core Reference",
    "Pure, deterministic, statically typed; handlers return state/ordered `action` values.",
    "Types: `num` (finite IEEE-754), `bool`, `text`, `unit` (`()`), `action`, `list<T>`, `{ k: T }`, `Option<T>` (`Some(v)|None`), `Outcome<T>` (`Ok(v)|Err(m)`).",
    "Syntax: `fn f(p: T = d) -> R = expr` | `{ let { a } = r; expr }`, `type V = A | B { x: num }`, `match v { ... }`, `if c { ... } else { ... }`, `0..n`, `v @ 1/4r`, `x |> f(y)`, `?hole`.",
    "Modules: `module id`, `import id [@ \"sha256:...\"] [as alias]`, `export type|fn`.",
    `Limits: fuel=${limits.maxFuel}, callDepth=${limits.maxCallDepth}, listLen=${limits.maxListLength}, actions=${limits.maxActions}.`,
    `Active capabilities: ${capNames.length > 0 ? capNames.join(", ") : "(none)"}`,
    ...(libNames.length > 0 ? [`Active pure libraries: ${libNames.join(", ")}`] : []),
  ].join("\n");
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
    "- Types: `num` (finite IEEE-754; `-0`->`0`; `/0` and non-finite results fail), `bool`, `text`, `unit` (`()`), `action`, `list<T>`, `{ k: T, ... }`, `Option<T>` (`Some(v)|None`), `Outcome<T>` (`Ok(v)|Err(m)`).",
    "- No implicit coercion, no truthiness, no null/undefined, no mutation, no loops, no recursion, no closures.",
    "- Operators: `+ - * / %` (num), `++` (text), `..` (half-open range), `@` (timed segment `hold`), `== != < <= > >=` (cmp), `&& || !` (bool), `|>` (pipe).",
    "- Literals & bindings: `1/4r`, `{ a, b: x }`, `{ ..s, a: x }`, `let { a, b: x } = rec`, `if cond { ... } else { ... }`.",
    "- Variants & match: `type Shape = Circle { r: num } | Dot`; construct `Circle { r: 5 }` or `Dot`; `match s { Circle { r } => r, Dot => 0 }` (exhaustive).",
    "- Declarations: `type Name = Type`, `fn name(p: T, q: T = val) -> R = expr` (or `{ ... }`), `on event(...) -> R { ... }`; calls accept named args `f(q: 2, p: 1)`.",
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
    'decl ::= ("export" ws1)? (variant-decl | type-decl | fn-decl) | on-decl',
    'variant-decl ::= "type" ws1 ident ws "=" ws "|"? ws ctor-decl (ws "|" ws ctor-decl)* ws',
    'ctor-decl ::= ident (ws "{" ws type-fields? ws "}")?',
    'type-decl ::= "type" ws1 ident ws "=" ws type-expr ws',
    'fn-decl ::= "fn" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws ("=" ws expr | block)',
    'on-decl ::= "on" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws ("=" ws expr | block)',
    'param-list ::= param (ws "," ws param)* (ws ",")?',
    'param ::= ident ws ":" ws type-expr (ws "=" ws expr)?',
    'type-expr ::= ("list" | "Option" | "Outcome") ws "<" ws type-expr ws ">" | "{" ws type-fields? ws "}" | ident ("." ident)?',
    'type-fields ::= param (ws "," ws param)* (ws ",")?',
    'block ::= "{" ws let-stmt* expr ws "}"',
    'let-stmt ::= "let" ws1 (ident | record-pat) ws "=" ws expr ws1',
    'match-expr ::= "match" ws1 expr ws "{" ws match-arm+ ws "}"',
    'match-arm ::= pattern ws "=>" ws (block | expr) (ws ",")?',
    'pattern ::= "_" | rational | number | string | "true" | "false" | record-pat | variant-pat | ident',
    'record-pat ::= "{" ws pat-fields? ws "}"',
    'pat-fields ::= pat-field (ws "," ws pat-field)* (ws ",")?',
    'pat-field ::= ident (ws ":" ws pattern)?',
    'variant-pat ::= (ident ".")? ident (ws "{" ws pat-fields? ws "}" | "(" ws pattern ws ")")?',
    'ctor-expr ::= (ident ".")? ident ws "{" ws record-fields? ws "}"',
    'expr ::= pipe-expr',
    'pipe-expr ::= bin-expr (ws "|>" ws pipe-target)*',
    `pipe-target ::= ${pipeTargetRule}`,
    'bin-expr ::= unary-expr (ws bin-op ws unary-expr)*',
    'if-expr ::= "if" ws1 expr ws block ws "else" ws block',
    'unary-expr ::= ("-" | "!")* postfix-expr',
    'postfix-expr ::= primary ("." ident)*',
    `primary ::= rational | number | string | "true" | "false" | "()" | hole | if-expr | match-expr | list-lit | record-lit | ctor-expr | qual-call | fn-call | ident | "(" ws expr ws ")"`,
    'fn-call ::= ident "(" ws arg-list? ws ")"',
    `qual-call ::= ${qualRule}`,
    'cap-call ::= cap-name "(" ws arg-list? ws ")"',
    `cap-name ::= ${capRule}`,
    ...(pureNames.length > 0 ? ['pure-call ::= pure-name "(" ws arg-list? ws ")"', `pure-name ::= ${pureRule}`] : []),
    'arg-list ::= arg-item (ws "," ws arg-item)* (ws ",")?',
    'arg-item ::= (ident ws ":" ws)? expr',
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
