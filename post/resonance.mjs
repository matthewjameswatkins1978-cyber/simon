import {initial,validResonance,validValue} from './resonance-data.mjs'
import {cycle,sequence,strength} from './patch.mjs'
export function planFor(p,q,s){
 const note=(k,velocity)=>({key:Math.min(96,Math.max(24,k+12*s.octave)),velocity})
 const plan={velocityLoop:cycle(q.lanes[0]),gateLoop:cycle(q.lanes[1]),swing:p.swing/100,levels:[],notes:[],arp:s.arp,gate:s.gate}
 if(s.src<0||q.mute.includes(s.src))return plan
 if(s.src===9){
  plan.notes=p.keys.steps.map(c=>c.notes.map(n=>note(n.key,n.velocity)))
  plan.levels=plan.notes.map(ns=>ns.length?1:0)
  plan.gates=p.keys.steps.map(c=>c.gate)
 }else{
  const r=sequence(p,q,s.src)
  plan.levels=Array.from({length:r.length*(r.chance===100?1:4)},(_,k)=>strength(r,s.src,k))
  const bass=p.rows[3]
  plan.notes=bass.notes.slice(0,q.pitch||bass.length).map(n=>[note(57+n+p.transpose,100)])
  if(s.arp)plan.notes=p.keys.steps.map((_,i)=>{
    for(let k=0;k<16;k++){
     const chord=p.keys.steps[(i-k+16)%16]
     if(chord.notes.length)return chord.notes.map(n=>note(n.key,n.velocity))
    }
    return [57,60,64].map(k=>note(k,100))
  })
 }
 return plan
}
export function resonance(audio,bus,g,patch){
 let cfg=initial(),node=null,lastMap=null,last='',a='',info={voices:0,peak:0},error='',revision=0
 const gain=audio.createGain()
 gain.gain.value=0;gain.connect(bus)
 function send(message){node?.port.postMessage(message)}
 function clear(){
  if(node){node.port.onmessage=null;node.onprocessorerror=null;node.disconnect();node.port.close();node=null}
  gain.gain.cancelScheduledValues(audio.currentTime);gain.gain.value=0
  info={voices:0,peak:0};last=''
 }
 function sync(force=false){
  if(!node||!lastMap||!cfg.enabled)return
  const state=g.state(),id=state.revision+'-'+patch.serial
  if(!force&&last===id)return
  last=id
  const plan=planFor(state.live,patch.active,cfg),tag=JSON.stringify(plan)
  if(force||tag!==a){send({plan});a=tag}
 }
 function configure(manual=false){
  if(!lastMap&&!manual||!cfg.enabled){clear();return}
  if(!node){
   node=new AudioWorkletNode(audio,'post-resonator',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]})
   node.port.onmessage=({data})=>{
    if(data.error){error=data.error;revision++}
    else info={...info,...data}
   }
   node.onprocessorerror=()=>{error='Resonator processor stopped';clear();revision++}
   node.connect(gain);if(lastMap)send({map:lastMap})
  }
  const pcm=cfg.sample?g.soundshelf[cfg.sample-1]?.pcm:null
  send({patch:cfg.patch,controls:cfg.controls,...(cfg.patch==='sampled'&&pcm?{pcm,root:cfg.root}:{})})
  sync(true)
  gain.gain.setTargetAtTime(cfg.level/100,audio.currentTime,.008)
 }
 function command(v){
  if(v.op==='panic'){send({panic:true});return}
  if(v.op==='note'){
   if(!Number.isInteger(v.key)||v.key<24||v.key>96||!Number.isInteger(v.velocity)||v.velocity<0||v.velocity>127)throw Error('Invalid note')
   if(!node)throw Error('Start and enable Resonator')
   send({key:v.key,velocity:v.velocity});return
  }
  if(v.op==='control'){
   if(!validValue(v.path,v.value))throw Error('Invalid control')
   cfg.controls[v.path]=v.value;send({controls:{[v.path]:v.value}})
  }else if(v.op==='set'){
   if(!v.values||Object.keys(v.values).some(k=>!Object.hasOwn(cfg,k)))throw Error('Unknown setting')
   const next=structuredClone({...cfg,...v.values})
   if(!validResonance(next)||next.sample>g.soundshelf.length)throw Error('Check Resonator settings and sample slot')
   const prev=cfg
   cfg=next
   try{
    if(!cfg.enabled)clear()
    else if(node&&Object.keys(v.values).every(k=>k==='level'))gain.gain.setTargetAtTime(cfg.level/100,audio.currentTime,.01)
    else{
     if(prev.sample&&!cfg.sample||v.values.controls)clear()
     configure()
    }
   }catch(e){cfg=prev;throw e}
  }else throw Error('Unknown instrument command')
  error='';revision++
 }
 return {sendSource:gain,command,sync,read:()=>({cfg,info,error,revision,active:!!node}),
  restore(data){clear();cfg=data||initial();revision++},
  tempo(map){
   lastMap=map
   if(node){send({map});sync()}
   else if(cfg.enabled&&!error)try{configure()}catch(e){error=e.message;revision++}
  },
  stop(){lastMap=null;clear()},
  audition(key,velocity){
   if(velocity&&cfg.enabled&&!node)configure(true)
   if(!node||!cfg.enabled)return false
   if(key==null)send({panic:true})
   else send({key,velocity})
   return true
  }}
}

