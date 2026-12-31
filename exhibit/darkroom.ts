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
  action("blend","Centre-cover B over A with screen, multiply, normal or difference.",{name:"mode",type:TYPE_TEXT},amount),
  action("montage","Place B by centre fractions, width relative to A and clockwise rotation.",num("x",-1,2),num("y",-1,2),num("width",0.01,4),num("angle",-360,360),amount),
  action("sort","Sort selected runs by brightness along rows or columns, from low to high, reverse 1 for descending.",{name:"axis",type:TYPE_TEXT},num("low",0,255,true),num("high",0,255,true),num("span",2,8192,true),num("reverse",0,1,true)),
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
// A is the immutable base. B is an explicit second exposure with no file authority.
function coverage(mask:number[]|undefined,x:number,y:number,w:number,h:number){
  if(!mask)return 1;
  const dx=((x+.5)/w-mask[0]!)/mask[2]!,dy=((y+.5)/h-mask[1]!)/mask[3]!;
  return clamp((1-Math.sqrt(dx*dx+dy*dy))/Math.max(1e-8,mask[4]!));
}

// Only sort contiguous, selected pixels. Original position breaks luminance
// ties, including in descending order. One reusable line buffer per pass.
function sortRuns(f:Frame,args:readonly unknown[],mask?:number[]){
  const [axis,lo,hi,span,reverse]=args as [string,number,number,number,number];
  if(!["rows","columns"].includes(axis)||lo>hi)throw Error("Use rows or columns and low <= high.");
  const {width:w,height:h,data:p}=f,vertical=axis==="columns";
  const length=vertical?h:w,lines=vertical?w:h,stride=vertical?4*w:4;
  const keys=new Uint32Array(span),colors=new Uint8ClampedArray(span*4);
  for(let line=0;line<lines;line++){
    const base=vertical?line*4:line*w*4;
    const weight=(j:number)=>vertical?coverage(mask,line,j,w,h):coverage(mask,j,line,w,h);
    let n=0;
    for(let j=0;j<=length;j++){
      const i=base+j*stride;
      const v=j<length?grey(p,i):-1;
      const ok=v>=lo&&v<=hi&&p[i+3]!==0&&weight(j)>0;
      if(n && (!ok||n===span)){
        if(n>1){
          keys.subarray(0,n).sort();
          for(let k=0;k<n;k++){
            const dest=base+(j-n+k)*stride,src=(keys[k]!&8191)*4;
            const a=weight(j-n+k);
            for(let c=0;c<4;c++)p[dest+c]=p[dest+c]!*(1-a)+colors[src+c]!*a;
          }
        }
        n=0;
      }
      if(ok){
        keys[n]=((reverse?255-v:v)<<13)+n;
        for(let c=0;c<4;c++)colors[4*n+c]=p[i+c]!;
        n++;
      }
    }
  }
}

function composite(f:Frame,b:Frame|undefined,args:readonly unknown[],mask:number[]|undefined,paste:boolean){
  if(!b)throw Error("Open photograph B for this recipe.");
  const {width:w,height:h,data:p}=f;
  const [cx,cy,scale,angle,mix]=paste?args as number[]:[.5,.5,1,0,args[1] as number];
  const mode=paste?"normal":String(args[0]);
  if(!["screen","multiply","difference","normal"].includes(mode))throw Error("Use screen, multiply, difference or normal");
  const ratio=(paste?w/b.width:Math.max(w/b.width,h/b.height))*scale!;
  const a=angle!*Math.PI/180,cos=Math.cos(a)/ratio,sin=Math.sin(a)/ratio;
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
    const dx=x+.5-w*cx!,dy=y+.5-h*cy!;
    const u=Math.floor(dx*cos+dy*sin+b.width/2),v=Math.floor(dy*cos-dx*sin+b.height/2);
    if(u<0||v<0||u>=b.width||v>=b.height)continue;
    const j=(v*b.width+u)*4;
    const opacity=mix!*coverage(mask,x,y,w,h)*b.data[j+3]!/255;
    if(!opacity)continue;
    const bg=p[i+3]!/255,alpha=opacity+bg*(1-opacity);
    for(let c=0;c<3;c++){
      const old=p[i+c]!,next=b.data[j+c]!;
      const blended=mode==="screen"?255-(255-old)*(255-next)/255:mode==="multiply"?old*next/255:
        mode==="difference"?Math.abs(old-next):next;
      p[i+c]=(old*bg*(1-opacity)+opacity*((1-bg)*next+bg*blended))/alpha;
    }
    p[i+3]=alpha*255;
  }
}

function processImage(frame:Frame,second?:Frame){
  const {width:w,height:h,data:p}=frame;
  let mask:number[]|undefined;
  return (op:string,args:readonly unknown[])=>{
    const [a=0,b=0]=args as number[];
    if(op==="photo.mask"){mask=args as number[];return;}
    if(op==="photo.clear"){mask=undefined;return;}
    if(op==="photo.sort")return sortRuns(frame,args,mask);
    if(op==="photo.blend"||op==="photo.montage")return composite(frame,second,args,mask,op==="photo.montage");
    const auto=op==="photo.auto"?analyse(frame):null;
    const old=op==="photo.split"||op==="photo.etch"?p.slice():p;
    const inks=args.filter(x=>typeof x==="string").map(rgb);
    const lut=op==="photo.expose"?Array.from({length:256},(_,v)=>255*linearToSrgb(Math.min(1,srgbToLinear(v/255)*2**a))):[];
    const cos=Math.cos(b*Math.PI/180),sin=Math.sin(b*Math.PI/180);
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
      if(!p[i+3])continue;
      const alphaMask=coverage(mask,x,y,w,h);
      if(!alphaMask)continue;
      let alpha=alphaMask;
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
export function develop(source:string,original:Frame,second?:Frame){
  validate(original);
  if(second)validate(second);
  if(typeof source!=="string"||source.length>16384)throw Error("Recipe exceeds 16384 characters");
  const checked=check(source,{manifest,limits});
  if(checked.status!=="valid")return {status:"validation_error",diagnostics:checked.diagnostics};
  const p=plan(checked,"render",null);
  if(!p.ok)return {status:"validation_error",error:p.error};
  const frame={...original,data:original.data.slice()};
  const apply=processImage(frame,second);
  const result=run(p,manifest,{allowedCapabilities:new Set(contracts.map(c=>c.name)),allowedEffects:new Set(["graphics"]),
    maxActions:limits.maxActions,maxPayloadBytes:limits.maxActionPayloadBytes},
    Object.fromEntries(contracts.map(c=>[c.name,(args:readonly unknown[])=>{apply(c.name,args);return "ok";}])));
  if(result.status!=="ok")throw Error(result.error||result.violations.join(", "));
  return {status:"ok",frame,stats:analyse(frame),actions:p.actions,spans:p.actionSpans,metrics:p.metrics};
}
