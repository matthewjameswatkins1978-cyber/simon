import { plotResult } from "./plots.js";
import { installDarkroom } from "./darkroom-ui.js";
import phase from "../examples/print/phase.simon";
import vortex from "../examples/print/vortex.simon";
import fern from "../examples/print/fern.simon";
import echo from "../examples/print/echo.simon";
import filament from "../examples/print/filament.simon";
import watch from "../examples/print/watch.simon";
import poppies from "../examples/print/poppies.simon";
import medusa from "../examples/print/medusa.simon";
import { studies } from "./print-studies.ts";
import moth from "../examples/print/moth.simon";
import carrier from "../examples/print/carrier.simon";
import receiver from "../examples/print/receiver.simon";
import sounding from "../examples/print/sounding.simon";
import loop from "../examples/print/loop.simon";
import loom from "../examples/generative/loom.simon";
import orbit from "../examples/generative/orbit.simon";
import tide from "../examples/generative/tide.simon";
import bells from "../examples/generative/bells.simon";
import garden from "../examples/generative/garden.simon";
import { createWebAudioEngine, extractSceneFromValueAndActions, extractScore } from "./lib/repl-media.js";
import { renderSceneDom } from "./lib/safe-dom.js";

const $ = id => document.getElementById(id);
const source = $("src"), stage = $("stage");
const workerURL = URL.createObjectURL(new Blob([WORKER_SOURCE], {type:"text/javascript"}));
let pressURL, workerKind, worker, cancel, definitions = [], revision = 0, previous = [], future = [];
let audio, playing = false, start = 0, cursor = 0, cycle = 0, scheduled = 0;
let notes = [], beats = 0, tempo = 112, shapes = [], paper = [320,220];
const engine = createWebAudioEngine(() => audio);
const state = () => ({
  revision, playing, tempo, loop: $("loop").checked, beats, scheduled,
  audio: audio?.state ?? "locked", notes: notes.length, shapes: last?.print?.count ?? shapes.length,
  definitions: definitions.map(({kind,name}) => ({kind,name})), source: source.value,
  beat: playing ? ((audio.currentTime - start) * tempo / 60 + beats) % beats : 0
});
function log(text, cls = "") {
  const row = document.createElement("div");
  row.className = cls;
  row.textContent = String(text).slice(0, 3000);
  $("log").append(row);
  while ($("log").childElementCount > 120) $("log").firstChild.remove();
  $("log").scrollTop = $("log").scrollHeight;
}
function stop() {
  playing = false;
  engine.stopAll();
  $("state").textContent = "Stopped";
  $("play").setAttribute("aria-pressed","false");
  $("play").textContent = "▶ Play sound";
  document.querySelectorAll(".lit").forEach(node => node.classList.remove("lit"));
}
function begin(phase = 0) {
  engine.stopAll();
  if (!notes.length) return stop();
  playing = true;
  cycle = cursor = scheduled = 0;
  start = audio.currentTime + .035 - phase * 60 / tempo;
  while (cursor < notes.length && notes[cursor].beat < phase) cursor++;
  $("play").textContent = "↻ Restart";
  $("play").setAttribute("aria-pressed","true");
  tick();
}
async function play() {
  if (!notes.length) throw Error("Run a sketch with tones or a score first.");
  if (!audio && !navigator.userActivation?.isActive) throw Error("Press Play sound once to enable audio.");
  audio ??= new AudioContext();
  await audio.resume();
  if (audio.state !== "running") throw Error("Audio is suspended. Press Play sound.");
  begin();
}
// Schedule against the audio clock, independently of editor and paint work.
function tick() {
  if (!playing) return;
  const now = audio.currentTime, unit = 60 / tempo;
  const position = (now - start) / unit;
  if (!$("loop").checked && position >= beats) return stop();
  if (position > (cycle + 1) * beats) {
    cycle = Math.floor(position / beats);
    cursor = 0;
  }
  for (let budget = 128; budget > 0; budget--) {
    if (cursor === notes.length) {
      if (!$("loop").checked) break;
      cycle++; cursor = 0;
    }
    const n = notes[cursor], atSec = start + (cycle * beats + n.beat) * unit;
    if (atSec > now + .1) break;
    if (atSec >= now - .025) {
      engine.scheduleNoteAt({...n, atSec, durSec: n.duration * unit});
      scheduled++;
    }
    cursor++;
  }
}
setInterval(tick, 24);
function light() {
  if (playing) {
    const beat = state().beat;
    $("state").textContent = "Playing  ·  Beat " + (beat + 1).toFixed(2);
    const marks = stage.querySelector("svg")?.children;
    notes.forEach((n,i) => {
      const on = beat >= n.beat && beat < n.beat + n.duration;
      $("rail").children[i]?.classList.toggle("lit",on);
      if (marks && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        for (const k of n.marks ?? []) marks[k+1]?.classList.toggle("lit",on);
    });
  }
  requestAnimationFrame(light);
}
light();
function updateTempo(bpm) {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 400) throw Error("Tempo must be 20–400 BPM.");
  const beat = state().beat;
  tempo = bpm;
  $("bpm").value = String(bpm);
  if (playing) begin(beat);
}
function present(result,replace){
  showMedia(result,replace);
  const numeric=result.value!==undefined && !result.actions?.length && !result.value?.elements &&
    !result.value?.tracks && !result.value?.scene && !result.value?.score && !result.print && !result.segments;
  document.body.classList.toggle("numeric",numeric);
  const toggle=$("plotView");
  toggle.hidden=true;
  toggle.onclick=null;
  if(!numeric)return;
  const pre=document.createElement("pre");
  pre.textContent=JSON.stringify(result.value,null,2);
  pre.tabIndex=0;
  stage.replaceChildren(pre);
  $("info").textContent="Result";
  const plot=plotResult(result.value);
  if(plot){
    pre.hidden=true;
    stage.append(plot);
    toggle.hidden=false;
    toggle.textContent="Data";
    $("info").textContent=result.value.plot;
    toggle.onclick=()=>{
      pre.hidden=!pre.hidden;
      plot.style.display=pre.hidden?"":"none";
      toggle.textContent=pre.hidden?"Data":"Plot";
    };
  }
}
function showMedia(result, replace) {
  if(result.print){
    const {width,height,layers,count,svg}=result.print;
    const parsed=new DOMParser().parseFromString(svg,"image/svg+xml");
    if(parsed.documentElement.localName!=="svg" || parsed.querySelector("parsererror")) throw Error("Invalid print");
    const picture=document.importNode(parsed.documentElement,true);
    stage.replaceChildren(picture);
    stop();notes=[];beats=0;shapes=layers;
    if(!stage.dataset.sized)paper=[width,height];
    adjust(zoom);
    $("rail").replaceChildren();$("play").disabled=true;
    $("info").textContent=count+" marks";
    $("meter").textContent=layers.length+" ink layers";
    const controls=$("controls");
    controls.hidden=false;controls.replaceChildren();
    for(const [key,v] of Object.entries(result.parameters)){
      const input=document.createElement("input"),label=document.createElement("label");
      input.type="number";input.step="any";input.value=String(v);label.textContent=key;
      input.onchange=()=>request({operation:"run",source:source.value, parameters:{...result.parameters,[key]:input.valueAsNumber}});
      label.append(input);controls.append(label);
    }
    const groups=picture.querySelectorAll("g[data-layer]");
    for(const [i,layer] of layers.entries()){
      const input=document.createElement("input"),label=document.createElement("label");
      input.type="checkbox";input.checked=true;input.style.width="auto";
      input.onchange=()=>groups[i].setAttribute("display",input.checked?"inline":"none");
      label.append(input,layer.name);controls.append(label);
    }
    return;
  }
  const {actions = [], value} = result;
  const graphics = actions.filter(a => a.effect === "graphics");
  const old = replace ? [] : shapes;
  const scene = result.segments ? {
    width:220,height:220,viewBoxX:-110,viewBoxY:-110,
    elements:result.segments.map(({x1,x2,y1,y2,color,width}) =>
      ({type:"line",x1,x2,y1,y2,stroke:color,"stroke-width":width,"stroke-linecap":"round"}))
  } : extractSceneFromValueAndActions(value, graphics, old);
  const next = scene?.elements ?? [];
  const score = extractScore(value);
  const sequence = [];
  let length = 0, group = [], index = old.length;
  for (const a of actions) {
    if (a.capability === "console.clear") { group = []; index = 0; }
    else if (a.effect === "graphics") group.push(index++);
    else if (a.capability === "console.play_tone") {
      const [hz,n,d,waveform,gain] = a.args;
      if (n/d < 1/32 || n/d > 32) throw Error("Use tones between 1/32 and 32 beats.");
      sequence.push({hz,waveform,gain:gain*.58,duration:n/d,beat:length,marks:group});
      group = [];
      length += n/d;
    }
  }
  if (score) {
    length = score.totalBeats;
    for (const n of score.notes) sequence.push({...n,beat:n.onsetBeat.n/n.onsetBeat.d,duration:n.durBeat.n/n.durBeat.d});
    sequence.sort((a,b) => a.beat-b.beat);
  }
  if (sequence.length > 256 || length > 4096 || sequence.some(n =>
      !(n.hz >= 20 && n.hz <= 16000 && n.beat >= 0 && n.duration > 0 && Number.isFinite(n.duration))))
    throw Error("Score exceeds playback bounds. Use up to 256 notes, 4096 beats and 20–16000 Hz.");
  if (sequence.some((n,i) => i >= 16 && n.beat - sequence[i-16].beat < .125))
    throw Error("Too many simultaneous notes. Spread the chord or reduce its voices.");
  if (scene) {
    if(![scene.width,scene.height].every(n=>Number.isInteger(n)&&n>=1&&n<=1600)) throw Error("Canvas dimensions must be integers in 1..1600.");
    const bg = (result.segments || graphics.length) ? "#10121b" : scene.background;
    const rendered = renderSceneDom(stage,{...scene,background:bg},document,{responsive:true,label:"SIMON output"});
    if (!rendered.ok) throw Error(rendered.error.message);
    shapes = next;
    if(!stage.dataset.sized) paper = [scene.width,scene.height];
    adjust(zoom);
  } else if (replace || graphics.length) {
    stage.replaceChildren(); shapes = [];
  }
  if (replace || sequence.length || score) {
    const phase = playing && length > 0 ? state().beat % length : 0;
    notes = sequence; beats = length;
    if (score) { tempo = score.bpm; $("bpm").value = String(tempo); }
    $("rail").replaceChildren(...notes.map(n => {
      const el = document.createElement("i");
      el.style.height = Math.min(100,Math.max(8,Math.log2(n.hz/55)*21))+"%";
      el.title = n.hz.toFixed(1)+" Hz"; return el;
    }));
    if (playing) begin(phase);
    else if (!replace && audio?.state === "running" && sequence.length && navigator.userActivation?.isActive) begin();
  }
  $("meter").textContent = notes.length+" notes  ·  "+Number(beats.toFixed(2))+" beats";
  if (replace) {
    const controls=$("controls");
    controls.hidden=!result.parameters;
    controls.replaceChildren();
    for (const [name,value] of Object.entries(result.parameters??{})) {
      const label=document.createElement("label"), input=document.createElement("input");
      input.type="number";input.step="any";input.value=String(value);
      label.textContent=name;label.append(input);controls.append(label);
      input.onchange=()=>request({operation:"run",source:source.value,
        parameters:{...result.parameters,[name]:input.valueAsNumber}});
    }
  }
  $("info").textContent = shapes.length+" marks";
  $("play").disabled = !notes.length;
}
let accepted = "", last = null, task = 0, catalog = [], controlInfo, draftVersion = 0;
function error(code,message) { return {status:"error",error:{code,message}}; }
function dispatch(job) {
  cancel?.();
  return new Promise(resolve => {
    const printing = ["run","preview","check"].includes(job.operation) && /^\s*\/\/\s*@print\b/.test(job.source);
    if (printing && !pressURL) pressURL=URL.createObjectURL(new Blob([PRINT_SOURCE],{type:"text/javascript"}));
    if(workerKind!==printing){worker?.terminate();worker=null;workerKind=printing;}
    const instance = worker ??= new Worker(printing?pressURL:workerURL);
    const finish = (response,kill=false) => {
      clearTimeout(timer);
      if (kill) { instance.terminate(); worker = null; }
      cancel = null;
      resolve(response);
    };
    cancel = () => finish(error("CANCELLED","Cancelled. Previous output retained."),true);
    const timer = setTimeout(() => finish(error("TIMEOUT","Time limit reached. Previous output retained."),true),3000);
    instance.onmessage = event => finish(event.data);
    instance.onerror = e => finish(error("WORKER", e.message),true);
    instance.postMessage(job);
  });
}
function report(r) {
  const d = r.diagnostics?.[0];
  if (r.status !== "ok") {
    const message = d ? "L"+d.span.line+":"+d.span.col+"  "+d.message+"  "+(d.suggestions?.[0]??"") : r.error?.message??r.status;
    log(message,"err"); $("status").textContent = "Edit rejected · previous result retained";
  } else {
    const summary = r.discovery?.compact ?? (r.operation === "check" ? r.typeString :
      r.actions?.length ? r.actions.length+" actions" :
      r.value?.plot && !$("plotView").hidden ? "Plot ready. Select Data to inspect values." :
      r.value !== undefined ? JSON.stringify(r.value) + (r.typeString ? "  ·  "+r.typeString:"") :
      definitions.map(d=>d.name).join(", ") || "Ready");
    log(summary,"ok");
    $("status").textContent = "r"+revision+"  ·  "+r.ms+" ms";
  }
}
function snapshot() { return {source:accepted,definitions,last}; }
function recall(from,to) {
  const target = from.pop();
  if (!target) return error("HISTORY","No more revisions");
  to.push(snapshot());
  ({source:accepted, definitions,last}=target);
  setSource(accepted);
  present(last ?? {}, true);
  revision++;
  return {status:"ok",revision};
}
async function request({operation="eval",source:text="",expectedRevision,edits,version,parameters,id:exampleId,layer,visible}={}) {
  if (expectedRevision !== undefined && expectedRevision !== revision) return error("STALE_REVISION","Read state again.");
  if(photoMode && ["run","undo","redo","patch","define","eval","visibility","play"].includes(operation))return error("MODE","Use simon.darkroom.request or switch back to sketches");
  if (operation === "state" && photoMode)return {...await darkroom.request(),workspace:"darkroom"};
  if (operation === "state") return {...state(),workspace:photoMode?"darkroom":"sketch",draftVersion,accepted,parameters:{...last?.parameters},profile:last?.print?"print":last?.segments?"plate":"console"};
  if (operation === "examples") return examples.map(({id,title,profile,group,techniques})=>({id,title,profile,group,techniques:techniques?.slice()}));
  if (operation === "example") {
    const item=examples.find(a=>a.id===exampleId);
    return item?structuredClone({status:"ok",...item}):error("EXAMPLE","Use examples to list IDs");
  }
  if (operation === "connectInfo") return structuredClone({...controlInfo,
    functions:catalog.filter(c=>c.module==="baby.connect"),
    examples:examples.filter(e=>e.id.startsWith("connect_")).map(e=>e.id)
  });
  if (operation === "plotInfo") return {
    formats:{
      field:{required:["rows","palette"],palettes:["forest","pigment"],exampleId:"maths_wood"},
      flock:{required:["birds","x","y"],order:"time-major, unit coordinates",exampleId:"maths_murmuration"},
      series:{required:["a"],optional:["b","labelA","labelB"],exampleId:"maths_twins"},
      orbit:{required:["x","y"],optional:["labelA","labelB"],exampleId:"maths_wings"},
      cells:{required:["rows"],optional:["rule"],exampleId:"maths_loom90"}
    },
    limits:{samples:[2,2000],absoluteValue:1e12,rows:[1,128],binaryColumns:[1,191]},
    record:"Set plot to the format name. Use equal-length lists, binary rows for cells, hex rows for fields, or time-major x and y coordinates for flocks. Optional title. Unrecognised shapes display as data.",
    workflow:["example","preview","run","result","plotView"],
    export:"simon.svg() for SVG, result.value for samples",
    view:photoMode || $("plotView").hidden ? null : stage.querySelector("pre")?.hidden ? "plot" : "data"
  };
  if (operation === "plotView") {
    if(photoMode || $("plotView").hidden || !["plot","data"].includes(text))
      return error("PLOT","Run a plot first and use source 'plot' or 'data'.");
    if(stage.querySelector("pre").hidden !== (text==="plot"))$("plotView").click();
    return {status:"ok",view:text,revision};
  }
  if (operation === "printInfo") return {
    declarations:{Mark:MARK_DECLARATION},
    header:"// @print", handler:"on render(e:{seed:num}) -> list<action>",
    workflow:["examples","example","preview","run","inspect","layers","visibility","result"],
    examples:"Use example with id from examples or catalog exampleId.",
    preview:"Supply complete print source and optional numeric parameters. No changes to the current proof.",
    visibility:"Provide layer name, boolean visible and expectedRevision. Read simon.svg() for the visible export.",
    offsets:"UTF-16", patch:"Use state.revision as expectedRevision and state.draftVersion as version.",
    limits:{source:65536,controls:16,layers:32,marksPerLayer:500,marks:3500,side:1600,timeoutMs:3000}
  };
  if (operation === "visibility") {
    if(!last?.print||expectedRevision!==revision||typeof visible!=="boolean") return error("VISIBILITY","Supply current revision and boolean visible for a print");
    const i=last.print.layers.findIndex(l=>l.name===layer);
    const input=$("controls").querySelectorAll('input[type="checkbox"]')[i];
    if(!input)return error("LAYER","Use layers to list names");
    input.checked=visible;input.onchange();
    return {status:"ok",layer,visible,revision};
  }
  if (operation === "layers" && last?.print) return structuredClone({paper,shapes,notes,
    layers:last.print.layers.map((l,i)=>({...l,visible:$("controls").querySelectorAll('input[type="checkbox"]')[i]?.checked}))});
  if (operation === "layers") return structuredClone({shapes,notes,paper});
  if (operation === "result") return structuredClone(last);
  if (operation === "catalog") return structuredClone(catalog);
  if (operation === "stop") { stop(); return state(); }
  if (operation === "cancel") { cancel?.(); return {status:"ok"}; }
  if (operation === "play") { try {await play();return state();}catch(e){return error("AUDIO",e.message);} }
  if (operation === "undo" || operation === "redo") {
    cancel?.(); task++;
    const r = operation === "undo" ? recall(previous,future) : recall(future,previous);
    report({...r,ms:0});return r;
  }
  if (operation === "patch" || (operation==="preview" && edits!==undefined)) {
    if (version !== draftVersion || expectedRevision !== revision) return error("STALE_DRAFT","Read state before patching.");
    if (!Array.isArray(edits) || !edits.length || edits.length>64) return error("PATCH","Provide 1–64 edits");
    text = source.value;
    let bound = text.length;
    for (const {start,end,insert} of [...edits].sort((a,b)=>b.start-a.start)) {
      if (!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>end||end>bound||typeof insert!=="string"||insert.length>65536)
        return error("PATCH","Use non-overlapping UTF-16 offsets");
      text = text.slice(0,start)+insert+text.slice(end); bound=start;
    }
    if(operation==="patch")operation="run";
  }
  if (!["run","preview","define","eval","check","inspect","describe","cartridge"].includes(operation) || typeof text!=="string")
    return error("OPERATION","Unknown operation or invalid source");
  if (operation==="describe"){
    const symbol=catalog.find(c=>c.name===text);
    if(symbol) return {status:"ok",symbol:structuredClone(symbol),revision};
  }
  if (operation==="inspect" && (last?.segments||last?.print)) return structuredClone({status:"ok", profile:last.print?"print":"plate",parameters:last.parameters,actions:last.actions,metrics:last.metrics});
  if (operation==="cartridge") {
    if(last?.print){const r=error("PROFILE","Export print source and SVG instead of a console cartridge.");report(r);return r;}
    if(last?.segments){const r=error("PROFILE","Use the editorial pipeline to package a plate.");report(r);return r;}
    text=accepted;
  }
  if (text.length>65536) return error("SIZE","Input exceeds 65536 characters");
  if(operation==="preview" || (operation==="check" && /^\s*\/\/\s*@print\b/.test(text))){
    const consolePreview=operation==="preview" && !/^\s*\/\/\s*@print\b/.test(text);
    if(cancel)return error("BUSY","Wait for the active request or cancel it");
    const start=performance.now();
    const result=consolePreview
      ? await dispatch({operation:"run",source:text,definitions:[]})
      : await dispatch({operation,source:text,parameters:parameters??(edits?last?.parameters:undefined)});
    return {...result,operation,ms:Math.round(performance.now()-start),revision,draftVersion};
  }
  const t = performance.now(), id = ++task, draft = draftVersion;
  $("status").textContent = "Evaluating…";
  if (operation==="run" && !text.trim()) { const r=error("EMPTY","Enter a SIMON expression or program.");report(r);return r; }
  const r = await dispatch({operation,source:text,definitions,
    parameters:parameters??(text===accepted || edits ? last?.parameters : undefined)});
  if (id!==task) return error("CANCELLED","Superseded");
  if (operation==="run" && draft!==draftVersion) { $("status").textContent="Draft changed";return error("STALE_DRAFT","Draft changed during run"); }
  const ms = Math.round(performance.now()-t);
  if (r.status==="ok" && ["run","eval","define"].includes(operation)) {
    const media = (operation==="eval" && r.value!==undefined && document.body.classList.contains("numeric")) || r.segments || r.actions?.length || r.value?.elements || r.value?.tracks || r.value?.scene || r.value?.score;
    try { if (media || operation==="run") present(r,operation==="run"); }
    catch(e) { const failure=error("PREVIEW",e.message); report(failure);return failure; }
    if (operation!=="eval") {
      previous.push(snapshot()); if(previous.length>32) previous.shift();future=[];
      definitions = r.definitions ?? [];
      if(operation==="run") { accepted=text; if(source.value!==text) setSource(text); }
      revision++;
    }
    if (media || operation==="run") last = r;
  }
  const result={...r,ms,revision, draftVersion};
  report(result);
  return structuredClone(result);
}
const history = [];
let position = 0;
async function command(raw) {
  const text=raw.trim();
  if(!text)return;
  log("› "+text,"prompt");
  history.push(text);while(history.length>100||history.reduce((n,x)=>n+x.length,0)>65536)history.shift();position=history.length;
  const arg=text.slice(text.indexOf(" ")+1).trim();
  if(text===":inspect" && (last?.segments||last?.print)){$("inspect").click();return;}
  if(text===":defs"){log(definitions.map(d=>d.source).join("\n")||"No definitions");return;}
  if(text===":help"){ $("guide").showModal();return; }
  if(text.startsWith(":help ")||text.startsWith(":find ")){
    const matches = catalog.filter(c=>c.name.includes(arg)||c.module.includes(arg));
    if(matches.length){log(matches.slice(0,12).map(c=>c.signature+"  "+c.summary).join("\n"),"ok");return;}
  }
  const op=({":help":"describe",":find":"describe",":type":"check",":undo":"undo",":redo":"redo",":stop":"stop",":inspect":"inspect"})[text.split(" ")[0]];
  return request({operation:op??(/^(fn|let|on|type)\s/.test(text)?"define":"eval"),source:op?arg:text});
}
function paint() {
  const text=source.value;
  $("nums").textContent = text.split("\n").map((_,i)=>i+1).join("\n");
  const frag=document.createDocumentFragment();
  const tokens=/(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*")|\b(fn|on|type|let|if|else|match|true|false|num|list|text|bool|action)\b|\b(\d+(?:\.\d+)?(?:\/\d+r)?)|([\w.]+)(?=\()/g;
  let i=0;
  for(const m of text.matchAll(tokens)){
    frag.append(text.slice(i,m.index)); const span=document.createElement("span");
    span.className=m[1]?"comment":m[2]?"str":m[3]?"kw":m[4]?"num":"fn";
    span.textContent=m[0];frag.append(span);i=m.index+m[0].length;
  }
  frag.append(text.slice(i)+"\n");$("paint").replaceChildren(frag);
  sync(); cursorLabel();
}
function sync(){ $("nums").scrollTop=$("paint").scrollTop=source.scrollTop; $("paint").scrollLeft=source.scrollLeft; }
function cursorLabel(){
  const lines=source.value.slice(0,source.selectionStart).split("\n");
  $("cursor").textContent="Ln "+lines.length+"   Col "+(lines.at(-1).length+1);
}
function setSource(text){source.value=text;source.scrollTop=source.scrollLeft=0;draftVersion++;paint();}
source.oninput=()=>{draftVersion++;paint();$("status").textContent="Edited";};
source.onscroll=sync;source.onkeyup=source.onclick=cursorLabel;
const sketches=[orbit,tide,bells,garden,loom,carrier,receiver,sounding,loop,moth,filament,watch,poppies,medusa,phase,vortex,fern,echo];
const examples=["orbit","tide","bells","garden","loom","carrier","receiver","sounding","loop","moth","filament","watch","poppies","medusa","phase","vortex","fern","echo"].map((id,i)=>({
  id,title:$("examples").options[i].text,profile:i<4?"console":i===4?"plate":"print",source:sketches[i]
}));
const group=document.createElement("optgroup");
group.label="Print techniques";
const paintGroup=document.createElement("optgroup");
paintGroup.label="Drawing and pigment";
const opticsGroup=document.createElement("optgroup");
opticsGroup.label="Optics and exposure";
for(const item of studies){
  const title=item.id.replaceAll("_"," ");
  (item.id.startsWith("optics_")?opticsGroup:item.id.startsWith("pigment_")?paintGroup:group).append(new Option(title,item.id));
  examples.push({id:item.id,title,profile:"print",source:item.source});
  sketches.push(item.source);
}
$("examples").insertBefore(group,$("examples").lastElementChild);
$("examples").insertBefore(paintGroup,$("examples").lastElementChild);
$("examples").insertBefore(opticsGroup,$("examples").lastElementChild);
for(const label of new Set(MATH_RECIPES.map(item=>item.group))){
  const section=document.createElement("optgroup");
  section.label=label;
  for(const item of MATH_RECIPES.filter(r=>r.group===label)){
    section.append(new Option(item.title,item.id));
    examples.push({...item,profile:item.profile??"console"});
    sketches.push(item.source);
  }
  $("examples").insertBefore(section,$("examples").lastElementChild);
}
sketches.push("");
// Suggested offsets for a first comparison. They never change the current proof.
const variations={
  phase:{shift:36,pitch:-0.3}, vortex:{twist:-5,orbit:1.2},
  fern:{exposure:-1.3,curl:41}, echo:{exposure:-1.5,flight:0.85},
  filament:{skyline:1.4}, watch:{wind:0.95}, poppies:{sway:-75},
  medusa:{wetness:-0.52,steps:-5,current:0.6}
};
for(const example of examples){
  example.techniques=[...new Set(example.source.match(/(?:(?:maths|connect|clock)\.[a-z_0-9]+|gfx\.[a-z_]+|print\.mask)/g)??[])];
  if(Object.hasOwn(variations,example.id))example.variation=variations[example.id];
}
$("examples").onchange=()=>{setSource(sketches[$("examples").selectedIndex]);if(source.value) $("run").click();else source.focus();};
let photoMode=false,sketchDraft="",photoDraft;
function togglePhoto(){
  if(photoMode){
    darkroom.request({operation:"cancel"});
    photoDraft=source.value;
    setSource(sketchDraft);
  }else{
    cancel?.();stop();
    sketchDraft=source.value;
    setSource(photoDraft??darkroom.initial);
    darkroom.syncRecipe();
  }
  photoMode=!photoMode;
  document.body.classList.toggle("photo",photoMode);
  $("drLaunch").textContent=photoMode?"Back to sketches":"Darkroom";
  $("status").textContent=photoMode?"Load A for the base. Load B for a montage or exposure.":"Sketch restored";
  for(const o of $("export").options)o.disabled=photoMode && !["","PNG","Result JSON"].includes(o.value);
}
const darkroom=installDarkroom(source,setSource,()=>photoMode,togglePhoto,()=>photoMode?source.value:photoDraft??darkroom.initial);
$("drLaunch").onclick=togglePhoto;
$("drA").onclick=()=>$("drFile").click();
$("drB").onclick=()=>$("drSecond").click();
function evaluateLine(){
  const a=source.selectionStart,b=source.selectionEnd;
  return command(a===b?source.value.slice(0,a).split("\n").pop()+source.value.slice(a).split("\n")[0]:source.value.slice(a,b));
}
$("line").onclick=evaluateLine;
$("run").onclick=()=>photoMode?darkroom.execute("run"):source.value.trim().startsWith(":")?command(source.value):request({operation:"run",source:source.value});
$("cancel").onclick=()=>photoMode?darkroom.execute("cancel"):request({operation:"cancel"});
$("undo").onclick=()=>photoMode?darkroom.execute("undo"):request({operation:"undo"});
$("redo").onclick=()=>request({operation:"redo"});
$("play").onclick=()=>play().catch(e=>log(e.message,"err"));
$("stop").onclick=stop;
$("bpm").onchange=()=>{try{updateTempo(Number($("bpm").value));}catch(e){$("bpm").value=tempo;log(e.message,"err");}};
$("full").onclick=()=>document.fullscreenElement?document.exitFullscreen():(photoMode?$("drAfter"):stage).requestFullscreen();
$("clear").onclick=()=>$("log").replaceChildren();
$("help").onclick=()=>$("guide").showModal();
$("close").onclick=()=>$("guide").close();
$("inspect").onclick=async()=>{
  if(photoMode){
    $("details").textContent=JSON.stringify(await darkroom.request(),null,2);
    $("inspector").showModal();return;
  }
  $("details").textContent=JSON.stringify({session:state(),variables:definitions, layers:shapes, notes, result:last},null,2);
  $("inspector").showModal();
};
let historyDraft="";
function complete(input){
  const end=input.selectionStart, word=input.value.slice(0,end).match(/[\w.]+$/)?.[0]??"";
  const options=(photoMode?DARKROOM_CONTRACTS.map(c=>({name:c.name,signature:c.name+"("+c.parameters.map(p=>p.name).join(", ")+")"})):[...definitions,...catalog]).filter(c=>c.name.startsWith(word)).slice(0,12);
  if(!options.length) return log("No matches. Try :find followed by a word.");
  const box=document.createElement("select");box.size=Math.min(7,options.length+1);
  box.style.cssText="position:fixed;left:5vw;bottom:12vh;max-width:85vw;z-index:5;font-family:var(--mono)";
  for(const c of options) box.add(new Option(c.signature??c.name,c.name));
  box.selectedIndex=0;
  const accept=()=>{input.setRangeText(box.value,end-word.length,end,"end");input.dispatchEvent(new Event("input"));box.remove();input.focus();};
  box.onkeydown=e=>{if(e.key==="Enter"||e.key==="Tab"){e.preventDefault();accept();}else if(e.key==="Escape"){box.remove();input.focus();}};
  box.onclick=accept;box.onblur=()=>box.remove();document.body.append(box);box.focus();
}
document.addEventListener("keydown",e=>{
  const ctrl=e.ctrlKey||e.metaKey;
  if(ctrl && e.key==="."){e.preventDefault();stop();return;}
  if(ctrl && e.code==="Space" && e.target===source){e.preventDefault();complete(e.target);return;}
  if(e.target===source && e.altKey && !photoMode && ["ArrowUp","ArrowDown"].includes(e.key)){
    e.preventDefault();if(position===history.length)historyDraft=source.value;position=Math.max(0,Math.min(history.length,position+(e.key==="ArrowUp"?-1:1)));
    setSource(history[position]??historyDraft);return;
  }
  if(ctrl&&e.key==="Enter"){e.preventDefault();$("run").click();}
  else if(e.target===source&&e.key==="Enter"&&e.shiftKey){
    e.preventDefault();
    if(photoMode)$("run").click();else evaluateLine();
  }
});
let zoom=1,dx=0,dy=0,drag;
function adjust(z){
  zoom=Math.min(10,Math.max(.3,z));
  const svg=stage.querySelector("svg");
  if(svg)svg.style.transform="translate("+dx+"px,"+dy+"px) scale("+zoom+")";
}
$("fit").onclick=()=>{dx=dy=0;adjust(1);};
$("zoomIn").onclick=()=>adjust(zoom*1.25);
$("zoomOut").onclick=()=>adjust(zoom/1.25);
stage.onwheel=e=>{if(stage.querySelector("pre"))return;e.preventDefault();adjust(zoom*(e.deltaY>0?.9:1.1));};
stage.onpointerdown=e=>{if(stage.querySelector("pre"))return;stage.setPointerCapture(e.pointerId);drag=[e.clientX-dx,e.clientY-dy];};
stage.onpointermove=e=>{if(drag){dx=e.clientX-drag[0];dy=e.clientY-drag[1];adjust(zoom);}};
stage.onlostpointercapture=()=>drag=null;
function save(data,name){
  const a=document.createElement("a"); a.download=name;
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:"text/plain;charset=utf-8"}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$("save").onclick=()=>save(source.value,photoMode?"recipe.simon":"sketch.simon");
$("open").onclick=()=>$("file").click();
$("file").onchange=async()=>{
  const f=$("file").files[0];$("file").value="";
  if(!f)return;
  try{
    if(f.size>524288)throw Error("File too large");
    const text=await f.text();
    if(photoMode && f.name.endsWith(".json"))togglePhoto();
    if(f.name.endsWith(".json")){
      const s=JSON.parse(text);
      if(s.format!=="simon.session.1"||typeof s.source!=="string"||!Array.isArray(s.history))throw Error("Expected a SIMON session file.");
      if(s.source.length>65536 || !Number.isFinite(s.tempo)||s.tempo<20||s.tempo>400) throw Error("Invalid session bounds.");
      setSource(s.source);updateTempo(s.tempo);$("loop").checked=!!s.loop;
      history.splice(0,history.length,...s.history.filter(x=>typeof x==="string").slice(-100));position=history.length;
      stop();
      const restored=await request({operation:"run",source:s.accepted??s.source,parameters:s.parameters});
      if(restored.status==="ok" && Array.isArray(s.definitions) && s.definitions.length<=128 && s.definitions.every(x=>typeof x==="string")) {
        if(s.definitions.length)await request({operation:"define",source:s.definitions.join("\n\n")});
      }
      if(source.value!==s.source)setSource(s.source);
      log("Session opened. Playback is stopped.");
    }else{
      if(/\bphoto\.\w+\s*\(/.test(text)!==photoMode)togglePhoto();
      setSource(text);source.dispatchEvent(new Event("input"));
    }
  }catch(e){log(e.message,"err");}
};
$("resize").onclick=()=>{
  $("width").value=paper[0];$("height").value=paper[1];
  $("sizeMessage").textContent="";$("dimensions").showModal();
};
$("cancelSize").onclick=()=>$("dimensions").close();
$("applySize").onclick=()=>{
  const size=[$("width").valueAsNumber,$("height").valueAsNumber];
  if(!size.every(n=>Number.isInteger(n)&&n>=1&&n<=1600)){
    $("sizeMessage").textContent="Choose integers from 1 to 1600.";return;
  }
  paper=size;stage.dataset.sized="yes";$("dimensions").close();
  log("Export size "+paper.join(" x ")+". PNG scales up to 4x.","ok");
};
function svgText(){
  const svg=stage.querySelector("svg")?.cloneNode(true);
  if(!svg)throw Error("No artwork to export");
  svg.removeAttribute("style");svg.querySelectorAll("[class]").forEach(n=>{
    n.classList.remove("lit");
    if(!n.classList.length)n.removeAttribute("class");
  });
  const [width,height]=stage.querySelector("pre")?[960,440]:paper;
  svg.setAttribute("width",width);svg.setAttribute("height",height);
  return new XMLSerializer().serializeToString(svg);
}
$("export").onchange=async e=>{
  const kind=e.target.value;e.target.value="";
  try{
    if(!kind)return;
    if(photoMode){
      if(kind==="Result JSON")return save(JSON.stringify(await darkroom.request(),null,2),"photo.json");
      const r=await darkroom.request({operation:"export"});
      if(!r.blob){$("status").textContent=r.error?.message;return;}
      return save(r.blob,"proof.png");
    }
    if(kind==="Session")return save(JSON.stringify({format:"simon.session.1",source:source.value,accepted,parameters:last?.parameters,definitions:definitions.map(d=>d.source),history,tempo,loop:$("loop").checked}),"sketch.session.json");
    if(kind==="Result JSON")return save(JSON.stringify(last,null,2),"result.json");
    if(kind==="Cartridge"){
      if(accepted!==source.value||!accepted)throw Error("Run your current sketch before exporting.");
      const r=await request({operation:"cartridge"});
      if(r.json)save(r.json,"sketch.cartridge.json");return;
    }
    const svg=svgText();
    if(kind==="SVG")return save(svg,"artwork.svg");
    const img=new Image();img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
    await img.decode();
    const c=document.createElement("canvas");
    const scale=Math.min(4,4096/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);
    c.toBlob(blob=>{if(blob)save(blob,"artwork.png");});
  }catch(e){log(e.message,"err");}
};
window.simon=Object.freeze({request,darkroom,svg:svgText,version:1,printInfo:()=>request({operation:"printInfo"})});
window.onpagehide=()=>{stop();cancel?.();worker?.terminate();worker=null;};
async function init(){
  setSource(orbit);
  const inventory=await dispatch({operation:"catalog",source:"",definitions:[]});
  controlInfo=inventory.controlInfo;
  catalog=[...(inventory.catalog??[]),...PRINT_CATALOG.filter(p=>!inventory.catalog?.some(c=>c.name===p.name))];
  for(const item of catalog.filter(c=>c.module==="baby.maths" || c.module==="baby.connect" || c.module==="std.clock")){
    item.exampleIds=examples.filter(e=>e.techniques.includes(item.name)).map(e=>e.id);
  }
  if(!draftVersion||draftVersion===1) await request({operation:"run",source:orbit});
}
init();
