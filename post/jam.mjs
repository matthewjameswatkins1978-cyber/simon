import {resonance} from './resonance.mjs'
import {saveStudio,factory,templates} from './studio-file.mjs'
import {sequence,sliceAt,rack,trace} from './patch.mjs'
import {studioView} from './studio.mjs'
import {performanceDesk} from './score.mjs'
import {followClock} from './tempo.mjs'
import {filmVoices,filmBlend,whole,bounds,sameClip,frameAt,clipFor,filmPanel,bindHand} from './film.mjs'
import {cursor,createGroove,banks} from './groove.mjs'
import {groovePanel} from './groove-ui.mjs'
import {assistantDesk} from './assistant.mjs'
import {bucket} from './bucket.mjs'
import {createVisualiser} from './visualiser.mjs'
import {initialFX,names,label,surface,morphAt,advanceAt,phaseAt,prepareFX,restoreFX} from './living.mjs'
import {snapshot,download,stageShow} from './show.mjs'
import {decodeLocal} from './materials.mjs'
import {opticalDefault,restoreOptical,opticalPreset,sameOptical,printOptical,describeFrame} from './optical.mjs'
import {SharedClock,ParamRegistry,PerformanceConsole,makeRat,materialFieldCreate,materialStep} from './engine.js'
import {Governor} from './governor.mjs'
import {port,humanCommands} from './contract.mjs'
const shell=document.getElementById('desk')
let ui=shell?null:document, previewMix=1
const absent={setAttribute(){},getContext(){return null}}
const $=id=>ui?.getElementById(id)??absent
const governor=new Governor()
let health=governor.sample({}),lastSample=performance.now()
function target(){
 const c=document.createElement('canvas')
 c.width=640;c.height=360
 return c.getContext('2d')
}
const clock=new SharedClock({tempoBpm:makeRat(120,1),meter:{num:4,den:4,beatUnit:'quarter'},ppq:480,sampleRate:48000,fps:24})
const registry=new ParamRegistry(),paramId='post.video.mix'
registry.register({id:paramId,label:'A/B',kind:'continuous',unit:'normalized',min:0,max:1,defaultValue:0,disconnectPolicy:'hold-last'})
registry.defineControl({id:'desk.mix',kind:'fader',paramId,label:'Crossfade'})
const desk=new PerformanceConsole(clock,registry)
const audio=new AudioContext({sampleRate:48000}),gain=audio.createGain()
const viz=createVisualiser(audio)
const patch=rack(()=>grade.read())
let studio=null
import {grading,automation,normalised,units} from './colour.mjs'
import {mixer} from './returns.mjs'
const master=audio.createGain()
master.connect(gain)
const bus=audio.createGain(),grooveBox=createGroove(audio,bus,patch),plans=new WeakMap()
const resonator=resonance(audio,bus,grooveBox,patch)
let grooveView=null
import {tapeDeck} from './tape.mjs'
const returns=mixer(audio,bus,[...grooveBox.sendSources,[resonator.sendSource],[grooveBox.backing]],master)
const grade=grading(target,returns)
const tape=tapeDeck(audio,bus,master,()=>beat(now()),v=>runControl('tapeLevel',v))
viz.state.on=location.hash==='#visualiser'
function vizSync(){viz.sync(ui,!!source||starting,assets.get(sound)?.name,source?.trackName)}
function vizMode(on){
 if(viz.state.loading||starting)return receipt('visualiser','refused','Wait until the music is ready')
 if(pending)cancel()
 if(on&&desk.consoleState.visualFrozen)return receipt('visualiser','refused','Release Freeze first')
 if(on&&studio?.read().open)studio.panel({op:'close'})
 perform.halt();dissolve=null;hold=null;viz.state.on=on
 rev++;syncControls();render(true)
 return receipt('visualiser','applied',on?'Visualiser · live controls':'Desk restored')
}
async function selectMusic(file){
 if(source||starting||viz.state.loading||loading||!ready)return receipt('music','refused','Stop playback before selecting music')
 try{
   const load=viz.select(file)
   vizSync()
   await load
   rev++
   return receipt('music','applied','Music ready · press Start')
 }catch(e){return receipt('music','refused',e.message)}
 finally{vizSync();refreshMaterials()}
}
function adjust(key,value){
 if(!viz.state.on)return receipt('visualiser','refused','Open Visualiser first')
 const previousFX=viz.state.fx
 viz.update(key,value)
 if(source&&['from','to','palette'].includes(key)&&previousFX[key]!==value){
   // While editing several selectors in succession keep a single outgoing look.
   if(!dissolve||dissolve.progress>.5)dissolve={fx:previousFX,start:beat(now()),duration:1,progress:0}
 }
 rev++;dirty=true;vizSync()
}
gain.gain.value=.36
gain.connect(audio.destination)
const tempo=followClock(map=>{
 returns.clock(map);returns.tempo(map.bpm);grooveBox.tempo(map);tape.map(map);resonator.tempo(map)
 meter?.port.postMessage({map})
})
let capture=null,captureID=0
function grabBar(){
 if(!source||starting)throw Error('Start playback first')
 if(capture)throw Error('Already capturing')
 return new Promise((resolve,reject)=>{
   const id=++captureID,pcm=new Float32Array(48000*8)
   capture={id,resolve,reject}
   meter.port.postMessage({grab:{id,pcm,target:4*Math.ceil((beat(now())+.12)/4),length:0}},[pcm.buffer])
 })
}
let detector,micStream,micInput,micMeter,micSink,micRequest=0,micError=''
function closeRoom(keep=true){
 micRequest++
 if(ui)$('roomMic').dataset.wait='no'
 if(micStream){
  for(const t of micStream.getTracks())t.stop()
  micInput?.disconnect();micMeter?.disconnect();micSink?.disconnect();micSink=null
  if(micMeter)micMeter.port.onmessage=null
  micStream=micInput=micMeter=null
 }
 const t=audio.currentTime,s=tempo.state(t)
 if(keep&&s.mode==='mic')tempo.set(t,s.bpm)
 tempoUI()
}
async function roomToggle(){
 if(micStream||$('roomMic').dataset.wait==='yes'){closeRoom();return}
 if(!source||starting||audio.state!=='running'){micError='Start playback first';tempoUI();return}
 const id=++micRequest
 micError=''
 $('roomMic').dataset.wait='yes';$('roomMic').textContent='Cancel mic'
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Mic unavailable')
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1},video:false})
  if(id!==micRequest||!source){stream.getTracks().forEach(t=>t.stop());return}
  micStream=stream
  micInput=audio.createMediaStreamSource(stream)
  micMeter=new AudioWorkletNode(audio,'meter',{outputChannelCount:[1],processorOptions:{room:true}})
  // The meter writes no audio. Zero the output explicitly as a second guard.
  const silence=micSink=audio.createGain();silence.gain.value=0
  micInput.connect(micMeter);micMeter.connect(silence);silence.connect(audio.destination)
  micMeter.port.onmessage=({data})=>{
   if(id===micRequest&&data.hit!=null)tempo.micHit(audio.currentTime,data.hit/audio.sampleRate-.006)
  }
  for(const track of stream.getAudioTracks())track.onended=()=>{
   if(id===micRequest){micError='Input lost · manual hold';closeRoom()}
  }
  tempo.set(audio.currentTime,'mic')
 }catch(err){
  if(id!==micRequest)return
  micError=err.name==='NotAllowedError'?'Mic denied':'Mic unavailable'
  closeRoom()
 }finally{if(id===micRequest){$('roomMic').dataset.wait='no';tempoUI()}}
}
const now=()=>source&&tempo.active()?(stats.audioStart+tempo.time(audio.currentTime))*1000:audio.currentTime*1000
function tempoUI(){
 if(!ui)return
 const s=tempo.state(audio.currentTime),button=$('tempoAuto'),input=$('tempoInput')
 const mic=$('roomMic')
 if(mic.dataset.wait!=='yes'){
   mic.textContent=micStream?'Mic ● '+Math.round(s.confidence*100)+'%':micError||'Mic'
   mic.classList.toggle('active',!!micStream)
   mic.title=micStream?'Disable microphone · keep this BPM':'Start playback, then enable local microphone tempo following'
 }
 $('roomHold').hidden=!micStream
 $('roomHold').textContent=s.hold?'Resume':'Hold'
 if(button.dataset.lock!==s.status){button.dataset.lock=s.status;button.textContent=s.status;button.setAttribute('aria-pressed',s.mode==='auto')}
 if(ui.activeElement!==input&&+input.value!==s.bpm)input.value=s.bpm
}
const beat=t=>{const {n,d}=clock.snapshot(t).beats;return n/d}
const cache=[],stats={prepared:false,frames:0,missed:0,intervals:new Uint32Array(1001),max:0,late:[],receipts:[],meter:null}
let buffer,meter,source,ready=false,starting=false,epoch=0,rev=0,pending=null,muted=false,offset=0,origin=0,direction=1,external
let dissolve=null,fadeBeats=1,beatPush=0
function transitionState(){
 return {fadeBeats,beatPush,progress:dissolve?.progress??null}
}
let historyIndex=-1
let dirty=false,previous=-1,lastTime=0,lastIndex=-1
const artLive=surface(),artPreview=surface()
const assets=new Map()
let editSide=null,artTarget='b',filmTarget='a'
const transportB={origin:0,offset:0,direction:1}
const fxOf=(look,side)=>side==='a'?look.fxA:look.fx
const clipOf=(look,side)=>side==='a'?look.clip:look.clipB
const usesInk=(look,side)=>side==='a'?look.inkA:look.inkB
const inkKey=side=>side==='a'?'inkA':'inkB'
const clipKey=side=>side==='a'?'clip':'clipB'
const fxKey=side=>side==='a'?'fxA':'fx'
const artSide=()=>editSide||'b',mediaSide=()=>editSide||'a'
const privateFx=()=>fxOf(work,artSide())
const liveFx=()=>fxOf(live,artTarget)
const filmDirection=()=>filmTarget==='a'?direction:transportB.direction
const cloneLook=look=>({...look,fx:restoreFX(look.fx),fxA:restoreFX(look.fxA),optical:restoreOptical(look.optical)})
function sourceName(look,side){
 return usesInk(look,side)?title(fxOf(look,side)):assets.get(look[side])?.name||'Media'
}
function routeValue(look,side){
 return usesInk(look,side)?fxOf(look,side).enabled?'ink':'field':look[side]
}
function syncSources(){
 if(!ui)return
 for(const side of ['a','b']){
   const select=$(side==='a'?'deck':'deckB')
   select.value=routeValue(work,side)
   $(side==='a'?'editA':'editB').classList.toggle('active',side===(editSide||(!$('artPanel').hidden||!$('bucketPanel').hidden?'b':'a')))
 }
 $('clipSide').textContent='PRIVATE '+mediaSide().toUpperCase()
 $('pick').textContent='＋ Add file to '+mediaSide().toUpperCase()
 $('liveA').textContent=sourceName(live,'a')
 $('liveTitle').textContent=sourceName(live,'b')
}
function route(side,id){
 if(!ready||!['ink','field'].includes(id)&&!assets.get(id)?.frames)return receipt('channel','refused','Select prepared media or Living Ink')
 editSide=side;syncFilm?.()
 if(id==='ink'||id==='field'){
   const result=updateArt({...privateFx(),enabled:id==='ink'});render(true);return result
 }
 return chooseVisual(id,side)
}
let live={b:'tide',inkA:false,inkB:true,fxA:{...initialFX,from:'field_flow',to:'field_phyllotaxis'},clipB:whole,clip:whole,a:'tide',overlay:'',opacity:.65,fx:initialFX,optical:opticalDefault},work={...live},sound='pulse',workRevision=0
const factoryLook=structuredClone(live)
let slots=Array(4).fill(null),tray,syncFilm,grid=4,hold=null
function slotAction(action,n){
 if(!ready||loading||viz.state.on)return receipt(action,'refused','Use the desk with prepared media')
 const i=n-1,item=slots[i]
 if(action==='storeLook')slots[i]={look:cloneLook(work),mix:previewMix}
 else if(!item)return receipt(action,'refused','Empty look '+n)
 else if(action==='clearLook')slots[i]=null
 else{
   prepareFX(item.look.fx);prepareFX(item.look.fxA)
   work=cloneLook(item.look)
   previewMix=item.mix
   workRevision++;syncControls();refreshMaterials();render(true)
 }
 tray?.refreshSlots()
 return receipt(action,'applied',({storeLook:'Stored private look ',clearLook:'Cleared look ',recallLook:'Private · recalled look '})[action]+n,{slot:n,workRevision})
}
let loading=false,loadMessage='',soundSelection='pulse'
for(const key of ['morph','motion']){
 const id='post.graphics.'+key
 registry.register({id,label:key,kind:'continuous',unit:'normalized',min:0,max:1,defaultValue:initialFX[key],disconnectPolicy:'hold-last'})
 registry.defineControl({id:'desk.'+key,kind:'fader',paramId:id,label:key})
}
prepareFX(initialFX)
function updateArt(fx){
 prepareFX(fx)
 const side=artSide()
 work={...work,[inkKey(side)]:true,[fxKey(side)]:restoreFX(fx)};workRevision++
 if(previewMix===(side==='a'?1:0))previewMix=1-previewMix
 dirty=true;syncControls()
 return receipt('art','applied',pending?'Editing preview · queued pair unchanged':'Private · '+title(fx))
}
function title(fx){return fx.enabled?label(fx.from)+' ↔ '+label(fx.to):'Pigment field'}
function setMorph(fx,value){
 if(!fx.cycle||!source)return {...fx,morph:value,cycle:0,phase:0}
 const b=beat(now()),music=viz.state.music
 const angle=Math.acos(1-2*value)/(2*Math.PI)
 const position=phaseAt(fx,b,music)>.5?1-angle:angle
 return {...fx,morph:value,phase:((position-advanceAt(fx.cycle,b,music))%1+1)%1}
}
function setCycle(fx,cycle){
 const b=beat(now()),music=viz.state.music,m=morphAt(fx,b,music)
 const angle=fx.cycle?phaseAt(fx,b,music):Math.acos(1-2*m)/(2*Math.PI)
 return {...fx,cycle,morph:m,phase:cycle?((angle-advanceAt(cycle,b,music))%1+1)%1:0}
}
function liveArt(key,value){
 if(!usesInk(live,artTarget)||!liveFx().enabled)return receipt('art','refused','Take a Living Ink pair first')
 if(pending)cancel()
 const fx=key==='cycle'?setCycle(liveFx(),value):key==='morph'?setMorph(liveFx(),value):{...liveFx(),[key]:value}
 live={...live,[fxKey(artTarget)]:fx}
 rev++;dirty=true;syncControls()
 if(key!=='cycle')perform.note(key==='motion'?'liveMotion':'liveMorph',value)
 return receipt('liveArt','applied','Live · '+title(fx),{key,value})
}
function chooseLiveTargets(){
 const ink=side=>usesInk(live,side)&&fxOf(live,side).enabled
 const film=side=>!usesInk(live,side)&&assets.get(live[side])?.kind==='video'
 if(ink('a')!==ink('b'))artTarget=ink('a')?'a':'b'
 if(film('a')!==film('b'))filmTarget=film('a')?'a':'b'
}
function syncArt(){
 if(!ui)return
 syncSources()
 const f=privateFx()
 for(const k of ['from','to','cycle','palette'])$(k).value=f[k]
 $('period').value=f.period??16
 $('vary').textContent='Phase '+String(f.variation??0).padStart(2,'0')
 $('motion').value=f.motion*100
 $('musicRow').hidden=!f.enabled||f.cycle!=='music'
 $('sensitivity').value=f.sensitivity*100
 $('artTarget').value=artTarget
 $('filmTarget').value=filmTarget
 $('reverse').setAttribute('aria-pressed',filmDirection()===-1)
 $('liveCycle').value=liveFx().cycle
 $('liveMotion').value=liveFx().motion*100
 $('artTarget').title='Live controls for '+artTarget.toUpperCase()
 for(const k of ['liveMotion','liveCycle','liveMorph'])$(k).disabled=!usesInk(live,artTarget)||!liveFx().enabled
 $('original').classList.toggle('active',!f.enabled)
}
function bindArt(send){
 for(const id of ['from','to']){
   const menu=$(id)
   menu.replaceChildren()
   const groups={}
   for(const key of names){
     const family=key.split('_')[0]
     if(!groups[family]){
       const group=ui.createElement('optgroup');group.label=family.toUpperCase()
       menu.append(group);groups[family]=group
     }
     groups[family].append(new Option(label(key),key))
   }
 }
 const cycleOf=e=>e.target.value==='music'?'music':+e.target.value
 const edit=patch=>send('art',{...privateFx(),enabled:true,...patch})
 for(const k of ['from','to','palette'])$(k).onchange=e=>edit({[k]:e.target.value})
 $('morph').oninput=e=>edit(setMorph(privateFx(),+e.target.value/1000))
 $('sensitivity').oninput=e=>edit({sensitivity:+e.target.value/100})
 $('motion').oninput=e=>edit({motion:+e.target.value/100})
 $('cycle').onchange=e=>edit({...setCycle(privateFx(),cycleOf(e)),enabled:true})
 $('liveMorph').oninput=e=>send('liveMorph',+e.target.value/1000)
 $('liveCycle').onchange=e=>send('liveCycle',cycleOf(e))
 $('liveMotion').oninput=e=>send('liveMotion',+e.target.value/100)
 $('period').onchange=e=>edit({period:+e.target.value})
 $('vary').onclick=e=>edit({variation:((privateFx().variation??0)+(e.shiftKey?99:1))%100})
 const synths=names.filter(id=>id.startsWith('synth_'))
 $('synthPair').onclick=()=>{
   const i=(synths.indexOf(privateFx().from)+1)%synths.length
   edit({...initialFX,from:synths[i],to:synths[(i+2)%synths.length],cycle:2,period:8,motion:.82})
 }
 $('original').onclick=()=>edit({enabled:false})
 const preset=fx=>edit(privateFx().cycle==='music'?{...fx,cycle:'music',sensitivity:privateFx().sensitivity,phase:privateFx().phase}:fx)
 $('rosette').onclick=()=>preset(initialFX)
 $('press').onclick=()=>preset({...initialFX,from:'press_riso',to:'pixel_halftone',palette:'paper',cycle:4})
 $('tideFX').onclick=()=>preset({...initialFX,from:'field_flow',to:'field_phyllotaxis',motion:.95})
 tray=bucket(ui,send,()=>({assets,fx:privateFx(),slots,sourceName}))
 syncFilm=filmPanel(ui,send,()=>({asset:assets.get(work[mediaSide()]),clip:clipOf(work,mediaSide())}))
 const tabs=['art','media','bucket','film']
 for(const id of tabs)$(id+'Tab').onclick=()=>{
   for(const tab of tabs){
     $(tab+'Panel').hidden=id!==tab
     $(tab+'Tab').classList.toggle('active',id===tab)
   }
   $('slotMode').value='recall'
   tray.rows();syncFilm();syncSources()
 }
}
const chordFilm=target()
let playingSlices=[],inkBeat=0
function filmKeys(b){
 const q=patch.active,p=grooveBox.state().live
 if(hold||q.mute.includes(q.film)||!(q.film===30||q.film===9&&source))return []
 return filmVoices(clipOf(live,'a'),assets.get(live.a)?.frames.length||96,Math.floor(b*12),p.keys.steps,cursor(b,p.swing),q.film===30?grooveBox.liveNotes():null)
}
function position(b,look=live,side='a',bed=false){
 const length=assets.get(look[side])?.frames.length||96
 const index=Math.floor(b*12),clip=clipOf(look,side)
 if(!bed&&side==='a'&&look===live&&playingSlices.length)return playingSlices.at(-1).frame
 if(side==='a'&&look===live&&!hold&&source&&![9,30,-1].includes(patch.active.film)){
   const q=patch.active,p=grooveBox.state().live,src=q.film,k=cursor(b,p.swing)
   const {start,end}=bounds(clip,length),count=Math.min(16,end-start)
   let slice
   if(!q.mute.includes(src)){
    const r=sequence(p,q,src)
    slice=sliceAt(r,src,k,q.filmEvery)
   }
   if(slice!=null){
    const i=slice%count,base=start+Math.floor(i*(end-start)/count)
    return base+index%Math.max(1,start+Math.floor((i+1)*(end-start)/count)-base)
   }
 }
 const dir=side==='a'?direction:transportB.direction
 if(hold&&look===live&&side===hold.side){
   const d=index-hold.index
   return frameAt(clip,length,hold.kind==='roll'?d%3:d,0,hold.offset,hold.kind==='roll'?dir:-dir)
 }
 return frameAt(clip,length,index,side==='a'?origin:transportB.origin,side==='a'?offset:transportB.offset,dir)
}
const catalog=()=>[...assets.values()].map(({frames,buffer,...description})=>({...description,frames:frames?.length}))
function layers(){
 return {editSide,artTarget,filmTarget,privateArt:artSide(),privateMedia:mediaSide(),directionB:transportB.direction,grid,hold,frozen:desk.consoleState.visualFrozen,live:{...live},work:{...work},sound,soundSelection,slots,workRevision,loading,materials:catalog(),
   bytes:[...assets.values()].reduce((sum,x)=>sum+(x.frames?x.frames.length*640*360*4:x.buffer.length*x.buffer.numberOfChannels*4),0)}
}
function chooseVisual(id,slot){
 const item=assets.get(id)
 if(!(slot==='overlay'&&id==='')&&(!item?.frames||(slot==='overlay'&&item.kind!=='still')))
   return receipt(slot,'refused','Choose a prepared picture')
 work={...work,[slot]:id};workRevision++
 if(slot!=='overlay'){work[inkKey(slot)]=false;work[clipKey(slot)]=whole;previewMix=slot==='a'?0:1}
 refreshMaterials();syncControls();render(true)
 return receipt(slot,'applied',pending?'Private edit · queued look unchanged':'Private edit · take to send live')
}
function chooseAudio(id){
 if(source||starting||viz.state.loading)return receipt('sound','refused','Stop before changing the loop')
 if(!assets.get(id)?.buffer)return receipt('sound','refused','Choose a prepared WAV')
 if(viz.state.track)viz.select(null)
 sound=soundSelection=id
 buffer=assets.get(id).buffer
 rev++
 refreshMaterials();render(true)
 return receipt('sound','applied','Ready for Start · '+assets.get(id).name)
}
function removeAsset(id){
 if(loading)return receipt('remove','refused','Finish preparing media first')
 if(slots.some(x=>x&&(x.look.a===id||x.look.b===id||x.look.overlay===id)))return receipt('remove','refused','Clear the saved look using this material first')
 const item=assets.get(id)
 if(!item||item.builtin||[live.a,live.b,live.overlay,work.a,work.b,work.overlay,pending?.look.b,pending?.look.a,pending?.look.overlay,dissolve?.look?.a,dissolve?.look?.b,dissolve?.look?.overlay,sound].includes(id))
   return receipt('remove','refused','Release from live, preview or cue before removing')
 item.frames?.forEach(f=>f.close())
 assets.delete(id)
 if(soundSelection===id)soundSelection=sound
 refreshMaterials()
 return receipt('remove','applied','Removed from this session')
}
function message(text){loadMessage=text;$('fileStatus').textContent=text}
function refreshMaterials(){
 if(!ui||!ready)return
 tray?.rows();tray?.refreshSlots();syncFilm?.()
 const items=[...assets.values()]
 for(const [key,selected,kind] of [['deck',routeValue(work,'a'),'visual'],['deckB',routeValue(work,'b'),'visual'],['layer',work.overlay,'still'],['sound',soundSelection,'audio'],['unused',$('unused').value,'unused']]){
   const select=$(key)
   select.replaceChildren()
   if(kind==='visual'){
     select.add(new Option('Living Ink','ink'))
     select.add(new Option('Pigment field','field'))
     select.add(new Option('＋ Add file…','add'))
   }
   if(key==='layer')select.add(new Option('No overlay',''))
   for(const item of items){
     if(kind==='unused'?item.builtin:kind==='visual'?!item.frames:item.kind!==kind)continue
     const suffix=item.kind==='video'?' · '+item.start+'s':item.kind==='audio'?' · '+item.duration.toFixed(2)+'s':''
     select.add(new Option(item.name+suffix,item.id))
   }
   if([...select.options].some(o=>o.value===selected))select.value=selected
 }
 $('erase').disabled=!$('unused').value
 $('applyAudio').disabled=!!source||starting||viz.state.loading||(!viz.state.track&&soundSelection===sound)
 $('alpha').value=work.opacity*100;$('alpha').disabled=!work.overlay
 $('fileStatus').textContent=loadMessage||'PNG · JPEG · MP4 · PCM WAV'
 $('pick').disabled=loading
 syncSources()
 $('audioName').textContent=source?.trackName||viz.state.track?.name||assets.get(sound).name
 $('trigger').textContent='↺ Retrigger '+filmTarget.toUpperCase()
 $('reverse').textContent='← Reverse '+filmTarget.toUpperCase()
 $('scrub').setAttribute('aria-label','Scrub '+filmTarget.toUpperCase())
 const range=bounds(clipOf(live,filmTarget),assets.get(live[filmTarget]).frames.length)
 $('scrub').min=range.start
 $('scrub').max=range.end-1
 $('scrub').disabled=range.end-range.start===1
 $('liveLayer').textContent=live.overlay?' + '+assets.get(live.overlay).name:''
}
async function ingest({file,start}){
 if(source&&!health.backgroundAllowed)return receipt('import','refused','Media preparation deferred · retry after recovery or stop')
 if(!ready||loading)return receipt('import','refused','Wait until preparation finishes')
 const initialWork=workRevision,side=mediaSide()
 loading=true;message('Preparing '+file.name);refreshMaterials()
 try{
   const item=await decodeLocal(file,start,audio,assets,(i,n)=>message('Preparing frame '+i+' / '+n))
   assets.set(item.id,item)
   message(item.kind==='audio'?'WAV ready · stop and select Use loop':'Prepared · choose in A or Overlay')
   if(item.kind==='audio')soundSelection=item.id
   else if(workRevision===initialWork&&mediaSide()===side)chooseVisual(item.id,side)
   return receipt('import','applied','Prepared privately · '+item.name,{id:item.id})
 }catch(e){
   message('Unable to load · '+e.message)
   return receipt('import','refused',e.message)
 }finally{loading=false;refreshMaterials()}
}
let previousSet=null,restoringHome=true
function currentSet(){
 return {...snapshot(live,work,registry.get(paramId).value,previewMix,sound,direction,assets,slots,transportB.direction),studio:saveStudio(grooveBox,patch,perform,resonator,returns,grade)}
}
function setFile(data){return new File([JSON.stringify(data)],'Studio.json',{type:'application/json'})}
async function useSet(id){
 if(!ready||loading||source||starting||patch.locked||viz.state.track)throw Error('Stop, release Perform lock and unload any full track first')
 const next=id===-1?previousSet:factory(id,factoryLook)
 if(!next)throw Error('No previous set')
 const undo=setFile(currentSet())
 const result=await openShow([id===-1?next:setFile(next)])
 if(result.result!=='applied')return result
 previousSet=undo
 return receipt('studioSet','applied',(id===-1?'Previous set':templates[id][0])+' ready · press Start')
}
const startKey='post.personal.v1',startHeaders={'X-POST-Operator':'1','Content-Type':'application/json'}
async function personal(save){
 if(save&&(loading||!ready||patch.locked||viz.state.track||grooveBox.soundshelf.length))throw Error('Use a ready, unlocked set with bundled media and no samples')
 const show=save?currentSet():{}
 if(show.refs?.length)throw Error('Save a show file for external originals')
 const body=JSON.stringify(show)
 if(new Blob([body]).size>48000)throw Error('Use Save for larger sets · startup limit 48 KB')
 if(windowsHost){
  const response=await fetch('/host/startup',{method:'PUT',headers:startHeaders,body})
  if(!response.ok)throw Error('Startup save failed')
 }else localStorage.setItem(startKey,body)
 return save?'Saved for next launch · audio stays stopped':'Factory startup restored'
}
async function startup(){
 try{
  const data=windowsHost?await (await fetch('/host/startup',{headers:startHeaders,signal:AbortSignal.timeout(1800)})).json():JSON.parse(localStorage.getItem(startKey)||'{}')
  if(!Object.keys(data).length)return
  if(!data.studio||data.refs?.length!==0||data.studio.samples?.length!==0)throw Error('Invalid startup')
  const result=await openShow([setFile(data)])
  if(result.result!=='applied')throw Error(result.detail)
  message('Personal studio · press Start')
 }catch{message('Startup unavailable · factory studio ready')}
}
function saveShow(){
 if(!ready||loading)return receipt('save','refused','Wait for prepared assets')
 download(currentSet())
 return receipt('save','applied',viz.state.track?'Settings saved · reselect full track on reopen':'Settings saved · retain original files')
}
async function openShow(files){
 if(patch.locked)return receipt('open','refused','Release Perform lock before opening another show')
 if(!ready||loading||source||starting||viz.state.loading)return receipt('open','refused','Stop before reopening a show')
 const before=rev,edit=workRevision
 loading=true;message('Checking show and originals');refreshMaterials()
 try{
   const draft=await stageShow(files,assets,audio,(n,total)=>message('Restoring '+n+' / '+total))
   if(patch.locked||source||starting||before!==rev||edit!==workRevision){
     draft.release()
     throw Error('Show changed during preparation · reopen when stopped')
   }
   for(const [id,item] of draft.prepared)assets.set(id,item)
   prepareFX(draft.live.fx);prepareFX(draft.work.fx);prepareFX(draft.live.fxA);prepareFX(draft.work.fxA)
   if(viz.state.track)viz.select(null)
   if(draft.studio){
    ui?.getElementById('smRoot')?.onmidireset?.()
    grade.update(draft.studio.colour||{wash:0},true);returns.restore(draft.studio.mixer);resonator.restore(draft.studio.resonator);patch.restore(draft.studio);grooveBox.restoreBanks(draft.studio);perform.restoreData(draft.studio.performance)
    grooveView?.sync()
   }else grooveBox.legacy()
   slots=draft.slots
   live=draft.live;work=draft.work;chooseLiveTargets();previewMix=draft.previewMix;direction=draft.direction;transportB.direction=draft.directionB;transportB.origin=transportB.offset=0
   sound=soundSelection=draft.sound;buffer=assets.get(sound).buffer
   registry.moveControl('desk.mix',draft.mix)
   offset=origin=0;previous=-1;rev++;workRevision++
   desk.setVisualFreeze(false,now())
   if(external&&!external.closed)desk.setBlackout(1,now())
   previousSet=null
   message('Show reopened · press Start')
   syncControls();refreshMaterials();render(true)
   return receipt('open','applied','Restored stopped · no cues replayed')
 }catch(e){
   message(e.message)
   return receipt('open','refused',e.message)
 }finally{loading=false;refreshMaterials()}
}
function freeze(on){
 if(!ready||!source)return receipt('freeze','refused','Start before holding a frame')
 if(on&&desk.consoleState.blackoutLevel)return receipt('freeze','refused','Restore the picture before freezing')
 if(on){hold=null;perform.halt()}
 if(on&&!desk.consoleState.visualFrozen)held.drawImage(main.canvas,0,0)
 if(pending)cancel()
 desk.setVisualFreeze(on,now());rev++;syncControls();render(true)
 return receipt('freeze','applied',on?'Picture held · sound continues':'Picture released')
}
function receipt(action,result,detail,extra={}){
 const r={version:1,action,result,revision:rev,hostMs:audio.currentTime*1000,detail,...extra}
 if(stats.receipts.length===64)stats.receipts.shift()
 stats.receipts.push(r)
 $('status').textContent=detail
 $('vizStatus').textContent=detail
 cueControls()
 return r
}
const beatLabel=n=>'bar '+(1+Math.floor(n/4))+'.'+(1+n%4)
function cueControls(){
 if(!ui)return
 const edited=pending&&workRevision!==pending.workRevision
 $('fadeBeats').value=fadeBeats;$('fadeBeats').disabled=!!pending
 $('beatPush').value=beatPush*100
 $('quant').value=grid;$('quant').disabled=!!pending
 grooveView?.transport(!!source&&!starting,pending)
 $('cancel').disabled=!pending
 $('take').textContent=edited?'Update cue':pending?'Queued · '+beatLabel(pending.target):({1:'Take next beat',4:'Take next bar →',8:'Take · 2 bars',16:'Take · 4 bars'})[grid]
 $('cut').disabled=starting
 $('take').disabled=starting||(!!pending&&!edited)
 $('cut').title=pending?'Replace the queued look with the current preview now':'Send the current preview to Program, even while stopped'
 $('cueState').textContent=pending?.kind==='pattern'?'Groove '+banks[pending.bank]:pending?(edited?'Edited · '+beatLabel(pending.target):'Queued · '+Math.round(pending.value*100)+'% B'):'Next look'
}
function cancel(){
 desk.removeCue('next')
 pending=null
 receipt('cancel','applied','Cue cleared')
}
function arm(value,immediate=false,replace=false,kind='picture'){
 if(replace&&pending)kind=pending.kind
 if(kind==='pattern')value=registry.get(paramId).value
 if(viz.state.on)return receipt('arm','refused','Switch to the desk to take a cue')
 if(!ready||starting||cache.length!==96||!Number.isFinite(value)||value<0||value>1)
 return receipt('arm','refused','Wait for media and transport')
 if(!immediate&&(!source||audio.state!=='running'))
 return receipt('arm','refused','Press Start for bar timing or use Take now')
 if(desk.consoleState.visualFrozen)return receipt('arm','refused','Release Freeze before taking')
 if(replace&&!pending)return receipt('arm','refused','Cue already cleared')
 if(pending&&!immediate&&!replace)return receipt('arm','refused','Use Update cue to replace the queued look')
 const target=immediate?0:pending?.target??grid*(1+Math.floor(beat(now())/grid))
 if(replace&&beat(now())>=target)return receipt('arm','refused','Bar reached · use Take now')
 const prepared=kind==='picture'?null:grooveBox.prepare(grooveBox.snapshot())
 const old=pending
 if(old)desk.removeCue('next')
 const request={id:'next',atBeat:makeRat(target,1),label:'Next look',actions:[{kind:'param',paramId,value}]}
 if(!desk.addCue(request).ok||desk.preview('next').result?.[0]?.outcome!=='applied'){
 desk.removeCue('next')
 if(old)desk.addCue(old.request)
 return receipt('arm','refused','Invalid cue')
 }
 pending={kind,bank:prepared?.bank,target,value,duration:immediate?0:fadeBeats,look:cloneLook(work),workRevision,immediate,request}
 if(prepared)plans.set(pending,prepared)
 if(immediate){render(true);return stats.receipts.at(-1)}
 return receipt('arm','applied','Queued for '+beatLabel(target)+' · '+Math.round(value*100)+'% B',{request,look:pending.look,workRevision})
}
function seek(frame,dir=filmDirection()){
 const tick=Math.floor(beat(now())*12)
 hold=null
 const {start,end}=bounds(clipOf(live,filmTarget),assets.get(live[filmTarget])?.frames.length||96)
 const pos=Math.max(0,Math.min(end-start-1,frame-start))
 if(filmTarget==='a'){origin=tick;offset=pos;direction=dir}
 else Object.assign(transportB,{origin:tick,offset:pos,direction:dir})
 $('reverse').setAttribute('aria-pressed',dir===-1)
 rev++
 render(true)
}
function mix(value){
 if(pending)cancel()
 registry.moveControl('desk.mix',value)
 rev++
 perform.note('mix',value)
 receipt('mix','applied','Live mix · '+Math.round(value*100)+'% B',{paramId,value})
 dirty=true
}
const field=document.createElement('canvas')
field.width=640;field.height=360
const ctx=field.getContext('2d')
let pigment=materialFieldCreate(40,23,77,.7)
function paint(b){
 const t=b*Math.PI/8
 if(source&&b>0&&Math.floor(b*12)!==previous) pigment=materialStep(pigment,{heat:.6,viscosity:.45,diffusion:.04,agitation:.3,flow:.32},[])
 ctx.fillStyle='#080d20';ctx.fillRect(0,0,640,360)
 for(let j=0;j<23;j++){
 const y=(j-11)*13
 ctx.beginPath()
 for(let x=0;x<=640;x+=4){
 const h=pigment.density[j*40+Math.min(39,x>>4)]
 const k=(x-320)/320
 const dy=(1-k*k)*(Math.sin(6*k+t+j*.15)*58+Math.cos(11*k-t*2)*23-48*h)
 ctx.lineTo(x,180+y+dy)
 }
 ctx.strokeStyle='hsl('+(155+j*4+25*Math.sin(t))+',85%,'+(55+18*Math.cos(j*.4+t))+'%)'
 ctx.lineWidth=2.8;ctx.stroke()
 }
}
const main=target(),preview=target(),held=target(),outgoing=target(),effect=target(),opticalSource=target()
const analysis=[0,0,0],probe=document.createElement('canvas')
probe.width=16;probe.height=9
const scan=probe.getContext('2d',{willReadFrequently:true})
let prevPixels,regionId,lastScan=-Infinity,lastCut=-Infinity
function analyse(frame){
 const time=audio.currentTime,region=patch.active.region
 if(time-lastScan<1/30&&region===regionId)return
 const reset=region!==regionId||time-lastScan>.25
 regionId=region;lastScan=time
 const [x,y,w,h]=[[0,0,1,1],[.25,.25,.5,.5],[0,0,.5,1],[.5,0,.5,1],[0,0,1,.5],[0,.5,1,.5]][region]
 scan.drawImage(frame,x*frame.width,y*frame.height,w*frame.width,h*frame.height,0,0,16,9)
 const data=scan.getImageData(0,0,16,9).data
 let light=0,diff=0
 for(let i=0;i<data.length;i+=4){
  const l=data[i]*.213+data[i+1]*.715+data[i+2]*.072
  light+=l
  if(!reset)diff+=Math.abs(l-prevPixels[i])
  data[i]=l
 }
 prevPixels=data
 const delta=diff/144
 if(delta>52&&time-lastCut>.28)lastCut=time
 analysis[0]=reset?light/36720:analysis[0]*.67+light/36720*.33
 analysis[1]=reset?0:analysis[1]*.5+.5*Math.min(1,delta/26)
 analysis[2]=reset?0:Math.exp(-12*(time-lastCut))
}
function modulate(b,motion,direct){
 if(!direct)effect.drawImage(main.canvas,0,0)
 isolate(main,effect.canvas,b,motion)
}
function isolate(ctx,input,b,[zoom,tint,tilt,mirror]){
 const turn=tilt*.19*Math.sin(b*Math.PI/2),scale=1+zoom*.18+Math.abs(turn)*1.8
 ctx.save()
 try{
   ctx.translate(320,180);ctx.rotate(turn);ctx.scale(scale,scale)
   ctx.drawImage(input,-320,-180)
   if(mirror>.002){
     ctx.globalAlpha=mirror;ctx.scale(-1,1)
     ctx.drawImage(input,0,0,320,360,-320,-180,320,360)
   }
   if(tint>.002){
     ctx.globalAlpha=tint*.32
     ctx.fillStyle='hsl('+Math.floor(190+110*Math.sin(b*Math.PI/8))+' 85% 52%)'
     ctx.fillRect(-320,-180,640,360)
   }
 }finally{ctx.restore()}
}
function blend(b){
 const x=Math.max(0,Math.min(1,(b-dissolve.start)/dissolve.duration))
 dissolve.progress=x
 if(x>=1){dissolve=null;return}
 outgoing.globalAlpha=1
 if(dissolve.fx){
   outgoing.drawImage(artLive(dissolve.fx,viz.state.travel,null,viz.state),0,0)
 }else draw(outgoing,dissolve.mix,dissolve.look,b,artLive)
 main.globalAlpha=1-x*x*(3-2*x)
 main.drawImage(outgoing.canvas,0,0)
 main.globalAlpha=1
}
const picture={program:null,audience:null,operator:null,failures:0,recoveries:0}
function fault(view,error){
 if(!picture[view])picture.failures++
 picture[view]=String(error?.message||'Picture unavailable').slice(0,120)
}
function restored(view){
 if(picture[view]){picture[view]=null;picture.recoveries++}
}
let retryAt=0
function publish(){
 if(!external||external.closed){restored('audience');return}
 try{
   const canvas=external.document.querySelector('canvas'),c=canvas?.getContext('2d')
   if(!c||c.isContextLost?.())throw Error('Audience canvas unavailable')
   c.drawImage(main.canvas,0,0,1920,1080)
   canvas.style.visibility=desk.consoleState.blackoutLevel?'hidden':'visible'
   restored('audience')
 }catch(error){fault('audience',error)}
}
// Reuse the rendered frame only while the two compositions still agree.
// Blackout and Freeze belong to Program alone.
const fxKeys=Object.keys(initialFX)
function matchesProgram(v){
 return !hold&&sameClip(work.clip,live.clip)&&!desk.consoleState.blackoutLevel&&!desk.consoleState.visualFrozen&&previewMix===v&&
   work.a===live.a&&work.b===live.b&&work.inkA===live.inkA&&work.inkB===live.inkB&&sameClip(work.clipB,live.clipB)&&work.overlay===live.overlay&&work.opacity===live.opacity&&
   sameOptical(work.optical,live.optical)&&fxKeys.every(k=>work.fx[k]===live.fx[k]&&work.fxA[k]===live.fxA[k])
}
function channelFrame(look,side,b,renderArt){
 const ink=usesInk(look,side),fx=fxOf(look,side)
 if(ink&&!fx.enabled)return field
 // Sample the opposite media when available. Never feed one generator into another.
 const other=side==='a'?'b':'a'
 const assetSide=ink&&!usesInk(look,other)?other:side
 const frames=assets.get(look[assetSide]).frames
 const layer=look===live&&assetSide==='a'&&playingSlices.length>0
 const bed=frames[position(b,look,assetSide,layer)]
 const frame=layer?filmBlend(chordFilm,frames,bed,playingSlices):bed
 return ink?renderArt(fx,inkBeat,frame,fx.cycle==='music'?viz.state:null):frame
}
function drawRaw(c,v,look,b,renderArt){
 c.fillStyle='black';c.fillRect(0,0,640,360)
 if(v<1)c.drawImage(channelFrame(look,'a',b,renderArt),0,0)
 if(v>0){
   c.globalAlpha=v;c.drawImage(channelFrame(look,'b',b,renderArt),0,0);c.globalAlpha=1
 }
 if(look.overlay){c.globalAlpha=look.opacity;c.drawImage(assets.get(look.overlay).frames[0],0,0);c.globalAlpha=1}
}
// Same cue-owned look is used for Preview, Program and outgoing dissolve.
function draw(c,v,look,b,renderArt){
 const config=look.optical??opticalDefault
 if(config.preset==='off'){drawRaw(c,v,look,b,renderArt);return}
 drawRaw(opticalSource,v,look,b,renderArt)
 const side=v<.5?'a':'b',asset=usesInk(look,side)?null:assets.get(look[side])
 // Existing analyser only: no second analyser or tempo authority. Ears is a later adapter.
 const [low,mid,high]=viz.state.bands
 const input=source?{energy:(low+mid+high)/3,attack:viz.state.groove.pulse,brightness:high,texture:0,width:0}:{}
 printOptical(c,opticalSource.canvas,config,now()/1000,input,asset?.optical??null)
}
function render(force=false){
 try{compose(force)}
 catch(error){
   // No visual failure owns the audio source, clock or committed cue.
   fault('program',error)
   retryAt=performance.now()+250
 }
}
function compose(force){
 if(!ready)return
 const t=now(),b=beat(t),index=Math.floor(b*12)
 resonator.sync()
 const previousPatch=patch.active,queuedRoute=patch.queued
 if(patch.tick(b)){
   if(queuedRoute?.scene!=null){
    grade.recall(queuedRoute.next.colour,queuedRoute.at,queuedRoute.morph)
    perform.note('scene',{slot:queuedRoute.scene,morph:queuedRoute.morph})
   }
   grooveBox.repatch(previousPatch);resonator.sync();rev++;receipt('patch','applied','Routing live',{beat:b})
 }
 if(pending&&b>=pending.target){
 const {target,value,look,immediate,duration,kind}=pending
 const prepared=plans.get(pending)
 const outgoingMix=registry.get(paramId).value
 const late=immediate?0:(b-target)*60000/tempo.state(audio.currentTime).bpm
 pending=null
 if(late>125||cache.length!==96){
 desk.removeCue('next');receipt('commit','refused','Late or missing media · previous mix held',{late})
 }else{
 const applied=immediate?desk.take('next',t).result?.applied[0]:desk.tick(t)[0]?.applied[0]
 if(immediate)desk.removeCue('next')
 if(applied?.outcome==='applied'){
 if(prepared)grooveBox.perform(prepared)
 if(kind!=='pattern'){
 dissolve=duration?{start:target,duration,look:live,mix:outgoingMix,progress:0}:null
 hold=null;live=look;chooseLiveTargets()
 }
 rev++;refreshMaterials();syncArt()
 if(!immediate){if(stats.late.length===64)stats.late.shift();stats.late.push(late)}
 const name=(prepared?'Groove '+banks[prepared.bank]+' · ':'')+sourceName(live,value>=.5?'b':'a')
 receipt('commit','applied','Taken · '+name+' · '+Math.round(value*100)+'% B'+(desk.consoleState.blackoutLevel?' · Blackout on':''),{target,value,late,immediate})
 }else receipt('commit','refused','Take failed')
 }
 force=true
 }
 if(retryAt){
   if(!force&&performance.now()<retryAt)return
   retryAt=0;force=true
 }
 if(!force&&index===previous&&(source||!dirty))return
 if(main.isContextLost?.())throw Error('Program canvas unavailable')
 main.globalAlpha=1
 dirty=false
 if(source&&index!==previous){
 if(lastIndex>=0){
 stats.missed+=Math.max(0,index-lastIndex-1)
 const delta=performance.now()-lastTime
 stats.intervals[Math.min(1000,Math.round(delta))]++
 stats.max=Math.max(stats.max,delta)
 }
 stats.frames++;lastIndex=index;lastTime=performance.now()
 }
 if(!viz.state.on&&((dissolve?.look&&(!dissolve.look.fx.enabled||!dissolve.look.fxA.enabled))||!live.fx.enabled||!work.fx.enabled||!live.fxA.enabled||!work.fxA.enabled))paint(b)
 previous=index
 viz.tick(audio.currentTime,!!source,b)
 // Preserve the measured pulse. A busy groove may have no reliable onset tempo.
 const follow=tempo.state(audio.currentTime),tracker=viz.state.groove
 if(source&&!viz.state.on&&tracker.confidence<.25&&follow.status==='Locked'){
   tracker.bpm=follow.bpm;tracker.tempoSource='Follow'
 }else tracker.tempoSource='Onsets'
 tempoUI()
 inkBeat=grade.advance(b)
 playingSlices=filmKeys(b)
 const f=position(b,live,filmTarget),v=registry.get(paramId).value
 if(source&&(studio?.scanning()||patch.fade||patch.active.ports.slice(4).some(t=>t.links.some(l=>l.src===24||l.src===25||l.src===35))))analyse(main.canvas)
 const routed=source?grooveBox.modulation(b,viz.state,perform.axes(b),analysis):null
 const motion=!desk.consoleState.blackoutLevel&&!desk.consoleState.visualFrozen?routed:null
 const modulated=motion&&motion[0]+motion[1]+motion[2]+motion[3]>=.002
 const direct=modulated&&!dissolve&&!beatPush
 const surface=direct?effect:main
 surface.globalAlpha=1

 if(desk.consoleState.blackoutLevel){main.fillStyle='black';main.fillRect(0,0,640,360)}
 else if(desk.consoleState.visualFrozen)main.drawImage(held.canvas,0,0)
 else if(viz.state.on){
   surface.drawImage(artLive(viz.state.fx,viz.state.travel,null,viz.state),0,0)
   if(dissolve)blend(b)
 }
 else {
   draw(surface,v,live,b,artLive)
   if(dissolve)blend(b)
   const push=beatPush*viz.state.groove.pulse
   if(push>.001){
     const pad=22*push
     main.drawImage(main.canvas,-pad,-pad*9/16,640+2*pad,360+pad*9/8)
   }
 }
 if(modulated)modulate(b,motion,direct)
 tape.frame(b,main,!desk.consoleState.blackoutLevel&&!desk.consoleState.visualFrozen)
 if(!desk.consoleState.blackoutLevel&&!desk.consoleState.visualFrozen)grade.apply(main,!!source,studio?.grading(),follow.bpm)
 restored('program')
 publish()
 const amount=viz.state.on?viz.state.fx.morph:morphAt(liveFx(),b,viz.state.music)
 registry.moveControl('desk.morph',amount)
 registry.moveControl('desk.motion',viz.state.on?viz.state.fx.motion:liveFx().motion)
 if(!ui)return
 try{
 $('morph').value=morphAt(privateFx(),b,viz.state.music)*1000
 if(!$('musicRow').hidden)$('pulseLevel').value=Math.max(...viz.state.bands)
 $('liveMorph').value=amount*1000
 const refreshProgram=force||index%health.uiDivider===0
 if(refreshProgram)$('program').getContext('2d')?.drawImage(main.canvas,0,0)
 studio?.tick(b,!!source,main.canvas,refreshProgram,motion,analysis,modulated?effect.canvas:main.canvas,health.uiDivider>1);viz.display(ui)
 const shared=!grade.enabled&&!tape.visible()&&!desk.consoleState.blackoutLevel&&!desk.consoleState.visualFrozen&&!viz.state.on&&!dissolve&&!beatPush&&!grooveBox.state().live.rows.slice(4).some(r=>r.route!=='Steps'||r.steps.some(Boolean))&&matchesProgram(v)
 if(!viz.state.on&&!$('private').hidden&&(shared?refreshProgram:force||index%health.previewDivider===0)){
   const small=!shared&&health.previewDivider>1
   const surface=$('preview')
   if(surface.width!==(small?320:640)){surface.width=small?320:640;surface.height=small?180:360}
   const p=surface.getContext('2d')
   if(p){
     p.globalAlpha=1
     p.setTransform(small?.5:1,0,0,small?.5:1,0,0)
     if(shared)p.drawImage(main.canvas,0,0)
     else draw(p,previewMix,work,b,artPreview)
   }
 }
 grooveView?.tick(b,!!source,pending)
 const groove=viz.state.groove,tracking=tempo.state(audio.currentTime)
 $('grooveBpm').textContent=tracking.status+' · '+tracking.bpm+' BPM'+(tracking.status==='Locked'?' · '+Math.round(tracking.confidence*100)+'% aligned':'')
 $('hit').style.opacity=.22+.78*groove.pulse
 $('audioPulse').value=groove.pulse
 $('grooveEstimate').textContent=$('grooveBpm').textContent
 $('pushValue').textContent=beatPush?Math.round(beatPush*100)+'%':'Off'
 const step=Math.floor(b)%4
 if($('steps').dataset.beat!==String(source?step:-1))$('steps').dataset.beat=source?step:-1
 for(let i=0;i<3;i++)$('grooveBand'+i).value=viz.state.bands[i]
 $('grooveTrack').textContent=$('audioName').textContent
 if(!viz.state.on&&source&&index!==historyIndex){
   historyIndex=index
   const ctx=$('scope').getContext('2d')
   ctx.drawImage(ctx.canvas,-3,0)
   ctx.fillStyle='#10141c';ctx.fillRect(573,0,3,40)
   for(let i=0;i<3;i++){
     ctx.fillStyle=['#71e6c0','#a187fa','#f6b66c'][i]
     ctx.fillRect(573,13*(i+1),2,-Math.max(1,viz.state.bands[i]*12))
   }
   if(groove.pulse>.69){ctx.fillStyle='#fff';ctx.fillRect(573,0,1,40)}
 }
 $('transition').textContent=dissolve?'Blend '+Math.round(dissolve.progress*100)+'%':''
 $('beat').textContent=String(1+Math.floor(b/4)).padStart(2,'0')+'.'+(1+Math.floor(b)%4)
 $('rev').textContent=(source?audio.state==='running'?'LIVE':'SUSPENDED':'STOPPED')+'  /  R'+rev
 for(const id of ['roll','punch'])$(id).setAttribute('aria-pressed',hold?.kind===id)
 $('frame').textContent=String(f+1).padStart(2,'0')+' / '+assets.get(live[filmTarget]).frames.length
 $('mix').value=v*100;$('value').textContent=Math.round(v*100)+'% B'
 $('scrub').value=f
 restored('operator')
 }catch(error){fault('operator',error)}
}
function loop(){
 try{perform.tick();if(!source)studio?.idle()}catch(error){console.error(error);perform.halt()}
 render();requestAnimationFrame(loop)
}
let audioWait
function waitForAudio(){
 if(stats.warmup)return Promise.resolve()
 return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{audioWait=null;reject(Error('Audio startup unstable · retry Start'))},1500)
   audioWait=()=>{clearTimeout(timer);audioWait=null;resolve()}
 })
}
function transportButton(){
 const interrupted=!!source&&audio.state!=='running'
 $('start').disabled=restoringHome||!ready||starting||!!source&&!interrupted
 $('start').textContent=interrupted?'▶ Resume':'▶ Start'
}
async function start(){
 if(restoringHome)return receipt('start','refused','Preparing startup studio')
 if(source&&!starting&&audio.state!=='running'){
   const token=epoch
   await audio.resume()
   if(epoch!==token||!source||audio.state!=='running')return receipt('start','refused','Audio unavailable or stopped')
   transportButton()
   return receipt('start','applied','Audio resumed · show position retained')
 }
 if(!ready||source||starting||viz.state.loading)return receipt('start','refused','Check readiness and transport')
 micError=''
 const token=++epoch
 starting=true;$('start').disabled=true;cueControls();vizSync()
 try{
 await audio.resume()
 if(token===epoch)await waitForAudio()
 if(token!==epoch)return {result:'refused',detail:'Start superseded',revision:rev,version:1}
 const track=viz.player()
 source=track||audio.createBufferSource()
 if(!track){source.buffer=buffer;source.loop=true}
 source.connect(grooveBox.backing)
 source.connect(detector)
 // Follow the backing only. Measure and resample the blended program before master mute.
 tape.output().connect(meter);tape.output().connect(viz.tap)
 const at=audio.currentTime+(track?0:.05);stats.audioStart=at
 if(track)await track.start()
 else source.start(at)
 if(token!==epoch)return {version:1,result:'refused',detail:'Start superseded',revision:rev}
 clock.reset(0);clock.start(at*1000)
 if(!track&&!viz.state.on&&sound==='pulse'){grooveBox.studio();grooveView?.sync()}
 grooveBox.start(at);tempo.start(at)
 lastIndex=-1;previous=-1;origin=transportB.origin=0;rev++
 receipt('start','applied','Running · '+(track?track.trackName:assets.get(sound).name));refreshMaterials()
 render(true)
 }catch(e){if(token!==epoch)return {version:1,result:'refused',detail:'Start superseded',revision:rev};stop();return receipt('start','refused',e.message)}
 finally{if(token===epoch){starting=false;cueControls();vizSync();refreshMaterials()}}
}
function stop(){
 ui?.getElementById('smRoot')?.onmidireset?.()
 closeRoom()
 patch.stop()
 perform.halt()
 dissolve=null;hold=null;epoch++;starting=false
 audioWait?.()
 if(pending)cancel()
 if(capture){
   meter.port.postMessage({cancel:true})
   capture.reject(Error('Capture stopped'));capture=null
 }
 grade.settle();resonator.stop();returns.clear();tape.stop();grooveBox.stop();tempo.stop();tempoUI()
 if(source){source.stop();source.disconnect();source=null;tape.output().disconnect(meter);tape.output().disconnect(viz.tap)}
 desk.safeStop(now());clock.reset(now());origin=offset=transportB.origin=transportB.offset=0;previous=-1;rev++
 transportButton()
 receipt('stop','applied','Stopped · queue empty');syncControls();refreshMaterials()
 render(true)
}
function output(){
 if(external&&!external.closed)return external.focus()
 external=window.open('','POST-Program','popup,width=960,height=540')
 if(!external)return receipt('output','refused','Allow the local output window')
 const d=external.document
 d.title='POST / Program'
 const c=d.createElement('canvas');c.width=1920;c.height=1080
 Object.assign(c.style,{width:'100vw',height:'100vh',objectFit:'contain',display:'block',cursor:'none'})
 Object.assign(d.body.style,{margin:'0',background:'black'})
 d.body.append(c);c.ondblclick=()=>c.requestFullscreen()
 render(true)
}

function stopRouting(){
 const old=patch.active
 patch.stop()
 if(old!==patch.active)grooveBox.repatch(old)
}
function setMute(on){
 if(on){stopRouting();tape.flush();perform.halt()}
 if(pending)cancel()
 muted=on;gain.gain.setTargetAtTime(muted?0:.36,audio.currentTime,.004)
 rev++;syncControls();render(true)
}
function setBlack(on){
 if(on){stopRouting();tape.flush();perform.halt()}
 if(on)hold=null
 if(pending)cancel()
 desk.setBlackout(+on,now())
 // Hide the output immediately even if the next program frame cannot draw.
 if(on&&external&&!external.closed){
   try{external.document.querySelector('canvas').style.visibility='hidden'}
   catch(error){fault('audience',error)}
 }
 rev++;syncControls();render(true)
}
function syncOptical(){
 if(!ui)return
 const o=work.optical??opticalDefault
 $('opticalPreset').value=o.preset;$('opticalWarpMode').value=o.warpMode
 $('opticalWarpMode').disabled=o.preset==='off'
 for(const key of ['wear','warp','exposure','graft','response']){
  const slider=$('optical-'+key);slider.value=Math.round(o[key]*100);slider.disabled=o.preset==='off'
 }
}
function syncControls(){
 vizSync();syncArt();syncOptical()
 $('freeze').setAttribute('aria-pressed',desk.consoleState.visualFrozen)
 $('freeze').textContent=desk.consoleState.visualFrozen?'Release':'Freeze'
 $('mute').setAttribute('aria-pressed',muted);$('mute').textContent=muted?'Unmute':'Mute audio'
 const on=!!desk.consoleState.blackoutLevel
 $('black').setAttribute('aria-pressed',on);$('black').textContent=on?'Restore picture':'Blackout'
 transportButton()
 cueControls()
 $('reverse').setAttribute('aria-pressed',filmDirection()===-1)
 $('look').value=Math.round(100*previewMix);$('next').textContent=Math.round(100*previewMix)+'% B'
 $('status').textContent=stats.receipts.at(-1)?.detail??'Preparing media'
 if(ready)$('health').textContent='96 frames · '+Math.round(stats.prepMs)+' ms prep'
}
function patternEdit(action,value,liveWrite=false){
 if(!liveWrite&&!['place','chord','voice','keysLevel','sample'].includes(value?.key))grooveView?.leave()
 grooveBox.change(action,value);dirty=true;workRevision++;cueControls();grooveView?.sync()
 return {version:1,result:'applied',action,detail:'Private groove '+banks[grooveBox.state().bank],revision:rev,workRevision}
}
function runControl(action,value){
 if(action==='performanceStop')assistant.cancel('Operator override')
 return operator.send({version:1,action,value,expectedRevision:rev}).then(r=>{
   if(r.result==='refused')perform.say(r.detail)
   return r
 })
}
const perform=performanceDesk({
 clock:()=>({b:beat(now()),bpm:tempo.state(audio.currentTime).bpm,rev,frame:Math.round(audio.currentTime*48000),
   running:!!source&&!starting&&audio.state==='running',
   blocked:!!pending||muted||!!desk.consoleState.blackoutLevel||desk.consoleState.visualFrozen||viz.state.on}),
 value:key=>{
   if(key==='mix')return registry.get(paramId).value
   if(key==='beatPush')return beatPush
   if(Object.hasOwn(automation,key))return normalised(grade.read(),automation[key])
   if(key==='tapeLevel'){const t=tape.state();return t.busy||t.queued?null:t.level}
   if(!usesInk(live,artTarget)||!liveFx().enabled)return null
   return key==='liveMotion'?liveFx().motion:morphAt(liveFx(),beat(now()),viz.state.music)
 },
 run:runControl,send:runControl
})
function changeGrade(v){
 const old=grade.read()
 grade.update(v);rev++;dirty=true
 const next=grade.read()
 for(const [target,info] of Object.entries(automation))if(old[info[0]]!==next[info[0]])perform.note(target,normalised(next,info))
}
const actions={
 ...Object.fromEntries(Object.entries(automation).map(([action,info])=>[action,v=>changeGrade(units(v,info))])),
 studioSet:useSet,
 scoreCue(v){
  if(!ready||pending||starting||patch.read().queued||patch.read().held)throw Error('Clear pending changes and held links first')
  if(patch.locked)throw Error('Perform lock is on')
  const snap=grooveBox.snapshot(v.bank)
  snap.pattern.transpose=v.transpose
  const q=patch.active,seq=q.seq[v.slot],operations=[]
  if((seq.travel??0)!==v.travel)operations.push({op:'seq',src:26+v.slot,value:{...seq,travel:v.travel}})
  if((q.filmEvery??1)!==v.every)operations.push({op:'film',value:q.film,every:v.every})
  if(operations.length)patch.command({op:'batch',operations,grid:0},beat(now()),!!source)
  grooveBox.perform(grooveBox.prepare(snap))
  rev++;dirty=true;perform.note('cue',v)
  return receipt('scoreCue','applied','Live '+banks[v.bank]+' · '+v.transpose+' st · Film A ×'+v.every)
 },
 colour(v){
  changeGrade(v)
  return {version:1,action:'colour',result:'applied',revision:rev}
 },
 mixer(v){
  returns.command(v);rev++;dirty=true
  return {version:1,action:'mixer',result:'applied',revision:rev}
 },
 resonator(v){
  if(!ready)throw Error('Waiting for audio')
  if(patch.locked&&v.op==='set'&&Object.keys(v.values).some(k=>k==='src'||k==='sample'))throw Error('Release Perform lock')
  resonator.command(v);rev++
  return {version:1,action:'resonator',result:'applied',revision:rev}
 },
 panel(v){
  if(!studio)throw Error('No operator')
  studio.panel(v);rev++;return receipt('panel','applied','Studio updated')
 },
 patch(v){
   if(!ready||starting)throw Error('Wait for ready')
   const old=patch.active
   const detail=patch.command(v,beat(now()),!!source)
   if(detail==='Applied'&&v.op==='macro')perform.note('macro',v)
   if(detail==='Applied'&&v.op==='recall'){
    grade.recall(patch.read().scenes[v.slot].colour,beat(now()),source?v.morph:0)
    perform.note('scene',v)
   }
   if(old!==patch.active)grooveBox.repatch(old)
   else grooveBox.stage()
   rev++
   return receipt('patch',detail.startsWith('Queued')?'queued':'applied',detail)
 },
 ...Object.fromEntries(['gestureShape','gesturePlay','scoreLoop','scoreHarvest','scoreSection','scorePlay','performanceStop'].map(k=>[k,v=>{
   perform.command(k,v);rev++
   return receipt(k,'applied',perform.state().playing?'Movement queued':'Controls updated')
 }])),
 tapeLaunch(n){tape.launch(n);rev++;return receipt('tapeLaunch','applied',source?'Tape queued':'Tape selected')},
 tapeLevel(v){tape.setLevel(v);rev++;perform.note('tapeLevel',v)},
 ...Object.fromEntries(['grooveEdit','groovePreset','grooveUndo','grooveCopy','grooveBank'].map(action=>[action,v=>patternEdit(action,v)])),
 grooveLiveEdit(v){
   if(!ready||pending||starting)return receipt('grooveLiveEdit','refused','Clear the queued take or wait for readiness')
   patternEdit('grooveEdit',v,true)
   return actions.grooveNow()
 },
 grooveHit(v){
   if(!source||starting||audio.state!=='running')return receipt('grooveHit','refused','Start playback for performance pads')
   const step=grooveBox.hit(v,beat(now()))
   perform.note('pad',v)
   if(step){
     workRevision++;grooveView?.sync();cueControls()
     return receipt('grooveHit','applied','Recorded in draft · step '+step)
   }
   return receipt('grooveHit','applied','Pad played')
 },
 grooveMute(v){grooveBox.mute(v);rev++;grooveView?.sync()},
 grooveNow(){
   if(!ready||starting||pending)return receipt('grooveNow','refused','Wait for readiness or cancel the queued take')
   grooveBox.perform(grooveBox.prepare(grooveBox.snapshot()));rev++;dirty=true
   return receipt('grooveNow','applied','Live groove '+banks[grooveBox.state().liveBank])
 },
 grooveTake:()=>arm(previewMix,false,false,'pattern'),
 sceneTake:()=>arm(previewMix,false,false,'scene'),
 stageInk({side,fx}){
   if(!ready||loading||viz.state.on)return receipt('stageInk','refused','Wait for prepared media in Desk')
   editSide=side
   const result=updateArt(fx)
   syncFilm?.();render(true)
   return result
 },
 channel:({side,id})=>route(side,id),
 editSide(side){
   editSide=side;syncControls();syncFilm?.();render(true)
   return receipt('editSide','applied','Editing '+side.toUpperCase()+' privately')
 },
 artTarget(side){artTarget=side;syncArt();render(true)},
 filmTarget(side){filmTarget=side;hold=null;refreshMaterials();syncControls();render(true)},
 fadeBeats(value){
   if(pending)return receipt('fadeBeats','refused','Cancel the queued take first')
   fadeBeats=value;workRevision++;cueControls()
   return receipt('fadeBeats','applied',value?'Next take blends over '+value+' beats':'Next take cuts')
 },
 beatPush(value){beatPush=value;dirty=true;rev++;$('beatPush').value=value*100;perform.note('beatPush',value);cueControls()},
 quantize(value){
   if(pending)return receipt('quantize','refused','Cancel the queued take before changing its boundary')
   grid=value;dirty=true;cueControls()
   return receipt('quantize','applied','Take grid · '+grid+' beats')
 },
 clip(value){
   const side=mediaSide(),frames=assets.get(work[side])?.frames
   if(!ready||!frames||value.parts>frames.length)return receipt('clip','refused','Choose a longer prepared movie')
   work={...work,[inkKey(side)]:false,[clipKey(side)]:clipFor(value,frames.length)}
   if(previewMix===(side==='a'?1:0))previewMix=1-previewMix
   workRevision++;syncFilm?.();syncControls();render(true)
   return receipt('clip','applied','Private '+side.toUpperCase()+' · '+value.mode+' · '+value.speed+'×')
 },
 punch(kind){
   if(kind==='off')hold=null
   else{
     if(!source||viz.state.on||hold||desk.consoleState.visualFrozen||desk.consoleState.blackoutLevel)return receipt('punch','refused','Start and release the current hold first')
     const b=beat(now()),range=bounds(clipOf(live,filmTarget),assets.get(live[filmTarget]).frames.length)
     hold={kind,side:filmTarget,index:Math.floor(b*12),offset:position(b,live,filmTarget)-range.start}
   }
   dirty=true;rev++
   return receipt('punch','applied',hold?'Holding '+filmTarget.toUpperCase()+' · '+kind:'Film follows transport')
 },
 hand({target,delta}){
   if(!ready||viz.state.on||((!usesInk(live,artTarget)||!liveFx().enabled)&&target!=='mix'))return receipt('hand','refused','Choose an available desk target')
   const shift=v=>Math.max(0,Math.min(1,v+delta))
   if(target==='mix'||target==='both')mix(shift(registry.get(paramId).value))
   if(target==='motion'||target==='both')liveArt('motion',shift(liveFx().motion))
   if(target==='morph')liveArt('morph',shift(morphAt(liveFx(),beat(now()),viz.state.music)))
   return receipt('hand','applied','Hand · '+target,{target,delta})
 },
 storeLook:n=>slotAction('storeLook',n),recallLook:n=>slotAction('recallLook',n),clearLook:n=>slotAction('clearLook',n),
 selectLoop(id){
   if(!assets.get(id)?.buffer)return receipt('selectLoop','refused','Choose a prepared loop')
   soundSelection=id;refreshMaterials()
   return receipt('selectLoop','applied','Loop selected · stop and choose Use loop')
 },
 visualiser:vizMode,music:selectMusic,useLoop:()=>selectMusic(null),vizFrom:v=>adjust('from',v),vizTo:v=>adjust('to',v),vizPalette:v=>adjust('palette',v),vizMorph:v=>adjust('morph',v),vizMotion:v=>adjust('motion',v),follow:v=>adjust('auto',v),response:v=>adjust('response',v),
 art:updateArt,liveMorph:x=>liveArt('morph',x),liveMotion:x=>liveArt('motion',x),liveCycle:x=>liveArt('cycle',x),
 start,stop,mix,cancel(){perform.halt();tape.flush();cancel()},output,seek,mute:setMute,blackout:setBlack,
 freeze,save:saveShow,open:openShow,cut:()=>arm(previewMix,true),
 import:ingest,deck:id=>chooseVisual(id,'a'),layer:id=>chooseVisual(id,'overlay'),
 sound:chooseAudio,remove:removeAsset,
 optical(value){
   if(!ready||viz.state.on)return receipt('optical','refused','Return to the desk with prepared media')
   work={...work,optical:restoreOptical(value)};workRevision++;rev++;dirty=true
   syncOptical();render(true)
   return receipt('optical','applied','Private optical look · '+work.optical.preset)
 },
 opacity(value){work={...work,opacity:value};workRevision++;dirty=true;cueControls()},
 preview(value){workRevision++;previewMix=value;syncControls();dirty=true;if(!source)render(true)},
 arm:()=>arm(previewMix),
 updateCue:()=>arm(previewMix,false,true),
 reverse:on=>seek(position(beat(now()),live,filmTarget),on?-1:1),
 retrigger:()=>seek(0)
}
const state=()=>({previousSet:!!previousSet,filmVoices:playingSlices,colour:grade.read(),mixer:returns.read(),dynamics:returns.dynamics,resonator:resonator.read(),studio:studio?.read(),patch:{...patch.read(),trace:trace(patch.active,grooveBox.state().live)},tempo:tempo.state(audio.currentTime),groove:grooveBox.state(),tape:tape.state(),performance:perform.state(),audioState:audio.state,visualiser:viz.state,transition:transitionState(),audioMonitor:{startup:stats.warmup??null,playback:stats.meter},appliedMorph:registry.get('post.graphics.morph').value,...layers(),rev,ready,running:!!source,pending,previewMix,muted,black:!!desk.consoleState.blackoutLevel,
 mix:registry.get(paramId).value,beat:beat(now()),direction,health:{...health,picture},cacheBytes:stats.cacheBytes,
 displays:{operator:!!ui,program:!!external&&!external.closed,source:[640,360,24],output:[1920,1080]},
 permissions:{input:perform.hasInput(),externalPeer:false},profile:'performance'})
export const observer=port(actions,state)
const recent=[],samples=[]
const keepDiagnostic=(list,item,n)=>{list.push({at:Date.now(),...item});if(list.length>n)list.shift()}
const operator=port(actions,state,humanCommands,(action,result)=>{
 if(result.result==='refused')keepDiagnostic(recent,{action:String(action).slice(0,40),reason:String(result.detail).slice(0,150)},5)
})
// Only the trusted host imports this capability. No MessageEvent or HTTP commands.
export const localOperator=operator
const assistant=assistantDesk(operator,()=>ui?.querySelector('iframe')?.contentWindow,()=>({
 recent,samples,now:Date.now(),startup:{ready,retried:stats.frameRetries??0,error:stats.startupError},
 lastFailures:stats.receipts.filter(r=>r.result==='refused').slice(-4).map(({action,detail})=>({action,detail:String(detail).slice(0,140)})),
 meterOrder:'channels 0..7, FX 1..3, master'
}))
// Trusted host adapters only. Do not expose this function over HTTP or to a model.
export const connectAssistant=assistant.connect
function shortcuts(e){
 if(e.code==='Escape'){
  assistant.cancel()
  if(!e.repeat&&!document.fullscreenElement&&!e.view?.document?.fullscreenElement)
   setTimeout(()=>{if(!e.defaultPrevented&&!e.postHandled)window.chrome?.webview?.postMessage('post-window-restore')})
 }
 if(!e.ctrlKey||!e.altKey||e.repeat)return
 if(/^Digit[1-4]$/.test(e.code)&&!viz.state.on&&!e.target?.matches?.('input,textarea,select,[contenteditable]')){
   e.preventDefault()
   operator.send({version:1,action:'recallLook',value:Number(e.code.at(-1)),expectedRevision:rev})
   return
 }
 if(e.code==='KeyR'&&shell){e.preventDefault();shell.src='jam.html';return}
 const action={KeyB:'blackout',KeyM:'mute',KeyS:'stop'}[e.code]
 if(action){e.preventDefault();assistant.cancel('Operator override');operator.send({version:1,action,value:action==='stop'?undefined:true,expectedRevision:rev})}
}
window.addEventListener('keydown',shortcuts)
function attach(){
 if(shell&&tray&&ui===shell.contentDocument)return
 ui=shell?shell.contentDocument:document
 if(!ui?.getElementById('recover')){ui=null;if(shell)shell.contentWindow?.addEventListener('keydown',shortcuts);return}
 const owner=ui
 if(shell)owner.defaultView.addEventListener('keydown',shortcuts)
 const send=(action,value)=>{
   if(owner!==ui)return
   if(['stop','cancel','mute','blackout','performanceStop'].includes(action))assistant.cancel('Operator override')
   return operator.send({version:1,action,value,expectedRevision:rev})
 }
 tempoUI()
 $('roomMic').onclick=roomToggle
 $('roomHold').onclick=()=>{tempo.hold(!tempo.state(audio.currentTime).hold);tempoUI()}
 $('tempoAuto').onclick=()=>{
   closeRoom()
   const s=tempo.state(audio.currentTime)
   tempo.set(audio.currentTime,s.mode==='auto'?s.bpm:'auto');tempoUI()
 }
 $('tempoInput').onchange=e=>{
   const typed=e.target.valueAsNumber;closeRoom()
   tempo.set(audio.currentTime,typed);e.target.blur();tempoUI()
 }
 $('tempoInput').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
 $('tempoTap').onclick=()=>{closeRoom();tempo.tap(audio.currentTime,performance.now()/1000);tempoUI()}
 tape.bind(owner)
 grooveView=groovePanel(owner,send,grooveBox.state,(key,v)=>{const routed=resonator.audition(key,v);grooveBox.audition(key,v,routed&&!!v)},()=>beat(now()),{audio,grabBar,preview:grooveBox.audition,shelf:grooveBox.soundshelf,store:grooveBox.storeSample},perform)
 perform.bind(owner)
 assistant.bind(owner)
 viz.bind(owner,send)
 bindArt(send)
 bindHand(owner,send)
 $('fadeBeats').onchange=e=>send('fadeBeats',+e.target.value)
 $('beatPush').oninput=e=>send('beatPush',+e.target.value/100)
 $('quant').onchange=e=>send('quantize',+e.target.value)
 $('take').onclick=()=>send(pending?'updateCue':'arm')
 for(const [id,action] of Object.entries({start:'start',stop:'stop',cancel:'cancel',trigger:'retrigger',out:'output'})){
   $(id).onclick=()=>send(action)
 }
 $('mute').onclick=()=>send('mute',!muted)
 $('black').onclick=()=>send('blackout',!desk.consoleState.blackoutLevel)
 $('reverse').onclick=()=>send('reverse',filmDirection()===1)
 $('mix').oninput=e=>send('mix',+e.target.value/100)
 $('scrub').oninput=e=>send('seek',+e.target.value)
 $('look').oninput=e=>send('preview',+e.target.value/100)
 ;['a','both','b'].forEach((id,i)=>$(id).onclick=()=>send('preview',i/2))
 $('freeze').onclick=()=>send('freeze',!desk.consoleState.visualFrozen)
 $('cut').onclick=()=>send('cut')
 $('save').onclick=()=>send('save')
 $('open').onclick=()=>$('project').click()
 $('project').onchange=e=>{const files=[...e.target.files];e.target.value='';send('open',files)}
 $('artTarget').onchange=e=>send('artTarget',e.target.value)
 $('filmTarget').onchange=e=>send('filmTarget',e.target.value)
 for(const side of ['a','b']){
   const sel=$(side==='a'?'deck':'deckB')
   const focusSide=()=>{
     send('editSide',side)
     $(usesInk(work,side)?'artTab':'mediaTab').click()
   }
   $(side==='a'?'editA':'editB').onclick=focusSide
   $(side==='a'?'liveA':'liveTitle').onclick=()=>{
     $('previewTab').click();focusSide();sel.focus()
     try{sel.showPicker()}catch{}
   }
   sel.onchange=()=>{
     const id=sel.value
     if(id==='add'){send('editSide',side);$('mediaTab').click();$('file').click();return}
     send('channel',{side,id})
     $(usesInk(work,side)?'artTab':'mediaTab').click()
   }
 }
 $('opticalPreset').onchange=e=>send('optical',opticalPreset(e.target.value,(work.optical??opticalDefault).seed))
 $('opticalWarpMode').onchange=e=>send('optical',{...(work.optical??opticalDefault),warpMode:e.target.value})
 for(const key of ['wear','warp','exposure','graft','response'])$('optical-'+key).onchange=e=>send('optical',{...(work.optical??opticalDefault),[key]:Number(e.target.value)/100})
 $('layer').onchange=e=>send('layer',e.target.value)
 $('alpha').oninput=e=>send('opacity',+e.target.value/100)
 $('sound').onchange=e=>send('selectLoop',e.target.value)
 $('applyAudio').onclick=()=>send('sound',soundSelection)
 $('erase').onclick=()=>send('remove',$('unused').value)
 $('pick').onclick=()=>$('file').click()
 function load(files){
   if(files.length!==1){message('Choose one file at a time');return}
   if(viz.state.on||/\.(mp3|m4a|flac|ogg|aac|opus)$/i.test(files[0].name)){send('music',files[0]);return}
   $('mediaTab').click()
   send('import',{file:files[0],start:Number($('trim').value)})
 }
 $('file').onchange=e=>{load(e.target.files);e.target.value=''}
 owner.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'}
 owner.ondrop=e=>{e.preventDefault();if(owner===ui)load(e.dataTransfer.files)}
 const terminal=ui.querySelector('iframe')
 function adaptTerminal(){
   const d=terminal.contentDocument;if(!d?.getElementById('pair'))return
   for(const id of ['pair','control'])d.getElementById(id).hidden=true
   d.getElementById('stop').textContent='Cancel job'
   d.defaultView.addEventListener('keydown',shortcuts)
 }
 terminal.onload=adaptTerminal;adaptTerminal()
 owner.addEventListener('keydown',e=>{
   if(ui===owner&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.repeat&&!e.target.matches?.('input,textarea,select,[contenteditable]')&&
     !viz.state.on&&$('smRoot').hidden&&!$('groovePanel').hidden&&!$('commands').matches('[aria-expanded=true]')){
     if($('tpDeck').open&&/^Digit[1-8]$/.test(e.code)){e.preventDefault();tape.choose(+e.code.slice(-1)-1);return}
     const index=['KeyA','KeyS','KeyD','KeyF','KeyJ','KeyK','KeyL','Semicolon'].indexOf(e.code)
     if(index>=0){e.preventDefault();grooveView.play(index,e.shiftKey)}
   }
 })
 $('audioOpen').onclick=()=>$('grooveTab').click()
 $('scope').onclick=()=>$('grooveTab').click()
 $('backToVideo').onclick=()=>$('previewTab').click()
 $('program').onclick=()=>{if(!viz.state.on)$( $('groovePanel').hidden?'grooveTab':'previewTab').click()}
 for(const id of ['previewTab','terminalTab','grooveTab'])$(id).onclick=()=>{
   if(id!=='grooveTab')grooveView?.leave()
   terminal.hidden=id!=='terminalTab';$('private').hidden=id!=='previewTab';$('groovePanel').hidden=id!=='grooveTab'
   for(const key of ['previewTab','terminalTab','grooveTab'])$(key).classList.toggle('active',id===key)
   render(true)
 }
 if(shell)owner.defaultView.addEventListener('pagehide',()=>{if(ui===owner){assistant.detach();hold=null;grooveView?.dispose();perform.detach();studio=null;grooveView=null;tray=syncFilm=null;ui=null}},{once:true})
 $('recover').hidden=!shell
 studio=studioView(owner,send,grooveBox,patch,resonator,personal,perform,{
  audio,returns,grade,slices:()=>playingSlices,syncSample:()=>grooveView.sampleSync(),invalidate:()=>{dirty=true},fx:privateFx,side:artSide,cue:()=>pending,music:()=>viz.state.music,isInk:()=>usesInk(work,artSide())&&privateFx().enabled,
  liveNames:()=>['a','b'].flatMap(side=>{
   const value=registry.get(paramId).value
   if(!usesInk(live,side)||(side==='a'?value===1:value===0))return []
   const f=fxOf(live,side);return f.enabled?[f.from,f.to]:[]
  }),
  isolate,preview(ctx,b){ctx.setTransform(.5,0,0,.5,0,0);draw(ctx,previewMix,work,b,artPreview)}
 })
 $('recover').onclick=()=>{if(shell)shell.src='jam.html'}
 syncControls();refreshMaterials();render(true)
}
if(shell)shell.onload=attach
attach()
// At most one sensor read in flight. An unreachable host is an unknown sensor.
let sensors=null,sampling=false
const windowsHost=location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).get('host')==='windows'
async function sampleHost(){
 if(!windowsHost||sampling)return
 sampling=true
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),850)
 try{
   const r=await fetch('/host/health',{signal:controller.signal,cache:'no-store',headers:{'X-POST-Operator':'1'}})
   if(!r.ok)throw Error()
   const {cpu,memoryPressure}=await r.json()
   const valid=x=>Number.isFinite(x)&&x>=0&&x<=1?x:null
   sensors={cpu:valid(cpu),memoryPressure:valid(memoryPressure)}
 }catch{sensors=null}
 finally{clearTimeout(timer);sampling=false}
}
const percent=x=>x==null?'–':Math.round(x*100)+'%'
sampleHost()
setInterval(()=>{
 const t=performance.now()
 const faultView=['program','audience','operator'].find(k=>picture[k])
 if(picture.audience||picture.operator)dirty=true
 health=governor.sample({...sensors,pictureFault:!!faultView,lagMs:Math.max(0,t-lastSample-1000),missed:stats.missed,gaps:stats.meter?.gaps??0,
   decodeBacklog:ready&&!loading?0:1,cues:+!!pending})
 keepDiagnostic(samples,{gaps:health.gaps,missed:health.missed,level:health.level,faultView,
   peaks:returns.levels().map(v=>+v.toFixed(4))},10)
 lastSample=t
 sampleHost()
 const policy=health.level===0?'Normal':[
   'Media imports deferred','AI deferred','Reduced preview','Reduced operator refresh'
 ].slice(0,health.level).join(' · ')
 $('performanceState').textContent=(faultView?'Picture fault · '+faultView+' · retrying · ':'')+policy+
   ' · '+picture.recoveries+' picture recoveries'
 $('runInfo').textContent='CPU '+percent(health.cpu)+' · RAM '+percent(health.memoryPressure)+' · '+stats.missed+' missed · '+(stats.meter?.gaps??'–')+' audio gaps · L'+health.level
 $('metrics').textContent='Host CPU '+percent(health.cpu)+' · RAM '+percent(health.memoryPressure)+' · timer lag '+Math.round(health.lagMs)+' ms · level '+health.level+' · '+stats.missed+' missed frames · '+(stats.meter?.gaps??'–')+' playback gaps · '+(stats.warmup?.startupGaps??'–')+' startup gaps · '+(stats.cacheBytes?(layers().bytes/1048576).toFixed(1)+' MiB media':'preparing')+
   (health.level>=3?' · reduced preview':'')+' · physical xruns unknown'
},1000)
audio.onstatechange=()=>{
 if(!source)return
 if(audio.state==='closed'){stop();return}
 transportButton()
 if(audio.state!=='running')receipt('audio','refused','Audio suspended · Resume retains the cue')
 dirty=true
}
window.onpagehide=()=>{assistant.detach();stop();external?.close();viz.dispose();audio.close()}
export function report(){
 const {intervals,...data}=stats;data.heap=performance.memory?.usedJSHeapSize??null;const stamp=audio.getOutputTimestamp?.();data.outputLagMs=stamp?(audio.currentTime-stamp.contextTime)*1000:null
 function percentile(p){let n=0;for(let i=0;i<intervals.length;i++)if((n+=intervals[i])>=p*(stats.frames-1))return i}
 return structuredClone({filmVoices:playingSlices,colour:grade.read(),dynamics:returns.dynamics,tempo:tempo.state(audio.currentTime),groove:grooveBox.state(),tape:tape.state(),performance:perform.state(),audioState:audio.state,visualiser:viz.state,transition:transitionState(),...data,...layers(),health:{...health,picture},previewMix,direction,outputOpen:!!external&&!external.closed,operatorAttached:!!ui,p50:percentile(.5),p95:percentile(.95),mix:registry.get(paramId).value,rev,pending,frame:position(beat(now())),frameB:position(beat(now()),live,'b'),muted,black:desk.consoleState.blackoutLevel,running:!!source,beat:beat(now()),sampleRate:audio.sampleRate,baseLatency:audio.baseLatency,latency:audio.outputLatency??null})
}
async function prepare(){
 const begin=performance.now()
 const v=document.createElement('video')
 v.muted=true;v.preload='auto'
 const wait=event=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('Decode timeout')),15000)
 v.onerror=()=>reject(Error('MP4 unsupported'))
 v['on'+event]=()=>{clearTimeout(timer);resolve()}
 })
 const wav=fetch('pulse.wav').then(r=>r.arrayBuffer()).then(b=>audio.decodeAudioData(b))
 const work=Promise.all([audio.audioWorklet.addModule('meter.js'),audio.audioWorklet.addModule('resonance.js')])
 const loaded=wait('loadeddata')
 const url=URL.createObjectURL(await (await fetch('tide.mp4')).blob())
 try{
 v.src=url
 await Promise.all([loaded,wav,work])
 buffer=await wav
 if(v.videoWidth!==640||v.videoHeight!==360||Math.abs(v.duration-4)>.001||buffer.length!==192000)throw Error('Media profile mismatch')
 detector=new AudioWorkletNode(audio,'meter',{outputChannelCount:[1]})
 detector.port.onmessage=({data})=>{
   if(source&&!starting&&data.hit!=null&&data.hit>=stats.audioStart*audio.sampleRate)
     tempo.hit(audio.currentTime,data.hit/audio.sampleRate-.006)
 }
 detector.connect(audio.destination)
 meter=new AudioWorkletNode(audio,'meter',{outputChannelCount:[1]})
 meter.port.onmessage=({data})=>{
   if(data.grab){
     if(capture?.id===data.grab.id){
       capture.resolve(data.grab.pcm.subarray(0,data.grab.length))
       capture=null
     }
     return
   }
   if(data.ready){stats.warmup=data;audioWait?.()}
   else if(data.hit!=null){if(source&&data.hit>=stats.audioStart*audio.sampleRate)viz.groove.hit(data.hit)}
   else stats.meter=data
 }
 meter.connect(audio.destination)
 // This bundled clip has 96 distinct frames. Some decoders can return
 // the previous frame immediately after seeked. Only retry the bad sample.
 const seen=new Set()
 stats.frameRetries=0
 for(let n=0;n<96;n++){
   for(let attempt=0;attempt<3;attempt++){
     const done=wait('seeked');v.currentTime=(n+[.5,.68,.32][attempt])/24;await done
     let image
     try{
       image=await createImageBitmap(v)
       preview.drawImage(image,0,0)
       const key=preview.canvas.toDataURL('image/jpeg',.3)
       if(seen.has(key))throw Error('Repeated video frame')
       seen.add(key);cache.push(image);break
     }catch(e){
       image?.close()
       if(attempt===2||stats.frameRetries>=8)throw Error('Video frame '+(n+1)+' · '+e.message)
       stats.frameRetries++
       await new Promise(resolve=>setTimeout(resolve,35))
     }
   }
   $('health').textContent='Preparing frame '+(n+1)+' / 96'
 }
 stats.uniqueFrames=seen.size
 }finally{URL.revokeObjectURL(url);v.removeAttribute('src');v.load()}
 stats.prepMs=performance.now()-begin;stats.cacheBytes=cache.length*640*360*4
 assets.set('tide',{id:'tide',builtin:true,kind:'video',name:'Solar tide',frames:cache,start:0,duration:4,optical:describeFrame(cache[0],document.createElement('canvas'))})
 assets.set('pulse',{id:'pulse',builtin:true,kind:'audio',name:'Pulse',buffer,duration:4})
 tape.init(grooveBox.init());returns.init(tape.output())
 if(location.hash==='#studio'){grooveBox.studio();grooveView?.sync()}
 ready=stats.prepared=true
 if(!location.hash.includes('visualiser')&&!new URLSearchParams(location.search).has('factory'))await startup()
 restoringHome=false
 refreshMaterials();vizSync()
 $('health').textContent='96 frames · '+Math.round(stats.prepMs)+' ms prep'
 $('start').disabled=false
 receipt('prepare','applied','Ready · start when you like')
 loop()
}
prepare().catch(e=>{ready=false;cache.splice(0).forEach(x=>x.close());stats.startupError=String(e.message||'Unknown startup error').slice(0,160);$('health').textContent='Startup failed · '+stats.startupError;receipt('prepare','refused',stats.startupError)})

