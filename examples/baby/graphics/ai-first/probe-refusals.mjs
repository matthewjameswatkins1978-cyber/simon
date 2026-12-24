/* AI-first audit probe v2: measure real refusal boundaries for every parameter
 * of every pure function in baby.graphics by calling the actual impls with
 * boundary values, and attribute each observed refusal to the parameter the
 * validator itself names (the message is the machine's own statement). */
import { writeFileSync } from "node:fs";
import { BABY_GRAPHICS_LIBRARY } from "../../../../dist/src/baby/graphics/index.js";

const fns = BABY_GRAPHICS_LIBRARY.functions;

function typeTag(t) {
  if (t.kind === "list") return `list<${typeTag(t.item)}>`;
  if (t.kind === "record") return `record{${Object.keys(t.fields).join(",")}}`;
  return t.kind;
}

const NUM_ATTEMPTS = [NaN, -1, -0.25, 0, 1e7];

const results = [];
for (const fn of fns) {
  const observed = new Map();
  const record = (probedParam, value, error) => {
    const message = String(error.message ?? error);
    const code = error.code ?? "ERROR";
    // attribute to the parameter named by the validator when present
    const named = message.match(/^([A-Za-z0-9_.\[\]]+)\.([A-Za-z0-9_]+) /) ?? message.match(/^([A-Za-z0-9_.]+(?:\.[A-Za-z0-9_]+)*) (?:must|needs|would)/);
    const key = named && fn.params.some(p => named[1] === p.name || message.startsWith(`${fn.name}.${named[1]}`)) ? named[1] : probedParam;
    if (!observed.has(key)) observed.set(key, { probedParam, value: String(value), code, message });
  };
  for (let i = 0; i < fn.params.length; i++) {
    const p = fn.params[i];
    if (p.type.kind === "num") {
      for (const v of NUM_ATTEMPTS) {
        try {
          fn.impl(fn.params.map((_, j) => (j === i ? v : neutralValue(fn.params[j]))), {});
        } catch (e) {
          record(p.name, v, e);
        }
      }
    } else if (p.type.kind === "list" || p.type.kind === "record" || p.type.kind === "text") {
      const bad = p.type.kind === "text" ? "" : p.type.kind === "list" ? [] : { kind: "scene", background: "x", elements: [] };
      try {
        fn.impl(fn.params.map((_, j) => (j === i ? bad : neutralValue(fn.params[j]))), {});
      } catch (e) {
        record(p.name, p.type.kind === "text" ? '""' : p.type.kind === "list" ? "[]" : "{malformed}", e);
      }
    }
  }
  // baseline: is the all-neutral call itself refused?
  let baselineOk = false;
  try {
    fn.impl(fn.params.map((p) => neutralValue(p)), {});
    baselineOk = true;
  } catch { /* baseline refused: expected for many (required non-default args) */ }
  results.push({
    name: fn.name,
    signature: `${fn.name}(${fn.params.map(p => `${p.name}:${typeTag(p.type)}`).join(", ")})`,
    summary: fn.summary,
    baselineNeutralOk: baselineOk,
    observedRefusals: Object.fromEntries(observed),
  });
}

writeFileSync("out/probe-refusals.json", JSON.stringify({
  note: "Measured refusal evidence per function, from live impl calls with boundary values. Attribution follows the parameter named by the validator message; others are marked with the probed parameter.",
  functions: results,
}, null, 2) + "\n");

const withObs = results.filter(r => Object.keys(r.observedRefusals).length > 0);
console.log(`probed ${fns.length} functions; ${withObs.length} produced refusal evidence; ${results.filter(r => r.baselineNeutralOk).length} accepted all-neutral probes`);

function neutralValue(p) {
  switch (p.type.kind) {
    case "num": return 8;
    case "bool": return false;
    case "text": return "probe";
    case "unit": return null;
    case "list": return [];
    case "record": return {};
    case "variant": return null;
    default: return null;
  }
}