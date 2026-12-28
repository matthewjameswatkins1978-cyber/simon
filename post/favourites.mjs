import {channels} from './returns.mjs'

// Only stable, absolute parameters belong here. Never point at "current row".
export const favourites=new Map()
const add=(id,label,selector,read,write,min=0,max=100)=>favourites.set(id,{id,label,selector,read,write,min,max})
for(const key of ['blend','detune','sub','cutoff','resonance','env','decay','drive','glide','gate'])
 add('bass.'+key,'Bass · '+key,'#smBass'+key,s=>s.patch.bass[key],(value,gesture)=>['patch',{op:'bass',value:{[key]:value},gesture,grid:0}])
for(let slot=0;slot<4;slot++)
 add('macro.'+slot,'Macro '+('ABCD'[slot]),'#smMacro'+slot,s=>s.patch.macros[slot].value,(value,gesture)=>['patch',{op:'macro',slot,value,gesture,grid:0}])
for(const [key,label] of Object.entries({wash:'Colour · wash',sound:'Beat · sound',zoom:'Beat · zoom',hold:'Beat · hold',tail:'Beat · release',colour:'Beat · wash'}))
 add('grade.'+key,label,'[data-grade="'+key+'"]',s=>s.grade[key],value=>['colour',key==='wash'?{wash:value,off:false}:{[key]:value,bypass:false,...(key==='colour'?{off:false}:{})}],key==='tail'?10:0,key==='tail'?400:100)
for(const key of ['master','glue','drive','hpf','blend'])
 add('mix.'+key,key==='master'?'Master volume':'Juice · '+key,'[data-key="'+key+'"]',s=>key==='master'?s.mix.master:s.mix.glue[key],value=>['mixer',{key,value}])
channels.forEach((name,channel)=>{
 const target='[data-ch="'+channel+'"]'
 for(const key of ['volume','pan'])
  add('mix.'+channel+'.'+key,name+' · '+key,target+'[data-key="'+key+'"]',s=>s.mix.channels[channel][key],value=>['mixer',{key,channel,value}])
 for(let slot=0;slot<3;slot++)
  add('send.'+channel+'.'+slot,name+' → FX '+(slot+1),target+'[data-key="send"][data-slot="'+slot+'"]',s=>s.mix.channels[channel].sends[slot],value=>['mixer',{key:'send',channel,slot,value}])
})
export const validPins=ids=>Array.isArray(ids)&&ids.length<=16&&new Set(ids).size===ids.length&&ids.every(id=>typeof id==='string'&&/^[a-zA-Z0-9.]{1,48}$/.test(id))
export const boardHTML='<div class="smRow"><select id="smPinChoice" aria-label="Control to link"></select><button id="smPinAdd">+ Link</button></div><small>Shift-click a slider or Shift-drag a dial here. Drag a link by its name to reorder.</small><div id="smPins"></div>'
export function performanceBoard(root,$,read,run,edit,locked){
 const doc=root.ownerDocument,board=$('Pins'),choice=$('PinChoice')
 let stamp='',gesture=0,dragId=null
 for(const item of favourites.values()){
  const option=doc.createElement('option')
  option.textContent=item.label;option.value=item.id;choice.append(option)
  for(const source of root.querySelectorAll(item.selector)){
   source.dataset.pinSource=item.id
   source.title=(source.title?source.title+' · ':'')+'Shift-click to link to Performance controls'
  }
 }
 $('PinAdd').onclick=()=>edit('pin',choice.value)
 let pending=null
 function finish(accepted){
  if(!pending)return
  const {source,pointer,ghost,id}=pending
  pending=null;ghost.remove();$('Box30').classList.remove('smInsert')
  if(source.hasPointerCapture(pointer))source.releasePointerCapture(pointer)
  if(accepted)edit('pin',id)
 }
 root.addEventListener('pointerdown',e=>{
  const source=e.target.closest('[data-pin-source]')
  if(!source||!e.shiftKey||e.button||!e.isPrimary)return
  e.stopPropagation();e.preventDefault()
  if(pending||locked())return
  const ghost=doc.createElement('div'),id=source.dataset.pinSource
  ghost.className='smPinGhost';ghost.hidden=true
  ghost.textContent='+ '+favourites.get(id).label
  root.append(ghost)
  pending={id,source,pointer:e.pointerId,x:e.clientX,y:e.clientY,ghost}
  source.setPointerCapture(e.pointerId)
 },true)
 root.addEventListener('pointermove',e=>{
  if(pending?.pointer!==e.pointerId)return
  const {x,y,ghost}=pending
  if(Math.hypot(x-e.clientX,y-e.clientY)<5&&ghost.hidden)return
  ghost.hidden=false
  ghost.style.left=e.clientX+10+'px';ghost.style.top=e.clientY+10+'px'
  $('Box30').classList.toggle('smInsert',!!doc.elementFromPoint(e.clientX,e.clientY)?.closest('#smBox30'))
 },true)
 root.addEventListener('pointerup',e=>{
  if(pending?.pointer===e.pointerId)
   finish(pending.ghost.hidden||!!doc.elementFromPoint(e.clientX,e.clientY)?.closest('#smBox30,#smBoard'))
 },true)
 root.addEventListener('lostpointercapture',e=>{if(pending?.pointer===e.pointerId)finish(false)},true)
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&pending){e.preventDefault();finish(false)}})
 root.addEventListener('click',e=>{
  if(e.shiftKey&&e.target.closest('[data-pin-source]')){e.preventDefault();e.stopPropagation()}
 },true)
 function render(ids){
  const key=JSON.stringify([ids,locked()])
  if(stamp===key)return
  stamp=key
  $('PinAdd').disabled=locked()
  board.replaceChildren()
  for(const id of ids){
   const spec=favourites.get(id)
   const row=doc.createElement('div')
   row.dataset.pin=id
   row.innerHTML='<button class="pinName" title="Drag to reorder or use Alt + arrows"></button><output></output><button class="pinRemove" title="Remove link">×</button><input type="range">'
   const [name,number,remove,bar]=row.children
   name.textContent=spec?.label??'Missing · '+id
   remove.setAttribute('aria-label','Remove '+name.textContent)
   remove.onclick=()=>edit('unpin',id)
   name.draggable=!locked()
   remove.disabled=locked()
   name.ondragstart=e=>{dragId=id;e.dataTransfer.setData('text/plain',id)}
   name.ondragend=()=>dragId=null
   name.onkeydown=e=>{
    if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
     e.preventDefault()
     const to=ids[ids.indexOf(id)+(e.key==='ArrowLeft'?-1:1)]
     if(to)edit('pinOrder',id,to)
    }
   }
   row.ondragover=e=>{if(dragId)e.preventDefault()}
   row.ondrop=e=>{if(dragId){e.preventDefault();edit('pinOrder',dragId,id);dragId=null}}
   if(!spec){bar.disabled=true;row.classList.add('missing')}
   else{
    bar.setAttribute('aria-label',spec.label);bar.min=spec.min;bar.max=spec.max
    bar.onpointerdown=bar.onkeydown=()=>{gesture=Math.round(performance.now()*1000)}
    bar.oninput=()=>run(...spec.write(+bar.value,gesture))
   }
   board.append(row)
  }
 }
 return ids=>{
  render(ids)
  if(!ids.length)return
  const s=read()
  for(const row of board.children){
   const spec=favourites.get(row.dataset.pin)
   if(!spec)continue
   const value=spec.read(s),bar=row.lastElementChild
   if(+bar.value!==value)bar.value=value
   const text=spec.id==='grade.tail'?(value/100).toFixed(2)+' b':String(value)
   if(row.children[1].textContent!==text)row.children[1].textContent=text
  }
 }
}
