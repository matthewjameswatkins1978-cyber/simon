import {csv,versions} from "./publication-meta.js";
import {prepareProof} from "../exhibit/print.js";
import {esc,wrapSvg} from "./baby/graphics/svg.js";
import {sha256Hex} from "./core/hash.js";
import {player} from "./figure-player.js";
import type {Controls} from "./edition.js";

import {describeFigure,figureInfo} from "./figure-spec.js";
export {describeFigure,figureInfo};
type Spec=ReturnType<typeof describeFigure>;

export function composeFigure(source:string,parameters:Controls={},event="render"){
  const spec=describeFigure(source);
  const initialValues:Controls=Object.fromEntries(spec.controls.map(a=>[a.name,a.start]));
  for(const [name,v] of Object.entries(parameters)){
    const axis=spec.controls.find(a=>a.name===name);
    if(axis&&!axis.values.includes(v))throw Error("Unknown initial value for "+name);
    initialValues[name]=v;
  }
  let grid=[initialValues];
  for(const a of spec.controls)grid=grid.flatMap(row=>a.values.map(v=>({...row,[a.name]:v})));
  const initial=grid.findIndex(row=>spec.controls.every(a=>row[a.name]===initialValues[a.name]));
  const ids=new Map<string,number>();
  let width=0,height=0,bytes=0,poster="";
  let imports:string[]=[];
  const render=prepareProof(source,event);
  const states=grid.map((row,i)=>{
    const layers:string[]=[];
    try{
      const r=render(row,layers);
      if(!r.print)throw Object.assign(Error("Invalid programme"),{diagnostics:r.diagnostics??[r.error]});
      for(const key of Object.keys(spec.readouts??{}))
        if(!Object.hasOwn(r.readouts!,key))throw Error("Unknown readout "+key);
      if(i===0){width=r.print.width;height=r.print.height;imports=r.imports!;}
      if(width!==r.print.width||height!==r.print.height)throw Error("Paper size must stay constant");
      if(i===initial)poster=r.print.svg;
      bytes+=Buffer.byteLength(r.print.svg);
      if(bytes>12000000)throw Error("Samples exceed 12 MB");
      if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(r.print.svg))throw Error("Invalid XML control character");
      const parts=layers.map(layer=>{
        if(!ids.has(layer))ids.set(layer,ids.size);
        return ids.get(layer)!;
      });
      return {parameters:r.parameters!,readouts:r.readouts!,parts};
    }catch(e){
      throw Object.assign(Error("State "+JSON.stringify(row)+": "+String(e)),{diagnostics:(e as {diagnostics?:unknown}).diagnostics});
    }
  });
  const open=wrapSvg(width,height,[]).split("\n")[0]!;
  const data=JSON.stringify({spec,initial,states,imports,open,layers:[...ids.keys()]}).replaceAll("<","\\u003c");
  const files:Record<string,string>={
    "source.simon":source,"parameters.json":JSON.stringify(states[initial]!.parameters,null,2)+"\n",
    "artwork.svg":poster,"figure.html":page(spec,data,width,height),
    "embed.js":embedScript,"embed.html":'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style>'+embedTag,
    "states.csv":csv(states.map(({parameters,readouts})=>Object.fromEntries([
      ...Object.entries(parameters).map(([key,v])=>["parameter."+key,v]),
      ...Object.entries(readouts).map(([key,v])=>["readout."+key,v])
    ]))),
    "states.json":JSON.stringify({spec,imports,initial,states:states.map(({parameters,readouts})=>({parameters,readouts}))},null,2)+"\n"
  };
  const sha256=Object.fromEntries(Object.entries(files).map(([name,body])=>[name,sha256Hex(body)]));
  files["receipt.json"]=JSON.stringify({format:figureInfo.format,...versions(source),event,width,height,states:states.length,imports,sha256},null,2)+"\n";
  return files;
}
export const embedTag='<iframe sandbox="allow-scripts" src="figure.html" title="Interactive figure" style="display:block;width:100%;border:0" height="740"></iframe><script src="embed.js"></script>';
const embedScript=String.raw`(()=>{
  const frame=document.currentScript.previousElementSibling;
  if(!(frame instanceof HTMLIFrameElement))return;
  function receive(e){
    if(!frame.isConnected){window.removeEventListener("message",receive);return}
    if(e.source!==frame.contentWindow||e.data?.type!=="simon.figure.resize/1")return;
    const h=e.data.height;
    if(Number.isInteger(h)&&h>0&&h<=16384)frame.style.height=h+"px";
  }
  window.addEventListener("message",receive);
  const measure=()=>frame.contentWindow?.postMessage("simon.figure.measure/1","*");
  frame.addEventListener("load",measure);
  measure();
})();`;
function page(s:Spec,data:string,w:number,h:number){
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(s.title)}</title>
<style>
*{box-sizing:border-box;min-width:0}body{overflow-wrap:anywhere}header{flex-wrap:wrap}body{margin:auto;max-width:1100px;background:#faf8f0;color:#162d31;font:16px/1.45 system-ui;padding:clamp(14px,3vw,40px)}
header,nav{display:flex;align-items:center;gap:8px}header{justify-content:space-between;border-block:1px solid;padding:9px 0;font-size:12px;letter-spacing:.15em}
h1{font:normal clamp(32px,5vw,58px)/1.02 Georgia;margin:24px 0 10px;letter-spacing:-.04em}
p{margin:0 0 20px;max-width:65ch}main{display:grid;grid-template-columns:2.3fr 1fr;gap:26px;align-items:center}
img{width:100%;height:auto;display:block}nav{margin:12px 0;flex-wrap:wrap}
button{border:1px solid #758983;background:none;border-radius:4px;padding:8px 13px;cursor:pointer;color:inherit;font:inherit}
button:hover{background:#e5e6dc}#play{background:#163e42;color:white;min-width:80px}
label{display:block;margin-bottom:18px;font-weight:600}input{display:block;width:100%;margin:10px 0;accent-color:#b64125}
output,dd{float:right;font-variant-numeric:tabular-nums;color:#aa361d}
dl{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,auto);gap:7px;font-size:14px;border-top:1px solid #9ca99c;padding:14px 0}
dd{margin:0;text-align:right;font-weight:bold}aside p{font:18px/1.45 Georgia;color:#334947}
@media(max-width:760px){main{display:block}aside{margin-top:14px}button{padding:7px 12px}
h1{margin:12px 0 6px;font-size:clamp(24px,6vw,32px)}p{margin-bottom:10px}
aside p{font-size:16px;margin-bottom:0}label{margin-bottom:10px}dl{margin:10px 0;padding:8px 0}
#controls{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr))}
nav{margin:8px 0}input{margin:6px 0}header{font-size:10px;padding:6px 0}}
@media(max-width:380px){body{padding:10px}button{padding:6px 9px}nav{gap:5px}#play{min-width:62px}}
</style>
<header><b>SIMON &nbsp; / &nbsp; FIELD NOTES</b><span id="pos"></span></header>
<h1>${esc(s.title)}</h1><p>${esc(s.question)}</p>
<main><section><img id="drawing" width="${w}" height="${h}" alt="${esc(s.alt)}">
<nav><button id="play">Play</button><button id="prev" aria-label="Previous step">&#8592;</button>
<button id="next" aria-label="Next step">&#8594;</button><button id="reset">Reset</button></nav></section>
<aside><div id="controls"></div><dl id="results"></dl><p>${esc(s.caption)}</p></aside></main>
<script type="application/json" id="edition">${data}</script><script type="module">${player}</script></html>`;
}
