// Editable artwork and animation scene builders for GRAPHICS-003.
import { mkEl } from "../../../../dist/src/baby/graphics/element.js";
import { strokeResampledOutline } from "../../../../dist/src/baby/graphics/gesture.js";
import { samplePoissonDisc2D } from "../../../../dist/src/baby/maths/poisson.js";
import { springTrajectory } from "../../../../dist/src/baby/maths/spring.js";

export const PAPER = "#f3eddf", INK = "#182b3a", RUST = "#a9432d";
export const BLUE = "#244d68", OCHRE = "#d2a23a", MUTED = "#59645f";
export const W = 1200, H = 1500, SW = 800, SH = 1000;
export const scene = (elements, background = "none") => ({ kind: "scene", background, elements });
export const line = (x1,y1,x2,y2,stroke=INK,width=1,opacity=1) =>
  mkEl({ shape:"line", x1,y1,x2,y2, stroke, strokeWidth:width, fill:"none", opacity });
export const text = (x,y,content,size=18,fill=INK,opacity=1) =>
  mkEl({ shape:"text", x,y,content,size,fill,opacity });
export const circle = (x,y,r,fill,opacity=1,stroke="none",width=1) =>
  mkEl({ shape:"circle", cx:x,cy:y,r,fill,stroke,strokeWidth:width,opacity });
const identity = Object.freeze({ a:1,b:0,c:0,d:1,tx:0,ty:0 });
const layer = (name, elements) => ({ name, scene:scene(elements), opacity:1, matrix:identity });
const lerp = (a,b,t) => a + (b-a)*t;

function weatherField() {
  const sample = samplePoissonDisc2D({ width:W, height:H, minDistance:42, seed:803,
    maxPoints:340, maxAttempts:240000, toroidal:false });
  const elements = [];
  for (const p of sample.points) {
    if (p.y < 220 && p.x < 800) continue;
    if (p.y > 635 && p.y < 985) continue;
    if (p.y > 1370 && p.x < 900) continue;
    const wave = Math.abs(Math.sin(p.x * .017) * Math.cos(p.y * .013));
    const r = 1.2 + wave * 3.5;
    const color = (Math.floor(p.x / 90) + Math.floor(p.y / 110)) % 9 === 0 ? RUST : MUTED;
    elements.push(circle(p.x,p.y,r,color,.28 + wave * .5));
    if (Math.floor(p.x + p.y) % 17 === 0) {
      elements.push(line(p.x-5,p.y,p.x+5,p.y,color,.8,.65), line(p.x,p.y-5,p.x,p.y+5,color,.8,.65));
    }
  }
  return { elements, sample };
}

function pressureLayer() {
  const specs = [
    { pts:[[55,1240],[210,1090],[405,1100],[610,875],[835,640],[1125,455]],
      pressure:[.04,.35,.95,.72,.32,.04], width:92, color:RUST, count:72 },
    { pts:[[120,1370],[380,1260],[680,1305],[960,1130],[1150,900]],
      pressure:[.03,.5,.9,.34,.03], width:52, color:BLUE, count:64 },
    { pts:[[105,445],[330,365],[570,420],[800,325]],
      pressure:[.1,.8,.45,.06], width:24, color:OCHRE, count:48 },
  ];
  return specs.map((s) => mkEl({ shape:"polygon",
    points:strokeResampledOutline(s.pts.map(([x,y]) => ({x,y})), s.pressure, s.width, s.count, false),
    fill:s.color, stroke:"none", opacity:.82 }));
}

function melodyLayer(fold) {
  const elements = [mkEl({ shape:"rect", x:60,y:640,width:1080,height:330,fill:PAPER,stroke:"none",opacity:.92 })];
  for (let i=0;i<5;i++) elements.push(line(110,700+i*40,1090,700+i*40,MUTED,.8,.65));
  const extent = fold.extentBeats.n / fold.extentBeats.d;
  const points = fold.contour.map((p) => ({ x:140 + (p.beat.n/p.beat.d)/extent*920,
    y:780 - p.value*120 }));
  elements.push(mkEl({ shape:"polyline", points, fill:"none", stroke:INK, strokeWidth:4, opacity:.95 }));
  points.forEach((p,i) => elements.push(circle(p.x,p.y,i===4?11:7,i===4?RUST:PAPER,1,RUST,3)));
  for (const e of fold.events) {
    const x = 140 + (e.beat.n/e.beat.d)/extent*920;
    elements.push(line(x,920,x,920-e.velocity01*32,RUST,2,.75));
  }
  elements.push(text(110,950,"MELODY / EIGHT EVENTS",14,MUTED), text(1090,950,"A",18,RUST));
  return elements;
}

function annotation() {
  return [
    text(70,98,"A GRAMMAR OF WEATHER",52,INK), text(72,142,"pressure, interval and blue-noise - after a melody in eight notes",19,MUTED),
    text(1050,98,"08",30,RUST), line(70,172,1130,172,INK,1,.7),
    line(70,1405,1130,1405,INK,1,.7), text(70,1445,"BABY GRAPHICS / PROGRAMMABLE STUDY 003",16,INK),
    text(70,1472,"editable SVG - deterministic seed 803 - silent",14,MUTED),
    text(1010,1445,"PLATE VIII",16,RUST),
  ];
}

export function buildArtwork(fold) {
  const field = weatherField();
  const layers = [layer("blue-noise-field",field.elements), layer("pressure-fronts",pressureLayer()),
    layer("melodic-staff",melodyLayer(fold)), layer("registration",annotation())];
  const elements = layers.flatMap((l) => l.scene.elements);
  return { width:W, height:H, background:PAPER, seed:803, poisson:{
    accepted:field.sample.accepted, attempts:field.sample.attempts, exhausted:field.sample.exhausted },
    sourceFold:{ contract:fold.sourceContract, digest:fold.sourceDigest, profileId:fold.profileId },
    layers, flat:scene(elements,PAPER),
    details:{ field:scene(field.elements,PAPER), pressure:scene(layers[1].scene.elements,PAPER),
      melody:scene(layers[2].scene.elements,PAPER) } };
}

export function buildSpringStudy() {
  const opts = { from:0,to:1,velocity0:0,smoothTime:.45,dt:1/12,steps:23 };
  const a = springTrajectory({ ...opts, response:1 });
  const b = springTrajectory({ ...opts, smoothTime:.58, response:1.7 });
  const dots = samplePoissonDisc2D({ width:700,height:820,minDistance:115,seed:912,
    maxPoints:36,maxAttempts:40000,toroidal:false }).points;
  const frames = [];
  for (let i=0;i<=23;i++) {
    const elements = [mkEl({ shape:"rect",x:35,y:35,width:730,height:930,fill:"none",stroke:MUTED,strokeWidth:1,opacity:.55 }),
      text(60,90,"SOFT MACHINES / SPRING STUDY",20,INK), text(690,90,String(i+1).padStart(2,"0"),16,RUST)];
    for (const p of dots) elements.push(circle(p.x+50,p.y+110,2.1,MUTED,.35));
    const pa = { x:lerp(135,665,a.xs[i]), y:lerp(760,235,a.xs[i]) };
    const pb = { x:lerp(665,150,b.xs[i]), y:lerp(790,280,b.xs[i]) };
    const trailA = [], trailB = [];
    for (let j=0;j<=i;j++) {
      trailA.push({ x:lerp(135,665,a.xs[j]), y:lerp(760,235,a.xs[j]) });
      trailB.push({ x:lerp(665,150,b.xs[j]), y:lerp(790,280,b.xs[j]) });
    }
    elements.push(mkEl({shape:"polyline",points:trailA,fill:"none",stroke:BLUE,strokeWidth:3,opacity:.65}),
      mkEl({shape:"polyline",points:trailB,fill:"none",stroke:RUST,strokeWidth:2,opacity:.55}),
      circle(pa.x,pa.y,46,PAPER,1,BLUE,5), circle(pb.x,pb.y,18,RUST,1));
    elements.push(text(60,950,"critically damped - response 1.00 / 1.70 - 12 fps",14,MUTED));
    frames.push(scene(elements));
  }
  return { width:SW,height:SH,fps:12,frames, a,b };
}

export const titleScene = (main,sub) => scene([
  mkEl({shape:"rect",x:65,y:65,width:1070,height:1370,fill:"none",stroke:INK,strokeWidth:2,opacity:.7}),
  text(110,650,main,58,INK), text(112,705,sub,22,MUTED),
  line(110,750,510,750,RUST,6,1), text(110,1320,"BABY GRAPHICS / 003",18,RUST)],PAPER);
