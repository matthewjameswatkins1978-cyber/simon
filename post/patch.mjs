// Fixed destinations in this first rack. A route always reads a source, never a destination.
export const outputs=['Kick','Snare','Hat','Bass','Zoom','Tint','Tilt','Mirror','Bass LP','Keys LP']
export const inputs=['Kick','Snare','Hat','Bass','Zoom','Tint','Tilt','Mirror','Orbit','Chords','Low','Mid','High','Hit','Wave','Sampler','Path 1 X','Path 1 Y','Path 2 X','Path 2 Y','Path 3 X','Path 3 Y','Path 4 X','Path 4 Y','Light','Motion','Seq A','Seq B','Seq C','Seq D','Keys live']
export const trigger=i=>Number.isInteger(i)&&(i>=0&&i<9||i>=26&&i<=29)
export const blankLane=()=>({steps:Array(16).fill(0),length:16,level:80,chance:100})
export const normal=()=>({mode:'normal',links:[]})
export const fresh=()=>({synth:[{src:-1,voice:3,level:48,gate:2,octave:1,mode:0},{src:-1,voice:1,level:38,gate:6,octave:0,mode:1}],seq:Array.from({length:4},blankLane),film:-1,ports:outputs.map(normal),pitch:0,orbit:{length:12,hits:5,rotate:0},mute:[],wave:4})
export const compatible=(i,d)=>Number.isInteger(i)&&i>=0&&i<inputs.length&&(d>=4||trigger(i))
const int=(v,l,h)=>Number.isInteger(v)&&l<=v&&v<=h
const check=(v,msg='Invalid patch')=>{if(!v)throw Error(msg)}
export function validate(p){
 check(p&&Array.isArray(p.ports)&&p.ports.length===outputs.length&&int(p.pitch,0,16)&&[1,2,4,8,16,32].includes(p.wave))
 check(int(p.orbit?.length,1,16)&&int(p.orbit.hits,0,p.orbit.length)&&int(p.orbit.rotate,0,15))
 check(Array.isArray(p.mute)&&p.mute.length<=13&&p.mute.every(trigger))
 check(Array.isArray(p.seq)&&p.seq.length===4&&p.seq.every(r=>r&&int(r.length,1,16)&&int(r.level,0,100)&&int(r.chance,0,100)&&Array.isArray(r.steps)&&r.steps.length===16&&r.steps.every(n=>int(n,0,3))))
 check(Array.isArray(p.synth)&&p.synth.length===2&&p.synth.every(s=>s&&(s.src===-1||trigger(s.src)||s.src===9)&&int(s.voice,0,5)&&int(s.level,0,100)&&int(s.gate,1,16)&&int(s.octave,-2,2)&&int(s.mode,0,2)),'Check melodic voice')
 check(p.film===-1||trigger(p.film)||[9,30].includes(p.film))
 p.ports.forEach(({mode,links},d)=>{
  check(['normal','replace','off'].includes(mode)&&Array.isArray(links)&&links.length<=6)
  check(mode!=='replace'||links.length)
  if(d===3)check(links.reduce((sum,l)=>sum+(l.every||1),0)*Math.max(1,p.pitch)<=32,'Shorten the bass pitch cycle or remove a division')
  check(new Set(links.map(l=>l.src)).size===links.length)
  for(const l of links)check(compatible(l.src,d)&&int(l.amount,d<4?0:-100,100)&&[1,2,4,8].includes(l.every)&&typeof l.accent==='boolean'&&(trigger(l.src)||(!l.accent&&l.every===1)),'Incompatible source or transform')
 })
 return p
}
export function change(p,v){
 const q=structuredClone(p),t=q.ports[v.dest]
 if(v.op==='restore')return {...fresh(),seq:q.seq,orbit:q.orbit,wave:q.wave}
 if(v.op==='synth'){check(int(v.slot,0,1));q.synth[v.slot]=structuredClone(v.value);return validate(q)}
 if(v.op==='seq'){
  check(int(v.src,26,29))
  q.seq[v.src-26]=structuredClone(v.value)
  return validate(q)
 }
 if(v.op==='film'){q.film=v.value;return validate(q)}
 if(v.op==='pitch')q.pitch=v.value
 else if(v.op==='wave')q.wave=v.value
 else if(v.op==='orbit')q.orbit=v.value
 else if(v.op==='mute'){check(trigger(v.src));q.mute=q.mute.includes(v.src)?q.mute.filter(x=>x!==v.src):[...q.mute,v.src]}
 else {
  check(int(v.dest,0,outputs.length-1),'Choose a destination')
  if(v.op==='normal')q.ports[v.dest]=normal()
  else if(v.op==='off')t.mode='off'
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
   if(v.op==='edit'){check(i>=0);t.links[i]=link}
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
export function sequence(p,q,i){
 if(i>=26)return q.seq[i-26]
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
 return q.ports.map((t,d)=>({destination:outputs[d],normal:d>=8?'Open':d<4||p.rows[d].route==='Steps'?inputs[d]:p.rows[d].route,
  mode:t.mode,links:t.links.map((l,j)=>({...l,source:inputs[l.src],role:j===0&&t.mode==='replace'?'main':'add'}))}))
}
export function branches(q,d){
 const t=q.ports[d]
 if(t.mode==='off')return []
 return (t.mode==='normal'?[{src:d,amount:100,every:1}]:[]).concat(t.links).filter(l=>!q.mute.includes(l.src))
}
export const patchSpec={inputs,outputs,operations:['batch','add','replace','remove','edit','off','normal','restore','wave','pitch','mute','orbit','synth','seq','film','undo','cancel','store','recall','lock'],fields:'batch with operations array of up to 32 link edits. Single edits use op, dest (output index), src (input index), amount %, every 1/2/4/8, accent boolean, grid 0/1/4 beats, slot 0..3, requestId optional. Inputs 0..8 and 26..29 accept event filtering and drive voices. pitch value 0 follows bass length or 1..16, orbit value {length,hits,rotate}, seq src 26..29 value {length,level,chance,steps:[16 integers 0..3]}, synth slot 0..1 value {src,voice 0..5,level 0..100,gate 1..16,octave -2..2,mode 0 pitch/1 chord/2 arp}, film value -1 off, 9 chords, 30 live keys or trigger index'}
export function rack(){
 let active=fresh(),queued=null,undo=[],locked=false,scenes=[null,null,null,null],serial=0,last=null
 const seen=new Map()
 function commit(p,b,back=false){
  if(back)undo.pop()
  else {undo.push(active);if(undo.length>48)undo.shift()}
  active=p;queued=null;last=b;serial++
 }
 function command(v,b,running){
  if(v.requestId){check(typeof v.requestId==='string'&&v.requestId.length<=128);if(seen.has(v.requestId)){check(seen.get(v.requestId)===JSON.stringify(v),'Request ID conflict');return 'Already received'}}
  check(!locked||['lock','recall','cancel'].includes(v.op),'Perform lock is on')
  const grid=v.grid??(running?1:0)
  check([0,1,4].includes(grid))
  if(v.op==='cancel'){queued=null;serial++}
  else if(v.op==='lock'){check(typeof v.value==='boolean');locked=v.value;serial++}
  else if(v.op==='store'){check(int(v.slot,0,3));scenes[v.slot]=active;serial++}
  else{
   check(!queued,'Cancel or wait for the queued patch')
   if(v.op==='batch')check(Array.isArray(v.operations)&&v.operations.length>=1&&v.operations.length<=32,'Expected 1–32 edits')
   if(v.op==='recall')check(int(v.slot,0,3)&&scenes[v.slot],'Empty scene')
   let next=v.op==='batch'?v.operations.reduce(change,active):v.op==='undo'?undo.at(-1):v.op==='recall'?scenes[v.slot]:v.op==='load'?validate(structuredClone(v.value)):change(active,v)
   check(next,'Nothing to undo')
   if(grid&&running){queued={next,at:(Math.floor(b/grid)+1)*grid,back:v.op==='undo'};serial++}
   else commit(next,b,v.op==='undo')
  }
  if(v.requestId){seen.set(v.requestId,JSON.stringify(v));if(seen.size>256)seen.delete(seen.keys().next().value)}
  return queued?'Queued beat '+queued.at:'Applied'
 }
 return {command,restore(data){queued=null;undo=[];seen.clear();active=data.active;scenes=data.scenes;serial++},get active(){return active},get locked(){return locked},get serial(){return serial},
  tick(b){if(!queued||b<queued.at)return false;commit(queued.next,b,queued.back);return true},
  stop(){queued=null;serial++},
  read:()=>({active,queued,locked,scenes,serial,last,canUndo:!!undo.length})}
}
