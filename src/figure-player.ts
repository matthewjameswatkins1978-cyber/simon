// Only this fixed player and data from verified print runs travel to the reader.
export const player=String.raw`
const data=JSON.parse(document.getElementById("edition").textContent);
const {spec,states,layers}=data;
const $=id=>document.getElementById(id);
const controls=spec.controls;
const inputs=[];
let current=0, timer=null;
function format(name,value){
  const f=Object.hasOwn(spec.readouts??{},name)?spec.readouts[name]:{};
  const n=Math.abs(value)<=(f.nearZero??0)?0:value;
  const text=f.precision===undefined?String(Number(n.toPrecision(5))):n.toFixed(f.precision);
  return text.replace(/^-0(?:\.0+)?$/,s=>s.slice(1))+(f.unit?" "+f.unit:"");
}
function read(){
  const {parts,...state}=states[current];
  return structuredClone({...state,index:current,playing:timer!==null});
}
function paint(index){
  current=index;
  const state=states[index];
  const svg=data.open+state.parts.map(i=>layers[i]).join("\n")+"</svg>";
  $("drawing").src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
  inputs.forEach(({input,out},i)=>{
    const c=controls[i],v=state.parameters[c.name];
    input.value=String(c.values.indexOf(v));
    out.value=String(v);
    input.setAttribute("aria-valuetext",String(v));
  });
  $("results").replaceChildren();
  for(const [name,value] of Object.entries(state.readouts)){
    const dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=name;dd.textContent=format(name,value);dd.title=String(value);
    $("results").append(dt,dd);
  }
  $("pos").textContent=(controls.at(-1).values.indexOf(state.parameters[controls.at(-1).name])+1)+" / "+controls.at(-1).values.length;
  window.dispatchEvent(new CustomEvent("simonchange",{detail:read()}));
  return read();
}
function pause(){
  clearInterval(timer);timer=null;$("play").textContent="Play";
  return read();
}
function set(patch){
  if(!patch||typeof patch!=="object"||Array.isArray(patch))throw Error("Expected named settings");
  const entries=Object.entries(patch);
  if(entries.some(([k,v])=>!controls.some(c=>c.name===k&&c.values.includes(v))))throw Error("Unsupported setting. Read describe().controls.");
  const next={...states[current].parameters,...patch};
  const i=states.findIndex(s=>controls.every(c=>s.parameters[c.name]===next[c.name]));
  if(i<0)throw Error("Unknown combination");
  pause();return paint(i);
}
function step(delta){
  const c=controls.at(-1),v=c.values;
  const i=v.indexOf(states[current].parameters[c.name]);
  const n=v[(i+delta+v.length)%v.length];
  return paint(states.findIndex(s=>controls.every(k=>s.parameters[k.name]===(k===c?n:states[current].parameters[k.name]))));
}
function play(){
  if(timer===null){
    timer=setInterval(()=>step(1),spec.stepMs);
    $("play").textContent="Pause";
  }
  return read();
}
for(const c of controls){
  const label=document.createElement("label"),input=document.createElement("input"),out=document.createElement("output");
  input.type="range";input.min="0";input.max=String(c.values.length-1);input.step="1";
  input.setAttribute("aria-label",c.label);
  input.oninput=()=>set({[c.name]:c.values[input.valueAsNumber]});
  label.append(c.label,out,input);$("controls").append(label);inputs.push({input,out});
}
const reset=()=>{pause();return paint(data.initial)};
$("play").onclick=()=>timer===null?play():pause();
$("reset").onclick=reset;
$("prev").onclick=()=>{pause();step(-1)};
$("next").onclick=()=>{pause();step(1)};
document.addEventListener("visibilitychange",()=>{if(document.hidden)pause()});
window.simonFigure=Object.freeze({describe:()=>structuredClone({...spec,states:states.length,imports:data.imports}),read,set,reset,play,pause});
reset();
if(parent!==window){
  let previous=0;
  const resize=()=>{
    const height=Math.ceil(document.body.getBoundingClientRect().height);
    if(height!==previous&&height>0){
      previous=height;
      parent.postMessage({type:"simon.figure.resize/1",height},"*");
    }
  };
  new ResizeObserver(resize).observe(document.body);
  window.addEventListener("message",e=>{
    if(e.source===parent&&e.data==="simon.figure.measure/1"){document.documentElement.style.overflow="hidden";previous=0;resize()}
  });
  resize();
}
`;
