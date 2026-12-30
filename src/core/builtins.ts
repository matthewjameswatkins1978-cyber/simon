/**
 * Single authoritative registry of built-in combinators, list helpers, math, and text functions.
 * Used by the type checker, evaluator, callable knowledge projection, and describe() generator.
 */

import { SimonType, TYPE_BOOL, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "./types.js";

export interface BuiltinSpec {
  readonly name: string;
  readonly category: "combinator" | "list" | "math" | "text";
  readonly arity: number;
  readonly paramNames: readonly string[];
  readonly signature: string;
  readonly summary: string;
  readonly paramTypes?: readonly SimonType[];
  readonly returnType?: SimonType;
  readonly failureReasons?: readonly string[];
  readonly inputDependentCost?: boolean;
  readonly callbackArgIndex?: number;
  readonly namedArgsUnsupportedReason?: string;
}

export const BUILTINS: readonly BuiltinSpec[] = [
  // Combinators
  { name: "map", category: "combinator", arity: 2, paramNames: ["value", "f"], signature: "map(list<A>|Option<A>|Outcome<A>, fn(A)->B) -> list<B>|Option<B>|Outcome<B>", summary: "Transform elements or Some/Ok payload (short-circuits None/Err)", inputDependentCost: true, callbackArgIndex: 1 },
  { name: "map_ctx", category: "combinator", arity: 3, paramNames: ["value", "ctx", "f"], signature: "map_ctx(list<A>|Option<A>|Outcome<A>, C, fn(A,C)->B) -> list<B>|Option<B>|Outcome<B>", summary: "Transform elements or Some/Ok payload with explicit context", inputDependentCost: true, callbackArgIndex: 2 },
  { name: "filter", category: "combinator", arity: 2, paramNames: ["list", "f"], signature: "filter(list<A>, fn(A) -> bool) -> list<A>", summary: "Keep elements matching a named predicate", inputDependentCost: true, callbackArgIndex: 1 },
  { name: "filter_ctx", category: "combinator", arity: 3, paramNames: ["list", "ctx", "f"], signature: "filter_ctx(list<A>, C, fn(A, C) -> bool) -> list<A>", summary: "Keep elements matching a predicate with explicit context", inputDependentCost: true, callbackArgIndex: 2 },
  { name: "fold", category: "combinator", arity: 3, paramNames: ["list", "init", "f"], signature: "fold(list<A>, Acc, fn(Acc, A) -> Acc) -> Acc", summary: "Reduce a list from left to right", inputDependentCost: true, callbackArgIndex: 2 },
  { name: "repeat", category: "combinator", arity: 2, paramNames: ["count", "value"], signature: "repeat(count: num, value: T) -> list<T>", summary: "Repeat value count times (integer >= 0)", failureReasons: ["invalid_argument", "list_size_limit"], inputDependentCost: true },
  { name: "concat", category: "combinator", arity: 2, paramNames: ["first", "second"], signature: "concat(list<T>, list<T>) -> list<T>", summary: "Concatenate two lists", failureReasons: ["list_size_limit"], inputDependentCost: true },
  { name: "flatten", category: "combinator", arity: 1, paramNames: ["lists"], signature: "flatten(list<list<T>>) -> list<T>", summary: "Flatten one level of nested lists", failureReasons: ["list_size_limit"], inputDependentCost: true },
  { name: "range", category: "combinator", arity: 2, paramNames: ["start", "end"], signature: "range(start: num, end: num) -> list<num>", summary: "Integer sequence [start, end)", failureReasons: ["range_bounds", "list_size_limit"], inputDependentCost: true },
  { name: "reverse", category: "combinator", arity: 1, paramNames: ["list"], signature: "reverse(list<T>) -> list<T>", summary: "Reverse list order", inputDependentCost: true },
  { name: "slice", category: "combinator", arity: 3, paramNames: ["list", "start", "end"], signature: "slice(list<T>, start: num, end: num) -> list<T>", summary: "Half-open slice [start, end)", failureReasons: ["index_bounds"], inputDependentCost: true },
  { name: "contains", category: "combinator", arity: 2, paramNames: ["list", "value"], signature: "contains(list<T>, value: T) -> bool", summary: "True if value equals an element of list", inputDependentCost: true },
  { name: "zip_with", category: "combinator", arity: 3, paramNames: ["first", "second", "f"], signature: "zip_with(list<A>, list<B>, fn(A, B) -> C) -> list<C>", summary: "Combine equal-length lists pairwise", failureReasons: ["length_mismatch"], inputDependentCost: true, callbackArgIndex: 2 },
  { name: "scan", category: "combinator", arity: 3, paramNames: ["list", "init", "f"], signature: "scan(list<A>, Acc, fn(Acc, A) -> Acc) -> list<Acc>", summary: "Prefix reductions including initial value", failureReasons: ["list_size_limit"], inputDependentCost: true, callbackArgIndex: 2 },
  { name: "rotate", category: "combinator", arity: 2, paramNames: ["list", "k"], signature: "rotate(list<T>, k: num) -> list<T>", summary: "Rotate list left by k (negative rotates right)", failureReasons: ["invalid_argument"], inputDependentCost: true },
  { name: "interleave", category: "combinator", arity: 2, paramNames: ["first", "second"], signature: "interleave(list<T>, list<T>) -> list<T>", summary: "Alternate elements of two lists, appending tail", failureReasons: ["list_size_limit"], inputDependentCost: true },
  { name: "cycle", category: "combinator", arity: 2, paramNames: ["list", "n"], signature: "cycle(list<T>, n: num) -> list<T>", summary: "Repeat non-empty list to exact length n", failureReasons: ["invalid_argument", "list_size_limit", "empty_cycle"], inputDependentCost: true },
  { name: "euclid", category: "combinator", arity: 2, paramNames: ["hits", "steps"], signature: "euclid(hits: num, steps: num) -> list<bool>", summary: "Euclidean rhythm pattern of hits in steps", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: typeList(TYPE_BOOL), failureReasons: ["invalid_argument", "list_size_limit"], inputDependentCost: true },
  { name: "rat", category: "math", arity: 2, paramNames: ["n", "d"], signature: "rat(n: num, d: num) -> { n: num, d: num }", summary: "Exact normalized safe-integer rational (d != 0)", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: typeRecord({ n: TYPE_NUM, d: TYPE_NUM }), failureReasons: ["rational_domain"], inputDependentCost: true },
  { name: "hold", category: "combinator", arity: 2, paramNames: ["value", "duration"], signature: "hold(value: T, duration: { n: num, d: num }) -> { value: T, duration: { n: num, d: num } }", summary: "Timed segment pairing value with strictly positive rational duration", failureReasons: ["rational_domain"], inputDependentCost: true },
  // List access
  { name: "gather", category: "list", arity: 2, paramNames: ["list", "indices"], signature: "gather(list<T>, indices: list<num>) -> list<T>", summary: "Select by zero-based indices, keeping order and repeats", failureReasons: ["index_bounds"], inputDependentCost: true },
  { name: "len", category: "list", arity: 1, paramNames: ["list"], signature: "len(list<T>) -> num", summary: "Number of elements in list" },
  { name: "at", category: "list", arity: 2, paramNames: ["list", "index"], signature: "at(list<T>, index: num) -> T", summary: "Element at integer index (0 <= index < len)", failureReasons: ["index_bounds"] },
  { name: "at_or", category: "list", arity: 3, paramNames: ["list", "index", "fallback"], signature: "at_or(list<T>, index: num, fallback: T) -> T", summary: "Element at integer index or fallback if out of bounds", failureReasons: ["invalid_argument"] },
  { name: "at_opt", category: "list", arity: 2, paramNames: ["list", "index"], signature: "at_opt(list<T>, index: num) -> Option<T>", summary: "Element at integer index as Some(v) or None", failureReasons: ["invalid_argument"] },
  // Option / Outcome composition
  { name: "and_then", category: "combinator", arity: 2, paramNames: ["value", "f"], signature: "and_then(Option<A>|Outcome<A>, fn(A)->Option<B>|Outcome<B>) -> Option<B>|Outcome<B>", summary: "Chain Option/Outcome-returning function (short-circuits None/Err)", callbackArgIndex: 1 },
  { name: "map_err", category: "combinator", arity: 2, paramNames: ["value", "f"], signature: "map_err(Outcome<T>, fn(text)->text) -> Outcome<T>", summary: "Transform Outcome Err message (short-circuits Ok)", callbackArgIndex: 1 },
  { name: "or_else", category: "combinator", arity: 2, paramNames: ["value", "f"], signature: "or_else(Option<T>|Outcome<T>, fn()->Option<T>|fn(text)->Outcome<T>) -> Option<T>|Outcome<T>", summary: "Recover lazily on None/Err (short-circuits Some/Ok)", callbackArgIndex: 1 },
  { name: "unwrap_or", category: "combinator", arity: 2, paramNames: ["value", "fallback"], signature: "unwrap_or(Option<T>|Outcome<T>, fallback: T) -> T", summary: "Extract Some/Ok value or return eager fallback" },
  { name: "unwrap_or_else", category: "combinator", arity: 2, paramNames: ["value", "f"], signature: "unwrap_or_else(Option<T>|Outcome<T>, fn()->T|fn(text)->T) -> T", summary: "Extract Some/Ok value or compute fallback lazily (short-circuits Some/Ok)", callbackArgIndex: 1 },
  { name: "ok_or", category: "combinator", arity: 2, paramNames: ["value", "message"], signature: "ok_or(Option<T>, message: text) -> Outcome<T>", summary: "Convert Option<T> to Outcome<T> with message on None" },
  // Math
  { name: "abs", category: "math", arity: 1, paramNames: ["x"], signature: "abs(num) -> num", summary: "Absolute value", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "min", category: "math", arity: 2, paramNames: ["a", "b"], signature: "min(num, num) -> num", summary: "Smaller of two numbers", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: TYPE_NUM },
  { name: "max", category: "math", arity: 2, paramNames: ["a", "b"], signature: "max(num, num) -> num", summary: "Larger of two numbers", paramTypes: [TYPE_NUM, TYPE_NUM], returnType: TYPE_NUM },
  { name: "clamp", category: "math", arity: 3, paramNames: ["x", "lo", "hi"], signature: "clamp(x: num, lo: num, hi: num) -> num", summary: "Clamp x to [lo, hi]", paramTypes: [TYPE_NUM, TYPE_NUM, TYPE_NUM], returnType: TYPE_NUM, failureReasons: ["invalid_range"] },
  { name: "floor", category: "math", arity: 1, paramNames: ["x"], signature: "floor(num) -> num", summary: "Round down to integer", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "ceil", category: "math", arity: 1, paramNames: ["x"], signature: "ceil(num) -> num", summary: "Round up to integer", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "round", category: "math", arity: 1, paramNames: ["x"], signature: "round(num) -> num", summary: "Round to nearest integer (half towards +inf)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "sqrt", category: "math", arity: 1, paramNames: ["x"], signature: "sqrt(num) -> num", summary: "Square root (requires x >= 0)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM, failureReasons: ["domain_arithmetic"] },
  { name: "sin", category: "math", arity: 1, paramNames: ["x"], signature: "sin(num) -> num", summary: "Sine (radians)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  { name: "cos", category: "math", arity: 1, paramNames: ["x"], signature: "cos(num) -> num", summary: "Cosine (radians)", paramTypes: [TYPE_NUM], returnType: TYPE_NUM },
  // Text
  { name: "num_to_text", category: "text", arity: 1, paramNames: ["x"], signature: "num_to_text(num) -> text", summary: "Format number as decimal text", paramTypes: [TYPE_NUM], returnType: TYPE_TEXT },
  { name: "bool_to_text", category: "text", arity: 1, paramNames: ["x"], signature: "bool_to_text(bool) -> text", summary: "Format boolean as \"true\" or \"false\"", paramTypes: [TYPE_BOOL], returnType: TYPE_TEXT },
  { name: "str_len", category: "text", arity: 1, paramNames: ["text"], signature: "str_len(text) -> num", summary: "Length of text in UTF-16 code units", paramTypes: [TYPE_TEXT], returnType: TYPE_NUM },
];

export const BUILTIN_MAP: ReadonlyMap<string, BuiltinSpec> = new Map(
  BUILTINS.map((b) => [b.name, b])
);
