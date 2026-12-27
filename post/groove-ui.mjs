import {lanes,sources,presets,banks,cursor} from './groove.mjs'

export function groovePanel(doc,send,read){
 const $=id=>doc.getElementById(id)
 const root=$('sequencer')
 root.innerHTML=`
 <div class="gbline"><b>GROOVE</b><output id="gbLive"></output><span id="gbCue"></span><i></i><button id="gbWrite" aria-pressed="false" title="Apply this draft and hear subsequent step edits live">Live edit</button><button id="gbUndo">Undo</button></div>
 <div id="gbBanks"></div>
 <div class="gbline"><select id="gbPreset" aria-label="Pattern starter"></select><button id="gbLoad">Load draft</button><button id="gbCopy">Copy live</button></div>
 <div id="gbGrid"></div>
 <div class="gbline" id="gbPads"><button id="gbRecord" aria-pressed="false" title="Capture performance pads into the draft">● Rec</button></div>
 <div class="gbline" id="gbTools"><b id="gbPart"></b><i></i><button data-tool="1">Hit</button><button data-tool="2">Accent</button><button data-tool="3">Double</button><button data-tool="4">Select</button><button id="gbLeft" title="Rotate left">←</button><button id="gbRight" title="Rotate right">→</button></div>
 <div class="gbline" id="gbBass"><label for="gbNote" id="gbStep"></label><select id="gbNote"></select><button id="gbSlide">Slide</button><label for="gbTranspose">Key ±</label><input type="number" id="gbTranspose" min="-12" max="12"></div>
 <div class="gbline" id="gbRouteBox"><label for="gbRoute">Motion source</label><select id="gbRoute"></select></div>
 <div class="gbknobs"></div>
 <div class="gbline"><button id="gbNow">Apply now</button><button id="gbQueue">Queue groove</button><button id="gbScene">With picture</button><button id="gbCancel">Cancel</button></div>
 <div class="gbline gbfoot"><span id="gbHint"></span><i></i><select id="gbGridSize" aria-label="Groove take boundary"><option value="1">Beat</option><option value="4">Bar</option><option value="8">2 bars</option><option value="16">4 bars</option></select></div>`
 let row=0,step=0,tool=1
 const make=(parent,label,fn)=>{
   const el=doc.createElement('button');el.textContent=label;el.onclick=fn;parent.append(el);return el
 }
 let writing=false,recording=false
 function mode(live,rec){
   writing=live;recording=rec
   $('gbWrite').setAttribute('aria-pressed',live)
   $('gbRecord').setAttribute('aria-pressed',rec)
   $('gbHint').textContent=live?'Writing live':rec?'Recording to draft':'Draft '+banks[read().bank]+' · M mutes live'
 }
 const edit=(key,value,r=row,s=step)=>send(writing?'grooveLiveEdit':'grooveEdit',{row:r,key,value,step:s+1})
 $('gbWrite').onclick=async()=>{
   if(writing)return mode(false,false)
   const result=await send('grooveNow')
   if(result.result==='applied')mode(true,false)
 }
 $('gbRecord').onclick=()=>mode(false,!recording)
 function play(i,accent=false){
   const note=read().work.rows[3].notes[step]
   send('grooveHit',{row:i,note,write:recording,accent:accent||tool===2})
   pads[i].animate?.([{backgroundColor:'#fff',color:'#111'},{backgroundColor:'#232932'}],{duration:135})
 }
 const pads=lanes.map((name,i)=>{
   const key='ASDFJKL;'[i]
   const pad=make($('gbPads'),key,()=>play(i))
   pad.title=key+' · '+name;pad.setAttribute('aria-label','Play '+name)
   pad.onpointerdown=e=>{if(e.button===0){e.preventDefault();play(i,e.shiftKey)}}
   pad.onclick=e=>{if(e.detail===0)play(i)}
   return pad
 })
 function transport(playing,pending){
   if(!playing||pending)mode(false,false)
   $('gbWrite').disabled=!playing||!!pending
   $('gbRecord').disabled=!playing
   pads.forEach(p=>p.disabled=!playing)
 }
 const bankButtons=banks.map((name,i)=>make($('gbBanks'),name,()=>{mode(false,false);send('grooveBank',i)}))
 presets.forEach((name,i)=>$('gbPreset').add(new Option(name,i)))
 $('gbPreset').value=1
 $('gbLoad').onclick=()=>{mode(false,false);send('groovePreset',+$('gbPreset').value)}
 const mapping={gbCopy:'grooveCopy',gbUndo:'grooveUndo',gbNow:'grooveNow',gbQueue:'grooveTake',gbScene:'sceneTake',gbCancel:'cancel'}
 for(const [id,action] of Object.entries(mapping))$(id).onclick=()=>{mode(false,false);send(action)}
 $('gbGridSize').onchange=e=>send('quantize',+e.target.value)
 $('gbLeft').onclick=()=>edit('rotate',-1)
 $('gbRight').onclick=()=>edit('rotate',1)
 const tools=[...root.querySelectorAll('[data-tool]')]
 for(const button of tools)button.onclick=()=>{tool=+button.dataset.tool;sync()}
 const labels=['A','B♭','B','C','C♯','D','E♭','E','F','F♯','G','A♭']
 for(let j=-12;j<=24;j++)$('gbNote').add(new Option(labels[(j+12)%12]+(Math.floor((j+33)/12)-1),j))
 $('gbNote').onchange=e=>edit('note',+e.target.value)
 $('gbSlide').onclick=()=>edit('slide',!read().work.rows[3].slides[step])
 $('gbTranspose').onchange=e=>edit('transpose',Math.min(12,Math.max(-12,Math.round(+e.target.value))))
 sources.forEach(name=>$('gbRoute').add(new Option(name,name)))
 $('gbRoute').onchange=e=>edit('route',e.target.value)
 const params=Object.entries({length:'Last step',level:'Level',chance:'Chance',swing:'Swing',backing:'Track'}).map(([key,label])=>{
   const item=doc.createElement('label')
   item.innerHTML='<span>'+label+'</span><b></b><input type="range" min="'+(key==='length'?1:0)+'" max="'+(key==='length'?16:key==='swing'?45:100)+'">'
   root.querySelector('.gbknobs').append(item)
   const slider=item.querySelector('input')
   slider.id='gb-'+key
   slider.oninput=()=>{if(!writing)edit(key,+slider.value);else item.querySelector('b').textContent=slider.value}
   slider.onchange=()=>{if(writing)edit(key,+slider.value)}
   return {key,slider,value:item.querySelector('b')}
 })
 const grid=$('gbGrid')
 const ruler=doc.createElement('div');ruler.className='gbruler';grid.append(ruler)
 ruler.innerHTML='<b>PART</b><b>M</b>'+Array.from({length:16},(_,j)=>'<b>'+(j+1)+'</b>').join('')
 const rows=lanes.map((name,i)=>{
   const line=doc.createElement('div');line.className='gbrow';line.dataset.kind=i<4?'sound':'image';grid.append(line)
   const part=make(line,name,()=>{row=i;sync()})
   const mute=make(line,'M',()=>send('grooveMute',{row:i,on:!read().mutes[i]}))
   mute.title='Live mute · '+name;mute.setAttribute('aria-label',mute.title)
   const pads=Array.from({length:16},(_,j)=>{
     const pad=make(line,'',()=>{
       row=i;step=j
       if(tool===4){sync();return}
       edit('pad',read().work.rows[i].steps[j]===tool?0:tool)
     })
     pad.id='pad-'+i+'-'+j;pad.setAttribute('aria-label',name+' step '+(j+1))
     return pad
   })
   return {part,mute,pads,line}
 })
 function sync(){
   const {work,bank,mutes,canUndo}=read(),r=work.rows[row]
   bankButtons.forEach((el,i)=>el.classList.toggle('active',i===bank))
   tools.forEach(el=>el.classList.toggle('active',+el.dataset.tool===tool))
   $('gbPart').textContent=lanes[row]
   $('gbUndo').disabled=!canUndo
   $('gbBass').hidden=row!==3;$('gbRouteBox').hidden=row<4
   $('gbNote').value=r.notes[step];$('gbStep').textContent='Step '+(step+1)
   $('gbSlide').classList.toggle('active',r.slides[step])
   $('gbTranspose').value=work.transpose
   $('gbRoute').value=r.route
   mode(writing,recording)
   params.forEach(({key,slider,value})=>{
     const n=r[key]??work[key]
     slider.value=n;value.textContent=n+(key==='length'?'':'%')
   })
   rows.forEach(({part,mute,pads,line},i)=>{
     const lane=work.rows[i]
     part.classList.toggle('active',row===i)
     mute.setAttribute('aria-pressed',mutes[i])
     line.classList.toggle('routed',lane.route!=='Steps')
     pads.forEach((pad,j)=>{
       pad.classList.toggle('selected',row===i&&step===j)
       if(pad.dataset.mode===String(lane.steps[j])&&pad.disabled===(j>=lane.length)&&pad.route===lane.route)return
       pad.route=lane.route;pad.dataset.mode=lane.steps[j];pad.disabled=j>=lane.length
       pad.setAttribute('aria-pressed',!!lane.steps[j])
       pad.title=lanes[i]+' '+(j+1)+' · '+['Off','Hit','Accent','Double'][lane.steps[j]]+(lane.route==='Steps'?'':' · driven by '+lane.route)
     })
   })
 }
 let previous=''
 function tick(b,playing,pending){
   if($('groovePanel').hidden){previous='';return}
   const {work,liveBank,revision,bank}=read()
   const pos=playing?cursor(b,work.swing):-1
   const key=[pos,bank,revision,pending?.bank,pending?.target,pending?.kind,$('quant').value,work.rows.map(r=>r.length)].join('/')
   if(key===previous)return
   previous=key
   $('gbLive').textContent='LIVE '+banks[liveBank]
   $('gbCue').textContent=pending?'→ '+(pending.bank==null?'Video':banks[pending.bank])+' · '+(1+Math.floor(pending.target/4))+'.'+(1+pending.target%4):''
   $('gbGridSize').value=$('quant').value
   $('gbCancel').disabled=!pending
   $('gbGridSize').disabled=$('gbNow').disabled=!!pending
   $('gbQueue').disabled=$('gbScene').disabled=!playing||!!pending
   rows.forEach((line,i)=>{
     line.active?.classList.remove('playing')
     line.active=line.pads[pos%work.rows[i].length]
     line.active?.classList.add('playing')
   })
 }
 sync()
 return {sync,tick,transport,play,leave:()=>mode(false,false)}
}
