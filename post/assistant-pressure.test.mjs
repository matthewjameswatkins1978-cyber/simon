import assert from 'node:assert/strict'
import {assistantDesk} from './assistant.mjs'
import {Governor} from './governor.mjs'
const governor=new Governor()
let health=governor.sample({gaps:1}),calls=0
const operator={state:()=>({health,rev:1,workRevision:1}),discover:()=>({allowed:['cut'],commands:{cut:'none'}})}
const desk=assistantDesk(operator)
const elements={}
desk.bind({getElementById:id=>elements[id]??={}})
elements.agentScope.value='full'
elements.agentText.value='take'
desk.connect('Test',async({tools})=>{
  calls++
  assert.ok(tools.discover().allowed.includes('simon'))
  health=governor.sample({gaps:2})
  const r=await tools.run({version:1,action:'cut',expectedRevision:1,expectedWorkRevision:1})
  assert.equal(r.result,'refused')
  return 'Taken'
})
await elements.agentSend.onclick()
assert.equal(calls,0)
assert.match(elements.agentReply.textContent,/pressure/)
for(let i=0;i<15;i++)health=governor.sample({gaps:1})
await elements.agentSend.onclick()
assert.equal(calls,1)
assert.match(elements.agentReply.textContent,/pressure/)
console.log('PASS pressure deferral, recovery and mid-request refusal')
