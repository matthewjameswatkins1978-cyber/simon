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

export function escapeUnsafeText(s: string): string {
  // Escape ASCII control chars, ANSI ESC, and Unicode bidi/line-separator controls
  return s.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, (ch) =>
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}

export function formatValueFallback(v: unknown): string {
  if (v === null || v === undefined) return "()";
  if (typeof v === "boolean") return String(v);
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "non-finite";
  if (typeof v === "string") return escapeUnsafeText(JSON.stringify(v));
  if (typeof v === "object" && (v as { __simon?: unknown }).__simon === "unit") return "()";
  try {
    const s = escapeUnsafeText(JSON.stringify(v));
    return s.length > 240 ? `${s.slice(0, 237)}...` : s;
  } catch {
    return escapeUnsafeText(String(v));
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
  const ALLOWED_SCENE_TAGS = new Set(["line", "circle", "rect", "polyline", "polygon", "text", "group"]);
  const ALLOWED_WAVEFORMS = new Set(["sine", "triangle", "square", "sawtooth", "noise"]);
  const isSafeColor = (c: unknown): boolean => typeof c === "string" && (c === "none" || HEX_COLOR_RE.test(c));
  const isFiniteBound = (n: unknown, maxAbs = 100000): boolean => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= maxAbs;

  const validateSceneEl = (el: unknown, depth: number): string | null => {
    if (depth > 4) return "Scene group nesting exceeds max depth 4";
    if (!el || typeof el !== "object" || Array.isArray(el)) return "Scene element must be a record";
    const r = el as Record<string, unknown>;
    const elTag = r.shape ?? r.type;
    if (typeof elTag !== "string" || !ALLOWED_SCENE_TAGS.has(elTag)) {
      return `Unsupported scene element type '${String(elTag)}'`;
    }
    if (r.fill !== undefined && !isSafeColor(r.fill)) return `Invalid fill color '${String(r.fill)}'`;
    if (r.stroke !== undefined && !isSafeColor(r.stroke)) return `Invalid stroke color '${String(r.stroke)}'`;
    if (r.opacity !== undefined && (!isFiniteBound(r.opacity, 1) || (r.opacity as number) < 0)) {
      return "Opacity must be in [0, 1]";
    }
    if (r.content !== undefined && (typeof r.content !== "string" || r.content.length > 64)) {
      return "Text content must be string of length <= 64";
    }
    for (const k of ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "size", "strokeWidth"]) {
      if (r[k] !== undefined && !isFiniteBound(r[k])) return `Invalid numeric field '${k}'`;
    }
    if (r.r !== undefined && (r.r as number) < 0) return "Circle radius must be >= 0";
    if (r.width !== undefined && (r.width as number) < 0) return "Rect width must be >= 0";
    if (r.height !== undefined && (r.height as number) < 0) return "Rect height must be >= 0";
    if (r.points !== undefined) {
      if (!Array.isArray(r.points) || r.points.length < 2 || r.points.length > 256) return "Invalid points array";
      for (const pt of r.points) {
        if (!pt || typeof pt !== "object" || !isFiniteBound((pt as { x?: unknown }).x) || !isFiniteBound((pt as { y?: unknown }).y)) {
          return "Invalid point coordinate";
        }
      }
    }
    if (r.children !== undefined) {
      if (!Array.isArray(r.children) || r.children.length > 64) return "Invalid group children";
      for (const ch of r.children) {
        const err = validateSceneEl(ch, depth + 1);
        if (err) return err;
      }
    }
    return null;
  };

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
      for (let i = 0; i < r.elements.length; i++) {
        const err = validateSceneEl(r.elements[i], 0);
        if (err) return { ok: false, reason: `Element[${i}]: ${err}` };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v as { elements?: unknown[]; background?: string };
      return `[scene bg=${escapeUnsafeText(String(r.background ?? "?"))} elements=${r.elements?.length ?? 0}]`;
    },
  });

  map.set("musical_pattern", {
    role: "musical_pattern",
    acceptedType: "{ kind: 'musical_pattern', tuning: text, ... }",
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
      if (r.tempo !== undefined && (!isFiniteBound(r.tempo, 600) || (r.tempo as number) <= 0)) {
        return { ok: false, reason: "Tempo BPM must be in (0, 600]" };
      }
      if (r.tracks !== undefined) {
        if (!Array.isArray(r.tracks) || r.tracks.length === 0 || r.tracks.length > 4) {
          return { ok: false, reason: "tracks must have 1..4 tracks" };
        }
        let totalEvents = 0;
        for (const tr of r.tracks) {
          if (!tr || typeof tr !== "object") return { ok: false, reason: "Invalid track record" };
          const t = tr as Record<string, unknown>;
          if (typeof t.instrument !== "string" || !ALLOWED_WAVEFORMS.has(t.instrument)) {
            return { ok: false, reason: `Unsupported instrument '${String(t.instrument)}'` };
          }
          if (!Array.isArray(t.events)) return { ok: false, reason: "Track events must be a list" };
          totalEvents += t.events.length;
          if (totalEvents > 512) return { ok: false, reason: "Total events across tracks exceeds 512" };
        }
      } else if (!Array.isArray(r.segments) || r.segments.length > 512) {
        return { ok: false, reason: "segments must be list of length <= 512" };
      }
      return { ok: true };
    },
    textFallback: (v) => {
      const r = v as { segments?: unknown[]; tracks?: unknown[]; tuning?: string; tempo?: number };
      if (Array.isArray(r.tracks)) {
        return `[musical_pattern tempo=${r.tempo ?? 120} tuning=${escapeUnsafeText(String(r.tuning ?? "?"))} tracks=${r.tracks.length}]`;
      }
      return `[musical_pattern tuning=${escapeUnsafeText(String(r.tuning ?? "?"))} segments=${r.segments?.length ?? 0}]`;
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
