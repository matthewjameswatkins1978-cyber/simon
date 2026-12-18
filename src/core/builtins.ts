/**
 * Single authoritative registry of built-in combinators, list helpers, math, and text functions.
 * Used by the type checker, evaluator, and describe() pocket reference generator.
 */

import { SimonType, TYPE_BOOL, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "./types.js";

export interface BuiltinSpec {
  readonly name: string;
  readonly category: "combinator" | "list" | "math" | "text";
  readonly arity: number;
  readonly signature: string;
  readonly summary: string;
  readonly paramTypes?: readonly SimonType[];
  readonly returnType?: SimonType;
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
  { name: "at_opt", category: "list", arity: 2, signature: "at_opt(list<T>, index: num) -> Option<T>", summary: "Element at integer index as Some(v) or None" },
  { name: "unwrap_or", category: "combinator", arity: 2, signature: "unwrap_or(Option<T>|Outcome<T>, fallback: T) -> T", summary: "Extract Some/Ok value or return fallback" },
  { name: "ok_or", category: "combinator", arity: 2, signature: "ok_or(Option<T>, message: text) -> Outcome<T>", summary: "Convert Option<T> to Outcome<T> with message on None" },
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
  { name: "bool_to_text", category: "text", arity: 1, signature: "bool_to_text(bool) -> text", summary: "Format boolean as \"true\" or \"false\"", paramTypes: [TYPE_BOOL], returnType: TYPE_TEXT },
  { name: "str_len", category: "text", arity: 1, signature: "str_len(text) -> num", summary: "Length of text in UTF-16 code units", paramTypes: [TYPE_TEXT], returnType: TYPE_NUM },
];

export const BUILTIN_MAP: ReadonlyMap<string, BuiltinSpec> = new Map(
  BUILTINS.map((b) => [b.name, b])
);
