import assert from 'node:assert/strict'
import {kit,pattern,edit,bake,signals,cursor,validEdit,lanes} from './groove.mjs'
const samples=kit()
const viz={bands:[.3,.4,.6],groove:{pulse:.8}}
for(let i=0;i<5;i++){
 const p=pattern(i)
 assert.ok(p.rows.every(r=>r.steps.length===16&&r.steps.every(v=>v>=0&&v<=3)))
 for(let row=0;row<4;row++){
   const data=bake(p,row,samples[row])
   if(!i){assert.equal(data,null);continue}
   assert.ok(data.some(x=>Math.abs(x)>.01),lanes[row])
   assert.ok(data.every(x=>Number.isFinite(x)&&Math.abs(x)<1))
 }
}
const p=pattern(1)
const before=bake(p,3,samples[3])
edit(p,{row:3,key:'note',step:2,value:12})
edit(p,{row:3,key:'slide',step:1,value:true})
const after=bake(p,3,samples[3])
assert.notDeepEqual(before,after)
edit(p,{row:3,key:'rotate',value:1})
assert.ok(p.rows[3].slides[1])
edit(p,{row:0,key:'length',value:7})
assert.equal(bake(p,0,samples[0]).length,14*6000)
edit(p,{row:0,key:'chance',value:0})
assert.equal(bake(p,0,samples[0]),null)
edit(p,{row:4,key:'route',value:'High'})
assert.equal(signals(p,0,viz)[0],.36)
assert.equal(cursor(.26,30),0)
assert.equal(cursor(.33,30),1)
for(const x of [null,{row:0,key:'route',value:'Hit'},{row:3,key:'note',value:25,step:1},{row:0,key:'pad',step:17,value:2},{row:8,key:'swing',value:10}])assert.equal(validEdit(x),false)
console.log('PASS four kits, prepared sound, slides, rotation, odd length swing, probability and route validation')
