import { ResourceBudget } from "../core/budget.js";
import { projectCapabilityDescriptor } from "../core/callables.js";
import {
  CapabilityContract,
  CapabilityParam,
  CheckedFnSig,
  FunctionSummary,
  SimonType,
} from "../core/types.js";
import { OracleKind } from "./types.js";

export interface ContractProbe {
  readonly label: string;
  readonly category: "boundary" | "invalid" | "variant" | "resource" | "empty_singleton";
  readonly value: unknown;
  readonly oracleKind: OracleKind;
  readonly hint: string;
}

export function generateTypeProbes(
  type: SimonType,
  budget: ResourceBudget,
  depth = 0
): ContractProbe[] {
  const out: ContractProbe[] = [];
  if (depth > 8 || !budget.charge("nodes", 1).ok) return out;
  switch (type.kind) {
    case "num":
      out.push(
        { label: "zero", category: "boundary", value: 0, oracleKind: "generated_probe", hint: "Additive identity 0" },
        { label: "negative_one", category: "boundary", value: -1, oracleKind: "generated_probe", hint: "Negative boundary -1" },
        { label: "one", category: "boundary", value: 1, oracleKind: "generated_probe", hint: "Unit magnitude 1" },
        { label: "large_magnitude", category: "resource", value: 1e154, oracleKind: "generated_probe", hint: "Overflow boundary probe (1e154)" }
      );
      break;
    case "bool":
      out.push(
        { label: "false", category: "boundary", value: false, oracleKind: "generated_probe", hint: "Boolean false" },
        { label: "true", category: "boundary", value: true, oracleKind: "generated_probe", hint: "Boolean true" }
      );
      break;
    case "text":
      out.push(
        { label: "empty_text", category: "empty_singleton", value: "", oracleKind: "generated_probe", hint: "Empty string" },
        { label: "ascii_sample", category: "boundary", value: "a", oracleKind: "generated_probe", hint: "Single-char string" },
        { label: "unicode_surrogate_pair", category: "boundary", value: "🎵", oracleKind: "generated_probe", hint: "Non-BMP UTF-16 pair" }
      );
      break;
    case "unit":
      out.push({ label: "unit", category: "boundary", value: { __simon: "unit" }, oracleKind: "generated_probe", hint: "Unit value ()" });
      break;
    case "list": {
      const inner = generateTypeProbes(type.item, budget, depth + 1);
      const sample = inner[0]?.value ?? 0;
      out.push(
        { label: "empty_list", category: "empty_singleton", value: [], oracleKind: "generated_probe", hint: "Empty list []" },
        { label: "singleton_list", category: "empty_singleton", value: [sample], oracleKind: "generated_probe", hint: "Singleton list" }
      );
      break;
    }
    case "record": {
      const keys = Object.keys(type.fields).sort();
      const base: Record<string, unknown> = {};
      for (const k of keys) {
        const sub = generateTypeProbes(type.fields[k]!, budget, depth + 1);
        base[k] = sub[0]?.value ?? 0;
      }
      out.push({ label: "record_baseline", category: "boundary", value: base, oracleKind: "generated_probe", hint: "Baseline record fields" });
      break;
    }
    case "variant": {
      for (const c of type.constructors) {
        if (!budget.charge("nodes", 1).ok) break;
        const fields: Record<string, unknown> = {};
        for (const f of c.fields) {
          const sub = generateTypeProbes(f.type, budget, depth + 1);
          fields[f.name] = sub[0]?.value ?? 0;
        }
        out.push({
          label: `variant_${type.name}_${c.tag}`,
          category: "variant",
          value: { __simon: "variant", type: type.name, tag: c.tag, fields },
          oracleKind: "generated_probe",
          hint: `Constructor ${c.tag} of ${type.name}`,
        });
      }
      break;
    }
    default:
      break;
  }
  return out;
}

export function generateCapabilityParamProbes(
  param: CapabilityParam,
  budget: ResourceBudget
): ContractProbe[] {
  const out = generateTypeProbes(param.type, budget, 0);
  if (param.type.kind === "num") {
    if (param.min !== undefined) {
      out.push(
        { label: `${param.name}_at_min`, category: "boundary", value: param.min, oracleKind: "generated_probe", hint: `Inclusive min (${param.min})` },
        { label: `${param.name}_below_min`, category: "invalid", value: param.min - 1, oracleKind: "generated_probe", hint: `Below min (${param.min - 1}) should refuse` }
      );
    }
    if (param.max !== undefined) {
      out.push(
        { label: `${param.name}_at_max`, category: "boundary", value: param.max, oracleKind: "generated_probe", hint: `Inclusive max (${param.max})` },
        { label: `${param.name}_above_max`, category: "invalid", value: param.max + 1, oracleKind: "generated_probe", hint: `Above max (${param.max + 1}) should refuse` }
      );
    }
    if (param.integer) {
      out.push({ label: `${param.name}_non_integer`, category: "invalid", value: 1.5, oracleKind: "generated_probe", hint: "Non-integer probe (1.5) should refuse" });
    }
  }
  if (param.type.kind === "text") {
    if (param.format === "hex_color") {
      out.push(
        { label: `${param.name}_valid_hex`, category: "boundary", value: "#112233", oracleKind: "generated_probe", hint: "Valid #rrggbb hex color" },
        { label: `${param.name}_invalid_hex`, category: "invalid", value: "red", oracleKind: "generated_probe", hint: "Invalid hex color probe" }
      );
    }
    if (param.maxLength !== undefined) {
      out.push({
        label: `${param.name}_over_maxLength`,
        category: "invalid",
        value: "x".repeat(Math.min(param.maxLength + 1, 256)),
        oracleKind: "generated_probe",
        hint: `Exceeds maxLength (${param.maxLength})`,
      });
    }
  }
  if (param.enum && param.enum.length > 0) {
    out.push(
      { label: `${param.name}_enum_first`, category: "boundary", value: param.enum[0], oracleKind: "generated_probe", hint: `Valid enum '${String(param.enum[0])}'` },
      { label: `${param.name}_enum_invalid`, category: "invalid", value: "__invalid_enum_probe__", oracleKind: "generated_probe", hint: "Invalid enum probe" }
    );
  }
  return out;
}

export function generateCapabilityProbes(
  contract: CapabilityContract,
  budget: ResourceBudget
): { readonly descriptor: ReturnType<typeof projectCapabilityDescriptor>; readonly paramProbes: Readonly<Record<string, readonly ContractProbe[]>> } {
  const descriptor = projectCapabilityDescriptor(contract);
  const paramProbes: Record<string, readonly ContractProbe[]> = {};
  for (const p of contract.parameters) {
    if (!budget.charge("nodes", 1).ok) break;
    paramProbes[p.name] = generateCapabilityParamProbes(p, budget);
  }
  return { descriptor, paramProbes };
}

export function generateSummaryProbes(
  summary: FunctionSummary,
  sig: CheckedFnSig,
  budget: ResourceBudget
): { readonly functionId: string; readonly failureReasons: readonly string[]; readonly paramProbes: Readonly<Record<string, readonly ContractProbe[]>> } {
  const paramProbes: Record<string, readonly ContractProbe[]> = {};
  for (const p of sig.params) {
    if (!budget.charge("nodes", 1).ok) break;
    const probes = generateTypeProbes(p.type, budget, 0);
    if (summary.failureReasons.includes("division_by_zero") && p.type.kind === "num") {
      probes.push({ label: `${p.name}_zero_divisor`, category: "invalid", value: 0, oracleKind: "generated_probe", hint: "Zero divisor probe (DIVISION_BY_ZERO)" });
    }
    if (summary.failureReasons.includes("domain_arithmetic") && p.type.kind === "num") {
      probes.push({ label: `${p.name}_negative_domain`, category: "invalid", value: -1, oracleKind: "generated_probe", hint: "Negative domain probe (e.g. sqrt(-1))" });
    }
    if (summary.failureReasons.includes("index_bounds") && p.type.kind === "num") {
      probes.push({ label: `${p.name}_oob_index`, category: "invalid", value: -1, oracleKind: "generated_probe", hint: "Out-of-bounds index probe (-1)" });
    }
    paramProbes[p.name] = probes;
  }
  return { functionId: summary.id, failureReasons: summary.failureReasons, paramProbes };
}
