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
<label><input type="checkbox" id="lauto" checked> Build and run automatically</label>
<label><input type="checkbox" id="lvoiceSend" checked> Send dictation when I finish</label>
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
  if(!on){active?.abort();stopRecording(false);window.speechSynthesis?.cancel();}
}
toggle.onclick=()=>setPanel(side.hidden);$("lclose").onclick=()=>setPanel(false);
setPanel(true);
function welcome(){
  message("Luna","Describe what you want to make. Try “Draw a green spiral that plays a rising melody.” I’ll build and check it in SIMON.");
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
  input.disabled=!!job&&label!=="Thinking…";$("lcontext").disabled=!!job;$("lauto").disabled=!!job;$("lvoiceSend").disabled=!!job;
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
  const examples=photo?catalogue.examples:await ask({operation:"examples"});
  const tokens=str=>str.toLowerCase().match(/[a-z0-9]{3,}/g)||[];
  const terms=new Set(tokens(instruction));
  for(const [pattern,extra] of [
    [/spiral|circle|draw|star|flower|petal|radial|geometric|kaleido/i,"orbit draw circle petal"],
    [/melody|tune|music|chime|bass|beat|song|sound|bells/i,"bells tone music play"],
    [/forest|tree|fire|wood/i,"forest wood canopy"],
    [/birds?|flock|murmur/i,"murmuration flock"],
    [/graph|chart|plot|chaos|logistic/i,"twins logistic series"],
    [/probab|odds|dice|chance/i,"binomial dice"],
    [/charcoal|wash|watercolo|graphite|pigment/i,"pigment"],
    [/print|etch|hatch|illustration|engraving/i,"press ink print"],
    [/optical|moire|interference/i,"optics"],
    [/photo|exposure|montage/i,"blend montage"],
    [/swarm|synchron|firefl/i,"fireflies synchrony"]
  ])if(pattern.test(instruction))for(const word of tokens(extra))terms.add(word);
  const score=str=>tokens(str).reduce((sum,t)=>sum+Number(terms.has(t)),0);
  const ranked=examples.map(e=>({e,weight:score([e.id,e.title,...(e.techniques||[])].join(" "))}))
    .filter(x=>x.weight>0).sort((a,b)=>b.weight-a.weight);
  const samples=[];
  for(const {e} of ranked.slice(0,4)){
    const example=photo?e:await ask({operation:"example",id:e.id});
    if(example.source?.length<=3600 && example.source!==s.source)samples.push(example.source);
    if(samples.length===2)break;
  }
  const reference=samples.join(" ");
  const priority=n=>score(n)*10+(reference.includes(n+"(")?6:0)+(s.source.includes(n+"(")?3:0);
  const signatures=[...entries].sort((a,b)=>priority(b.name)-priority(a.name)).slice(0,28)
    .map(c=>(c.signature||c.name+"("+c.parameters.map(p=>p.name).join(",")+")")+" "+(c.summary||c.description||"").slice(0,110))
    .join("\n").slice(0,6500);
  const last=photo?null:await ask({operation:"result"});
  const summary=photo?{hasA:!!s.before,hasB:!!s.second,median:s.after?.median}:
    {notes:s.notes,shapes:s.shapes,parameters:s.parameters,output:JSON.stringify(last?.value??null).slice(0,900)};
  const err=photo?$("status").textContent:document.querySelector("#log .err:last-child")?.textContent||"";
  return {workspace:s.workspace,source:s.source,summary,diagnostic:err.slice(0,600),names:entries.map(e=>e.name),signatures,samples};
}
async function checkEdit(s,answer,signal){
  const {find,replace}=answer;
  if(!find&&!replace)return {failure:"Missing programme. Supply the requested SIMON source in replace."};
  let start=0,end=s.source.length;
  if(find){
    start=s.source.indexOf(find);end=start+find.length;
    if(start<0||s.source.lastIndexOf(find)!==start)return {failure:"Match not unique. Use more surrounding source or replace the full programme."};
  }
  const draft=s.source.slice(0,start)+replace+s.source.slice(end);
  if(draft===s.source)return {failure:"No change. Implement the request."};
  if(!await matches(s))throw Error("Draft changed. I kept your latest version.");
  const photo=s.workspace==="darkroom",api=photo?simon.darkroom.request:ask;
  const req=photo?{expectedRevision:s.revision,draftVersion:s.draftVersion,edit:{start,end,insert:replace}}:
    {expectedRevision:s.revision,version:s.draftVersion,edits:[{start,end,insert:replace}]};
  signal.throwIfAborted();
  const trial=await api({...req,operation:"preview"});
  signal.throwIfAborted();
  if(trial.status!=="ok"){
    if(["BUSY","STALE_DRAFT","STALE_REVISION","NO_IMAGE","CANCELLED","TIMEOUT"].includes(trial.error?.code))
      throw Error(describe(trial));
    return {failure:describe(trial),draft};
  }
  return {draft,async apply(){
    if(!await matches(s))throw Error("Draft changed. I kept your latest version.");
    signal.throwIfAborted();
    const result=await api({...req,operation:photo?"run":"patch"});
    if(result.status!=="ok")throw Error(describe(result));
    return photo?"New proof ready.":"Built and running. Undo is available.";
  }};
}
async function deliver(card,s,answer,edit,auto){
  const detail=document.createElement("details"),label=document.createElement("summary"),pre=document.createElement("pre");
  label.textContent="View programme";pre.textContent=edit.draft;detail.append(label,pre);card.append(detail);
  const clean=s.source===s.accepted?.replace(/\r\n?/g,"\n")||!s.source.trim()||
    (s.workspace==="darkroom"&&!s.accepted&&$("drRecipe").selectedIndex>=0);
  if(auto && answer.intent==="build" && clean){
    notice.textContent=await edit.apply();
    return;
  }
  const button=document.createElement("button");
  proposal=button;button.textContent="Apply and run";card.append(button);
  button.onclick=async()=>{
    if(active||button!==proposal)return;
    discard();
    try{notice.textContent=await edit.apply();button.textContent="Applied ✓";}
    catch(e){button.textContent="Edit rejected";notice.textContent=e.message;}
  };
  notice.textContent=clean?"Checked by SIMON. Ready to apply.":"You have unrun edits. Review before replacing them.";
}
async function send(){
  const instruction=input.value.trim();if(!instruction||active)return;
  const job=new AbortController();busy(job,"Thinking…");discard();
  const share=$("lcontext").checked,auto=$("lauto").checked;
  input.value="";notice.textContent="";message("You",instruction);
  try{
    const s=await snapshot();
    const info=share?await context(s,instruction):null;
    let repair,answer,edit;
    for(let pass=0;pass<3;pass++){
      if(pass){
        if(!await matches(s))throw Error("Draft changed. I kept your latest version.");
        busy(job,"Fixing "+pass+"/2");
      }
      answer=await post("/ask",{instruction,context:info,history:history.slice(-6),repair},job.signal);
      job.signal.throwIfAborted();
      if(!share||answer.intent==="answer"){edit=null;break;}
      busy(job,"Checking…");
      edit=await checkEdit(s,answer,job.signal);
      if(!edit.failure)break;
      repair={diagnostic:edit.failure,failedSource:(edit.draft||answer.replace).slice(0,6200)};
    }
    if(edit?.failure)throw Error("SIMON could not verify the change. "+edit.failure);
    const card=message("Luna",answer.reply);card.dataset.model=answer.model;
    if(edit)await deliver(card,s,answer,edit,auto);
    history.push({instruction,reply:answer.reply.slice(0,1600),outcome:notice.textContent,...(proposal?{pendingSource:edit.draft.slice(0,3000)}:{})});
    history=history.slice(-6);speak(answer.reply);chat.scrollTop=chat.scrollHeight;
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
    if(!keep){notice.textContent="Recording discarded.";return;}
    busy(r.job,"Transcribing…");
    const result=await post("/speech",new Blob(r.chunks),r.job.signal);
    const prefix=input.value;
    const fill=phrase=>{input.value=(prefix+" "+phrase).trim().slice(0,4096);};
    fill(result.text);
    if($("lvoiceSend").checked&&keep==="finish"){queueMicrotask(send);return;}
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
  if(recording)return stopRecording("finish");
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
    mic.textContent=$("lvoiceSend").checked?"Finish and send":"Finish";busy(job,"Listening");
    notice.textContent=$("lvoiceSend").checked?"Speak now. Finish and send shares the words with Luna.":"Speak now. Finish within 30 seconds.";
  }catch(e){
    stream?.getTracks().forEach(t=>t.stop());ctx?.close().catch(()=>{});
    notice.textContent=job.signal.aborted?"Cancelled.":"Mic unavailable. Check Chrome microphone permission or use Win + H.";
    busy(null);
  }
};
window.addEventListener("pagehide",()=>{active?.abort();stopRecording(false);});
})();