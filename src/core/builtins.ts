/**
 * Single authoritative registry of built-in combinators, list helpers, math, and text functions.
 * Used by the type checker, evaluator, and describe() pocket reference generator.
 */

export interface BuiltinSpec {
  readonly name: string;
  readonly category: "combinator" | "list" | "math" | "text";
  readonly arity: number;
  readonly signature: string;
  readonly summary: string;
}

export const BUILTINS: readonly BuiltinSpec[] = [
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
  // List access
  { name: "len", category: "list", arity: 1, signature: "len(list<T>) -> num", summary: "Number of elements in list" },
  { name: "at", category: "list", arity: 2, signature: "at(list<T>, index: num) -> T", summary: "Element at integer index (0 <= index < len)" },
  // Math
  { name: "abs", category: "math", arity: 1, signature: "abs(num) -> num", summary: "Absolute value" },
  { name: "min", category: "math", arity: 2, signature: "min(num, num) -> num", summary: "Smaller of two numbers" },
  { name: "max", category: "math", arity: 2, signature: "max(num, num) -> num", summary: "Larger of two numbers" },
  { name: "clamp", category: "math", arity: 3, signature: "clamp(x: num, lo: num, hi: num) -> num", summary: "Clamp x to [lo, hi]" },
  { name: "floor", category: "math", arity: 1, signature: "floor(num) -> num", summary: "Round down to integer" },
  { name: "ceil", category: "math", arity: 1, signature: "ceil(num) -> num", summary: "Round up to integer" },
  { name: "round", category: "math", arity: 1, signature: "round(num) -> num", summary: "Round to nearest integer (half towards +inf)" },
  { name: "sqrt", category: "math", arity: 1, signature: "sqrt(num) -> num", summary: "Square root (requires x >= 0)" },
  { name: "sin", category: "math", arity: 1, signature: "sin(num) -> num", summary: "Sine (radians)" },
  { name: "cos", category: "math", arity: 1, signature: "cos(num) -> num", summary: "Cosine (radians)" },
  // Text
  { name: "num_to_text", category: "text", arity: 1, signature: "num_to_text(num) -> text", summary: "Format number as decimal text" },
  { name: "bool_to_text", category: "text", arity: 1, signature: "bool_to_text(bool) -> text", summary: "Format boolean as \"true\" or \"false\"" },
  { name: "str_len", category: "text", arity: 1, signature: "str_len(text) -> num", summary: "Length of text in UTF-16 code units" },
];

export const BUILTIN_MAP: ReadonlyMap<string, BuiltinSpec> = new Map(
  BUILTINS.map((b) => [b.name, b])
);
