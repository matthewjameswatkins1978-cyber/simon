import {sampler} from './sampler.mjs'
import {grooveSpec,voices,lanes,sources,presets,banks,cursor} from './groove.mjs'

// The embedded Windows runtime has no reliable Web MIDI permission prompt.
// Keep device ownership and note dispatch identical in the browser and desktop.
function desktopAccess(host,report){
 return new Promise((resolve,reject)=>{
  const inputs=new Map()
  const session={inputs,dispose(){host.removeEventListener('message',receive);host.postMessage('midi:stop')}}
  const timeout=setTimeout(()=>{session.dispose();reject(Error('MIDI service unavailable'))},4000)
  function receive({data}){
   if(data.midi==='ports'){
    clearTimeout(timeout)
    for(const id of inputs.keys())if(!data.names.includes(id))inputs.delete(id)
    for(const id of data.names)if(!inputs.has(id))inputs.set(id,{
     id,name:id,state:'connected',
     open(){this.status='Opening…';host.postMessage('midi:open:'+id)},
     close(){host.postMessage('midi:close');return Promise.resolve()}
    })
    session.onstatechange?.();resolve(session)
   }
   const device=inputs.get(data.id)
   if(!device?.onmidimessage)return
   if(data.midi==='opened')report(device.status=data.error?'MIDI busy · reconnect ('+data.error+')':'Ready')
   if(data.midi==='data'){
    const v=data.bytes
    device.onmidimessage({currentTarget:device,data:[v&255,(v>>8)&127,(v>>16)&127]})
   }
  }
  host.addEventListener('message',receive)
  host.postMessage('midi:list')
 })
}
export function groovePanel(doc,send,read,audition,beatNow,sampleTools,perform){
 const $=id=>doc.getElementById(id)
 const root=$('sequencer')
 root.innerHTML=`
 <div class="gbline"><b>GROOVE</b><output id="gbLive"></output><span id="gbCue"></span><i></i><button id="gbWrite" aria-pressed="false" title="Apply this draft and hear subsequent step edits live">Live edit</button><button id="gbUndo">Undo</button></div>
 <div id="gbBanks"></div>
 <div class="gbline"><select id="gbPreset" aria-label="Pattern starter"></select><button id="gbLoad">Load draft</button><button id="gbCopy">Copy live</button><button id="gbNotes" title="Bass piano roll">Notes</button><button id="gbChords">Chords</button></div>
 <div id="gbGrid"></div>
 <div id="gbOctaves" hidden>
 <div class="gbline"><button id="gbDown">− Oct</button><span id="gbRange"></span><button id="gbUp">+ Oct</button><i></i><small>Click to place · repeat to clear</small></div>
 <div class="gbline"><button id="gbMidi">MIDI</button><select id="gbInputs" aria-label="MIDI input"></select><button id="gbEntry" disabled>Step in</button><span id="gbMidiState" role="status">Off</span></div></div>
 <div class="gbline" id="gbKeys" hidden><select id="gbVoice" aria-label="Chord instrument"></select><label>Level <input type="range" id="gbVolume" min="0" max="100"></label><label>Gate <select id="gbGate" title="Length in sixteenths"></select></label><button id="gbClear">Clear step</button></div>
 <div class="gbline" id="gbStack" hidden></div>
 <div id="sampler" hidden></div>
 <div id="gbRoll" hidden></div>
 <div class="gbline" id="gbPads"><button id="gbRecord" aria-pressed="false" title="Capture performance pads into the draft">● Rec</button></div>
 <div class="gbline" id="gbTools"><b id="gbPart"></b><i></i><button data-tool="1">Hit</button><button data-tool="2">Accent</button><button data-tool="3">Double</button><button data-tool="4">Select</button><button id="gbLeft" title="Rotate left">←</button><button id="gbRight" title="Rotate right">→</button></div>
 <div class="gbline" id="gbBass"><label for="gbNote" id="gbStep"></label><select id="gbNote"></select><button id="gbSlide">Slide</button><label for="gbTranspose">Key ±</label><input type="number" id="gbTranspose" min="-12" max="12"></div>
 <div class="gbline" id="gbRouteBox"><label for="gbRoute">Motion source</label><select id="gbRoute"></select><label for="gbRelease">Release</label><select id="gbRelease" title="Extra time to fade to 1% in beats"></select></div>
 <div class="gbknobs"></div>
 <div class="gbline"><button id="gbNow">Apply now</button><button id="gbQueue">Queue groove</button><button id="gbScene">With picture</button><button id="gbCancel">Cancel</button></div>
 <div class="gbline gbfoot"><span id="gbHint"></span><i></i><select id="gbGridSize" aria-label="Groove take boundary"><option value="1">Beat</option><option value="4">Bar</option><option value="8">2 bars</option><option value="16">4 bars</option></select></div>`
 let row=0,step=0,tool=1
 const make=(parent,label,fn)=>{
   const el=doc.createElement('button');el.textContent=label;el.onclick=fn;parent.append(el);return el
 }
 let writing=false,recording=false
 function mode(live,rec){
   if(recording&&!rec)finish()
   if(rec)arm(false)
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
   if(playingNow&&!playing){silence();arm(false)}
   playingNow=playing
   $('spGrab').disabled=!playing
   $('spGrab').title=playing?'Capture the next complete bar of the mix':'Start playback to capture a bar'
   keys.forEach(({key})=>key.disabled=!playing)
   if(!playing||pending)mode(false,false)
   $('gbWrite').disabled=!playing||!!pending
   $('gbRecord').disabled=!playing
   pads.forEach(p=>p.disabled=!playing)
 }
 const bankButtons=banks.map((name,i)=>make($('gbBanks'),name,()=>{leave();send('grooveBank',i)}))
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
 $('gbNote').onchange=e=>edit('place',{note:+e.target.value,gate:read().work.rows[3].steps[step]||1})
 $('gbSlide').onclick=()=>edit('slide',!read().work.rows[3].slides[step])
 $('gbTranspose').onchange=e=>edit('transpose',Math.min(12,Math.max(-12,Math.round(+e.target.value))))
 sources.forEach(name=>$('gbRoute').add(new Option(name,name)))
 for(const [i,label] of ['Direct','⅛ beat','¼ beat','½ beat','1 beat','2 beats','4 beats'].entries())$('gbRelease').add(new Option(label,grooveSpec.releaseBeats[i]))
 $('gbRelease').onchange=e=>edit('release',+e.target.value)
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
 const pitch=n=>labels[((n%12)+12)%12]+(Math.floor((n+33)/12)-1)
 let poly=false,take=null,stepGate=4
 const held=new Set()
 const nameOf=k=>pitch(k-33)
 const chordAt=j=>read().work.keys.steps[j]
 voices.forEach((v,i)=>$('gbVoice').add(new Option(v,i)))
 for(let i=1;i<=16;i++)$('gbGate').add(new Option(i,i))
 let sampling=false
 const sampleButton=make($('gbBanks'),'Sampler',()=>{
   if(sampling&&poly){sampling=false;sync();return}
   sampling=true;openNotes(true,true)
   const keys=read().work.keys
   if(keys.sample.id&&keys.voice!==6)edit('voice',6)
 })
 sampleButton.id='gbSampler'
 const docked=()=>$('sampler').parentElement.id==='smSampleDock'
 const sampleSync=sampler(doc,sampleTools,read,(key,value,r=3,s=0)=>docked()?send(read().bank===read().liveBank?'grooveLiveEdit':'grooveEdit',{row:r,key,value,step:s+1}):edit(key,value,r,s),key=>{
   if(docked()){
    if(!playingNow){$('spStatus').textContent='Press Start for sound';return}
    sampleTools.preview(key,105)
    setTimeout(()=>sampleTools.preview(key,0),240)
    return
   }
   if(!playingNow&&!armed){midiStatus('Start or Step in');return}
   if(held.has(key))return
   midiChord(144,key,100)
   setTimeout(()=>midiChord(128,key,0),200)
 },()=>{sampling=false;sync()})
 $('gbVoice').onchange=e=>{
   const voice=+e.target.value
   sampling=voice===6
   if(sampling&&!read().work.keys.sample.id){sync();return}
   edit('voice',voice)
 }
 $('gbVolume').onchange=e=>edit('keysLevel',+e.target.value)
 $('gbGate').onchange=e=>{
   stepGate=+e.target.value
   edit('chord',{...chordAt(step),gate:stepGate})
 }
 $('gbClear').onclick=()=>edit('chord',{notes:[],gate:chordAt(step).gate})
 function silence(){
   audition(null,0)
   held.clear();take=null
 }
 function finish(){
   const t=take
   if(!t)return
   take=null
   const gate=t.live?Math.min(16,Math.max(1,Math.round((beatNow()-t.start)*4))):t.gate
   step=t.live?t.at:(t.at+gate)%16
   edit('chord',{notes:[...t.notes.values()],gate},3,t.at)
   midiStatus('Step '+(t.at+1)+' · '+t.notes.size+' notes')
 }
 function midiChord(status,key,velocity){
   const msg=status&240
   if(msg===176&&(key===120||key===123)){silence();return}
   if(msg!==128&&msg!==144)return
   if(key<24||key>96){midiStatus('Range C1 – C7');return}
   if(msg===128||!velocity){
     held.delete(key);audition(key,0)
     if(take&&![...take.notes.keys()].some(k=>held.has(k)))finish()
     return
   }
   if(recording&&take&&performance.now()-take.time>95)finish()
   if((!held.has(key)&&held.size>=8)||(take&&!take.notes.has(key)&&take.notes.size>=8)){midiStatus('8 notes max');return}
   held.add(key)
   if(playingNow)audition(key,velocity)
   if(recording||armed){
     if(!take){
       const start=recording?beatNow():0,swing=read().work.swing
       // Odd steps are delayed, shifting each nearest-step boundary by half the swing.
       const at=recording?Math.floor(Math.max(0,start*4+.5-swing*.005))%16:step
       take={at,start,time:performance.now(),live:recording,gate:stepGate,notes:new Map()}
       if(key<base||key>base+12)base=Math.min(84,12*Math.floor(key/12))
     }
     take.notes.set(key,{key,velocity})
   }
   midiStatus([...held].map(nameOf).join(' ')+(playingNow?'':' · Start for sound'))
 }
 let notesOpen=false,base=0,playColumn=-1
 const roll=$('gbRoll'),columns=[],keys=[]
 function openNotes(on,chords=false){
   silence()
   if(poly!==chords){arm(false);mode(false,false)}
   poly=chords
   if(!poly)sampling=false
   notesOpen=on
   if(!on)arm(false)
   if(on){
     row=3
     const r=read().work.rows[3]
     if(!poly&&step>=r.length)step=0
     const n=r.notes[step]
     base=poly?60:n<0?-12:n>12?12:0
   }
   sync()
 }
 $('gbNotes').onclick=()=>openNotes(!notesOpen||poly)
 $('gbChords').onclick=()=>openNotes(!poly,!poly)
 $('gbDown').onclick=()=>{base=Math.max(poly?24:-12,base-12);sync()}
 $('gbUp').onclick=()=>{base=Math.min(poly?84:12,base+12);sync()}
 function place(n,j){
   if(poly){
     step=j
     const c=chordAt(j),notes=c.notes.filter(x=>x.key!==n)
     if(notes.length===c.notes.length){
       if(notes.length>=8){midiStatus('8 notes max');return}
       notes.push({key:n,velocity:96})
       preview(n)
     }
     edit('chord',{notes,gate:c.gate})
     return
   }
   const r=read().work.rows[3],mode=r.steps[j]
   step=j
   if(tool===4){sync();return}
   const same=mode&&r.notes[j]===n
   const gate=same&&(tool===1||mode===tool)?0:tool===1&&mode?mode:tool
   edit('place',{note:n,gate},3,j)
 }
 const head=doc.createElement('div');head.className='noteLine rollHead';roll.append(head)
 function preview(n){
   if(!playingNow||held.has(n))return
   audition(n,96)
   setTimeout(()=>{if(!held.has(n))audition(n,0)},280)
 }
 const rollTitle=make(head,'Bass',()=>openNotes(false));rollTitle.title='Back to all parts'
 for(let j=0;j<16;j++){
   const el=make(head,'',()=>{
     step=j
     if(poly){
       const k=chordAt(j).notes[0]?.key
       if(k<base||k>base+12)base=Math.min(84,12*Math.floor(k/12))
       sync();return
     }
     const n=read().work.rows[3].notes[j]
     if(n<base||n>base+12)base=poly?60:n<0?-12:n>12?12:0
     sync()
   })
   el.id='noteStep'+j
   columns.push({el,cells:[]})
 }
 for(let i=12;i>=0;i--){
   const line=doc.createElement('div');line.className='noteLine';roll.append(line)
   const key=make(line,'',()=>poly?preview(base+i):send('grooveHit',{row:3,note:base+i,accent:false,write:false}))
   keys.push({key,line,i})
   for(let j=0;j<16;j++){
     const cell=make(line,'',()=>place(base+i,j))
     cell.id='note-'+i+'-'+j
     columns[j].cells[i]=cell
   }
 }
 function drawRoll(work){
   grid.hidden=notesOpen;roll.hidden=!notesOpen||sampling
   $('sampler').hidden=!sampling&&!docked()
   sampleButton.setAttribute('aria-pressed',sampling)
   if(sampling||docked())sampleSync()
   $('gbOctaves').hidden=!notesOpen
   $('gbNotes').textContent=poly?'Bass':notesOpen?'All parts':'Notes'
   $('gbNotes').setAttribute('aria-pressed',notesOpen&&!poly)
   $('gbChords').setAttribute('aria-pressed',poly)
   $('gbChords').textContent=poly?'All parts':'Chords'
   $('gbKeys').hidden=$('gbStack').hidden=!poly
   $('gbTools').hidden=poly
   root.querySelector('.gbknobs').style.display=poly?'none':''
   rollTitle.textContent=poly?'Keys':'Bass'
   if(poly){
     const c=work.keys.steps[step]
     $('gbVoice').value=work.keys.voice
     $('gbVolume').value=work.keys.level
     $('gbGate').value=armed&&poly?stepGate:c.gate
     $('gbStack').textContent='Step '+(step+1)+' · '+(c.notes.map(n=>nameOf(n.key)).join('  ')||'Stack notes here')+' · Gate in 16ths'
   }
   if(!notesOpen)return
   const r=work.rows[3],name=poly?nameOf:n=>pitch(n+work.transpose)
   $('gbDown').disabled=base===(poly?24:-12);$('gbUp').disabled=base===(poly?84:12)
   $('gbRange').textContent=name(base)+' – '+name(base+12)
   keys.forEach(({key,line,i})=>{
     const n=name(base+i)
     key.disabled=!playingNow;key.textContent=n;key.title='Play '+n+' live during playback'
     line.classList.toggle('blackKey',/[♭♯]/.test(n))
   })
   columns.forEach(({el,cells},j)=>{
     const notes=work.keys.steps[j].notes
     const active=poly?Number(!!notes.length):r.steps[j],n=r.notes[j],disabled=!poly&&j>=r.length
     const caption=poly?notes.length+'♪':name(n)
     el.disabled=disabled;el.classList.toggle('chosen',j===step)
     el.textContent=(j+1)+'\n'+(active?caption:'·')
     el.title='Select step '+(j+1)+(active?' · '+caption:'')
     cells.forEach((cell,i)=>{
       const on=poly?notes.some(x=>x.key===base+i):active&&n===base+i
       cell.disabled=disabled;cell.dataset.gate=on?active:0
       cell.textContent=on&&!poly?(r.slides[j]?'↗':active===2?'+':active===3?'Ⅱ':''):''
       cell.setAttribute('aria-pressed',!!on)
       const label=name(base+i)+' · step '+(j+1)
       cell.title=label;cell.setAttribute('aria-label',label)
     })
   })
 }
 function highlight(j){
   if(j===playColumn)return
   for(const k of [playColumn,j]){
     const col=columns[k]
     if(col)for(const el of [col.el,...col.cells])el.classList.toggle('running',k===j)
   }
   playColumn=j
 }
 let access=null,input=null,armed=false,playingNow=false,disposed=false
 const midiStatus=text=>{$('smRoot')?.oninputstate?.(text,input?.id);$('gbMidiState').textContent=text;$('gbMidiState').title=text}
 function arm(on){
   if(armed&&!on)finish()
   if(on&&poly)stepGate=chordAt(step).gate
   armed=on
   if(poly)$('gbGate').value=on?stepGate:chordAt(step).gate
   $('gbEntry').setAttribute('aria-pressed',on)
   $('gbEntry').textContent=on?'Step in ●':'Step in'
 }
 function disconnect(){
   $('smRoot')?.onmidireset?.()
   perform?.input(null)
   silence()
   arm(false)
   if(input){input.onmidimessage=null;input.close?.().catch(()=>{});input=null}
 }
 function midiNote(event){
   if(disposed||event.currentTarget!==input)return
   const [status,key,velocity]=event.data
   if((status&240)===176&&(key===120||key===123)){$('smRoot')?.releaseNotes?.();silence();return}
   if(event.data.length===3&&(status&240)===176&&$('smRoot')?.onmacro?.(key,velocity))return
   if(event.data.length===3)perform?.midi(status,key,velocity)
   const studio=$('smRoot')
     if(studio&&!studio.hidden){
       const kind=status&240
       if(event.data.length===3&&(kind===128||kind===144)){
        studio.playNote?.(key,kind===128?0:velocity,playingNow?beatNow():null)
       }
       return
     }
     if(!notesOpen||$('groovePanel').hidden){
       if((status&240)===128||(status&240)===144&&!velocity)audition(key,0)
       return
     }
   if(poly)return midiChord(status,key,velocity)
   if((status&240)!==144||!velocity||key>127)return
   const work=read().work,r=work.rows[3]
   let n=key-33-work.transpose
   while(n>24)n-=12
   while(n< -12)n+=12
   const accent=velocity>=110||tool===2
   const label=pitch(n+work.transpose)+(n+33+work.transpose!==key?' (folded)':'')
   if(playingNow)send('grooveHit',{row:3,note:n,accent,write:recording})
   if(armed&&!recording){
     const at=step%r.length
     step=(at+1)%r.length
     if(n<base||n>base+12)base=poly?60:n<0?-12:n>12?12:0
     edit('place',{note:n,gate:tool===3?3:accent?2:1},3,at)
     midiStatus(label+' → '+(at+1))
   }else midiStatus(label+(playingNow?'':' · press Start to hear'))
 }
 let preferred='',auto=true
 function attach(device){
   input=device
   if(!input)return
   preferred=input.id
   input.onmidimessage=midiNote;perform?.input(input.id)
   const current=input
   input.open?.()?.catch(()=>{if(current===input)midiStatus('Cannot open MIDI · retry')})
 }
 function listInputs(){
   if(disposed||!access)return
   const menu=$('gbInputs'),id=input?.id
   menu.replaceChildren(new Option('Select MIDI input',''))
   for(const device of access.inputs.values())if(device.state==='connected')menu.add(new Option(device.name||'Keyboard',device.id))
   menu.value=id||''
   if(id&&!menu.value)disconnect()
   if(!input&&auto){
    const ports=[...access.inputs.values()].filter(d=>d.state==='connected')
    const match=ports.find(d=>d.id===preferred)||(!preferred&&(ports.find(d=>/keystep/i.test(d.name))||(ports.length===1&&ports[0])))
    if(match){attach(match);menu.value=input.id}
   }
   $('gbEntry').disabled=!input
   midiStatus(input?(access.dispose?input.status||'Opening…':'Ready'):menu.options.length>1?'Choose input':'Waiting for keyboard')
 }
 $('gbInputs').onchange=e=>{
   disconnect()
   auto=!!e.target.value;attach(access?.inputs.get(e.target.value))
   listInputs()
 }
 $('gbMidi').onclick=async()=>{
   if(access){
     disconnect();access.onstatechange=null;access.dispose?.();access=null;auto=true;preferred=''
     $('gbMidi').textContent='MIDI';$('gbInputs').replaceChildren();$('gbEntry').disabled=true;midiStatus('Off');return
   }
   sampleTools.audio.resume().catch(()=>midiStatus('Audio blocked · click a module'))
   const nav=doc.defaultView.navigator
   const host=window.chrome?.webview
   if(!host&&!nav.requestMIDIAccess){midiStatus('Use Chrome or Edge');return}
   $('gbMidi').disabled=true
   try{
     const granted=await (host?desktopAccess(host,midiStatus):nav.requestMIDIAccess({sysex:false}))
     if(disposed){granted.dispose?.();return}
     access=granted;access.onstatechange=listInputs
     $('gbMidi').textContent='Disconnect';listInputs()
   }catch{midiStatus('MIDI unavailable · check site permissions')}
   finally{$('gbMidi').disabled=false}
 }
 $('gbEntry').onclick=()=>{
   if(!input)return
   if(recording)mode(false,false)
   arm(!armed)
 }
 function leave(){silence();arm(false);mode(false,false)}
 function dispose(){disposed=true;disconnect();if(access){access.onstatechange=null;access.dispose?.()}}
 const grid=$('gbGrid')
 const ruler=doc.createElement('div');ruler.className='gbruler';grid.append(ruler)
 ruler.innerHTML='<b>PART</b><b>M</b>'+Array.from({length:16},(_,j)=>'<b>'+(j+1)+'</b>').join('')
 const rows=lanes.map((name,i)=>{
   const line=doc.createElement('div');line.className='gbrow';line.dataset.kind=i<4?'sound':'image';grid.append(line)
   const part=make(line,name,()=>{row=i;if(i===3)openNotes(true);else sync()})
   if(i===3)part.title='Open Bass piano roll'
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
   drawRoll(work)
   bankButtons.forEach((el,i)=>el.classList.toggle('active',i===bank))
   tools.forEach(el=>el.classList.toggle('active',+el.dataset.tool===tool))
   $('gbPart').textContent=lanes[row]
   $('gbUndo').disabled=!canUndo
   $('gbBass').hidden=poly||row!==3;$('gbRouteBox').hidden=row<4
   $('gbNote').value=r.notes[step];$('gbStep').textContent='Step '+(step+1)
   $('gbSlide').classList.toggle('active',r.slides[step])
   $('gbTranspose').value=work.transpose
   $('gbRoute').value=r.route
   $('gbRelease').value=r.release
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
   highlight(pos%(poly?16:work.rows[3].length))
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
 return {sync,tick,transport,play,leave,dispose,sampleSync}
}
