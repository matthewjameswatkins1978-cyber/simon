import { isCheckedProgramAuthentic } from "./checker.js";
import { utf8ByteLength } from "./data.js";
import { CheckedProgram, HoleInfo, NodeMeta, RequiredCapability, typeToString } from "./types.js";

export type InspectQuery =
  | { readonly kind: "summary" }
  | { readonly kind: "holes" }
  | { readonly kind: "at"; readonly offset: number }
  | { readonly kind: "capabilities" }
  | { readonly kind: "modules" };

export function inspect(checked: CheckedProgram, query: InspectQuery): unknown {
  switch (query.kind) {
    case "summary":
      return {
        status: checked.status,
        revision: checked.revision,
        syntax: checked.syntax,
        ...(checked.moduleId !== undefined ? { moduleId: checked.moduleId } : {}),
        ...(checked.linkedModules !== undefined ? { linkedModuleCount: checked.linkedModules.size } : {}),
        functions: Array.from(checked.functions.values()).map((f) => ({
          name: f.name,
          ...(f.exported ? { exported: true } : {}),
          params: f.params.map((p) => ({
            name: p.name,
            type: typeToString(p.type),
            ...(p.hasDefault ? { hasDefault: true } : {}),
          })),
          returnType: typeToString(f.returnType),
        })),
        ...(checked.functionSummaries !== undefined
          ? { functionSummaries: Array.from(checked.functionSummaries.values()) }
          : {}),
        handlers: Array.from(checked.handlers.values()).map((h) => ({
          event: h.event,
          mode: h.mode,
          stateType: h.stateType ? typeToString(h.stateType) : null,
          eventType: h.eventType ? typeToString(h.eventType) : null,
          returnType: typeToString(h.returnType),
        })),
        capabilities: checked.requiredCapabilities.map((c) => c.name),
        holes: checked.holes.length,
        diagnosticCount: checked.diagnostics.length,
      };
    case "holes":
      return checked.holes as readonly HoleInfo[];
    case "capabilities":
      return checked.requiredCapabilities as readonly RequiredCapability[];
    case "modules": {
      if (!checked.linkedModules) {
        return {
          moduleId: checked.moduleId ?? "<main>",
          moduleOrder: [],
          metrics: null,
          modules: [],
        };
      }
      return {
        moduleId: checked.moduleId ?? "<main>",
        moduleOrder: checked.moduleOrder ?? [],
        metrics: checked.moduleGraphMetrics ?? null,
        modules: (checked.moduleOrder ?? []).map((id) => {
          const m = checked.linkedModules!.get(id)!;
          return {
            moduleId: m.moduleId,
            version: m.version,
            sourceDigest: m.sourceDigest,
            interfaceDigest: m.interface.interfaceDigest,
            dependencies: m.interface.dependencies,
            exportedTypes: Array.from(m.interface.exportedTypes.values()).map((t) => ({
              name: t.name,
              kind: t.kind,
              type: typeToString(t.type),
              ...(t.kind === "variant" && t.type.kind === "variant"
                ? {
                    constructors: t.type.constructors.map((c) => ({
                      tag: c.tag,
                      fields: c.fields.map((f) => ({ name: f.name, type: typeToString(f.type) })),
                    })),
                  }
                : {}),
            })),
            exportedFunctions: Array.from(m.interface.exportedFunctions.values()).map((f) => ({
              name: f.name,
              params: f.params.map((p) => ({
                name: p.name,
                type: typeToString(p.type),
                ...(p.hasDefault ? { hasDefault: true } : {}),
                ...(p.defaultSource !== undefined ? { defaultSource: p.defaultSource } : {}),
              })),
              returnType: typeToString(f.returnType),
            })),
            requiredCapabilities: m.requiredCapabilities.map((c) => c.name),
          };
        }),
      };
    }
    case "at": {
      let best: NodeMeta | null = null;
      for (const meta of checked.nodeMap.values()) {
        if (query.offset >= meta.span.start && query.offset <= meta.span.end) {
          if (!best || meta.span.end - meta.span.start <= best.span.end - best.span.start) {
            best = meta;
          }
        }
      }
      if (!best) return null;
      return {
        nodeId: best.nodeId,
        kind: best.kind,
        span: best.span,
        type: typeToString(best.type),
        scope: best.scope,
      };
    }
  }
}

export type PatchResult =
  | { readonly ok: true; readonly source: string }
  | { readonly ok: false; readonly code: string; readonly message: string };

export function patchNode(
  checked: CheckedProgram,
  revision: string,
  nodeId: number,
  replacementSource: string
): PatchResult {
  if (!isCheckedProgramAuthentic(checked)) {
    return {
      ok: false,
      code: "UNVERIFIED_PROGRAM",
      message: "CheckedProgram was not produced by Simon's checker",
    };
  }
  if (checked.revision !== revision) {
    return {
      ok: false,
      code: "STALE_REVISION",
      message: `Revision mismatch: expected ${checked.revision}, got ${revision}`,
    };
  }
  const meta = checked.nodeMap.get(nodeId);
  if (!meta) {
    return {
      ok: false,
      code: "UNKNOWN_NODE_ID",
      message: `No node with id ${nodeId} in revision ${revision}`,
    };
  }
  if (meta.span.start < 0 || meta.span.end < meta.span.start || meta.span.end > checked.source.length) {
    return {
      ok: false,
      code: "INVALID_SPAN",
      message: `Invalid span [${meta.span.start}, ${meta.span.end}]`,
    };
  }
  const patched =
    checked.source.slice(0, meta.span.start) + replacementSource + checked.source.slice(meta.span.end);
  if (utf8ByteLength(patched) > checked.limits.maxSourceBytes) {
    return {
      ok: false,
      code: "SOURCE_TOO_LARGE",
      message: `Patched source exceeds maxSourceBytes (${checked.limits.maxSourceBytes})`,
    };
  }
  return { ok: true, source: patched };
}
