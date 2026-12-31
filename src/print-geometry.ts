import {elBox} from "./baby/graphics/eyes.js";
import type {SceneRec} from "./baby/graphics/svg.js";

type Box=ReturnType<typeof elBox>;
export function union(a:Box|null,b:Box|null):Box|null{
  if(!a||!b)return a??b;
  return {x1:Math.min(a.x1,b.x1),y1:Math.min(a.y1,b.y1),x2:Math.max(a.x2,b.x2),y2:Math.max(a.y2,b.y2)};
}
function guard(n:number){
  if(!Number.isFinite(n)||Math.abs(n)>100000)throw Error("Coordinate outside +/-100000");
  return n;
}
function transform(raw:string){
  const transforms=[...raw.matchAll(/(\w+)\(([^)]+)\)/g)].reverse();
  if(transforms.length>32)throw Error("Too many transforms");
  return transforms.map(m=>{
    const v=m[2]!.trim().split(/[,\s]+/).map(x=>guard(Number(x)));
    const [a=0,b=0,c=0,d=0,e=0,f=0]=v;
    switch(m[1]){
      case "translate":if(v.length<=2)return (x:number,y:number)=>[x+a,y+b];break;
      case "scale":if(v.length<=2)return (x:number,y:number)=>[a*x,(v[1]??a)*y];break;
      case "matrix":if(v.length===6)return (x:number,y:number)=>[a*x+c*y+e,b*x+d*y+f];break;
      case "rotate":{
        const cos=Math.cos(a*Math.PI/180),sin=Math.sin(a*Math.PI/180);
        if(v.length===1||v.length===3)return (x:number,y:number)=>[b+(x-b)*cos-(y-c)*sin,c+(x-b)*sin+(y-c)*cos];
      }
    }
    throw Error("Invalid transform "+m[1]);
  });
}
export function measureLayer(name:string,scene:SceneRec,mask:unknown,part:string){
  let bounds:Box|null=null,points=0;
  for(const el of scene.elements){
    const mark=el as unknown as Parameters<typeof elBox>[0];
    const box=elBox(mark),pad=mark.stroke==="none"?0:guard(mark.strokeWidth)/2;
    const ops=transform(String(el.transform));
    points+=mark.points.length;
    for(const left of [box.x1-pad,box.x2+pad])for(const top of [box.y1-pad,box.y2+pad]){
      let x=guard(left),y=guard(top);
      for(const op of ops){
        const xy=op(x,y);
        x=guard(xy[0]!);y=guard(xy[1]!);
      }
      bounds=union(bounds,{x1:x,y1:y,x2:x,y2:y});
    }
  }
  if(Array.isArray(mask)){
    points+=mask.length;
    for(const p of mask){guard(p.x);guard(p.y);}
  }
  return {name,marks:scene.elements.length,points,masked:!!mask,bounds,svgBytes:Buffer.byteLength(part)};
}
