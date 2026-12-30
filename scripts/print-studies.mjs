// Run after npm run build. SVG generation uses the compiled authoring host.
import { proof } from "../dist/exhibit/print.js";
import { studies } from "../dist/exhibit/print-studies.js";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const out=resolve(process.argv[2] || "dist/studies");
mkdirSync(out,{recursive:true});
const panels=[
  '<svg xmlns="http://www.w3.org/2000/svg" width="1020" height="1600" viewBox="0 0 1020 1600">',
  '<rect width="1020" height="1600" fill="#faf7ef"/>',
  '<text x="36" y="61" font-family="Georgia,serif" font-size="44" font-weight="bold">Toolglass</text>',
  '<text x="984" y="56" font-family="monospace" font-size="16" letter-spacing="2" text-anchor="end">SIMON   /   INK &amp; PRESS   /   STUDIES 01–18</text>',
  '<path d="M36 78H984" stroke="#211930" stroke-width="2"/>'
];
const items=[...studies.filter(s=>!s.id.startsWith("pigment_")&&!s.id.startsWith("optics_")),{id:"moth",name:"Nocturne",source:readFileSync("examples/print/moth.simon","utf8")}];
for(const [i,{id,name,source}] of items.entries()){
  const p=proof(source);
  if(!p.print)throw Error(JSON.stringify(p));
  const {svg,width,height,count}=p.print;
  console.log(name,count);
  writeFileSync(resolve(out,id+".svg"),svg);
  writeFileSync(resolve(out,id+".simon"),source);
  const x=36+324*(i%3),y=98+Math.floor(i/3)*248;
  const content=svg.slice(svg.indexOf(">",svg.indexOf("<svg"))+1,svg.lastIndexOf("</svg>"))
    .replace('width="100%" height="100%"','width="'+width+'" height="'+height+'"');
  panels.push('<defs><clipPath id="c'+i+'"><rect width="300" height="200"/></clipPath></defs>',
    '<g transform="translate('+x+' '+y+')" clip-path="url(#c'+i+')">',
    '<g transform="scale('+300/width+')">'+content+'</g></g>',
    '<text x="'+x+'" y="'+(y+22+200)+'" font-family="monospace" font-size="14">'+String(i+1).padStart(2,"0")+' / '+name+'</text>');
}
writeFileSync(resolve(out,"Ink-and-Press.svg"),panels.join("\n")+"</svg>");
