const assert=require('node:assert/strict')
let T
global.AudioWorkletProcessor=class{port={postMessage(){}}}
global.registerProcessor=(k,c)=>{if(k==='post-tape')T=c}
require('./meter.js')
const w=new T(),msg=data=>w.port.onmessage({data})
const tracks=Array.from({length:8},(_,i)=>[new Float32Array(192000*[1,2,4][i%3]).fill((i+1)/10)])
const spec=(index,origin)=>({index,origin,fade:.5,n:tracks[index][0].length,count:1,speed:[1,-1,.5,2][index%4],mask:0,level:1,bypass:false})
msg({set:tracks,current:spec(0,0)})
const out=new Float32Array(128),input=new Float32Array(128)
let frame=0,pos=0
for(let i=1;i<=32;i++){
 const slot=i%8,bpm=[90,128,140,100][i%4]
 msg({map:{at:frame/48000,pos:pos/2,bpm,delta:0,span:1}})
 msg({launch:spec(slot,pos+.5)})
 for(let j=0;j<Math.ceil(1.35*60*48000/bpm/128);j++){
   global.currentFrame=frame;w.process([[input]],[[out]])
   for(const v of out)assert.ok(Number.isFinite(v)&&v>=0&&v<.81)
   frame+=128;pos+=128*bpm/(60*48000)
 }
 assert.equal(w.slot,slot)
 assert.ok(Math.abs(out[127]-(slot+1)/10)<.005)
}
console.log('PASS 32 launches across all eight slots, 90/100/128/140 BPM, mixed lengths and speeds')