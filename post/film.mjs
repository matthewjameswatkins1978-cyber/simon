// Indices refer to the shared 24 fps proxy. No private decoder or timer.
export const whole=Object.freeze({parts:1,slice:0,mode:'loop',speed:1})
export const speeds=Object.freeze([.25,.5,1,2,4])
export const modes=Object.freeze(['loop','bounce','beat','bar'])
export const divisions=Object.freeze([1,4,8,16])
export function validClip(c){
 return !!c&&divisions.includes(c.parts)&&Number.isInteger(c.slice)&&c.slice>=0&&c.slice<c.parts&&modes.includes(c.mode)&&speeds.includes(c.speed)
}
export function clipFor(c=whole,length){
 if(!validClip(c)||c.parts>length)throw Error('Slice outside prepared movie')
 const {parts,slice,mode,speed}=c
 return Object.freeze({parts,slice,mode,speed})
}
export function bounds(c,length){
 const start=Math.floor(length*c.slice/c.parts)
 return {start,end:Math.floor(length*(c.slice+1)/c.parts)}
}
export function sameClip(a,b){
 return a.parts===b.parts&&a.slice===b.slice&&a.mode===b.mode&&a.speed===b.speed
}
const mod=(n,d)=>(n%d+d)%d
export function frameAt(c,length,index,origin,offset,direction){
 const {start,end}=bounds(c,length),n=end-start
 if(n<=1)return start
 const reset=c.mode==='beat'?12:c.mode==='bar'?48:0
 const elapsed=reset?index-Math.max(origin,index-index%reset):index-origin
 const first=reset&&index-index%reset>origin?0:offset
 const step=first+direction*Math.floor(elapsed*c.speed)
 if(c.mode==='bounce')return start+n-1-Math.abs(mod(step,2*(n-1))-(n-1))
 return start+mod(step,n)
}
export function filmPanel(doc,send,read){
 const $=id=>doc.getElementById(id)
 let key
 function sync(){
   const {asset,clip}=read()
   if(!asset)return
   const n=asset.frames.length
   for(const id of ['parts','mode','speed']){
     $(id).value=clip[id]
     $(id).disabled=n===1
   }
   for(const o of $('parts').options)o.disabled=+o.value>n
   const range=bounds(clip,n)
   $('clipInfo').textContent=n===1?'Still image':((asset.start||0)+range.start/24).toFixed(2)+' – '+((asset.start||0)+range.end/24).toFixed(2)+' s'
   if(key!==asset.id+'|'+clip.parts){
     key=asset.id+'|'+clip.parts
     const strip=$('slices')
     strip.replaceChildren()
     strip.style.gridTemplateColumns='repeat('+Math.min(8,clip.parts)+',1fr)'
     for(let i=0;i<clip.parts;i++){
       const b=doc.createElement('button'),canvas=doc.createElement('canvas')
       canvas.width=96;canvas.height=54
       const frame=Math.floor(i*n/clip.parts)
       canvas.getContext('2d').drawImage(asset.frames[frame],0,0,96,54)
       b.append(canvas);b.title='Slice '+(i+1)+' · frame '+(frame+1)
       b.setAttribute('aria-label',b.title)
       b.onclick=()=>send('clip',{...read().clip,slice:i})
       strip.append(b)
     }
   }
   Array.from($('slices').children).forEach((b,i)=>b.classList.toggle('active',clip.slice===i))
 }
 for(const id of ['parts','mode','speed'])$(id).onchange=e=>{
   const clip={...read().clip,[id]:id==='mode'?e.target.value:+e.target.value}
   if(id==='parts')clip.slice=0
   send('clip',clip)
 }
 return sync
}
export function bindHand(doc,send){
 const $=id=>doc.getElementById(id),pad=$('handPad')
 let held=null,drag=null
 function release(){
   if(held){held=null;send('punch','off')}
   drag=null;pad.value=0
 }
 for(const id of ['roll','punch']){
   const b=$(id)
   b.onpointerdown=e=>{
     if(held||e.button!==0)return
     e.preventDefault();b.setPointerCapture(e.pointerId)
     held=b;send('punch',id)
   }
   b.onkeydown=e=>{
     if(e.key===' '||e.key==='Enter'){
       e.preventDefault()
       if(!held&&!e.repeat){held=b;send('punch',id)}
     }
   }
   b.onkeyup=e=>{if((e.key===' '||e.key==='Enter')&&held===b)release()}
   b.onlostpointercapture=b.onpointerup=b.onpointercancel=b.onblur=()=>{if(held===b)release()}
 }
 const move=delta=>send('hand',{target:$('handTarget').value,delta})
 pad.onpointerdown=e=>{
   if(e.button!==0||drag)return
   e.preventDefault();pad.focus();pad.setPointerCapture(e.pointerId)
   drag={x:e.clientX,id:e.pointerId}
 }
 pad.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return
   const dx=Math.max(-1,Math.min(1,(e.clientX-drag.x)/pad.clientWidth))
   drag.x=e.clientX
   if(dx){pad.value=Number(pad.value)+dx*100;move(dx)}
 }
 pad.onlostpointercapture=pad.onpointerup=pad.onpointercancel=()=>{drag=null;pad.value=0}
 pad.oninput=()=>{if(!drag){move(+pad.value/100);pad.value=0}}
 doc.defaultView.addEventListener('blur',release)
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)release()})
}

// Merge overlapping chord gates into a bounded set of visible film voices.
// Middle C starts slice 1, matching the sampler. Repeated notes retrigger.
export function filmVoices(clip,length,index,steps,step,held){
 const {start,end}=bounds(clip,length),count=Math.min(16,end-start)
 const active=new Map()
 const note=(key,velocity,age)=>{
  const slice=mod(key-60,count)
  const lo=start+Math.floor(slice*(end-start)/count)
  const hi=start+Math.floor((slice+1)*(end-start)/count)
  active.delete(key)
  active.set(key,{key,velocity,slice,frame:lo+mod(Math.floor(age*clip.speed),hi-lo)})
 }
 if(held){
  for(const [key,velocity] of held)note(key,velocity,index)
 }else{
  for(let i=Math.max(0,step-15);i<=step;i++){
   const chord=steps[i%16]
   if(i+chord.gate<=step)continue
   for(const n of chord.notes)note(n.key,n.velocity,Math.max(0,index-3*i))
  }
 }
 return [...active.values()].slice(-8)
}
export function filmBlend(ctx,frames,bed,voices){
 ctx.drawImage(bed,0,0)
 if(!voices.length)return ctx.canvas
 let sum=0,peak=0
 for(const v of voices){sum+=v.velocity;peak=Math.max(peak,v.velocity)}
 // The bed keeps running under the notes. Normalising prevents stacked
 // notes from blowing out the image and makes the blend order independent.
 let weight=sum*(127/peak-1)
 for(const v of voices){
  weight+=v.velocity;ctx.globalAlpha=v.velocity/weight
  ctx.drawImage(frames[v.frame],0,0)
 }
 ctx.globalAlpha=1
 return ctx.canvas
}
