/**
 * Simon Baby Sound — twelve-tone serialism.
 * Row validation, P/I/R/RI transformations, and the 12x12 serial matrix.
 * Matrix convention (verified with Baby Maths): normalise prime row to start
 * at 0, then M[r][c] = (P0[c] - P0[r]) mod 12. Rows are P forms, columns are
 * inversions; top row P0, left column I0; labels use the first pitch class of
 * each row/column.
 */

import { mod12, parsePitchClassName, pitchClassName } from "./tunings.js";

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export type RowInput = readonly (number | string)[];

export interface RowValidation {
  readonly valid: boolean;
  readonly issues: readonly string[];
  readonly row: readonly number[];
}

/** Parse a row from pitch-class numbers or note names ("C", "C#", "Bb"). Octave digits are ignored. */
export function parseRow(input: RowInput): readonly number[] {
  if (!Array.isArray(input)) bad("INVALID_ROW", "row must be an array");
  if (input.length !== 12) bad("INVALID_ROW", `twelve-tone row must contain exactly 12 pitch classes, got ${input.length}`);
  const out: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const x = input[i]!;
    if (typeof x === "number") {
      if (!Number.isSafeInteger(x)) bad("INVALID_ROW", `row[${i}] must be an integer pitch class`);
      out.push(mod12(x));
    } else if (typeof x === "string") {
      const m = /^([A-Ga-g][#b]?)(-?\d+)?$/.exec(x.trim())!;
      if (!m) bad("INVALID_ROW", `row[${i}] '${x}' is not a pitch-class name`);
      out.push(parsePitchClassName(m[1]!));
    } else {
      bad("INVALID_ROW", `row[${i}] must be a pitch class number or note name`);
    }
  }
  return Object.freeze(out);
}

/** Validate that a row is a permutation of all twelve pitch classes. */
export function validateRow(input: RowInput): RowValidation {
  let row: number[];
  try {
    row = [...parseRow(input)];
  } catch (e) {
    return Object.freeze({ valid: false, issues: Object.freeze([e instanceof Error ? e.message : String(e)]), row: Object.freeze([]) });
  }
  const issues: string[] = [];
  const seen = new Map<number, number>();
  for (let i = 0; i < row.length; i++) {
    const pc = row[i]!;
    if (seen.has(pc)) issues.push(`pitch class ${pitchClassName(pc)} (${pc}) repeats at positions ${seen.get(pc)} and ${i}`);
    else seen.set(pc, i);
  }
  for (let pc = 0; pc < 12; pc++) {
    if (!seen.has(pc)) issues.push(`missing pitch class ${pitchClassName(pc)} (${pc})`);
  }
  return Object.freeze({ valid: issues.length === 0, issues: Object.freeze(issues), row: Object.freeze(row) });
}

export function requireValidRow(input: RowInput): readonly number[] {
  const v = validateRow(input);
  if (!v.valid) bad("INVALID_ROW", `invalid twelve-tone row: ${v.issues.join("; ")}`);
  return v.row;
}

export type RowForm = "P" | "I" | "R" | "RI";

export interface RowTransform {
  readonly form: RowForm;
  readonly transposition: number; // 0..11: P/I transposition level; R/RI applied after transpose
  readonly label: string;
  readonly row: readonly number[];
}

/** Transform a row. P_n, I_n, R_n (retrograde of P_n) and RI_n (retrograde of I_n). */
export function transformRow(input: RowInput, form: RowForm, transposition = 0): RowTransform {
  const row = requireValidRow(input);
  if (!Number.isInteger(transposition) || transposition < 0 || transposition > 11) bad("INVALID_ROW", "transposition must be integer 0..11");
  let base: number[] = [];
  if (form === "P") base = row.map((p) => mod12(p + transposition));
  else if (form === "I") base = row.map((p) => mod12(transposition - p));
  else if (form === "R") base = row.map((p) => mod12(p + transposition)).reverse();
  else if (form === "RI") base = row.map((p) => mod12(transposition - p)).reverse();
  else bad("INVALID_ROW", `unknown row form '${String(form)}'`);
  return Object.freeze({
    form,
    transposition,
    label: `${form}${transposition}`,
    row: Object.freeze(base),
  });
}

export interface SerialMatrix {
  readonly rows: readonly (readonly number[])[];
  readonly rowLabels: readonly string[];
  readonly columnLabels: readonly string[];
  readonly hexachordBoundary: number; // 6 (standard half-row split)
}

/**
 * Build the 12x12 twelve-tone matrix. Rows are P forms (transpositions of the
 * prime row), columns are I forms. Labels identify the canonical P and I
 * form starting on the given pitch class.
 */
export function twelveToneMatrix(input: RowInput): SerialMatrix {
  const raw = requireValidRow(input);
  const p0 = raw.map((p) => mod12(p - raw[0]!));
  const rows: number[][] = [];
  const rowLabels: string[] = [];
  for (let i = 0; i < 12; i++) {
    const r = p0.map((p) => mod12(p - p0[i]!));
    rows.push(r);
    rowLabels.push(`P${r[0]}`);
  }
  const columnLabels: string[] = [];
  for (let j = 0; j < 12; j++) columnLabels.push(`I${rows[0]![j]!}`);
  return Object.freeze({
    rows: Object.freeze(rows.map((r) => Object.freeze(r))),
    rowLabels: Object.freeze(rowLabels),
    columnLabels: Object.freeze(columnLabels),
    hexachordBoundary: 6,
  });
}

export interface MatrixValidation {
  readonly valid: boolean;
  readonly issues: readonly string[];
  readonly rowsArePermutations: boolean;
  readonly columnsArePermutations: boolean;
  readonly rowsArePrimeTranspositions: boolean;
  readonly columnsAreInversions: boolean;
}

export function validateTwelveToneMatrix(row: RowInput, matrix: SerialMatrix): MatrixValidation {
  const raw = requireValidRow(row);
  const prime = raw.map((p) => mod12(p - raw[0]!));
  const issues: string[] = [];
  let rowsOk = true, colsOk = true, rowsP = true, colsI = true;
  if (!matrix || !Array.isArray(matrix.rows) || matrix.rows.length !== 12) {
    return Object.freeze({ valid: false, issues: Object.freeze(["matrix must have 12 rows"]), rowsArePermutations: false, columnsArePermutations: false, rowsArePrimeTranspositions: false, columnsAreInversions: false });
  }
  for (let i = 0; i < 12; i++) {
    const r = matrix.rows[i]!;
    if (!Array.isArray(r) || r.length !== 12) { rowsOk = false; issues.push(`row ${i} length != 12`); continue; }
    const seen = new Set(r);
    if (seen.size !== 12) { rowsOk = false; issues.push(`row ${i} is not a permutation`); }
    const expected = prime.map((p) => mod12(p - prime[i]!));
    if (!expected.every((v, j) => v === r[j])) { rowsP = false; issues.push(`row ${i} is not the expected prime transposition`); }
  }
  for (let j = 0; j < 12; j++) {
    const col = matrix.rows.map((r) => r[j]!);
    const seen = new Set(col);
    if (seen.size !== 12) { colsOk = false; issues.push(`column ${j} is not a permutation`); }
    // Column j should equal M[0][j] - prime[i] mod 12
    const constVal = col[0]!;
    const ok = prime.every((p, i) => mod12(constVal - p) === col[i]);
    if (!ok) { colsI = false; issues.push(`column ${j} is not an inversion form`); }
  }
  return Object.freeze({
    valid: issues.length === 0,
    issues: Object.freeze(issues),
    rowsArePermutations: rowsOk,
    columnsArePermutations: colsOk,
    rowsArePrimeTranspositions: rowsP,
    columnsAreInversions: colsI,
  });
}

/** Spell a row in pitch-class names. */
export function rowNames(input: RowInput, preferFlats = false): readonly string[] {
  const row = requireValidRow(input);
  return Object.freeze(row.map((p) => pitchClassName(p, preferFlats)));
}

/** All 48 forms of a row, deterministically ordered P0..P11, I0..I11, R0..R11, RI0..RI11. */
export function allRowForms(input: RowInput): readonly RowTransform[] {
  const out: RowTransform[] = [];
  for (const form of ["P", "I", "R", "RI"] as const) {
    for (let t = 0; t < 12; t++) out.push(transformRow(input, form, t));
  }
  return Object.freeze(out);
}

/** Compare two rows for equivalence under transposition, inversion, retrograde. */
export function rowsEquivalent(a: RowInput, b: RowInput): { readonly equivalent: boolean; readonly form: RowForm; readonly transposition: number } | { readonly equivalent: false } {
  const ra = requireValidRow(a);
  const rb = requireValidRow(b);
  for (const form of ["P", "I", "R", "RI"] as const) {
    for (let t = 0; t < 12; t++) {
      const tr = transformRow(ra, form, t);
      if (tr.row.every((v, i) => v === rb[i])) {
        return Object.freeze({ equivalent: true, form, transposition: t });
      }
    }
  }
  return Object.freeze({ equivalent: false });
}

/** Count invariant dyads/trichords at each hexachord split; analytical helper. */
export function hexachordInvariants(input: RowInput): readonly { readonly split: number; readonly sharedPitchClasses: number }[] {
  const row = requireValidRow(input);
  const out: { split: number; sharedPitchClasses: number }[] = [];
  for (let split = 1; split < 12; split++) {
    const left = new Set(row.slice(0, split));
    let shared = 0;
    for (const p of row.slice(split)) if (left.has(p)) shared++;
    out.push({ split, sharedPitchClasses: shared });
  }
  return Object.freeze(out);
}
