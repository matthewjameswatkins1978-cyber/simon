import {prepareProof,offlineLimits} from "../exhibit/print.js";
import {createMemoryModuleResolver,type ModuleResolver} from "./core/index.js";
import {sha256Hex} from "./core/hash.js";
import {versions} from "./publication-meta.js";
import {compilerBuild} from "./compiler-build.js";
import {printInfo,nearest} from "./print-discovery.js";
import {measureLayer,union} from "./print-geometry.js";
import {esc} from "./baby/graphics/svg.js";
import type {Controls} from "./edition.js";

export interface PlateSettings {
  heavy?:boolean;
  viewBox?:number[];
  svgSize?:number[];
  preview?:keyof typeof printInfo.proofs;
  layer?:string;
  moduleResolver?:ModuleResolver;
}
const json=(v:unknown)=>JSON.stringify(v,null,2)+"\n";
type Layer=ReturnType<typeof measureLayer>;
export function plate(source:string,event:string,parameters:Controls,settings:PlateSettings){
  if(Buffer.byteLength(source)>65536)throw Error("Source exceeds 64 KiB");
  const {heavy=false,preview,layer,moduleResolver}=settings;
  if(preview!==undefined&&!Object.hasOwn(printInfo.proofs,preview))throw Error("Use cover, column or phone");
  if(layer!==undefined&&!preview)throw Error("Use --preview with --layer");
  const modules=new Map<string,{moduleId:string;source:string;version:string;digest:string}>();
  const resolver:ModuleResolver|undefined=moduleResolver&&{resolve(id){
    if(modules.has(id))return modules.get(id);
    const mod=moduleResolver.resolve(id);
    if(!mod||mod.error)return mod;
    const digest="sha256:"+sha256Hex(mod.source);
    const entry={moduleId:id,source:mod.source,digest,version:mod.version??digest};
    modules.set(id,entry);
    return {...mod,version:entry.version};
  }};
  const layers:Layer[]=[],parts:string[]=[];
  const calls=new Map<string,{fuel:number;allocations:number;calls:number}>();
  const stack:string[]=[];
  const policy=heavy?printInfo.heavy:printInfo.normal;
  let lastLayer="",lastOperation="";
  let metrics:unknown;
  const render=prepareProof(source,event,{
    offline:true,heavy,moduleResolver:resolver,
    hook:{
      beforeCall(sig){stack.push((sig.moduleId?sig.moduleId+".":"")+sig.name);return null},
      afterCall(_sig,_args,_summary,_limits,_value,delta){
        const key=stack.pop()!;
        const cost=calls.get(key)??{fuel:0,allocations:0,calls:0};
        cost.fuel+=delta.fuelUsed;cost.allocations+=delta.allocationsUsed;cost.calls++;
        calls.set(key,cost);
      }
    },
    begin(name,cost){lastLayer=name;metrics=cost;},
    observe(name,scene,mask,part){
      layers.push(measureLayer(name,scene,mask,part));
    }
  });
  const usage=()=>({mode:heavy?"heavy":"normal",limits:{...policy,payloadBytes:heavy?offlineLimits.maxActionPayloadBytes:2000000},
    layers,functionsInclusive:Object.fromEntries([...calls].sort((a,b)=>b[1].fuel-a[1].fuel).slice(0,16))});
  let r:ReturnType<typeof render>;
  try{r=render(parameters,parts);}
  catch(e){throw Object.assign(Error((lastLayer?"At layer "+lastLayer+": ":"")+String(e)),{budget:{...usage(),metrics,layer:lastLayer}});}
  if(!r.print){
    const diagnostics=(r.diagnostics??[r.error!]).map(d=>{
      const name=/Unknown (?:capability|function|name) '([^']+)'/i.exec(d.message)?.[1];
      const span=d.span;
      if(span){
        const origin=modules.get(stack.at(-1)?.split(".").slice(0,-1).join(".")??"")?.source??source;
        lastOperation=origin.slice(span.start,Math.min(span.end,span.start+100));
      }
      return name?{...d,suggestions:nearest(name).map(n=>"Try "+n)}:d;
    });
    throw Object.assign(Error(diagnostics[0]?.message??"Invalid print programme"),{
      diagnostics,budget:{...usage(),...r.metrics,operation:stack.at(-1)??(lastOperation||event)}});
  }
  const {width,height,count}=r.print;
  if(layer!==undefined&&!layers.some(l=>l.name===layer))throw Error("Unknown layer "+layer+". Available: "+layers.map(l=>l.name).join(", "));
  const box=settings.viewBox??[0,0,width,height];
  if(box.length!==4||!box.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000)||box[2]!<=0||box[3]!<=0)
    throw Error("Expected a finite viewBox x,y,width,height with positive dimensions");
  const size=settings.svgSize??[width,height];
  if(size.length!==2||!size.every(n=>Number.isInteger(n)&&n>=1&&n<=16384))throw Error("SVG dimensions must be integers in 1..16384");
  const [w,h]=preview?[printInfo.proofs[preview],Math.max(1,Math.round(printInfo.proofs[preview]*box[3]!/box[2]!))]:size;
  if(!h||h>16384)throw Error("Preview height exceeds 16384");
  const start='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+box.join(" ")+'">\n';
  const paper=box.join(" ")!==[0,0,width,height].join(" ")?parts[0]!.replace('<rect width="100%" height="100%"','<rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'"'):parts[0]!;
  const make=(selected?:string)=>start+paper+"\n"+parts.slice(1).filter((_,i)=>selected===undefined||layers[i]!.name===selected).join("\n")+"\n</svg>\n";
  const svg=make(layer);
  if(svg.length>policy.svgChars)throw Error("SVG exceeds "+policy.svgChars+" characters");
  const bounds=layers.reduce<Layer["bounds"]>((b,l)=>union(b,l.bounds),null);
  const budget={...usage(),...r.metrics,marks:count,points:layers.reduce((sum,l)=>sum+l.points,0),
    svgBytes:Buffer.byteLength(svg),svgChars:svg.length,bounds,
    boundsMethod:"Transformed element boxes including half stroke, before clipping. Text extents estimated."};
  const image=preview?"preview.svg":"artwork.svg";
  const files:Record<string,string>={"source.simon":source,"parameters.json":json(r.parameters),[image]:svg,"budget.json":json(budget)};
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(svg))throw Error("Invalid XML control character.");
  if(!preview){
    const links=layers.map((l,i)=>{
      const name="layer-"+(i+1)+".svg";
      files[name]=make(l.name);
      return '<a href="'+name+'">'+esc(l.name)+'</a> ('+l.marks+' marks)';
    });
    files["proof.html"]='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIMON print proof</title>'+
      '<style>body{font:16px system-ui;background:#f9f6ef;color:#19323a;margin:3vw}a{color:#156364}img{display:block}section{overflow:auto}h2{font:24px Georgia}</style>'+
      '<h1>Print proof</h1><a href="artwork.svg">Full artwork</a> &middot; <a href="budget.json">Budget</a><p>'+links.join(" &middot; ")+'</p>'+
      Object.entries(printInfo.proofs).map(([label,n])=>'<h2>'+label+' / '+n+' px</h2><section><img alt="Plate proof" width="'+n+'" src="artwork.svg"></section>').join("");
  }
  const sha256=Object.fromEntries(Object.entries(files).map(([k,s])=>[k,sha256Hex(s)]));
  files["receipt.json"]=json({format:"simon.plate/1",...versions([source,...[...modules.values()].map(m=>m.source)].join("\n")),compilerBuild:compilerBuild(),event,
    logical:[width,height],viewBox:box,svgSize:size,width:w,height:h,heavy,preview,layer,
    modules:[...modules.values()],sha256});
  return files;
}

export function pinned(modules:unknown){
  if(!Array.isArray(modules)||modules.length>32)throw Error("Invalid components");
  for(const mod of modules)if(typeof mod?.source!=="string"||"sha256:"+sha256Hex(mod.source)!==mod.digest)
    throw Error("Component digest mismatch");
  return createMemoryModuleResolver(modules);
}
