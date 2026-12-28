import {validCommand} from './contract.mjs'

// Never forward raw media, user filenames, terminal history or the operator port.
function context(s,spec,instruction){
 const commands=Object.fromEntries(Object.entries(spec.commands).filter(([,kind])=>!['files','track','localFile'].includes(kind)))
 const {access,techniques,cycles,film,hand,terminal}=spec
 const {live,work,grid,artTarget,filmTarget,editSide,mix,previewMix,muted,black,running,beat,frozen,sound}=s
 const {on,fx,auto,response}=s.visualiser
 const studio=s.studio&&{...s.studio,keyboard:{...s.studio.keyboard,input:undefined,selected:!!s.studio.keyboard?.input}}
 const byName=list=>Object.fromEntries((list||[]).map((name,id)=>[name,id]))
 const indexes={space:byName(studio?.spaces),src:byName(spec.patch?.inputs),dest:byName(spec.patch?.outputs)}
 indexes.panel=Object.fromEntries((studio?.panels||[]).map(p=>[p.name.split(' · ')[0],p.id]))
 indexes.returns=s.mixer?.slots?.map(({type},slot)=>({slot,type:spec.mixer?.types[type]}))
 const stackable=studio?.open&&!s.patch?.locked?studio.panels?.filter(p=>!p.group&&!p.lock):[]
 const docking={id:stackable?.filter(p=>!p.stack).map(p=>p.id),with:stackable?.filter(p=>!p.hide).map(p=>p.id)}
 const routes=s.patch?.trace?.map(({destination,normal,mode,links},dest)=>({
   dest,destination,normal,mode,links,canReplace:!s.patch.locked
 }))
 return {instruction,indexes,docking,diagnostics:spec.diagnostics,colourSpec:spec.colour,mixerSpec:spec.mixer,resonatorSpec:spec.resonator&&{patches:spec.resonator.patches,macros:spec.resonator.macros,actions:spec.resonator.actions},panelSpec:spec.panel,patchSpec:spec.patch,performanceSpec:spec.performance,grooveSpec:spec.groove,access,commands,techniques,cycles,film,hand,terminal,
   state:{colour:s.colour,mixer:s.mixer,resonator:s.resonator,studio,patch:s.patch&&{...s.patch,trace:routes},performance:s.performance,tape:s.tape,groove:s.groove,transition:s.transition,detectedBpm:s.visualiser.groove?.bpm,live,work,grid,artTarget,filmTarget,editSide,mix,previewMix,muted,black,running,beat,frozen,sound,
     queued:!!s.pending,slots:s.slots.map(Boolean),visualiser:{on,fx,auto,response},
     materials:s.materials.map(({id,kind,frames})=>({id,kind,frames}))}}
}

function prepare(plan,commands,s){
 if(!Array.isArray(plan?.steps)||plan.steps.length>16||typeof plan.reply!=='string')throw Error('Invalid plan')
 const fx={a:s.work.fxA,b:s.work.fx}
 return plan.steps.map(({action,valueJson})=>{
   if(typeof action!=='string'||!Object.hasOwn(commands,action))throw Error('Unavailable action · '+action)
   if(typeof valueJson!=='string'||valueJson.length>4096)throw Error('Invalid argument')
   let value=JSON.parse(valueJson)
   if(commands[action]==='none'&&value===null)value=undefined
   if(action==='stageInk'){
     const {side,fx:patch}=value
     if(!Object.hasOwn(fx,side)||!patch||!Object.keys(patch).length||
        Object.keys(patch).some(k=>!Object.hasOwn(fx[side],k)))throw Error('Invalid Ink settings')
     fx[side]={...fx[side],enabled:true,...patch}
     value={side,fx:fx[side]}
   }
   if(action==='simon'?typeof value!=='string':!validCommand(action,value))throw Error('Invalid value for '+action)
   return {action,value}
 })
}

export async function planInstruction({text,tools,signal}){
 const initial=tools.read(),input=context(initial,tools.discover(),text)
 const res=await fetch('/agent/plan',{method:'POST',headers:{'Content-Type':'application/json','X-POST-Operator':'1'},
   body:JSON.stringify(input),signal,cache:'no-store',redirect:'error'})
 if(!res.ok)throw Error(({401:'Check the host API key',402:'POST session budget reached',404:'GPT-6 Luna unavailable for this API project',403:'Access refused',429:'Busy or rate limited',503:'Set OPENAI_API_KEY and restart POST',504:'Request timed out'})[res.status]||'No usable plan · '+res.status)
 const plan=await res.json()
 if(input.access==='diagnose'){
   if(signal.aborted)throw Error('Cancelled')
   if(!Array.isArray(plan.steps)||plan.steps.length||typeof plan.reply!=='string')throw Error('Debug is read-only · no changes made')
   return plan.reply||'No diagnosis returned'
 }
 const steps=prepare(plan,input.commands,initial)
 if(!steps.length)return plan.reply||'No changes'
 // Some desk selectors and cue edits do not bump the live graph revision.
 const deskKey=x=>JSON.stringify([x.colour,x.mixer,x.studio?.space,x.studio?.panels,x.pending,x.grid,x.editSide,x.artTarget,x.filmTarget,x.visualiser.on,x.visualiser.auto,x.slots,x.soundSelection,x.performance?.paths,x.performance?.marks,x.performance?.section,x.performance?.loop,x.performance?.recording,x.tape?.slot,x.tape?.occupied])
 if(signal.aborted)throw Error('Cancelled')
 if(deskKey(initial)!==deskKey(tools.read()))throw Error('Desk changed · ask again')
 let expected=initial
 const applied=[]
 for(const {action,value} of steps){
   if(signal.aborted)throw Error('Cancelled')
   const s=tools.read()
   if(expected.rev!==s.rev||expected.workRevision!==s.workRevision)throw Error('Desk changed · stopped after '+applied.length+' steps')
   const r=await tools.run({version:1,action,value,expectedRevision:s.rev,expectedWorkRevision:s.workRevision})
   if(r.result!=='applied')throw Error('Stopped after '+applied.length+' steps · '+r.detail)
   applied.push(action+(r.detail?' · '+r.detail:''))
   expected={rev:r.revision??s.rev,workRevision:r.workRevision??s.workRevision}
 }
 return applied.join(' → ')
}
