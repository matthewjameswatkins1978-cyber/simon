const SVG_NS = "http://www.w3.org/2000/svg";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const SAFE_DOM_CAPS = {
  maxElements: 500,
  maxPathPoints: 256,
  maxTextChars: 64,
  maxCoordAbs: 100000,
} as const;

export interface SvgPoint {
  readonly x: number;
  readonly y: number;
}

export interface SvgSceneElement {
  readonly type: "line" | "circle" | "rect" | "polyline" | "polygon" | "path" | "text" | "g";
  readonly x?: number;
  readonly y?: number;
  readonly x1?: number;
  readonly y1?: number;
  readonly x2?: number;
  readonly y2?: number;
  readonly cx?: number;
  readonly cy?: number;
  readonly r?: number;
  readonly width?: number;
  readonly height?: number;
  readonly stroke?: string;
  readonly fill?: string;
  readonly "stroke-width"?: number;
  readonly "stroke-linecap"?: "round" | "butt" | "square";
  readonly "fill-opacity"?: number;
  readonly "font-size"?: number;
  readonly points?: readonly SvgPoint[];
  readonly segments?: readonly SvgPoint[];
  readonly content?: string;
  readonly transform?: string;
  readonly className?: string;
  readonly id?: string;
  readonly actionIndex?: number;
}

export interface SvgSceneDescriptor {
  readonly viewBoxX?: number;
  readonly viewBoxY?: number;
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly elements: readonly SvgSceneElement[];
}

export interface DomNodeLike {
  readonly nodeType?: number;
  readonly nodeValue?: string | null;
  readonly localName?: string;
  readonly nodeName?: string;
  readonly attributes?: readonly { readonly name: string; readonly value: string }[] | Record<string, string>;
  readonly childNodes?: readonly DomNodeLike[];
  readonly children?: readonly DomNodeLike[];
  setAttribute(name: string, value: string): void;
  appendChild(child: DomNodeLike): unknown;
}

export interface DomContainerLike {
  replaceChildren(...nodes: DomNodeLike[]): void;
}

export interface DomDocumentLike {
  createElementNS(ns: string, tag: string): DomNodeLike;
  createTextNode(text: string): DomNodeLike;
}

export type SafeDomResult<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };

function err(code: string, message?: string): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  return { ok: false, error: { code, message: message ?? code } };
}

export function checkSafeColor(value: unknown): SafeDomResult<{ readonly value: string }> {
  if (typeof value !== "string") return err("SVG_INVALID_COLOR", "Color must be string");
  if (value === "none" || HEX_COLOR_RE.test(value)) {
    return { ok: true, value };
  }
  return err("SVG_INVALID_COLOR", `Color '${value}' must be #rrggbb or 'none'`);
}

export function checkSafeText(value: unknown): SafeDomResult<{ readonly value: string }> {
  if (typeof value !== "string") return err("SVG_INVALID_TEXT", "Text must be string");
  if (value.length > SAFE_DOM_CAPS.maxTextChars) {
    return err("SVG_TEXT_LIMIT", `Text exceeds ${SAFE_DOM_CAPS.maxTextChars} chars`);
  }
  return { ok: true, value };
}

const ALLOWED_TAGS = new Set(["line", "circle", "rect", "polyline", "polygon", "path", "text", "g"]);
const ALLOWED_ATTRS: Readonly<Record<string, ReadonlySet<string>>> = {
  line: new Set(["x1", "y1", "x2", "y2", "stroke", "stroke-width", "stroke-linecap", "className", "actionIndex"]),
  circle: new Set(["cx", "cy", "r", "stroke", "fill", "stroke-width", "fill-opacity", "className", "actionIndex"]),
  rect: new Set(["x", "y", "width", "height", "stroke", "fill", "stroke-width", "fill-opacity", "className", "actionIndex"]),
  polyline: new Set(["points", "stroke", "fill", "stroke-width", "stroke-linecap", "className", "actionIndex"]),
  polygon: new Set(["points", "stroke", "fill", "stroke-width", "transform", "className", "actionIndex"]),
  path: new Set(["segments", "stroke", "fill", "stroke-width", "stroke-linecap", "className", "actionIndex"]),
  text: new Set(["x", "y", "fill", "font-size", "content", "className", "actionIndex"]),
  g: new Set(["id", "transform", "className", "actionIndex"]),
};
const COLOR_ATTRS = new Set(["stroke", "fill"]);
const NUM_ATTRS = new Set(["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "stroke-width", "fill-opacity", "font-size"]);
const SAFE_TRANSFORM_RE = /^(?:(?:translate|scale|rotate)\(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)*\s*\)\s*)+$/;
const SAFE_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/;
const SAFE_CLASS_RE = /^[a-zA-Z0-9 _-]{1,64}$/;

function checkFiniteNum(v: unknown, name: string): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > SAFE_DOM_CAPS.maxCoordAbs) return null;
  if ((name === "r" || name === "width" || name === "height" || name === "stroke-width" || name === "font-size") && v < 0) return null;
  return v;
}

function buildPointsAttr(kind: "points" | "segments", value: unknown): string | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > SAFE_DOM_CAPS.maxPathPoints) return null;
  const pts: string[] = [];
  for (const p of value) {
    if (!p || typeof p !== "object") return null;
    const x = checkFiniteNum((p as SvgPoint).x, "x");
    const y = checkFiniteNum((p as SvgPoint).y, "y");
    if (x === null || y === null) return null;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return kind === "points" ? pts.join(" ") : `M${pts.join("L")}`;
}

export function validateSvgScene(scene: SvgSceneDescriptor): SafeDomResult<{ readonly count: number }> {
  if (!scene || typeof scene !== "object") return err("SVG_SCENE_INVALID");
  if (
    checkFiniteNum(scene.width, "width") === null ||
    checkFiniteNum(scene.height, "height") === null ||
    scene.width <= 0 ||
    scene.height <= 0 ||
    scene.width * scene.height > 2_000_000
  ) {
    return err("SVG_DIMENSIONS_INVALID");
  }
  const bg = checkSafeColor(scene.background);
  if (!bg.ok) return bg;
  if (!Array.isArray(scene.elements)) return err("SVG_ELEMENTS_INVALID");
  if (scene.elements.length > SAFE_DOM_CAPS.maxElements) {
    return err("SVG_ELEMENT_LIMIT", `Element count ${scene.elements.length} exceeds ${SAFE_DOM_CAPS.maxElements}`);
  }
  for (const el of scene.elements) {
    if (
      !el ||
      typeof el !== "object" ||
      (Object.getPrototypeOf(el) !== Object.prototype && Object.getPrototypeOf(el) !== null) ||
      !ALLOWED_TAGS.has(el.type)
    ) {
      return err("SVG_UNKNOWN_ELEMENT", `Unsupported element '${String((el as { type?: unknown })?.type)}'`);
    }
    const allowed = ALLOWED_ATTRS[el.type]!;
    for (const key of Object.keys(el)) {
      if (key === "type") continue;
      if (!allowed.has(key)) return err("SVG_ATTR_FORBIDDEN", `Forbidden attribute '${key}' on <${el.type}>`);
      const val = (el as unknown as Record<string, unknown>)[key];
      if (val === undefined) continue;
      if (COLOR_ATTRS.has(key)) {
        const c = checkSafeColor(val);
        if (!c.ok) return c;
      } else if (NUM_ATTRS.has(key)) {
        if (checkFiniteNum(val, key) === null) return err("SVG_ATTR_INVALID", `Invalid numeric attribute '${key}'`);
      } else if (key === "points" || key === "segments") {
        if (buildPointsAttr(key, val) === null) return err("SVG_POINTS_INVALID", `Invalid ${key} list`);
      } else if (key === "content") {
        const t = checkSafeText(val);
        if (!t.ok) return t;
      } else if (key === "stroke-linecap") {
        if (val !== "round" && val !== "butt" && val !== "square") return err("SVG_ATTR_INVALID", "Invalid stroke-linecap");
      } else if (key === "transform") {
        if (typeof val !== "string" || !SAFE_TRANSFORM_RE.test(val)) return err("SVG_ATTR_INVALID", "Invalid transform");
      } else if (key === "id") {
        if (typeof val !== "string" || !SAFE_ID_RE.test(val)) return err("SVG_ATTR_INVALID", "Invalid id");
      } else if (key === "className") {
        if (typeof val !== "string" || !SAFE_CLASS_RE.test(val)) return err("SVG_ATTR_INVALID", "Invalid className");
      } else if (key === "actionIndex") {
        if (typeof val !== "number" || !Number.isSafeInteger(val) || val < 0) return err("SVG_ATTR_INVALID", "Invalid actionIndex");
      }
    }
  }
  return { ok: true, count: scene.elements.length };
}

export function renderSceneDom(
  container: DomContainerLike,
  scene: SvgSceneDescriptor,
  doc: DomDocumentLike,
  opts?: { readonly responsive?: boolean; readonly label?: string }
): SafeDomResult<{ readonly root: DomNodeLike; readonly count: number }> {
  if (!container || typeof container.replaceChildren !== "function") return err("DOM_CONTAINER");
  if (!doc || typeof doc.createElementNS !== "function" || typeof doc.createTextNode !== "function") return err("DOM_DOCUMENT");

  const valid = validateSvgScene(scene);
  if (!valid.ok) return valid; // Fail-closed: zero output, container untouched

  const responsive = opts?.responsive ?? true;
  const vx = scene.viewBoxX ?? 0;
  const vy = scene.viewBoxY ?? 0;

  try {
    const root = doc.createElementNS(SVG_NS, "svg");
    root.setAttribute("viewBox", `${vx} ${vy} ${scene.width} ${scene.height}`);
    root.setAttribute("preserveAspectRatio", "xMidYMid meet");
    if (responsive) {
      root.setAttribute("width", "100%");
      root.setAttribute("role", "img");
    } else {
      root.setAttribute("width", String(scene.width));
      root.setAttribute("height", String(scene.height));
    }
    if (opts?.label) root.setAttribute("aria-label", opts.label);

    const bg = doc.createElementNS(SVG_NS, "rect");
    bg.setAttribute("x", String(vx));
    bg.setAttribute("y", String(vy));
    bg.setAttribute("width", String(scene.width));
    bg.setAttribute("height", String(scene.height));
    bg.setAttribute("fill", scene.background);
    root.appendChild(bg);

    for (const el of scene.elements) {
      const node = doc.createElementNS(SVG_NS, el.type);
      for (const [key, val] of Object.entries(el as unknown as Record<string, unknown>)) {
        if (key === "type" || val === undefined) continue;
        if (key === "points" || key === "segments") {
          node.setAttribute(key === "points" ? "points" : "d", buildPointsAttr(key, val)!);
        } else if (key === "content") {
          node.appendChild(doc.createTextNode(String(val)));
        } else if (key === "className") {
          node.setAttribute("class", String(val));
        } else if (key === "actionIndex") {
          node.setAttribute("data-action-index", String(val));
        } else if (NUM_ATTRS.has(key)) {
          node.setAttribute(key, (val as number).toFixed(2));
        } else {
          node.setAttribute(key, String(val));
        }
      }
      root.appendChild(node);
    }

    container.replaceChildren(root);
    return { ok: true, root, count: valid.count };
  } catch (e) {
    return err("DOM_CONSTRUCTION", e instanceof Error ? e.message : String(e));
  }
}

export function serializeNode(node: DomNodeLike | null | undefined): string {
  if (!node) return "";
  if (node.nodeType === 3) {
    return String(node.nodeValue ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  const tag = node.localName ?? node.nodeName ?? "unknown";
  const attrs: string[] = [];
  const rawAttrs = node.attributes ?? [];
  const entries: [string, string][] = Array.isArray(rawAttrs)
    ? rawAttrs.map((a) => [a.name, a.value])
    : Object.entries(rawAttrs as Record<string, string>);
  for (const [name, value] of entries) {
    attrs.push(
      `${name}="${String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")}"`
    );
  }
  const kids = (node.childNodes ?? node.children ?? []).map((c) => serializeNode(c)).join("");
  return `<${tag}${attrs.length > 0 ? ` ${attrs.join(" ")}` : ""}>${kids}</${tag}>`;
}
