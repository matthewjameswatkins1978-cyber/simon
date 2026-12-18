/**
 * Simon Baby Connect — closed scene wire type.
 *
 * Mirrors the real `TYPE_SCENE` / `TYPE_SCENE_EL` declared by
 * origin/baby/graphics-001 @ 7fc76f4c6044ebebbf96a8e1bae0173ec7ba836c
 * (src/baby/graphics/element.ts), which is structurally identical to the
 * internal std.scene record in src/stdlib/scene.ts. Declared here because the
 * shared wire-shape delta (Antigravity) owns the final cross-framework scene
 * representation; this is the parity-checked provisional shape.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { TYPE_NUM, TYPE_TEXT, typeList, typeRecord, type SimonType } from "../../core/types.js";

export const TYPE_CONNECT_SCENE_ELEMENT: SimonType = typeRecord({
  shape: TYPE_TEXT,
  x: TYPE_NUM,
  y: TYPE_NUM,
  x1: TYPE_NUM,
  y1: TYPE_NUM,
  x2: TYPE_NUM,
  y2: TYPE_NUM,
  cx: TYPE_NUM,
  cy: TYPE_NUM,
  r: TYPE_NUM,
  width: TYPE_NUM,
  height: TYPE_NUM,
  strokeWidth: TYPE_NUM,
  size: TYPE_NUM,
  opacity: TYPE_NUM,
  fill: TYPE_TEXT,
  stroke: TYPE_TEXT,
  content: TYPE_TEXT,
  transform: TYPE_TEXT,
  points: typeList(typeRecord({ x: TYPE_NUM, y: TYPE_NUM })),
});

export const TYPE_CONNECT_SCENE: SimonType = typeRecord({
  kind: TYPE_TEXT,
  background: TYPE_TEXT,
  elements: typeList(TYPE_CONNECT_SCENE_ELEMENT),
});
