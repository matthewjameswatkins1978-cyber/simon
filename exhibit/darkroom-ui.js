const recipes={
  "Auto proof": ["auto(0.9)"],
  "Midnight atlas": ["auto(0.85)",'tint("#06162a","#176f96","#f6ecc2")',"grain(0.16,19)"],
  "Copperplate": ["auto(0.8)",'etch(10,"#241827","#f4e5c6")',"grain(0.09,36)"],
  "Signal red": ["auto(0.9)",'screen(16,32,"#181638","#ffcf55")',"split(6)"],
  "Sun print": ["auto(0.74)","mask(0.565,0.516,0.109,0.109,0.28)","expose(-0.72)","clear()",'tint("#fff3cb","#167d83","#041338")',"grain(0.15,7)"],
  "Hand tint": ["auto(0.66)",'tint("#182236","#c67559","#fff2ca")',"grain(0.12,42)"],
  "Orbital": ['tint("#10172f","#da4537","#ffd995")',"split(6)","grain(0.16,79)"],
  "Mountain signal": ["auto(0.9)",'sort("columns",64,205,610,1)','tint("#141635","#c14c39","#ffdf91")',"grain(0.14,7)"],
  "Memory lines": ['sort("rows",0,105,540,0)','tint("#251134","#b44971","#fff1c3")',"split(4)"],
  "Double horizon": ['blend("screen",0.83)','tint("#10182d","#486890","#ffe3ae")',"grain(0.14,12)"],
  "Distant light": ['blend("difference",0.87)','tint("#171421","#e45936","#fff3ce")',"grain(0.12,28)"],
  "Borrowed sky": ["mask(0.51,0.28,0.203,0.254,0.005)","montage(0.475,0.272,0.53,-12,1)","clear()","grain(0.13,33)"],
  "Transit": ["mask(0.142,0.43,0.062,0.19,0.003)","montage(0.32,0.39,0.88,0,1)","mask(0.285,0.367,0.062,0.19,0.003)","montage(0.32,0.34,0.88,0,1)","mask(0.428,0.303,0.062,0.19,0.003)","montage(0.32,0.29,0.88,0,1)","mask(0.571,0.24,0.062,0.19,0.003)","montage(0.32,0.24,0.88,0,1)","clear()","grain(0.14,8)"],
  "Spotlight": ["expose(-0.7)","mask(0.5,0.42,0.48,0.54,0.78)","expose(1.2)","clear()"]
};
const examples=Object.entries(recipes).map(([title,steps])=>({title,requires:steps.some(x=>/^(blend|montage)/.test(x))?["A","B"]:["A"],source:
  "// "+title+"\non render() -> list<action> {\n  [photo."+steps.join(",\n   photo.")+"]\n}\n"}));
const error=(code,message)=>({status:"error",error:{code,message}});

export function installDarkroom(draft,setSource,active,activate,getDraft){
  const el=id=>document.getElementById("dr"+id);
  const status=document.getElementById("status"),select=el("Recipe");
  let second=null,statsB=null,original=null,proof=null,revision=0,draftVersion=0,cancel,url,accepted="",before,after,history=[];
  const state=()=>({revision,draftVersion,active:active(),source:getDraft(),accepted,before,after,second:statsB,view:el("View").value,busy:!!cancel,canUndo:!!history.length});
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
  async function request({operation="state",file,slot="A",source,expectedRevision,edit,draftVersion:version}={}){
    if(operation==="catalog")return structuredClone({contracts:DARKROOM_CONTRACTS,examples,
      operations:["state","open","preview","run","undo","cancel","export","reset"],
      limits:{pixels:8000000,side:8192,bytes:25165824,actions:12,timeoutMs:15000}});
    if(operation==="state")return structuredClone(state());
    if(operation==="cancel"){cancel?.();return {status:"ok"};}
    if(expectedRevision!==undefined&&expectedRevision!==revision)return error("STALE_REVISION","Read state again");
    if(operation==="reset"){
      cancel?.();revision++;second=statsB=original=proof=before=after=null;accepted="";history=[];
      display("Proof");el("A").textContent="Load A";el("B").textContent="Load B";
      status.textContent="Choose a local JPEG or PNG.";return {status:"ok"};
    }
    if(operation==="open" && !["A","B"].includes(slot))return error("SLOT","Use A or B");
    if(operation==="open" && !active())activate();
    if(!active() && ["run","undo","preview"].includes(operation))return error("MODE","Switch to Darkroom first.");
    if(operation!=="open"&&!original)return error("NO_IMAGE","Open a local photograph first.");
    if(operation==="export"){
      const canvas=document.createElement("canvas");draw(canvas,proof);
      return {status:"ok",revision,source:accepted,blob:await new Promise(resolve=>canvas.toBlob(resolve,"image/png"))};
    }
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
      await job(opening?{file}:{source:text,original,second});
    if(result.status!=="ok")return result;
    if(revision!==rev||(!opening&&initial!==draft.value))return error("STALE_DRAFT","Draft changed during processing");
    const {frame,...info}=result;
    const ms=Math.round(performance.now()-start);
    if(operation==="preview")return {...info,ms,revision,frame};
    if(opening){
      history=[];accepted="";
      el(slot).textContent=slot+" / "+frame.width+" x "+frame.height;
      if(slot==="B"){
        second=frame;statsB=result.stats;revision++;proof=original;after=before;
        display("B");status.textContent="B ready. Run to combine with A.";
        return structuredClone({...info,revision,ms});
      }
      original=frame;before=result.stats;
    }else{
      if(undo)history.pop();else if(text!==accepted){history.push(accepted);if(history.length>24)history.shift();}
      accepted=text;replace(text||examples[0].source);
    }
    proof=frame;after=result.stats;revision++;
    display("Proof");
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
    if(operation==="cancel"){await request({operation});status.textContent="Stopped";return;}
    status.textContent="Processing locally…";
    show(await request({operation,file}));
  }
  for(const {title} of examples)select.add(new Option(title));
  const replace=text=>{setSource(text);syncRecipe();draftVersion++;};
  draft.addEventListener("input",()=>{if(active()){syncRecipe();draftVersion++;}});
  select.onchange=()=>{
    replace(examples[select.selectedIndex].source);
    if(original)execute("run");
  };
  for(const [id,slot] of [["File","A"],["Second","B"]]){
    el(id).onchange=async e=>{
      const file=e.target.files[0];e.target.value="";
      if(file){
        status.textContent="Reading photograph "+slot;
        show(await request({operation:"open",file,slot}));
      }
    };
  }
  function display(which){
    const frame=which==="A"?original:which==="B"?second:proof;
    if(frame)draw(el("After"),frame);
    else el("After").width=0;
    el("View").value=which;
  }
  el("View").onchange=()=>display(el("View").value);
  el("Reset").onclick=()=>request({operation:"reset"});
  el("Help").textContent=DARKROOM_CONTRACTS.map(c=>c.name+"("+c.parameters.map(p=>p.name+(p.min===undefined?(p.format?" #rrggbb":" text"):" "+p.min+".."+p.max+(p.integer?" integer":""))).join(", ")+")\n"+c.description).join("\n\n");
  return Object.freeze({request,execute,syncRecipe,initial:examples[0].source});
}
