import {validColour} from './colour.mjs'
import {bassDefault,validBass} from './instruments.mjs'
export const percussive=d=>d<4||d>=10
export const normalSource=d=>d>=10?d+27:d
// Fixed destinations in this first rack. A route always reads a source, never a destination.
export const outputs=['Kick','Snare','Hat','Bass','Zoom','Tint','Tilt','Mirror','Bass LP','Keys LP','Clap','Open hat','Tom']
export const inputs=['Kick','Snare','Hat','Bass','Zoom','Tint','Tilt','Mirror','Orbit','Chords','Low','Mid','High','Hit','Wave','Sampler','Path 1 X','Path 1 Y','Path 2 X','Path 2 Y','Path 3 X','Path 3 Y','Path 4 X','Path 4 Y','Light','Motion','Seq A','Seq B','Seq C','Seq D','Keys live','Macro A','Macro B','Macro C','Macro D','Cut','Automation','Clap','Open hat','Tom']
export const trigger=i=>Number.isInteger(i)&&(i>=0&&i<9||i>=26&&i<=29||i>=37&&i<=39)
export const travels=['Forward','Reverse','Alternate','Rotate →','Rotate ←']
export const rules=['Always','Odd passes','Even passes','4th only','Skip 4th','1st only']
export const blankLane=()=>({travel:0,rules:Array(16).fill(0),steps:Array(16).fill(0),length:16,level:80,chance:100})
export const normal=()=>({mode:'normal',links:[]})
const defaults=()=>Array.from({length:4},()=>({value:0,cc:-1}))
export function mapped(link,x){
 if(link.muted)return 0
 const u=link.curve===1?x*x:link.curve===2?1-(1-x)**2:x
 return ((link.start??0)*(1-u)+link.amount*u)/100
}
const lanes=()=>[100,2,0].map(n=>({length:8,mode:0,on:false,steps:Array(16).fill(n)}))
export function cycle(lane){
 if(!lane?.on)return null
 const a=lane.steps.slice(0,lane.length)
 return lane.mode===1?a.reverse():lane.mode===2?a.concat(a.slice(1,-1).reverse()):a
}
export const fresh=()=>({bass:bassDefault(),lanes:lanes(),region:0,macros:defaults(),synth:[{src:-1,voice:3,level:48,gate:2,octave:1,mode:0},{src:-1,voice:1,level:38,gate:6,octave:0,mode:1}],seq:Array.from({length:4},blankLane),film:-1,filmEvery:1,ports:outputs.map(normal),pitch:0,orbit:{length:12,hits:5,rotate:0},mute:[],wave:4})
export const compatible=(i,d)=>Number.isInteger(i)&&i>=0&&i<inputs.length&&(!percussive(d)||trigger(i))
const int=(v,l,h)=>Number.isInteger(v)&&l<=v&&v<=h
const check=(v,msg='Invalid patch')=>{if(!v)throw Error(msg)}
export function validate(p){
 if(p?.colour!==undefined)check(validColour(p.colour),'Invalid scene colour')
 check(validBass(p?.bass),'Invalid bass')
 check(p&&Array.isArray(p.ports)&&p.ports.length===outputs.length&&int(p.pitch,0,16)&&[1,2,4,8,16,32].includes(p.wave))
 check(int(p.orbit?.length,1,16)&&int(p.orbit.hits,0,p.orbit.length)&&int(p.orbit.rotate,0,15))
 check(Array.isArray(p.mute)&&p.mute.length<=16&&p.mute.every(trigger))
 check(Array.isArray(p.seq)&&p.seq.length===4&&p.seq.every(r=>r&&int(r.travel??0,0,4)&&(r.rules===undefined||Array.isArray(r.rules)&&r.rules.length===16&&r.rules.every(x=>int(x,0,5)))&&int(r.length,1,16)&&int(r.level,0,100)&&int(r.chance,0,100)&&Array.isArray(r.steps)&&r.steps.length===16&&r.steps.every(n=>int(n,0,3))))
 check(Array.isArray(p.synth)&&p.synth.length===2&&p.synth.every(s=>s&&(s.src===-1||trigger(s.src)||s.src===9)&&int(s.voice,0,5)&&int(s.level,0,100)&&int(s.gate,1,16)&&int(s.octave,-2,2)&&int(s.mode,0,2)),'Check melodic voice')
 check([1,2,4,8].includes(p.filmEvery??1),'Invalid film division')
 check(p.film===-1||trigger(p.film)||[9,30].includes(p.film))
 if(p.lanes===undefined)p.lanes=lanes()
 check(Array.isArray(p.lanes)&&p.lanes.length===3&&p.lanes.every((r,i)=>r&&int(r.length,1,16)&&int(r.mode,0,2)&&typeof r.on==='boolean'&&Array.isArray(r.steps)&&r.steps.length===16&&r.steps.every(x=>int(x,i===1?1:0,i===1?16:100))),'Check expression lane')
 if(p.macros===undefined)p.macros=defaults()
 if(p.region===undefined)p.region=0
 check(int(p.region,0,5),'Unknown video region')
 check(Array.isArray(p.macros)&&p.macros.length===4&&p.macros.every(m=>m&&int(m.value,0,100)&&int(m.cc,-1,119)),'Invalid macro')
 const used=p.macros.filter(m=>m.cc>=0).map(m=>m.cc)
 check(new Set(used).size===used.length,'CC already assigned')
 p.ports.forEach(({mode,links},d)=>{
  check(['normal','replace','off'].includes(mode)&&Array.isArray(links)&&links.length<=6)
  check(mode!=='replace'||links.length)
  if(d===3)check(links.reduce((sum,l)=>sum+(l.every||1),0)*Math.max(1,p.pitch)<=32,'Shorten the bass pitch cycle or remove a division')
  check(new Set(links.map(l=>l.src)).size===links.length)
  for(const l of links)check((l.muted===undefined||typeof l.muted==='boolean')&&int(l.start??0,percussive(d)?0:-100,percussive(d)?0:100)&&int(l.curve??0,0,percussive(d)?0:2),'Invalid response')
  for(const l of links)check(compatible(l.src,d)&&int(l.amount,percussive(d)?0:-100,100)&&[1,2,4,8].includes(l.every)&&typeof l.accent==='boolean'&&(trigger(l.src)||(!l.accent&&l.every===1)),'Incompatible source or transform')
 })
 return p
}
export function change(p,v){
 const q=structuredClone(p),t=q.ports[v.dest]
 if(v.op==='bass'){
  check(v.value&&Object.keys(v.value).length&&Object.keys(v.value).every(k=>Object.hasOwn(q.bass,k)),'Unknown bass control')
  q.bass={...q.bass,...v.value};return validate(q)}
 if(v.op==='lane'){
  check(int(v.slot,0,2))
  q.lanes[v.slot]=structuredClone(v.value)
  return validate(q)
 }
 if(v.op==='region'){q.region=v.value;return validate(q)}
 if(v.op==='macro'||v.op==='learn'){
  check(int(v.slot,0,3))
  q.macros[v.slot][v.op==='macro'?'value':'cc']=v.value
  return validate(q)
 }
 if(v.op==='restore')return {...fresh(),seq:q.seq,orbit:q.orbit,wave:q.wave}
 if(v.op==='synth'){check(int(v.slot,0,1));q.synth[v.slot]=structuredClone(v.value);return validate(q)}
 if(v.op==='seq'){
  check(int(v.src,26,29))
  q.seq[v.src-26]=structuredClone(v.value)
  return validate(q)
 }
 if(v.op==='film'){q.film=v.value;if(v.every!==undefined)q.filmEvery=v.every;return validate(q)}
 if(v.op==='pitch')q.pitch=v.value
 else if(v.op==='wave')q.wave=v.value
 else if(v.op==='orbit')q.orbit=v.value
 else if(v.op==='mute'){check(trigger(v.src));q.mute=q.mute.includes(v.src)?q.mute.filter(x=>x!==v.src):[...q.mute,v.src]}
 else {
  check(int(v.dest,0,outputs.length-1),'Choose a destination')
  if(v.op==='normal')q.ports[v.dest]=normal()
  else if(v.op==='off')t.mode='off'
  else if(v.op==='bypass'){
   const link=t.links.find(l=>l.src===v.src)
   check(link&&typeof v.value==='boolean','Select an existing link')
   link.muted=v.value
  }
  else if(v.op==='remove'){
   const i=t.links.findIndex(l=>l.src===v.src)
   check(i>=0,'Link missing')
   t.links.splice(i,1)
   if(!i&&t.mode==='replace')t.mode='normal'
  }else{
   check(['add','replace','edit'].includes(v.op),'Unknown operation')
   check(compatible(v.src,v.dest),'Trigger source required')
   const link={src:v.src,amount:v.amount??100,every:v.every??1,accent:v.accent??false}
   const i=t.links.findIndex(l=>l.src===v.src)
   if(v.start!==undefined)link.start=v.start
   if(v.curve!==undefined)link.curve=v.curve
   if(v.op==='edit'){check(i>=0);if(t.links[i].muted)link.muted=true;t.links[i]=link}
   else if(v.op==='replace'){
    if(t.mode==='replace')t.links.shift()
    t.links=[link,...t.links.filter(l=>l.src!==v.src)]
    t.mode='replace'
   }else{
    check(i<0,'Already linked · edit the existing link')
    if(t.mode==='off')t.mode='normal'
    t.links.push(link)
   }
  }
 }
 return validate(q)
}
export function travelStep(row,k){
 const pass=Math.floor(k/row.length)%4,j=k%row.length
 if(row.travel===1||row.travel===2&&pass%2)return row.length-1-j
 const shift=row.travel===3?-pass:row.travel===4?pass:0
 return (j+shift+4*row.length)%row.length
}
export function stepAllowed(rule,pass){
 return !rule||[true,pass%2===0,pass%2===1,pass%4===3,pass%4!==3,pass%4===0][rule]
}
// Compile a four-pass phrase once for the active immutable patch. Chance is
// realised before expansion to keep the existing maximum audio buffer size.
const phrases=new WeakMap()
function phrase(row,i){
 if(!row.travel&&!row.rules?.some(Boolean))return row
 const cached=phrases.get(row)
 if(cached?.id===i)return cached.result
 const length=4*row.length
 const steps=Array.from({length},(_,k)=>{
  const pass=Math.floor(k/row.length),j=travelStep(row,k)
  if(!stepAllowed(row.rules?.[j],pass))return 0
  return strength(row,i,pass*row.length+j)?row.steps[j]:0
 })
 const result={steps,length,level:row.level,chance:100}
 phrases.set(row,{id:i,result})
 return result
}
export function sequence(p,q,i){
 if(i>=37)return p.extra[i-37]
 if(i>=26)return phrase(q.seq[i-26],i)
 if(i!==8)return p.rows[i]
 const {length,hits,rotate}=q.orbit
 return {length,level:78,chance:100,steps:Array.from({length},(_,n)=>((n-rotate+16*length)*hits)%length<hits?2:0)}
}
export function strength(row,i,k){
 const mode=row.steps[k%row.length]
 if(!mode)return 0
 let seed=Math.imul((k%(4*row.length))+1+i*137,0x9e3779b1)
 seed=Math.imul(seed^(seed>>>16),0x45d9f3b)
 return (seed>>>0)%100<row.chance?row.level*.01*(mode===2?1:.68):0
}
// Count one hit per successful step, matching the audio divider. Seek and
// workspace changes need no mutable slice counter.
export function sliceAt(r,i,k,every=1){
 const length=r.length*(r.chance===100?1:4)
 const passes=Math.floor(k/length)
 let hits=0
 for(let j=0;j<length;j++)if(strength(r,i,j))hits+=passes+Number(j<=k%length)
 const n=Math.floor(hits/every)
 return n>0?n-1:undefined
}
export function filtered(r,i,k,l){
 if(l?.accent&&r.steps[k%r.length]!==2)return 0
 if(l?.every>1){
  // Count eligible steps, including successful probability decisions. Doubles are one step.
  const cycle=r.length*(r.chance===100?1:4)
  let count=0
  for(let n=0;n<cycle;n++){
   if((!l.accent||r.steps[n%r.length]===2)&&strength(r,i,n))
    count+=Math.floor(k/cycle)+(n<=k%cycle?1:0)
  }
  if(count%l.every)return 0
 }
 return strength(r,i,k)
}
export function trace(q,p){
 return q.ports.map((t,d)=>({destination:outputs[d],normal:d>=10?inputs[d+27]:d>=8?'Open':d<4||p.rows[d].route==='Steps'?inputs[d]:p.rows[d].route,
  mode:t.mode,links:t.links.map((l,j)=>({...l,source:inputs[l.src],role:j===0&&t.mode==='replace'?'main':'add'}))}))
}
export function branches(q,d){
 const t=q.ports[d]
 if(t.mode==='off')return []
 return (t.mode==='normal'?[{src:normalSource(d),amount:100,every:1}]:[]).concat(t.links).filter(l=>!l.muted&&!q.mute.includes(l.src))
}
export const patchSpec={inputs,outputs,travels,rules,bass:bassDefault(),operations:['bass','lane','region','macro','learn','bypass','hold','release','batch','add','replace','remove','edit','off','normal','restore','wave','pitch','mute','orbit','synth','seq','film','undo','cancel','store','recall','lock'],fields:'bass value partial bass settings, trigger inputs 37..39 route to percussion 10..12. lane slot 0 velocity 1 gate 2 automation, value {on:boolean,length:1..16,mode:0 forward 1 reverse 2 pendulum,steps:16 integers 0..100 or 1..16 gate}. recall slot 0..3 morph 0/1/4/8/16 beats for visuals and filters. macro slot 0..3 value 0..100, learn slot value -1 unlink or CC 0..119, region value 0 full 1 centre 2 left 3 right 4 top 5 bottom. bypass dest src value boolean. hold like replace, release restores. Visual/filter links start -100..100 to amount with curve 0 linear 1 ease-in 2 ease-out. batch with operations array of up to 32 link edits. Single edits use op, dest (output index), src (input index), amount %, every 1/2/4/8, accent boolean, grid 0/1/4 beats, slot 0..3, requestId optional. Inputs 0..8 and 26..29 accept event filtering and drive voices. pitch value 0 follows bass length or 1..16, orbit value {length,hits,rotate}, seq src 26..29 value {length,level,chance,steps:[16 integers 0..3],travel:0..4,rules:[16 integers 0..5]}, synth slot 0..1 value {src,voice 0..5,level 0..100,gate 1..16,octave -2..2,mode 0 pitch/1 chord/2 arp}, film every 1/2/4/8 counts trigger hits, value -1 off, 9 chords, 30 live keys or trigger index'}
export function rack(capture=null){
 let active=fresh(),queued=null,undo=[],locked=false,scenes=[null,null,null,null],serial=0,last=null
 let fade=null,held=null,preview=null,gesture=null
 function clearHold(){held=preview=null}
 const seen=new Map()
 function commit(p,b,back=false,group=null,morph=0){
  fade=morph?{from:active,at:b,beats:morph}:null
  if(held){
   if(JSON.stringify(p.ports[held.dest])!==JSON.stringify(active.ports[held.dest]))clearHold()
   else preview={...p,ports:p.ports.map((t,d)=>d===held.dest?preview.ports[d]:t)}
  }
  if(back)undo.pop()
  else if(!group||gesture!==group){undo.push(active);if(undo.length>48)undo.shift()}
  gesture=group;active=p;queued=null;last=b;serial++
 }
 function command(v,b,running){
  if(v.requestId){check(typeof v.requestId==='string'&&v.requestId.length<=128);if(seen.has(v.requestId)){check(seen.get(v.requestId)===JSON.stringify(v),'Request ID conflict');return 'Already received'}}
  check(!locked||['lock','recall','cancel','release','macro','bass'].includes(v.op),'Perform lock is on')
  const grid=v.grid??(running?1:0)
  check([0,1,4].includes(grid))
  const morph=v.morph??0
  check(morph===0||v.op==='recall'&&[1,4,8,16].includes(morph),'Choose 1, 4, 8 or 16 beats')
  if(v.op==='macro'&&queued){
   check(!grid,'Use immediate control while a scene is queued')
   const changed=change(active,v)
   const pending=queued
   const target=pending.scene==null&&!pending.back?change(pending.next,v):pending.next
   commit(changed,b,false,Number.isSafeInteger(v.gesture)?v.slot+':'+v.gesture:null)
   queued={...pending,next:target}
  }
  else if(v.op==='hold'){
   check(!held&&!queued,'Release or cancel the current patch')
   preview=change(active,{...v,op:'replace'})
   held={src:v.src,dest:v.dest};serial++
  }
  else if(v.op==='release'){clearHold();serial++}
  else if(v.op==='cancel'){queued=null;serial++}
  else if(v.op==='lock'){check(typeof v.value==='boolean');locked=v.value;clearHold();serial++}
  else if(v.op==='store'){check(int(v.slot,0,3));scenes[v.slot]=capture?{...active,colour:capture()}:active;serial++}
  else{
   check(!queued,'Cancel or wait for the queued patch')
   if(v.op==='batch')check(Array.isArray(v.operations)&&v.operations.length>=1&&v.operations.length<=32,'Expected 1–32 edits')
   if(v.op==='recall')check(int(v.slot,0,3)&&scenes[v.slot],'Empty scene')
   let next=v.op==='batch'?v.operations.reduce(change,active):v.op==='undo'?undo.at(-1):v.op==='recall'?scenes[v.slot]:v.op==='load'?validate(structuredClone(v.value)):change(active,v)
   check(next,'Nothing to undo')
   if(grid&&running){queued={next,scene:v.op==='recall'?v.slot:null,at:(Math.floor(b/grid)+1)*grid,morph,back:v.op==='undo'};serial++}
   else commit(next,b,v.op==='undo',['macro','bass'].includes(v.op)&&Number.isSafeInteger(v.gesture)?v.op+':'+v.slot+':'+v.gesture:null,running?morph:0)
  }
  if(v.requestId){seen.set(v.requestId,JSON.stringify(v));if(seen.size>256)seen.delete(seen.keys().next().value)}
  return queued&&v.op!=='macro'?'Queued beat '+queued.at:'Applied'
 }
 return {command,restore(data){fade=null;clearHold();gesture=null;queued=null;undo=[];seen.clear();active=data.active;scenes=data.scenes;serial++},get active(){return preview??active},get locked(){return locked},get serial(){return serial},
  get queued(){return queued},get fade(){return fade},
  tick(b){
   if(fade&&b>=fade.at+fade.beats)fade=null
   if(!queued||b<queued.at)return false
   commit(queued.next,queued.at,queued.back,null,queued.morph);return true
  },
  stop(){fade=null;clearHold();queued=null;serial++},
  read:()=>({active,morph:fade&&{at:fade.at,beats:fade.beats},held,queued,locked,scenes,serial,last,canUndo:!!undo.length})}
}
