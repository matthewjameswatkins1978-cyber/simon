const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
let Reader
const ctx={currentFrame:0,AudioWorkletProcessor:class{port={postMessage(){}}},registerProcessor:(id,C)=>{if(id==='post-groove')Reader=C}}
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),ctx)
const reader=new Reader(),send=data=>reader.port.onmessage({data})
const go=frame=>{
 ctx.currentFrame=frame
 const out=Array.from({length:4},()=>[new Float32Array(128)])
 assert.ok(reader.process([],out))
 return out.map(x=>x[0])
}
const a=()=>Float32Array.from([.5,.25,.125])
send({kit:[a(),a(),a(),a()]})
send({loops:[a(),null,null,null],anchor:64})
const first=go(0)
assert.equal(first[0][63],0);assert.equal(first[0][64],.5)
assert.equal(go(128)[0][0],.25)
send({hit:true,row:2,speed:1,gain:1})
assert.equal(go(256)[2][0],.5)
send({loops:[null,a(),null,null],anchor:64})
assert.equal(go(384)[0][0],.125)
const end=go(512)
assert.equal(end[0][127],0);assert.equal(end[1][127],.125)
send({stop:true});assert.ok(go(640).every(x=>x.every(v=>!v)))
console.log('PASS anchor, pickup, loop position, pad hit, overlap ramp and stop')
