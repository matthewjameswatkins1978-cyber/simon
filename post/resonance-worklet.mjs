// POST host adapter for Sol's Resonator. Same clock and context as GrooveReader.
import {createRealtimeEngine} from '../src/host/baby-sound-realtime-engine.ts'
import {makeLiveEnvelope,LiveEnvelopeSequencer,validateLiveEnvelope} from '../src/baby/connect/live/live-envelope.ts'
class Resonator extends AudioWorkletProcessor{
 constructor(){
  super()
  this.engine=createRealtimeEngine({sampleRate,maxVoices:12,masterGain:.3,patchId:'analog_synth',latePolicy:'applyAtBlockStart',
   effects:{post:[{type:'chorus',mix:.12},{type:'delay',mix:.08},{type:'reverb',mix:.16}],master:[{type:'dynamics',mix:1}]},
   granular:{bufferSeconds:4,maxGrains:24,mix:.65,seed:100}})
  this.seq=new LiveEnvelopeSequencer()
  this.last=-1;this.block=0;this.peak=0;this.keys=new Int32Array(128);this.keys.fill(-1)
  this.port.onmessage=({data:d})=>{
   try{
    if(d.map)this.map=d.map
    if(d.panic){this.engine.panic();this.keys.fill(-1)}
    if(d.plan){this.plan=d.plan;this.release(-1,currentFrame)}
    if(d.patch)this.engine.applyPatch(d.patch)
    if(d.pcm){this.engine.loadSampleAsset('post-slot',d.pcm,48000,d.root);this.engine.setControl('instrument.sampleAsset','post-slot')}
    if(d.controls)for(const [key,val] of Object.entries(d.controls))this.engine.setControl(key,val)
    if(d.key!=null)this.event(15,d.key,d.velocity,currentFrame)
   }catch(e){this.port.postMessage({error:e.message})}
  }
  this.port.postMessage({ready:true,controls:this.engine.listControls().length})
 }
 event(channel,key,value,onsetSample){
  const ev=makeLiveEnvelope({kind:value?'noteOn':'noteOff',channel,key,value,onsetSample,sourceId:'post-resonator'},this.seq.next())
  if(validateLiveEnvelope(ev)!==null||!this.engine.enqueueEvent(ev).accepted){this.engine.panic();this.keys.fill(-1)}
 }
 release(step,at){
  for(let k=0;k<128;k++)if(this.keys[k]>=0&&(step<0||step>=this.keys[k])){
   this.event(1,k,0,at);this.keys[k]=-1
  }
 }
 schedule(step,frame){
  this.release(step,frame)
  const p=this.plan
  if(!p.levels.length)return
  const level=p.levels[step%p.levels.length]*(p.velocityLoop?p.velocityLoop[step%p.velocityLoop.length]/100:1)
  if(!level)return
  const row=p.notes[step%p.notes.length]
  for(let i=0;i<row.length;i++){
   if(p.arp&&i!==step%row.length)continue
   const {key,velocity}=row[i]
   if(this.keys[key]>=0)this.event(1,key,0,frame)
   this.event(1,key,Math.max(1,Math.min(127,Math.round(velocity*level))),frame)
   this.keys[key]=step+(p.gateLoop?p.gateLoop[step%p.gateLoop.length]:p.gates?.[step%16]??p.gate)
  }
 }
 process(_,outputs){
  const [l,r]=outputs[0],m=this.map
  if(m&&this.plan){
   for(let i=0;i<l.length;i++){
    const dt=(currentFrame+i)/sampleRate-m.at
    if(dt<0)continue
    const t=8*(m.pos+dt*m.bpm/120+m.delta*Math.min(1,dt/m.span)),n=Math.floor(t)
    const step=n-((n&1)&&t-n<this.plan.swing?1:0)
    if(step!==this.last){this.last=step;this.schedule(step,currentFrame+i)}
   }
  }
  this.engine.process(l,r,l.length,currentFrame)
  for(let i=0;i<l.length;i++)this.peak=Math.max(this.peak,Math.abs(l[i]),Math.abs(r[i]))
  if(++this.block%24===0){
   this.port.postMessage({peak:this.peak,voices:this.engine.getState().activeVoices})
   this.peak=0
  }
  return true
 }
}
registerProcessor('post-resonator',Resonator)

