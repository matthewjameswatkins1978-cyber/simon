/* GRAPHICS-003: deterministic editable artwork, spring study and silent showreel. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importSoundAnimationFold } from "../../../dist/src/baby/graphics/music.js";
import { COMPOSITION_FUNCTIONS } from "../../../dist/src/baby/graphics/composition.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";
import { PAPER, RUST, W, H, SW, SH, buildArtwork, buildSpringStudy, titleScene, text } from "./lib/programmable-art-scenes.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const collection = path.join(here, "out", "collection");
const studies = path.join(here, "out", "studies");
fs.mkdirSync(collection, { recursive: true });
fs.mkdirSync(studies, { recursive: true });
const call = (fns, name, args) => {
  const fn = fns.find((f) => f.name === name);
  if (!fn) throw new Error(`missing ${name}`);
  return fn.impl(args, {});
};
const write = (file, data) => { fs.writeFileSync(file, data); console.log("wrote", path.relative(here, file)); };
const json = (value) => JSON.stringify(value, null, 2) + "\n";

const fold = importSoundAnimationFold(JSON.parse(fs.readFileSync(path.join(here, "data/sound-animation-fold-v1.json"), "utf8")));
const art = buildArtwork(fold);
const artSvg = call(COMPOSITION_FUNCTIONS, "gfx.svg_composite", [W, H, PAPER, art.layers]);
const artRecord = { contract:"baby.graphics.editable_artwork.v1", id:"grammar-of-weather", title:"A Grammar of Weather",
  width:W, height:H, background:PAPER, seed:art.seed, sourceFold:art.sourceFold,
  poisson:art.poisson, layers:art.layers, silent:true };
write(path.join(collection, "grammar-of-weather.svg"), artSvg);
write(path.join(collection, "grammar-of-weather.json"), json(artRecord));
const artEyes = call(EYES_FUNCTIONS, "gfx.analyse_scene", [art.flat, "grammar-of-weather"]);
write(path.join(collection, "grammar-of-weather-analysis.json"), json(artEyes));

const study = buildSpringStudy();
const studySvg = call(COMPOSITION_FUNCTIONS, "gfx.svg_showreel", [study.frames, SW, SH, study.fps, PAPER, true]);
const contact = call(COMPOSITION_FUNCTIONS, "gfx.svg_contact_sheet", [study.frames, SW, SH, 240, 300, 6, 12, "#d8d0bf"]);
for (const i of [0,12,23]) write(path.join(studies, `spring-frame-${String(i).padStart(2,"0")}.svg`), call(COMPOSITION_FUNCTIONS, "gfx.svg_showreel", [[study.frames[i]], SW, SH, 1, PAPER, true]));
write(path.join(studies, "spring-study.svg"), studySvg);
write(path.join(studies, "spring-study-contact-sheet.svg"), contact);
write(path.join(studies, "spring-study.json"), json({ contract:"baby.graphics.animation_study.v1",
  id:"soft-machines", title:"Soft Machines / Spring Study", width:SW, height:SH, fps:study.fps, loop:true,
  durationFrames:study.frames.length, seed:912, method:study.a.method, precision:study.a.precision,
  response:[1,1.7], frames:study.frames }));
const frameEyes = [0,6,12,18,23].map((i) => call(EYES_FUNCTIONS, "gfx.analyse_scene", [study.frames[i], `soft-machines-${i}`]));
write(path.join(studies, "spring-study-analysis.json"), json(frameEyes));

const showScenes = [
  titleScene("A GRAMMAR OF WEATHER", "eight notes / pressure / a field of intervals"),
  art.flat,
  { ...art.details.pressure, elements:[...art.details.pressure.elements, text(70,120,"II / PRESSURE FRONTS",32,RUST)] },
  { ...art.details.field, elements:[...art.details.field.elements, text(70,120,"I / BLUE-NOISE FIELD",32,"#182b3a")] },
  { ...art.details.melody, elements:[...art.details.melody.elements, text(70,120,"III / MELODIC STAFF",32,"#182b3a")] },
  study.frames[0], study.frames[12], study.frames[23],
  titleScene("SOFT MACHINES", "a silent study in critically damped motion"),
];
const showreel = call(COMPOSITION_FUNCTIONS, "gfx.svg_showreel", [showScenes, W, H, 1, PAPER, false]);
write(path.join(studies, "showreel.svg"), showreel);
write(path.join(studies, "showreel.json"), json({ contract:"baby.graphics.silent_showreel.v1",
  id:"graphics-003-showreel", title:"Graphics 003 / Silent Showreel", width:W, height:H,
  fps:1, loop:false, terminal:"freeze", silent:true, frames:showScenes }));
console.log(JSON.stringify({ artworkElements:art.flat.elements.length, studyFrames:study.frames.length,
  showreelFrames:showScenes.length, artSvgChars:artSvg.length, studySvgChars:studySvg.length,
  showreelSvgChars:showreel.length, poisson:art.poisson, springSettled:study.a.settledStep }, null, 2));