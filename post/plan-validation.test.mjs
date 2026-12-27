import assert from 'node:assert/strict'
import {planInstruction} from './planner.mjs'
import {initialFX} from './living.mjs'
let state={rev:1,workRevision:0,slots:[],work:{fxA:initialFX,fx:initialFX},visualiser:{},materials:[{id:'tide',name:'private.mp4'}]}
let runs=[],steps=[],changed=()=>{}
const tools={
 read:()=>structuredClone(state),
 discover:()=>({commands:{stageInk:'inkPatch',cut:'none',mix:'normalized'}}),
 async run(req){
   runs.push(req)
   state.workRevision++
   return {result:'applied',revision:state.rev,workRevision:state.workRevision}
 }
}
globalThis.fetch=async(url,{body})=>{
 assert.equal(url,'/agent/plan')
 assert.ok(!body.includes('private.mp4'))
 changed()
 return Response.json({reply:'ok',steps})
}
const call=()=>planInstruction({tools,text:'test',signal:new AbortController().signal})
steps=[{action:'stageInk',valueJson:'{"side":"a","fx":{"motion":0.25}}'},{action:'cut',valueJson:'null'}]
changed=()=>state.rev++
await assert.rejects(call,/Desk changed/)
changed=()=>state.grid=8
await assert.rejects(call,/Desk changed/)
changed=()=>{}
steps.push({action:'mix',valueJson:'2'})
await assert.rejects(call,/Invalid value/)
steps.pop()
assert.equal(runs.length,0)
await call()
assert.equal(runs.length,2)
assert.equal(runs[0].value.fx.motion,.25)
assert.equal(runs[0].value.fx.from,initialFX.from)
assert.equal(runs[1].expectedWorkRevision,1)
console.log('PASS stale plan veto, invalid tail veto, Ink patch and revision chaining')
