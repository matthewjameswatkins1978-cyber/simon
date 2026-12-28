import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {fresh,change,branches} from './patch.mjs'
import {pattern,bassPlan,bake,edit} from './groove.mjs'
import {percussion,oneShot,drumPorts,drumRows,drumSources} from './instruments.mjs'
let Reader
const context={currentFrame:0,AudioWorkletProcessor:class{port={postMessage(){}}},registerProcessor:(id,c)=>{if(id==='post-groove')Reader=c}}
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),context)
const p=pattern(),q=fresh()
for(let i=0;i<percussion.length;i++){
 const samples=oneShot(i+20)
 assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<.5))
 assert.ok(samples.some(x=>x>.1))
}
const loops=Array.from({length:7},()=>[])
for(let i=0;i<6;i++){
 edit(p,{key:'pad',row:drumRows[i],value:1,step:1})
 const link=branches(q,drumPorts[i])[0]
 assert.equal(link.src,drumSources[i])
 const row=i<3?i:i+1
 loops[row]=[bake(p,row,oneShot(i+20),6000,q,link)]
}
p.rows[3].steps.fill(1)
p.rows[3].notes.fill(0)
q.bass.gate=100
q.bass.blend=q.bass.sub=q.bass.env=q.bass.resonance=0
q.bass.cutoff=70
const voice=new Reader(),send=data=>voice.port.onmessage({data})
send({loops,anchor:0})
send({bass:bassPlan(p,q)})
const out=Array.from({length:8},()=>[new Float32Array(128)])
function render(){
 const bass=[],max=out.map(()=>0)
 for(let i=0;i<180;i++){
  for(const [buf] of out)buf.fill(0)
  voice.process([],out)
  for(let n=0;n<8;n++)for(const x of out[n][0]){assert.ok(Number.isFinite(x));max[n]=Math.max(max[n],Math.abs(x))}
  bass.push(...out[3][0]);context.currentFrame+=128
 }
 return {max,bass}
}
const first=render()
for(const i of [0,1,2,3,5,6,7])assert.ok(first.max[i]>.01,'silent '+i)
function pitch(buf){
 const crossings=[]
 for(let i=3000;i<buf.length;i++)if(buf[i-1]<=0&&buf[i]>0)crossings.push(i)
 return 48000*(crossings.length-1)/(crossings.at(-1)-crossings[0])
}
assert.ok(Math.abs(pitch(first.bass)-55)<.4)
send({bassKey:true,key:45,velocity:100})
assert.ok(Math.abs(pitch(render().bass)-110)<.4)
send({bassKey:true,key:null,velocity:0})
send({bass:bassPlan(p,change(q,{op:'bass',value:{cutoff:100,drive:100,resonance:100}}))})
assert.ok(render().max[3]<.5)
send({stop:true})
assert.equal(render().max[3],0)
console.log('PASS six drums plus independent A1 and A2, stability and stop')
