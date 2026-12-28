import {extraDrums,oneShot,percussion,drumKits,soundValid} from './instruments.mjs'
const destinations=[0,1,2,3,10,11,12]
import {trigger,strength,filtered,sequence,branches,fresh} from './patch.mjs'
import {renderSynthDrumKit,renderTineEP} from './engine.js'

export const voices=['Tine piano','Silk pad','Drawbar organ','Glass pluck','Saw strings','Soft bells','Sampler']
export const lanes=['Kick','Snare','Hat','Bass','Zoom','Tint','Tilt','Mirror']
export const sources=['Steps','Kick','Snare','Hat','Bass','Low','Mid','High','Hit','Wave','Sampler']
export const presets=['Empty','Transit','Broken','Orbit','Half light']
export const banks=['A','B','C','D','E','F','G','H']
const patterns=[
 [],
 ['X...x...X...x...','....X.......X...','..x...x...x...x.','X..x..x.X.x...x.','X.......x.......','....x.......x...','......x.......x.','............x...'],
 ['X..x..x...X..x..','....X..x....X..x','x.x.x.xr..x.x.x.','X.x..x..x..X.x..','X.....x...x.....','....x......x....','...x.....x...x..','.......x.......x'],
 ['X....x....x.....','....x.......x...','x..x..x..x..x.x.','X...x..x..x...x.','X....x....x.....','......x...x.....','x...x...x...x...','........X.......'],
 ['X.......x..x....','........X.......','..x...x...x...xr','X......xx..x..x.','X.......x.......','........x.......','...x.......x....','........x.......']
]
const melodies=[[0],[0,0,7,12,10,7],[0,12,3,7,10,3,5],[0,7,10,12,15],[0,3,0,-5,7]]
const int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h
export function pattern(id=0){
 let note=0
 const rows=lanes.map((_,i)=>{
   const steps=Array.from(patterns[id][i]||'.'.repeat(16),x=>'.xXr'.indexOf(x))
   return {steps,length:id===3?[16,16,15,16,16,12,7,16][i]:16,level:[85,60,50,78,60,42,36,55][i],chance:100,
      notes:steps.map(x=>i===3&&x?melodies[id][note++%melodies[id].length]:0),slides:Array(16).fill(false),route:'Steps',release:0}
 })
 const keys={sample:{id:0,root:60,lo:0,hi:1000,reverse:false,slices:false,grit:false,loop:false},voice:0,level:70,steps:Array.from({length:16},()=>({notes:[],gate:4}))}
 const extra=extraDrums()
 if(id){
  for(const k of [4,12])extra[0].steps[k]=1
  extra[1].steps[id===1?14:6]=1
  extra[2].steps[15]=1
  extra[0].level=38;extra[1].level=36;extra[2].level=46
 }
 return {extra,kit:[0,1,2,3],rows,keys,swing:[0,8,24,0,15][id],backing:id?0:100,transpose:0}
}
const releases=[0,.125,.25,.5,1,2,4]
const controls={length:[1,16],level:[0,100],chance:[0,100],swing:[0,45],backing:[0,100],transpose:[-12,12]}
export const grooveSpec={percussion,drumKits,extraRows:[8,9,10],releaseBeats:releases,lanes,sources,presets,banks,controls,steps:'1..16',modes:['off','hit','accent','double'],bass:'A1 plus -12..24 semitones'}
export function validEdit(v){
 if(!v||!int(v.row,0,10))return false
 if(v.key==='clearPart')return v.value===true&&(v.row<4||v.row>=8)
 if(v.key==='drumKit')return int(v.value,0,drumKits.length-1)
 if(v.row>=8&&!['kit','pad','chance','length','level','rotate'].includes(v.key))return false
 if(v.key==='kit')return (v.row<4||v.row>=8)&&soundValid(v.value)
 if(v.key==='laySlices')return v.row===3&&v.value===true
 if(v.key==='sample'){
   const s=v.value
   return int(s?.id,1,16)&&int(s.root,24,96)&&int(s.lo,0,999)&&int(s.hi,s.lo+1,1000)&&
     ['reverse','slices','grit','loop'].every(k=>typeof s[k]==='boolean')
 }
 if(v.key==='voice')return int(v.value,0,voices.length-1)
 if(v.key==='keysLevel')return int(v.value,0,100)
 if(v.key==='chord'){
   const notes=v.value?.notes
   return int(v.step,1,16)&&int(v.value?.gate,1,16)&&Array.isArray(notes)&&notes.length<=8&&
     notes.every(n=>int(n?.key,24,96)&&int(n.velocity,1,127))&&new Set(notes.map(n=>n.key)).size===notes.length
 }
 if(v.key==='place')return v.row===3&&int(v.step,1,16)&&int(v.value?.note,-12,24)&&int(v.value?.gate,0,3)
 if(v.key==='release')return v.row>=4&&releases.includes(v.value)
 if(v.key==='route')return v.row>=4&&sources.includes(v.value)
 if(Object.hasOwn(controls,v.key))return int(v.value,...controls[v.key])
 if(v.key==='rotate')return v.value===1||v.value===-1
 if(!int(v.step,1,16))return false
 return v.key==='pad'?int(v.value,0,3):v.row===3&&(v.key==='note'?int(v.value,-12,24):v.key==='slide'&&typeof v.value==='boolean')
}
export function edit(p,v){
 const {row,key,value,step}=v,r=row>=8?p.extra[row-8]:p.rows[row]
 if(key==='clearPart'){r.steps.fill(0);r.slides?.fill(false)}
 else if(key==='drumKit'){
   const kit=drumKits[value]
   for(let i=0;i<3;i++){p.kit[i]=kit[i+1];p.extra[i].sound=kit[i+4]}
 }else if(key==='kit'){if(row>=8)r.sound=value;else p.kit[row]=value}
 else if(key==='laySlices'){
   p.keys.voice=6;p.keys.sample.slices=true
   p.keys.steps=Array.from({length:16},(_,i)=>({notes:[{key:60+i,velocity:100}],gate:1}))
 }
 else if(key==='sample'){p.keys.sample={...value};p.keys.voice=6}
 else if(key==='voice')p.keys.voice=value
 else if(key==='keysLevel')p.keys.level=value
 else if(key==='chord')p.keys.steps[step-1]=structuredClone(value)
 else if(['swing','backing','transpose'].includes(key))p[key]=value
 else if(key==='rotate'){
   for(const a of [r.steps,r.notes,r.slides].filter(Boolean)){
     const b=a.slice(0,r.length)
     for(let j=0;j<b.length;j++)a[(j+value+b.length)%b.length]=b[j]
   }
 }else if(key==='place'){
   r.notes[step-1]=value.note;r.steps[step-1]=value.gate
   if(!value.gate)r.slides[step-1]=false
 }
 else if(key==='pad')r.steps[step-1]=value
 else if(key==='note')r.notes[step-1]=value
 else if(key==='slide')r.slides[step-1]=value
 else r[key]=value
}
// The same four-cycle probability mask drives sound and visual envelopes.

const shift=(i,swing)=>i%2?swing*.01:0
export function cursor(b,swing){
 const at=Math.max(0,b*4),i=Math.floor(at)
 return i-(at-i<shift(i,swing)?1:0)
}
export function signals(p,b,viz,sampleHit=0){
 const at=Math.max(0,b*4),step=cursor(b,p.swing)
 const values=p.rows.map((r,i)=>{
   let peak=0
   for(let k=step;k>=0&&k>=step-3;k--){
     const dt=at-k-shift(k,p.swing)
     const t=r.steps[k%r.length]===3&&dt>=.5?dt-.5:dt
     peak=Math.max(peak,strength(r,i,k)*Math.exp(-t*1.25))
   }
   return peak
 })
 const inputs=[0,...values.slice(0,4),...viz.bands,viz.groove.pulse,.5-.5*Math.cos(Math.PI*b/2),sampleHit]
 return values.slice(4).map((x,i)=>{
   const row=p.rows[i+4]
   return row.route==='Steps'?x:inputs[sources.indexOf(row.route)]*row.level/100
 })
}
const rate=48000,stepFrames=6000
import {mapped,cycle} from './patch.mjs'
export function motionSignals(p,b,viz,sampleHit,q,paths,light,withFilters=false,monitor=null){
 const step=cursor(b,p.swing),at=b*4
 const envelope=(i,l)=>{
  if(q.mute.includes(i))return 0
  const r=sequence(p,q,i)
  let peak=0
  for(let k=step;k>=0&&k>=step-3;k--){
   const dt=at-k-shift(k,p.swing)
   const t=r.steps[k%r.length]===3&&dt>=.5?dt-.5:dt
   peak=Math.max(peak,filtered(r,i,k,l)*Math.exp(-t*1.25))
  }
  return peak
 }
 const chord=p.keys.steps[step%16]?.notes||[]
 const extra=[Math.max(0,...chord.map(n=>n.velocity/127)),...viz.bands,viz.groove.pulse,.5-.5*Math.cos(Math.PI*2*b/q.wave),sampleHit,...paths,...light]
 const auto=cycle(q.lanes?.[2])
 const get=(i,l)=>i===36?(auto?auto[step%auto.length]/100:0):trigger(i)?envelope(i,l):i===30?light[2]||0:i===35?light[3]||0:i>=31?q.macros[i-31].value/100:extra[i-9]||0
 if(monitor){
  for(let i=0;i<monitor.length;i++)monitor[i]=get(i)
 }
 return q.ports.slice(4,withFilters?10:8).map((t,i)=>{
  if(t.mode==='off')return 0
  const row=p.rows[i+4],id=sources.indexOf(row?.route)
  let x=row&&t.mode==='normal'?(id===0?get(i+4):get(id<5?id-1:id+5)*row.level/100):0
  for(const link of t.links)x+=mapped(link,get(link.src,link))
  return Math.min(1,Math.max(0,x))
 })
}
// Render the existing Baby Sound instruments once, before enabling Start.
export function kit(){
 return [36,38,42,33].map((note,i)=>{
   const render=i===3?renderTineEP:renderSynthDrumKit
   const r=render([{note,startBeat:0,durationBeats:.63,velocity:.9}],{sampleRate:rate,totalBeats:1,seed:52})
   return Float32Array.from(r.samples,x=>x*(i===3?.51:.36)/r.peak)
 })
}
export function bake(p,i,sample,stepFrames=6000,q=fresh(),link={src:i,amount:100,every:1}){
 const r=sequence(p,q,link.src),bass=p.rows[3]
 const pitchLength=q.pitch||bass.length
 const gcd=(a,b)=>b?gcd(b,a%b):a
 const cycle=r.length*(r.chance<100?4:1)*link.every
 const even=cycle%2?cycle*2:cycle
 const steps=i===3?even*pitchLength/gcd(even,pitchLength):even

 if(!r.level||!r.chance||!r.steps.slice(0,r.length).some(Boolean))return null
 const out=new Float32Array(steps*stepFrames)
 for(let k=0;k<steps;k++){
   const level=filtered(r,link.src,k,link)*link.amount/100*(link.src===(i>=4?i+33:i)?1:(i>=4?p.extra[i-4]:p.rows[i]).level/100)
   if(!level)continue
   const j=k%pitchLength,n=r.steps[k%r.length]===3?2:1
   const pitch=2**((bass.notes[j]+p.transpose)/12)
   const next=2**((bass.notes[(j+1)%pitchLength]+p.transpose)/12)
   for(let q=0;q<n;q++){
     const start=Math.round((k+shift(k,p.swing)+q*.5)*stepFrames)
     const length=i===3?Math.floor(stepFrames*(q<n-1?.5:1+shift(k+1,p.swing)-shift(k,p.swing)-q*.5)):sample.length
     let t=0
     for(let a=0;a<length&&t<sample.length-1;a++){
       const f=Math.floor(t),y=sample[f]+(sample[f+1]-sample[f])*(t-f)
       out[(start+a)%out.length]+=level*y*Math.min(1,(length-a)/160)
       t+=i===3?pitch+(bass.slides[j]?(next-pitch)*Math.max(0,2*a/length-1):0):1
     }
   }
 }
 return out
}
export function bassPlan(p,q){
 if(!q.bass.on)return null
 const row=p.rows[3]
 const tracks=branches(q,3).map(l=>{
  const r=sequence(p,q,l.src)
  return Array.from({length:r.length*(r.chance===100?1:4)*l.every},(_,k)=>{
   const level=filtered(r,l.src,k,l)*l.amount/100*(l.src===3?1:row.level/100)
   return r.steps[k%r.length]===3?-level:level
  })
 })
 const notes=row.notes.slice(0,q.pitch||row.length).map(n=>33+n+p.transpose)
 return {...q.bass,tracks,notes,slides:row.slides.slice(0,notes.length),swing:p.swing*.01,level:row.level}
}
export function melodic(p,q){
 return q.synth.map(s=>{
  if(s.src<0||!s.level||q.mute.includes(s.src))return null
  const r=s.src===9?null:sequence(p,q,s.src)
  const beats=r?r.length*(r.chance===100?1:4):16
  const levels=Array.from({length:beats},(_,k)=>r?strength(r,s.src,k):p.keys.steps[k].notes.length?1:0)
  const shift=12*s.octave
  const pitch=p.rows[3].notes.slice(0,q.pitch||p.rows[3].length)
  const note=(key,velocity)=>({key:Math.max(24,Math.min(96,key+shift)),velocity})
  const notes=s.mode===0?pitch.map(x=>[note(45+x+p.transpose,100)]):Array.from({length:16},(_,i)=>{
    for(let n=0;n<16;n++){
     const keys=p.keys.steps[(16+i-n)%16].notes
     if(keys.length)return keys.map(k=>note(k.key,k.velocity))
    }
    return [57,60,64].map(k=>note(k,92))
  })
  return {...s,notes,levels,velocityLoop:cycle(q.lanes[0]),gateLoop:cycle(q.lanes[1])}
 })
}
export function createGroove(audio,bus,patch={active:fresh()}){
 const heldNotes=new Map()
 const signals=new Float32Array(40),modValues=new Float32Array(6)
 let observing=false
 let defaults=true
 function studio(){
   if(!defaults)return
   defaults=false
   bank=liveBank=1
   const p=work[1]
   for(let i=0;i<3;i++)p.rows[i+4].route=lanes[i]
   p.rows[7].route='Bass';p.rows[7].level=18
   live=structuredClone(p)
 }

 const backing=audio.createGain()
 backing.connect(bus)
 let stepSize=6000
 let keysSent=null,layersSent=null,kitSent=null
 let sounds,reader,anchor=null,inFlight=0,latest=null
 const strikes=Array(4).fill(-100)
 const tails=[0,0,0,0]
 let lastMotion=0
 const writeStep=(b,r)=>{
   const at=b*4,i=cursor(b,work[bank].swing)
   const mid=i+.5+(shift(i,work[bank].swing)+shift(i+1,work[bank].swing))/2
   return (at>=mid?i+1:i)%(r>=8?work[bank].extra[r-8]:work[bank].rows[r]).length+1
 }
 function hit({row,write,note,accent},b){
   if(anchor==null)throw Error('Start the transport for performance pads')
   if(row<4||row>=8){
     reader.port.postMessage({hit:true,row:row>=8?row-4:row,speed:row===3?2**((note+work[bank].transpose)/12):1,
       gain:(accent?1:.68)*(row>=8?work[bank].extra[row-8]:work[bank].rows[row]).level/100})
   }else strikes[row-4]=b
   if(!write)return
   const step=writeStep(b,row)
   change('grooveEdit',{row,key:'pad',step,value:accent?2:1})
   if(row===3)work[bank].rows[row].notes[step-1]=note
   return step
 }
 const work=Array.from({length:8},(_,i)=>pattern(i<5?i:0))
 let bank=0,live=pattern(),liveBank=0,undo=[],mutes=Array(8).fill(false)
 const filters=[0,1,2,3,4].map(()=>{
   const f=audio.createBiquadFilter()
   f.type='lowpass';f.frequency.value=20000;f.Q.value=-3;f.connect(bus)
   return f
 })
 const trims=destinations.map((_,i)=>{const g=audio.createGain();g.connect(i===3?filters[0]:bus);return g})
 // Passive taps. Nothing is connected back to the mix.
 let taps=null
 const scopeBlock=new Float32Array(2048)
 const sampleBlock=new Float32Array(2048),peaks=new Float32Array(12)
 function meters(){
  if(!taps)taps=[...trims.slice(0,3),filters[0],filters[1],backing,...trims.slice(4),filters[4],filters[2],filters[3]].map(output=>{
   const meter=audio.createAnalyser()
   meter.fftSize=sampleBlock.length;output.connect(meter)
   return meter
  })
  taps.forEach((meter,i)=>{
   meter.getFloatTimeDomainData(sampleBlock)
   let x=0
   for(const v of sampleBlock)x=Math.max(x,Math.abs(v))
   peaks[i]=Math.max(peaks[i]*.68,x)
  })
  return peaks
 }
 let revision=0
 const snapshot=()=>({bank,pattern:structuredClone(work[bank])})
 const state=()=>({bank,liveBank,live,work:work[bank],mutes,revision,canUndo:!!undo.length})
 function change(action,value){
   defaults=false
   if(action==='grooveEdit'){
     const key=value.key
     if(key==='kit'&&value.value>=4&&value.value<20&&!soundshelf[value.value-4])throw Error('Select a loaded sample')
     if(key==='sample'&&!soundshelf[value.value.id-1])throw Error('Choose a loaded sample')
     if((key==='laySlices'||(key==='voice'&&value.value===6))&&!work[bank].keys.sample.id)throw Error('Load a sample first')
   }
   if(action==='grooveBank'){bank=value;return}
   if(action==='grooveUndo'){
     if(!undo.length)throw Error('No earlier pattern edit')
     const saved=undo.pop();bank=saved.bank;work[bank]=saved.pattern;return
   }
   undo.push(snapshot());if(undo.length>32)undo.shift()
   if(action==='groovePreset')work[bank]=pattern(value)
   if(action==='grooveCopy')work[bank]=structuredClone(live)
   if(action==='grooveEdit')edit(work[bank],value)
 }
 function mute({row,on}){
   if(row>=8){
    live.extra[row-8].muted=work[liveBank].extra[row-8].muted=on
    trims[row-4].gain.setTargetAtTime(on?0:1,audio.currentTime,.004);revision++;return
   }
   mutes[row]=on
   if(row<4)trims[row].gain.setTargetAtTime(on?0:1,audio.currentTime,.004)
 }
 function soundAt(p,i){
   const id=i>=4?p.extra[i-4].sound:p.kit?.[i]??i
   if(id>=20)return sounds[id]??=oneShot(id)
   if(id<4)return sounds[id]
   const item=soundshelf[id-4]
   if(!item)return new Float32Array(1)
   if(!item.hit){
    // A one-shot gets a bounded attack/tail. Preserve the full PCM for polyphonic playback.
    const pcm=item.pcm.subarray(0,48000)
    let peak=.001
    for(const y of pcm)peak=Math.max(peak,Math.abs(y))
    item.hit=Float32Array.from(pcm,(y,j)=>y*.35/peak*Math.min(1,j/24,(pcm.length-j)/180))
   }
   return item.hit
 }
 function prepare(snap,q=patch.active){
   return {...snap,stepSize,q,loops:destinations.map((d,i)=>i===3&&q.bass.on?[]:branches(q,d).map(l=>bake(snap.pattern,i,soundAt(snap.pattern,i),stepSize,q,l)).filter(Boolean))}
 }
 function post(loops){
   if(inFlight>=2){latest=loops;return}
   inFlight++
   reader.port.postMessage({loops,stepSize,anchor:Math.round(anchor*rate)},loops.flat().filter(Boolean).map(x=>x.buffer))
 }
 let bassSent=null
 function sendLayers(p){
   const bass=bassPlan(p,patch.active),key=JSON.stringify(bass)
   if(key!==bassSent){reader.port.postMessage({bass});bassSent=key}
   const layers=melodic(p,patch.active),tag=JSON.stringify(layers)
   if(layersSent!==tag){reader.port.postMessage({layers});layersSent=tag}
 }
 function perform({bank:id,pattern:p,loops,stepSize:preparedSize,q}){
   if(q!==patch.active||preparedSize!==stepSize)loops=prepare({pattern:p}).loops
   if(anchor!=null){
     for(let i=0;i<3;i++)trims[i+4].gain.setTargetAtTime(p.extra[i].muted?0:1,audio.currentTime,.004)
     const kitKey=JSON.stringify([...p.kit,...p.extra.map(x=>x.sound)])
     if(kitKey!==kitSent){reader.port.postMessage({kit:destinations.map((_,i)=>soundAt(p,i))});kitSent=kitKey}
     post(loops)
     sendLayers(p)
     const signature=JSON.stringify([p.keys,p.swing])
     if(signature!==keysSent){
       reader.port.postMessage({part:p.keys,swing:p.swing})
       keysSent=signature
     }
   }
   backing.gain.setTargetAtTime(p.backing/100,audio.currentTime,.008)
   tails.fill(0);liveBank=id;live=p;revision++
 }
 function stop(){
   heldNotes.clear();kitSent=null;bassSent=null;layersSent=null;lastSample=-100;keysSent=null;anchor=null;latest=null;stepSize=6000
   strikes.fill(-100);tails.fill(0);lastMotion=0
   reader?.port.postMessage({stop:true})
 }
 function tempo(map){
   if(anchor==null)return
   reader.port.postMessage({tempo:map})
   const desired=Math.round(720000/map.bpm)
   if(Math.abs(desired-stepSize)>stepSize*.009){
     stepSize=desired;post(prepare({pattern:live}).loops)
   }
 }
 function audition(key,velocity,monitorOnly=false,target){
   if(key==null)heldNotes.clear()
   else if(velocity)heldNotes.set(key,velocity)
   else heldNotes.delete(key)
   if(monitorOnly)return
   if(!reader)return
   const p=work[bank],{voice,level,sample}=p.keys
   if(target==='drums'){
    if(!velocity)return
    const pad=({36:0,38:1,42:2,39:4,46:5,45:6})[key]??[0,1,2,4,5,6][key%6]
    const part=pad<3?p.rows[pad]:p.extra[pad-4]
    if(part.muted)return
    const tag=JSON.stringify([...p.kit,...p.extra.map(x=>x.sound)])
    if(tag!==kitSent){reader.port.postMessage({kit:destinations.map((_,i)=>soundAt(p,i))});kitSent=tag}
    reader.port.postMessage({hit:true,manual:true,row:pad,speed:1,gain:part.level/100*velocity/127})
    return
   }
   const layer=target==='layer1'?1:target==='layer2'?2:0
   const synth=patch.active.synth[layer-1]
   const tone=synth?synth.voice:target==='sampler'?6:target==='keys'&&voice===6?0:voice
   reader.port.postMessage({audition:true,key,velocity,voice:tone,level:synth?synth.level:level,sample,layer})
 }
 const soundshelf=[]
 let lastSample=-100,intensity=0
 function storeSample(pcm,name){
   if(!reader)throw Error('Wait for POST to be ready')
   if(soundshelf.length>=16)throw Error('Session full · 16 sounds')
   const id=soundshelf.length+1
   reader.port.postMessage({pcm,id})
   soundshelf.push({name,pcm})
   return id
 }
 let staged
 function audioKey(q){
   return JSON.stringify([q.bass.on,q.pitch,...destinations.map(d=>branches(q,d).map(l=>[l,l.src>=8?sequence(live,q,l.src):null]))])
 }
 function stage(){
   const next=patch.read().queued?.next
   staged=anchor!=null&&next&&audioKey(next)!==audioKey(patch.active)?prepare({pattern:live},next):null
 }
 function repatch(old){
   if(anchor==null)return
   sendLayers(live)
   if(audioKey(old)===audioKey(patch.active))return
   const use=staged&&staged.pattern===live&&staged.q===patch.active&&staged.stepSize===stepSize
   post(use?staged.loops:prepare({pattern:live}).loops)
   staged=null
 }
 return {sendSources:[trims.filter((_,i)=>i!==3),[filters[0]],[filters[1]],[filters[4]],[filters[2]],[filters[3]]],studio,waveform(){
   if(!taps)meters()
   taps[3].getFloatTimeDomainData(scopeBlock);return scopeBlock
 },bassKey(key,velocity){
   if(!reader)return
   if(anchor==null&&velocity)reader.port.postMessage({bass:bassPlan(work[bank],{...patch.active,bass:{...patch.active.bass,on:true}})})
   reader.port.postMessage({bassKey:true,key,velocity})
 },meters,signals,modValues,observe:on=>observing=on,liveKey:()=>Array.from(heldNotes.keys()).at(-1),exportBanks:()=>({bank,liveBank,live,banks:work,mutes}),restoreBanks(data){
   defaults=false;undo=[]
   bank=data.bank;liveBank=data.liveBank;live=data.live
   work.splice(0,8,...data.banks)
   soundshelf.length=0
   for(const s of data.samples)storeSample(s.pcm,s.name)
   data.mutes.forEach((on,row)=>mute({row,on}))
   revision++
 },legacy(){defaults=false},repatch,stage,storeSample,soundshelf,audition,tempo,state,backing,snapshot,prepare,perform,change,mute,hit,stop,init(){
     sounds=kit()
     reader=new AudioWorkletNode(audio,'post-groove',{numberOfInputs:0,numberOfOutputs:11,outputChannelCount:Array(11).fill(1)})
     reader.port.onmessage=({data})=>{
       if(data.sampleHit){
         intensity=data.sampleHit
         lastSample=data.frame/48000
         return
       }
       inFlight--
       if(latest&&anchor!=null){const loops=latest;latest=null;post(loops)}
     }
     reader.port.postMessage({kit:sounds})
     reader.connect(filters[1],4)
     for(let i=2;i<5;i++)reader.connect(filters[i],i+6)
     trims.forEach((g,i)=>reader.connect(g,i<4?i:i+1))
     return reader
   },
   start(at){anchor=at;perform(prepare({pattern:live,bank:liveBank}))},
   modulation(b,viz,paths=Array(8).fill(0),light=[0,0]){
     const hit=intensity*Math.exp(-Math.max(0,audio.currentTime-lastSample)*9)
     const sensors=[light[0],light[1],Math.max(0,...heldNotes.values())/127,light[2]]
     const values=motionSignals(live,b,viz,hit,patch.active,paths,sensors,true,observing?signals:null)
     const fade=patch.fade
     if(fade){
       const mix=Math.max(0,Math.min(1,(b-fade.at)/fade.beats))
       const old=motionSignals(live,b,viz,hit,fade.from,paths,sensors,true)
       for(let i=0;i<values.length;i++)values[i]=old[i]+(values[i]-old[i])*mix
     }
     for(let i=0;i<filters.length;i++){
       const param=filters[i].frequency
       const hz=20000*Math.pow(.006,values[i?5:4])
       if(Math.abs(param.value-hz)>1)param.setTargetAtTime(hz,audio.currentTime,.018)
     }
     if(observing)modValues.set(values)
     values.length=4
     const elapsed=Math.max(0,b-lastMotion)
     lastMotion=b
     return values.map((x,i)=>{
       const release=live.rows[i+4].release
       const tail=release?tails[i]*Math.pow(.01,elapsed/release):0
       tails[i]=mutes[i+4]||patch.active.ports[i+4].mode==='off'?0:Math.max(x,tail,Math.exp(-Math.max(0,b-strikes[i])*6))
       return tails[i]
     })
   }}
}
