import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

// Run from the repository root. Inkscape is optional for raster proofs.
const out = resolve(process.argv[2] || "dist/proofs");
mkdirSync(out,{recursive:true});
const bundle=await build({entryPoints:["exhibit/print.ts"],bundle:true,platform:"node",format:"esm",write:false});
const {proof}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].contents).toString("base64"));
function save(name,svg,width){
  const path=resolve(out,name);
  writeFileSync(path+".svg",svg);
  if(process.argv.includes("--png")) execFileSync("inkscape",[path+".svg","-w",String(width),"-o",path+".png"],{windowsHide:true});
}
const pigment=process.argv.includes("--pigment");
const optics=process.argv.includes("--optics");
const prints=optics?[
  ["phase","Phase Portrait","INTERFERENCE  /  TWO INKS"],
  ["vortex","The Vanishing Floor","DISTORTION  /  PRISM"],
  ["fern","Sun Paper","CONTACT  /  CYANOTYPE"],
  ["echo","A Place Remembered","MASK  /  DOUBLE EXPOSURE"]
]:pigment?[
  ["filament","A City of Light","GRAPHITE  /  PAPER TOOTH"],
  ["watch","Last Watch","CHARCOAL  /  BROKEN STROKES"],
  ["poppies","Field Notes","WATERCOLOUR  /  GLAZE"],
  ["medusa","Drift","PIGMENT  /  DIFFUSION"]
]:[
  ["carrier","The Last Carrier","RISOGRAPH  /  TWO DRUMS"],
  ["receiver","The Listening Hill","ENGRAVING  /  NIGHT SKY"],
  ["sounding","Sounding","WOODCUT  /  TWO BLOCKS"],
  ["loop","Closed Circuit","SCREEN  /  HALFTONE"]
];
const sheet=['<svg xmlns="http://www.w3.org/2000/svg" width="2070" height="1660" viewBox="0 0 2070 1660">',
  '<rect width="2070" height="1660" fill="#faf6ec"/>',
  '<text x="56" y="93" font-family="Georgia,serif" font-weight="bold" font-size="76">Toolglass</text>',
  '<text x="2010" y="85" text-anchor="end" font-family="monospace" letter-spacing="4" font-size="27">SIMON   /   PRINT ROOM    +    SERIES '+(optics?"03":pigment?"02":"01")+'</text>',
  '<path d="M60 122H2010" stroke="#181715" stroke-width="3"/>'];
for(const [i,[slug,title,technique]] of prints.entries()){
  const src=readFileSync("examples/print/"+slug+".simon","utf8");
  const t=performance.now(), result=proof(src);
  if(!result.print)throw Error(JSON.stringify(result));
  const {svg,count}=result.print;
  console.log(title,count,Math.round(performance.now()-t)+" ms");
  writeFileSync(resolve(out,slug+".simon"),src);
  save(slug,svg,2880);
  const x=60+i%2*990,y=154+Math.floor(i/2)*750;
  sheet.push('<defs><clipPath id="panel'+i+'"><rect width="960" height="660"/></clipPath></defs>',
    '<g transform="translate('+x+' '+y+')" clip-path="url(#panel'+i+')">',
    svg.slice(svg.indexOf(">",svg.indexOf("<svg"))+1,svg.lastIndexOf("</svg>"))
      .replaceAll("aperture-",slug+"-aperture-").replace('width="100%" height="100%"','width="960" height="660"'),'</g>',
    '<text x="'+x+'" y="'+(y+47+660)+'" font-family="Georgia,serif" font-size="36">'+title+'</text>',
    '<text x="'+(x+960)+'" y="'+(y+45+660)+'" text-anchor="end" font-family="monospace" font-size="21" letter-spacing="2">'+technique+'</text>');
}
save(optics?"Toolglass-Optics":pigment?"Toolglass-Pigment":"Toolglass-Print-Room",sheet.join("\n")+"</svg>",2070);
