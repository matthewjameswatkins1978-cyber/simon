const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
let C,row
const ctx={currentFrame:0,AudioWorkletProcessor:class{port={postMessage:r=>row=r}},registerProcessor:(id,ctor)=>{if(id==='meter')C=ctor}}
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),ctx)
const m=new C(),data=[[new Float32Array(128).fill(.1)]]
function step(frame){ctx.currentFrame=frame;m.process(data)}
step(0);step(128);step(384)
assert.equal(row.missing,128);assert.equal(row.lastDelta,128)
step(384);assert.equal(row.repeated,128);assert.equal(row.gaps,2)
m.process([[]]);step(9000);assert.equal(m.gaps,2)
console.log('PASS skipped and repeated quanta distinguished, restart ignored')
const warm=new C(),out=[[new Float32Array(128)]]
row=null
for(let i=0;i<5;i++){ctx.currentFrame=i*128;warm.process([[]],out)}
for(let i=0;i<15;i++){ctx.currentFrame=896+i*128;warm.process([[]],out)}
assert.equal(row,null)
ctx.currentFrame=896+15*128;warm.process([[]],out)
assert.equal(row.ready,true);assert.equal(row.startupGaps,1);assert.equal(row.startupFrames,256)
assert.equal(warm.gaps,0)
ctx.currentFrame+=128;warm.process(data,out)
ctx.currentFrame+=256;warm.process(data,out)
assert.equal(row.gaps,1);assert.equal(row.startupGaps,1)
console.log('PASS startup resets, 2048 stable frames required, playback gaps still counted')
