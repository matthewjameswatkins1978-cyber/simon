/* Test helper: names of every baby.graphics pure function, taken directly
 * from the library so the reference-doc regression never drifts from the
 * real contract table. Imported like the other tests (compiled via tsc,
 * resolving to dist/src at run time). */
import { BABY_GRAPHICS_LIBRARY } from "../src/baby/graphics/index.js";

export function sampleGraphicsNames(): string[] {
  return BABY_GRAPHICS_LIBRARY.functions.map((fn) => fn.name);
}
