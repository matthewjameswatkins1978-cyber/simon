import { SimonType } from "./types.js";

export type PatCell =
  | { readonly p: "wild" }
  | { readonly p: "ctor"; readonly tag: string; readonly fields: Readonly<Record<string, PatCell>> }
  | { readonly p: "record"; readonly fields: Readonly<Record<string, PatCell>> }
  | { readonly p: "lit"; readonly value: number | boolean | string };

export const WILD_CELL: PatCell = Object.freeze({ p: "wild" });

function sortedRecordKeys(fields: Readonly<Record<string, SimonType>>): string[] {
  return Object.keys(fields).sort();
}

function expandCell(cell: PatCell, t: SimonType): { readonly tag: string; readonly args: PatCell[]; readonly argTypes: SimonType[] } | null {
  if (t.kind === "variant") {
    if (cell.p !== "ctor") return null;
    const ctor = t.constructors.find((c) => c.tag === cell.tag);
    if (!ctor) return null;
    return {
      tag: ctor.tag,
      args: ctor.fields.map((f) => cell.fields[f.name] ?? WILD_CELL),
      argTypes: ctor.fields.map((f) => f.type),
    };
  }
  if (t.kind === "record") {
    if (cell.p !== "record") return null;
    const keys = sortedRecordKeys(t.fields);
    return {
      tag: "__record__",
      args: keys.map((k) => cell.fields[k] ?? WILD_CELL),
      argTypes: keys.map((k) => t.fields[k]!),
    };
  }
  if (t.kind === "bool") {
    if (cell.p !== "lit" || typeof cell.value !== "boolean") return null;
    return { tag: cell.value ? "true" : "false", args: [], argTypes: [] };
  }
  return null;
}

function specializeMatrix(
  rows: readonly (readonly PatCell[])[],
  t: SimonType,
  ctorTag: string,
  arity: number
): PatCell[][] {
  const out: PatCell[][] = [];
  for (const row of rows) {
    const head = row[0]!;
    if (head.p === "wild") {
      const wilds = new Array<PatCell>(arity).fill(WILD_CELL);
      out.push([...wilds, ...row.slice(1)]);
    } else {
      const exp = expandCell(head, t);
      if (exp && exp.tag === ctorTag) {
        out.push([...exp.args, ...row.slice(1)]);
      } else if (head.p === "lit" && (t.kind === "num" || t.kind === "text") && String(head.value) === ctorTag) {
        out.push([...row.slice(1)]);
      }
    }
  }
  return out;
}

function defaultMatrix(rows: readonly (readonly PatCell[])[]): PatCell[][] {
  const out: PatCell[][] = [];
  for (const row of rows) {
    if (row[0]!.p === "wild") {
      out.push(row.slice(1));
    }
  }
  return out;
}

export function isPatternUseful(
  rows: readonly (readonly PatCell[])[],
  types: readonly SimonType[],
  query: readonly PatCell[],
  depth = 0,
  maxDepth = 32
): boolean {
  if (depth > maxDepth) return true;
  if (types.length === 0) return rows.length === 0;
  const t = types[0]!;
  const head = query[0]!;

  if (t.kind === "variant") {
    if (head.p === "wild") {
      for (const ctor of t.constructors) {
        const spec = specializeMatrix(rows, t, ctor.tag, ctor.fields.length);
        const qSpec = [...new Array<PatCell>(ctor.fields.length).fill(WILD_CELL), ...query.slice(1)];
        if (isPatternUseful(spec, [...ctor.fields.map((f) => f.type), ...types.slice(1)], qSpec, depth + 1, maxDepth)) {
          return true;
        }
      }
      return false;
    }
    const exp = expandCell(head, t);
    if (!exp) return true;
    const spec = specializeMatrix(rows, t, exp.tag, exp.args.length);
    return isPatternUseful(spec, [...exp.argTypes, ...types.slice(1)], [...exp.args, ...query.slice(1)], depth + 1, maxDepth);
  }

  if (t.kind === "record") {
    const keys = sortedRecordKeys(t.fields);
    const fieldTypes = keys.map((k) => t.fields[k]!);
    if (head.p === "wild") {
      const spec = specializeMatrix(rows, t, "__record__", keys.length);
      const qSpec = [...new Array<PatCell>(keys.length).fill(WILD_CELL), ...query.slice(1)];
      return isPatternUseful(spec, [...fieldTypes, ...types.slice(1)], qSpec, depth + 1, maxDepth);
    }
    const exp = expandCell(head, t);
    if (!exp) return true;
    const spec = specializeMatrix(rows, t, "__record__", keys.length);
    return isPatternUseful(spec, [...fieldTypes, ...types.slice(1)], [...exp.args, ...query.slice(1)], depth + 1, maxDepth);
  }

  if (t.kind === "bool") {
    if (head.p === "wild") {
      for (const b of [true, false]) {
        const tag = b ? "true" : "false";
        const spec = specializeMatrix(rows, t, tag, 0);
        if (isPatternUseful(spec, types.slice(1), query.slice(1), depth + 1, maxDepth)) {
          return true;
        }
      }
      return false;
    }
    if (head.p === "lit" && typeof head.value === "boolean") {
      const spec = specializeMatrix(rows, t, head.value ? "true" : "false", 0);
      return isPatternUseful(spec, types.slice(1), query.slice(1), depth + 1, maxDepth);
    }
    return true;
  }

  // num, text, list, unit, action, hole, never: open/infinite literal domain
  if (head.p === "lit") {
    const hasSameLit = rows.some((r) => r[0]!.p === "wild" || (r[0]!.p === "lit" && r[0]!.value === head.value));
    if (hasSameLit) {
      const spec = rows
        .filter((r) => r[0]!.p === "wild" || (r[0]!.p === "lit" && r[0]!.value === head.value))
        .map((r) => r.slice(1));
      return isPatternUseful(spec, types.slice(1), query.slice(1), depth + 1, maxDepth);
    }
    return true;
  }

  // head is wild
  const def = defaultMatrix(rows);
  return isPatternUseful(def, types.slice(1), query.slice(1), depth + 1, maxDepth);
}

export function findMissingWitness(
  rows: readonly (readonly PatCell[])[],
  types: readonly SimonType[],
  depth = 0,
  maxDepth = 32
): PatCell[] | null {
  if (depth > maxDepth) return null;
  if (types.length === 0) return rows.length === 0 ? [] : null;
  const t = types[0]!;

  if (t.kind === "variant") {
    for (const ctor of t.constructors) {
      const spec = specializeMatrix(rows, t, ctor.tag, ctor.fields.length);
      const fieldTypes = ctor.fields.map((f) => f.type);
      const w = findMissingWitness(spec, [...fieldTypes, ...types.slice(1)], depth + 1, maxDepth);
      if (w !== null) {
        const n = ctor.fields.length;
        const fields: Record<string, PatCell> = Object.create(null);
        ctor.fields.forEach((f, i) => {
          fields[f.name] = w[i]!;
        });
        return [{ p: "ctor", tag: ctor.tag, fields }, ...w.slice(n)];
      }
    }
    return null;
  }

  if (t.kind === "record") {
    const keys = sortedRecordKeys(t.fields);
    const fieldTypes = keys.map((k) => t.fields[k]!);
    const spec = specializeMatrix(rows, t, "__record__", keys.length);
    const w = findMissingWitness(spec, [...fieldTypes, ...types.slice(1)], depth + 1, maxDepth);
    if (w !== null) {
      const fields: Record<string, PatCell> = Object.create(null);
      keys.forEach((k, i) => {
        fields[k] = w[i]!;
      });
      return [{ p: "record", fields }, ...w.slice(keys.length)];
    }
    return null;
  }

  if (t.kind === "bool") {
    for (const b of [true, false]) {
      const spec = specializeMatrix(rows, t, b ? "true" : "false", 0);
      const w = findMissingWitness(spec, types.slice(1), depth + 1, maxDepth);
      if (w !== null) return [{ p: "lit", value: b }, ...w];
    }
    return null;
  }

  const def = defaultMatrix(rows);
  if (def.length === 0) return [WILD_CELL, ...types.slice(1).map(() => WILD_CELL)];
  const w = findMissingWitness(def, types.slice(1), depth + 1, maxDepth);
  return w === null ? null : [WILD_CELL, ...w];
}

export function formatWitness(cell: PatCell): string {
  switch (cell.p) {
    case "wild":
      return "_";
    case "lit":
      return typeof cell.value === "string" ? JSON.stringify(cell.value) : String(cell.value);
    case "record": {
      const entries = Object.entries(cell.fields).map(([k, v]) => `${k}: ${formatWitness(v)}`);
      return `{ ${entries.join(", ")} }`;
    }
    case "ctor": {
      const entries = Object.entries(cell.fields).map(([k, v]) => `${k}: ${formatWitness(v)}`);
      return entries.length === 0 ? cell.tag : `${cell.tag} { ${entries.join(", ")} }`;
    }
  }
}
