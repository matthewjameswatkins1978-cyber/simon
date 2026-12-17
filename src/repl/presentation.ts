import { SimonType, typeToString } from "../core/types.js";
import { HostGrants } from "../host/runner.js";

export type PresentationRole =
  | "scalar"
  | "record"
  | "table"
  | "sequence"
  | "scene"
  | "geometry"
  | "musical_pattern"
  | "timeline"
  | "animation"
  | "mathematical_field"
  | "simulation_trace";

export interface PresentationContract {
  readonly role: PresentationRole;
  readonly acceptedType: string;
  readonly requiredTagField?: string;
  readonly requiredTagValue?: string;
  readonly maxBytes: number;
  readonly maxElements: number;
  readonly requiredCapability?: string;
  readonly mechanisms: readonly string[];
  readonly validate: (value: unknown) => { readonly ok: true } | { readonly ok: false; readonly reason: string };
  readonly textFallback: (value: unknown) => string;
}

export interface PresentationResult {
  readonly role: PresentationRole;
  readonly valid: boolean;
  readonly renderPermitted: boolean;
  readonly mechanisms: readonly string[];
  readonly textFallback: string;
  readonly refusalReason?: string;
}

export type PresentationRegistry = ReadonlyMap<PresentationRole, PresentationContract>;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeJsonByteLength(v: unknown): number {
  try {
    return JSON.stringify(v)?.length ?? 0;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function formatValueFallback(v: unknown): string {
  if (v === null || v === undefined) return "()";
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") return JSON.stringify(v);
  if (typeof v === "object" && (v as { __simon?: unknown }).__simon === "unit") return "()";
  try {
    const s = JSON.stringify(v);
    return s.length > 240 ? `${s.slice(0, 237)}...` : s;
  } catch {
    return String(v);
  }
}

export function createDefaultPresentationRegistry(): PresentationRegistry {
  const map = new Map<PresentationRole, PresentationContract>();

  map.set("scalar", {
    role: "scalar",
    acceptedType: "num | bool | text | unit",
    maxBytes: 16384,
    maxElements: 1,
    mechanisms: ["text"],
    validate: (v) => {
      const t = typeof v;
      if (t === "boolean" || t === "string") return { ok: true };
      if (t === "number") return Number.isFinite(v) ? { ok: true } : { ok: false, reason: "Non-finite scalar" };
      if (v && typeof v === "object" && (v as { __simon?: unknown }).__simon === "unit") return { ok: true };
      return { ok: false, reason: "Expected scalar value" };
    },
    textFallback: formatValueFallback,
  });

  map.set("sequence", {
    role: "sequence",
    acceptedType: "list<T>",
    maxBytes: 65536,
    maxElements: 2000,
    mechanisms: ["text", "list"],
    validate: (v) => {
      if (!Array.isArray(v)) return { ok: false, reason: "Expected list" };
      if (v.length > 2000) return { ok: false, reason: "Sequence exceeds 2000 elements" };
      return { ok: true };
    },
    textFallback: (v) => `[list(${Array.isArray(v) ? v.length : 0})] ${formatValueFallback(v)}`,
  });

  map.set("record", {
    role: "record",
    acceptedType: "{ ... }",
    maxBytes: 65536,
    maxElements: 64,
    mechanisms: ["text", "inspector"],
    validate: (v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? { ok: true } : { ok: false, reason: "Expected record" }),
    textFallback: formatValueFallback,
  });

  // Explicit tagged rich presentation contracts — ordinary untagged records NEVER trigger these
  map.set("scene", {
    role: "scene",
    acceptedType: "{ kind: 'scene', background: text, elements: list<...> }",
    requiredTagField: "kind",
    requiredTagValue: "scene",
    maxBytes: 65536,
    maxElements: 500,
    requiredCapability: "gfx.segment",
    mechanisms: ["text", "svg_dom"],
    validate: (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "Scene must be a record" };
      const r = v as Record<string, unknown>;
      if (r.kind !== "scene") return { ok: false, reason: "Missing explicit tag kind='scene'" };
      if (typeof r.background !== "string" || !HEX_COLOR_RE.test(r.background)) {
        return { ok: false, reason: "Scene background must be strict #rrggbb hex color" };
      }
      if (!Array.isArray(r.elements) || r.elements.length > 500) {
        return { ok: false, reason: "Scene elements must be list of length <= 500" };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v as { elements?: unknown[]; background?: string };
      return `[scene bg=${r.background ?? "?"} elements=${r.elements?.length ?? 0}]`;
    },
  });

  map.set("musical_pattern", {
    role: "musical_pattern",
    acceptedType: "{ kind: 'musical_pattern', segments: list<Segment>, tuning: text }",
    requiredTagField: "kind",
    requiredTagValue: "musical_pattern",
    maxBytes: 65536,
    maxElements: 512,
    requiredCapability: "music.tone",
    mechanisms: ["text", "timeline_ribbon", "audio_gate"],
    validate: (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "Pattern must be a record" };
      const r = v as Record<string, unknown>;
      if (r.kind !== "musical_pattern") return { ok: false, reason: "Missing explicit tag kind='musical_pattern'" };
      if (typeof r.tuning !== "string" || r.tuning.length === 0) return { ok: false, reason: "Missing explicit tuning" };
      if (!Array.isArray(r.segments) || r.segments.length > 512) {
        return { ok: false, reason: "segments must be list of length <= 512" };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v as { segments?: unknown[]; tuning?: string };
      return `[musical_pattern tuning=${r.tuning ?? "?"} segments=${r.segments?.length ?? 0}]`;
    },
  });

  map.set("mathematical_field", {
    role: "mathematical_field",
    acceptedType: "{ kind: 'field', sort: text, dim: num, root: ... }",
    requiredTagField: "kind",
    requiredTagValue: "field",
    maxBytes: 65536,
    maxElements: 512,
    mechanisms: ["text", "field_preview"],
    validate: (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "Field must be a record" };
      const r = v as Record<string, unknown>;
      if (r.kind !== "field") return { ok: false, reason: "Missing explicit tag kind='field'" };
      if (typeof r.dim !== "number" || !Number.isInteger(r.dim) || r.dim < 1 || r.dim > 4) {
        return { ok: false, reason: "Field dim must be integer in [1, 4]" };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v as { sort?: string; dim?: number };
      return `[mathematical_field sort=${r.sort ?? "S"} dim=${r.dim ?? "?"}]`;
    },
  });

  return map;
}

export function resolvePresentation(
  value: unknown,
  type: SimonType | undefined,
  registry: PresentationRegistry,
  grants?: HostGrants,
  explicitRole?: PresentationRole
): PresentationResult {
  // 1. Determine role: explicit role, or explicit tagged record kind, or basic structural fallback (scalar/sequence/record)
  let role: PresentationRole = explicitRole ?? "scalar";
  if (!explicitRole) {
    if (value !== null && typeof value === "object" && !Array.isArray(value) && (value as { __simon?: unknown }).__simon !== "unit") {
      const rec = value as Record<string, unknown>;
      let matchedTagged = false;
      for (const c of registry.values()) {
        if (c.requiredTagField && rec[c.requiredTagField] === c.requiredTagValue) {
          role = c.role;
          matchedTagged = true;
          break;
        }
      }
      if (!matchedTagged) role = "record";
    } else if (Array.isArray(value) || type?.kind === "list") {
      role = "sequence";
    } else {
      role = "scalar";
    }
  }

  const contract = registry.get(role);
  if (!contract) {
    return {
      role,
      valid: false,
      renderPermitted: false,
      mechanisms: ["text"],
      textFallback: formatValueFallback(value),
      refusalReason: `Unregistered presentation role '${role}'`,
    };
  }

  const bytes = safeJsonByteLength(value);
  if (bytes > contract.maxBytes) {
    return {
      role,
      valid: false,
      renderPermitted: false,
      mechanisms: ["text"],
      textFallback: formatValueFallback(value),
      refusalReason: `Presentation payload (${bytes} B) exceeds maxBytes (${contract.maxBytes})`,
    };
  }

  const vRes = contract.validate(value);
  if (!vRes.ok) {
    return {
      role,
      valid: false,
      renderPermitted: false,
      mechanisms: ["text"],
      textFallback: formatValueFallback(value),
      refusalReason: vRes.reason,
    };
  }

  let renderPermitted = true;
  let refusalReason: string | undefined;
  if (contract.requiredCapability) {
    if (!grants || !grants.allowedCapabilities.has(contract.requiredCapability)) {
      renderPermitted = false;
      refusalReason = `Presentation role '${role}' requires capability '${contract.requiredCapability}'`;
    }
  }

  return {
    role,
    valid: true,
    renderPermitted,
    mechanisms: renderPermitted ? contract.mechanisms : ["text"],
    textFallback: contract.textFallback(value),
    ...(refusalReason ? { refusalReason } : {}),
  };
}

export function describePresentationType(t: SimonType | undefined): string {
  return t ? typeToString(t) : "unknown";
}
