// Small teaching models. No clock, external state or unseeded draws.
import { DataBoundaryError } from "../../core/data.js";
import { sampleUniform } from "./stats.js";

function valid(cond:boolean,message:string) {
  if(!cond)throw new DataBoundaryError("RANGE",message);
}
function count(n:number,max:number,min=1){
  valid(Number.isInteger(n)&&n>=min&&n<=max,"Expected integer in "+min+".."+max);
}
function fraction(p:number){valid(p>=0&&p<=1,"Expected a fraction in [0,1]");}
function stream(seed:number,n:number){
  count(seed,4294967295,0);
  const draws=sampleUniform(seed,n).values;
  let i=0;
  return ()=>draws[i++]!;
}
const wrap=(x:number)=>x-Math.floor(x);
const freeze=Object.freeze;

// Each returning forager reinforces its route. A unit of background scent
// on each side preserves exploration even after a long period of disuse.
export function trails(seed:number,steps:number,evaporation:number,reward:number){
  count(steps,512);fraction(evaporation);valid(reward>=0&&reward<=4,"reward in [0,4]");
  const next=stream(seed,steps), share:number[]=[],probability:number[]=[];
  let a=0,b=0,visits=0;
  for(let i=0;i<steps;i++){
    const left=(1+a)**2,right=(1+b)**2,p=left/(left+right);
    probability.push(p);
    a*=1-evaporation;b*=1-evaporation;
    if(next()<p){visits++;a+=reward;}else b++;
    share.push(visits/(i+1));
  }
  return freeze({share:freeze(share),probability:freeze(probability),visits,steps,seed});
}

// Synchronous short-range steering on a unit torus. Store every position
// in time-major order so a host can replay or measure the same motion.
export function flock(seed:number,birds:number,steps:number,alignment:number,radius:number){
  count(birds,24,2);count(steps,128);fraction(alignment);
  valid(radius>0&&radius<=0.5,"radius in (0,0.5]");
  valid(birds*birds*steps<=18000,"birds squared times steps must be <= 18000");
  const next=stream(seed,3*birds),xs:number[]=[],ys:number[]=[],order:number[]=[];
  let angles:number[]=[];
  for(let i=0;i<birds;i++){xs.push(next());ys.push(next());angles.push(next()*2*Math.PI);}
  for(let t=0;t<=steps;t++){
    const vx=angles.map(Math.cos),vy=angles.map(Math.sin);
    order.push(Math.min(1,Math.hypot(vx.reduce((a,b)=>a+b),vy.reduce((a,b)=>a+b))/birds));
    if(t===steps)break;
    const updated:number[]=[];
    for(let i=0;i<birds;i++){
      const x=xs[t*birds+i]!,y=ys[t*birds+i]!;
      let u=0,v=0,cx=0,cy=0,sx=0,sy=0,n=0;
      for(let j=0;j<birds;j++){
        if(i===j)continue;
        let dx=xs[t*birds+j]!-x,dy=ys[t*birds+j]!-y;
        dx-=Math.round(dx);dy-=Math.round(dy);
        const d=dx*dx+dy*dy;
        if(d>radius*radius)continue;
        n++;u+=vx[j]!;v+=vy[j]!;cx+=dx;cy+=dy;
        if(d<0.004){sx-=dx;sy-=dy;}
      }
      const turn=(speed:number,mean:number,centre:number,avoid:number)=>
        n?(1-alignment)*speed+(alignment*mean+0.85*centre)/n+14*avoid:speed;
      const theta=Math.atan2(turn(vy[i]!,v,cy,sy),turn(vx[i]!,u,cx,sx));
      updated.push(theta);
      xs.push(wrap(x+0.019*Math.cos(theta)));ys.push(wrap(y+0.019*Math.sin(theta)));
    }
    angles=updated;
  }
  return freeze({xs:freeze(xs),ys:freeze(ys),birds,steps,seed,order:freeze(order)});
}

function lattice(width:number,height:number){
const size=width*height;
function neighbours(i:number){
  const x=i%width;
  return [x?i-1:i+width-1,x===width-1?i-width+1:i+1,(i+size-width)%size,(i+width)%size];
}
const near=Array.from({length:size},(_,i)=>neighbours(i));
function rows(values:Uint8Array){
  return freeze(Array.from({length:height},(_,y)=>
    Array.from(values.slice(y*width,(y+1)*width),x=>x.toString(16)).join("")));
}

return {size,near,rows};
}
const woods=lattice(24,16),wash=lattice(40,24);

// One random value per cell is drawn every generation from one stream.
export function forest(seed:number,steps:number,growth:number,lightning:number){
  const {size,near,rows}=woods;
  count(steps,22);fraction(growth);fraction(lightning);
  const next=stream(seed,size*(steps+1));
  let grid=Uint8Array.from({length:size},()=>next()<0.68?1:0);
  const cover:number[]=[],fire:number[]=[];
  for(let t=0;t<=steps;t++){
    let trees=0,flames=0;
    for(const c of grid){if(c===1)trees++;if(c===2)flames++;}
    cover.push(trees/size);fire.push(flames/size);
    if(t===steps)break;
    const out=new Uint8Array(size);
    for(let i=0;i<size;i++){
      const p=next(),c=grid[i];
      out[i]=c===0?Number(p<growth):c===2?0:(p<lightning||near[i]!.some(j=>grid[j]===2)?2:1);
    }
    grid=out;
  }
  return freeze({rows:rows(grid),cover:freeze(cover),fire:freeze(fire),seed,steps});
}

// Gray-Scott stencil, four neighbours, unit spacing and time step.
// Presentation values are quantised separately from the solver.
export function pigment(seed:number,steps:number,feed:number,loss:number){
  const {size,near,rows}=wash,width=40,height=24;
  count(steps,42);valid(feed>=0&&feed<=0.1&&loss>=0&&loss<=0.1,"feed and loss in [0,0.1]");
  const next=stream(seed,20);
  let a=new Float64Array(size).fill(1),b=new Float64Array(size);
  for(let k=0;k<10;k++){
    const x=Math.floor(next()*width),y=Math.floor(next()*height);
    for(let dy=0;dy<3;dy++)for(let dx=0;dx<3;dx++){
      const i=((y+dy)%height)*width+(x+dx)%width;
      a[i]=0.5;b[i]=0.28;
    }
  }
  const mean:number[]=[];
  for(let t=0;t<=steps;t++){
    mean.push(b.reduce((acc,v)=>acc+v,0)/size);
    if(t===steps)break;
    const u=new Float64Array(size),v=new Float64Array(size);
    for(let i=0;i<size;i++){
      const x=a[i]!,y=b[i]!,reaction=x*y*y;
      let da=-4*x,db=-4*y;
      for(const j of near[i]!){da+=a[j]!;db+=b[j]!;}
      u[i]=x+0.16*da-reaction+feed*(1-x);
      v[i]=y+0.08*db+reaction-(feed+loss)*y;
      if(!Number.isFinite(u[i])||!Number.isFinite(v[i])||u[i]!<0||v[i]!<0)
        throw new DataBoundaryError("RANGE","Unstable field. Reduce steps or change feed and loss.");
    }
    a=u;b=v;
  }
  const values=freeze(Array.from(b));
  return freeze({rows:rows(Uint8Array.from(b,x=>Math.min(15,Math.round(25*x)))),values,mean:freeze(mean),seed,steps});
}
