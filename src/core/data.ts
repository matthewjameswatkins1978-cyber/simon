/**
 * Shared bounded plain-data boundary for checker, evaluator, and host runner.
 * Enforces plain prototypes, rejects accessors/cycles, tracks UTF-8 JSON bytes
 * incrementally, and produces deep-frozen null-prototype snapshots.
 */

import {
  CapabilityParam,
  FORBIDDEN_KEYS,
  isActionValue,
  isUnitValue,
  SimonType,
  SimonValue,
  typeToString,
  UNIT_VALUE,
  variantFamilyId,
} from "./types.js";

const ENCODER = new TextEncoder();

export function utf8ByteLength(s: string): number {
  return ENCODER.encode(s).byteLength;
}

export function hasLoneSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

export class DataBoundaryError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export interface ByteBudget {
  bytes: number;
  readonly maxBytes: number;
  readonly errorCode: string;
}

export function addBytes(budget: ByteBudget, delta: number, label: string): void {
  budget.bytes += delta;
  if (budget.bytes > budget.maxBytes) {
    throw new DataBoundaryError(
      budget.errorCode,
      `${label} exceeds byte budget (${budget.bytes} > ${budget.maxBytes})`
    );
  }
}

export function validateScalarConstraint(
  p: CapabilityParam,
  val: number | string,
  path: string
): { code: string; message: string } | null {
  if (typeof val === "number") {
    if (!Number.isFinite(val)) {
      return { code: "NON_FINITE_NUMBER", message: `${path}: non-finite number` };
    }
    if (p.integer && !Number.isInteger(val)) {
      return { code: "CAPABILITY_ARG_NOT_INTEGER", message: `${path}: parameter '${p.name}' requires an integer, got ${val}` };
    }
    if ((p.min !== undefined && val < p.min) || (p.max !== undefined && val > p.max)) {
      return { code: "CAPABILITY_ARG_OUT_OF_RANGE", message: `${path}: parameter '${p.name}' value ${val} is outside [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]` };
    }
    if (p.enum && !p.enum.includes(val)) {
      return { code: "CAPABILITY_ARG_ENUM", message: `${path}: parameter '${p.name}' must be one of: ${p.enum.join(", ")}` };
    }
  } else {
    if (p.maxLength !== undefined && val.length > p.maxLength) {
      return { code: "CAPABILITY_ARG_TOO_LONG", message: `${path}: parameter '${p.name}' exceeds maxLength ${p.maxLength}` };
    }
    if (p.format === "hex_color" && !/^#[0-9a-fA-F]{6}$/.test(val)) {
      return { code: "CAPABILITY_ARG_FORMAT", message: `${path}: parameter '${p.name}' must match #rrggbb hex color` };
    }
    if (p.enum && !p.enum.includes(val)) {
      return { code: "CAPABILITY_ARG_ENUM", message: `${path}: parameter '${p.name}' must be one of: ${p.enum.join(", ")}` };
    }
  }
  return null;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function readOwnDataProperty(obj: object, key: string, path: string): unknown {
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) {
    throw new DataBoundaryError("INVALID_INPUT", `${path}: missing property '${key}'`);
  }
  if ("get" in desc || "set" in desc) {
    throw new DataBoundaryError("ACCESSOR_FORBIDDEN", `${path}.${key}: accessor getter/setter forbidden`);
  }
  return desc.value;
}

export interface SnapshotOptions {
  readonly maxDepth: number;
  readonly maxListLength?: number;
  readonly maxRecordFields?: number;
  readonly maxStringLength?: number;
  readonly freeze: boolean;
  readonly onStep?: () => void;
  readonly onAlloc?: () => void;
}

function jsonStringBytes(s: string): number {
  return utf8ByteLength(JSON.stringify(s));
}

/**
 * Descriptor-only surface check: rejects symbols, accessors, and non-index array
 * properties BEFORE any tag or property value is read. Never invokes getters.
 */
function inspectOwnPropertySurface(obj: object, path: string): void {
  const isArray = Array.isArray(obj);
  for (const key of Reflect.ownKeys(obj)) {
    if (isArray && key === "length") continue;
    if (typeof key === "symbol") {
      throw new DataBoundaryError("INVALID_INPUT", `${path}: symbol property key forbidden`);
    }
    const desc = Object.getOwnPropertyDescriptor(obj, key)!;
    if ("get" in desc || "set" in desc) {
      throw new DataBoundaryError("ACCESSOR_FORBIDDEN", `${path}.${key}: accessor getter/setter forbidden`);
    }
    if (isArray && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= obj.length)) {
      throw new DataBoundaryError("INVALID_INPUT", `${path}: non-index array property '${key}' forbidden`);
    }
  }
}

/**
 * Descriptor-only policy check: rejects reserved keys (except the canonical
 * __simon tag where the expected type permits it) and hidden non-enumerable
 * properties. Never invokes getters.
 */
function inspectOwnKeyPolicy(obj: object, path: string, allowTagKey: boolean): void {
  const isArray = Array.isArray(obj);
  for (const key of Reflect.ownKeys(obj)) {
    if (isArray && key === "length") continue;
    if (typeof key === "symbol") continue;
    if (FORBIDDEN_KEYS.has(key) && !(allowTagKey && key === "__simon")) {
      throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${key}' in ${path}`);
    }
    const desc = Object.getOwnPropertyDescriptor(obj, key)!;
    if (!desc.enumerable) {
      throw new DataBoundaryError("INVALID_INPUT", `${path}.${key}: hidden non-enumerable property forbidden`);
    }
  }
}
export function snapshotPlainValue(
  raw: unknown,
  expected: SimonType,
  budget: ByteBudget,
  path: string,
  opts: SnapshotOptions,
  seen: Set<object> = new Set(),
  depth = 0
): SimonValue {
  if (depth > opts.maxDepth) {
    throw new DataBoundaryError("INPUT_TOO_DEEP", `${path} exceeds maxNesting (${opts.maxDepth})`);
  }
  opts.onStep?.();
  if (typeof raw === "function" || typeof raw === "symbol") {
    throw new DataBoundaryError("INVALID_INPUT", `${path}: executable or symbol value forbidden`);
  }
  const rawIsObject = typeof raw === "object" && raw !== null;
  if (rawIsObject) {
    // Refuse accessors/symbols/array-shape violations before tag or property lookup.
    inspectOwnPropertySurface(raw, path);
  }
  if (isActionValue(raw)) {
    throw new DataBoundaryError("NESTED_ACTION_FORBIDDEN", `${path}: action value forbidden`);
  }
  if (rawIsObject) {
    const allowTagKey = expected.kind === "variant" || expected.kind === "unit";
    inspectOwnKeyPolicy(raw, path, allowTagKey);
  }
  if (rawIsObject && seen.has(raw)) {
    throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic reference forbidden`);
  }

  switch (expected.kind) {
    case "num": {
      if (typeof raw !== "number") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected finite num`);
      }
      if (!Number.isFinite(raw)) {
        throw new DataBoundaryError("NON_FINITE_NUMBER", `${path}: non-finite number`);
      }
      const n = raw === 0 ? 0 : raw;
      addBytes(budget, String(n).length, path);
      return n;
    }
    case "bool": {
      if (typeof raw !== "boolean") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected bool`);
      }
      addBytes(budget, raw ? 4 : 5, path);
      return raw;
    }
    case "text": {
      if (typeof raw !== "string") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected text`);
      }
      if (hasLoneSurrogate(raw)) {
        throw new DataBoundaryError("INVALID_UNICODE", `${path}: unpaired UTF-16 surrogate forbidden`);
      }
      if (opts.maxStringLength !== undefined && raw.length > opts.maxStringLength) {
        throw new DataBoundaryError("STRING_TOO_LONG", `${path} exceeds maxStringLength (${opts.maxStringLength})`);
      }
      addBytes(budget, jsonStringBytes(raw), path);
      return raw;
    }
    case "unit": {
      if (raw !== null && raw !== undefined && !isUnitValue(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected unit (null)`);
      }
      addBytes(budget, 4, path);
      return UNIT_VALUE;
    }
    case "list": {
      if (!Array.isArray(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected list`);
      }
      if (opts.maxListLength !== undefined && raw.length > opts.maxListLength) {
        throw new DataBoundaryError("LIST_TOO_LONG", `${path} exceeds maxListLength (${opts.maxListLength})`);
      }
      if (seen.has(raw)) {
        throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic array reference forbidden`);
      }
      seen.add(raw);
      addBytes(budget, 2, path); // []
      opts.onAlloc?.();
      const arr: SimonValue[] = [];
      try {
        for (let i = 0; i < raw.length; i++) {
          if (i > 0) addBytes(budget, 1, path);
          const item = readOwnDataProperty(raw, String(i), path);
          arr.push(snapshotPlainValue(item, expected.item, budget, `${path}[${i}]`, opts, seen, depth + 1));
        }
      } finally {
        seen.delete(raw);
      }
      return opts.freeze ? Object.freeze(arr) : arr;
    }
    case "record": {
      if (!isPlainObject(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected plain record object`);
      }
      if (seen.has(raw)) {
        throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic object reference forbidden`);
      }
      const keys = Object.keys(raw);
      if (opts.maxRecordFields !== undefined && keys.length > opts.maxRecordFields) {
        throw new DataBoundaryError("RECORD_TOO_LARGE", `${path} exceeds maxRecordFields (${opts.maxRecordFields})`);
      }
      for (const k of keys) {
        if (FORBIDDEN_KEYS.has(k)) {
          throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}' in ${path}`);
        }
      }
      const expectedKeys = Object.keys(expected.fields);
      if (keys.length !== expectedKeys.length) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} field count mismatch`);
      }
      seen.add(raw);
      addBytes(budget, 2, path); // {}
      opts.onAlloc?.();
      const rec: Record<string, SimonValue> = Object.create(null);
      try {
        for (let i = 0; i < expectedKeys.length; i++) {
          const field = expectedKeys[i]!;
          const ftype = expected.fields[field]!;
          const val = readOwnDataProperty(raw, field, path);
          if (i > 0) addBytes(budget, 1, path);
          addBytes(budget, jsonStringBytes(field) + 1, path);
          rec[field] = snapshotPlainValue(val, ftype, budget, `${path}.${field}`, opts, seen, depth + 1);
        }
      } finally {
        seen.delete(raw);
      }
      return opts.freeze ? Object.freeze(rec) : rec;
    }
    case "variant": {
      if (!isPlainObject(raw)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected variant object`);
      }
      if (seen.has(raw)) {
        throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic object reference forbidden`);
      }
      const marker = readOwnDataProperty(raw, "__simon", path);
      if (marker !== "variant") {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected __simon='variant'`);
      }
      const expectedTypeId = variantFamilyId(expected);
      const rawTypeId = Object.prototype.hasOwnProperty.call(raw, "typeId")
        ? readOwnDataProperty(raw, "typeId", path)
        : undefined;
      if (rawTypeId !== undefined && rawTypeId !== expectedTypeId) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected variant typeId '${expectedTypeId}', got '${String(rawTypeId)}'`);
      }
      const typeName = readOwnDataProperty(raw, "type", path);
      if (typeName !== expected.name) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} expected variant type '${expected.name}', got '${String(typeName)}'`);
      }
      const tag = readOwnDataProperty(raw, "tag", path);
      const ctor = typeof tag === "string" ? expected.constructors.find((c) => c.tag === tag) : undefined;
      if (!ctor) {
        throw new DataBoundaryError("INVALID_INPUT", `${path} has unknown constructor tag '${String(tag)}' for '${expected.name}'`);
      }
      const rawFields = readOwnDataProperty(raw, "fields", path);
      if (!isPlainObject(rawFields) || seen.has(rawFields)) {
        throw new DataBoundaryError("INVALID_INPUT", `${path}.fields must be a non-cyclic plain object`);
      }
      inspectOwnPropertySurface(rawFields, `${path}.fields`);
      inspectOwnKeyPolicy(rawFields, `${path}.fields`, false);
      const fKeys = Object.keys(rawFields);
      if (fKeys.length !== ctor.fields.length) {
        throw new DataBoundaryError("INVALID_INPUT", `${path}.fields count mismatch for '${ctor.tag}'`);
      }
      for (const k of fKeys) {
        if (FORBIDDEN_KEYS.has(k)) {
          throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}' in ${path}.fields`);
        }
      }
      seen.add(raw);
      seen.add(rawFields);
      addBytes(budget, 40 + jsonStringBytes(expected.name) + jsonStringBytes(ctor.tag), path);
      opts.onAlloc?.();
      const fields: Record<string, SimonValue> = Object.create(null);
      try {
        for (const f of ctor.fields) {
          const val = readOwnDataProperty(rawFields, f.name, `${path}.fields`);
          addBytes(budget, jsonStringBytes(f.name) + 2, path);
          fields[f.name] = snapshotPlainValue(val, f.type, budget, `${path}.fields.${f.name}`, opts, seen, depth + 1);
        }
      } finally {
        seen.delete(rawFields);
        seen.delete(raw);
      }
      const out = Object.assign(Object.create(null), {
        __simon: "variant" as const,
        type: expected.name,
        typeId: expectedTypeId,
        tag: ctor.tag,
        fields: opts.freeze ? Object.freeze(fields) : fields,
      });
      return opts.freeze ? Object.freeze(out) : out;
    }
    default:
      throw new DataBoundaryError("INVALID_INPUT", `${path} has unsupported type '${typeToString(expected)}'`);
  }
}

export function snapshotUntypedPlainData(
  raw: unknown,
  maxBytes: number,
  maxDepth: number
): unknown {
  const budget: ByteBudget = { bytes: 0, maxBytes, errorCode: "STATE_TOO_LARGE" };
  const visit = (v: unknown, path: string, seen: Set<object>, depth: number): unknown => {
    if (depth > maxDepth) throw new DataBoundaryError("INPUT_TOO_DEEP", `${path} exceeds maxNesting`);
    if (v === null || v === undefined) {
      addBytes(budget, 4, path);
      return null;
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v)) throw new DataBoundaryError("NON_FINITE_NUMBER", `${path}: non-finite number`);
      const n = v === 0 ? 0 : v;
      addBytes(budget, String(n).length, path);
      return n;
    }
    if (typeof v === "boolean") {
      addBytes(budget, v ? 4 : 5, path);
      return v;
    }
    if (typeof v === "string") {
      if (hasLoneSurrogate(v)) throw new DataBoundaryError("INVALID_UNICODE", `${path}: unpaired UTF-16 surrogate forbidden`);
      addBytes(budget, jsonStringBytes(v), path);
      return v;
    }
    if (typeof v !== "object") {
      throw new DataBoundaryError("INVALID_INPUT", `${path}: unsupported or executable value in state`);
    }
    inspectOwnPropertySurface(v, path);
    if (isActionValue(v)) {
      throw new DataBoundaryError("INVALID_INPUT", `${path}: unsupported or executable value in state`);
    }
    inspectOwnKeyPolicy(v, path, false);
    if (seen.has(v)) throw new DataBoundaryError("CYCLIC_INPUT", `${path}: cyclic reference`);
    seen.add(v);
    try {
      if (Array.isArray(v)) {
        addBytes(budget, 2, path);
        const out: unknown[] = [];
        for (let i = 0; i < v.length; i++) {
          if (i > 0) addBytes(budget, 1, path);
          out.push(visit(readOwnDataProperty(v, String(i), path), `${path}[${i}]`, seen, depth + 1));
        }
        return Object.freeze(out);
      }
      if (!isPlainObject(v)) throw new DataBoundaryError("INVALID_INPUT", `${path}: non-plain object`);
      addBytes(budget, 2, path);
      const out: Record<string, unknown> = Object.create(null);
      const keys = Object.keys(v);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        if (FORBIDDEN_KEYS.has(k)) throw new DataBoundaryError("FORBIDDEN_KEY", `Forbidden key '${k}'`);
        if (i > 0) addBytes(budget, 1, path);
        addBytes(budget, jsonStringBytes(k) + 1, path);
        out[k] = visit(readOwnDataProperty(v, k, path), `${path}.${k}`, seen, depth + 1);
      }
      return Object.freeze(out);
    } finally {
      seen.delete(v);
    }
  };
  return visit(raw, "state", new Set(), 0);
}

export function exportBoundedJsonWithBudget(
  v: SimonValue,
  budget: ByteBudget,
  maxDepth: number,
  onStep?: () => void,
  depth = 0
): unknown {
  if (depth > maxDepth) {
    throw new DataBoundaryError("INPUT_TOO_DEEP", `Output exceeds maxNesting (${maxDepth})`);
  }
  onStep?.();
  if (typeof v === "number") {
    if (!Number.isFinite(v)) {
      throw new DataBoundaryError("NON_FINITE_NUMBER", `Output contains non-finite number (${String(v)})`);
    }
    const n = v === 0 ? 0 : v;
    addBytes(budget, String(n).length, "output");
    return n;
  }
  if (typeof v === "boolean") {
    addBytes(budget, v ? 4 : 5, "output");
    return v;
  }
  if (typeof v === "string") {
    if (hasLoneSurrogate(v)) {
      throw new DataBoundaryError("INVALID_UNICODE", "Output contains unpaired UTF-16 surrogate");
    }
    addBytes(budget, jsonStringBytes(v), "output");
    return v;
  }
  if (isUnitValue(v)) {
    addBytes(budget, 4, "output");
    return null;
  }
  if (isActionValue(v)) {
    throw new DataBoundaryError("ACTION_NOT_ALLOWED_IN_STATE", "Action values cannot be serialized into state");
  }
  if (Array.isArray(v)) {
    addBytes(budget, 2, "output");
    const out: unknown[] = [];
    for (let i = 0; i < v.length; i++) {
      if (i > 0) addBytes(budget, 1, "output");
      out.push(exportBoundedJsonWithBudget(v[i]!, budget, maxDepth, onStep, depth + 1));
    }
    return out;
  }
  addBytes(budget, 2, "output");
  const out: Record<string, unknown> = {};
  const keys = Object.keys(v);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    if (i > 0) addBytes(budget, 1, "output");
    addBytes(budget, jsonStringBytes(k) + 1, "output");
    out[k] = exportBoundedJsonWithBudget((v as Record<string, SimonValue>)[k]!, budget, maxDepth, onStep, depth + 1);
  }
  return out;
}
