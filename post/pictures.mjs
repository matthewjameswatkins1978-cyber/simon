import {surface,names,label,initialFX,morphAt} from './living.mjs'
import {inputs,outputs,trace,sequence} from './patch.mjs'

export const galleryHTML=`
 <div class="smRow smPick">
  <select id="smDeckSide" aria-label="Private deck"><option value="a">Deck A</option><option value="b">Deck B</option></select>
  <select id="smEndpoint" aria-label="Set picture"><option>Solo</option><option>From</option><option>To</option></select>
  <select id="smInk" aria-label="Ink palette"><option value="night">Night</option><option value="paper">Paper</option><option value="source">Source</option></select>
  <i></i><input type="search" id="smFindArt" placeholder="Find a picture" aria-label="Filter pictures">
 </div>
 <div id="smTiles">${names.map((id,i)=>`<button data-art="${id}" title="${label(id)} · preview privately"><canvas width="160" height="90"></canvas><span>${label(id)}</span></button>`).join('')}</div>`
export const cueHTML=`<div id="smCueBody"><canvas id="smDraft" width="320" height="180"></canvas>
 <div><small>PRIVATE</small><strong id="smDraftName"></strong>
 <label>Morph<input aria-label="Private morph" id="smBlend" type="range" max="100"></label>
 <label>Motion<input aria-label="Private motion" id="smEnergy" type="range" max="100"></label>
 <label>Cycle<select id="smCycle">${[0,1,2,4,8,16,'music'].map(v=>`<option value="${v}">${v==='music'?'Music':v?v+' bars':'Manual'}</option>`).join('')}</select></label>
 </div></div>
 <div class="smRow"><button id="smGo">Take now</button><button id="smArmArt">Queue</button><button id="smDropArt">Cancel cue</button><i></i><span id="smCueTime"></span></div>`
export const effectsHTML=`<div id="smFX">${outputs.slice(4,8).map((title,i)=>`<button data-dest="${4+i}"><canvas width="192" height="108"></canvas><span>${title}<b>0%</b></span><small></small><canvas class="smHistory" width="192" height="22"></canvas></button>`).join('')}</div>`
const colors=['#75eaca','#f7b275','#ab9cff','#7bc5ff']
export function pictures(doc,host,run,patch,g,visible,src,dest){
 const $=id=>doc.getElementById('sm'+id)
 const gallery=$('Tiles'),buttons=[...gallery.children]
 const painter=surface(.25)
 let hover=null,job=false,prevTime=-1,prevFrame=-1,stamp='',previewStamp='',retry=0
 const tileData=buttons.map(button=>({button,ctx:button.firstElementChild.getContext('2d'),id:button.dataset.art}))
 const cells=[...$('FX').children].map(button=>({
  name:button.querySelector('small'),pct:button.querySelector('b'),
  image:button.firstElementChild.getContext('2d'),scope:button.lastElementChild.getContext('2d'),values:new Float32Array(64)
 }))
 const draft=$('Draft').getContext('2d')
 const flow=$('Flow').getContext('2d')
 const meters=[...$('Box3').querySelectorAll('.smRow')].map(row=>{
  const m=doc.createElement('span');m.className='smMeter';row.append(m);return m
 })
 const matrix=[...$('Grid').querySelectorAll('[data-source]')]
 const orbitBar=doc.createElement('canvas')
 orbitBar.width=184;orbitBar.height=24;orbitBar.id='smOrbitBar'
 $('Euclid').after(orbitBar);$('Euclid').hidden=true
 const orbit=orbitBar.getContext('2d')
 function schedule(){
  if(job||!visible(18)||!doc.defaultView)return
  job=true
  const draw=()=>{
   job=false
   if(!visible(18)||!doc.defaultView||doc.hidden)return
   const next=tileData.find(t=>!t.done&&!t.button.hidden&&t.button.offsetTop+t.button.offsetHeight>=gallery.scrollTop&&t.button.offsetTop<gallery.scrollTop+gallery.clientHeight)
   if(!next)return
   try{
    next.ctx.drawImage(painter({...initialFX,from:next.id,to:next.id,motion:.4,cycle:0},1.25),0,0)
    next.button.dataset.ready='1'
   }catch{next.button.title='Preview unavailable'}
   next.done=true
   schedule()
  }
  if(window.requestIdleCallback)window.requestIdleCallback(draw,{timeout:160})
  else setTimeout(draw,40)
 }
 gallery.onscroll=schedule
 $('FindArt').oninput=e=>{
  const term=e.target.value.trim().toLowerCase()
  for(const b of buttons)b.hidden=!b.textContent.toLowerCase().includes(term)
  gallery.scrollTop=0;hover=null;schedule()
 }
 const edit=values=>run('art',{...host.fx(),enabled:true,...values})
 $('DeckSide').onchange=e=>run('editSide',e.target.value)
 $('Ink').onchange=e=>edit({palette:e.target.value})
 $('Energy').oninput=e=>edit({motion:+e.target.value/100})
 $('Blend').oninput=e=>edit({morph:+e.target.value/100,phase:0,cycle:0})
 $('Cycle').onchange=e=>edit({cycle:e.target.value==='music'?'music':+e.target.value,phase:0})
 $('Go').onclick=()=>run('cut')
 $('ArmArt').onclick=()=>run('arm')
 $('DropArt').onclick=()=>run('cancel')
 for(const tile of tileData){
  const {button,id}=tile
  button.onpointerenter=()=>{hover=tile;host.invalidate()}
  button.onpointerleave=()=>{if(hover===tile)hover=null}
  button.onclick=async()=>{
   const endpoint=$('Endpoint').selectedIndex
   if(!await edit(endpoint===0?{from:id,to:id,cycle:0,morph:0,phase:0}:endpoint===1?{from:id,morph:0,cycle:0}:{to:id,morph:1,cycle:0}))return
   await run('preview',host.side()==='a'?0:1)
  }
 }
 function update(b,running,base,motion,slow){
  const now=performance.now()
  if(now<retry||now-prevTime<(slow?185:66))return
  prevTime=now
  const levels=visible(3)||visible(2)&&(dest()<4||dest()>=10)?g.meters():null
  if(visible(3))meters.forEach((meter,i)=>{
   const x=running?Math.max(0,Math.min(1,1+Math.log10(levels[i]+1e-5)/2.5)):0
   meter.style.setProperty('--level',Math.round(x*100)+'%')
  })
  if(visible(5)){
   for(let i=0;i<matrix.length;i++){
    const val=running?g.signals[i]:0
    matrix[i].style.setProperty('--level',Math.round(val*100)+'%')
   }
  }
  if(visible(6)){
   const r=sequence(g.state().live,patch.active,8)
   const k=running?Math.floor(b*4)%r.length:-1
   orbit.clearRect(0,0,184,24)
   for(let i=0;i<r.length;i++){
    orbit.fillStyle=k===i?'#fff':r.steps[i]?'#79efc0':'#344453'
    orbit.beginPath();orbit.arc((i+.5)*184/r.length,12,k===i?5:4,0,Math.PI*2);orbit.fill()
   }
  }
  if(visible(2)){
   const i=src(),d=dest(),p=patch.active.ports[d],l=p.links.find(x=>x.src===i)
   const a=running?g.signals[i]:0,v=running?(d<4||d>=10?Math.min(1,levels[d>=10?d-4:d]*1.6):g.modValues[d-4]):0
   const normal=trace(patch.active,g.state().live)[d].normal
   const linked=p.mode!=='off'&&!patch.active.mute.includes(i)&&((l&&!l.muted)||p.mode==='normal'&&normal===inputs[i])
   flow.clearRect(0,0,480,54)
   flow.font='600 12px system-ui'
   for(const [x,name,strength,color] of [[0,inputs[i],a,'#72eac3'],[354,outputs[d],v,'#9fc1ff']]){
    flow.fillStyle='#212f3e';flow.fillRect(x,33,126,6);flow.fillStyle=color;flow.fillRect(x,33,126*strength,6)
    flow.fillText(name,x,23)
   }
   flow.strokeStyle=linked?'#63bfaa':'#415368';flow.lineWidth=1.5
   flow.setLineDash(linked?[]:[4,5]);flow.beginPath();flow.moveTo(134,32);flow.lineTo(343,32);flow.stroke()
   flow.setLineDash([]);flow.textAlign='center';flow.fillStyle=linked?'#b4e9da':'#a3b0bc'
   flow.fillText(linked?(l?l.amount+'%':'NORMAL'):l?.muted?'MUTED':p.mode==='off'?'OFF':'UNLINKED',238,21);flow.textAlign='left'
   if(linked&&a>0){
    flow.fillStyle='#acffe1'
    for(let n=0;n<3;n++){flow.beginPath();flow.arc(134+((b+n/3)%1)*209,32,1+4*a,0,Math.PI*2);flow.fill()}
   }
  }
  if(visible(19)||visible(25)){
   const tag=patch.serial+'-'+g.state().revision
   if(tag!==stamp){
    const paths=trace(patch.active,g.state().live)
    cells.forEach((cell,i)=>{
     const route=paths[4+i],src=route.mode==='normal'?[route.normal]:[]
     for(const l of route.links)if(!l.muted&&!patch.active.mute.includes(l.src))src.push(inputs[l.src])
     cell.name.textContent=route.mode==='off'?'Off':src.join(' + ')||'Silent'
     cell.name.title=cell.name.textContent
    })
    stamp=tag
   }
   cells.forEach(({values,pct,scope,image},i)=>{
    const strength=motion?.[i]??0
    const only=[0,0,0,0];only[i]=strength
    image.setTransform(.3,0,0,.3,0,0)
    host.isolate(image,base,b,only)
    pct.textContent=Math.round(strength*100)+'%'
    if(running){values.copyWithin(0,1);values[63]=strength}
    scope.clearRect(0,0,192,22);scope.strokeStyle=colors[i];scope.lineWidth=2;scope.beginPath()
    values.forEach((v,j)=>scope.lineTo(192*j/63,20-v*18));scope.stroke()
   })
  }
  if(!visible(18)&&!visible(20)){hover=null;return}
  const fx=host.fx(),side=host.side(),cue=host.cue()
  if(visible(18)){
   schedule()
   if(hover&&now-prevFrame>(slow?250:100)){
    const id=hover.id
    hover.ctx.drawImage(painter({...fx,from:id,to:id,cycle:0,morph:0,palette:fx.palette==='source'?'night':fx.palette},running?b:now/550),0,0)
    prevFrame=now
    if(!running)setTimeout(()=>{if(hover&&visible(18))host.invalidate()},120)
   }
  }
  const tag=JSON.stringify([side,fx,host.isInk(),host.liveNames()])
  if(tag!==previewStamp){
   previewStamp=tag
   $('DeckSide').value=side;$('Ink').value=fx.palette;$('Energy').value=fx.motion*100;$('Cycle').value=fx.cycle
   $('DraftName').textContent=host.isInk()?(fx.from===fx.to?label(fx.from):label(fx.from)+' → '+label(fx.to)):'Media'
   const live=host.liveNames()
   for(const {button,id} of tileData){
    button.classList.toggle('smChosen',host.isInk()&&(fx.from===id||fx.to===id))
    button.classList.toggle('smLive',live.includes(id))
   }
  }
  if(visible(20)){
   host.preview(draft,b)
   $('CueTime').textContent=cue?'Beat '+cue.target:''
   $('DropArt').disabled=!cue
   $('ArmArt').disabled=!!cue||!running
   if(doc.activeElement!==$('Blend'))$('Blend').value=morphAt(fx,b,host.music())*100
  }
 }
 return (...args)=>{try{update(...args)}catch(e){retry=performance.now()+2000;$('Msg').textContent='Preview paused · '+e.message}}
}
