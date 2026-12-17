export { STD_GFX } from "./gfx.js";
export { STD_MATH } from "./math.js";
export { STD_MUSIC } from "./music.js";
export { STD_PATTERN } from "./pattern.js";
export { STD_RAND } from "./rand.js";
export { STD_SCENE } from "./scene.js";
export { STD_TEXT } from "./text.js";
export { STD_TIME } from "./time.js";

import { STD_GFX } from "./gfx.js";
import { STD_MATH } from "./math.js";
import { STD_MUSIC } from "./music.js";
import { STD_PATTERN } from "./pattern.js";
import { STD_RAND } from "./rand.js";
import { STD_SCENE } from "./scene.js";
import { STD_TEXT } from "./text.js";
import { STD_TIME } from "./time.js";

export const ALL_STD_LIBRARIES = [
  STD_TEXT,
  STD_MATH,
  STD_TIME,
  STD_RAND,
  STD_GFX,
  STD_MUSIC,
  STD_PATTERN,
  STD_SCENE,
] as const;
