import { ResourceBudget } from "./budget.js";
import { SimonType } from "./types.js";

export type PatCell =
  | { readonly p: "wild" }
  | { readonly p: "ctor"; readonly tag: string; readonly fields: Readonly<Record<string, PatCell>> }
  | { readonly p: "record"; readonly fields: Readonly<Record<string, PatCell>> }
  | { readonly p: "lit"; readonly value: number | boolean | string };

export const WILD_CELL: PatCell = Object.freeze({ p: "wild" });

export interface ExhaustivenessBudget {
  readonly maxWork: number;
  readonly maxRowCells: number;
  readonly resourceBudget: ResourceBudget;
  workUsed: number;
  cellsAllocated: number;
  exhausted: boolean;
}

export function createExhaustivenessBudget(
  maxWork = 16_384,
  maxRowCells = maxWork * 4
): ExhaustivenessBudget {
  const resourceBudget = new ResourceBudget("exhaustiveness", {
    work: maxWork,
    cells: maxRowCells,
  });
  return {
    maxWork,
    maxRowCells,
    resourceBudget,
    workUsed: 0,
    cellsAllocated: 0,
    exhausted: false,
  };
}

export type UsefulnessResult =
  | { readonly kind: "useful"; readonly workUsed: number; readonly cellsAllocated: number }
  | { readonly kind: "unreachable"; readonly workUsed: number; readonly cellsAllocated: number }
  | { readonly kind: "budget_exhausted"; readonly workUsed: number; readonly cellsAllocated: number; readonly reason: string };

export type ExhaustivenessResult =
  | { readonly kind: "exhaustive"; readonly workUsed: number; readonly cellsAllocated: number }
  | { readonly kind: "missing"; readonly witness: PatCell[]; readonly workUsed: number; readonly cellsAllocated: number }
  | { readonly kind: "budget_exhausted"; readonly workUsed: number; readonly cellsAllocated: number; readonly reason: string };

function stepWork(budget: ExhaustivenessBudget): string | null {
  const res = budget.resourceBudget.charge("work", 1);
  budget.workUsed = budget.resourceBudget.getUsed("work");
  if (!res.ok) {
    budget.exhausted = true;
    return `pattern work steps (${res.used}) exceeded maxWork (${budget.maxWork})`;
  }
  return null;
}

function chargeCells(budget: ExhaustivenessBudget, cells: number): string | null {
  if (cells <= 0) return null;
  const res = budget.resourceBudget.charge("cells", cells);
  budget.cellsAllocated = budget.resourceBudget.getUsed("cells");
  if (!res.ok) {
    budget.exhausted = true;
    return `pattern matrix cells (${res.used}) exceeded maxRowCells (${budget.maxRowCells})`;
  }
  return null;
}

function sortedRecordKeys(fields: Readonly<Record<string, SimonType>>): string[] {
  return Object.keys(fields).sort();
}

function collectActiveRecordKeys(
  rows: readonly (readonly PatCell[])[],
  t: Extract<SimonType, { kind: "record" }>,
  extraCell?: PatCell
): string[] {
  const keys = sortedRecordKeys(t.fields);
  const active = new Set<string>();
  for (const row of rows) {
    const c = row[0]!;
    if (c.p === "record") {
      for (const k of Object.keys(c.fields)) {
        if (c.fields[k]!.p !== "wild") active.add(k);
      }
    }
  }
  if (extraCell && extraCell.p === "record") {
    for (const k of Object.keys(extraCell.fields)) {
      if (extraCell.fields[k]!.p !== "wild") active.add(k);
    }
  }
  return keys.filter((k) => active.has(k));
}

function expandRecordCell(cell: PatCell, activeKeys: readonly string[]): PatCell[] {
  if (cell.p === "wild") {
    return new Array<PatCell>(activeKeys.length).fill(WILD_CELL);
  }
  if (cell.p === "record") {
    return activeKeys.map((k) => cell.fields[k] ?? WILD_CELL);
  }
  return new Array<PatCell>(activeKeys.length).fill(WILD_CELL);
}

function specializeRecord(
  rows: readonly (readonly PatCell[])[],
  activeKeys: readonly string[],
  budget: ExhaustivenessBudget
): { readonly rows: PatCell[][]; readonly reason?: string } {
  const width = activeKeys.length + Math.max(0, (rows[0]?.length ?? 1) - 1);
  const reason = chargeCells(budget, rows.length * Math.max(1, width));
  if (reason) return { rows: [], reason };
  const out: PatCell[][] = [];
  for (const row of rows) {
    const head = row[0]!;
    if (head.p === "wild" || head.p === "record") {
      out.push([...expandRecordCell(head, activeKeys), ...row.slice(1)]);
    }
  }
  return { rows: out };
}

function specializeVariant(
  rows: readonly (readonly PatCell[])[],
  ctorTag: string,
  ctorFieldNames: readonly string[],
  budget: ExhaustivenessBudget
): { readonly rows: PatCell[][]; readonly reason?: string } {
  const arity = ctorFieldNames.length;
  const out: PatCell[][] = [];
  const tailLen = Math.max(0, (rows[0]?.length ?? 1) - 1);
  for (const row of rows) {
    const head = row[0]!;
    if (head.p === "wild") {
      const wilds = new Array<PatCell>(arity).fill(WILD_CELL);
      out.push([...wilds, ...row.slice(1)]);
    } else if (head.p === "ctor" && head.tag === ctorTag) {
      out.push([...ctorFieldNames.map((fn) => head.fields[fn] ?? WILD_CELL), ...row.slice(1)]);
    }
  }
  const reason = chargeCells(budget, out.length * Math.max(1, arity + tailLen));
  if (reason) return { rows: [], reason };
  return { rows: out };
}

function specializeBool(
  rows: readonly (readonly PatCell[])[],
  val: boolean,
  budget: ExhaustivenessBudget
): { readonly rows: PatCell[][]; readonly reason?: string } {
  const out: PatCell[][] = [];
  const tailLen = Math.max(0, (rows[0]?.length ?? 1) - 1);
  for (const row of rows) {
    const head = row[0]!;
    if (head.p === "wild" || (head.p === "lit" && head.value === val)) {
      out.push(row.slice(1));
    }
  }
  const reason = chargeCells(budget, out.length * Math.max(1, tailLen));
  if (reason) return { rows: [], reason };
  return { rows: out };
}

function defaultMatrix(
  rows: readonly (readonly PatCell[])[],
  budget: ExhaustivenessBudget
): { readonly rows: PatCell[][]; readonly reason?: string } {
  const out: PatCell[][] = [];
  const tailLen = Math.max(0, (rows[0]?.length ?? 1) - 1);
  for (const row of rows) {
    if (row[0]!.p === "wild") {
      out.push(row.slice(1));
    }
  }
  const reason = chargeCells(budget, out.length * Math.max(1, tailLen));
  if (reason) return { rows: [], reason };
  return { rows: out };
}

function hasWildcardRow(rows: readonly (readonly PatCell[])[]): boolean {
  for (const row of rows) {
    let allWild = true;
    for (let i = 0; i < row.length; i++) {
      if (row[i]!.p !== "wild") {
        allWild = false;
        break;
      }
    }
    if (allWild) return true;
  }
  return false;
}

export function isPatternUseful(
  rows: readonly (readonly PatCell[])[],
  types: readonly SimonType[],
  query: readonly PatCell[],
  budget: ExhaustivenessBudget = createExhaustivenessBudget()
): UsefulnessResult {
  const workErr = stepWork(budget);
  if (workErr) {
    return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: workErr };
  }
  if (rows.length === 0) {
    return { kind: "useful", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
  }
  if (types.length === 0 || hasWildcardRow(rows)) {
    return { kind: "unreachable", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
  }

  // Drop columns where every row AND query are wild, then move a column with non-wild row cells to front.
  const keptCols: number[] = [];
  for (let c = 0; c < types.length; c++) {
    if (query[c]!.p !== "wild" || rows.some((r) => r[c]!.p !== "wild")) {
      keptCols.push(c);
    }
  }
  if (keptCols.length === 0) {
    return { kind: "unreachable", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
  }

  let activePos = keptCols.findIndex((c) => rows.some((r) => r[c]!.p !== "wild"));
  if (activePos < 0) activePos = 0;
  if (activePos > 0) {
    const tmp = keptCols[0]!;
    keptCols[0] = keptCols[activePos]!;
    keptCols[activePos] = tmp;
  }

  const pTypes = keptCols.map((c) => types[c]!);
  const pQuery = keptCols.map((c) => query[c]!);
  const pRows = keptCols.length === types.length && activePos === 0
    ? rows
    : rows.map((r) => keptCols.map((c) => r[c]!));

  const t = pTypes[0]!;
  const head = pQuery[0]!;
  const restTypes = pTypes.slice(1);
  const restQuery = pQuery.slice(1);

  if (t.kind === "variant") {
    if (head.p === "ctor") {
      const ctor = t.constructors.find((c) => c.tag === head.tag);
      if (!ctor) {
        return { kind: "useful", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
      }
      const fnNames = ctor.fields.map((f) => f.name);
      const spec = specializeVariant(pRows, ctor.tag, fnNames, budget);
      if (spec.reason) {
        return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
      }
      const qArgs = fnNames.map((fn) => head.fields[fn] ?? WILD_CELL);
      return isPatternUseful(
        spec.rows,
        [...ctor.fields.map((f) => f.type), ...restTypes],
        [...qArgs, ...restQuery],
        budget
      );
    }

    // head is wild
    const presentTags = new Set<string>();
    for (const r of pRows) {
      if (r[0]!.p === "ctor") presentTags.add(r[0]!.tag);
    }
    if (presentTags.size === t.constructors.length && t.constructors.length > 0) {
      for (const ctor of t.constructors) {
        const fnNames = ctor.fields.map((f) => f.name);
        const spec = specializeVariant(pRows, ctor.tag, fnNames, budget);
        if (spec.reason) {
          return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
        }
        const qWilds = new Array<PatCell>(fnNames.length).fill(WILD_CELL);
        const res = isPatternUseful(
          spec.rows,
          [...ctor.fields.map((f) => f.type), ...restTypes],
          [...qWilds, ...restQuery],
          budget
        );
        if (res.kind !== "unreachable") return res;
      }
      return { kind: "unreachable", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
    }
    const def = defaultMatrix(pRows, budget);
    if (def.reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: def.reason };
    }
    return isPatternUseful(def.rows, restTypes, restQuery, budget);
  }

  if (t.kind === "record") {
    const activeKeys = collectActiveRecordKeys(pRows, t, head);
    if (activeKeys.length === 0) {
      const dropped = pRows.map((r) => r.slice(1));
      return isPatternUseful(dropped, restTypes, restQuery, budget);
    }
    const spec = specializeRecord(pRows, activeKeys, budget);
    if (spec.reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
    }
    const activeTypes = activeKeys.map((k) => t.fields[k]!);
    const qArgs = expandRecordCell(head, activeKeys);
    return isPatternUseful(spec.rows, [...activeTypes, ...restTypes], [...qArgs, ...restQuery], budget);
  }

  if (t.kind === "bool") {
    if (head.p === "lit" && typeof head.value === "boolean") {
      const spec = specializeBool(pRows, head.value, budget);
      if (spec.reason) {
        return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
      }
      return isPatternUseful(spec.rows, restTypes, restQuery, budget);
    }
    let hasTrue = false;
    let hasFalse = false;
    for (const r of pRows) {
      if (r[0]!.p === "lit" && typeof r[0]!.value === "boolean") {
        if (r[0]!.value) hasTrue = true;
        else hasFalse = true;
      }
    }
    if (hasTrue && hasFalse) {
      for (const b of [true, false]) {
        const spec = specializeBool(pRows, b, budget);
        if (spec.reason) {
          return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
        }
        const res = isPatternUseful(spec.rows, restTypes, restQuery, budget);
        if (res.kind !== "unreachable") return res;
      }
      return { kind: "unreachable", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
    }
    const def = defaultMatrix(pRows, budget);
    if (def.reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: def.reason };
    }
    return isPatternUseful(def.rows, restTypes, restQuery, budget);
  }

  // Open/infinite literal domain (num, text, list, unit, action, hole, never)
  if (head.p === "lit") {
    const specRows: PatCell[][] = [];
    for (const r of pRows) {
      if (r[0]!.p === "wild" || (r[0]!.p === "lit" && r[0]!.value === head.value)) {
        specRows.push(r.slice(1));
      }
    }
    const reason = chargeCells(budget, specRows.length * Math.max(1, restTypes.length));
    if (reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason };
    }
    return isPatternUseful(specRows, restTypes, restQuery, budget);
  }

  const def = defaultMatrix(pRows, budget);
  if (def.reason) {
    return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: def.reason };
  }
  return isPatternUseful(def.rows, restTypes, restQuery, budget);
}

export function findMissingWitness(
  rows: readonly (readonly PatCell[])[],
  types: readonly SimonType[],
  budget: ExhaustivenessBudget = createExhaustivenessBudget()
): ExhaustivenessResult {
  const workErr = stepWork(budget);
  if (workErr) {
    return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: workErr };
  }
  if (rows.length === 0) {
    return {
      kind: "missing",
      witness: types.map(() => WILD_CELL),
      workUsed: budget.workUsed,
      cellsAllocated: budget.cellsAllocated,
    };
  }
  if (types.length === 0 || hasWildcardRow(rows)) {
    return { kind: "exhaustive", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
  }

  // Eliminate unconstrained columns (all wild in every row)
  const keptCols: number[] = [];
  for (let c = 0; c < types.length; c++) {
    if (rows.some((r) => r[c]!.p !== "wild")) {
      keptCols.push(c);
    }
  }
  if (keptCols.length === 0) {
    return { kind: "exhaustive", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
  }

  const pTypes = keptCols.map((c) => types[c]!);
  const pRows = keptCols.length === types.length
    ? rows
    : rows.map((r) => keptCols.map((c) => r[c]!));

  const subRes = findMissingWitnessReduced(pRows, pTypes, budget);
  if (subRes.kind !== "missing") return subRes;

  if (keptCols.length === types.length) return subRes;
  const fullWitness = new Array<PatCell>(types.length).fill(WILD_CELL);
  for (let i = 0; i < keptCols.length; i++) {
    fullWitness[keptCols[i]!] = subRes.witness[i]!;
  }
  return {
    kind: "missing",
    witness: fullWitness,
    workUsed: budget.workUsed,
    cellsAllocated: budget.cellsAllocated,
  };
}

function findMissingWitnessReduced(
  rows: readonly (readonly PatCell[])[],
  types: readonly SimonType[],
  budget: ExhaustivenessBudget
): ExhaustivenessResult {
  const t = types[0]!;
  const restTypes = types.slice(1);

  if (t.kind === "variant") {
    const presentTags = new Set<string>();
    for (const r of rows) {
      if (r[0]!.p === "ctor") presentTags.add(r[0]!.tag);
    }

    if (presentTags.size === t.constructors.length && t.constructors.length > 0) {
      for (const ctor of t.constructors) {
        const fnNames = ctor.fields.map((f) => f.name);
        const spec = specializeVariant(rows, ctor.tag, fnNames, budget);
        if (spec.reason) {
          return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
        }
        const sub = findMissingWitness(spec.rows, [...ctor.fields.map((f) => f.type), ...restTypes], budget);
        if (sub.kind === "budget_exhausted") return sub;
        if (sub.kind === "missing") {
          const n = fnNames.length;
          const fields: Record<string, PatCell> = Object.create(null);
          fnNames.forEach((fn, i) => {
            fields[fn] = sub.witness[i]!;
          });
          return {
            kind: "missing",
            witness: [{ p: "ctor", tag: ctor.tag, fields }, ...sub.witness.slice(n)],
            workUsed: budget.workUsed,
            cellsAllocated: budget.cellsAllocated,
          };
        }
      }
      return { kind: "exhaustive", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
    }

    const def = defaultMatrix(rows, budget);
    if (def.reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: def.reason };
    }
    const sub = findMissingWitness(def.rows, restTypes, budget);
    if (sub.kind !== "missing") return sub;

    if (presentTags.size === 0) {
      return {
        kind: "missing",
        witness: [WILD_CELL, ...sub.witness],
        workUsed: budget.workUsed,
        cellsAllocated: budget.cellsAllocated,
      };
    }
    const missingCtor = t.constructors.find((c) => !presentTags.has(c.tag))!;
    const fields: Record<string, PatCell> = Object.create(null);
    for (const f of missingCtor.fields) fields[f.name] = WILD_CELL;
    return {
      kind: "missing",
      witness: [{ p: "ctor", tag: missingCtor.tag, fields }, ...sub.witness],
      workUsed: budget.workUsed,
      cellsAllocated: budget.cellsAllocated,
    };
  }

  if (t.kind === "record") {
    const activeKeys = collectActiveRecordKeys(rows, t);
    if (activeKeys.length === 0) {
      const dropped = rows.map((r) => r.slice(1));
      const sub = findMissingWitness(dropped, restTypes, budget);
      if (sub.kind !== "missing") return sub;
      return {
        kind: "missing",
        witness: [WILD_CELL, ...sub.witness],
        workUsed: budget.workUsed,
        cellsAllocated: budget.cellsAllocated,
      };
    }
    const spec = specializeRecord(rows, activeKeys, budget);
    if (spec.reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
    }
    const activeTypes = activeKeys.map((k) => t.fields[k]!);
    const sub = findMissingWitness(spec.rows, [...activeTypes, ...restTypes], budget);
    if (sub.kind !== "missing") return sub;
    const n = activeKeys.length;
    const fields: Record<string, PatCell> = Object.create(null);
    activeKeys.forEach((k, i) => {
      fields[k] = sub.witness[i]!;
    });
    return {
      kind: "missing",
      witness: [{ p: "record", fields }, ...sub.witness.slice(n)],
      workUsed: budget.workUsed,
      cellsAllocated: budget.cellsAllocated,
    };
  }

  if (t.kind === "bool") {
    let hasTrue = false;
    let hasFalse = false;
    for (const r of rows) {
      if (r[0]!.p === "lit" && typeof r[0]!.value === "boolean") {
        if (r[0]!.value) hasTrue = true;
        else hasFalse = true;
      }
    }
    if (hasTrue && hasFalse) {
      for (const b of [true, false]) {
        const spec = specializeBool(rows, b, budget);
        if (spec.reason) {
          return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: spec.reason };
        }
        const sub = findMissingWitness(spec.rows, restTypes, budget);
        if (sub.kind === "budget_exhausted") return sub;
        if (sub.kind === "missing") {
          return {
            kind: "missing",
            witness: [{ p: "lit", value: b }, ...sub.witness],
            workUsed: budget.workUsed,
            cellsAllocated: budget.cellsAllocated,
          };
        }
      }
      return { kind: "exhaustive", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated };
    }

    const def = defaultMatrix(rows, budget);
    if (def.reason) {
      return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: def.reason };
    }
    const sub = findMissingWitness(def.rows, restTypes, budget);
    if (sub.kind !== "missing") return sub;

    const headWitness: PatCell =
      !hasTrue && !hasFalse ? WILD_CELL : { p: "lit", value: !hasTrue };
    return {
      kind: "missing",
      witness: [headWitness, ...sub.witness],
      workUsed: budget.workUsed,
      cellsAllocated: budget.cellsAllocated,
    };
  }

  // Open/infinite literal domain
  const def = defaultMatrix(rows, budget);
  if (def.reason) {
    return { kind: "budget_exhausted", workUsed: budget.workUsed, cellsAllocated: budget.cellsAllocated, reason: def.reason };
  }
  const sub = findMissingWitness(def.rows, restTypes, budget);
  if (sub.kind !== "missing") return sub;
  return {
    kind: "missing",
    witness: [WILD_CELL, ...sub.witness],
    workUsed: budget.workUsed,
    cellsAllocated: budget.cellsAllocated,
  };
}

export function formatWitness(cell: PatCell): string {
  switch (cell.p) {
    case "wild":
      return "_";
    case "lit":
      return typeof cell.value === "string" ? JSON.stringify(cell.value) : String(cell.value);
    case "record": {
      const entries = Object.keys(cell.fields)
        .sort()
        .map((k) => `${k}: ${formatWitness(cell.fields[k]!)}`);
      return entries.length === 0 ? "_" : `{ ${entries.join(", ")} }`;
    }
    case "ctor": {
      const entries = Object.entries(cell.fields).map(([k, v]) => `${k}: ${formatWitness(v)}`);
      return entries.length === 0 ? cell.tag : `${cell.tag} { ${entries.join(", ")} }`;
    }
  }
}
