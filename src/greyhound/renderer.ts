import { SvgSceneDescriptor, SvgSceneElement, validateSvgScene } from "../../exhibit/lib/safe-dom.js";
import { PlanResult } from "../core/types.js";
import { createExhibitHost } from "../host/exhibit-capabilities.js";
import { HostGrants, run } from "../host/runner.js";

export interface GreyhoundCanvasSpec {
  readonly viewBoxX?: number;
  readonly viewBoxY?: number;
  readonly width: number;
  readonly height: number;
  readonly background: string;
}

export interface Canvas2DContextLike {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: string;
  globalAlpha: number;
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  stroke(): void;
  fill(): void;
}

export function planToSafeSvgScene(
  planResult: PlanResult,
  grants?: HostGrants,
  canvasSpec: GreyhoundCanvasSpec = { viewBoxX: -120, viewBoxY: -120, width: 240, height: 240, background: "#111318" }
): { readonly ok: true; readonly scene: SvgSceneDescriptor } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  if (!planResult || !planResult.ok) {
    return { ok: false, error: { code: "PLAN_NOT_OK", message: "Cannot render failed plan" } };
  }
  const host = createExhibitHost();
  const effectiveGrants = grants ?? host.grants;
  const outcome = run(planResult, host.manifest, effectiveGrants, host.executors);
  if (outcome.status !== "ok") {
    return {
      ok: false,
      error: {
        code: outcome.status.toUpperCase(),
        message: outcome.error ?? `Host execution failed (${outcome.status})`,
      },
    };
  }

  const elements: SvgSceneElement[] = [];
  for (const s of host.segments) {
    elements.push({
      type: "line",
      x1: s.x1,
      y1: s.y1,
      x2: s.x2,
      y2: s.y2,
      stroke: s.color,
      "stroke-width": s.width,
      "stroke-linecap": "round",
    });
  }
  for (const kf of host.keyframes) {
    elements.push({
      type: "circle",
      cx: kf.x,
      cy: kf.y,
      r: Math.max(1.5, Math.min(18, kf.scale * 3.5)),
      fill: kf.color,
      "fill-opacity": 0.72,
    });
  }

  const scene: SvgSceneDescriptor = {
    viewBoxX: canvasSpec.viewBoxX ?? -120,
    viewBoxY: canvasSpec.viewBoxY ?? -120,
    width: canvasSpec.width,
    height: canvasSpec.height,
    background: canvasSpec.background,
    elements,
  };

  const valid = validateSvgScene(scene);
  if (!valid.ok) {
    return { ok: false, error: valid.error };
  }
  return { ok: true, scene };
}

export function renderSceneToCanvas2D(
  ctx: Canvas2DContextLike,
  scene: SvgSceneDescriptor,
  pixelWidth: number,
  pixelHeight: number,
  dpr = 1
): { readonly ok: true } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  const valid = validateSvgScene(scene);
  if (!valid.ok) return valid;

  const clampedDpr = Math.min(Math.max(dpr, 1), 2);
  if (pixelWidth * pixelHeight * clampedDpr * clampedDpr > 2_000_000) {
    return { ok: false, error: { code: "CANVAS_PIXEL_LIMIT", message: "Canvas raster exceeds 2M pixel cap" } };
  }

  const vx = scene.viewBoxX ?? 0;
  const vy = scene.viewBoxY ?? 0;
  const scaleX = (pixelWidth * clampedDpr) / scene.width;
  const scaleY = (pixelHeight * clampedDpr) / scene.height;
  const scale = Math.min(scaleX, scaleY);
  const offsetX = (pixelWidth * clampedDpr - scene.width * scale) / 2 - vx * scale;
  const offsetY = (pixelHeight * clampedDpr - scene.height * scale) / 2 - vy * scale;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = scene.background;
  ctx.fillRect(0, 0, pixelWidth * clampedDpr, pixelHeight * clampedDpr);
  ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);

  for (const el of scene.elements) {
    if (el.type === "line" && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
      ctx.beginPath();
      ctx.strokeStyle = el.stroke ?? "#ffffff";
      ctx.lineWidth = el["stroke-width"] ?? 1;
      ctx.lineCap = el["stroke-linecap"] ?? "round";
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      ctx.stroke();
    } else if (el.type === "circle" && el.cx !== undefined && el.cy !== undefined && el.r !== undefined) {
      ctx.beginPath();
      ctx.globalAlpha = el["fill-opacity"] ?? 1;
      ctx.fillStyle = el.fill ?? "#ffffff";
      ctx.arc(el.cx, el.cy, el.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  return { ok: true };
}
