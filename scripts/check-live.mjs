// Exercise the standalone file in a fresh browser profile. Requires Node 22+.
import { spawn } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser=[process.env.CHROME_PATH,"C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p&&existsSync(p));
if(!browser)throw Error("Set CHROME_PATH");
const profile=mkdtempSync(join(tmpdir(),"simon-test-"));
const pageUrl=pathToFileURL("exhibit/repl.html").href;
let chrome,ws;
try {
  // Launch Chrome with CDP on ephemeral port
  chrome = spawn(browser, [
    "--headless=new", "--disable-gpu", "--window-size=1440,900",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { windowsHide:true, stdio: ["ignore", "ignore", "pipe"] });
  let wsUrl = null;
  let stderrBuf = "";
  chrome.stderr.on("data", (d) => {
    stderrBuf += d.toString();
    const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf);
    if (m) wsUrl = m[1];
  });
  const waitStart = Date.now();
  while (!wsUrl && Date.now() - waitStart < 15000) await new Promise((r) => setTimeout(r, 100));
  if (!wsUrl) { console.error("Chrome did not report CDP endpoint", stderrBuf.slice(0, 1000)); throw Error("No browser"); }
  // CDP client
  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = (e) => rej(e); });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p.resolve(msg); }
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolveCdp, rejectCdp) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); rejectCdp(new Error(`CDP timeout ${method}`)); }, 30000);
    pending.set(id, { resolve: (m) => { clearTimeout(timer); if (m.error) rejectCdp(new Error(`${method}: ${m.error.message}`)); else resolveCdp(m.result); } });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await cdp("Target.createTarget", { url: pageUrl });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Runtime.enable", {}, sessionId);
  const consoleErrors = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params?.exceptionDetails?.text ?? "exception");
    if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") consoleErrors.push(JSON.stringify(msg.params.args));
  });
  const js=async expression=>{
    const r=await cdp("Runtime.evaluate",{expression,awaitPromise:true,userGesture:true,returnByValue:true},sessionId);
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);
    return r.result.value;
  };
  // Chrome may attach to about:blank before the standalone page commits.
  for(let i=0;i<150;i++){
    try{ if(await js("location.href")===pageUrl)break; }
    catch(e){if(!String(e).includes("context was destroyed"))throw e;}
    await new Promise(r=>setTimeout(r,50));
  }
  await js(`(async()=>{for(let i=0;i<100;i++){
    if(window.simon && (await simon.request({operation:"state"})).revision) return;
    await new Promise(r=>setTimeout(r,50));
  }throw Error(document.body.innerText.slice(-550))})()`);
  const result=await js(`(async()=>{
    const ask=simon.request, wait=ms=>new Promise(r=>setTimeout(r,ms)), state=()=>ask({operation:"state"});
    const first=await state(), svg=simon.svg();
    const report={initial:[first.shapes,first.notes],catalog:(await ask({operation:"catalog"})).length};
    const times=[];
    for(let i=0;i<21;i++){
      const r=await ask({operation:"eval",source:"melody"});
      if(r.status!=="ok")throw Error(JSON.stringify(r));
      times.push(r.ms);
    }
    times.sort((a,b)=>a-b);
    report.median=times[10];report.p95=times[19];
    const cart=await ask({operation:"cartridge"});
    report.cartridge=cart.json?.length??cart.error;
    // Tap the actual Web Audio graph during this isolated browser test.
    const connect=GainNode.prototype.connect, taps=[];
    GainNode.prototype.connect=function(dest){
      const a=this.context.createAnalyser();connect.call(this,a);taps.push(a);
      return connect.call(this,dest);
    };
    document.getElementById("play").click();
    await wait(350);
    report.peak=0;
    for(const a of taps){const data=new Float32Array(a.fftSize);a.getFloatTimeDomainData(data);report.peak=Math.max(report.peak,...data);}
    report.scheduled=(await state()).scheduled;
    const bad=await ask({operation:"run",source:"bad_name(123)"});
    report.edit=[bad.status,svg===simon.svg(),(await state()).playing];
    report.retained=bad.status!=="ok" && svg===simon.svg() && (await state()).playing;
    const spot=first.source.indexOf("17");
    const patch={operation:"patch",version:first.draftVersion,expectedRevision:first.revision,edits:[{start:spot,end:spot+2,insert:"71"}]};
    report.patch=(await ask(patch)).status;report.stale=(await ask(patch)).error?.code;
    await ask({operation:"stop"});
    const pending=ask({operation:"eval",source:"1 + 1"});await ask({operation:"cancel"});
    report.cancel=(await pending).error?.code;
    report.recovered=(await ask({operation:"eval",source:"1 + 2"})).value;
    report.overflow=document.documentElement.scrollWidth>innerWidth;
    report.demos=[];
    for(const i of [1,2,3,0]){
      const select=document.getElementById("examples"), rev=(await state()).revision;
      select.selectedIndex=i;select.dispatchEvent(new Event("change"));
      for(let j=0;j<60&&(await state()).revision===rev;j++)await wait(40);
      const s=await state();report.demos.push([s.shapes,s.notes]);
    }
    const selected=document.getElementById("examples");
    const before=(await state()).revision;
    selected.selectedIndex=4;selected.dispatchEvent(new Event("change"));
    for(let j=0;j<60&&(await state()).revision===before;j++)await wait(40);
    const line=await state(), artwork=simon.svg();
    await ask({operation:"run",source:line.source,parameters:{phase:2,turn:1}});
    report.plate=[line.shapes,artwork!==simon.svg(),document.querySelectorAll("#controls input").length];
    document.getElementById("resize").click();
    document.getElementById("width").value=512;
    document.getElementById("height").value=384;
    document.getElementById("applySize").click();
    const image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(simon.svg());
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=image.width;canvas.height=image.height;
    canvas.getContext("2d").drawImage(image,0,0);
    report.png=image.width===512&&image.height===384&&canvas.toDataURL().startsWith("data:image/png;base64,");
    report.prompt=(await ask({operation:"define",source:"let base = 7"})).status;
    report.value=(await ask({operation:"eval",source:"base * 3"})).value;
    report.prints=[];
    for(const i of [5,6,7,8]){
      const rev=(await state()).revision;
      selected.selectedIndex=i;selected.dispatchEvent(new Event("change"));
      for(let j=0;j<100&&(await state()).revision===rev;j++)await wait(40);
      const r=await ask({operation:"result"});
      const layers=document.querySelectorAll("g[data-layer]");
      report.prints.push([r.print?.count,layers.length]);
      document.querySelector('#controls input[type=checkbox]')?.click();
      if(layers[0]?.getAttribute("display")!=="none")throw Error("Layer failed "+i+" "+document.getElementById("status").textContent);
    }
    const original=await state(), shown=simon.svg();
    if(!(await simon.printInfo()).declarations.Mark?.endsWith("}"))throw Error("Missing Mark declaration");
    const entries=(await ask({operation:"catalog"})).filter(a=>a.exampleId&&a.name.startsWith("gfx."));
    const list=await ask({operation:"examples"});
    const durations=[];
    for(const item of entries){
      const example=await ask({operation:"example",id:item.exampleId});
      if(!example.source.includes(item.name+"(")||!list.some(l=>l.id===example.id))throw Error(item.name);
      const p=await ask({operation:"preview",source:example.source,parameters:{seed:4}});
      if(!p.print?.count)throw Error(item.name+JSON.stringify(p).slice(0,180));
      const img=new Image();
      img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(p.print.svg);
      await img.decode();
      if(img.width!==300||img.height!==200)throw Error("Study dimensions");
      durations.push(p.ms);
    }
    const specimen=await ask({operation:"example",id:"moth"});
    const invalid=await ask({operation:"preview",source:specimen.source,parameters:{sead:4}});
    if(!invalid.error?.message.includes("sead"))throw Error("Control typo");
    const rejected=await ask({operation:"preview",source:specimen.source.replace("print.paper","print.papr")});
    if(!rejected.diagnostics?.[0]?.span?.line)throw Error("Missing diagnostics");
    const after=await state();
    if(original.revision!==after.revision||original.source!==after.source||shown!==simon.svg())throw Error("Preview changed work");
    durations.sort((a,b)=>a-b);
    report.studies={count:entries.length,median:durations[Math.floor(durations.length/2)],max:durations.at(-1)};
    const job=await ask({operation:"run",source:specimen.source,expectedRevision:after.revision});
    const live=await state();
    const at=live.source.indexOf("#9dd0ad");
    const patchProof=await ask({operation:"preview",expectedRevision:live.revision,version:live.draftVersion,
      edits:[{start:at,end:at+7,insert:"#ffbb88"}]});
    if(!patchProof.print?.svg.includes("#ffbb88") || simon.svg().includes("#ffbb88"))throw Error("Patch proof failed");
    const starter=await ask({operation:"example",id:"carrier"});
    const typed=starter.source.replace(/type Mark = [\\s\\S]*?\\n}/,(await simon.printInfo()).declarations.Mark);
    if(!(await ask({operation:"preview",source:typed})).print)throw Error("Invalid Mark type");
    const change={operation:"visibility",layer:"Crown",visible:false,expectedRevision:job.revision};
    const full=simon.svg();
    await ask(change);
    const hidden=(await ask({operation:"layers"})).layers.find(l=>l.name==="Crown");
    if(hidden.visible!==false||full===simon.svg())throw Error("Hide layer");
    await ask({...change,visible:true});
    if((await ask({...change,expectedRevision:after.revision})).error?.code!=="STALE_REVISION")throw Error("Stale layer");
    report.moth=job.print.count;
    report.paint=[];
    for(const id of ["phase","vortex","fern","echo","filament","watch","poppies","medusa"]){
      const {source,variation,techniques}=await ask({operation:"example",id});
      if(!techniques.length)throw Error("Missing techniques "+id);
      const alternate=await ask({operation:"preview",source,parameters:variation});
      const r=await ask({operation:"run",source});
      if(!r.print || (await state()).profile!=="print")throw Error(id+" "+JSON.stringify(r).slice(0,260));
      if(!alternate.print || alternate.print.svg===r.print.svg)throw Error("Variation failed "+id);
      const img=new Image();
      img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(simon.svg());
      await img.decode();
      const c=document.createElement("canvas");c.width=320;c.height=220;
      c.getContext("2d").drawImage(img,0,0,320,220);
      if(c.toDataURL().length<3000)throw Error("Blank raster "+id);
      if(id==="echo"){
        const layers=await ask({operation:"layers"});
        if(!layers.layers.some(l=>l.masked))throw Error("Missing mask metadata");
        const pixel=(x,y)=>c.getContext("2d").getImageData(x,y,1,1).data;
        if(pixel(12,100)[0]<200 || pixel(160,100)[0]>210)throw Error("Mask coverage "+id);
      }
      report.paint.push([id,r.print.count,r.ms]);
    }
    const saved=simon.svg(), livePrint=await state();
    const wet=await ask({operation:"preview",source:livePrint.source,parameters:{steps:15,wetness:0.3}});
    if(!wet.print || wet.print.svg===(await ask({operation:"result"})).print.svg || saved!==simon.svg())throw Error("Diffusion preview");
    const sketchDraftBefore=document.getElementById("src").value;
    document.getElementById("drLaunch").click();
    if(document.querySelectorAll("textarea").length!==1||document.querySelector("#cmd")||
       document.querySelector("#output").getBoundingClientRect().bottom>document.querySelector("#src").getBoundingClientRect().top)throw Error("Expected one editor below the output");
    if(!document.body.classList.contains("photo"))throw Error("Darkroom inactive");
    const dr=simon.darkroom.request;
    const droriginal=document.createElement("canvas");
    droriginal.width=96;droriginal.height=64;
    const drpen=droriginal.getContext("2d");
    drpen.fillStyle="#888888";drpen.fillRect(0,0,96,64);
    drpen.fillStyle="#ff6644";drpen.fillRect(0,0,48,32);
    for(const mime of ["image/jpeg","image/png"]){
      const file=await new Promise(resolve=>droriginal.toBlob(resolve,mime));
      const opened=await dr({operation:"open",file});
      if(opened.stats?.count!==6144)throw Error("Import "+JSON.stringify(opened));
    }
    const drcatalogue=await dr({operation:"catalog"});
    const drinitial=await dr();
    if((await ask({operation:"state"})).source!==drinitial.source||
       (await ask({operation:"undo"})).error?.code!=="MODE")throw Error("Darkroom isolation");
    document.getElementById("drLaunch").click();
    if(document.getElementById("src").value!==sketchDraftBefore||(await dr()).source!==drinitial.source)throw Error("Sketch draft");
    document.getElementById("drLaunch").click();
    if(document.getElementById("src").value!==drinitial.source)throw Error("Photo draft");
    const missing=await dr({operation:"preview",source:drcatalogue.examples.find(e=>e.requires.includes("B")).source});
    if(missing.status==="ok")throw Error("B required");
    await dr({operation:"open",slot:"B",file:await new Promise(resolve=>droriginal.toBlob(resolve))});
    const pair=await dr();
    for(const example of drcatalogue.examples){
      const p=await dr({operation:"preview",source:example.source});
      if(p.frame?.data.length!==96*64*4)throw Error("Recipe "+example.title+" "+JSON.stringify(p.error));
    }
    if((await dr()).revision!==pair.revision)throw Error("Preview mutated state");
    const dredit={start:0,end:drinitial.source.length,insert:drcatalogue.examples[1].source};
    const patchPhoto={operation:"run",expectedRevision:pair.revision,draftVersion:drinitial.draftVersion,edit:dredit};
    const drapplied=await dr(patchPhoto);
    if(drapplied.status!=="ok"||(await dr(patchPhoto)).error?.code!=="STALE_REVISION")throw Error("Darkroom dredit");
    const drtypo=await dr({operation:"run",source:dredit.insert.replace("photo.tint","photo.timt")});
    if(!drtypo.diagnostics?.[0]?.span?.line)throw Error("Missing photo diagnostic");
    const drbroken=await dr({operation:"open",file:new Blob(["bad"])});
    if(drbroken.status==="ok"||(await dr()).revision!==drapplied.revision)throw Error("Invalid import");
    const drtrying=dr({operation:"run"});
    await dr({operation:"cancel"});
    if((await drtrying).error?.code!=="CANCELLED")throw Error("Darkroom cancel");
    const droutput=await dr({operation:"export"});
    if(droutput.blob?.type!=="image/png"||droutput.source!==dredit.insert)throw Error("Export");
    await dr({operation:"undo"});
    const drrestored=await dr();
    if(drrestored.after.median!==drinitial.before.median||drrestored.accepted)throw Error("Photo undo");
    await dr({operation:"reset"});
    document.getElementById("drLaunch").click();
    if((await dr()).before)throw Error("Reset");
    report.darkroom={recipes:drcatalogue.examples.length,operations:drcatalogue.contracts.length};
    async function checkMaths(){
      const mathEntries=(await ask({operation:"catalog"})).filter(c=>c.module==="baby.maths");
      if(mathEntries.length<28 || mathEntries.some(c=>!c.exampleIds?.length || !c.contract?.paramConstraints))
        throw Error("Missing Maths metadata");
      const mathList=list.filter(e=>e.id.startsWith("maths_"));
      const mathTimes=[];
      for(const item of mathList){
        const {source}=await ask({operation:"example",id:item.id});
        const rev=(await state()).revision;
        const p=await ask({operation:"preview",source});
        if(p.status!=="ok" || rev!==(await state()).revision)throw Error("Preview "+item.id);
        const run=await ask({operation:"run",source});
        if(run.status!=="ok" || JSON.stringify(run.value)!==JSON.stringify(p.value))throw Error("Run "+item.id);
        if(item.id==="maths_chorus"){
          if((await state()).notes!==40 || run.actions.length!==80)throw Error("Choir score");
        }else if(item.id==="maths_pulse"){
          if((await state()).notes!==16 || run.actions.length!==48)throw Error("Feedback score");
        }else if(document.querySelector("#stage pre")?.textContent!==JSON.stringify(run.value,null,2))throw Error("Data "+item.id);
        if(run.value?.plot){
          const toggle=document.getElementById("plotView");
          const svg=simon.svg();
          if(toggle.hidden || !svg.includes("path") && run.value.plot!=="field" || !svg.includes(run.value.title))throw Error("Plot "+item.id);
          const meta=await ask({operation:"plotInfo"});
          if(!meta.formats[run.value.plot] || meta.view!=="plot")throw Error("Missing format");
          await ask({operation:"plotView",source:"data",expectedRevision:run.revision});
          if(document.querySelector("#stage pre").hidden || simon.svg()!==svg)throw Error("Data toggle");
          toggle.click();
          if(item.id==="maths_traffic" && run.value.alive.some(n=>n!==22))throw Error("Car count changed");
          if(item.id==="maths_fireflies" && run.value.a.at(-1)<0.99)throw Error("Order");
        }
        mathTimes.push(run.ms);
      }
      const malformed=await ask({operation:"run",source:'{ plot: "cells", rows: ["10","1x"] }'});
      if(malformed.status!=="ok" || !document.getElementById("plotView").hidden)throw Error("Malformed plot fallback");
      const picker=document.getElementById("examples");
      const oldRev=(await state()).revision;
      picker.value="maths_capacity"; picker.dispatchEvent(new Event("change"));
      for(let i=0;i<60 && (await state()).revision===oldRev;i++)await wait(40);
      const cap=await state(), resultBefore=await ask({operation:"result"});
      if(Math.abs(resultBefore.value.predicted-0.274877906944)>1e-12 || resultBefore.value.nights!==300)throw Error("Capacity");
      const offset=cap.source.indexOf("71,300");
      const mathChange={version:cap.draftVersion,expectedRevision:cap.revision,edits:[{start:offset,end:offset+2,insert:"123"}]};
      const mathVariation=await ask({operation:"preview",...mathChange});
      const bad=await ask({operation:"preview",source:"maths.sim_binomial(42,1024,128,0.5,1)"});
      if(bad.status==="ok" || (await state()).revision!==cap.revision ||
         mathVariation.value.predicted!==resultBefore.value.predicted || mathVariation.value.observed===resultBefore.value.observed)
         throw Error("Seeded preview or limits");
      const commit=await ask({operation:"patch",...mathChange});
      if(commit.value.observed!==mathVariation.value.observed)throw Error("Maths patch");
      report.maths={recipes:mathTimes.length,functions:mathEntries.length,median:mathTimes.sort((a,b)=>a-b)[Math.floor(mathTimes.length/2)]};
    }
    await checkMaths();
    async function checkConnect(){
      const controls=(await ask({operation:"catalog"})).filter(c=>c.module==="baby.connect");
      const info=await ask({operation:"connectInfo"});
      if(controls.length<8 || !info.adapters.some(a=>a.id==="midi_to_hz") ||
        controls.some(c=>!c.exampleIds.length))throw Error("Connect discovery");
      const recipes=list.filter(e=>e.id.startsWith("connect_"));
      for(const e of recipes){
        const {source}=await ask({operation:"example",id:e.id});
        const before=await state();
        const p=await ask({operation:"preview",source});
        if(p.status!=="ok"||(await state()).revision!==before.revision)throw Error("Connect preview "+e.id);
        const r=await ask({operation:"run",source});
        if(r.status!=="ok"||JSON.stringify(r.value)!==JSON.stringify(p.value))throw Error("Connect run "+e.id);
        if(e.id==="connect_wire" && (r.value.rejected.code!=="UNIT_MISMATCH" || r.value.frequencies.at(-1)!==440 ||
            !r.value.corrected.ok))throw Error("Adapter mismatch");
        if(e.id==="connect_flight" && (await state()).notes!==24)throw Error("Flight score");
        if(e.id==="connect_envelope" && !r.value.ok)throw Error("Envelope refused");
      }
      const retained=await state();
      const blocked=await ask({operation:"preview",source:'connect.convert([69],"audio_envelope_follow",120)'});
      if(blocked.status==="ok" || retained.revision!==(await state()).revision)throw Error("Connect host boundary");
      report.connect={functions:controls.length,recipes:recipes.length};
    }
    await checkConnect();
    report.collectiveAudio=[];
    for(const id of ["maths_chorus","connect_flight"]){
      const {source}=await ask({operation:"example",id});
      await ask({operation:"run",source});
      await ask({operation:"play"});
      let peak=0;
      for(let i=0;i<5;i++){
        await wait(55);
        for(const tap of taps){
          const data=new Float32Array(tap.fftSize);
          tap.getFloatTimeDomainData(data);
          peak=Math.max(peak,...data);
        }
      }
      if(!(peak>0 && (await state()).playing))throw Error("Silent "+id);
      report.collectiveAudio.push({id,peak});
      await ask({operation:"stop"});
    }
    GainNode.prototype.connect=connect;
    return report;
  })()`);
  if(process.argv[2]){
    const source=readFileSync(process.argv[2],"utf8");
    const trial=await js(`(async()=>{
      const source=${JSON.stringify(source)}, run=async (phase,angle,pitch)=>{
        const r=await simon.request({operation:"run",source,parameters:{phase,angle,pitch}});
        if(r.status!=="ok")throw Error(JSON.stringify(r));
        return [r.segments.length,simon.svg()];
      };
      const [count,first]=await run(0,7,4.6);
      const corners=[];
      for(const phase of [0,1])for(const angle of [1,18])for(const pitch of [3,7]){
        const [n,svg]=await run(phase,angle,pitch);
        corners.push([n,svg]);
      }
      return {count,distinct:new Set(corners.map(c=>c[1])).size,repeat:first===(await run(0,7,4.6))[1]};
    })()`);
    console.log(trial);
    assert.deepEqual(trial,{count:90,distinct:8,repeat:true});
  }
  console.log(JSON.stringify(result));
  assert.ok(result.connect.recipes>=7);
  assert.ok(result.maths.recipes>=33);
  assert.equal(result.studies.count,35);assert.equal(result.moth,722);
  assert.deepEqual(result.prints,[[769,8],[1646,15],[609,13],[800,8]]);
  assert.deepEqual(result.plate,[144,true,2]);
  assert.ok(result.png);assert.equal(result.value,21);
  assert.deepEqual(consoleErrors,[]);
  assert.deepEqual(result.initial,[48,24]);
  assert.ok(result.peak>0 && result.scheduled>=2 && result.retained && !result.overflow);
  assert.equal(result.patch,"ok");assert.equal(result.stale,"STALE_REVISION");
  assert.equal(result.cancel,"CANCELLED");assert.equal(result.recovered,3);
  assert.ok(result.cartridge>0);
  assert.deepEqual(result.demos,[[40,40],[16,16],[196,0],[48,24]]);
  const {checkFigures}=await import("./check-figures.mjs");
  await checkFigures({cdp,sessionId,js,readFileSync,pathToFileURL,assert});
  assert.deepEqual(consoleErrors,[]);
} finally {
  ws?.close(); chrome?.kill();
  rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
