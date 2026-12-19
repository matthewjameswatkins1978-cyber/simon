// SIMON-BABY-MATHS-001 tests: evidence exporters (CSV, JSON, LaTeX).
// Oracles: hand-written expected CSV strings with qualifier, parse-back of
// the exported text, exact quoting/escaping tables, and real result objects
// from the shipped modules.
import test from "node:test";
import assert from "node:assert/strict";

import {
  toCsv,
  toJson,
  toJsonEvidence,
  spectrumCsv,
  latexEscape,
  latexNumber,
  reportToLatex,
  summaryToLatex,
  fitToLatex,
  type CsvTable,
} from "../src/baby/maths/export.js";
import { canonical, fingerprint, fitField, type FieldFitSpec } from "../src/baby/maths/fit.js";
import { summarize } from "../src/baby/maths/stats.js";
import { explainSummary } from "../src/baby/maths/explain.js";
import { fftReal } from "../src/baby/maths/signal.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

test("X1: toCsv quotes only when needed and doubles embedded quotes", () => {
  const table: CsvTable = {
    columns: ["a", "b"],
    rows: [
      [1, "plain"],
      ["with,comma", 'q"uote'],
      ["multi\nline", null],
    ],
  };
  assert.equal(
    toCsv(table),
    'a,b\n1,plain\n"with,comma","q""uote"\n"multi\nline",'
  );
});

test("X2: number cells use shortest round-trip form and -0 normalises to 0", () => {
  const csv = toCsv({ columns: ["v"], rows: [[-0], [0.25], [1e21], [1234567]] });
  assert.equal(csv, "v\n0\n0.25\n1e+21\n1234567");
});

test("X3: toJson is canonical (key-sorted) and evidence pairs with fit's fingerprint", () => {
  const obj = { b: [1, 2], a: { y: -0, x: "s" } };
  assert.equal(toJson(obj), canonical(obj));
  assert.equal(toJson(obj), '{"a":{"x":"s","y":0},"b":[1,2]}');
  const ev = toJsonEvidence(obj);
  assert.equal(ev.json, canonical(obj));
  assert.equal(ev.fingerprint, fingerprint(obj));
  // nested Arrays survive a parse-back round trip
  const s = summarize([1, 2, 3, 4, 5]);
  assert.deepEqual(JSON.parse(toJson(s)), JSON.parse(canonical(s)));
});

test("X4: spectrumCsv exposes bin, magnitude, re, im per row", () => {
  const n = 16;
  const bin = 5;
  const xs = Array.from({ length: n }, (_, k) => Math.cos((2 * Math.PI * bin * k) / n));
  const csv = toCsv(spectrumCsv(fftReal(xs)));
  const lines = csv.split("\n");
  assert.equal(lines[0], "bin,magnitude,re,im");
  assert.equal(lines.length, n + 1);
  const row5 = lines[bin + 1]!.split(",").map(Number);
  assert.equal(row5[0], 5);
  assert.ok(Math.abs(row5[1]! - n / 2) <= 1e-9, `magnitude at bin 5 is n/2: ${row5[1]}`);
  // parse-back is itself an oracle: every magnitude column is finite and re/im match the source
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map(Number);
    const [b, mag, re, im] = cells as [number, number, number, number];
    assert.ok(Number.isFinite(mag) && Math.abs(mag - Math.hypot(re, im)) < 1e-12, `row ${b} consistent`);
  }
});

test("X5: latexEscape neutralises every LaTeX special", () => {
  assert.equal(latexEscape("plain text 100%"), "plain text 100\\%");
  assert.equal(
    latexEscape("a&b%c$d#e_f{g}h~i^j\\k"),
    "a\\&b\\%c\\$d\\#e\\_f\\{g\\}h\\textasciitilde{}i\\textasciicircum{}j\\textbackslash{}k"
  );
});

test("X6: latexNumber renders e-notation as ×10 powers and -0 as 0", () => {
  assert.equal(latexNumber(2.5), "2.5");
  assert.equal(latexNumber(-3), "-3");
  assert.equal(latexNumber(-0), "0");
  assert.equal(latexNumber(1e-7), "1 \\times 10^{-7}");
  assert.equal(latexNumber(-2.5e21), "-2.5 \\times 10^{21}");
});

test("X7: reportToLatex itemises statements, methods and caveats with escapes", () => {
  const rep = explainSummary(summarize([1, 2, 3, 4, 100]));
  const tex = reportToLatex(rep);
  assert.ok(tex.includes("\\paragraph{descriptive summary (precision: rounding-level)}"), `header: ${tex.split("\n")[0]}`);
  assert.ok(tex.includes("\\begin{itemize}"));
  assert.ok(tex.includes("\\end{itemize}"));
  assert.ok(tex.split("\\item").length >= rep.statements.length + rep.caveats.length, "every statement and caveat itemised");
  // an escaped percent sign never leaks a raw % into the LaTeX source
  assert.ok(!/%(?!\\)/.test(tex.replace(/\\%/g, "")), "no unescaped % survives");
});

test("X8: summary and fit LaTeX blocks carry the real numbers", () => {
  const tex = summaryToLatex(summarize([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  assert.ok(tex.includes("\\begin{tabular}{llllllll}"), "8 columns tabular");
  assert.ok(tex.includes("5.5 & 5.5"), `mean 5.5 and median 5.5: ${tex}`);
  assert.ok(tex.includes("\\end{table}"));

  const spec: FieldFitSpec = {
    field: { op: "sub", args: [{ op: "coord", args: [0] }, { op: "coord", args: [1] }] },
    pointDim: 1,
    paramDim: 1,
    targets: [[3], [3], [3]],
    init: [0.5],
  };
  const fitTex = fitToLatex(fitField(spec));
  assert.ok(fitTex.includes("\\paragraph{Damped field fit (CONVERGED)}"), `status header: ${fitTex.split("\n")[0]}`);
  assert.ok(fitTex.includes("Parameters: $\\left("));
  const a = Number(fitTex.match(/\\left\(([^\\)]*)/)![1]);
  assert.ok(Number.isFinite(a), `parsable parameter: ${fitTex}`);
  assert.ok(Math.abs(a - 3) <= 1e-6, `fitted parameter is 3: ${a}`);

  const dead: FieldFitSpec = {
    field: { op: "sub", args: [{ op: "coord", args: [0] }, { op: "coord", args: [1] }] },
    pointDim: 1,
    paramDim: 2,
    targets: [[3], [3], [3]],
    init: [0.5, 0.5],
  };
  const deadRes = fitField(dead);
  const deadTex = fitToLatex(deadRes);
  assert.ok(deadTex.includes("undetermined directions"), `infinite conditioning named: ${deadTex}`);
});

test("X9: exporters refuse malformed tables and non-finite cells, never guess", () => {
  assert.throws(() => toCsv({ columns: [], rows: [] }), throwsCode("BAD_INPUT"));
  assert.throws(() => toCsv({ columns: ["a", "b"], rows: [["x", "y"], [1]] }), throwsCode("BAD_DIM"));
  assert.throws(() => toCsv({ columns: ["a"], rows: [[Number.NaN]] }), throwsCode("NON_FINITE"));
  assert.throws(() => toCsv({ columns: ["a"], rows: [[Infinity]] }), throwsCode("NON_FINITE"));
  assert.throws(() => spectrumCsv([]), throwsCode("BAD_INPUT"));
  assert.throws(() => latexEscape(42 as unknown as string), throwsCode("BAD_INPUT"));
  assert.throws(() => latexNumber(Number.NaN), throwsCode("NON_FINITE"));
  assert.throws(() => reportToLatex({ kind: "other" } as never), throwsCode("BAD_INPUT"));
  assert.throws(() => fitToLatex({ contract: "field-fit/0" } as never), throwsCode("BAD_INPUT"));
  assert.throws(() => summaryToLatex({} as never), throwsCode("BAD_INPUT"));
});
