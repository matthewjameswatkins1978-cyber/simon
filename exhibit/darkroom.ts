// Baby Darkroom v1. SIMON plans actions, the isolated host owns a private
// RGBA copy. No file paths, codecs, network or ambient timing in the recipe.
import { check, plan, TYPE_NUM, TYPE_TEXT } from "../src/core/index.js";
import type { CapabilityContract } from "../src/core/types.js";
import { createManifest } from "../src/host/registry.js";
import { run } from "../src/host/runner.js";
import { hexToRgb, srgbToLinear, linearToSrgb } from "../src/baby/graphics/color.js";
import { hash2 } from "../src/baby/graphics/noise.js";

const num=(name:string,min:number,max:number,integer=false)=>({name,type:TYPE_NUM,min,max,integer});
const hex=(name:string)=>({name,type:TYPE_TEXT,format:"hex_color" as const});
const amount=num("amount",0,1);
function action(id:string,description:string,...parameters:CapabilityContract["parameters"]):CapabilityContract{
  return {name:"photo."+id,description,parameters,result:"action",version:"1",effect:"graphics"};
}
export const contracts=[
  action("auto","Stretch the 1st to 99th luminance percentiles. Flat images stay flat.",amount),
  action("expose","Adjust exposure in linear light.",num("stops",-4,4)),
  action("tint","Map darks, midtones and highlights to three inks.",hex("shadow"),hex("middle"),hex("light")),
  action("solarise","Reverse tones above a threshold.",num("threshold",0,1),amount),
  action("grain","Apply seeded monochrome film grain.",amount,num("seed",0,999999,true)),
  action("screen","Print rotated halftone dots at the chosen pitch in pixels.",num("pitch",3,96),num("degrees",-180,180),hex("ink"),hex("paper")),
  action("etch","Crosshatch shadows and trace edges.",num("pitch",3,80),hex("ink"),hex("paper")),
  action("split","Offset the red and blue channels horizontally.",num("pixels",-128,128,true)),
  action("mask","Restrict subsequent edits to a feathered ellipse in fractional coordinates.",num("x",0,1),num("y",0,1),num("rx",0.01,2),num("ry",0.01,2),num("feather",0,1)),
  action("clear","Remove the current mask.")
];
const manifest=createManifest(contracts);
export const maxPixels=8_000_000;
export const limits={maxFuel:100000,maxAllocations:6000,maxActions:12,maxActionPayloadBytes:8192,maxAstNodes:1500};
export type Frame={width:number;height:number;data:Uint8ClampedArray};
function validate(f:Frame){
  if(![f.width,f.height].every(v=>Number.isInteger(v)&&v>0&&v<=8192)||f.width*f.height>maxPixels||
     !(f.data instanceof Uint8ClampedArray)||f.data.length!==4*f.width*f.height)throw Error("Expected RGBA, up to 8 MP and 8192 per side");
}
const grey=(p:Uint8ClampedArray,i:number)=>(54*p[i]!+183*p[i+1]!+19*p[i+2]!+128)>>8;
export function analyse(f:Frame){
  validate(f);
  const histogram=Array<number>(256).fill(0);
  let sum=0,count=0;
  for(let i=0;i<f.data.length;i+=4){
    if(!f.data[i+3])continue;
    const v=grey(f.data,i);
    histogram[v]!++;sum+=v;count++;
  }
  const percentile=(p:number)=>{
    let n=0;
    for(let i=0;i<256;i++)if((n+=histogram[i]!)>=count*p)return i;
    return 255;
  };
  return {width:f.width,height:f.height,count,histogram,mean:sum/Math.max(1,count),
    low:percentile(.01),median:percentile(.5),high:percentile(.99),black:histogram[0],white:histogram[255]};
}
function rgb(ink:unknown){
  const {r,g,b}=hexToRgb(ink as string);
  return [r*255,g*255,b*255];
}
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
const wave=(v:number)=>Math.abs(v-Math.floor(v)-0.5);
function processImage(frame:Frame){
  const {width:w,height:h,data:p}=frame;
  let mask:number[]|undefined;
  return (op:string,args:readonly unknown[])=>{
    const [a=0,b=0]=args as number[];
    if(op==="photo.mask"){mask=args as number[];return;}
    if(op==="photo.clear"){mask=undefined;return;}
    const auto=op==="photo.auto"?analyse(frame):null;
    const old=op==="photo.split"||op==="photo.etch"?p.slice():p;
    const inks=args.filter(x=>typeof x==="string").map(rgb);
    const lut=op==="photo.expose"?Array.from({length:256},(_,v)=>255*linearToSrgb(Math.min(1,srgbToLinear(v/255)*2**a))):[];
    const cos=Math.cos(b*Math.PI/180),sin=Math.sin(b*Math.PI/180);
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
      if(!p[i+3])continue;
      let alpha=1;
      if(mask){
        const dx=((x+.5)/w-mask[0]!)/mask[2]!,dy=((y+.5)/h-mask[1]!)/mask[3]!;
        alpha=clamp((1-Math.sqrt(dx*dx+dy*dy))/Math.max(1e-8,mask[4]!));
        if(!alpha)continue;
      }
      const v=grey(old,i),t=v/255;
      let mix=0,offset=0,base=0;
      switch(op){
        case "photo.auto":
          if(!auto || auto.high-auto.low<2)continue;
          offset=(255*clamp((v-auto.low)/(auto.high-auto.low))-v)*a;break;
        case "photo.expose":break;
        case "photo.tint":base=v>=128?1:0;mix=t*2-base;break;
        case "photo.solarise":if(t<=a)continue;alpha*=b;break;
        case "photo.grain":offset=(hash2(x,y,b)-.5)*a*150;break;
        case "photo.screen":{
          const u=wave((x*cos-y*sin)/a),z=wave((x*sin+y*cos)/a);
          mix=clamp(.5+a*(Math.sqrt(u*u+z*z)-.68*Math.sqrt(1-t)));break;
        }
        case "photo.etch":{
          const edge=Math.abs(v-grey(old,x?i-4:i))+Math.abs(v-grey(old,y?i-4*w:i));
          const ink=Math.max(clamp((wave((x+y)/a)*-1+.58*(1-t))*a),
            clamp((.39-t*.8-wave((x-y)/(a*1.33)))*a),clamp(edge/68));
          mix=1-ink;break;
        }
        case "photo.split":break;
        default:throw Error("Unknown photo operation");
      }
      for(let c=0;c<3;c++){
        const current=old[i+c]!;
        let next=current+offset;
        if(inks.length)next=inks[base]![c]!*(1-mix)+inks[base+1]![c]!*mix;
        else if(lut.length)next=lut[current]!;
        else if(op==="photo.solarise")next=255-current;
        else if(op==="photo.split")next=old[4*(y*w+Math.max(0,Math.min(w-1,x+(c-1)*a)))+c]!;
        p[i+c]=current+alpha*(next-current);
      }
    }
  };
}
export function develop(source:string,original:Frame){
  validate(original);
  if(typeof source!=="string"||source.length>16384)throw Error("Recipe exceeds 16384 characters");
  const checked=check(source,{manifest,limits});
  if(checked.status!=="valid")return {status:"validation_error",diagnostics:checked.diagnostics};
  const p=plan(checked,"render",null);
  if(!p.ok)return {status:"validation_error",error:p.error};
  const frame={...original,data:original.data.slice()};
  const apply=processImage(frame);
  const result=run(p,manifest,{allowedCapabilities:new Set(contracts.map(c=>c.name)),allowedEffects:new Set(["graphics"]),
    maxActions:limits.maxActions,maxPayloadBytes:limits.maxActionPayloadBytes},
    Object.fromEntries(contracts.map(c=>[c.name,(args:readonly unknown[])=>{apply(c.name,args);return "ok";}])));
  if(result.status!=="ok")throw Error(result.error||result.violations.join(", "));
  return {status:"ok",frame,stats:analyse(frame),actions:p.actions,spans:p.actionSpans,metrics:p.metrics};
}
