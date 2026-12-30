// POST Optical Printer · bounded first implementation; no additional clock or decoder.
// Original code, MIT under the SIMON repository licence.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const unit=x=>Number.isFinite(x)?clamp(x):0;
const modes=Object.freeze(['lens','ribbon','fold','material','flight']);
const def=Object.freeze({version:1,preset:'off',warpMode:'lens',wear:0,warp:0,exposure:0,graft:0,response:0,seed:77});
const P={
 off:{},
 daylight:{warpMode:'lens',wear:.28,warp:.12,exposure:.17,graft:.28,response:.25},
 contact:{warpMode:'material',wear:.65,warp:.22,exposure:.28,graft:.38,response:.35},
 night:{warpMode:'lens',wear:.4,warp:.2,exposure:.52,graft:.36,response:.25},
 collage:{warpMode:'fold',wear:.48,warp:.5,exposure:.27,graft:.35,response:.48},
 ribbon:{warpMode:'ribbon',wear:.22,warp:.68,exposure:.14,graft:.22,response:.56},
 flight:{warpMode:'flight',wear:.18,warp:.72,exposure:.14,graft:.14,response:.25}
};
export const opticalPresets=Object.freeze(Object.keys(P));
export const opticalModes=modes;
export const opticalDefault=def;
export function opticalPreset(preset,seed=77){
 if(!Object.hasOwn(P,preset))throw Error('Unknown optical look');
 return restoreOptical({...def,...P[preset],preset,seed});
}
export function restoreOptical(raw=def){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.version!==1||!opticalPresets.includes(raw.preset)||!modes.includes(raw.warpMode)||!Number.isInteger(raw.seed)||raw.seed<0||raw.seed>0xffffffff)throw Error('Invalid optical look');
 if(Object.keys(raw).some(k=>!Object.hasOwn(def,k)))throw Error('Unknown optical parameter');
 for(const k of ['wear','warp','exposure','graft','response'])if(!Number.isFinite(raw[k])||raw[k]<0||raw[k]>1)throw Error('Invalid optical '+k);
 return Object.freeze(Object.fromEntries(Object.keys(def).map(k=>[k,raw[k]])));
}
export const validOptical=raw=>{try{if(raw===undefined)return false;restoreOptical(raw);return true}catch{return false}};
export function sameOptical(a=def,b=def){return Object.keys(def).every(k=>a[k]===b[k])}
// Supplied frames must be admitted by the host. This is a mapping, not a tempo/beat tracker.
export function earsOptical(frame){
 if(frame?.kind!=='post.ears.v1'||frame.silent)return {energy:0,attack:0,brightness:0,texture:0,width:0,novelty:0};
 const m=frame.measured??{},e=frame.estimated??{};
 return {energy:unit(e.energyFast??m.level),attack:unit(e.pulse),brightness:clamp(Math.log2(1+Math.max(0,m.centroidHz||0)/80)/7),texture:unit(m.flatness),width:unit(m.width),novelty:unit(e.novelty)};
}
const lin=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const gamma=x=>x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055;
function lab(r,g,b){
 r=lin(r);g=lin(g);b=lin(b);
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
}
function rgb(L,a,b){
 const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
 return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(v=>Math.round(clamp(gamma(v))*255));
}
const colour=v=>'rgb('+rgb(...v).join(',')+')';
// Bounded descriptor of a 64x36 proxy. Quantile bands preserve rare highlight/ground
// roles; all averages are in OKLab, not gamma-coded RGB. It is not a segmentation model.
export function describePixels(rgba,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>4096||rgba.length!==w*h*4)throw Error('Invalid optical proxy');
 const pixels=[],rows=new Float32Array(h),cols=new Float32Array(w),ys=new Float32Array(w*h),valid=new Uint8Array(w*h);
 for(let i=0;i<w*h;i++){if(rgba[i*4+3]<128)continue;const v=lab(rgba[i*4]/255,rgba[i*4+1]/255,rgba[i*4+2]/255);pixels.push(v);ys[i]=v[0];valid[i]=1}
 if(!pixels.length)return null;
 pixels.sort((a,b)=>a[0]-b[0]);
 const palette=Array.from({length:6},(_,i)=>{
  const from=Math.min(pixels.length-1,Math.floor(i*pixels.length/6)),to=Math.max(from+1,Math.floor((i+1)*pixels.length/6)),sum=[0,0,0];
  for(let k=from;k<to;k++)for(let j=0;j<3;j++)sum[j]+=pixels[k][j];
  return sum.map(x=>x/(to-from));
 });
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;if(!valid[i])continue;
  const dx=x>0&&valid[i-1]?Math.abs(ys[i]-ys[i-1]):0,dy=y>0&&valid[i-w]?Math.abs(ys[i]-ys[i-w]):0;
  rows[y]+=dx+dy;cols[x]+=dx+dy;
 }
 const norm=arr=>{const max=Math.max(...arr,.0001);return Array.from(arr,x=>x/max)};
 return {palette:palette.map(colour),roles:{ground:colour(palette[0]),wash:colour(palette[2]),subject:colour(palette[3]),highlight:colour(palette[5])},edgeRows:norm(rows),edgeCols:norm(cols)};
}
export function describeFrame(frame,canvas){
 const c=canvas.getContext('2d',{willReadFrequently:true});canvas.width=64;canvas.height=36;
 c.clearRect(0,0,64,36);c.drawImage(frame,0,0,64,36);
 return describePixels(c.getImageData(0,0,64,36).data,64,36);
}
function hash(seed,n){let x=(seed^Math.imul(n|0,0x9e3779b1))>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296}
export function opticalPlan(config,seconds,input={}){
 const c=restoreOptical(config),t=Number.isFinite(seconds)?Math.max(0,seconds):0;
 const e=unit(input.energy)*c.response,p=unit(input.attack)*c.response,b=unit(input.brightness),n=unit(input.texture),w=unit(input.width)*c.response;
 // No alternating full-frame positives/negatives, strobe, or hard flash.
 return {warp:clamp(c.warp*(.72+.28*e)+.10*p),wear:clamp(c.wear*(.85+.15*n)),exposure:clamp(c.exposure*(.85+.15*e)),graft:c.graft,phase:t*(.32+.08*c.warp),warmth:1-b,
  pan:w,gateX:(Math.sin(t*1.83)*.65+Math.sin(t*.41)*.35)*c.wear*2,gateY:Math.sin(t*1.17)*c.wear*1.3,
  seedFrame:Math.floor(t*12),seed:c.seed};
}
// Spatial transfer on existing admitted image; no allocation/readback at movie rate.
// Logical surface is 640x360 for the first POST slice. Flight uses nested planes,
// not a simulation of 3D camera/perspective or a new renderer.
export function printOptical(ctx,source,config,seconds,input={},descriptor=null){
 if(config.preset==='off'){ctx.drawImage(source,0,0,640,360);return}
 const p=opticalPlan(config,seconds,input),W=640,H=360,mode=config.warpMode;
 ctx.save();
 try{
  ctx.fillStyle=descriptor?.roles.ground??'#151211';ctx.fillRect(0,0,W,H);
  ctx.translate(p.gateX,p.gateY);ctx.drawImage(source,-2,-2,W+4,H+4);
  if(p.warp>.001){
   if(mode==='flight'){
    // A continuous zoom phase repeats the actual picture at successive depth planes.
    // Smooth opacity at near/far boundary; bounded plane count and angular velocity.
    const z=p.phase%1,travel=p.warp;
    for(let i=7;i>=0;i--){
     const depth=(i+z)/8,scale=.12+Math.pow(1-depth,2)*(.96+.16*travel);
     const fade=Math.min(1,depth*10,(1-depth)*10);
     ctx.save();ctx.translate(W*(.5+.13*travel*Math.sin(p.phase*.73)),H*(.5+.10*travel*Math.cos(p.phase*.56)));
     ctx.rotate(.15*travel*Math.sin(p.phase*.66+depth*3));ctx.globalAlpha=fade*(.35+.55*travel);
     ctx.drawImage(source,-W*scale/2,-H*scale/2,W*scale,H*scale);ctx.restore();
    }
   }else{
    const band=12,rows=H/band;
    for(let i=0;i<rows;i++){
     const y=i*band,rel=(i+.5)/rows*2-1,edge=descriptor?.edgeRows[Math.min(descriptor.edgeRows.length-1,Math.floor(i/rows*descriptor.edgeRows.length))]??.4;
     const angle=p.phase+rel*3,shift=mode==='ribbon'?Math.sin(angle)*52*p.warp:mode==='material'?Math.sin(p.phase+rel*9)*edge*63*p.warp:mode==='fold'?Math.sin(angle*1.3)*24*p.warp:0;
     const scale=mode==='lens'?1+.38*p.warp*(1-rel*rel):1.08+.08*p.warp;
     const dw=W*scale,dx=(W-dw)/2+shift;
     if(mode==='fold'&&i%4>=2){ctx.save();ctx.translate(W,0);ctx.scale(-1,1);ctx.drawImage(source,0,y,W,band,dx,y,dw,band+1);ctx.restore()}
     else ctx.drawImage(source,0,y,W,band,dx,y,dw,band+1);
    }
   }
  }
  if(p.exposure>.002){ctx.globalCompositeOperation='screen';ctx.globalAlpha=p.exposure*.23;ctx.drawImage(source,-p.warp*15,-p.warp*8,W+p.warp*30,H+p.warp*16);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1}
  if(p.graft>.001&&descriptor){ctx.globalCompositeOperation='soft-light';ctx.globalAlpha=.24*p.graft;ctx.fillStyle=descriptor.roles.wash;ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'}
  if(p.wear>.001){
   const vignette=ctx.createRadialGradient(W/2,H/2,H*.15,W/2,H/2,W*.58);vignette.addColorStop(0,'rgba(18,12,8,0)');vignette.addColorStop(1,'rgba(18,12,8,'+(.35*p.wear)+')');ctx.fillStyle=vignette;ctx.fillRect(0,0,W,H);
   // Low-amplitude sparse surface grain; seed/frame are explicit and reproducible.
   for(let i=0;i<160;i++){const q=p.seedFrame*512+i*3,x=hash(p.seed,q)*W,y=hash(p.seed,q+1)*H;ctx.fillStyle=hash(p.seed,q+2)>.5?'white':'black';ctx.globalAlpha=.045*p.wear;ctx.fillRect(x,y,1.5,1.5)}
   ctx.globalAlpha=.12*p.wear;ctx.fillStyle='#e6d4b7';const x=hash(p.seed,Math.floor(seconds*.65))*W;ctx.fillRect(x,0,.6,H);
  }
 }finally{ctx.restore()}
}
