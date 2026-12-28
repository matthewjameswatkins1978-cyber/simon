import {channels,types} from './returns.mjs'
import {trace,inputs,outputs,trigger,percussive,sequence,filtered,mapped} from './patch.mjs'
import {percussion,soundNames} from './instruments.mjs'
import {voices,cursor} from './groove.mjs'

const tone=['#78e8c2','#f9b075','#b5a0ff','#78cfff']
const ordered=[0,1,2,37,38,39,3,9,30,8,26,27,28,29,4,5,6,7,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,35,31,32,33,34,36]
const destinations=[0,1,2,10,11,12,3,'keys','res','s0','s1',4,5,6,7,'film',8,9]
const title=id=>String(id).startsWith('ch')?channels[+id.slice(2)]:id==='pitch'?'Pitch lane':inputs[id]
const audioId=d=>typeof d==='number'?percussive(d):d!=='film'
const category=d=>audioId(d)?1:d===8||d===9?3:2
const color=d=>({fx0:'#85d7fc',fx1:'#f5b677',fx2:'#c4abff',master:tone[0]})[d]||tone[category(d)]
const tag=t=>t===0?'NORMAL':t===1?'REPLACE':t===2?'ADD':'INPUT'
const short=(name,n=19)=>name.length>n?name.slice(0,n-1)+'…':name
const patchable=d=>Number.isInteger(d)
const itemIndex=d=>d==='master'?3:+d.slice(2)
const pathKey=l=>l.src+'-'+l.dest+'-'+l.kind
const menu=['All','Sound','Picture','Overrides','Buses']
const voice=(id,shelf)=>id>=20?percussion[id-20]:id<4?soundNames[id]:shelf[id-4]?.name||'Missing'
export function wiring(q,state,res,shelf=[]){
 const p=state.live,links=[],nodes=new Map()
 const input=(src,dest,kind,detail={})=>{
  if(src===-1)return
  const disabled=!!detail.muted||q.mute.includes(src)
  const line={src,dest,kind,disabled:disabled||!!nodes.get(dest)?.muted,...detail}
  links.push(line)
  return line
 }
 trace(q,p).forEach((t,d)=>{
  const n=inputs.indexOf(t.normal),r=d>=10?p.extra[d-10]:null
  const muted=r?r.muted:!!state.mutes[d]
  const description=percussive(d)?d===3&&q.bass.on?'Mono bass':voice(r?r.sound:p.kit[d],shelf):d>=8?'Low-pass filter':'Picture'
  nodes.set(d,{name:outputs[d],description,muted,off:t.mode==='off',mode:t.mode,normal:t.normal})
  if(n>=0)input(n,d,0,{asleep:t.mode!=='normal',amount:100})
  for(const l of t.links)input(l.src,d,l.role==='main'?1:2,{...l,asleep:t.mode==='off'})
 })
 function extra(id,name,description,src,editor){
  nodes.set(id,{name,description,editor})
  input(src,id,3)
 }
 extra('keys',p.keys.voice===6?'Sampler':'Keys',p.keys.voice===6?shelf[p.keys.sample.id-1]?.name||'No sample':voices[p.keys.voice],9,p.keys.voice===6?14:3)
 if(res.enabled)extra('res','Resonator',res.patch.replaceAll('_',' '),res.src===-1?30:res.src,4)
 q.synth.forEach((s,i)=>{if(s.src!==-1)extra('s'+i,'Layer '+(i+1),voices[s.voice],s.src,2)})
 if(q.film!==-1)extra('film','Film A',q.film===9?'Chord gates':q.film===30?'Velocity layers':'Slice select',q.film,6)
 const pitch=(dest,mode)=>input(mode?9:'pitch',dest,3,{detail:mode?'Harmony':'Pitch'})
 if(q.ports[3].mode!=='off')pitch(3,false)
 if(res.enabled&&res.src!==-1&&res.src!==9)pitch('res',res.arp)
 q.synth.forEach((s,i)=>{if(s.src!==-1&&(s.src!==9||s.mode===0))pitch('s'+i,s.mode!==0)})
 return {nodes,links}
}
export function buses(mix){
 const nodes=new Map(),links=[],solo=mix.channels.some(c=>c.solo)
 mix.slots.forEach((s,j)=>nodes.set('fx'+j,{name:'FX '+(j+1)+' · '+types[s.type],description:'Return '+s.level+'% → Main',off:s.bypass,editor:18,meter:8+j}))
 nodes.set('master',{name:'Master',description:'Dry + returns · '+mix.master+'%',editor:18,meter:11})
 mix.channels.forEach((c,i)=>{
  const src='ch'+i,disabled=c.mute||solo&&!c.solo||!c.volume
  links.push({src,dest:'master',kind:0,disabled:disabled||!mix.master,detail:'Dry '+c.volume+'%'})
  c.sends.forEach((amount,j)=>{
   const s=mix.slots[j]
   links.push({src,dest:'fx'+j,kind:2,amount,disabled:disabled||!s.level||s.bypass,asleep:!amount,detail:s.bypass?'Bypass':'Send'})
  })
 })
 return {nodes,links,mix}
}
export const wiringHTML=`
 <div class="wireTools">${menu.map((m,i)=>`<button data-filter="${i}">${m}</button>`).join('')}
 <button id="smBuses">FX sends ↗</button><button id="smSleeping">Sleeping</button><i></i>
 <button id="smIsolate" title="Only draw the selected routes">Solo view</button>
 <button id="smAnim" aria-label="Animate signals">Motion</button>
 <button id="smAllLinks">Clear focus</button></div>
 <div class="wireLegend"><span>SEQUENCES &amp; CONTROLS</span><small><em></em> Normal <em></em> Replace <em></em> Add</small><span>WHAT CHANGES</span></div>
 <div id="smWireScroll"><div id="smWireSpace"><canvas id="smWires"></canvas><div id="smWireButtons"></div></div></div>
 <div id="smBusEdit" hidden></div>
 <div id="smReadout"><strong>Follow a signal</strong><span>Hover to trace · click to pin · drag a source to a destination to inspect</span></div>`

export function connectionView({$,g,engine,patch,resonator,pick,run,visible,go,invalidate,say}){
 const area=$('WireSpace'),scroll=$('WireScroll'),canvas=$('Wires'),container=$('WireButtons')
 const doc=canvas.ownerDocument,ctx=canvas.getContext('2d')
 let focus=null,hover=null,route=null,only=false,sleep=false,filter=0,anim=!doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches
 let stamp='',drawn=-Infinity,model,links=[],sources=[],targets=[],buttons=[],w=0,h=0,drag=null,dirty=true,cable=null
 const tools=$('AllLinks').parentElement
 const update=()=>{dirty=true;invalidate()}
 const reset=()=>{cable=null;focus=null;hover=null;only=false;route=null;drag=null;update()}
 const related=(l,s)=>!s||l[s.side]===s.id
 const same=(a,b)=>a&&b&&a.side===b.side&&a.id===b.id
 const select=(side,id)=>{
  const chosen={side,id}
  if(same(focus,chosen)&&route==null){reset();return}
  focus=chosen;route=null
  const match=links.find(l=>related(l,chosen)&&!l.asleep&&patchable(l.dest)&&Number.isInteger(l.src))
  if(match)pick(match.src,match.dest)
  update()
 }
 function inspect(l){
  if(!l)return
  focus={side:'src',id:l.src};route=l.dest
  if(patchable(l.dest)&&Number.isInteger(l.src))pick(l.src,l.dest)
  update()
 }
 tools.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.filter!=null){filter=+b.dataset.filter;reset()}
  if(b===$('Buses'))go(18)
  if(b===$('Anim'))anim=!anim
  if(b===$('Sleeping'))sleep=!sleep
  if(b===$('Isolate')){if(focus)only=!only;else say('Select a source or destination first')}
  if(b===$('AllLinks')){reset();filter=0}
  update()
 }
 const at=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
 const bezier=(u,x1,x2)=>x1+(x2-x1)*(u*u*(3-2*u))
 const point=(l,t)=>[l.x+(l.end-l.x)*(1.44*t-1.32*t*t+.88*t*t*t),bezier(t,l.y,l.to)]
 function near(e){
  const {x,y}=at(e)
  let found=null,dist=8
  for(const l of links){
   if(x<l.x||x>l.end)continue
   let a=0,b=1
   for(let i=0;i<10;i++){const mid=(a+b)/2;if(point(l,mid)[0]<x)a=mid;else b=mid}
   const dy=Math.abs(point(l,(a+b)/2)[1]-y)
   if(dy<dist){found=l;dist=dy}
  }
  return found
 }
 canvas.onpointermove=e=>{
  cable=near(e);canvas.style.cursor=cable?'pointer':'default'
  hover=cable?{side:'src',id:cable.src}:null;invalidate()
 }
 canvas.onpointerleave=()=>{cable=hover=null;invalidate()}
 canvas.onclick=e=>{const l=near(e);if(l)inspect(l);else reset()}
 function create(side,id,top,height,width,left){
  const key={side,id},node=side==='dest'?model.nodes.get(id):null
  const el=doc.createElement('button')
  el.className='wireNode '+side
  el.dataset.wire=side+'-'+id
  Object.assign(el.style,{top:top+'px',height:height+'px',left:left+'px',width:width+'px'})
  el.style.setProperty('--tone',node?color(id):tone[0])
  const name=node?node.name:title(id)
  el.title=node?name+' · '+node.description+' · double-click to edit':name+' · drag to a destination to inspect'
  const strong=doc.createElement('strong');strong.textContent=name
  const tile=doc.createElement('canvas');tile.width=144;tile.height=40
  const info=doc.createElement('small')
  const port=doc.createElement('i')
  el.append(strong,info,tile,port)
  if(node){
   const text=node.off?'OFF':node.muted?'MUTED':node.description
   info.textContent=short(text,22)
   el.classList.toggle('muted',!!(node.muted||node.off))
  }
  el.onpointerenter=()=>{if(!drag){hover=key;invalidate()}}
  el.onpointerleave=()=>{hover=null;invalidate()}
  el.onclick=e=>{if(!e.detail||side==='dest'||id==='pitch')select(side,id)}
  if(node)el.ondblclick=()=>go(node.editor??(id===3?15:id<4||id>=10?13:id<8?6:1))
  else if(id!=='pitch'){
   el.onpointerdown=e=>{
    if(e.button)return
    el.setPointerCapture(e.pointerId)
    drag={id,x:left+width,y:top+height/2,...{point:at(e)}};invalidate()
   }
   el.onpointermove=e=>{if(drag){drag.point=at(e);invalidate()}}
   el.onpointerup=e=>{
    if(!drag)return
    const {x,y}=at(e),target=buttons.find(b=>b.side==='dest'&&x>=b.left&&Math.abs(y-b.y)<b.height/2)
    drag=null
    if(target&&filter===4){inspect({src:id,dest:target.id})}
    else if(target&&!patch.locked&&patchable(target.id)){
     if(percussive(target.id)&&!trigger(id)){say('Choose a rhythm for this sound');update();return}
     inspect({src:id,dest:target.id});say('Preview with Hold, then choose Add or Replace')
    }else select(side,id)
   }
   el.onlostpointercapture=()=>{drag=null;invalidate()}
  }
  container.append(el)
  return {el,ctx:tile.getContext('2d'),info,side,id,left,width,height,y:top+height/2,node,key}
 }
 function layout(state,res){
  const q=patch.active
  const audio=filter===4
  model=audio?buses(engine.read()):wiring(q,state,res.cfg,g.soundshelf)
  const legend=$('Box25').querySelector('.wireLegend')
  legend.firstElementChild.textContent=audio?'MIXER CHANNELS':'SEQUENCES & CONTROLS'
  legend.lastElementChild.textContent=audio?'RETURNS & MASTER':'WHAT CHANGES'
  legend.querySelector('small').innerHTML=audio?'<em></em> Dry &nbsp; ┄┄ Send':'<em></em> Normal <em></em> Replace <em></em> Add'
  hover=cable=null
  const match=d=>filter===1?audioId(d):filter===2?!audioId(d):filter===3?patchable(d)&&(q.ports[d].mode!=='normal'||q.ports[d].links.length):true
  links=model.links.filter(l=>match(l.dest)&&(!l.asleep||sleep))
  if(only&&focus)links=links.filter(l=>related(l,focus)&&(route==null||route===l.dest))
  targets=(audio?[...model.nodes.keys()]:destinations).filter(d=>match(d)&&model.nodes.has(d)&&(!only||links.some(l=>l.dest===d)))
  sources=(audio?channels.map((_,i)=>'ch'+i):[...ordered,'pitch']).filter(i=>links.some(l=>l.src===i))
  if(focus&&!links.some(l=>related(l,focus))&&!only&&focus.side==='src')focus=null
  const count=Math.max(1,targets.length,sources.length)
  h=Math.max(scroll.clientHeight,count*32+4)
  area.style.height=h+'px'
  w=area.clientWidth
  const ratio=Math.min(2,doc.defaultView.devicePixelRatio||1)
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0)
  const width=Math.min(250,Math.round(w*.305))
  container.replaceChildren();buttons=[]
  function column(ids,side,x){
   const pitch=Math.min((h-4)/Math.max(1,ids.length),audio?135:62)
   const height=Math.min(74,Math.round(pitch-5)),pad=(h-ids.length*pitch)/2
   ids.forEach((id,i)=>buttons.push(create(side,id,Math.round(pad+pitch*i+2),height,width,x)))
  }
  column(sources,'src',6);column(targets,'dest',w-width-6)
  for(const l of links){
   l.x=width+6;l.end=w-width-6
   l.y=buttons.find(b=>b.side==='src'&&b.id===l.src).y
   l.to=buttons.find(b=>b.side==='dest'&&b.id===l.dest).y
  }
  for(const b of buttons)b.edges=links.filter(l=>related(l,b.key))
  for(const b of tools.querySelectorAll('[data-filter]'))b.classList.toggle('active',+b.dataset.filter===filter)
  $('Sleeping').classList.toggle('active',sleep);$('Isolate').classList.toggle('active',only);$('Anim').classList.toggle('active',anim)
  dirty=false
 }
 const path=(x,y,end,to)=>{
  const offset=(end-x)*.48
  ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+offset,y,end-offset,to,end,to)
 }
 const heading=$('Readout').firstElementChild,caption=$('Readout').lastElementChild
 function explain(selected,active){
  if(!links.length){heading.textContent='No active links';caption.textContent='Choose All or show sleeping connections';return}
  if(!selected&&filter===4){heading.textContent='Post-fader sends';caption.textContent='Choose an FX return to see its sources · double-click to mix · Sleeping shows zero sends';return}
  if(!selected){heading.textContent=sources.length+' sources · '+targets.length+' destinations';caption.textContent='Hover to follow · click to pin · drag to inspect · double-click a destination to edit';return}
  const from=selected.side==='src',label=from?title(selected.id):model.nodes.get(selected.id)?.name
  heading.textContent=label||'Selection'
  caption.textContent=active.map(l=>(from?'→ '+model.nodes.get(l.dest).name:title(l.src)+' →')+' '+(l.asleep?'sleeping':l.disabled?'silent':l.detail||tag(l.kind))+(l.kind===1||l.kind===2?' '+l.amount+'%':'')+(l.every>1?' ÷'+l.every:'')+(l.accent?' accents':'')).join('    ·    ')||'No active signal'
  caption.title=caption.textContent
 }
 const editor=$('BusEdit')
 let editKey=''
 function busEdit(){
  const key=filter===4&&focus?focus.id:''
  editor.hidden=!key
  if(!key){editKey='';return}
  if(key!==editKey){
   editKey=key;editor.replaceChildren()
   const volume=key==='master',channel=key.startsWith('ch')?+key.slice(2):-1
   const label=doc.createElement('strong')
   label.textContent=channel>=0?channels[channel]:volume?'Master':'FX '+(1+Number(key.slice(2)))
   editor.append(label)
   function slider(text,field,i,j){
    const group=doc.createElement('label')
    group.textContent=text
    const control=doc.createElement('input')
    control.type='range';control.min=0;control.max=100
    control.setAttribute('aria-label',label.textContent+' '+text)
    control.oninput=()=>run('mixer',{key:field,channel:i,slot:j,value:+control.value})
    control.read=()=>field==='master'?model.mix.master:field==='volume'?model.mix.channels[i].volume:field==='level'?model.mix.slots[j].level:model.mix.channels[i].sends[j]
    group.append(control,doc.createElement('output'));editor.append(group)
   }
   if(volume)slider('Volume','master',-1,-1)
   else if(channel>=0){
    slider('Volume','volume',channel,-1)
    for(let j=0;j<3;j++)slider('FX '+(j+1),'send',channel,j)
   }else{
    const slot=+key.slice(2)
    slider('Return','level',-1,slot)
    channels.forEach((c,i)=>slider(c,'send',i,slot))
   }
  }
  for(const el of editor.querySelectorAll('input')){
   const value=el.read()
   if(doc.activeElement!==el||!el.matches(':active'))el.value=value
   el.nextElementSibling.textContent=value
  }
 }
 let lastText=''
 function tick(b,running,motion){
  if(!visible(25))return
  const now=performance.now()
  if(!dirty&&now-drawn<34&&running)return
  drawn=now
  const s=g.state(),r=resonator.read(),p=s.live,q=patch.active
  const next=[filter===4?engine.revision:0,patch.serial,s.revision,r.revision,scroll.clientWidth,scroll.clientHeight,s.mutes.join('')].join('/')
  if((next!==stamp||dirty)&&!drag){layout(s,r);stamp=next}
  if(!model||drag&&!!model.mix!==(filter===4))return
  if(!drag&&(filter!==4||model.mix))busEdit()
  const step=cursor(b,p.swing),levels=g.meters(),mixPeaks=filter===4?engine.levels():null
  const selected=drag?{side:'src',id:drag.id}:hover||focus
  const active=l=>cable?l===cable:related(l,selected)&&(hover||route==null||route===l.dest)
  const chosen=links.filter(active)
  const key=next+JSON.stringify([selected,route,filter,only,sleep,cable&&pathKey(cable)])
  if(lastText!==key){lastText=key;explain(selected,chosen)}
  ctx.clearRect(0,0,w,h)
  for(const l of links){
   if(mixPeaks){l.energy=l.disabled?0:Math.min(1,mixPeaks[+l.src.slice(2)]*3*(l.amount??100)/100);continue}
   const val=l.src==='pitch'?1:g.signals[l.src]||0
   let x=val
   if(trigger(l.src)&&(l.every>1||l.accent))x=filtered(sequence(p,q,l.src),l.src,step,l)
   if(l.kind===1||l.kind===2)x=Math.abs(mapped(l,x))
   l.energy=running&&!l.disabled&&!l.asleep?Math.min(1,x):0
  }
  const orderedLinks=selected?[...links.filter(l=>!active(l)),...chosen]:links
  for(const l of orderedLinks){
   const on=active(l),dim=l.disabled||l.asleep
   const energy=l.energy
   ctx.globalAlpha=!on?.085:dim?.28:selected?1:.5+.42*energy
   ctx.strokeStyle=dim?'#8493a6':color(l.dest)
   ctx.lineWidth=(on&&selected?2:1)+(l.kind===1?1.2:0)+energy*.65
   ctx.setLineDash(dim?[3,6]:l.kind===2?[6,4]:[])
   path(l.x,l.y,l.end,l.to);ctx.stroke()
   ctx.setLineDash([])
   const [x,y]=point(l,mixPeaks?.33+.105*itemIndex(l.dest):.5),symbol=l.asleep?'Ⅱ':l.disabled?'×':l.kind===2?'+':l.kind===1?'◆':'›'
   ctx.fillStyle='#101822';ctx.beginPath();ctx.arc(x,y,mixPeaks&&l.amount?14:8,0,Math.PI*2);ctx.fill()
   ctx.fillStyle=ctx.strokeStyle;ctx.textAlign='center';ctx.font='bold 14px system-ui';if(mixPeaks&&l.amount){ctx.font='bold 11px Consolas';ctx.fillText(l.amount+'%',x,y+4)}else ctx.fillText(symbol,x,y+4)
   if(on&&anim&&energy>.02&&l.src!=='pitch'){
    const [px,py]=point(l,(b*1.5)%1)
    ctx.fillStyle='#f5fffd';ctx.beginPath();ctx.arc(px,py,1.7+energy*2.3,0,Math.PI*2);ctx.fill()
   }
  }
  if(drag){ctx.globalAlpha=1;ctx.strokeStyle=tone[0];ctx.lineWidth=2;path(drag.x,drag.y,drag.point.x,drag.point.y);ctx.stroke()}
  ctx.globalAlpha=1
  for(const item of buttons){
   const {el,id,side,ctx:c,info,edges}=item
   const source=side==='src'
   const relatedNode=!selected||same(selected,item.key)||edges.some(active)
   el.classList.toggle('dim',!relatedNode);el.classList.toggle('pinned',same(focus,item.key))
   c.clearRect(0,0,144,40)
   let amp=source?g.signals[id]||0:edges.reduce((v,l)=>Math.max(v,l.energy),0)
   if(mixPeaks){
    const idx=source?+id.slice(2):item.node.meter
    if(source){
     const ch=model.mix.channels[idx]
     info.textContent=ch.mute?'Muted':(ch.solo?'Solo · ':'')+ch.volume+'% · '+ch.sends.filter(Boolean).length+' sends'
    }
    amp=Math.min(1,Math.sqrt(mixPeaks[idx]))
    for(let j=0;j<18;j++){
     c.fillStyle=amp>j/18?(source?tone[0]:color(id)):'#304052'
     c.fillRect(j*8,10,6,20)
    }
   }else if(source){
    info.textContent=id==='pitch'?(q.pitch||p.rows[3].length)+' notes':edges.filter(l=>!l.asleep&&!l.disabled).length+' out'
    if(trigger(id)||id==='pitch'){
     const row=id==='pitch'?p.rows[3]:sequence(p,q,id),n=id==='pitch'?q.pitch||row.length:row.length
     for(let j=0;j<n;j++){
      c.fillStyle=running&&j===step%n?'#fff':id==='pitch'||row.steps[j]?tone[0]:'#344658'
      const size=id==='pitch'?5:row.steps[j]===2?29:18
      c.fillRect(j*144/n,id==='pitch'?24-row.notes[j]*.8:35-size,144/n-2,size)
     }
    }else{
     c.fillStyle=tone[0];c.fillRect(0,16,144*amp,8)
    }
   }else if(typeof id==='number'&&id>=4&&id<=7){
    amp=motion?.[id-4]||0
    const preview=$('FX').children[id-4].firstElementChild
    c.drawImage(preview,0,0,72,40);c.fillStyle=color(id);c.fillRect(80,32-amp*24,60,3)
    c.fillStyle='#fff';c.font='16px Consolas';c.textAlign='right';c.fillText(Math.round(amp*100)+'%',139,39)
   }else{
    if(typeof id==='number')amp=percussive(id)?levels[id>=10?id-4:id]*2:g.modValues[id-4]
    else if(id==='res')amp=r.info.peak*4
    else if(id==='keys')amp=levels[p.keys.voice===6?9:4]*2
    else if(id==='s0'||id==='s1')amp=levels[id==='s0'?10:11]*2
    amp=running?Math.min(1,amp):0
    for(let j=0;j<18;j++){
     c.fillStyle=amp>j/18?color(id):'#304052'
     c.fillRect(j*8,10,6,20)
    }
   }
   el.style.setProperty('--glow',running?Math.min(1,amp):0)
  }
 }
 return {tick,select,showBuses:()=>{filter=4;sleep=false;reset()},reset:()=>{filter=0;reset()}}
}
