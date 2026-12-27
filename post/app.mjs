import {parse,incomplete,grant,format} from './model.mjs'
const $=id=>document.getElementById(id)
const input=$('prompt'), log=$('log'), run=$('run'), stop=$('stop'), control=$('control')
let worker, session, incarnation, revision, seq=0, pending, timer, definitions=[]
let peer, port, lease, watch, version=0, cursor=0, ready=false, paired=false
const history=[]
function status(message){ $('state').textContent=message }
function refresh(){
  input.readOnly=!!lease || !!pending
  run.disabled=!ready || !!pending || !!lease
  stop.disabled=!pending || pending.internal
  control.disabled=!lease && (!paired || run.disabled)
  control.textContent=lease?'Take back control':'Hand over prompt'
  $('pair').disabled=!!lease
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
  if (!lease && !pending) { input.value=s; input.focus() }
}
function record(job,r){
  const article=element('article','',log)
  article.dataset.error=String(r.status!=='ok')
  element('small',(job.assistant?.name??(job.remote?'Test harness':'You'))+'  ·  '+r.operation,article)
  element('code',job.source,article)
  const out=job.source.trim().startsWith(':type ') && r.status==='ok' ? r.typeString||'Unknown type' : format(r).slice(0,65536)
  element('strong',r.typeString||r.status,article)
  element('pre',out,article)
  const v=r.value, view=r.presentation
  if (view?.valid && view.renderPermitted && view.mechanisms.includes('list') &&
      Array.isArray(v) && v.length>0 && v.length<=64 && v.every(x=>Number.isFinite(x) && x>=0)) {
    const bars=element('div','',article)
    bars.className='bars'
    bars.setAttribute('aria-hidden','true')
    const peak=Math.max(...v)||1
    for(const n of v) element('i','',bars).style.height=(100*(n/peak))+'%'
  }
  for (const [name,action] of [['Edit',()=>draft(job.source)],['Copy input',()=>navigator.clipboard.writeText(job.source)],['Copy result',()=>navigator.clipboard.writeText(out)]]) {
    element('button',name,article).onclick=async()=>{try{await action()}catch{status('Select the text to copy it manually.')}}
  }
  const details=element('details','',article)
  element('summary','Execution details',details)
  element('pre',JSON.stringify({revision:r.revision,metrics:r.metrics},null,2),details)
  history.push(job.source)
  if(history.length>64){ history.shift(); log.querySelector('article').remove() }
  cursor=history.length
  $('filter').value=''
  $('filter').oninput()
  log.scrollTop=log.scrollHeight
}
$('filter').oninput=()=>{
  const q=$('filter').value.toLowerCase()
  for(const item of log.querySelectorAll('article')) item.hidden=!item.textContent.toLowerCase().includes(q)
}
function send(operation,args,source='',internal=false,assistant=null){
  const requestId=String(++seq)
  pending={source,internal,requestId,remote:!!lease,assistant}
  refresh()
  timer=setTimeout(()=>failed('Time limit reached'),internal?5000:1000)
  worker.postMessage({operation,arguments:args,requestId,requestSeq:seq,sessionId:session,
    expectedRevision:revision,expectedIncarnationId:incarnation})
}
function failed(reason){
  pending?.assistant?.finish({result:'refused',detail:reason})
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
      if(job.assistant){
        job.assistant.finish({result:r.status==='ok'?'applied':'refused',type:r.typeString,
          detail:String(format(r)??r.status).slice(0,4096),value:Number.isFinite(r.value)?r.value:undefined})
      }else if(r.status==='ok') input.value=''
      if(job.remote) reply({status:r.status,type:r.typeString,result:format(r).slice(0,8192),
        diagnostics:r.diagnostics?.slice(0,4).map(d=>({code:d.code,message:d.message.slice(0,512)}))})
    }
    refresh()
    status(lease?'Test harness controls the prompt':job.internal && reason?reason+' · Session reopened from last definitions':'Your prompt')
    if(!lease&&!job.assistant) input.focus()
  }
  send('open',{profile:'pure',withStdlib:true},'',true)
}
// Only for the enclosing POST host. Reuse the existing pure worker and
// session, without writing to the operator's draft or borrowing its lease.
if(window!==window.top)Object.defineProperty(window,'postExpression',{value:(name,text,signal,full)=>{
  const no=detail=>({result:'refused',detail})
  if(!ready||pending||lease||signal.aborted)return no('Terminal busy or disconnected')
  if(typeof text!=='string'||text.length>4096)return no('Expected a short SIMON expression')
  let op,args
  try{[op,args]=parse(text)}catch(e){return no(e.message)}
  if(!full&&!['eval','check','describe'].includes(op))return no('Use a pure expression, :check or :describe')
  return new Promise(resolve=>{
    const cancel=()=>{if(pending?.assistant===job)failed('Assistant cancelled')}
    const job={name,finish(data){signal.removeEventListener('abort',cancel);resolve(data)}}
    signal.addEventListener('abort',cancel,{once:true})
    send(op,args,text,false,job)
  })
}})
function submit(remote=false){
  if(!ready || pending || remote!==!!lease) return
  try {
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
  if(e.key==='Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || (!input.value.includes('\n') && !incomplete(input.value)))){
    e.preventDefault();submit()
  }
  if(e.altKey && ['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault()
    cursor=Math.max(0,Math.min(history.length,cursor+(e.key==='ArrowUp'?-1:1)))
    draft(history[cursor]??'')
  }
}
function live(){return lease?.alive(performance.now()) && peer && !peer.closed}
function reply(data){
  port?.postMessage({version,revision,...data})
}
function revoke(){
  lease?.revoke()
  lease=null
  clearInterval(watch)
  port?.close()
  port=null
  paired=false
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
  if(lease || !peer || peer.closed) return revoke()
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
  peer.postMessage('post-grant',location.origin,[channel.port2])
  reply({draft:input.value.slice(0,4096),symbols:definitions.map(d=>d.name)})
  watch=setInterval(()=>{if(!live()) revoke()},250)
  status('Test harness controls the prompt · Esc to reclaim')
  refresh()
}
window.addEventListener('keydown',e=>{if(e.key==='Escape' && lease) revoke()})
window.addEventListener('pagehide',()=>{clearTimeout(timer);pending=null;revoke();worker?.terminate()})
window.addEventListener('pageshow',e=>{if(e.persisted) boot()})
boot()
