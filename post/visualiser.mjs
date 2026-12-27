import {estimateTempoFromOnsets} from './engine.js'
import {initialFX,prepareFX,label,names} from './living.mjs'

// A read-only analyser tap. Neither the analyser nor the operator carries sound
// to the speakers. Animation uses the elapsed samples on the Connect timeline.
export function analyser(audio){
 const tap=audio.createAnalyser()
 tap.fftSize=2048;tap.smoothingTimeConstant=.28
 const bins=new Float32Array(tap.frequencyBinCount)
 const low=hz=>Math.max(1,Math.round(hz*tap.fftSize/audio.sampleRate))
 const bands=[[low(35),low(180)],[low(180),low(2100)],[low(2100),low(13000)]]
 const level=[0,0,0]
 let last=-1
 function read(time,playing){
   const dt=last<0?0:Math.min(.12,Math.max(0,time-last))
   last=playing?time:-1
   if(!playing){level.fill(0);return 0}
   if(dt===0)return 0
   tap.getFloatFrequencyData(bins)
   for(let i=0;i<3;i++){
     const [lo,hi]=bands[i]
     let power=0
     for(let j=lo;j<hi;j++)power+=10**(bins[j]/10)
     const raw=Math.max(0,Math.min(1,(10*Math.log10(power+1e-12)+64)/57))
     level[i]+=(raw-level[i])*(1-Math.exp(-dt/(raw>level[i]?.033:.19)))
   }
   return dt
 }
 return {tap,level,read}
}
export function grooveTracker(rate){
 const hits=[]
 const state={bpm:null,confidence:0,pulse:0,count:0}
 function clear(){
   hits.length=0;state.bpm=null;state.confidence=state.pulse=state.count=0
 }
 function hit(frame){
   const last=hits.at(-1)
   if(last!=null&&frame-last<rate*.18)return
   if(frame-last>rate*2)clear()
   if(hits.length===16)hits.shift()
   hits.push(frame);state.count++
   if(hits.length>=5){
     const estimate=estimateTempoFromOnsets(hits,rate,{minBpm:70,maxBpm:175})
     state.confidence=estimate.confidence
     state.bpm=estimate.confidence>=.25?estimate.bpm:null
   }
 }
 function sample(frame){
   if(!hits.length)return
   const age=Math.max(0,(frame-hits.at(-1))/rate)
   if(age>2)clear()
   else state.pulse=Math.exp(-age*8)
 }
 return {hit,sample,clear,state}
}
export function createVisualiser(audio){
 const groove=grooveTracker(audio.sampleRate)
 const analysis=analyser(audio)
 const state={on:false,groove:groove.state,fx:{...initialFX,cycle:0,to:'field_phyllotaxis',motion:.68},auto:true,
   response:.8,track:null,bands:analysis.level,phase:0,travel:0,music:0,loading:false}
 let track=null
 function tick(seconds,playing){
   if(playing)groove.sample(audio.currentTime*audio.sampleRate)
   else groove.clear()
   const dt=analysis.read(seconds,playing)
   if(!playing||!dt)return
   const [bass,mid,high]=state.bands
   const energy=Math.max(0,.55*bass+.32*mid+.23*high+.32*state.groove.pulse-.02)
   // A bounded integral of the same measured signal for all desk looks.
   // Only Connect transport movement contributes, even during UI reload.
   state.music=(state.music+dt*energy*.63/(2*Math.PI))%1
   if(!state.on)return
   state.travel=(state.travel+dt*(.42+state.response*energy*3.4))%16
   if(state.auto){
     state.phase=(state.phase+dt*energy*(.27+.45*state.response))%(2*Math.PI)
     state.fx.morph=(1-Math.cos(state.phase))*.5
   }
 }
 function update(key,value){
   if(key==='auto')state.auto=value
   else if(key==='response')state.response=value
   else if(key==='morph'){
     const angle=Math.acos(1-2*value)
     state.phase=state.phase>Math.PI?2*Math.PI-angle:angle
     state.fx.morph=value
   }else{
     const fx={...state.fx,[key]:value}
     prepareFX(fx);state.fx=fx
   }
 }
 function unload(item){
   if(!item)return
   item.el.pause();item.el.removeAttribute('src');item.el.load()
   item.node?.disconnect();URL.revokeObjectURL(item.url)
 }
 async function select(file){
   if(state.loading)throw Error('A track is already loading')
   if(!file){unload(track);track=null;state.track=null;return}
   if(!/\.(wav|mp3|m4a|aac|ogg|flac|opus)$/i.test(file.name)||!file.size||file.size>512*1024*1024)
     throw Error('Choose a local audio file up to 512 MiB')
   const candidate={el:new Audio(),url:URL.createObjectURL(file)}
   state.loading=true
   try{
     const el=candidate.el
     el.loop=true;el.preload='auto'
     await new Promise((resolve,reject)=>{
       const finish=error=>{
         clearTimeout(timer);el.oncanplay=el.onerror=null
         if(error)reject(Error(error));else resolve()
       }
       const timer=setTimeout(()=>finish('Audio preparation timed out'),12000)
       el.oncanplay=()=>finish()
       el.onerror=()=>finish('This file could not be decoded')
       el.src=candidate.url
     })
     if(!Number.isFinite(el.duration)||el.duration<.1)throw Error('Unsupported audio duration')
     candidate.node=audio.createMediaElementSource(el)
     unload(track);track=candidate;state.track={name:file.name.slice(0,160),duration:el.duration}
   }catch(e){unload(candidate);throw e}
   finally{state.loading=false}
 }
 function player(){
   if(!track)return null
   const {node,el}=track
   return {trackName:state.track.name,connect:dest=>node.connect(dest),disconnect:()=>node.disconnect(),
     start:()=>el.play(),stop:()=>{el.pause();el.currentTime=0}}
 }
 function sync(doc,playing,loopName,current){
   if(!doc)return
   const $=id=>doc.getElementById(id)
   doc.body.classList.toggle('visual',state.on)
   $('visualiser').textContent=state.on?'← Desk':'Visualiser'
   $('visualiser').setAttribute('aria-pressed',state.on)
   $('trackName').textContent=(playing?current:state.track?.name)||loopName||'Pulse'
   $('deskMusic').disabled=$('trackButton').disabled=$('useLoop').disabled=playing||state.loading
   $('vizFrom').value=state.fx.from;$('vizTo').value=state.fx.to
   $('vizMotion').value=state.fx.motion*100
   $('response').value=state.response*100
   $('follow').setAttribute('aria-pressed',state.auto)
   $('follow').textContent=state.auto?'Music drives morph':'Manual morph'
   $('vizPalette').value=state.fx.palette
   $('vizNote').textContent=state.loading?'Preparing audio…':playing?'Stop to change music':'Choose music or press Start to play the loop'
 }
 function display(doc){
   if(!doc||!state.on)return
   doc.getElementById('vizMorph').value=state.fx.morph*1000
   for(let i=0;i<3;i++)doc.getElementById('band'+i).value=state.bands[i]
 }
 function bind(doc,send){
   const $=id=>doc.getElementById(id)
   for(const id of ['vizFrom','vizTo']){
     const sel=$(id)
     sel.replaceChildren()
     for(const key of names)sel.add(new Option(label(key),key))
     sel.onchange=()=>send(id,sel.value)
   }
   $('visualiser').onclick=()=>send('visualiser',!state.on)
   $('trackButton').onclick=()=>$('trackFile').click()
   $('deskMusic').onclick=$('trackButton').onclick
   $('trackFile').onchange=e=>{
     const file=e.target.files[0];e.target.value=''
     if(file)send('music',file)
   }
   $('useLoop').onclick=()=>send('useLoop')
   $('vizPalette').onchange=e=>send('vizPalette',e.target.value)
   $('vizMorph').oninput=e=>send('vizMorph',+e.target.value/1000)
   $('vizMotion').oninput=e=>send('vizMotion',+e.target.value/100)
   $('response').oninput=e=>send('response',+e.target.value/100)
   $('follow').onclick=()=>send('follow',!state.auto)
   $('full').onclick=()=>$('program').requestFullscreen().catch(()=>{})
 }
 return {state,groove,tap:analysis.tap,tick,update,select,player,sync,display,bind,
   dispose:()=>unload(track)}
}
