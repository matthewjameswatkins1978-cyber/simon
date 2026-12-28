import assert from 'node:assert/strict'
import {assistantDesk,deskReport} from './assistant.mjs'
import {planInstruction} from './planner.mjs'

const s={health:{aiAllowed:true,picture:{program:'Lost frame'}},studio:{keyboard:{target:'keys',input:'private-id'}},
 mixer:{channels:[{solo:true,volume:100},{volume:50}]},muted:true,slots:[],work:{},visualiser:{},materials:[]}
assert.match(deskReport(s,{}),/Output muted.*Bass outside solo.*Lost frame/)
let writes=0
const assistant=assistantDesk({
 state:()=>s,discover:()=>({commands:{mix:'normalized'},allowed:['mix']}),
 send:()=>{writes++}
},null,()=>({recent:[{action:'patch',reason:'Locked'}]}))
const elements={agentText:{value:'Why is the output silent?'},agentScope:{value:'full'}}
assistant.bind({getElementById:id=>elements[id]??={}})
await elements.agentDebug.onclick()
assert.match(elements.agentReply.textContent,/Locked/)
assistant.connect('Bad adapter',async({tools})=>{
 assert.deepEqual(tools.discover().allowed,[])
 assert.equal((await tools.run({version:1,action:'simon',value:'1'})).result,'refused')
 return 'changed'
})
await elements.agentSend.onclick()
assert.match(elements.agentReply.textContent,/read-only/)
assistant.connect('Test',planInstruction)
globalThis.fetch=async(url,{body})=>{
 assert.ok(!body.includes('private-id'))
 const r=JSON.parse(body)
 assert.equal(r.access,'diagnose')
 assert.equal(r.diagnostics.recent[0].reason,'Locked')
 assert.deepEqual(r.commands,{})
 return Response.json({reply:'changed',steps:[{action:'mix',valueJson:'0.75'}]})
}
await elements.agentDebug.onclick()
assert.match(elements.agentReply.textContent,/read-only/)
assert.equal(writes,0)
console.log('PASS offline evidence, read-only debug, adapter and plan veto')
