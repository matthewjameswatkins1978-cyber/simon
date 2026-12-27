import {grooveTracker} from './visualiser.mjs'
import vm from 'node:vm'
import fs from 'node:fs'
import assert from 'node:assert/strict'
function measure(samples){
 const groove=grooveTracker(48000)
 let C
 const ctx={currentFrame:0,AudioWorkletProcessor:class{port={postMessage:r=>{if(r.hit!=null)groove.hit(r.hit)}}},registerProcessor:(id,ctor)=>{if(id==='meter')C=ctor}}
 vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),ctx)
 const m=new C()
 for(let i=0;i+128<=samples.length;i+=128){
   ctx.currentFrame=i
   m.process([[samples.subarray(i,i+128)]])
   groove.sample(i+128)
 }
 return groove
}
for(const tempo of [90,100,120,150]){
 const x=Float32Array.from({length:48000*8},(_,n)=>{
   const t=(n/48000)%(60/tempo)
   return Math.sin(t*2*Math.PI*80)*Math.exp(-t*22)*.65
 })
 const g=measure(x)
 console.log(tempo,g.state)
 assert.ok(Math.abs(g.state.bpm-tempo)<=1)
 g.sample(x.length+144000);assert.equal(g.state.bpm,null)
}
assert.equal(measure(new Float32Array(192000)).state.count,0)
const wav=fs.readFileSync('post/pulse.wav'),start=wav.indexOf('data')+8
const pulse=Float32Array.from({length:192000},(_,n)=>wav.readInt16LE(start+n*2)/32768)
console.log('Pulse',measure(pulse).state)
assert.equal(measure(pulse).state.bpm,120)
