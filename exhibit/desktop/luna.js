(()=>{
"use strict";
const token=document.currentScript.dataset.session;
document.currentScript.removeAttribute("data-session");
const $=id=>document.getElementById(id), ask=window.simon.request;
const toggle=document.createElement("button");
toggle.id="lunaToggle";toggle.textContent="Luna";
$("drLaunch").before(toggle);
const side=document.createElement("aside");side.id="luna";
side.innerHTML=`<div class="ltop"><strong>Luna</strong><span id="lstatus" role="status">Connecting…</span>
<button id="lclear">Clear</button><button id="lclose" aria-label="Hide Luna">×</button></div>
<div id="lchat" role="log" aria-live="polite"></div>
<div class="lbottom">
<label><input type="checkbox" id="lcontext" checked> Include code and result summary</label>
<label><input type="checkbox" id="lspeak"> Read replies aloud</label>
<div id="lnotice" role="status"></div>
<input id="ltext" autocomplete="off" maxlength="4096" aria-label="Message Luna" placeholder="Ask Luna about your programme…">
<div class="lbuttons"><button id="lmic">Mic</button><button id="lcancel" hidden>Cancel</button><button id="lsend">Send ↵</button></div>
<small>Mic stays local. Send shares text with the Business API. API usage may be billed.</small>
</div>`;
document.body.append(side);
const chat=$("lchat"),input=$("ltext"),notice=$("lnotice"),mic=$("lmic"),status=$("lstatus");
let history=[],active=null,recording=null,proposal=null,configured=false;
function message(label,text){
  const card=document.createElement("article"),head=document.createElement("b"),p=document.createElement("div");
  head.textContent=label;p.textContent=text;card.append(head,p);
  chat.append(card);if(chat.children.length>40)chat.firstChild.remove();
  chat.scrollTop=chat.scrollHeight;return card;
}
function setPanel(on){
  document.body.classList.toggle("withLuna",on);side.hidden=!on;
  toggle.setAttribute("aria-expanded",String(on));
  if(!on){if(status.textContent==="Starting mic…")active?.abort();stopRecording(false);window.speechSynthesis?.cancel();}
}
toggle.onclick=()=>setPanel(side.hidden);$("lclose").onclick=()=>setPanel(false);
setPanel(true);
function welcome(){
  message("Luna","Ask a question, or try “Change the colours in this sketch to warm autumn tones.” I’ll check edits in SIMON before you apply them.");
}
welcome();
async function post(path,data,signal){
  const binary=data instanceof Blob;
  const r=await fetch(path,{method:"POST",headers:{"X-Simon":token,"Content-Type":binary?"application/octet-stream":"application/json"},
    body:binary?data:JSON.stringify(data),signal});
  const json=await r.json();
  if(!r.ok)throw Error(json.error||"Reopen SIMON from the desktop shortcut.");
  return json;
}
async function ping(){
  try{
    const result=await post("/alive",{});configured=result.configured;
    if(!active)status.textContent=configured?"Business API":"No key";
  }catch{configured=false;status.textContent="Reopen SIMON";}
}
ping();setInterval(ping,30000);
function busy(job,label){
  active=job;status.textContent=label|| (configured?"Business API":"No key");
  $("lsend").disabled=!!job;mic.disabled=!!job&&label!=="Listening";
  $("lcancel").hidden=!job;$("lclear").disabled=!!job;
  input.disabled=!!job&&label!=="Thinking…";$("lcontext").disabled=!!job;
}
function discard(){
  if(proposal){proposal.disabled=true;proposal=null;}
}
$("lclear").onclick=()=>{
  history=[];chat.replaceChildren();discard();notice.textContent="";input.value="";
  window.speechSynthesis?.cancel();welcome();
};
$("lcontext").onchange=()=>{history=[];discard();notice.textContent="Conversation context reset.";};
$("lspeak").onchange=()=>{if(!$("lspeak").checked)window.speechSynthesis?.cancel();};
function speak(text){
  if(!$("lspeak").checked)return;
  const voice=window.speechSynthesis?.getVoices().find(v=>v.localService&&v.lang.startsWith("en"));
  if(!voice){notice.textContent="No local English voice available.";return;}
  const u=new SpeechSynthesisUtterance(text.slice(0,1600));u.voice=voice;
  speechSynthesis.cancel();speechSynthesis.speak(u);
}
function describe(result){
  const d=result.diagnostics?.[0];
  return d?"Line "+(d.span?.line??"?")+" — "+d.message:result.error?.message||result.status;
}
const snapshot=()=>ask({operation:"state"});
async function matches(s){
  const now=await snapshot();
  return s.workspace===now.workspace&&s.source===now.source&&s.revision===now.revision&&s.draftVersion===now.draftVersion;
}
async function context(s,instruction){
  const photo=s.workspace==="darkroom";
  const api=photo?simon.darkroom.request:ask;
  const catalogue=await api({operation:"catalog"});
  const entries=photo?catalogue.contracts:catalogue;
  const terms=(instruction+" "+s.source.slice(0,1600)).toLowerCase().match(/[a-z_]{4,}/g)||[];
  const score=n=>s.source.includes(n+"(")?100:terms.filter(t=>n.includes(t)).length;
  const names=entries.map(c=>c.name);
  const signatures=[...entries].sort((a,b)=>score(b.name)-score(a.name)).slice(0,18)
    .map(c=>c.signature||c.name+"("+c.parameters.map(p=>p.name).join(",")+")").join("\n").slice(0,4500);
  const last=photo?null:await ask({operation:"result"});
  const summary=photo?{hasA:!!s.before,hasB:!!s.second,median:s.after?.median}:
    {notes:s.notes,shapes:s.shapes,parameters:s.parameters,output:JSON.stringify(last?.value??null).slice(0,900)};
  const err=document.querySelector("#log .err:last-child")?.textContent||"";
  return {workspace:s.workspace,source:s.source,summary,diagnostic:err.slice(0,600),names,signatures};
}
async function propose(card,s,answer,signal){
  const {find,replace}=answer;
  if(!find&&!replace)return;
  let start=0,end=s.source.length;
  if(find){
    start=s.source.indexOf(find);end=start+find.length;
    if(start<0||s.source.lastIndexOf(find)!==start)throw Error("The proposed match was not unique. Ask Luna to try a larger selection.");
  }
  const draft=s.source.slice(0,start)+replace+s.source.slice(end);
  if(draft===s.source)return;
  const detail=document.createElement("details"),label=document.createElement("summary"),pre=document.createElement("pre");
  label.textContent="Review proposed programme";pre.textContent=draft;detail.append(label,pre);card.append(detail);
  if(!await matches(s))throw Error("Your draft changed. Ask again for this version.");
  const photo=s.workspace==="darkroom",api=photo?simon.darkroom.request:ask;
  const req=photo?{expectedRevision:s.revision,draftVersion:s.draftVersion,edit:{start,end,insert:replace}}:
    {expectedRevision:s.revision,version:s.draftVersion,edits:[{start,end,insert:replace}]};
  const trial=await api({...req,operation:"preview"});
  signal.throwIfAborted();
  if(trial.status!=="ok"){
    const reason=describe(trial);
    history.push({checkFailed:reason,proposed:draft.slice(0,2500)});
    throw Error("SIMON rejected the edit. "+reason+" Ask Luna to fix it.");
  }
  const button=document.createElement("button");
  proposal=button;button.textContent="Apply and run";card.append(button);
  button.onclick=async()=>{
    if(active||button!==proposal)return;
    discard();
    if(!await matches(s)){notice.textContent="Draft changed. Ask Luna again.";return;}
    const result=await api({...req,operation:photo?"run":"patch"});
    button.textContent=result.status==="ok"?"Applied ✓":"Edit rejected";
    notice.textContent=result.status==="ok"?"Applied. Undo is available.":describe(result);
  };
  notice.textContent="Checked by SIMON. Your draft is unchanged.";
  chat.scrollTop=chat.scrollHeight;
}
async function send(){
  const instruction=input.value.trim();if(!instruction||active)return;
  const job=new AbortController();busy(job,"Thinking…");discard();
  const share=$("lcontext").checked;
  input.value="";notice.textContent="";message("You",instruction);
  try{
    const s=await snapshot();
    const info=share?await context(s,instruction):null;
    const answer=await post("/ask",{instruction,context:info,history:history.slice(-6)},job.signal);
    job.signal.throwIfAborted();
    const card=message("Luna",answer.reply);card.dataset.model=answer.model;
    history.push({instruction,reply:answer.reply.slice(0,1600)});
    history=history.slice(-6);speak(answer.reply);
    if(share)await propose(card,s,answer,job.signal);
  }catch(e){
    notice.textContent=job.signal.aborted?"Cancelled.":e.message;
    if(!input.value)input.value=instruction;
  }finally{busy(null);input.focus();}
}
$("lsend").onclick=send;
input.onkeydown=e=>{e.stopPropagation();if(e.key==="Enter"&&!e.isComposing){e.preventDefault();send();}};
$("lcancel").onclick=()=>{active?.abort();stopRecording(false);};
async function stopRecording(keep){
  const r=recording;if(!r)return;
  recording=null;clearTimeout(r.timer);
  r.stream.getTracks().forEach(t=>t.stop());r.node.port.onmessage=null;
  r.node.disconnect();r.ctx.close().catch(()=>{});mic.textContent="Mic";
  try{
    if(!keep)return;
    busy(r.job,"Transcribing…");
    const result=await post("/speech",new Blob(r.chunks),r.job.signal);
    const prefix=input.value;
    const fill=phrase=>{input.value=(prefix+" "+phrase).trim().slice(0,4096);};
    fill(result.text);
    notice.textContent="Check the words, then press Send.";
    if(result.alternatives?.length){
      const options=document.createElement("select");
      options.setAttribute("aria-label","Other possible transcripts");
      options.style.cssText="width:100%;margin-top:5px";
      for(const phrase of [result.text,...result.alternatives])options.add(new Option(phrase));
      options.onchange=()=>{fill(options.value);input.focus();};
      notice.append(options);
    }
  }catch(e){notice.textContent=r.job.signal.aborted?"Cancelled.":e.message;}
  finally{busy(null);input.focus();}
}
mic.onclick=async()=>{
  if(recording)return stopRecording(true);
  if(active)return;
  const job=new AbortController();busy(job,"Starting mic…");notice.textContent="";
  window.speechSynthesis?.cancel();
  let stream,ctx;
  try{
    ctx=new AudioContext({sampleRate:16000});
    await ctx.resume();
    await ctx.audioWorklet.addModule("/mic.js");
    stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    job.signal.throwIfAborted();
    if(side.hidden)throw Error("Luna panel closed.");
    const node=new AudioWorkletNode(ctx,"voice-input");
    const chunks=[];node.port.onmessage=e=>chunks.push(e.data);
    ctx.createMediaStreamSource(stream).connect(node);node.connect(ctx.destination);
    recording={stream,node,ctx,chunks,job,timer:setTimeout(()=>stopRecording(true),30000)};
    mic.textContent="■ Finish";busy(job,"Listening");
    notice.textContent="Speak now. Finish within 30 seconds.";
  }catch(e){
    stream?.getTracks().forEach(t=>t.stop());ctx?.close().catch(()=>{});
    notice.textContent=job.signal.aborted?"Cancelled.":"Mic unavailable. Check Chrome microphone permission or use Win + H.";
    busy(null);
  }
};
window.addEventListener("pagehide",()=>{active?.abort();stopRecording(false);});
})();