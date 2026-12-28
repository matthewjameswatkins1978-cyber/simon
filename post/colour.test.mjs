import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
import {interpolatePalette,original,validColour,grading,automation,units,normalised} from './colour.mjs'
import {juice} from './returns.mjs'
import {fresh,sequence,change,travelStep} from './patch.mjs'
import {pattern} from './groove.mjs'
assert(validColour(original()))
assert.equal(interpolatePalette({...original(),a:350},{...original(),a:10},.5).a,0)
for(const v of [{a:360},{sb:200},{tail:0},{hold:NaN},{trigger:5},{off:2},{sound:-1},{x:3},{}])assert(!validColour(v))
for(const spec of Object.values(automation)){
 const value=units(.47,spec)
 assert(validColour(value))
 assert(Math.abs(normalised(value,spec)-.47)<.006)
}
const grade=grading(()=>({canvas:{}}),{pulse(){}})
assert.equal(grade.advance(8),8)
grade.update({rate:1})
assert.equal(grade.advance(10),9)
assert.equal(grade.advance(0),0)
grade.recall({...original(),wash:84},2,4)
grade.advance(4);assert.equal(grade.read().wash,42)
grade.advance(6);assert.equal(grade.read().wash,84)
grade.recall({...original(),wash:0},6,4);grade.advance(7)
grade.update({wash:35});grade.advance(10);assert.equal(grade.read().wash,35)
let Processor
const context={currentFrame:0,sampleRate:48000,AudioWorkletProcessor:class{port={postMessage(){}}},registerProcessor:(id,c)=>{if(id==='post-juice')Processor=c}}
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),context)
const proc=new Processor({processorOptions:{...juice(),dry:true}})
const send=data=>proc.port.onmessage({data})
const pulse={...original(),trigger:1,hold:20,tail:70,sound:100}
send({pulse})
send({clock:{pos:0,at:0,delta:0,span:1,bpm:120}})
const sample=(frame,signal=.2,kick=0)=>{
 context.currentFrame=frame
 const x=new Float32Array(128).fill(signal),k=new Float32Array(128).fill(kick)
 const y=[new Float32Array(128),new Float32Array(128)]
 proc.process([[x,x],[k]],[y])
 assert(y[0].every(Number.isFinite))
 return proc.envelope
}
assert.equal(sample(0),1)
assert.equal(sample(1800),1)
assert.equal(sample(24000),0)
assert.equal(sample(48000),1)
send({pulse:{...pulse,trigger:3}})
assert.equal(sample(48128),0)
assert.equal(sample(48256,.2,.5),1)
send({pulse:{...pulse,trigger:4,mode:1}})
assert.equal(sample(49000,.4),1)
assert(proc.beatGain<1)
send({clock:null})
for(let i=0;i<30;i++)assert.equal(sample(51000+128*i),0)
assert(Math.abs(proc.beatGain-1)<.00001)
console.log('PASS pulse subdivisions, hold, kick, mix onsets, duck, reset, clock rate and validation')
const q=fresh(),p=pattern(1),row=q.seq[0]
row.length=4;row.steps[0]=2;row.steps[3]=1;row.rules[3]=3
for(let travel=0;travel<5;travel++){
 const graph=change(q,{op:'seq',src:26,value:{...row,travel}})
 const r=sequence(p,graph,26)
 assert.equal(r.steps.filter(Boolean).length,5)
 assert.equal(r.steps.filter(x=>x===1).length,1)
 for(let i=0;i<16;i++){
  const j=travelStep(graph.seq[0],i)
  assert.equal(r.steps[i],j===3&&i<12?0:row.steps[j])
 }
}
assert.throws(()=>change(q,{op:'seq',src:26,value:{...row,rules:[1]}}))
console.log('PASS conditional fills and all five travel modes')
