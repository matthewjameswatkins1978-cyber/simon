/**
 * Development-time declarative schema for Simon Pattern, Binding, and Expression AST nodes.
 * Drives scripts/gen-node-schema.mjs -> src/core/node_schema.generated.ts.
 * Does NOT encode parser precedence, type inference, exhaustiveness, evaluation, or formatting rules.
 */

export const SUPPORTED_REPRESENTATIONS = /** @type {const} */ ([
  "simon-a",
  "simon-b",
  "simon-c",
  "simon-lisp",
  "simon-ir",
]);

export const SEMANTIC_NODE_DESCRIPTIONS = [
  // Pattern & destructuring family
  { kind: "WildcardPat", family: "pattern", fields: [], children: [], irTag: "_", evalOrderSignificant: false, spanRole: "pattern", grammarRule: "pattern", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "IdentPat", family: "pattern", fields: ["name"], children: [], irTag: "id", evalOrderSignificant: false, spanRole: "pattern", grammarRule: "pattern", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "LitPat", family: "pattern", fields: ["value"], children: [], irTag: "lit", evalOrderSignificant: false, spanRole: "pattern", grammarRule: "pattern", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "RecordPat", family: "pattern", fields: ["fields"], children: ["fields[].pattern"], irTag: "rec_pat", evalOrderSignificant: false, spanRole: "pattern", grammarRule: "record-pat", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "VariantPat", family: "pattern", fields: ["qualifier", "tag", "fields", "positional"], children: ["positional", "fields[].pattern"], irTag: "ctor_pat", evalOrderSignificant: false, spanRole: "pattern", grammarRule: "variant-pat", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "LetStmt", family: "binding", fields: ["name", "pattern", "value"], children: ["pattern", "value"], irTag: "let", evalOrderSignificant: true, spanRole: "statement", grammarRule: "let-stmt", supportedRepresentations: SUPPORTED_REPRESENTATIONS },

  // Expression family (all 21 Expr kinds)
  { kind: "NumLit", family: "expr", fields: ["value"], children: [], irTag: "num", evalOrderSignificant: false, spanRole: "expr", grammarRule: "number", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "RatLit", family: "expr", fields: ["num", "den", "raw"], children: [], irTag: "rat", evalOrderSignificant: false, spanRole: "expr", grammarRule: "rational", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "BoolLit", family: "expr", fields: ["value"], children: [], irTag: "bool", evalOrderSignificant: false, spanRole: "expr", grammarRule: "primary", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "TextLit", family: "expr", fields: ["value"], children: [], irTag: "txt", evalOrderSignificant: false, spanRole: "expr", grammarRule: "string", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "UnitLit", family: "expr", fields: [], children: [], irTag: "unit", evalOrderSignificant: false, spanRole: "expr", grammarRule: "primary", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "Ident", family: "expr", fields: ["name"], children: [], irTag: "var", evalOrderSignificant: false, spanRole: "expr", grammarRule: "ident", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "HoleExpr", family: "expr", fields: ["name"], children: [], irTag: "hole", evalOrderSignificant: false, spanRole: "hole", grammarRule: "hole", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "ListLit", family: "expr", fields: ["items"], children: ["items[]"], irTag: "list", evalOrderSignificant: true, spanRole: "expr", grammarRule: "list-lit", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "RecordLit", family: "expr", fields: ["fields"], children: ["fields[].value"], irTag: "rec", evalOrderSignificant: true, spanRole: "expr", grammarRule: "record-lit", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "RecordUpdateExpr", family: "expr", fields: ["base", "fields"], children: ["base", "fields[].value"], irTag: "rec_upd", evalOrderSignificant: true, spanRole: "expr", grammarRule: "record-lit", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "PipeExpr", family: "expr", fields: ["left", "target"], children: ["left", "target"], irTag: "pipe", evalOrderSignificant: true, spanRole: "expr", grammarRule: "pipe-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "FieldAccess", family: "expr", fields: ["target", "field"], children: ["target"], irTag: "get", evalOrderSignificant: false, spanRole: "expr", grammarRule: "postfix-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "UnaryExpr", family: "expr", fields: ["op", "operand"], children: ["operand"], irTag: "un", evalOrderSignificant: false, spanRole: "expr", grammarRule: "unary-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "BinaryExpr", family: "expr", fields: ["op", "left", "right"], children: ["left", "right"], irTag: "bin", evalOrderSignificant: true, spanRole: "expr", grammarRule: "bin-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "IfExpr", family: "expr", fields: ["cond", "thenBranch", "elseBranch"], children: ["cond", "thenBranch", "elseBranch"], irTag: "if", evalOrderSignificant: true, spanRole: "expr", grammarRule: "if-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "RangeExpr", family: "expr", fields: ["start", "end"], children: ["start", "end"], irTag: "range", evalOrderSignificant: true, spanRole: "expr", grammarRule: "bin-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "TimedExpr", family: "expr", fields: ["value", "duration"], children: ["value", "duration"], irTag: "timed", evalOrderSignificant: true, spanRole: "expr", grammarRule: "bin-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "CallExpr", family: "expr", fields: ["callee", "args", "namedArgs"], children: ["args[]", "namedArgs[].value"], irTag: "call", evalOrderSignificant: true, spanRole: "call", grammarRule: "fn-call", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "CapCallExpr", family: "expr", fields: ["capability", "args", "namedArgs"], children: ["args[]", "namedArgs[].value"], irTag: "cap", evalOrderSignificant: true, spanRole: "call", grammarRule: "qual-call", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "VariantCtorExpr", family: "expr", fields: ["qualifier", "tag", "fields"], children: ["fields[].value"], irTag: "ctor", evalOrderSignificant: true, spanRole: "expr", grammarRule: "ctor-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
  { kind: "MatchExpr", family: "expr", fields: ["scrutinee", "arms"], children: ["scrutinee", "arms[].pattern", "arms[].body"], irTag: "match", evalOrderSignificant: true, spanRole: "expr", grammarRule: "match-expr", supportedRepresentations: SUPPORTED_REPRESENTATIONS },
];
