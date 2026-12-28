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

// Exercise the actual worklet mix without requiring a MIDI device.
const block=frame=>{
 ctx.currentFrame=frame
 const out=Array.from({length:5},()=>[new Float32Array(128)])
 reader.process([],out)
 return out[4][0]
}
const signatures=new Set()
for(let voice=0;voice<6;voice++){
 const notes=[60,64,67].map(key=>({key,velocity:90}))
 const steps=Array.from({length:16},(_,i)=>({notes:i===1?notes:[],gate:2}))
 send({loops:[null,null,null,null],anchor:0})
 send({part:{steps,voice,level:70},swing:25})
 assert.ok(block(7300).every(v=>v===0))
 const audio=block(7500)
 assert.ok(audio.every(Number.isFinite)&&audio.some(Boolean))
 signatures.add(audio[100])
 assert.equal(reader.voices.filter(v=>v.gain).length,3)
 send({audition:true,key:72,velocity:110,level:65,voice})
 block(7628)
 assert.equal(reader.voices.filter(v=>v.gain).length,4)
 send({audition:true,key:72,velocity:0})
 for(let i=0;i<450;i++)block(19500+i*128)
 assert.ok(reader.voices.every(v=>!v.gain))
 send({stop:true})
}
assert.equal(signatures.size,6)
console.log('PASS six distinct voices, swung triad, live overlap and release')

const pcm=Float32Array.from({length:16000},(_,i)=>Math.sin(i*.02))
send({pcm,id:1})
send({loops:[null,null,null,null],anchor:0})
send({part:{steps:Array.from({length:16},()=>({notes:[]}))},swing:0})
const sample={id:1,lo:0,hi:1000,root:60,slices:true,reverse:true,loop:true,grit:true}
const strike={audition:true,voice:6,key:63,velocity:110,level:70,sample}
send(strike)
const slice=reader.voices.find(v=>v.gain)
assert.equal(slice.lo,3000);assert.equal(slice.hi,4000)
assert.equal(slice.phase,3999)
for(let i=0;i<12;i++){
 const x=block(i*128)
 assert.ok(x.every(Number.isFinite)&&x.some(Boolean))
}
assert.equal(slice.phase,3463)
send({...strike,key:72,sample:{...sample,slices:false,reverse:false,loop:false}})
const high=reader.voices.find(v=>v.gain&&v.key===72)
assert.equal(high.speed,2)
for(let i=12;i<80;i++)block(i*128)
assert.equal(high.gain,0)
send({stop:true})
assert.ok(block(12000).every(x=>!x))
console.log('PASS slice bounds, reverse loop, octave rate, sample end and stop')

send({loops:[null,null,null,null],anchor:0})
send({part:{voice:0,level:70,steps:Array.from({length:16},()=>({notes:[]}))},swing:0})
const split=()=>{
 const out=Array.from({length:11},()=>[new Float32Array(128)])
 ctx.currentFrame=0
 reader.process([],out)
 return out.flatMap(([x],i)=>x.some(Boolean)?[i]:[])
}
send(strike)
assert.deepEqual(split(),[10])
for(const v of reader.voices)v.gain=0
reader.trigger({key:60,velocity:100},{voice:0,level:70},false,10,1,1)
assert.deepEqual(split(),[8])
reader.trigger({key:60,velocity:100},{voice:1,level:70},false,10,1,2)
assert.deepEqual(split(),[8,9])
send({audition:true,key:65,velocity:110,level:65,voice:0})
assert.deepEqual(split(),[4,8,9])
console.log('PASS isolated sampler, keys and independent synth layers')
