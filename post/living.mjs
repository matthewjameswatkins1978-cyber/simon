import {recipes as originals} from './plates.js'
// Original performance plates. Each generator supplies bounded polygons to
// Living Ink's existing spatial matching and colour sampler.
export const instruments={
 synth_delta:'Delta threads', synth_fault:'Fault lines', synth_lens:'Gravity well',
 synth_facet:'Facet bloom', synth_silk:'Silk tide'
}
export function synthScene(id){
 const elements=[],tau=2*Math.PI
 const {sin,cos}=Math
 function mark(points,fill,opacity=1){
   elements.push({shape:'polygon',points:points.map(([x,y])=>({x,y})),fill,opacity})
 }
 const dark='#182441',red='#e54938',blue='#2152a5'
 if(id==='synth_delta'){
   for(let j=0;j<46;j++){
     const f=j/45
     function y(x){return 30+f*125+24*sin(.022*x+f*4)+13*cos(.037*x-3*f)+9*sin(7*f)}
     for(let i=0;i<5;i++){
       const p=Array.from({length:8},(_,k)=>{const x=64*(i+k/7);return [x,y(x)]})
       mark([...p,...p.slice().reverse().map(([x,v])=>[x,v+.65+1.25*f*f])],j%7?dark:red,.85)
     }
   }
 }else if(id==='synth_fault'){
   let seed=274
   const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
   for(let j=0;j<54;j++){
     const y=j*3.3,w=24+98*(1+sin(j*.31))*.5
     for(let i=0;i<5;i++){
       const x=150+35*sin(j*.15)+(rand()*2-1)*w,a=2+rand()*42,h=.4+rand()*3
       mark([[x,y],[x+a,y],[x+a,y+h],[x,y+h]],i%2?dark:red,.45+rand()*.55)
     }
   }
 }else if(id==='synth_lens'){
   for(let j=0;j<21;j++)for(let i=0;i<12;i++){
     function arc(r,k){
       const a=tau*(i+k/7)/12
       return [160+1.72*r*cos(a)+12*sin(r*.09),90+r*sin(a)+6*cos(.08*r)]
     }
     const r=6+j*4
     mark(Array.from({length:16},(_,k)=>k<8?arc(r,k):arc(r+1.8,15-k)),j%4?dark:blue)
   }
 }else if(id==='synth_facet'){
   for(let i=0;i<12;i++)for(let j=0;j<8;j++)for(const sign of [-1,1]){
     function at(r,t){const a=tau*(i+sign*t)/12;return [160+r*cos(a),90+r*sin(a)]}
     const r=5+j*10
     mark([at(r,0),at(r+9,.17),at(r+16,.46),at(r+3,.36)],j%2?red:blue,.92)
   }
 }else if(id==='synth_silk'){
   for(let j=0;j<22;j++)for(let i=0;i<8;i++){
     function edge(n,k){
       const x=40*(i+k/7)
       return [x,7*n+21*sin(x*.026+n*.24)+12*cos(x*.04-n*.19)+6*sin(x*.061+n*.12)]
     }
     mark(Array.from({length:16},(_,k)=>k<8?edge(j,k):edge(j+.89,15-k)),[dark,blue,red][j%3])
   }
 }else throw Error('Unknown instrument')
 return {elements,background:'#fff1d8'}
}

const recipes={...originals,...Object.fromEntries(Object.entries(instruments).map(([id,name])=>[id,[name,()=>synthScene(id)]]))}

export const names=Object.freeze(Object.keys(recipes))
export const label=id=>recipes[id]?.[0]??'Pigment'
export const cycles=Object.freeze([0,.25,.5,1,2,4,8,16,'music'])
export const initialFX=Object.freeze({enabled:true,from:'geometry_opart',to:'ink_guilloche_family',morph:0,period:16,variation:0,motion:.56,cycle:8,phase:0,palette:'night',sensitivity:.8})
export function validFX(x){
 return !!x&&typeof x.enabled==='boolean'&&names.includes(x.from)&&names.includes(x.to)
 &&[x.morph,x.motion,x.phase].every(v=>Number.isFinite(v)&&v>=0&&v<=1)
 &&(x.sensitivity===undefined||Number.isFinite(x.sensitivity)&&x.sensitivity>=0&&x.sensitivity<=1)
 &&(x.period===undefined||[2,4,8,16,32].includes(x.period))
 &&(x.variation===undefined||Number.isInteger(x.variation)&&x.variation>=0&&x.variation<=99)
 &&cycles.includes(x.cycle)&&['night','paper','source'].includes(x.palette)
}
export function restoreFX(fx){
 if(fx===undefined)return {...initialFX,enabled:false}
 if(!validFX(fx))throw Error('Invalid graphics settings')
 return Object.fromEntries(Object.keys(initialFX).map(k=>[k,fx[k]??initialFX[k]]))
}
const tau=2*Math.PI
export const advanceAt=(cycle,beat,music)=>cycle==='music'?music:cycle?beat/(4*cycle):0
export const phaseAt=(fx,beat,music=0)=>fx.cycle?(fx.phase+advanceAt(fx.cycle,beat,music))%1:0
export const morphAt=(fx,beat,music=0)=>fx.cycle?.5-.5*Math.cos(tau*phaseAt(fx,beat,music)):fx.morph
const N=16
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))
const clamp=x=>Math.max(0,Math.min(1,x))
const lerp=(a,b,t)=>a+(b-a)*t
const cache=new Map()
const colors={
 synth_delta:['#75ffe3','#41a6ff','#e8faff'],synth_fault:['#ff446b','#ffb52a','#7df7ff'],
 synth_lens:['#7973ff','#6fe7ff','#fff9be'],synth_facet:['#f966ab','#ffbf65','#8eeaff'],
 synth_silk:['#ca84ff','#4e8bff','#4fffc7'],
 geometry:['#68fee5','#658cff','#ffa578'],ink:['#ffce8a','#fb6a70','#ae89ff'],
 press:['#ff605d','#ffc251','#39edd7'],pigment:['#82dfde','#7487ff','#f684d1'],
 pixel:['#ff466e','#ffe077','#56eff1'],field:['#85ec90','#33dde6','#4277ff'],
 optics:['#fff6bd','#6aafff','#fa7089'],vector:['#f9a95d','#fb7567','#78efff']
}
function shade(palette,q){
 const n=clamp(q)*2,i=Math.min(1,Math.floor(n))
 return rgb(palette[i]).map((v,k)=>lerp(v,rgb(palette[i+1])[k],n-i))
}
// A stroke becomes a narrow closed ribbon. Curved strokes are split along their
// length so matching many small marks to a single curve stays spatially local.
function ribbon(points,width){
 const lo=[],hi=[]
 for(let i=0;i<points.length;i++){
   const [x,y]=points[i],p=points[Math.max(0,i-1)],q=points[Math.min(points.length-1,i+1)]
   const dx=q[0]-p[0],dy=q[1]-p[1],t=width*.5/(Math.hypot(dx,dy)||1)
   lo.push([x+dy*t,y-dx*t]);hi.push([x-dy*t,y+dx*t])
 }
 return lo.concat(hi.reverse())
}
function outline(e){
 const {x,y,width:w,height:h}=e
 if(e.shape==='rect')return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
 if(e.shape==='circle')return Array.from({length:N},(_,j)=>[e.cx+e.r*Math.cos(j*tau/N),e.cy+e.r*Math.sin(j*tau/N)])
 if(e.shape==='line')return [[e.x1,e.y1],[e.x2,e.y2]]
 return e.points.map(p=>[p.x,p.y])
}
function canonical(points){
 let area=0,start=0
 for(let i=0;i<points.length;i++){
   const p=points[i],q=points[(i+1)%points.length]
   area+=p[0]*q[1]-q[0]*p[1]
   if(p[0]+p[1]*.33<points[start][0]+points[start][1]*.33)start=i
 }
 // Preserve exact corners, inserting samples on longer edges.
 const p=Array.from({length:Math.min(N,points.length)},(_,i)=>points[(start+points.length+(area<0?-1:1)*Math.floor(i*points.length/Math.min(N,points.length)))%points.length])
 while(p.length<N){
   let j=0,d=-1
   for(let i=0;i<p.length;i++){
     const a=p[i],b=p[(i+1)%p.length],v=(a[0]-b[0])**2+(a[1]-b[1])**2
     if(v>d){j=i;d=v}
   }
   const a=p[j],b=p[(j+1)%p.length]
   p.splice(j+1,0,[(a[0]+b[0])/2,(a[1]+b[1])/2])
 }
 return p
}
function spread(v){v&=255;v=(v|v<<4)&3855;v=(v|v<<2)&13107;return (v|v<<1)&21845}
export function plate(id){
 if(cache.has(id))return cache.get(id)
 const scene=recipes[id][1](),marks=[]
 for(const e of scene.elements){
   const p=outline(e)
   if(e.fill!=='none'&&p.length>=3)marks.push({p,e})
   else{
     if(e.shape==='rect'||e.shape==='polygon')p.push(p[0])
     for(let j=0;j<p.length-1;j+=7)
       marks.push({p:ribbon(p.slice(j,j+8),Math.max(.95,e.strokeWidth)),e})
   }
 }
 if(!marks.length||marks.length>600)throw Error('Unsupported plate '+id)
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
 for(const {p} of marks)for(const [x,y] of p){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 const scale=Math.min(608/(x1-x0),330/(y1-y0))
 const family=instruments[id]?id:id.split('_')[0],palette=colors[family]
 for(const m of marks){
   const path=canonical(m.p),data=new Float32Array(2*N)
   let x=0,y=0
   for(let i=0;i<N;i++){
     x+=data[2*i]=320+(path[i][0]-(x0+x1)/2)*scale
     y+=data[2*i+1]=180+(path[i][1]-(y0+y1)/2)*scale
   }
   m.x=x/=N;m.y=y/=N
   m.key=spread(x*.398)|spread(y*.708)<<1
   m.paper=rgb(m.e.fill!=='none'?m.e.fill:m.e.stroke)
   m.night=shade(palette,.48+.21*Math.sin(.017*x+.012*y)+.3*Math.cos(.019*y-.007*x))
   if(['press_riso','pixel_plasma','press_screen','geometry_bauhaus','optics_prism'].includes(id))m.night=m.paper
   m.alpha=clamp(m.e.opacity)
   m.data=data;delete m.p;delete m.e
 }
 marks.sort((a,b)=>a.key-b.key)
 const output={marks,family,background:scene.background==='none'?[246,238,222]:rgb(scene.background)}
 cache.set(id,output)
 return output
}
// Pair ordered marks using proportional ranks. Correct coverage when a mark
// needs several partners. Endpoints render once, in the same order either way.
const pairs=new Map()
function pair(a,b){
 const key=a+'|'+b
 if(pairs.has(key))return pairs.get(key)
 const A=plate(a).marks,B=plate(b).marks,n=Math.max(A.length,B.length)
 const table=Array.from({length:n},(_,i)=>{
   const get=arr=>{
     const k=Math.floor(i*arr.length/n),m=arr[k]
     const copies=Math.ceil((k+1)*n/arr.length)-Math.ceil(k*n/arr.length)
     return {m,alpha:1-(1-m.alpha)**(1/copies)}
   }
   return [get(A),get(B)]
 })
 if(pairs.size>=8)pairs.delete(pairs.keys().next().value)
 pairs.set(key,table)
 return table
}
export function prepareFX(fx){if(fx.enabled)pair(fx.from,fx.to)}
function color(a,b,t){
 return 'rgb('+Math.round(lerp(a[0],b[0],t))+','+Math.round(lerp(a[1],b[1],t))+','+Math.round(lerp(a[2],b[2],t))+')'
}
function move(out,family,d,t,amount){
 const {sin,cos}=Math
 for(let i=0;i<2*N;i+=2){
   const x=d[i]-320,y=d[i+1]-180
   let u=0,v=0
   if(family==='synth_delta'){
     u=amount*13*sin(t+y*.024)
     v=amount*(29*sin(.018*x+t)+16*cos(.032*x-2*t+.012*y))
   }else if(family==='synth_fault'){
     u=amount*(46*sin(.058*y+t)+18*sin(.29*y+4*t)+14*cos(.11*y-3*t))
     v=amount*8*sin(t+.028*y)
   }else if(family==='synth_lens'){
     const r=Math.hypot(x*.58,y),q=amount*.16*sin(.062*r-2*t)
     u=x*q+amount*22*cos(t+.021*r);v=y*q+amount*16*sin(t-.017*r)
   }else if(family==='synth_facet'){
     const r=Math.hypot(x,y),a=amount*(.35*sin(t)+.23*sin(.045*r-2*t))
     const mag=1+amount*.13*cos(2*t-.055*r)
     u=mag*(x*Math.cos(a)-y*Math.sin(a))-x
     v=mag*(x*Math.sin(a)+y*Math.cos(a))-y
   }else if(family==='synth_silk'){
     u=amount*24*sin(.019*y+t+.006*x)
     v=amount*(22*cos(.018*x-t)+14*sin(.024*y+2*t+.012*x))
   }else if(family==='geometry'||family==='ink'||family==='field'){
     const r=Math.sqrt(x*x+y*y)
     const theta=amount*((family==='ink'?.28:.45)*Math.sin(t+.023*r)+(family==='field'?.4:.12)*Math.sin(2*t-.014*y))
     const mag=1+amount*.105*Math.cos(.036*r-2*t)
     u=mag*(x*Math.cos(theta)-y*Math.sin(theta))-x
     v=mag*(x*Math.sin(theta)+y*Math.cos(theta))-y
   }else if(family==='optics'){
     const q=amount*.19*Math.sin(.013*x+.02*y-t)
     u=x*q+amount*14*Math.sin(t);v=y*q
   }else if(family==='pixel'){
     u=amount*(23*Math.sin(t+.042*y)+8*Math.sin(.023*x-2*t))
     v=amount*16*Math.cos(.026*x+t)
   }else{
     const drift=family==='pigment'?36:17
     u=amount*drift*Math.sin(.026*y-t+Math.sin(.018*x+t))
     v=amount*drift*.7*Math.cos(.02*x+t-.011*y)
   }
   out[i]=320+x+u;out[i+1]=180+y+v
 }
}
const resultA=new Float32Array(N*2),resultB=new Float32Array(N*2)
export function surface(scale=1){
 const canvas=document.createElement('canvas');canvas.width=640*scale;canvas.height=360*scale
 const c=canvas.getContext('2d')
 const sample=document.createElement('canvas');sample.width=80;sample.height=45
 const s=sample.getContext('2d',{willReadFrequently:true})
 return (fx,beat,image,signal=null)=>{
   const [low,mid,high]=signal?.bands??[0,0,0],response=fx.cycle==='music'?fx.sensitivity:signal?.response??0
   const zoom=1+response*((low-.42)*.34+(signal?.groove?.pulse??0)*.095)
   const bend=fx.motion*(1+response*(mid-.4)*.97)
   const t=morphAt(fx,beat,signal?.music),period=fx.period??16,time=tau*((beat%period)/period+(fx.variation??0)*.61803398875)
   const a=plate(fx.from),b=plate(fx.to)
   const table=pair(fx.from,fx.to)
   c.setTransform(scale,0,0,scale,0,0);c.globalAlpha=1;c.fillStyle=fx.palette==='paper'?color(a.background,b.background,t):'#080c1c'
   c.fillRect(0,0,640,360)
   let pixels
   if(fx.palette==='source'){
     s.clearRect(0,0,80,45);s.drawImage(image,0,0,80,45)
     pixels=s.getImageData(0,0,80,45).data
     c.globalAlpha=.17;c.drawImage(image,0,0)
   }
   if(signal){
     c.translate(320,180);c.rotate((mid-low)*response*.2);c.scale(zoom,zoom);c.translate(-320,-180)
   }
   for(const [l,r] of table){
     const p=l.m,q=r.m
     move(resultA,a.family,p.data,time,bend)
     if(p!==q)move(resultB,b.family,q.data,time,bend)
     else resultB.set(resultA)
     let intensity=1-response*.23*(1-high)
     if(pixels){
       const ix=Math.min(79,Math.max(0,Math.floor(lerp(p.x,q.x,t)/8)))
       const iy=Math.min(44,Math.max(0,Math.floor(lerp(p.y,q.y,t)/8)))
       const k=(iy*80+ix)*4
       const red=pixels[k],green=pixels[k+1],blue=pixels[k+2]
       c.fillStyle='rgb('+(25+red*1.5)+','+(28+green*1.5)+','+(31+blue*1.5)+')'
       intensity=.5+.5*(red+green+blue)/765
     }else c.fillStyle=color(p[fx.palette],q[fx.palette],t)
     c.globalAlpha=lerp(l.alpha,r.alpha,t)*intensity
     const spark=high*response*3
     const dx=spark*Math.sin(time*4+p.y*.064),dy=spark*Math.cos(q.x*.05-time*4)
     c.beginPath()
     for(let j=0;j<N*2;j+=2)c.lineTo(dx+lerp(resultA[j],resultB[j],t),dy+lerp(resultA[j+1],resultB[j+1],t))
     c.closePath();c.fill()
   }
   return canvas
 }
}
