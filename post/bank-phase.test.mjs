// Use distinct constant signals and picture values to measure both fades.
import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {tapeDeck} from './tape.mjs'
let C,processor,port,beat=0,value=0,image=0
const ctx={currentFrame:0,registerProcessor:(name,c)=>{if(name==='post-tape')C=c},
 AudioWorkletProcessor:class{port={postMessage:data=>port.onmessage({data})}}}
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),ctx)
globalThis.AudioWorkletNode=class{
 constructor(){processor=new C();this.port=port={postMessage:data=>processor.port.onmessage({data})}}
 connect(){}
}
const controls={},doc={getElementById:k=>controls[k]??={setAttribute(){}}}
globalThis.document={createElement:()=>({getContext:()=>({drawImage(){}}),value})}
const main={save(){},restore(){},drawImage(f){image+=(f.value-image)*this.globalAlpha}}
const deck=tapeDeck({}, {connect(){}},null,()=>beat)
deck.init({connect(){}});deck.bind(doc)
deck.map({at:0,pos:0,bpm:120,delta:0,span:1})
const input=new Float32Array(128),out=new Float32Array(128)
function tick(b){
 beat=b;ctx.currentFrame=Math.round(b*24000)
 processor.process([[input],[input]],[[out]])
 image=0;deck.frame(b,main,true)
 assert.ok(out.every(Number.isFinite))
}
function record(start,bars,x){
 controls.tpBars.onchange({target:{value:bars}})
 controls.tpMix.oninput({target:{value:100}})
 controls.tpRecord.onclick()
 input.fill(x);value=x
 for(let j=0;j<bars*48;j++)tick(start+j/12)
 tick(start+4*bars)
}
record(4,1,.2)
deck.choose(1);tick(12);tick(13)
record(16,2,.8)
for(let j=0;j<20;j++)tick(24+j/128)
deck.choose(0)
for(const [at,want] of [[27.5,.8],[28.25,.65],[28.5,.5],[28.75,.35],[29,.2]]){
 tick(at)
 assert.ok(Math.abs(out[0]-want)<.001,'audio at '+at+' was '+out[0])
 assert.ok(Math.abs(image-want)<.001,'picture at '+at+' was '+image)
}
assert.equal(processor.slot,0)
deck.choose(1);deck.choose(1);tick(35)
assert.equal(processor.slot,0)
console.log('PASS audio and picture crossfade levels, two loop lengths and cancellation')
