import assert from 'node:assert/strict'
import {rack,change,fresh,branches,sequence,filtered,validate} from './patch.mjs'
import {pattern,bake,motionSignals,signals} from './groove.mjs'
import {prepareStudio,saveStudio} from './studio-file.mjs'
import {performanceDesk} from './score.mjs'
const r=rack(),p=pattern(1),v={bands:[.3,.4,.7],groove:{pulse:.5}},axes=[.4,.2,0,0,0,0,0,0]
for(const route of ['Steps','Kick','Snare','Hat','Bass','Low','Mid','High','Hit','Wave','Sampler']){
 p.rows[4].route=route
 for(let i=0;i<120;i++){
  const b=i/12
  assert.deepEqual(motionSignals(p,b,v,.8,r.active,axes,[0,0]),signals(p,b,v,.8))
 }
}
p.rows[4].route='Kick'
const motion=()=>motionSignals(p,0,v,0,r.active,axes,[0,0])[0]
const initial=motion()
r.command({op:'replace',dest:4,src:16},.5,true)
assert.equal(motion(),initial)
assert.ok(!r.tick(.999))
assert.ok(r.tick(1))
assert.equal(motion(),.4)
r.command({op:'add',dest:4,src:17},2,false)
assert.ok(Math.abs(motion()-.6)<1e-10)
r.command({op:'remove',dest:4,src:16},2,false)
assert.equal(motion(),initial+.2)
r.command({op:'off',dest:4},2,false)
assert.equal(motion(),0)
r.command({op:'normal',dest:4},2,false)
assert.equal(motion(),initial)
const single={op:'add',src:8,dest:1,requestId:'once'}
r.command(single,2,false);r.command(single,2,false)
assert.equal(branches(r.active,1).length,2)
assert.throws(()=>r.command({...single,dest:2},2,false))
assert.throws(()=>r.command({op:'replace',dest:0,src:17},2,false))
r.command({op:'mute',src:8},2,false)
assert.equal(branches(r.active,1).length,1)
r.command({op:'undo'},2,false)
assert.equal(branches(r.active,1).length,2)
r.command({op:'off',dest:0,grid:4},2,true)
r.command({op:'cancel'},3,true);assert.ok(!r.tick(4))
const q=change(fresh(),{op:'pitch',value:7})
assert.equal(sequence(p,q,8).steps.filter(Boolean).length,5)
const buf=bake(p,3,new Float32Array(64).fill(1),6000,q,{src:0,amount:100,every:1})
assert.equal(buf.length,112*6000)
assert.equal(Array.from({length:112},(_,k)=>filtered(p.rows[0],0,k,{every:2})).filter(Boolean).length,14)
const g={soundshelf:[{name:'sample',pcm:new Float32Array([.4,-.4])}],exportBanks:()=>({live:p,banks:Array(8).fill(p),bank:0,liveBank:0,mutes:Array(8).fill(false)})}
const saved=JSON.parse(JSON.stringify(saveStudio(g,r,performanceDesk({}))))
assert.deepEqual(prepareStudio(saved).samples,g.soundshelf)
saved.live.rows[0].length=-1
assert.throws(()=>prepareStudio(saved))
assert.throws(()=>validate({...fresh(),pitch:23}))
console.log('PASS normal equivalence, link overrides, queue, idempotency, independent clocks, Euclidean, show roundtrip and invalid imports')
