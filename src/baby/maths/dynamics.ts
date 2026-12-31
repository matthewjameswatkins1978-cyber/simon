// Pure, bounded dynamics. Index 0 is always the supplied initial condition.
import { DataBoundaryError } from "../../core/data.js";

function range(n: number, name: string, lo: number, hi: number, integer=false) {
  if (!(n>=lo && n<=hi) || (integer && !Number.isInteger(n)))
    throw new DataBoundaryError("RANGE", name+" must be "+(integer?"an integer ":"")+"in ["+lo+", "+hi+"]");
}
export function logistic(initial: number, rate: number, steps: number) {
  range(initial,"initial",0,1);
  range(rate,"rate",0,4);
  range(steps,"steps",1,1024,true);
  const values=[initial];
  let x=initial;
  for(let i=0;i<steps;i++){
    x=rate*x*(1-x);
    values.push(x);
  }
  return Object.freeze({values:Object.freeze(values),final:x,rate,steps});
}

// Classical RK4. rho varies, sigma = 10 and beta = 8/3.
export function lorenz(x: number,y: number,z: number,rho: number,dt: number,steps: number) {
  range(x,"x",-50,50);
  range(y,"y",-50,50);
  range(z,"z",-50,50);
  range(rho,"rho",0,50);
  range(dt,"dt",0.0001,0.025);
  range(steps,"steps",1,768,true);
  const xs=[x],ys=[y],zs=[z];
  function derivative(a: number,b: number,c: number) {
    return [10*(b-a),a*(rho-c)-b,a*b-(8/3)*c] as const;
  }
  for(let i=0;i<steps;i++){
    const [u,v,w]=derivative(x,y,z);
    const [a,b,c]=derivative(x+dt*u/2,y+dt*v/2,z+dt*w/2);
    const [d,e,f]=derivative(x+dt*a/2,y+dt*b/2,z+dt*c/2);
    const [g,h,j]=derivative(x+dt*d,y+dt*e,z+dt*f);
    x+=dt*(u+2*a+2*d+g)/6;
    y+=dt*(v+2*b+2*e+h)/6;
    z+=dt*(w+2*c+2*f+j)/6;
    if(![x,y,z].every(Number.isFinite))throw new DataBoundaryError("NON_FINITE","Reduce dt");
    xs.push(x);ys.push(y);zs.push(z);
  }
  return Object.freeze({xs:Object.freeze(xs),ys:Object.freeze(ys),zs:Object.freeze(zs),dt,rho,steps});
}

export function cells(rule: number,width: number,seed: string,steps: number,wrap: boolean) {
  range(rule,"rule",0,255,true);
  range(width,"width",3,191,true);
  range(steps,"steps",1,127,true);
  if(typeof seed!=="string" || seed.length>width || !/^[01]+$/.test(seed))
    throw new DataBoundaryError("BAD_INPUT","Use a non-empty string of 0 and 1 no wider than width");
  if(typeof wrap!=="boolean")throw new DataBoundaryError("BAD_INPUT","wrap must be boolean");
  const left=Math.floor((width-seed.length)/2);
  let row="0".repeat(left)+seed+"0".repeat(width-left-seed.length);
  const rows=[row], counts=[row.split("1").length-1];
  for(let t=0;t<steps;t++){
    let next="", count=0;
    const padded=(wrap?row[width-1]!:"0")+row+(wrap?row[0]!:"0");
    for(let i=0;i<width;i++){
      const index=4*Number(padded[i])+2*Number(padded[i+1])+Number(padded[i+2]);
      const alive=(rule>>index)&1;
      next+=alive;
      count+=alive;
    }
    row=next;
    rows.push(row);counts.push(count);
  }
  return Object.freeze({rows:Object.freeze(rows),counts:Object.freeze(counts),width,steps,rule,wrap});
}

// All oscillators see the same old mean field before any phase advances.
export function synchrony(frequencies: readonly number[], phases: readonly number[], coupling: number, dt: number, steps: number) {
  const n=frequencies.length;
  range(n,"oscillators",2,32,true);
  range(steps,"steps",1,512,true);
  range(coupling,"coupling",0,10);
  range(dt,"dt",0.001,0.05);
  if(n!==phases.length || n*steps>4096)
    throw new DataBoundaryError("RANGE","Match list lengths and keep oscillators times steps <= 4096");
  for(const w of frequencies)range(w,"angular frequency",-10,10);
  for(const p of phases)range(p,"phase",-100,100);
  const angles=[...phases],order:number[]=[];
  for(let t=0;t<=steps;t++){
    let x=0,y=0;
    for(const a of angles){x+=Math.cos(a);y+=Math.sin(a);}
    x/=n;y/=n;
    order.push(Math.min(1,Math.hypot(x,y)));
    if(t===steps)break;
    for(let i=0;i<n;i++){
      const a=angles[i]!;
      angles[i]=a+dt*(frequencies[i]!+coupling*(y*Math.cos(a)-x*Math.sin(a)));
    }
  }
  return Object.freeze({order:Object.freeze(order),phases:Object.freeze(angles),steps,dt,coupling});
}
