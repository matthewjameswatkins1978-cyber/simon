// Optional authoring adapter. Baby Graphics owns the simulation. The press
// converts successive density thresholds into translucent vector washes.
import { TYPE_NUM, TYPE_TEXT, typeList } from "../src/core/index.js";
import type { PureFnContract } from "../src/core/types.js";
import { materialFieldCreate, materialStep } from "../src/baby/graphics/material.js";
import { TYPE_PT, TYPE_SCENE, ptsFrom, mkEl, mkScene } from "../src/baby/graphics/element.js";
import { assertHex } from "../src/baby/graphics/color.js";
import { hash2, assertSeed } from "../src/baby/graphics/noise.js";

const W=32, H=24;
type Point={x:number,y:number};

// March a padded grid so boundary contours close too. Shared lattice edges
// have the same integer key in both adjoining cells.
function contours(density:readonly number[],level:number,width:number,height:number){
  const edges=new Map<number,number[]>(), points=new Map<number,Point>();
  const sample=(x:number,y:number)=>x<0||x>=W||y<0||y>=H?0:density[y*W+x]!;
  function join(a:number,b:number){
    for(const [i,j] of [[a,b],[b,a]] as const){
      if(!edges.has(i))edges.set(i,[]);
      edges.get(i)!.push(j);
    }
  }
  for(let y=-1;y<H;y++)for(let x=-1;x<W;x++){
    const a=sample(x,y),b=sample(x+1,y),c=sample(x+1,y+1),d=sample(x,y+1);
    const hits:number[]=[];
    function cross(i:number,j:number,u:number,v:number,vertical:number){
      if((u>=level)===(v>=level))return;
      const key=2*((j+1)*(W+2)+i+1)+vertical;
      const t=(level-u)/(v-u);
      points.set(key,{x:(i+(1-vertical)*t)*width/(W-1),y:(j+vertical*t)*height/(H-1)});
      hits.push(key);
    }
    cross(x,y,a,b,0);cross(x+1,y,b,c,1);cross(x,y+1,d,c,0);cross(x,y,a,d,1);
    if(hits.length===4 && ((a+b+c+d)/4>=level)!==(a>=level))hits.push(hits.shift()!);
    for(let i=0;i<hits.length;i+=2)join(hits[i]!,hits[i+1]!);
  }
  const loops:Point[][]=[];
  for(const first of edges.keys()){
    const loop:Point[]=[];
    let k=first;
    while(edges.has(k)){
      loop.push(points.get(k)!);
      const pair=edges.get(k)!;
      edges.delete(k);
      k=edges.has(pair[0]!)?pair[0]!:pair[1]!;
    }
    if(loop.length>256)throw Error("Complex pigment edge. Use fewer drops.");
    if(loop.length>=3)loops.push(loop);
  }
  return loops;
}

export const diffuse:PureFnContract={
  name:"gfx.pigment_diffuse",library:"baby.graphics",version:"1",
  summary:"Spread 1–16 drops in paper coordinates through a seeded material field. Wetness 0–1, steps 1–24. Returns layered density contours.",
  params:[{name:"drops",type:typeList(TYPE_PT)},{name:"width",type:TYPE_NUM},{name:"height",type:TYPE_NUM},
    {name:"ink",type:TYPE_TEXT},{name:"wetness",type:TYPE_NUM},{name:"steps",type:TYPE_NUM},{name:"seed",type:TYPE_NUM}],
  returnType:TYPE_SCENE,
  impl:([drops,w,h,color,water,time,rawSeed],ctx)=>{
    const width=w as number,height=h as number,wet=water as number,steps=time as number;
    const seed=assertSeed(rawSeed,"seed"), ink=assertHex(color,"ink");
    if(![width,height].every(n=>Number.isInteger(n)&&n>=1&&n<=1600))throw Error("Paper sides must be integers in 1..1600");
    if(!(wet>=0&&wet<=1&&Number.isInteger(steps)&&steps>=1&&steps<=24))throw Error("Use wetness 0..1 and integer steps 1..24");
    const gestures=ptsFrom(drops,"drops",1,16).map(({x,y})=>{
      if(x<0||x>width||y<0||y>height)throw Error("Drop outside paper");
      return {x:x/width,y:y/height,radius:0.053,ink:1,heat:0,force:0.08*wet};
    });
    ctx.burnFuel(W*H*(steps*8+48+gestures.length));
    ctx.alloc(steps*16+20);
    const empty=new Array<number>(W*H).fill(0);
    let field:ReturnType<typeof materialFieldCreate>={...materialFieldCreate(W,H,seed,0),density:empty as readonly number[],heat:empty,flowX:empty,flowY:empty};
    const controls={heat:0,viscosity:0.72,diffusion:wet,agitation:0.16*wet,flow:0};
    for(let n=0;n<steps;n++)field=materialStep(field,controls,n===0?gestures:[]);
    const density=field.density.map((d,i)=>d*(0.85+0.3*hash2(i,3,seed)));
    const elements=[];
    for(let i=0;i<16;i++){
      const level=0.009*Math.pow(1.375,i);
      for(const loop of contours(density,level,width,height)){
        ctx.alloc(loop.length+2);
        elements.push(mkEl({shape:"polygon",points:loop,fill:ink,opacity:0.08+i*0.011,
          stroke:ink,strokeWidth:i===0?2:0.5}));
        if(elements.length>500)throw Error("Too many pigment contours. Use fewer drops.");
      }
    }
    return mkScene("none",elements);
  }
};
