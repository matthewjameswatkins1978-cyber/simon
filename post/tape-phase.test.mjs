import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {tapeDeck} from './tape.mjs'
let C,processor,port
const ctx={currentFrame:0,registerProcessor:(name,c)=>{if(name==='post-tape')C=c},
 AudioWorkletProcessor:class{port={postMessage:data=>port.onmessage({data})}}}
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),ctx)
globalThis.AudioWorkletNode=class{
 constructor(){processor=new C();this.port=port={postMessage:data=>processor.port.onmessage({data})}}
 connect(){}
}
const controls={},doc={getElementById:k=>controls[k]??={setAttribute(){}}}
let picture,recorded
globalThis.document={createElement:()=>{const frame={getContext:()=>({drawImage:()=>frame.value=picture})};return frame}}
const main={save(){},restore(){},drawImage:f=>recorded=f.value}
const deck=tapeDeck({}, {connect(){}},null,()=>0)
deck.init({connect(){}});deck.bind(doc)
deck.map({at:0,pos:0,bpm:120,delta:0,span:1})
controls.tpMix.oninput({target:{value:100}})
const input=new Float32Array(128),out=new Float32Array(128),key=new Float32Array(128).fill(.2)
function processAt(frame){
 ctx.currentFrame=frame
 input.fill((frame%96000)/96000)
 processor.process([[input],[key]],[[out]])
}
controls.tpRecord.onclick()
for(let j=0;j<48;j++){picture=j;deck.frame(4+j/12,main,true)}
for(let f=96000;f<=192000;f+=128)processAt(f)
assert.equal(processor.count,1)
for(let f=192128;f<216000;f+=128)processAt(f)
processAt(216000)
deck.frame(9,main,true)
assert.equal(recorded,12);assert.ok(Math.abs(out[0]-.25)<.01)
controls.tpSpeed.onchange({target:{value:-1}})
processAt(216000);deck.frame(9,main,true)
assert.equal(recorded,36);assert.ok(Math.abs(out[0]-.75)<.01)
recorded=null;deck.frame(9,main,false);assert.equal(recorded,null)
port.postMessage({arm:{keys:true,start:12,id:2}})
for(let f=288000;f<=384000;f+=128)processAt(f)
assert.equal(processor.count,2)
assert.ok(processor.layers[1].every(x=>Math.abs(x-.2)<.001))
console.log('PASS matching audio and picture phase forward and reverse, blackout guard and isolated overdub')
