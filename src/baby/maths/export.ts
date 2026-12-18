// SIMON-BABY-MATHS-001: evidence exporters - JSON, CSV (RFC4180-style quoting)
// and LaTeX snippets for the baby maths result families. Exporters are pure
// string functions over frozen plain data: they never re-compute, never
// invent fields, and refuse non-finite numbers (NaN/Infinity must be encoded
// as null BY THE CALLER, per the frozen-JSON house rule).
//
// Formats:
// - toJson: canonical key-sorted shortest-round-trip JSON, byte-identical to
//   fit.ts canonical() (it IS that function - one source of truth).
// - toCsv: header row + data rows, "\n" line terminator, fields quoted only
//   when they contain , " \n \r (embedded quotes doubled). Finite numbers use
//   their shortest round-trip form; null writes an empty cell.
// - LaTeX: itemized AnalysisReport, a booktabs-style Summary tabular and a
//   field-fit aligned block, with all specials escaped.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are immutable strings.

import { DataBoundaryError } from "../../core/data.js";
import { canonical, fingerprint } from "./fit.js";
import type { FieldFitResult } from "./fit.js";
import type { AnalysisReport } from "./explain.js";
import type { Summary } from "./stats.js";
import type { Complex } from "./complex.js";

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Canonical JSON evidence string (key-sorted, shortest round-trip). */
export function toJson(value: unknown): string {
  return canonical(value);
}

/** Canonical JSON plus its FNV-1a fingerprint, for receipt-grade evidence. */
export function toJsonEvidence(value: unknown): { readonly json: string; readonly fingerprint: string } {
  const json = canonical(value);
  return { json, fingerprint: fingerprint(value) };
}

/** CSV cell type: finite number, string, or null (empty cell). */
export type CsvCell = number | string | null;

export interface CsvTable {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly CsvCell[])[];
}

const csvCell = (v: CsvCell, what: string): string => {
  if (v === null) return "";
  if (typeof v === "number") {
    if (!isFin(v)) fail("NON_FINITE", `${what} is non-finite: encode it as null`);
    return v === 0 ? "0" : String(v);
  }
  if (typeof v !== "string") fail("BAD_INPUT", `${what} must be a number, string or null`);
  if (/[",\n\r]/.test(v)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
};

/** CSV export of a table: header row plus data rows, "\n" terminator. */
export function toCsv(table: CsvTable): string {
  if (!Array.isArray(table.columns) || table.columns.length < 1) fail("BAD_INPUT", "toCsv needs at least one column");
  const width = table.columns.length;
  if (!Array.isArray(table.rows)) fail("BAD_INPUT", "toCsv needs a rows array");
  for (const row of table.rows) {
    if (!Array.isArray(row)) fail("BAD_INPUT", "each row must be an array");
    if (row.length !== width) fail("BAD_DIM", `row width ${row.length} != columns ${width}`);
  }
  const lines: string[] = [table.columns.map((c, i) => csvCell(String(c), `columns[${i}]`)).join(",")];
  for (let r = 0; r < table.rows.length; r++) {
    lines.push(table.rows[r]!.map((v, i) => csvCell(v, `rows[${r}][${i}]`)).join(","));
  }
  return lines.join("\n");
}

/** CSV columns for a complex spectrum: bin, magnitude, re, im. */
export function spectrumCsv(spectrum: readonly Complex[]): CsvTable {
  if (!Array.isArray(spectrum) || spectrum.length < 1) fail("BAD_INPUT", "spectrumCsv needs a non-empty spectrum");
  const rows: (readonly CsvCell[])[] = [];
  for (let k = 0; k < spectrum.length; k++) {
    const z = spectrum[k]!;
    if (!isFin(z.re) || !isFin(z.im)) fail("NON_FINITE", `spectrum[${k}] has non-finite components`);
    const mag = Math.hypot(z.re, z.im);
    rows.push([k, mag, z.re, z.im]);
  }
  return Object.freeze({ columns: Object.freeze(["bin", "magnitude", "re", "im"]), rows: Object.freeze(rows) });
}

const LATEX_SPECIALS: Readonly<Record<string, string>> = {
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  "$": "\\$",
  "#": "\\#",
  "_": "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

/** Escape LaTeX specials in plain text (single pass: inserted braces are never re-escaped). */
export function latexEscape(s: string): string {
  if (typeof s !== "string") fail("BAD_INPUT", "latexEscape needs a string");
  return s.replace(/[\\&%$#_{}~^]/g, (c) => LATEX_SPECIALS[c]!);
}

/** Readable LaTeX number for tables (shortest round-trip, e-notation -> \\times 10^n). */
export function latexNumber(v: number): string {
  if (!isFin(v)) fail("NON_FINITE", "latexNumber needs a finite number");
  const z = v === 0 ? 0 : v;
  const s = String(z);
  if (!s.includes("e")) return z < 0 ? `-${s.slice(1)}` : s;
  const [mant, rawExp] = s.split("e");
  const exp = rawExp!.replace("+", "");
  return `${mant} \\times 10^{${exp}}`;
}

/** An AnalysisReport as a LaTeX itemize block under \\paragraph{subject}. */
export function reportToLatex(r: AnalysisReport): string {
  if (r.kind !== "baby.maths.analysis") fail("BAD_INPUT", "reportToLatex needs an AnalysisReport");
  const lines: string[] = [];
  lines.push(`\\paragraph{${latexEscape(r.subject)} (precision: ${latexEscape(r.precision)})}`);
  lines.push(latexEscape(r.headline) + ".");
  lines.push("\\begin{itemize}");
  for (const s of r.statements) lines.push(`  \\item ${latexEscape(s)}`);
  lines.push("  \\item \\textit{Method:} " + r.methods.map(latexEscape).join("; "));
  for (const c of r.caveats) lines.push(`  \\item \\textit{Caveat:} ${latexEscape(c)}`);
  lines.push("\\end{itemize}");
  return lines.join("\n");
}

/** A Summary as a LaTeX tabular with one column per statistic. */
export function summaryToLatex(s: Summary, label?: string): string {
  const rec = s as unknown as Record<string, unknown>;
  for (const k of ["count", "min", "max", "mean", "median", "variance", "stdDev", "q1", "q3"] as const) {
    if (!isFin(rec[k])) fail("BAD_INPUT", `summary field '${k}' is missing or non-finite`);
  }
  const cols = ["count", "min", "max", "mean", "median", "stdDev", "q1", "q3"];
  const head = cols.join(" & ");
  const body = [
    latexNumber(s.count),
    latexNumber(s.min),
    latexNumber(s.max),
    latexNumber(s.mean),
    latexNumber(s.median),
    latexNumber(s.stdDev),
    latexNumber(s.q1),
    latexNumber(s.q3),
  ].join(" & ");
  const cap = latexEscape(label ?? "Descriptive summary");
  return [
    "\\begin{table}[h]",
    "\\centering",
    `\\caption{${cap}}`,
    `\\begin{tabular}{${"l".repeat(cols.length)}}`,
    "\\hline",
    head + " \\\\",
    "\\hline",
    body + " \\\\",
    "\\hline",
    "\\end{tabular}",
    "\\end{table}",
  ].join("\n");
}

/** A FieldFitResult as a LaTeX aligned block (status, parameters, quality). */
export function fitToLatex(r: FieldFitResult): string {
  if (r.contract !== "field-fit/1") fail("BAD_INPUT", "fitToLatex expects a field-fit/1 result");
  const lines: string[] = [];
  lines.push(`\\paragraph{Damped field fit (${latexEscape(r.status)})}`);
  const params = r.params === null ? "\\textit{none reported}" : `\\left(${r.params.map(latexNumber).join(", ")}\\right)`;
  lines.push(`Parameters: $${params}$`);
  lines.push(`Residual rms: ${r.rms === null ? "\\textit{none}" : `$${latexNumber(r.rms)}$`} (tolerance class: ${latexEscape(r.toleranceClass)})`);
  lines.push(
    `Cost: ${r.dualPasses} dual pass(es), ${r.treeEvals} tree eval(s) ` +
      `(bound: ${r.costBound ? latexNumber(r.costBound.dualPassesUpper) : "\\textit{none}"})`
  );
  lines.push(
    `Condition: ${r.condition === null ? "\\textit{infinite (undetermined directions)}" : `$${latexNumber(r.condition)}$`}`
  );
  if (r.code) lines.push(`Refusal code: \\texttt{${latexEscape(r.code)}}`);
  return lines.join("\n");
}
