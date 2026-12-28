import assert from 'node:assert/strict'
import {rack,branches,mapped,validate,fresh} from './patch.mjs'
import {motionSignals,pattern} from './groove.mjs'

import {cycle} from './patch.mjs'
import {melodic} from './groove.mjs'
import {planFor} from './resonance.mjs'
import {initial} from './resonance-data.mjs'
const r=rack()
const send=(op,fields={})=>r.command({op,...fields},1,false)
const old=fresh()
delete old.macros
delete old.region
delete old.lanes
assert.deepEqual(validate(old),fresh())
assert.throws(()=>send('macro',{slot:4,value:0}))
assert.throws(()=>send('region',{value:6}))
assert.throws(()=>send('replace',{dest:0,src:31}))
assert.throws(()=>send('replace',{dest:0,src:1,start:20}))
send('learn',{slot:0,value:74})
assert.throws(()=>send('learn',{slot:1,value:74}))
send('replace',{dest:4,src:31,start:90,amount:10,curve:1})
send('replace',{dest:8,src:31,amount:80,curve:2})
for(const value of [10,30,50])send('macro',{slot:0,value,gesture:2})
const levels=motionSignals(pattern(1),0,{bands:[0,0,0],groove:{pulse:0}},0,r.active,Array(8).fill(0),[0,0,0,0],true)
assert.equal(levels[0],.7)
assert.equal(levels[4],.6)
send('undo')
assert.equal(r.active.macros[0].value,0)
send('bypass',{dest:4,src:31,value:true})
assert.equal(mapped(r.active.ports[4].links[0],1),0)
send('hold',{src:8,dest:0})
assert.equal(branches(r.active,0)[0].src,8)
assert.equal(branches(r.read().active,0)[0].src,0)
send('off',{dest:1})
assert.equal(branches(r.active,0)[0].src,8)
send('release')
assert.equal(branches(r.active,0)[0].src,0)
assert.equal(branches(r.active,1).length,0)
send('undo')
assert.equal(branches(r.active,1).length,1)
send('hold',{src:8,dest:0})
send('lock',{value:true})
assert.equal(branches(r.active,0)[0].src,0)
assert.throws(()=>send('learn',{slot:0,value:3}))
send('macro',{slot:0,value:100})
send('lock',{value:false})
send('store',{slot:0})
send('region',{value:3})
r.command({op:'recall',slot:0,grid:4,morph:8},2,true)
assert.equal(r.tick(3.9),false)
assert.equal(r.tick(4.1),true)
assert.equal(r.fade.from.region,3)
assert.equal(r.fade.at,4)
assert.equal(r.active.region,0)
r.tick(12)
assert.equal(r.fade,null)
const lane={length:3,steps:[12,8,4,...Array(13).fill(1)],mode:2,on:true}
assert.deepEqual(cycle(lane),[12,8,4,8])
assert.deepEqual(cycle({...lane,mode:1}),[4,8,12])
assert.deepEqual(cycle({...lane,length:1}),[12])
assert.throws(()=>send('lane',{slot:1,value:{...lane,steps:Array(16).fill(17)}}))
for(let slot=0;slot<3;slot++)send('lane',{slot,value:lane})
send('synth',{slot:0,value:{...r.active.synth[0],src:8}})
const p=pattern(1)
for(const plan of [melodic(p,r.active)[0],planFor(p,r.active,{...initial(),src:8})]){
 assert.deepEqual(plan.gateLoop,[12,8,4,8])
 assert.deepEqual(plan.velocityLoop,[12,8,4,8])
}
send('replace',{src:36,dest:5})
assert.equal(motionSignals(p,0,{bands:[0,0,0],groove:{pulse:0}},0,r.active,Array(8).fill(0),[0,0,0])[1],.12)
console.log('PASS macro mapping, migration, pickup bindings, preview isolation, lock, undo and quantised morph')
