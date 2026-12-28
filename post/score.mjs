// Performance material belongs to the host, independent of the operator iframe.
// All time is supplied by Connect. Files contain data only, never operator commands.
import {automation} from './colour.mjs'
const labels={mix:'A/B mix',beatPush:'Beat push',tapeLevel:'Tape mix',liveMotion:'Ink motion',liveMorph:'Ink morph',...Object.fromEntries(Object.entries(automation).map(([k,v])=>[k,v[1]]))}
const targets=Object.keys(labels)
const routing=k=>k==='macro'||k==='scene'||k==='cue'
const slotOK=n=>Number.isInteger(n)&&n>=0&&n<4
const finite=Number.isFinite,unit=x=>finite(x)&&x>=0&&x<=1
const clamp=x=>Math.min(1,Math.max(0,x))
const beats=[1,2,4,8,16,32]
const validSlot=n=>Number.isInteger(n)&&n>=1&&n<=4
const route=x=>x==='off'||targets.includes(x)
const validShape=v=>validSlot(v.slot)&&route(v.x)&&route(v.y)&&v.x!==v.y&&beats.includes(v.beats)&&typeof v.reverse==='boolean'&&typeof v.flip==='boolean'
export const validCue=v=>!!v&&Number.isInteger(v.bank)&&v.bank>=0&&v.bank<8&&
 Number.isInteger(v.transpose)&&Math.abs(v.transpose)<=12&&slotOK(v.slot)&&
 Number.isInteger(v.travel)&&v.travel>=0&&v.travel<=4&&[1,2,4,8].includes(v.every)&&
 Object.keys(v).every(k=>['bank','transpose','slot','travel','every'].includes(k))
export const performanceSpec={scoreCue:'Live bank 0..7, transpose -12..12 semitones, slot Seq A..D 0..3, travel 0..4, every 1,2,4,8 for Film A hits',scoreRouting:'Scene slots and macro changes are recorded at application time and refer to the current scene bank.',targets,gestureSlots:[1,2,3,4],gestureShape:{slot:'1..4',x:'target or off',y:'distinct target or off',beats,reverse:'boolean',flip:'boolean'},gesturePlay:'slot 1..4, next beat, loop',scoreHarvest:'copy selected section into empty slot 1..4 using its routed axes',scoreLoop:'boolean, set while idle',scorePlay:'selected section, next beat',scoreSection:'0 for all or 1-based marker',performanceStop:'stop movements and recording',tapeLaunch:'occupied slot 1..8',tapeLevel:'0..1'}
export const performanceChecks={cue:validCue,gesture:validSlot,shape:v=>!!v&&validShape(v),section:v=>Number.isInteger(v)&&v>=0&&v<=64,tapeNumber:v=>Number.isInteger(v)&&v>=1&&v<=8}
const empty=i=>({slot:i+1,x:'mix',y:'beatPush',beats:4,reverse:false,flip:false,points:[]})
function check(ok){if(!ok)throw Error('Invalid performance file')}
export function validate(data){
 check(data?.format==='POST-SCORE-1'&&Array.isArray(data.paths)&&data.paths.length===4)
 data.paths.forEach((g,i)=>{
   check(g&&validShape(g)&&g.slot===i+1&&Array.isArray(g.points)&&g.points.length<=4096)
   let prev=-1
   for(const p of g.points){
     check(Array.isArray(p)&&p.length===4&&finite(p[0])&&p[0]>=prev&&p[0]>=0&&p[0]<=4096&&unit(p[1])&&unit(p[2])&&finite(p[3])&&p[3]>=0)
     prev=p[0]
   }
 })
 const s=data.score
 if(s===null)return
 check(s&&finite(s.bpm)&&s.bpm>0&&s.bpm<=1000&&finite(s.length)&&s.length>0&&s.length<=4096&&Array.isArray(s.events)&&s.events.length<=120000&&Array.isArray(s.marks)&&s.marks.length<=64)
 let last=-1
 for(const e of s.events){
   check(e&&finite(e.b)&&e.b>=0&&e.b>=last&&e.b<s.length&&finite(e.ms)&&e.ms>=0)
   if(e.key==='pad')check(Number.isInteger(e.row)&&e.row>=0&&e.row<11&&Number.isInteger(e.note)&&e.note>=-12&&e.note<=24&&typeof e.accent==='boolean')
   else if(e.key==='cue')check(validCue(e.value))
   else if(e.key==='scene')check(slotOK(e.slot)&&[0,1,4,8,16].includes(e.morph))
   else if(e.key==='macro')check(slotOK(e.slot)&&Number.isInteger(e.value)&&e.value>=0&&e.value<=100)
   else check(targets.includes(e.key)&&unit(e.value))
   last=e.b
 }
 last=-1
 for(const m of s.marks){
   check(m&&finite(m.b)&&m.b>last&&m.b>=0&&m.b<s.length&&typeof m.name==='string'&&m.name.length<=40)
   last=m.b
 }
}
function sample(points,t){
 let lo=0,hi=points.length-1
 while(hi-lo>1){const m=(lo+hi)>>1;if(points[m][0]<=t)lo=m;else hi=m}
 const a=points[lo],b=points[hi],f=clamp((t-a[0])/(b[0]-a[0]||1))
 return [a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f]
}
export function performanceDesk(host){
 let paths=Array.from({length:4},(_,i)=>empty(i)),slot=0,score=null,section=0,loop=false
 let doc,record=null,play=null,draw=null,old=null,origin='desk',lastUI=-1
 let device='',learn=false,candidate=null,maps=[],message='Select MIDI or draw a path below'
 const $=id=>doc?.getElementById('sc'+id)
 const say=m=>{message=m;if($('Status'))$('Status').textContent=m}
 const now=()=>host.clock().b
 const armed=()=>host.clock().running&&!host.clock().blocked
 function state(){
   return {input:!!device,learning:learn,mappings:maps.map(({ch,cc,key,min,max,caught})=>({ch,cc,key,min,max,pickedUp:!!caught})),
     values:Object.fromEntries(targets.map(k=>[k,host.value(k)])),paths:paths.map(({points,slot,x,y,beats,reverse,flip})=>({slot,x,y,beats,reverse,flip,samples:points.length})),playing:play?{kind:play.kind,slot:play.g?.slot,start:play.start}:null,
     recording:!!record,captured:record?.events.length??0,events:score?.events.length??0,length:score?.length??0,marks:score?.marks.map(m=>m.b)??[],section,loop}
 }
 function resetPickup(){for(const m of maps){m.caught=false;m.prev=null;m.last=null}}
 function stopPlay(){play=null;resetPickup()}
 function end(){
   if(!record)return
   const take=record;record=null;cached=null
   take.length=Math.min(4096,Math.max(.01,now()-take.start,(take.events.at(-1)?.b||0)+.0001,(take.marks.at(-1)?.b||0)+.0001))
   if(take.events.length){old=score;score=take;section=0;say('Score kept · '+take.events.length+' events')}
   else say('No movements · previous score kept')
   refresh()
 }
 function halt(){
   stopPlay();end();draw=null;learn=false;candidate=null
   refresh()
 }
 function note(key,value){
   if(play&&origin==='desk'&&key!=='pad'&&(play.kind==='score'||[play.g.x,play.g.y].includes(key))){stopPlay();say('Manual takeover');refresh()}
   if(!record||origin==='score')return
   const c=host.clock(),b=Math.max(0,c.b-record.start),ms=performance.now()-record.at
   if(b<(record.events.at(-1)?.b??0)){end();say('Clock moved back · take kept');return}
   if(ms>=1200000||record.events.length>=120000||b>=4096){end();say('Capture limit reached · take kept');return}
   const e={b,ms,frame:c.frame,rev:c.rev,key,origin}
   if(key==='pad')Object.assign(e,{row:value.row,note:value.note,accent:!!value.accent})
   else if(key==='cue')e.value=structuredClone(value)
   else if(key==='scene')Object.assign(e,{slot:value.slot,morph:value.morph??0})
   else if(key==='macro')Object.assign(e,{slot:value.slot,value:value.value})
   else e.value=value
   record.events.push(e)
 }
 function drive(key,v,from){
   if(key==='off')return
   if(!armed()||!finite(host.value(key)))return
   if(from==='midi'&&play){stopPlay();refresh()}
   if(Math.abs(host.value(key)-v)<.0001)return
   origin=from
   try{host.send(key,v)}finally{origin='desk'}
 }
 function range(){
   const m=score?.marks??[]
   return [section?m[section-1].b:0,section&&m[section]?m[section].b:score?.length??0]
 }
 function command(action,v){
   if(action==='performanceStop'){halt();say('Performance controls stopped');return}
   if(action==='scoreLoop'){
     if(play)throw Error('Stop moves before changing loop mode')
     loop=v
   }else if(action==='scoreHarvest'){
     if(!score||record||play||draw)throw Error('Finish a take and stop moves first')
     const g=paths[v-1]
     if(g.points.length)throw Error('Choose an empty path')
     const [a,b]=range(),keys=[g.x,g.y]
     const data=keys.map(k=>unit(score.initial?.[k])?score.initial[k]:.5)
     const points=[]
     for(const e of score.events){
       if(e.b>=b)break
       const i=keys.indexOf(e.key)
       if(i<0)continue
       if(e.b>=a&&!points.length)points.push([0,...data,0])
       data[i]=e.value
       if(e.b>=a){
         const t=e.b-a
         if(points.at(-1)[0]===t)points.pop()
         points.push([t,...data,t*60000/(score.bpm||120)])
       }
     }
     if(!points.length)throw Error('No movement for those axes in this section')
     points.push([b-a,...data,(b-a)*60000/(score.bpm||120)])
     g.points=points.length<=4096?points:Array.from({length:4096},(_,i)=>points[Math.round(i*(points.length-1)/4095)])
     g.beats=beats.reduce((x,y)=>Math.abs(x-b+a)<Math.abs(y-b+a)?x:y)
     slot=v-1
     say('Section copied to path '+v+' · original score kept')
   }else if(action==='gestureShape'){
     if(draw||play)throw Error('Finish drawing or stop automation first')
     slot=v.slot-1
     const {x,y,beats,reverse,flip}=v
     paths[slot]={...paths[slot],x,y,beats,reverse,flip}
   }else if(action==='scoreSection'){
     if(play||record||!score||v>score.marks.length)throw Error('Choose a recorded section while idle')
     section=v
   }else{
     if(!armed()||draw||learn)throw Error('Start the desk and clear cues, safety or Learn first')
     const start=Math.ceil(now()+.08)
     if(action==='gesturePlay'){
       if(!paths[v-1].points.length)throw Error('Draw into this slot first')
       if(![paths[v-1].x,paths[v-1].y].some(k=>k!=='off'&&finite(host.value(k))))throw Error('No available destination for this path')
       slot=v-1
       play={kind:'gesture',g:paths[slot],start}
     }else{
       if(!score||record)throw Error('Finish a score first')
       const [a,b]=range()
       const initial={},used=new Set()
       let first=0,pads=false
       for(const e of score.events){
         if(e.b>=b)break
         if(e.b<a){first++;if(e.key!=='pad'&&!routing(e.key))initial[e.key]=e.value}
         else if(e.key==='pad'||routing(e.key))pads=true
         else used.add(e.key)
       }
       if(!pads&&![...used].some(k=>finite(host.value(k))))throw Error('No playable events in this section')
       for(const k of targets){
         if(!used.has(k))delete initial[k]
         else if(!unit(initial[k])&&unit(score.initial?.[k]))initial[k]=score.initial[k]
       }
       play={kind:'score',start,a,b,index:-1,first,initial}
     }
     resetPickup();say('Queued on beat '+(start+1))
   }
   refresh()
 }
 function tick(){
   const c=host.clock()
   if(record&&performance.now()-record.at>=1200000){end();say('20 minute limit · take kept')}
   if(play&&(!c.running||c.blocked)){stopPlay();say('Automation released');refresh()}
   const p=play
   let pos=null
   if(p&&c.b>=p.start){
     let t=c.b-p.start
     if(p.kind==='gesture'){
       const g=p.g
       pos=(t/g.beats)%1
       if(g.reverse)pos=1-pos
       const [x,y]=sample(g.points,pos*g.points.at(-1)[0])
       drive(g.x,g.flip?1-x:x,'gesture');drive(g.y,y,'gesture')
     }else{
       const span=p.b-p.a
       if(loop&&t>=span){p.start+=Math.floor(t/span)*span;p.index=-1;t=c.b-p.start}
       const time=Math.min(p.b,p.a+t),last={}
       if(p.index<0){
         p.index=p.first
         Object.assign(last,p.initial)
       }
       let hits=0
       const switches=[]
       const moves=new Map()
       while(p.index<score.events.length){
         const e=score.events[p.index]
         if(e.b>time||e.b>=p.b)break
         p.index++
         if(e.key==='pad'){
           if(time-e.b<=.25&&hits++<16)host.send('grooveHit',{row:e.row,note:e.note,accent:e.accent,write:false})
           else say('Late pad skipped')
         }else if(e.key==='scene'||e.key==='cue'){
           if(e.key==='scene')moves.clear()
           const index=switches.findIndex(v=>v.key===e.key)
           if(index>=0)switches.splice(index,1)
           switches.push(e)
         }
         else if(e.key==='macro')moves.set(e.slot,e)
         else last[e.key]=e.value
       }
       if(switches.length||moves.size){
         origin='score'
         try{
          for(const event of switches){
           if(event.key==='cue')host.send('scoreCue',event.value)
           else host.send('patch',{op:'recall',slot:event.slot,morph:event.morph,grid:0})
          }
          for(const e of moves.values())host.send('patch',{op:'macro',slot:e.slot,value:e.value,gesture:-1000-e.slot,grid:0})
         }finally{origin='desk'}
       }
       for(const [k,v] of Object.entries(last))drive(k,v,'score')
       pos=clamp(t/span)
       if(t>=span&&!loop){stopPlay();say('Score complete');refresh()}
     }
   }
   const stamp=Math.floor(c.b*24)
   if(doc&&lastUI!==stamp){
     lastUI=stamp
     if(play||record)status()
     if($('Desk')?.open&&(p||record||draw))paint(pos)
   }
 }

 function input(id){
   if(!id)stopPlay()
   device=id||'';learn=false;candidate=null;resetPickup()
   if(doc)refresh()
 }
 function midi(status,cc,data){
   if(!device||!doc||!Number.isInteger(cc)||cc<0||cc>127||!Number.isInteger(data)||data<0||data>127)return
   const type=status&240,ch=(status&15)+1
   if(type!==176&&type!==224||type===176&&cc>=120)return
   const value=type===224?(cc+data*128)/16383:data/127
   if(type===224)cc=128
   if(learn){
     if(!candidate){candidate={ch,cc};refresh()}
     if(candidate.ch===ch&&candidate.cc===cc)say(control(candidate)+' · '+Math.round(value*100)+'% · choose target and confirm')
     return
   }
   for(const m of maps){
     if(m.id!==device||m.ch!==ch||m.cc!==cc)continue
     const actual=host.value(m.key),v=m.min+value*(m.max-m.min)
     if(!armed()||!finite(actual)){m.caught=false;m.prev=null;say('Start playback and check target availability');continue}
     if(m.caught&&Math.abs(actual-m.last)>.025){m.caught=false;m.prev=null}
     const crosses=m.prev!=null&&(actual-v)*(actual-m.prev)<=0
     m.prev=v
     if(!m.caught&&Math.abs(v-actual)>.015&&!crosses){
       say(labels[m.key]+' · pickup '+Math.round(actual*100)+'% · input '+Math.round(v*100)+'%')
       continue
     }
     m.caught=true;m.last=v
     drive(m.key,clamp(v),'midi')
     say(control(m)+' → '+labels[m.key]+' '+Math.round(v*100)+'%')
   }
 }
 const control=m=>'Ch '+m.ch+' · '+(m.cc===128?'Bend':'CC '+m.cc)
 function status(){
   if(!$('State'))return
   $('State').textContent=(record?'● REC '+record.events.length+' · ':'')+(play?(now()<play.start?'Queued':play.kind==='score'?'Score ▶':'Path '+play.g.slot+' ↻'):record?'':(score?.events.length||0)+' events')
 }
 function refresh(){
   if(!$('Desk'))return
   status()
   const g=paths[slot]
   $('Learn').disabled=!device
   $('Learn').textContent=learn?'Cancel':'Learn'
   $('Confirm').disabled=!candidate
   $('Links').replaceChildren()
   maps.forEach((m,i)=>$('Links').add(new Option((m.id===device?'':'Offline · ')+control(m)+' → '+labels[m.key]+' '+Math.round(m.min*100)+'–'+Math.round(m.max*100)+'%',i)))
   $('Remove').disabled=!maps.length
   $('Slot').value=slot
   $('X').value=g.x;$('Y').value=g.y;$('Length').value=g.beats
   $('Reverse').checked=g.reverse;$('Flip').checked=g.flip
   for(const id of ['Slot','X','Y','Length','Reverse','Flip'])$(id).disabled=!!play||!!draw
   $('Launch').disabled=!g.points.length||!!draw
   $('Rec').textContent=record?'■ Finish':'● Record'
   $('Rec').setAttribute('aria-pressed',!!record)
   $('Mark').disabled=!record||record.marks.length>=64
   $('Harvest').disabled=!score||!!record||!!play||!!draw||!!g.points.length
   $('Play').disabled=!score||!!record
   $('Undo').disabled=!old||!!record||!!play
   $('Section').replaceChildren(new Option('Whole score','0'))
   score?.marks.forEach((m,i)=>$('Section').add(new Option(m.name+' · '+m.b.toFixed(1),i+1)))
   $('Section').value=section;$('Section').disabled=!!play||!!record
   $('Loop').checked=loop
   $('Loop').disabled=!!play
   $('Save').disabled=$('Open').disabled=!!record||!!draw||!!play
   $('Status').textContent=message
   paint()
 }
 function paint(pos){
   if(!$('Desk')?.open)return
   const canvas=$('XY'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height
   ctx.fillStyle='#101621';ctx.fillRect(0,0,w,h)
   ctx.fillStyle='#253447'
   for(let i=1;i<8;i++)ctx.fillRect(w*i/8,0,2,h)
   for(let i=1;i<4;i++)ctx.fillRect(0,h*i/4,w,2)
   const g=paths[slot],pts=draw?.points||g.points
   if(!pts.length){
     ctx.fillStyle='#b1c9dc';ctx.font='22px system-ui';ctx.fillText('Draw a path here · private until Play',24,h/2)
   }else{
     for(const flip of !draw&&g.flip?[false,true]:[false]){
       ctx.beginPath()
       for(const [,x,y] of pts)ctx.lineTo((flip?1-x:x)*w,(1-y)*h)
       ctx.strokeStyle=!draw&&g.flip&&!flip?'#52627c':'#74edcf';ctx.lineWidth=4;ctx.stroke()
     }
     const [x,y]=sample(pts,(play?.kind==='gesture'&&pos!=null?pos:1)*pts.at(-1)[0])
     ctx.beginPath();ctx.arc((!draw&&g.flip?1-x:x)*w,(1-y)*h,9,0,Math.PI*2);ctx.fillStyle='#ffad72';ctx.fill()
   }
   const s=record||score,strip=$('Strip'),c=strip.getContext('2d')
   c.fillStyle='#101621';c.fillRect(0,0,w,60)
   if(!s)return
   const length=record?Math.max(1,2**Math.ceil(Math.log2(Math.max(1,now()-record.start)))):s.length
   if(cached!==s||cachedLength!==length||binned!==s.events.length){
     const reuse=cached===s&&cachedLength===length
     const bins=reuse?density:new Uint8Array(w*(targets.length+1))
     for(let i=reuse?binned:0;i<s.events.length;i++){
       const e=s.events[i]
       bins[Math.min(w-1,Math.floor(e.b*w/length))+w*(e.key==='pad'||routing(e.key)?targets.length:targets.indexOf(e.key))]=1
     }
     cached=s;cachedLength=length;density=bins;binned=s.events.length
   }
   c.fillStyle='#7ddecd'
   const row=60/(targets.length+1)
  for(let k=0;k<density.length;k++)if(density[k]){
   c.fillStyle=k>=5*w?'#b6a1ff':'#7ddecd'
   c.fillRect(k%w,Math.floor(k/w)*row,2,row-1)
  }
   c.fillStyle='#ffae72'
   for(const m of s.marks)c.fillRect(m.b*w/length,0,3,60)
   if(play?.kind==='score'&&pos!=null){c.fillStyle='white';c.fillRect((play.a+pos*(play.b-play.a))*w/length,0,4,60)}
 }
 // Keep at most one label per visible region even on a long recorded take.
 let summary
 function timeline(canvas,beat){
  const take=record||score,w=canvas.width,h=canvas.height,c=canvas.getContext('2d')
  const cursor=record?beat-record.start:play?.kind==='score'?play.a+beat-play.start:null
  const length=record?Math.max(8,2**Math.ceil(Math.log2(Math.max(.01,cursor)))):score?.length||8
  const left=84,span=w-left-8,scale=span/length
  if(summary?.take!==take||summary?.length!==length||summary.width!==w){
   summary={take,length,width:w,used:0,tracks:Array.from({length:4},()=>new Map())}
  }
  const {tracks}=summary
  if(take)while(summary.used<take.events.length){
   const e=take.events[summary.used++]
   const lane=e.key==='cue'?0:e.key==='scene'?1:e.key==='pad'?2:3
   const bin=Math.floor(e.b*scale/(lane===0?58:lane===1?30:3))
   tracks[lane].set(bin,e)
  }
  c.fillStyle='#0a1119';c.fillRect(0,0,w,h)
  const x=b=>Math.round(left+scale*b)
  c.font='bold 13px monospace'
  if(section&&!record){
   const [a,b]=range();c.fillStyle='#203b45';c.fillRect(x(a),0,x(b)-x(a),h)
  }
  const step=Math.max(1,2**Math.ceil(Math.log2(length/24)))
  for(let i=0;i<length;i+=step){
   c.fillStyle=i%4===0?'#344553':'#1c2835';c.fillRect(x(i),0,1,h)
  }
  tracks.forEach((events,i)=>{
   const y=5+i*21
   c.fillStyle=['#92f1cd','#c4aeff','#ffc27e','#79c4ff'][i]
   c.fillText(['PATTERN','SCENE','PADS','MOVES'][i],7,y+12)
   for(const e of events.values()){
    const at=x(e.b)
    c.fillRect(at,y,i<2?3:2,15)
    if(i<2){
     const label=i?'S'+(e.slot+1):'ABCDEFGH'[e.value.bank]+' '+(e.value.transpose>=0?'+':'')+e.value.transpose
     c.fillText(label,Math.min(w-48,at+6),y+13)
    }
   }
  })
  c.fillStyle='#f8dfa3'
  for(const m of take?.marks??[])c.fillRect(x(m.b),0,2,h)
  if(cursor!==null&&cursor>=0){
   c.fillStyle=record?'#ff8779':'#fff';c.fillRect(x(cursor),0,3,h)
  }
 }
 let cached,density,cachedLength,binned=0
 function bind(owner){
   doc=owner
   const root=$('Desk')
   root.innerHTML=`<summary>PERFORM · MIDI / GESTURE / SCORE <b id="scState"></b></summary>
   <div id="scPort"></div>
   <div><select id="scTarget" aria-label="MIDI destination"></select><button id="scLearn">Learn</button><input id="scMin" type="number" aria-label="Range start percent" min="0" max="100" value="0"> → <input id="scMax" type="number" aria-label="Range end percent" min="0" max="100" value="100"><button id="scConfirm">Confirm</button></div>
   <div><select id="scLinks" aria-label="MIDI assignments"></select><button id="scRemove">Unmap</button><button id="scMapSave">Save map</button><button id="scMapOpen">Load map</button><input hidden type="file" id="scMapFile" accept=".postmap"></div>
   <div><select id="scSlot" aria-label="Gesture slot"></select>X<select id="scX" aria-label="Horizontal destination"></select> Y<select id="scY" aria-label="Vertical destination"></select></div>
   <canvas id="scXY" width="720" height="180"></canvas>
   <div><select id="scLength" aria-label="Loop beats"></select><label><input id="scReverse" type="checkbox">Reverse</label><label><input id="scFlip" type="checkbox">Flip X</label><button id="scLaunch">Play path</button></div>
   <div><b>THE SCORE</b><button id="scRec">● Record</button><button id="scMark">Marker</button><button id="scUndo">Swap take</button></div>
   <canvas id="scStrip" width="720" height="60" title="Mix · push · tape · motion · morph · pads"></canvas>
   <div><select id="scSection" aria-label="Score range"></select><label><input type="checkbox" id="scLoop">Loop</label><button id="scPlay">Play score</button><button id="scStop">■ Stop moves</button></div>
   <div><button id="scHarvest" title="Copy the selected section into an empty path using its X and Y controls">To path</button><button id="scSave">Save score + paths</button><button id="scOpen">Replace…</button><input id="scFile" type="file" accept=".postscore" hidden></div>
   <output id="scStatus" role="status"></output>`
   const row=owner.getElementById('gbMidi').parentElement,home=row.parentElement
   root.ontoggle=()=>{if(doc!==owner)return
     if(root.open){$('Port').append(row);refresh()}
     else{home.append(row);learn=false;candidate=null;draw=null;refresh()}
   }
   for(const id of ['Target','X','Y']){
     if(id!=='Target')$(id).add(new Option('Off','off'))
     targets.forEach(k=>$(id).add(new Option(labels[k],k)))
   }
   paths.forEach((g,i)=>$('Slot').add(new Option('Path '+(i+1),i)))
   beats.forEach(n=>$('Length').add(new Option(n+' beat'+(n===1?'':'s'),n)))
   $('Learn').onclick=()=>{
     learn=!learn;candidate=null
     if(learn)stopPlay()
     say(learn?'Move a knob, wheel or slider':'Learn cancelled');refresh()
   }
   $('Confirm').onclick=()=>{
     if(!candidate||!device)return
     const min=$('Min').valueAsNumber/100,max=$('Max').valueAsNumber/100,key=$('Target').value
     if(!unit(min)||!unit(max)||min===max)return say('Choose two different limits from 0 to 100')
     maps=maps.filter(m=>m.key!==key)
     maps.push({...candidate,id:device,min,max,key})
     candidate=null;learn=false;refresh();say('Mapped · cross the live value for pickup')
   }
   $('Remove').onclick=()=>{maps.splice(+$('Links').value,1);refresh()}
   $('Slot').onchange=e=>{slot=+e.target.value;refresh()}
   for(const id of ['X','Y','Length','Reverse','Flip'])$(id).onchange=()=>{
     const x=$('X').value,y=$('Y').value
     if(x===y){say('Choose different axes');refresh();return}
     host.run('gestureShape',{slot:slot+1,x,y,beats:+$('Length').value,reverse:$('Reverse').checked,flip:$('Flip').checked});refresh()
   }

   const xy=$('XY')
   function point(e){
     if(!draw||draw.id!==e.pointerId||draw.points.length>=4096)return
     const box=xy.getBoundingClientRect(),ms=performance.now()-draw.at
     const t=draw.running?Math.max(0,now()-draw.b):ms/1000*draw.bpm/60
     draw.points.push([Math.max(draw.points.at(-1)?.[0]||0,Math.min(3600,t)),clamp((e.clientX-box.left)/box.width),clamp(1-(e.clientY-box.top)/box.height),ms])
     paint()
   }
   xy.onpointerdown=e=>{
     if(draw||play||e.button!==0)return
     const c=host.clock()
     xy.setPointerCapture(e.pointerId)
     draw={id:e.pointerId,at:performance.now(),b:c.b,bpm:c.bpm,running:c.running,points:[]}
     point(e);refresh()
   }
   xy.onpointermove=point
   xy.onpointerup=e=>{
     if(draw?.id!==e.pointerId)return
     point(e)
     if(draw.points.length>1){
       paths[slot]={...paths[slot],points:draw.points}
       say('Path '+(slot+1)+' · '+draw.points.length+' points · private')
     }
     draw=null;refresh()
   }
   xy.onpointercancel=xy.onlostpointercapture=e=>{if(draw?.id===e.pointerId){draw=null;refresh()}}
   $('Launch').onclick=()=>host.run('gesturePlay',slot+1)
   $('Play').onclick=()=>host.run('scorePlay')
   $('Stop').onclick=()=>host.run('performanceStop')
   $('Section').onchange=e=>host.run('scoreSection',+e.target.value)
   $('Loop').onchange=e=>host.run('scoreLoop',e.target.checked)
   $('Harvest').onclick=()=>host.run('scoreHarvest',slot+1)
   $('Rec').onclick=()=>{
     if(record)return end()
     if(!armed()||play?.kind==='score')return say('Start the desk, release safety and stop Score replay first')
     const c=host.clock()
     record={start:c.b,at:performance.now(),bpm:c.bpm,sampleRate:48000,events:[],marks:[],initial:{},scope:'live controls, pattern cues, routing scenes, macros and pads'}
     for(const k of targets){const v=host.value(k);if(unit(v))record.initial[k]=v}
     say('Recording mix, push, tape level, Ink, routing scenes, macros and pad hits')
     refresh()
   }
   $('Mark').onclick=()=>{
     if(!record)return
     const b=now()-record.start
     if(record.marks.length>=64||b<0||b>=4096||b<=record.marks.at(-1)?.b)return
     record.marks.push({name:'Section '+(record.marks.length+1),b});refresh()
   }
   $('Undo').onclick=()=>{if(old){[old,score]=[score,old];section=0;refresh()}}
   function save(ext,data){
     const a=doc.createElement('a')
     a.download='POST-'+Date.now()+'.'+ext
     a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
     a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   }
   $('Save').onclick=()=>save('postscore',{format:'POST-SCORE-1',paths,score})
   $('MapSave').onclick=()=>save('postmap',{format:'POST-MAP-1',maps:maps.map(({key,ch,cc,min,max})=>({key,ch,cc,min,max}))})
   $('Open').onclick=()=>$('File').click()
   $('MapOpen').onclick=()=>$('MapFile').click()
   for(const id of ['MapFile','File'])$(id).onchange=async e=>{
     const f=e.target.files[0];e.target.value=''
     if(!f)return
     const source=device
     try{
       check(f.size<=(id==='File'?32*1024*1024:8192))
       const data=JSON.parse(await f.text())
       check(doc===owner&&!play&&!draw&&!record)
       if(id==='File'){
         validate(data)
         old=score;score=data.score;paths=data.paths;slot=section=0;loop=false
         say('Score and paths loaded · playback idle')
       }else{
         check(device&&device===source&&data.format==='POST-MAP-1'&&Array.isArray(data.maps)&&data.maps.length<=targets.length)
         const keys=new Set()
         const next=data.maps.map(({ch,cc,key,min,max})=>{
           check(Number.isInteger(ch)&&ch>=1&&ch<=16&&Number.isInteger(cc)&&((cc>=0&&cc<120)||cc===128)&&unit(min)&&unit(max)&&min!==max&&targets.includes(key)&&!keys.has(key))
           keys.add(key);return {ch,cc,key,min,max,id:device}
         })
         maps=next;learn=false;candidate=null;say('Map loaded for selected input · pickup required')
       }
       refresh()
     }catch{say('Load refused · check file, input and idle controls')}
   }
   refresh()
 }
 function axes(b){
   return paths.flatMap(g=>{
    if(!g.points.length)return [0,0]
    const pos=(b/g.beats)%1
    const [x,y]=sample(g.points,(g.reverse?1-pos:pos)*g.points.at(-1)[0])
    return [g.flip?1-x:x,y]
   })
 }
 return {exportData:()=>({format:'POST-SCORE-1',paths,score}),restoreData(data){
   halt();score=data.score;paths=data.paths;slot=section=0;loop=false;old=null
   if(doc)refresh()
 },timeline,axes,hasInput:()=>!!device,bind,input,midi,state,tick,command,note,halt,say,detach(){halt();doc=null;input('')}}
}
