import {drawing,source,render} from './studio.mjs'
let picture, lastScene
import {conversation} from './conversation.mjs'
import {parse,incomplete,grant,format} from './model.mjs'
const $=id=>document.getElementById(id)
const input=$('prompt'), log=$('log'), run=$('run'), stop=$('stop'), control=$('control')
let worker, session, incarnation, revision, seq=0, pending, timer, definitions=[]
let peer, port, lease, watch, version=0, cursor=0, ready=false, paired=false
const history=[]
let assistant=null
const chat=conversation({input,run,log,status,draft,
 preview:(v,question)=>{
   if(lease||pending)return false
   const expr=source(v)
   if(expr.length>32000)return false
   send('eval',{expr},expr,false,question,true);return true
 },
 busy:()=>!!pending||!!lease,
 snapshot:()=>({session,revision,version,layout:$('layout').value,
   engine:'SIMON · checked scene preview',scene:lastScene?.elements.length<=12?JSON.stringify(lastScene).slice(0,3500):undefined,definitions:definitions.slice(0,16).map(d=>({name:d.name.slice(0,64),source:d.source.slice(0,320)})),
   totalDefinitions:definitions.length}),
 connect(name,grant){
   if(lease)revoke()
   assistant={name,grant}
   peer=null;paired=true
   $('pair').disabled=true
   status('@'+name+' connected · Questions share up to 16 definitions and selected results. Handover also shares your draft.')
   refresh()
 },
 disconnect(){if(assistant){assistant=null;revoke()}}
})
function status(message){ $('state').textContent=message }
function refresh(){
  input.readOnly=!!lease || !!pending
  run.disabled=!ready || !!pending || !!lease
  stop.disabled=!pending || pending.internal
  control.disabled=!lease && (!paired || run.disabled)
  control.textContent=lease?'Take back control':'Hand over prompt'
  $('pair').disabled=!!lease||!!assistant
  chat.update()
}
function layout(){
  const mode=$('layout').value
  document.querySelector('main').dataset.mode=mode
  document.querySelector('aside').hidden=mode==='Terminal'
  try { localStorage.setItem('post.layout',mode) } catch {}
}
try { const mode=localStorage.getItem('post.layout')
  if (['Terminal','Split','Stacked'].includes(mode)) $('layout').value=mode
} catch {}
$('layout').onchange=layout
layout()
function element(tag,text,parent){
  const e=document.createElement(tag)
  e.textContent=text
  parent.append(e)
  return e
}
function draft(s){
  if (!lease && !pending) { input.value=s; chat.update();input.focus() }
}
function record(job,r){
  log.querySelectorAll(':scope > h1,:scope > p,:scope > button').forEach(e=>e.remove())
  const article=element('article','',log)
  article.dataset.error=String(r.status!=='ok')
  element('small',(job.remote?(assistant?.name||'Test harness'):'You')+'  ·  '+(r.operation==='eval'?'SIMON':r.operation),article)
  element('code',job.preserve&&image?'Pi · Drawing':job.label||(r.presentation?.role==='scene'?'Scene':job.source),article)
  const out=job.source.trim().startsWith(':type ') && r.status==='ok' ? r.typeString||'Unknown type' : format(r).slice(0,65536)
  const image=render(r.value,r.presentation)
  if(image){
    article.append(image)
    lastScene=r.value
    picture=job.label?r.value:null
  }
  const extras=element('details','',article)
  element('summary',image?'Source & data':'Details',extras)
  if(job.preserve)element('p',job.label,extras)
  if(job.label||r.presentation?.role==='scene')element('code',job.source,extras)
  const host=image?extras:article
  element('strong',r.status==='ok'?r.typeString||'Saved':'Check the expression',host)
  element('pre',out,host)
  const v=r.value, view=r.presentation
  if (view?.valid && view.renderPermitted && view.mechanisms.includes('list') &&
      Array.isArray(v) && v.length>0 && v.length<=64 && v.every(x=>Number.isFinite(x) && x>=0)) {
    const bars=element('div','',article)
    bars.className='bars'
    bars.setAttribute('aria-hidden','true')
    const peak=Math.max(...v)||1
    for(const n of v) element('i','',bars).style.height=(100*(n/peak))+'%'
  }
  chat.select(element('button','Select',article),{revision:r.revision,source:job.source.slice(0,512),result:out.slice(0,1024),type:r.typeString?.slice(0,80),role:r.presentation?.role,status:r.status})
  article.append(extras)
  for (const [name,action] of [['Edit',()=>draft(job.source)],['Copy input',()=>navigator.clipboard.writeText(job.source)],['Copy result',()=>navigator.clipboard.writeText(out)]]) {
    element('button',name,extras).onclick=async()=>{try{await action()}catch{status('Select the text to copy it manually.')}}
  }
  const details=element('details','',extras)
  element('summary','Execution details',details)
  element('pre',JSON.stringify({revision:r.revision,metrics:r.metrics},null,2),details)
  history.push(job.label||job.source)
  if(history.length>64){ history.shift(); const row=log.querySelector('article');chat.forget(row);row.remove() }
  cursor=history.length
  $('filter').value=''
  $('filter').oninput()
  log.scrollTop=log.scrollHeight
  if(image)image.scrollIntoView({block:'nearest'})
}
$('filter').oninput=()=>{
  const q=$('filter').value.toLowerCase()
  for(const item of log.querySelectorAll('article')) item.hidden=!item.textContent.toLowerCase().includes(q)
}
function send(operation,args,source='',internal=false,label='',preserve=false){
  const requestId=String(++seq)
  pending={source,label,preserve,internal,requestId,remote:!!lease}
  refresh()
  timer=setTimeout(()=>failed('Time limit reached'),internal?5000:1000)
  worker.postMessage({operation,arguments:args,requestId,requestSeq:seq,sessionId:session,
    expectedRevision:revision,expectedIncarnationId:incarnation})
}
function failed(reason){
  const retry=pending && !pending.internal
  clearTimeout(timer)
  worker?.terminate()
  pending=null
  ready=false
  revoke()
  if(retry) boot(reason)
  else {status(reason+'. Session unavailable.');refresh()}
}
function boot(reason=''){
  session='post-'+crypto.randomUUID()
  revision=incarnation=undefined
  const current=worker=new Worker('../exhibit/repl-worker.bundle.js',{type:'module'})
  current.onerror=()=>{if(current===worker) failed('Worker unavailable. Build the exhibit first')}
  current.onmessage=({data:r})=>{
    if(worker!==current || !pending || r.requestId!==pending.requestId) return
    if(pending.remote && !live()) return revoke()
    clearTimeout(timer)
    const job=pending
    pending=null
    if(job.internal && r.status!=='ok') return failed(format(r))
    if(r.status==='ok'){
      revision=r.revision
      incarnation=r.incarnationId??incarnation
      if(r.operation==='open' && definitions.length) return send('restore',{definitions},'',true)
      if(r.definitions && ['open','restore','define','replace','undo','redo','delete'].includes(r.operation)) definitions=r.definitions
      $('defs').textContent=definitions.map(d=>d.source).join('\n\n')||'No definitions yet'
    }
    ready=true
    version++
    if(!job.internal){
      record(job,r)
      if(r.status==='ok'&&!job.preserve) input.value=''
      if(job.remote) reply({status:r.status,type:r.typeString,result:format(r).slice(0,8192),
        diagnostics:r.diagnostics?.slice(0,4).map(d=>({code:d.code,message:d.message.slice(0,512)}))})
    }
    refresh()
    status(lease?(assistant?.name||'Test harness')+' controls the prompt':job.internal && reason?reason+' · Session reopened from last definitions':'Your prompt')
    if(!lease) input.focus()
  }
  send('open',{profile:'exhibit',withStdlib:true},'',true)
}
function submit(remote=false){
  if(!ready || pending || remote!==!!lease) return
  try {
    chat.cancel()
    if(!remote && chat.route())return chat.ask()
    if(!remote){
      const s=input.value.trim()
      const art=drawing(s,picture)
      if(art){
        const expr=source(art)
        return send('eval',{expr},expr,false,s)
      }

    }
    const [op,args]=parse(input.value)
    if(remote && !['eval','check','describe','inspect'].includes(op)) throw Error('Pure expressions and discovery only.')
    send(op,args,input.value)
  } catch(e){status(e.message);if(remote) reply({error:e.message})}
}
run.onclick=()=>submit()
stop.onclick=()=>failed('Stopped')
for(const b of document.querySelectorAll('[data-code]')) b.onclick=()=>draft(b.dataset.code)
input.onkeydown=e=>{
  if(input.readOnly || e.isComposing) return
  if(e.key==='Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || (!input.value.includes('\n') && (chat.route()||!incomplete(input.value))))){
    e.preventDefault();submit()
  }
  if(e.altKey && ['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault()
    cursor=Math.max(0,Math.min(history.length,cursor+(e.key==='ArrowUp'?-1:1)))
    draft(history[cursor]??'')
  }
}
function live(){return lease?.alive(performance.now()) && (!!assistant || (peer && !peer.closed))}
function reply(data){
  port?.postMessage({version,revision,...data})
}
function revoke(){
  lease?.revoke()
  lease=null
  clearInterval(watch)
  port?.close()
  port=null
  paired=!!assistant
  if(pending?.remote) return failed('Assistant interrupted')
  refresh()
  status('Your prompt')
  input.focus()
}
$('pair').onclick=()=>{
  paired=false
  refresh()
  peer=window.open('./harness.html','_blank','popup,width=490,height=600')
  if(!peer) status('Allow the local test window to connect.')
}
window.addEventListener('message',e=>{
  if(peer && e.source===peer && e.origin===location.origin && e.data==='post-ready' && !lease){
    paired=true
    status('Local test harness connected · handover permits 12 pure requests for 90 seconds')
    refresh()
  }
})
control.onclick=()=>{
  if(lease || (!assistant && (!peer || peer.closed))) return revoke()
  chat.cancel()
  const channel=new MessageChannel()
  let painted=false
  const current=port=channel.port1
  lease=grant(performance.now())
  port.onmessage=({data:m})=>{
    if(current!==port) return
    if(!live()) return revoke()
    if(pending || !lease.accept(m,performance.now(),version)) return reply({error:'Busy, stale or denied'})
    if(m.op==='release') return revoke()
    if(m.op==='draft'){
      painted=false
      input.value=m.text
      version++
      // Acknowledge after a rendering opportunity so a fast peer cannot hide the edit.
      const v=version
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(port===current && live() && v===version){painted=true;reply({draft:input.value})}
      }))
    }
    if(m.op==='inspect') reply({draft:input.value.slice(0,4096),symbols:definitions.map(d=>d.name)})
    if(m.op==='submit') {
      if(!painted) return reply({error:'Send a draft and wait for acknowledgement first'})
      painted=false
      submit(true)
    }
  }
  if(assistant)assistant.grant(channel.port2,{version,revision})
  else peer.postMessage('post-grant',location.origin,[channel.port2])
  reply({draft:input.value.slice(0,4096),symbols:definitions.map(d=>d.name)})
  watch=setInterval(()=>{if(!live()) revoke()},250)
  status((assistant?.name||'Test harness')+' controls the prompt · Esc to reclaim')
  refresh()
}
window.addEventListener('keydown',e=>{if(e.key==='Escape' && lease) revoke()})
window.addEventListener('pagehide',()=>{clearTimeout(timer);pending=null;revoke();worker?.terminate()})
window.addEventListener('pageshow',e=>{if(e.persisted) boot()})
boot()
