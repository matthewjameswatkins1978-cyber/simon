// A continuous map from audio time to the desk's 120-reference timeline.
// Correct phase over two beats, then free-run at the measured rate.
export function followClock(send){
 const room=roomFollower()
 let mode='auto',manual=120,bpm=120,at=0,pos=0,delta=0,span=1,running=false
 let estimate=120,accepted=-Infinity,hits=[],taps=[],last=-Infinity,locked=false,confidence=0
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
 const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]
 function time(t){
   if(!running||t<at)return t<at&&running?pos:t
   return pos+(t-at)*bpm/120+delta*Math.min(1,(t-at)/span)
 }
 function steer(t,next,error=0){
   t=Math.max(t,at)
   pos=time(t);at=t;bpm=next
   span=120/bpm;delta=clamp(error,-.42,.42)/2
   if(running)send({at,pos,bpm,delta,span})
 }
 function start(t){
   room.reset();running=true;hits=[];last=-Infinity;locked=false;confidence=0
   at=t;pos=0;delta=0;bpm=manual
   steer(t,bpm)
 }
 function stop(){running=false;locked=false;hits=[];last=-Infinity;confidence=0;taps=[];bpm=manual}
 function sync(t,next,hit){
   const phase=2*time(t)-(t-hit)*next/60
   steer(t,next,Math.round(phase)-phase)
 }
 function hit(t,stamp){
   if(!running||mode!=='auto'||stamp<0||stamp-last<.19)return
   if(stamp-last>2){hits=[];locked=false;confidence=0}
   last=stamp;hits.push(stamp);if(hits.length>14)hits.shift()
   if(hits.length<5)return
   // Prefer consecutive kicks. Allow missing hits and offbeat subdivisions.
   const gaps=hits.slice(1).map((x,i)=>x-hits[i])
   const recent=gaps.slice(-4),mid=median(recent)
   let period
   if(mid>=.32&&mid<=1&&recent.every(x=>Math.abs(x-mid)<.045))period=(stamp-hits.at(-5))/4
   else{
     let best=0
     for(const gap of gaps)for(const candidate of [gap,gap*2,gap/2]){
       if(candidate<.32||candidate>1)continue
       let score=0
       for(const g of gaps){
         const n=Math.round(g/candidate*2)/2
         if(n>0&&n<=4&&Math.abs(g-n*candidate)<.045)score+=n===1?1:n===.5?.64:.53
       }
       if(score>best){period=candidate;best=score}
     }
     if(!period||best<gaps.length*.56)return
   }
   const aligned=hits.filter(x=>Math.abs((stamp-x)/period-Math.round((stamp-x)/period))<.105)
   if(aligned.length<4)return
   const spanBeats=Math.round((stamp-aligned[0])/period)
   if(spanBeats>=3)period=(stamp-aligned[0])/spanBeats
   const next=60/period
   if(next<59.5||next>=188.5)return
   confidence=aligned.length/hits.length
   if(locked&&Math.abs(next-bpm)<4){
     const phase=time(t)*2-(t-stamp)*bpm/60
     if(Math.abs(phase-Math.round(phase))>.35&&confidence<.75)return
   }
   estimate=locked&&Math.abs(next-estimate)<4?estimate*.72+next*.28:next
   const target=Math.round(estimate)
   accepted=stamp;locked=true;sync(t,target,stamp)
 }
 function micHit(t,stamp){
   if(!running||mode!=='mic'||t-stamp>.22||stamp>t+.01)return
   const target=room.hit(stamp,bpm)
   if(!target)return
   if(target.phase){
    const phase=2*time(t)-(t-stamp)*target.bpm/60
    const error=clamp(Math.round(phase)-phase,-.065,.065)
    syncRoom(t,target.bpm,error)
   }else steer(t,target.bpm)
 }
 function syncRoom(t,next,error){if(next!==bpm||Math.abs(error)>=.018)steer(t,next,Math.abs(error)<.018?0:error)}
 function set(t,value){
   if(value==='mic'){room.reset();mode='mic';return}
   if(value==='auto'){mode='auto';hits=[];locked=false;last=-Infinity;confidence=0;taps=[];return}
   if(!Number.isFinite(value)||value<60||value>188)return
   value=Math.round(value);manual=value;mode='manual';locked=false;confidence=0;last=-Infinity
   if(running)steer(t,value);else bpm=value
 }
 function tap(t,wall){
   if(taps.length&&wall-taps.at(-1)>1.05)taps=[]
   if(taps.length&&wall-taps.at(-1)<.31)return
   taps.push(wall);if(taps.length>7)taps.shift()
   if(taps.length>=2){
     const n=clamp(Math.round(60/median(taps.slice(1).map((v,i)=>v-taps[i]))),60,188)
     set(t,n);if(running)sync(t,n,t)
   }
 }
 function state(t){
   if(mode==='mic')return {mode,bpm,manual,...room.state(t)}
   return {mode,bpm,confidence,manual,status:mode==='manual'?'Manual':!running?'Auto':!locked?'Listening':t-accepted>2?'Hold':'Locked'}
 }
 return {time,start,stop,hit,micHit,hold:room.hold,set,tap,state,active:()=>running}
}
// Independent, conservative tempo estimator for room audio. Times in seconds.
// Only confirmed pulses may steer the transport. Gaps never reset its speed.
export function roomFollower(){
 let hits=[],last=-Infinity,accepted=-Infinity,reference=null,vote=null,count=0,confidence=0,paused=false
 const median=a=>[...a].sort((a,b)=>a-b)[a.length>>1]
 function clear(){hits=[];last=-Infinity;vote=null;count=0;confidence=0}
 function reset(){clear();reference=null;accepted=-Infinity;paused=false}
 function hit(stamp,current){
  if(paused||!Number.isFinite(stamp)||stamp<0||stamp-last<.185)return
  if(stamp-last>1.85)clear()
  hits.push(stamp);last=stamp
  if(hits.length>10)hits.shift()
  if(hits.length<6)return
  const gaps=hits.slice(1).map((t,i)=>t-hits[i])
  const periods=gaps.flatMap(g=>[g,g*2,g/2]).filter(g=>g>=.318&&g<=1.005)
  let best=null
  for(const period of periods){
   let good=0,total=0,refine=[],direct=0
   for(const dt of gaps){
    const n=Math.round(2*dt/period)/2
    const err=Math.abs(dt-period*n)
    if(n<.5||n>3||err>Math.min(.048,period*.095))continue
    good++;if(n===1)direct++
    refine.push(dt/n)
    total+=(n===1?1:.68)*(1-.25*err/.05)
   }
   if(good<5||good<gaps.length*.77)continue
   const nominal=median(refine),aligned=hits.filter(t=>Math.abs((stamp-t)/nominal-Math.round((stamp-t)/nominal))<.115)
   if(aligned.length<4||aligned.length<hits.length*.48)continue
   const span=stamp-aligned[0],beats=Math.round(span/nominal)
   if(beats<3)continue
   const bpm=60*beats/span
   if(bpm<59.5||bpm>188.49)continue
   const prior=reference??current
   const close=Math.abs(Math.log2(bpm/prior))
   const score=total/gaps.length+.2*aligned.length/hits.length+(reference&&close<.055?.55:0)-.04*close
   if(!best||score>best.score)best={score,bpm,quality:good/gaps.length,direct}
  }
  if(!best){vote=null;count=0;confidence=0;return}
  let next=best.bpm
  // Double-time hats and half-time snare patterns need a human cue to change octave.
  if(reference){
   if(Math.abs(next/reference-2)<.09)next/=2
   if(Math.abs(next/reference-.5)<.025)next*=2
  }
  if(next<59.5||next>188.5)return
  if(vote==null||Math.abs(next-vote)>Math.max(2.5,next*.025)){count=1;vote=next}
  else {count++;vote+=.35*(next-vote)}
  const big=reference&&Math.abs(next-reference)>reference*.07
  confidence=best.quality*Math.min(1,count/(big?5:2))
  if(count<(big?5:2))return
  // Avoid chasing an offbeat when a subdivision appears during a break.
  const dt=stamp-accepted
  if(reference&&!big&&dt<1.85&&Math.abs(dt*reference/60-Math.round(dt*reference/60))>.24)return
  const goal=reference==null?vote:reference+(vote-reference)*(big?.58:.28)
  const speed=Math.round(Math.max(60,Math.min(188,Math.max(current-2,Math.min(current+2,goal)))))
  accepted=stamp;reference=goal
  return {bpm:speed,phase:Math.abs(speed-vote)<2.5}
 }
 return {hit,reset,hold(on){clear();paused=on},state(t){
  const age=t-accepted
  return {status:paused?'Held':reference==null?'Listening':age>Math.max(1.6,144/reference)?'Hold':'Locked',
   confidence:paused||age>2&&reference!==null?0:confidence,hold:paused,goal:reference}
 }}
}
