// A trusted host installs one responder. The model only receives the
// per-instruction tools below, never an operator port or browser access.
import {planInstruction} from './planner.mjs'
import {label,names} from './living.mjs'
const privateActions=['grooveEdit','grooveBank','groovePreset','grooveUndo','grooveCopy','channel','editSide','stageInk','art','clip','preview','layer','opacity','recallLook']
const denied=detail=>({result:'refused',detail})

export function deskReport(s,history){
 const issues=[]
 if(history.startup?.error)issues.push('Startup failed · '+history.startup.error)
 if(s.muted)issues.push('Output muted')
 if(s.black)issues.push('Blackout active')
 if(s.audioState&&s.audioState!=='running')issues.push('Audio '+s.audioState)
 if(s.mixer?.master===0)issues.push('Master at zero')
 const channels=s.mixer?.channels||[],solo=channels.some(c=>c.solo)
 channels.forEach((c,i)=>{
   const reason=c.mute?'muted':c.volume===0?'at zero':solo&&!c.solo?'outside solo':null
   if(reason)issues.push(['Drums','Bass','Keys','Sampler','Layer A','Layer B','Resonator','Backing'][i]+' '+reason)
 })
 if(s.dynamics?.failed)issues.push('Compressor fault')
 for(const k of ['program','operator','audience'])if(s.health.picture?.[k])issues.push(k+' · '+s.health.picture[k])
 if(!s.health.aiAllowed)issues.push('AI paused under load')
 const refused=history.recent?.at(-1)
 if(refused)issues.push('Last refusal · '+refused.action+' · '+refused.reason)
 return issues.join(' · ')||'No obvious block detected · check the signal and routing'
}

export function assistantDesk(operator,terminal,diagnostics=()=>({})){
 const windows=typeof location!=='undefined'&&location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).get('host')==='windows'
 let consent=false,initial=true
 let attached=null,job=null,doc=null,serial=0
 const $=id=>doc?.getElementById(id)
 function status(text){
   if(!doc)return
   $('agentState').textContent=attached?attached.name:'Local commands'
   $('commands').textContent=attached?.name==='GPT-6 Luna'?'Ask Luna':'Commands'
   $('agentReply').textContent=text
   $('agentSend').disabled=!!job
   $('agentDebug').disabled=!!job
   $('agentCancel').disabled=!job
   $('agentDisconnect').hidden=!attached
   $('agentConnect').hidden=!windows||!!attached
   $('agentConnect').disabled=!!job
   $('agentConnect').textContent=consent?'Agree and enable':'Enable OpenAI'
 }
 function cancel(reason='Cancelled'){
   const old=job
   if(!old)return
   job=null;clearTimeout(old.timer);old.controller.abort()
   if(old.holding)operator.send({version:1,action:'punch',value:'off',expectedRevision:operator.state().rev})
   status(reason)
 }
 function disconnect(){
   initial=false;cancel();attached=null;consent=false
   if(doc)$('agentVoice').checked=false
   status('Local commands only. No AI connected.')
 }
 function connect(name,respond){
   if(typeof respond!=='function'||typeof name!=='string'||!name.trim()||name.length>50)throw Error('Invalid assistant adapter')
   disconnect()
   const connection=attached={name,respond}
   status(name+' connected · waiting for your instruction')
   return ()=>{if(attached===connection)disconnect()}
 }
 async function request(input,full,debug=/^\s*(why\b|debug\b|diagnose\b|troubleshoot\b|what(?:'s| is) wrong\b)/i.test(input)){
   initial=false
   const text=input.trim()
   if(!text||text.length>4096)return
   consent=false
   {
     const safety={stop:['stop'],mute:['mute',true],blackout:['blackout',true],'cancel cue':['cancel'],'stop moves':['performanceStop']}[text.toLowerCase().replace(/[.!?]+$/,'')]
     if(!debug&&full&&Array.isArray(safety)){
       cancel('Operator override')
       const r=await operator.send({version:1,action:safety[0],value:safety[1],expectedRevision:operator.state().rev})
       return status(r.detail||'Done')
     }
   }
   if(job)return
   let report,details
   if(debug){
     const s=operator.state()
     details=structuredClone({...diagnostics(),health:s.health,audioState:s.audioState,dynamics:s.dynamics,tempo:s.tempo})
     report=deskReport(s,details)
     details.localFindings=report
     if(!attached||!s.health.aiAllowed)return status(report)
   }
   if(attached&&!operator.state().health.aiAllowed)return status('Performance under pressure · retry later')
   const controller=new AbortController(),signal=controller.signal
   const actor=attached?.name||'Local commands'
   const current=job={controller,id:++serial,remaining:32}
   current.timer=setTimeout(()=>cancel('Instruction timed out'),60000)
   const active=()=>job===current&&!signal.aborted
   const spec=operator.discover()
   if(debug)Object.assign(spec,{diagnostics:details})
   const allowed=debug?[]:full?spec.allowed:privateActions
   const discover=()=>structuredClone(debug?{...spec,commands:{},allowed:[],access:'diagnose',terminal:'disabled'}:{...spec,allowed:[...allowed,'simon'],commands:{...Object.fromEntries(allowed.map(k=>[k,spec.commands[k]])),simon:'SIMON source text'},
     values:{route:{side:['a','b'],id:'ink, field or a visual ID in materials'},inkPatch:{side:['a','b'],fx:'copy work.fxA for a or work.fx for b, then edit'},normalized:[0,1],none:'omit value',asset:'ID in materials',files:'host supplied File objects only'},
     access:full?'full':'preview',terminal:full?'SIMON authoring':'pure expressions',techniques:names.map(id=>({id,label:label(id)})),
     request:{version:1,action:'command',value:'command argument',expectedRevision:'rev',expectedWorkRevision:'workRevision'}})
   const read=()=>{
     if(!active())return denied('Instruction closed')
     const s=operator.state()
     return {...s,assistant:{name:actor,remaining:current.remaining,access:debug?'diagnose':full?'full':'preview'}}
   }
   const execute=async req=>{
     if(!active())return denied('Instruction closed')
     if(debug)return denied('Debug is read-only')
     if(current.busy)return denied('Await the previous action')
     if(current.remaining--<=0)return denied('Instruction budget exhausted')
     const s=operator.state(),action=req?.action
     const urgent=action==='performanceStop'||action==='stop'||action==='cancel'||(['mute','blackout'].includes(action)&&req.value===true)||action==='punch'&&req.value==='off'
     if(!allowed.includes(action)&&action!=='simon')return denied('Operation outside granted scope')
     if(req.version!==1)return denied('Use version 1')
     if(!urgent&&(s.rev!==req.expectedRevision||s.workRevision!==req.expectedWorkRevision))return denied('Desk changed · read current state again')
     if(!urgent&&!s.health.aiAllowed&&attached)return denied('Performance under pressure · retry later')
     if(!full&&s.visualiser.on)return denied('Return to Desk before private edits')
     current.busy=true
     try{
       if(action==='simon'){
         const exec=terminal()?.postExpression
         if(!exec)return denied('SIMON unavailable')
         return await exec(actor,req.value,signal,full)
       }
       const result=await operator.send(req)
       if(action==='punch'&&result.result==='applied')current.holding=req.value!=='off'
       return {...result,workRevision:operator.state().workRevision}
     }catch(e){return denied(e.message)}
     finally{current.busy=false}
   }
   const run=async req=>{
     const result=await execute(req)
     current.refusal=result.result==='refused'?result.detail||'Command refused':null
     return result
   }
   status(debug?'Checking · '+report:'Working…')
   try{
     const respond=attached?.respond||localCommands
     const answer=await respond({text,signal,tools:Object.freeze({discover,read,run})})
     if(active()){
       const summary=String(current.refusal??answer??'Done')
       cancel((debug?report+' · '+summary:summary).slice(0,1024))
     }
   }catch(e){if(active())cancel((debug?report+' · ':'')+String(e.message||'Assistant failed').slice(0,512))}
 }
 function enableLuna(){
   connect('GPT-6 Luna',async args=>{
     try{return await planInstruction(args)}
     finally{refreshBudget()}
   })
   status('Ask Luna about this set or describe a change · API charges apply')
 }
 async function refreshBudget(){
   if(!windows||!doc)return
   try{
     const r=await fetch('/agent/status',{headers:{'X-POST-Operator':'1'},cache:'no-store',redirect:'error'})
     if(!r.ok||!doc)return
     const {configured,automatic,spent,limit}=await r.json()
     if(!doc)return
     $('agentCost').textContent=configured?'~$'+(spent/1e6).toFixed(4)+' / $'+(limit/1e6).toFixed(2):'API key missing'
     if(initial&&automatic&&configured&&!attached&&!job)enableLuna()
   }catch{}
 }
 function bind(owner){
   doc=owner
   refreshBudget()
   $('agentConnect').onclick=()=>{
     initial=false
     if(!windows||job||attached)return
     if(!consent){
       consent=true
       return status('Sends instructions and desk settings to OpenAI. API charges may apply. Full control can change live output.')
     }
     enableLuna()

   }
   $('agentText').oninput=e=>{
     if(e.isComposing||!$('agentVoice').checked)return
     const field=$('agentText')
     const spoken=field.value.match(/^(.+?)[,.:;!?\s]+run it[.!?\s]*$/i)
     if(!spoken||job&&!/^(?:stop|stop moves|mute|blackout|cancel cue)$/i.test(spoken[1]))return
     field.value=''
     request(spoken[1].trim(),$('agentScope').value==='full')
   }
   $('commands').onclick=()=>{
     const panel=$('agentPanel')
     panel.hidden=!panel.hidden
     $('commands').setAttribute('aria-expanded',!panel.hidden)
     if(!panel.hidden)$('agentText').focus()
     else {consent=false;$('agentVoice').checked=false;$('agentConnect').textContent='Enable OpenAI'}
   }
   $('agentExample').onclick=()=>{
     $('agentText').value='Put Living Ink on A, slow it down and take it live'
     $('agentText').focus()
   }
   $('agentDebug').onclick=()=>request($('agentText').value.trim()||'Check sound, picture, keyboard and recent faults. What should I check first?',false,true)
   $('agentSend').onclick=()=>request($('agentText').value,$('agentScope').value==='full')
   $('agentText').onkeydown=e=>{
     if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();request(e.target.value,$('agentScope').value==='full')}
   }
   $('agentCancel').onclick=()=>cancel()
   $('agentScope').onchange=()=>cancel('Access changed')
   $('agentDisconnect').onclick=disconnect
   status(attached?'Ready':'Local commands only. No AI connected.')
 }
 return {connect,bind,cancel,detach(){disconnect();doc=null}}
}

// Small offline shortcuts to exercise the same port without a model.
async function localCommands({text,tools}){
 const send=async(action,value)=>{
   const s=tools.read()
   const r=await tools.run({version:1,action,value,expectedRevision:s.rev,expectedWorkRevision:s.workRevision})
   if(r.result!=='applied')throw Error(r.detail)
   return r
 }
 if(/^simon\s+/i.test(text))return (await send('simon',text.replace(/^simon\s+/i,''))).detail
 const aliases=new Map([
   ['play score',['scorePlay']],['loop score',['scoreLoop',true]],['score once',['scoreLoop',false]],
   ['whole score',['scoreSection',0]],['stop moves',['performanceStop']],
   ['start',['start']],['play',['start']],['stop',['stop']],['take now',['cut']],['take it live',['cut']],
   ['take live',['cut']],['cancel cue',['cancel']],['blackout',['blackout',true]],
   ['restore picture',['blackout',false]],['mute',['mute',true]],['unmute',['mute',false]],
   ['show a',['preview',0]],['show b',['preview',1]],['mix both',['preview',.5]]
 ])
 const parts=text.toLowerCase().replace(/[.!?]+$/,'').split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b)\s*/).filter(Boolean)
 if(!parts.length||parts.length>10)throw Error('Use one to ten commands')
 let side
 const steps=parts.map(part=>{
   if(part==='take next bar')return ['arm',undefined,'bar']
   const movement=part.match(/^(play path|section|copy to path|launch tape) (\d{1,2})$/)
   if(movement)return [({'play path':'gesturePlay',section:'scoreSection','copy to path':'scoreHarvest','launch tape':'tapeLaunch'})[movement[1]],+movement[2]]
   if(aliases.has(part))return aliases.get(part)
   const m=part.match(/^(?:put )?(living ink|pigment field|solar tide) on (?:channel )?([ab])$/)
   if(m){
     side=m[2]
     return ['channel',{side,id:({'living ink':'ink','pigment field':'field','solar tide':'tide'})[m[1]]}]
   }
   const mix=part.match(/^(?:mix|crossfade)(?: to)? (\d{1,3})(?:%| percent)?$/)
   if(mix&&+mix[1]<=100)return ['mix',+mix[1]/100]
   const morph=part.match(/^(?:set )?([ab]) (?:to )?(music|manual|2 bars|4 bars|8 bars|16 bars)$/)
   if(morph)return ['cycle',morph[1],morph[2]]
   if(part==='slow it down'&&side)return ['cycle',side,'16 bars']
   throw Error('Unknown shortcut · try “Put Living Ink on A, slow it down and take it live”')
 })
 const permit=tools.discover().allowed
 if(!steps.every(([a])=>permit.includes(a==='cycle'?'stageInk':a)))throw Error('Choose Full control for live changes')
 let result
 for(const [action,value,rate] of steps){
   if(rate==='bar')await send('quantize',4)
   if(action==='cycle'){
     const s=tools.read(),fx=value==='a'?s.work.fxA:s.work.fx
     result=await send('stageInk',{side:value,fx:{...fx,enabled:true,cycle:rate==='music'?'music':parseInt(rate)||0}})
   }else result=await send(action,value)
 }
 return result.detail||'Done'
}
