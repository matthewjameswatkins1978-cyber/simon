import {versions} from "./publication-meta.js";
import {prepareProof} from "../exhibit/print.js";
import {sha256Hex as hash} from "./core/hash.js";
import {wrapSvg} from "./baby/graphics/svg.js";

const size=(s:string)=>new TextEncoder().encode(s).length;
export type Controls=Record<string,number>;
type Options={event?:string;parameters:Controls,frames:number,stepMs:number};

const json=(obj:unknown)=>JSON.stringify(obj,null,2)+"\n";

export function printFrame(source:string,parameters:Controls,parts:string[],event="render"){
  const r=prepareProof(source,event)(parameters,parts);
  if(!r.print)throw Object.assign(Error("Invalid print programme"),{diagnostics:r.diagnostics??[r.error]});
  return {width:r.print.width,height:r.print.height,svg:r.print.svg,parameters:r.parameters!};
}

// Reuse identical layers. Only generated clip identifiers need namespacing.
// CSS steps select exactly one precomputed frame; no script or interpreter.
function replay(frames:string[][],step:number,width:number,height:number){
  const ids=new Map<string,number>(),defs:string[]=[],groups:string[]=[],css:string[]=[];
  const percent=(i:number)=>(i*100/frames.length).toFixed(8)+"%";
  frames.forEach((parts,i)=>{
    const uses=parts.map(part=>{
      let id=ids.get(part);
      if(id===undefined){
        id=ids.size;
        ids.set(part,id);
        const body=part.replace(/(<clipPath id="|clip-path="url\(#)aperture-/g,"$1clip"+id+"-");
        defs.push('<g id="part'+id+'">'+body+'</g>');
      }
      return '<use href="#part'+id+'"/>';
    });
    groups.push('<g class="frame'+i+'" opacity="'+(i===0?1:0)+'">'+uses.join("")+'</g>');
    const start=i===0?"":"0%{opacity:0}";
    css.push("@keyframes show"+i+"{"+start+percent(i)+"{opacity:1}"+percent(i+1)+"{opacity:0}}",
      ".frame"+i+"{animation:show"+i+" "+step*frames.length+"ms steps(1,end) infinite}");
  });
  return wrapSvg(width,height,["<defs>",...defs,"</defs>",
    "<style>@media (prefers-reduced-motion:no-preference){"+css.join("")+"}</style>",...groups],12000000);
}

export function edition(source:string,{parameters,frames,stepMs,event="render"}:Options,still=printFrame){
  if(!Number.isInteger(frames)||frames<1||frames>120||!Number.isInteger(stepMs)||stepMs<16||stepMs>60000)
    throw Error("Use 1..120 frames and 16..60000 milliseconds per frame.");
  if(size(source)>65536)throw Error("Source exceeds 64 KiB.");
  if(frames>1&&!/^\s*\/\/\s*@print\b/.test(source))throw Error("Bake a // @print programme with a time_ms control.");
  const parts:string[][]=[[]];
  const first=still(source,parameters,parts[0]!,event);
  const files:Record<string,string>={"source.simon":source,"parameters.json":json(first.parameters),"artwork.svg":first.svg};
  if(frames>1&&!Object.hasOwn(first.parameters,"time_ms"))throw Error("Declare time_ms:num on the render event to bake frames.");
  let bytes=size(first.svg);
  for(let i=1;i<frames;i++){
    const layer:string[]=[];
    const next=still(source,{...first.parameters,time_ms:(first.parameters.time_ms??0)+stepMs*i},layer,event);
    if(next.width!==first.width||next.height!==first.height)throw Error("Keep paper size constant while baking.");
    bytes+=size(next.svg);
    if(bytes>12000000)throw Error("Bake exceeds 12 MB. Use fewer frames or simpler layers.");
    parts.push(layer);
  }
  if(frames>1)files["replay.svg"]=replay(parts,stepMs,first.width,first.height);
  for(const content of Object.values(files))if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(content))throw Error("Invalid XML control character.");
  files["proof.html"]=sheet(files);
  const sha256=Object.fromEntries(Object.entries(files).map(([k,s])=>[k,hash(s)]));
  files["receipt.json"]=json({format:"simon.render/1",...versions(source),event,width:first.width,height:first.height,frames,stepMs,sha256});
  return files;
}

// Only fixed filenames enter HTML. SVG is isolated in image elements.
function sheet(files:Record<string,string>){
  const picture=files["replay.svg"]?"replay.svg":"artwork.svg";
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SIMON / Edition proof</title><style>
body{margin:4vh auto;padding:0 5vw;max-width:1040px;background:#f6f3ea;color:#182e32;font:16px system-ui}
header,footer{display:flex;align-items:center;gap:1em;flex-wrap:wrap;border-block:1px solid;padding:1em 0}
small{letter-spacing:.15em}header small{margin-left:auto}
main{display:grid;grid-template-columns:2fr 1fr;gap:6vw;align-items:center;margin:5vh 0}
img{display:block;max-width:100%;max-height:66vh;object-fit:contain}aside img{margin:18px 0 30px}
h1{font:normal 2em Georgia}a{color:inherit;text-underline-offset:4px}
@media(max-width:640px){main{display:block}aside{margin-top:24px}}
</style><header><b>SIMON</b> / Edition proof <small>01 &nbsp; FULL &middot; COLUMN &middot; INLINE</small></header>
<main><img width="640" alt="Edition preview" src="${picture}">
<aside><h1>On the page</h1><small>COLUMN</small><img width="160" alt="Column proof" src="${picture}">
<small>INLINE</small><img width="48" alt="Inline proof" src="${picture}"></aside></main>
<footer>Save ${[...Object.keys(files),"receipt.json"].map(name=>'<a download="'+name+'" href="'+name+'">'+name+'</a>').join(" ")}</footer>
<p>Copy this into the page alongside the SVG and describe the image in the alt text.</p>
<code>&lt;img src="${picture}" width="160" alt=""&gt;</code></html>`;
}
