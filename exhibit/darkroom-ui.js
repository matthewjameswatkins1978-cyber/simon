const recipes={
  "Auto proof": ["auto(0.9)"],
  "Midnight atlas": ["auto(0.85)",'tint("#06162a","#176f96","#f6ecc2")',"grain(0.16,19)"],
  "Copperplate": ["auto(0.8)",'etch(10,"#241827","#f4e5c6")',"grain(0.09,36)"],
  "Signal red": ["auto(0.9)",'screen(16,32,"#181638","#ffcf55")',"split(6)"],
  "Sun print": ["auto(0.74)","mask(0.565,0.516,0.109,0.109,0.28)","expose(-0.72)","clear()",'tint("#fff3cb","#167d83","#041338")',"grain(0.15,7)"],
  "Hand tint": ["auto(0.66)",'tint("#182236","#c67559","#fff2ca")',"grain(0.12,42)"],
  "Orbital": ['tint("#10172f","#da4537","#ffd995")',"split(6)","grain(0.16,79)"],
  "Spotlight": ["expose(-0.7)","mask(0.5,0.42,0.48,0.54,0.78)","expose(1.2)","clear()"]
};
const examples=Object.entries(recipes).map(([title,steps])=>({title,source:
  "// "+title+"\non render() -> list<action> {\n  [photo."+steps.join(",\n   photo.")+"]\n}\n"}));
const error=(code,message)=>({status:"error",error:{code,message}});

export function installDarkroom(){
  const el=id=>document.getElementById("dr"+id);
  const dialog=el("Dialog"),draft=el("Source"),status=el("Status"),select=el("Recipe");
  let original=null,proof=null,revision=0,draftVersion=0,cancel,url,accepted="",before,after,history=[];
  const state=()=>({revision,draftVersion,source:draft.value,accepted,before,after,busy:!!cancel,canUndo:!!history.length});
  function draw(canvas,frame){
    canvas.width=frame.width;canvas.height=frame.height;
    canvas.getContext("2d").putImageData(new ImageData(frame.data,frame.width,frame.height),0,0);
  }
  function job(data){
    if(cancel)return Promise.resolve(error("BUSY","Cancel or wait for the active recipe."));
    url??=URL.createObjectURL(new Blob([DARKROOM_SOURCE],{type:"text/javascript"}));
    return new Promise(resolve=>{
      const worker=new Worker(url);
      const timer=setTimeout(()=>finish(error("TIMEOUT","Exceeded 15 seconds")),15000);
      function finish(result){
        clearTimeout(timer);worker.terminate();cancel=null;resolve(result);
      }
      cancel=()=>finish(error("CANCELLED","Previous result kept."));
      worker.onmessage=e=>finish(e.data);
      worker.onerror=e=>finish(error("WORKER",e.message));
      try{worker.postMessage(data);}catch(e){finish(error("INPUT",e.message));}
    });
  }
  async function request({operation="state",file,source,expectedRevision,edit,draftVersion:version}={}){
    if(operation==="catalog")return structuredClone({contracts:DARKROOM_CONTRACTS,examples,
      operations:["state","open","preview","run","undo","cancel","export","reset"],
      limits:{pixels:8000000,side:8192,bytes:25165824,actions:12,timeoutMs:15000}});
    if(operation==="state")return structuredClone(state());
    if(operation==="cancel"){cancel?.();return {status:"ok"};}
    if(expectedRevision!==undefined&&expectedRevision!==revision)return error("STALE_REVISION","Read state again");
    if(operation==="reset"){
      cancel?.();revision++;original=proof=before=after=null;accepted="";history=[];
      for(const id of ["Before","After"])el(id).width=0;
      status.textContent="Choose a local JPEG or PNG.";return {status:"ok"};
    }
    if(operation!=="open"&&!original)return error("NO_IMAGE","Open a local photograph first.");
    if(operation==="export")return {status:"ok",revision,source:accepted,
      blob:await new Promise(resolve=>el("After").toBlob(resolve,"image/png"))};
    if(!["open","preview","run","undo"].includes(operation))return error("OPERATION","Unknown darkroom operation");
    if(cancel)return error("BUSY","Wait or cancel.");
    if(operation==="undo"&&!history.length)return error("HISTORY","No earlier recipe");
    const undo=operation==="undo",opening=operation==="open",start=performance.now(),initial=draft.value,rev=revision;
    let text=undo?history.at(-1):source??initial;
    if(edit!==undefined){
      const {start,end,insert}=edit??{};
      if(!["preview","run"].includes(operation)||source!==undefined||!Number.isInteger(start)||!Number.isInteger(end)||
        start<0||end<start||end>initial.length||typeof insert!=="string")return error("EDIT","Use one UTF-16 range on the current draft");
      if(expectedRevision!==revision||version!==draftVersion)return error("STALE_DRAFT","Read state again");
      text=initial.slice(0,start)+insert+initial.slice(end);
    }
    if(opening&&!(file instanceof Blob))return error("FILE","Pass a local File or Blob");
    if(!opening&&(typeof text!=="string"||text.length>16384))return error("SOURCE","Expected at most 16384 characters");
    const result=undo&&!text?{status:"ok",frame:original,stats:before}:
      await job(opening?{file}:{source:text,original});
    if(result.status!=="ok")return result;
    if(revision!==rev||(!opening&&initial!==draft.value))return error("STALE_DRAFT","Draft changed during processing");
    const {frame,...info}=result;
    const ms=Math.round(performance.now()-start);
    if(operation==="preview")return {...info,ms,revision,frame};
    if(opening){
      original=frame;before=result.stats;history=[];accepted="";
      draw(el("Before"),original);
    }else{
      if(undo)history.pop();else if(text!==accepted){history.push(accepted);if(history.length>24)history.shift();}
      accepted=text;draft.value=text||examples[0].source;draftVersion++;syncRecipe();
    }
    proof=frame;after=result.stats;revision++;
    draw(el("After"),proof);
    status.textContent=frame.width+" × "+frame.height+"   /   "+ms+" ms   /   Median tone "+before.median+" → "+after.median;
    return structuredClone({...info,revision,ms});
  }
  function syncRecipe(){
    select.selectedIndex=examples.findIndex(e=>e.source===draft.value);
  }
  function show(result){
    if(result.status==="ok")return;
    const d=result.diagnostics?.[0];
    status.textContent=d?"Line "+d.span.line+", column "+d.span.col+" · "+d.message:result.error?.message??result.status;
  }
  async function execute(operation,file){
    status.textContent="Processing locally…";
    show(await request({operation,file}));
  }
  function save(blob,name){
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  for(const {title} of examples)select.add(new Option(title));
  draft.value=examples[0].source;
  draft.oninput=()=>{syncRecipe();draftVersion++;status.textContent="Draft changed · Develop to update the proof";};
  select.onchange=()=>{draftVersion++;draft.value=examples[select.selectedIndex].source;if(original)execute("run");};
  el("Launch").onclick=()=>{dialog.showModal();el("File").focus();};
  el("Close").onclick=()=>dialog.close();
  dialog.onclose=()=>cancel?.();
  dialog.onkeydown=e=>e.stopPropagation();
  el("File").onchange=e=>{const file=e.target.files[0];if(file)execute("open",file);e.target.value="";};
  el("Run").onclick=()=>execute("run");
  el("Undo").onclick=()=>execute("undo");
  el("Reset").onclick=()=>request({operation:"reset"});
  el("Cancel").onclick=()=>cancel?.();
  el("Load").onclick=()=>el("Text").click();
  el("Text").onchange=async e=>{
    const file=e.target.files[0];e.target.value="";
    if(!file)return;
    if(file.size>65536){status.textContent="Recipe file too large";return;}
    const text=await file.text();
    if(text.length>16384){status.textContent="Recipe exceeds 16384 characters";return;}
    draft.value=text;draft.oninput();
  };
  el("Save").onclick=()=>save(new Blob([draft.value]),"recipe.simon");
  el("PNG").onclick=async()=>{const r=await request({operation:"export"});if(r.blob)save(r.blob,"proof.png");else show(r);};
  el("Help").textContent=DARKROOM_CONTRACTS.map(c=>c.name+"("+c.parameters.map(p=>p.name+(p.min===undefined?" #rrggbb":" "+p.min+".."+p.max+(p.integer?" integer":""))).join(", ")+")\n"+c.description).join("\n\n");
  draft.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();execute("run");}};
  return Object.freeze({request});
}
