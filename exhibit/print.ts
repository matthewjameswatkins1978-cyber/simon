import {artFunctions} from '../src/baby/graphics/art-functions.js';
import { defaults } from "../src/figure-spec.js";
import { BABY_MATHS_LIBRARY } from "../src/baby/maths/callables.js";
import { BABY_CONNECT_LIBRARY } from "../src/baby/connect/library.js";
import { lex } from "../src/core/lexer.js";
import { clockLibrary } from "./clock.js";
import { CONSOLE_CAPABILITIES } from "../src/host/console-capabilities.js";
import { OPTICS_FUNCTIONS } from "../src/baby/graphics/optics.js";
import { diffuse } from "./diffusion.js";
import { PIGMENT_FUNCTIONS } from "../src/baby/graphics/pigment.js";
import { studies } from "./print-studies.js";
// Optional, authoring-only press. The only host effects are in-memory paper and layers.
import { check, plan, TYPE_NUM, TYPE_TEXT, typeList, typeToString } from "../src/core/index.js";
import type { CapabilityContract, PureLibrary, SimonValue, PureFnContract } from "../src/core/types.js";
import { createManifest } from "../src/host/registry.js";
import { run } from "../src/host/runner.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS, screenContract } from "../src/baby/graphics/press.js";
import { halftoneContract } from "../src/baby/graphics/pixel.js";
import { TYPE_PT, TYPE_SCENE, TYPE_SCENE_EL, mkScene, mkEl, ptsFrom, assertElementCount } from "../src/baby/graphics/element.js";
import { sceneBody, wrapSvg, esc } from "../src/baby/graphics/svg.js";
import type { SceneRec } from "../src/baby/graphics/svg.js";
import { assertHex, hexToRgb, rgbToHex, srgbToLinear, linearToSrgb } from "../src/baby/graphics/color.js";

// These Baby effects may stop after expanding 480 marks. Refuse a partial
// exposure in the authoring profile so the caller can split the source.
function completeOptics(fn:PureFnContract):PureFnContract {
  if(!["gfx.optics_bokeh","gfx.optics_prism","gfx.optics_crossstar"].includes(fn.name))return fn;
  return {...fn,summary:fn.summary+" Split positive effects above 480 output marks across layers.",
    impl:(args,ctx)=>{
      const result=fn.impl(args,ctx);
      if((args[1] as number)>0 && (result as unknown as SceneRec).elements.length>480)
        throw Error(fn.name+" exceeds 480 marks. Split the source across layers.");
      return result;
    }};
}
const stock: PureLibrary = {
  id:"baby.graphics", version:"1", functions:[
    ...OPTICS_FUNCTIONS.map(completeOptics),
    {name:"gfx.optics_expose",library:"baby.graphics",version:"1",
      summary:"Adjust visible fills and strokes in linear light by -6 to +6 stops. Preserve transparent channels and opacity.",
      params:[{name:"scene",type:TYPE_SCENE},{name:"stops",type:TYPE_NUM}],returnType:TYPE_SCENE,
      impl:([value,stops],ctx)=>{
        const scene=value as unknown as SceneRec;
        const ev=stops as number;
        if(!Number.isFinite(ev)||Math.abs(ev)>6)throw Error("Exposure must be within -6..6 stops");
        assertElementCount(scene.elements.length,"exposure");
        ctx.alloc(scene.elements.length+1);ctx.burnFuel(8*scene.elements.length+1);
        const gain=2**ev;
        const scale=(v:number)=>linearToSrgb(Math.min(1,srgbToLinear(v)*gain));
        function expose(ink:unknown){
          if(ink==="none")return ink;
          const {r,g,b}=hexToRgb(assertHex(ink,"paint"));
          return rgbToHex(scale(r),scale(g),scale(b));
        }
        return mkScene(scene.background,scene.elements.map(e=>mkEl({...e,fill:expose(e.fill),stroke:expose(e.stroke)})));
      }
    },
    ...INK_FUNCTIONS, ...PIGMENT_FUNCTIONS, diffuse, ...PRESS_FUNCTIONS.map(f=>f.name==="gfx.press_screen"?screenContract("2"):f), halftoneContract("2")
  ]
};
// Compact coordinates for hand-drawn silhouettes and open paths.
// Flatten each cubic to 16 chords, bounded by the scene point ceiling.
const paths = (["points","curve"] as const).map(kind => ({
  name:"print."+kind, library:"std.print", version:"1",
  params:[{name:"coordinates",type:typeList(TYPE_NUM)}],
  returnType:typeList(TYPE_PT),
  summary:kind==="curve" ? "Start x,y then cubic segments (control 1, control 2, endpoint), up to 15 segments."
    : "Turn flat x,y pairs into 1 to 256 points.",
  impl:([raw]:readonly SimonValue[],ctx:import("../src/core/types.js").PureFnContext)=>{
    const v=raw as readonly number[], cubic=kind==="curve";
    const n=cubic?1+(v.length-2)/6*16:v.length/2;
    if(n<(cubic?2:1)||n>256||(cubic?(v.length-2)%6:v.length%2))throw Error("Invalid "+kind+" coordinates");
    ctx.burnFuel(n*3);ctx.alloc(n+1);
    const pts=[];
    for(let i=0;i<v.length;i+=cubic&&i?6:2){
      if(!cubic||!i){pts.push(Object.freeze({x:v[i]!,y:v[i+1]!}));continue;}
      for(let j=1;j<=16;j++){
        const t=j/16,u=1-t;
        const axis=(k:number)=>u*u*u*v[k-2]!+3*u*u*t*v[k]!+3*u*t*t*v[k+2]!+t*t*t*v[k+4]!;
        pts.push(Object.freeze({x:axis(i),y:axis(i+1)}));
      }
    }
    return Object.freeze(pts) as SimonValue;
  }
}));
const tools: PureLibrary = {
  id:"std.print", version:"1", functions:[
    ...paths, ...artFunctions,
    {name:"print.trace",library:"std.print",version:"1",
      summary:"Plot 2..256 vertical coordinates in pixels, evenly spaced from left to right. Pipe a list from connect.route.",
      params:[{name:"values",type:typeList(TYPE_NUM)},{name:"left",type:TYPE_NUM},{name:"right",type:TYPE_NUM},
        {name:"ink",type:TYPE_TEXT},{name:"weight",type:TYPE_NUM}],
      returnType:TYPE_SCENE_EL,
      impl:([raw,l,r,color,w],ctx)=>{
        const values=raw as readonly number[],left=l as number,right=r as number;
        if(values.length<2||values.length>256||!(right>left)||!((w as number)>0))throw Error("Expected 2..256 samples, right > left and positive weight");
        ctx.alloc(values.length+2);ctx.burnFuel(4*values.length);
        const points=Object.freeze(values.map((y,i)=>Object.freeze({x:left+(right-left)*i/(values.length-1),y})));
        return mkEl({shape:"polyline",points,stroke:assertHex(color,"ink"),strokeWidth:w}) as SimonValue;
      }
    },
    { name:"print.tint",library:"std.print",version:"1",params:[{name:"scene",type:TYPE_SCENE},{name:"ink",type:TYPE_TEXT}],
      returnType:TYPE_SCENE,summary:"Re-ink visible strokes and fills without changing opacity or geometry.",
      impl:([raw,color],ctx)=>{
        const scene=raw as unknown as SceneRec;
        const ink=assertHex(color,"ink");
        assertElementCount(scene.elements.length,"print.tint");
        ctx.burnFuel(scene.elements.length+1);ctx.alloc(scene.elements.length+1);
        return mkScene("none",scene.elements.map(e=>mkEl({...e,
          fill:e.fill==="none"?"none":ink,stroke:e.stroke==="none"?"none":ink})));
      }
    },
    { name:"print.group",library:"std.print",version:"1",params:[{name:"marks",type:typeList(TYPE_SCENE_EL)}],
      returnType:TYPE_SCENE,summary:"Make a transparent scene from a list of marks.",
      impl:([raw],ctx)=>{
        const marks=raw as readonly SimonValue[];
        assertElementCount(marks.length,"print.group");
        ctx.burnFuel(marks.length+1);ctx.alloc(1);
        return mkScene("none",marks);
      }
    }
  ]
};
const contracts: CapabilityContract[]=[
  ...CONSOLE_CAPABILITIES.filter(c=>["console.draw_circle","console.draw_rect","console.draw_line"].includes(c.name)),
  {name:"print.detail",version:"1",effect:"graphics",description:"Show a named scene only above a minimum SVG viewport width in CSS pixels.",result:"action",
    parameters:[{name:"name",type:TYPE_TEXT,maxLength:64},{name:"scene",type:TYPE_SCENE},{name:"min_px",type:TYPE_NUM,integer:true,min:1,max:1600}]},
  {name:"print.readout",version:"1",effect:"graphics",description:"Expose a named numeric measurement alongside a proof. Use the unit in the label.",result:"action",
    parameters:[{name:"label",type:TYPE_TEXT,maxLength:64},{name:"value",type:TYPE_NUM}]},
  {name:"print.paper",version:"1",effect:"graphics",description:"Begin a sheet with dimensions and paper colour.",result:"action",
    parameters:[{name:"width",type:TYPE_NUM,integer:true,min:1,max:1600},{name:"height",type:TYPE_NUM,integer:true,min:1,max:1600},{name:"color",type:TYPE_TEXT,format:"hex_color"}]},
  {name:"print.mask",version:"1",effect:"graphics",description:"Clip a named layer to a polygon of 3-256 points in paper coordinates.",result:"action",
    parameters:[{name:"name",type:TYPE_TEXT,maxLength:64},{name:"scene",type:TYPE_SCENE},{name:"outline",type:typeList(TYPE_PT)}]},
  {name:"print.layer",version:"1",effect:"graphics",description:"Lay the scene's marks over the paper, ignoring its background.",result:"action",
    parameters:[{name:"name",type:TYPE_TEXT,maxLength:64},{name:"scene",type:TYPE_SCENE}]}
];
const manifest=createManifest(contracts);
const libraries=[...ALL_STD_LIBRARIES,stock,tools,clockLibrary];
const optional=[BABY_MATHS_LIBRARY,BABY_CONNECT_LIBRARY];
// Bind pure modules by qualified calls only. Comments and quoted labels grant nothing.
export function printImports(source:string){
  const {tokens}=lex(source);
  const calls=new Set<string>();
  for(let i=0;i<tokens.length-3;i++){
    const token=tokens[i]!;
    if(token.kind==="IDENT"&&tokens[i+1]?.kind==="DOT"&&tokens[i+3]?.kind==="LPAREN")
      calls.add(token.value+"."+tokens[i+2]?.value);
  }
  return optional.filter(lib=>lib.functions.some(fn=>calls.has(fn.name)));
}
const limits={maxFuel:1500000,maxAllocations:80000,maxActions:33,maxActionPayloadBytes:2000000,maxAstNodes:6000};
export const offlineLimits={...limits,maxFuel:6000000,maxAllocations:320000,maxActions:97,maxActionPayloadBytes:8000000,maxTotalAstNodes:16000,maxAstNodes:12000};
export interface PrintSettings {
  offline?:boolean; heavy?:boolean;
  moduleResolver?:import("../src/core/index.js").ModuleResolver;
  hook?:import("../src/core/types.js").PlanComputeHook;
  begin?:(name:string,metrics:unknown)=>void;
  observe?:(name:string,scene:SceneRec,mask:unknown,part:string)=>void;
}
const largeManifest=createManifest(contracts.map(c=>["print.paper","print.detail"].includes(c.name)?
  {...c,parameters:c.parameters.map(p=>p.max===1600?{...p,max:16384}:p)}:c));
const compact=(type: typeof TYPE_NUM):string=>type===TYPE_SCENE?"Scene":type===TYPE_SCENE_EL?"Mark":
  type.kind==="list"?"list<"+compact(type.item)+">":typeToString(type).replaceAll(typeToString(TYPE_SCENE),"Scene");
export function printArguments(name:string){
  for(const lib of [stock,tools,clockLibrary,...optional]){
    const fn=lib.functions.find(f=>f.name===name);
    if(fn)return fn.params.map(p=>p.name);
  }
  return contracts.find(c=>c.name===name)!.parameters.map(p=>p.name);
}
export const printCatalog = [
  ...[stock,tools,clockLibrary,...optional].flatMap(l=>l.functions.map(f=>({name:f.name,profile:"print",exampleId:studies.find(a=>a.name===f.name)?.id,summary:f.summary,version:f.version,module:l.id,
    signature:f.name+"("+f.params.map(p=>p.name+": "+compact(p.type)).join(", ")+") -> "+compact(f.returnType)}))),
  ...contracts.map(c=>({name:c.name,profile:"print",exampleId:c.name==="print.mask"?"echo":undefined,summary:c.description,version:c.version,module:"cap.print",effect:c.effect,
    signature:c.name+"("+c.parameters.map(p=>p.name+": "+compact(p.type)).join(", ")+") -> action"}))
];

export function checkPrint(source:string,settings:PrintSettings={}){
  const extra=printImports(source);
  if(settings.heavy&&!settings.offline)throw Error("Heavy print is offline only");
  const profile=settings.offline?largeManifest:manifest;
  const policy=settings.heavy?offlineLimits:limits;
  return {checked:check(source,{manifest:profile,libraries:[...libraries,...(settings.moduleResolver?optional:extra)],limits:policy,moduleResolver:settings.moduleResolver}),imports:extra.map(l=>l.id),profile,policy};
}

export function proof(source:string,supplied:Record<string,number>={},parts?:string[]){
  return prepareProof(source)(supplied,parts);
}

export function prepareProof(source:string,event="render",settings:PrintSettings={}){
  const config=checkPrint(source,settings);
  const initial=defaults(source);
  return (supplied:Record<string,number>,parts?:string[])=>renderProof(config,settings,initial,supplied,event,parts);
}

function renderProof(config:ReturnType<typeof checkPrint>,settings:PrintSettings,initial:Record<string,number>,
    supplied:Record<string,number>,event:string,parts?:string[]){
  const {checked:c,imports,profile,policy}=config;
  if(c.status!=="valid")return {status:"validation_error",diagnostics:c.diagnostics};
  const handler=c.handlers.get(event);
  if(!handler)throw Error("Unknown event "+event+". Available: "+[...c.handlers.keys()].join(", "));
  if(handler.stateType||(handler.eventType&&handler.eventType.kind!=="record"))throw Error("Use on render() or a numeric event record");
  const parameters:Record<string,number>=Object.create(null);
  if(!supplied || typeof supplied!=="object" || Array.isArray(supplied))throw Error("Expected named numeric controls");
  if(handler.eventType?.kind==="record"){
    const fields=Object.entries(handler.eventType.fields);
    if(fields.length>16)throw Error("Up to 16 controls");
    for(const [key,t] of fields){
      const value=Object.hasOwn(supplied,key)?supplied[key]!:Object.hasOwn(initial,key)?initial[key]!:0;
      if(t.kind!=="num"||!Number.isFinite(value))throw Error("Expected numeric control "+key);
      parameters[key]=value;
    }
  }
  for(const key of [...Object.keys(initial),...Object.keys(supplied)]){
    if(!Object.hasOwn(parameters,key))throw Error("Unknown control "+key+". Available: "+Object.keys(parameters).join(", "));
  }
  const p=plan(c,event,handler.eventType?parameters:null,null,undefined,{computeHook:settings.hook});
  if(!p.ok)return {status:"validation_error",error:p.error,metrics:p.metrics};
  const readouts:Record<string,number>=Object.create(null);
  let width=0,height=0,count=0;
  const layers:{name:string;marks:number;masked:boolean}[]=[], body:string[]=[];
  function draw(name:unknown,value:unknown,mask?:unknown,minPx=0){
    settings.begin?.(String(name),p.metrics);
    if(!width)throw Error("Begin with print.paper");
    const layer=value as unknown as SceneRec;
    if(layer.kind!=="scene"||!String(name).trim()||layers.some(l=>l.name===name))throw Error("Use a scene and a unique layer name");
    assertElementCount(layer.elements.length,"layer");
    count+=layer.elements.length;
    if(count>(settings.heavy?10000:3500))throw Error("Layer "+name+" exceeds the sheet mark limit at "+count);
    for(const e of layer.elements){
      for(const ink of [e.fill,e.stroke])if(ink!=="none")assertHex(ink,"paint");
      if(typeof e.transform!=="string"||!/^(?:(?:translate|rotate|scale|matrix)\([0-9eE.+, \-]+\)\s*)*$/.test(e.transform))throw Error("Invalid transform");
      if((e.points as unknown[]).length>256)throw Error("Too many points");
    }
    const begin=body.length;
    let clip="";
    if(mask!==undefined){
      const points=ptsFrom(mask,"outline",3,256);
      const id="aperture-"+layers.length;
      body.push('<defs><clipPath id="'+id+'"><polygon points="'+points.map(p=>p.x+","+p.y).join(" ")+'"/></clipPath></defs>');
      clip=' clip-path="url(#'+id+')"';
    }
    if(minPx){
      const key="simon-detail-"+minPx;
      body.push('<style>@media(max-width:'+(minPx-0.01)+'px){.'+key+'{display:none}}</style>');
      clip+=' class="'+key+'"';
    }
    layers.push({name:name as string,marks:layer.elements.length,masked:mask!==undefined});
    body.push('<g data-layer="'+esc(name as string)+'"'+clip+'>',...sceneBody(layer,width,height,false),"</g>");
    if(parts||settings.observe){
      const part=body.slice(begin).join("\n");
      settings.observe?.(String(name),layer,mask,part);
      parts?.push(part);
    }
    return "ok" as const;
  }
  const result=run(p,profile,{allowedCapabilities:new Set(contracts.map(c=>c.name)),allowedEffects:new Set(["graphics"]),
    maxActions:policy.maxActions,maxPayloadBytes:policy.maxActionPayloadBytes},{
    "print.readout":([label,n])=>{
      const key=String(label);
      if(!key.trim()||Object.hasOwn(readouts,key)||Object.keys(readouts).length>=8||!Number.isFinite(n))
        throw Error("Use up to eight unique finite readouts.");
      readouts[key]=n as number;
      return "ok";
    },
    "print.paper":([w,h,color])=>{
      if(width)throw Error("One paper per print");
      width=w as number;height=h as number;
      body.push('<rect width="100%" height="100%" fill="'+assertHex(color,"paper")+'"/>');
      parts?.push(body[0]!);
      return "ok";
    },
    "console.draw_circle":([cx,cy,r,fill])=>draw("Circle "+layers.length,mkScene("none",[mkEl({shape:"circle",cx,cy,r,fill,stroke:"#0f172a",strokeWidth:1.5})])),
    "console.draw_rect":([x,y,width,height,fill])=>draw("Rectangle "+layers.length,mkScene("none",[mkEl({shape:"rect",x,y,width,height,fill,stroke:"#0f172a",strokeWidth:1.5})])),
    "console.draw_line":([x1,y1,x2,y2,stroke])=>draw("Line "+layers.length,mkScene("none",[mkEl({shape:"line",x1,y1,x2,y2,stroke,strokeWidth:2.5})])),
    "print.detail":([name,value,min])=>draw(name,value,undefined,min as number),
    "print.layer":([name,value])=>draw(name,value),
    "print.mask":([name,value,outline])=>draw(name,value,outline)
  });
  if(result.status!=="ok"||!width||!layers.length)throw Error(result.error||result.violations.join(", ")||"Expected paper and named layers");
  const svg=wrapSvg(width,height,body,settings.heavy?5000000:1300000);
  return {status:"ok",operation:"print",parameters,readouts,imports,print:{svg,width,height,layers,count},metrics:p.metrics,
    actions:p.actions.map(a=>({capability:a.capability,index:a.index,name:a.capability==="print.paper"?"paper":a.capability.startsWith("console.")?layers[p.actions.slice(0,a.index).filter(x=>x.capability!=="print.readout").length-1]?.name:a.args[0]})),
    actionSpans:p.actionSpans,definitions:[]};
}
