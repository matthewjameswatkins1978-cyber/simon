import {renderSynthDrumKit,renderTineEP} from './engine.js'

export const lanes=['Kick','Snare','Hat','Bass','Zoom','Tint','Tilt','Mirror']
export const sources=['Steps','Kick','Snare','Hat','Bass','Low','Mid','High','Hit','Wave']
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
      notes:steps.map(x=>i===3&&x?melodies[id][note++%melodies[id].length]:0),slides:Array(16).fill(false),route:'Steps'}
 })
 return {rows,swing:[0,8,24,0,15][id],backing:id?0:100,transpose:0}
}
const controls={length:[1,16],level:[0,100],chance:[0,100],swing:[0,45],backing:[0,100],transpose:[-12,12]}
export const grooveSpec={lanes,sources,presets,banks,controls,steps:'1..16',modes:['off','hit','accent','double'],bass:'A1 plus -12..24 semitones'}
export function validEdit(v){
 if(!v||!int(v.row,0,7))return false
 if(v.key==='route')return v.row>=4&&sources.includes(v.value)
 if(Object.hasOwn(controls,v.key))return int(v.value,...controls[v.key])
 if(v.key==='rotate')return v.value===1||v.value===-1
 if(!int(v.step,1,16))return false
 return v.key==='pad'?int(v.value,0,3):v.row===3&&(v.key==='note'?int(v.value,-12,24):v.key==='slide'&&typeof v.value==='boolean')
}
export function edit(p,v){
 const {row,key,value,step}=v,r=p.rows[row]
 if(['swing','backing','transpose'].includes(key))p[key]=value
 else if(key==='rotate'){
   for(const a of [r.steps,r.notes,r.slides]){
     const b=a.slice(0,r.length)
     for(let j=0;j<b.length;j++)a[(j+value+b.length)%b.length]=b[j]
   }
 }else if(key==='pad')r.steps[step-1]=value
 else if(key==='note')r.notes[step-1]=value
 else if(key==='slide')r.slides[step-1]=value
 else r[key]=value
}
// The same four-cycle probability mask drives sound and visual envelopes.
function strength(row,i,k){
 const step=k%row.length,mode=row.steps[step]
 if(!mode)return 0
 let seed=Math.imul((k%(4*row.length))+1+i*137,0x9e3779b1)
 seed=Math.imul(seed^(seed>>>16),0x45d9f3b)
 return (seed>>>0)%100<row.chance?row.level*.01*(mode===2?1:.68):0
}
const shift=(i,swing)=>i%2?swing*.01:0
export function cursor(b,swing){
 const at=Math.max(0,b*4),i=Math.floor(at)
 return i-(at-i<shift(i,swing)?1:0)
}
export function signals(p,b,viz){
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
 const inputs=[0,...values.slice(0,4),...viz.bands,viz.groove.pulse,.5-.5*Math.cos(Math.PI*b/2)]
 return values.slice(4).map((x,i)=>{
   const row=p.rows[i+4]
   return row.route==='Steps'?x:inputs[sources.indexOf(row.route)]*row.level/100
 })
}
const rate=48000,stepFrames=6000
// Render the existing Baby Sound instruments once, before enabling Start.
export function kit(){
 return [36,38,42,33].map((note,i)=>{
   const render=i===3?renderTineEP:renderSynthDrumKit
   const r=render([{note,startBeat:0,durationBeats:.63,velocity:.9}],{sampleRate:rate,totalBeats:1,seed:52})
   return Float32Array.from(r.samples,x=>x*(i===3?.51:.36)/r.peak)
 })
}
export function bake(p,i,sample){
 const r=p.rows[i],steps=r.length*(r.chance<100?4:r.length%2?2:1)
 if(!r.level||!r.chance||!r.steps.slice(0,r.length).some(Boolean))return null
 const out=new Float32Array(steps*stepFrames)
 for(let k=0;k<steps;k++){
   const level=strength(r,i,k)
   if(!level)continue
   const j=k%r.length,n=r.steps[j]===3?2:1
   const pitch=2**((r.notes[j]+p.transpose)/12)
   const next=2**((r.notes[(j+1)%r.length]+p.transpose)/12)
   for(let q=0;q<n;q++){
     const start=Math.round((k+shift(k,p.swing)+q*.5)*stepFrames)
     const length=i===3?Math.floor(stepFrames*(q<n-1?.5:1+shift(k+1,p.swing)-shift(k,p.swing)-q*.5)):sample.length
     let t=0
     for(let a=0;a<length&&t<sample.length-1;a++){
       const f=Math.floor(t),y=sample[f]+(sample[f+1]-sample[f])*(t-f)
       out[(start+a)%out.length]+=level*y*Math.min(1,(length-a)/160)
       t+=i===3?pitch+(r.slides[j]?(next-pitch)*Math.max(0,2*a/length-1):0):1
     }
   }
 }
 return out
}
export function createGroove(audio,bus){
 const backing=audio.createGain()
 backing.connect(bus)
 let sounds,reader,anchor=null,inFlight=0,latest=null
 const strikes=Array(4).fill(-100)
 const writeStep=(b,r)=>{
   const at=b*4,i=cursor(b,work[bank].swing)
   const mid=i+.5+(shift(i,work[bank].swing)+shift(i+1,work[bank].swing))/2
   return (at>=mid?i+1:i)%work[bank].rows[r].length+1
 }
 function hit({row,write,note,accent},b){
   if(anchor==null)throw Error('Start the transport for performance pads')
   if(row<4){
     reader.port.postMessage({hit:true,row,speed:row===3?2**((note+work[bank].transpose)/12):1,
       gain:(accent?1:.68)*work[bank].rows[row].level/100})
   }else strikes[row-4]=b
   if(!write)return
   const step=writeStep(b,row)
   change('grooveEdit',{row,key:'pad',step,value:accent?2:1})
   if(row===3)work[bank].rows[row].notes[step-1]=note
   return step
 }
 const work=Array.from({length:8},(_,i)=>pattern(i<5?i:0))
 let bank=0,live=pattern(),liveBank=0,undo=[],mutes=Array(8).fill(false)
 const trims=lanes.slice(0,4).map(()=>{const g=audio.createGain();g.connect(bus);return g})
 let revision=0
 const snapshot=()=>({bank,pattern:structuredClone(work[bank])})
 const state=()=>({bank,liveBank,live,work:work[bank],mutes,revision,canUndo:!!undo.length})
 function change(action,value){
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
   mutes[row]=on
   if(row<4)trims[row].gain.setTargetAtTime(on?0:1,audio.currentTime,.004)
 }
 function prepare(snap){
   return {...snap,loops:[0,1,2,3].map(i=>bake(snap.pattern,i,sounds[i]))}
 }
 function post(loops){
   if(inFlight>=2){latest=loops;return}
   inFlight++
   reader.port.postMessage({loops,anchor:Math.round(anchor*rate)},loops.filter(Boolean).map(x=>x.buffer))
 }
 function perform({bank:id,pattern:p,loops}){
   if(anchor!=null)post(loops)
   backing.gain.setTargetAtTime(p.backing/100,audio.currentTime,.008)
   liveBank=id;live=p;revision++
 }
 function stop(){
   anchor=null;latest=null
   strikes.fill(-100)
   reader?.port.postMessage({stop:true})
 }
 return {state,backing,snapshot,prepare,perform,change,mute,hit,stop,init(){
     sounds=kit()
     reader=new AudioWorkletNode(audio,'post-groove',{numberOfInputs:0,numberOfOutputs:4,outputChannelCount:[1,1,1,1]})
     reader.port.onmessage=()=>{
       inFlight--
       if(latest&&anchor!=null){const loops=latest;latest=null;post(loops)}
     }
     reader.port.postMessage({kit:sounds})
     trims.forEach((g,i)=>reader.connect(g,i))
   },
   start(at){anchor=at;perform(prepare({pattern:live,bank:liveBank}))},
   modulation(b,viz){
     const values=signals(live,b,viz)
     return values.map((x,i)=>mutes[i+4]?0:Math.max(x,Math.exp(-Math.max(0,b-strikes[i])*6)))
   }}
}
