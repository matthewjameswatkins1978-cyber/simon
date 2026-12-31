import {composeTable} from "./table.js";
export {composeTable,type TableOptions} from "./table.js";
import {composeFigure,figureInfo,embedTag} from "./figure.js";
export {composeFigure,describeFigure,figureInfo} from "./figure.js";
import fs from "node:fs";
import path from "node:path";

import {edition,printFrame,type Controls} from "./edition.js";
import {catalog,nearest,printInfo} from "./print-discovery.js";
import {plate,pinned,type PlateSettings} from "./plate.js";
import {createOfflineCliModuleResolver} from "./local-modules.js";
import {pngHash,pngSize,raster} from "./print-png.js";
import {isValidModuleId} from "./core/index.js";
import {evaluate} from "../exhibit/live-worker.js";
import {extractSceneFromValueAndActions} from "../exhibit/lib/repl-media.js";
import {renderSceneDom,serializeNode,type DomNodeLike,type SvgSceneDescriptor} from "../exhibit/lib/safe-dom.js";



export function compose(source:string,options:Partial<Parameters<typeof edition>[1]>&PlateSettings={}){
  if(/^\s*\/\/\s*@print\b/.test(source)&&(options.frames??1)===1){
    if(options.stepMs!==undefined&&(!Number.isInteger(options.stepMs)||options.stepMs<16||options.stepMs>60000))throw Error("Invalid stepMs");
    return plate(source,options.event??"render",options.parameters??{},options);
  }
  if(options.heavy||options.layer||options.preview||options.viewBox||options.svgSize||options.moduleResolver)
    throw Error("Offline plate settings require a single // @print still");
  return edition(source,{parameters:{},frames:1,stepMs:100,...options},still);
}

// Use the browser's allowlisted renderer with a minimal in-memory document.
function vector(scene:SvgSceneDescriptor) {
  const doc={
    createElementNS(ns:string,localName:string){
      const attributes:Record<string,string> = localName==="svg"?{xmlns:ns}:{};
      const childNodes:DomNodeLike[]=[];
      return {localName,attributes,childNodes,
        setAttribute(k:string,v:string){attributes[k]=v;},
        appendChild(n:DomNodeLike){childNodes.push(n);}};
    },
    createTextNode(nodeValue:string){return {nodeType:3,nodeValue,setAttribute(){throw Error('Text node');},appendChild(){throw Error('Text node');}};}
  };
  const result=renderSceneDom({replaceChildren(){}},scene,doc,{responsive:false});
  if(!result.ok) throw Error(result.error.message);
  return serializeNode(result.root);
}

function still(source:string,parameters:Controls,parts:string[],event="render"){
  if(/^\s*\/\/\s*@print\b/.test(source))return printFrame(source,parameters,parts,event);
  const r=evaluate({operation:"run",definitions:[],source,event,parameters:Object.keys(parameters).length?parameters:undefined});
  if(r.status!=="ok")throw Object.assign(Error("Invalid drawing"),{diagnostics:"diagnostics" in r?r.diagnostics:[r]});
  const handler="definitions" in r&&r.definitions?.some(d=>d.kind==="on"&&d.name===event);
  if(event!=="render"&&!handler&&!("segments" in r))throw Error("Unknown drawing event "+event);
  const actual="parameters" in r?r.parameters??{}:handler?parameters:{};
  for(const key of Object.keys(parameters))if(!Object.hasOwn(actual,key))throw Error("Unknown control "+key);
  const actions="actions" in r?r.actions??[]:[];
  if(actions.some(a=>a.effect!=="graphics"))throw Error("Only graphics can be published.");
  if(actions.length>200 && !("segments" in r))throw Error("Split drawings above 200 actions into print layers.");
  const scene:SvgSceneDescriptor|null="segments" in r && r.segments?{
    width:220,height:220,viewBoxX:-110,viewBoxY:-110,background:"#10121b",
    elements:r.segments.map(({x1,x2,y1,y2,color,width})=>
      ({type:"line",x1,x2,y1,y2,stroke:color,"stroke-width":width,"stroke-linecap":"round"}))
  }:extractSceneFromValueAndActions("value" in r?r.value:null,actions,[]);
  if(!scene?.elements.length)throw Error("Expected a drawing, scene, plate or // @print programme.");
  const svg=vector(actions.length?{...scene,background:"#10121b"}:scene);

  return {svg,width:scene.width,height:scene.height,parameters:actual};
}

function read(file:string,limit:number){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error("Expected a bounded regular file: "+file);
  return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(fs.readFileSync(file));
}
function compare(dir:string,files:Record<string,string>){
  for(const [name,value] of Object.entries(files))
    if(read(path.join(dir,name),Buffer.byteLength(value))!==value)throw Error("Verification failed: "+name);
}
function controls(raw:string):Controls{
  const obj=JSON.parse(raw);
  if(!obj||typeof obj!=="object"||Array.isArray(obj)||!Object.values(obj).every(Number.isFinite))
    throw Error("Expected numeric parameters.");
  return obj;
}
export function publish(cmd:string,args:string[]){
  if(cmd!=="render"&&cmd!=="verify")throw Error("Use render or verify.");
  if(args[0]==="--help"||args[0]==="--describe")return {
    status:"ok",format:"simon.render/1",
    usage:["simon render file.simon --svg [--params file.json] [--param name=number] [--frames N --step-ms N] [--out new-folder] [--dry-run] [--interactive | --table] [--event name] [--payload json] [--state json]","simon verify folder"],
    interactive:figureInfo,table:{files:["data.json","data.csv","result.json"],events:"Use --event name with optional --payload and --state JSON. Only data.emit is granted."},
    example:"examples/publishing/clock.simon",limits:{frames:[1,120],stepMs:[16,60000],sourceBytes:65536,bakeBytes:12000000},
    inputs:["console drawing","scene","segment plate","// @print with optional numeric controls"],
    animation:"Use a // @print render event with time_ms:num. Each step advances simulated time by stepMs.",
    plate:{format:"simon.plate/1",...printInfo,flags:["--svg-size WxH","--view-box x,y,w,h","--png WxH","--module id=file","--module-dir path","--heavy-print","--preview cover|column|phone","--layer name"]},
    suggestions:args[1]&&!catalog.some(f=>f.name.startsWith(args[1]!))?nearest(args[1]):[],
    functions:args[0]==="--describe"?catalog.filter(f=>!args[1]||f.name.startsWith(args[1])):undefined
  };
  const input=args.shift();
  if(!input)throw Error("Use simon render file.simon --svg or simon verify directory");
  if(cmd==="verify"){
    const trusted=args.length===1&&args[0]==="--heavy-print";
    if(args.length&&!trusted)throw Error("Unexpected arguments");
    const receipt=JSON.parse(read(path.join(input,"receipt.json"),1000000));
    const {format,frames,stepMs,event}=receipt;
    if(receipt.heavy&&!trusted)throw Error("Trusted offline verification requires --heavy-print");
    const raw=read(path.join(input,"parameters.json"),65536);
    const source=read(path.join(input,"source.simon"),65536);
    const files=format==="simon.plate/1"?plate(source,event,controls(raw),{
      heavy:receipt.heavy,preview:receipt.preview,layer:receipt.layer,viewBox:receipt.viewBox,svgSize:receipt.svgSize,
      moduleResolver:receipt.modules.length?pinned(receipt.modules):undefined})
      :format==="simon.table/1"?composeTable(source,JSON.parse(raw))
      :format===figureInfo.format?composeFigure(source,controls(raw),event)
      :edition(source,{parameters:controls(raw),frames,stepMs,event},still);
    if(receipt.png){
      const name=path.join(input,"artwork.png");
      const stat=fs.lstatSync(name);
      if(!stat.isFile()||stat.size>40000000)throw Error("Invalid PNG");
      attachPng(files,fs.readFileSync(name),receipt.png.width,receipt.png.height);
    }
    compare(input,files);
    return {status:"verified",directory:input,frames,format,states:JSON.parse(files["receipt.json"]!).states};
  }
  let interactive=false,baking=false,table=false,event:string|undefined,payload:unknown,state:unknown;
  const options:PlateSettings={},dirs:string[]=[],pairs:string[]=[];
  let png:number[]|undefined;
  let dry=false,base:Controls={};
  let out=input.replace(/\.simon$/i,"")+".render",frames=1,stepMs=100;
  const parameters:Controls=Object.create(null);
  while(args.length){
    const key=args.shift();
    if(key==="--table"||key==="--csv"){table=true;continue;}
    if(key==="--heavy-print"){options.heavy=true;continue;}
    if(key==="--interactive"){interactive=true;continue;}
    if(key==="--frames"||key==="--step-ms"||key==="--svg")baking=true;
    if(key==="--svg")continue;
    if(key==="--dry-run"){dry=true;continue;}
    const value=args.shift();
    if(!value)throw Error("Missing argument for "+key);
    if(key==="--out")out=value;
    else if(key==="--module-dir")dirs.push(value);
    else if(key==="--module"){
      const i=value.indexOf("=");
      if(i<1||!isValidModuleId(value.slice(0,i))||!value.slice(i+1))throw Error("Expected --module id=file");
      pairs.push(value);
    }
    else if(key==="--view-box")options.viewBox=value.split(",").map(Number);
    else if(key==="--svg-size")options.svgSize=value.toLowerCase().split("x").map(Number);
    else if(key==="--preview")options.preview=value as PlateSettings["preview"];
    else if(key==="--layer")options.layer=value;
    else if(key==="--png"){
      png=value.toLowerCase().split("x").map(Number);
      if(png.length!==2)throw Error("Expected --png WIDTHxHEIGHT");
      pngSize(png[0]!,png[1]!);
    }
    else if(key==="--event")event=value;
    else if(key==="--payload")payload=JSON.parse(value);
    else if(key==="--state")state=JSON.parse(value);
    else if(key==="--params")base=controls(read(value,4096));
    else if(key==="--frames")frames=Number(value);
    else if(key==="--step-ms")stepMs=Number(value);
    else if(key==="--param"){
      const [name,v,...extra]=value.split("=");
      if(!name||!v?.trim()||extra.length||!Number.isFinite(Number(v))||Object.hasOwn(parameters,name))
        throw Error("Use --param name=number once per control");
      parameters[name]=Number(v);
    }else throw Error("Unknown argument "+key);
  }
  if(pairs.length||dirs.length)options.moduleResolver=createOfflineCliModuleResolver(dirs,pairs);
  if(options.preview&&out===input.replace(/\.simon$/i,"")+".render")out=input.replace(/\.simon$/i,"")+".proof-"+options.preview;
  if((interactive||table||frames!==1)&&(Object.keys(options).length||png))throw Error("Plate options require an offline still");
  if(options.preview&&png)throw Error("PNG is a final export. Omit --preview.");
  if(interactive&&baking)throw Error("Interactive editions use the controls in @figure. Omit --svg, --step-ms and --frames.");
  const source=read(input,65536),settings={...base,...parameters};
  if(table&&(interactive||baking))throw Error("Use --table alone for data output");
  if(!table&&(state!==undefined||payload!==undefined))throw Error("Use --table for --state or --payload. Graphics use --param.");
  if(payload!==undefined&&Object.keys(settings).length)throw Error("Choose --payload or numeric controls");
  const files=table?composeTable(source,{event,payload:payload===undefined&&Object.keys(settings).length?settings:payload,state})
    :interactive?composeFigure(source,settings,event):compose(source,{parameters:settings,frames,stepMs,event,...options});
  if(table){
    if(!dry)writeEdition(out,files);
    return {status:dry?"preview":"ok",directory:out,files:Object.keys(files),receipt:JSON.parse(files["receipt.json"]!),verify:["simon","verify",out]};
  }
  const pngBytes=png&&!dry?raster(files["artwork.svg"]!,png[0]!,png[1]!):undefined;
  if(png&&pngBytes)attachPng(files,pngBytes,png[0]!,png[1]!);
  const image=options.preview?"preview.svg":interactive?"figure.html":frames>1?"replay.svg":"artwork.svg";
  const report={directory:out,files:[...Object.keys(files),...(png?["artwork.png"]:[])],
    budget:files["budget.json"]?JSON.parse(files["budget.json"]):undefined,
    png:png?pngSize(png[0]!,png[1]!):undefined,frames:interactive?undefined:frames,receipt:JSON.parse(files["receipt.json"]!),
    parameters:controls(files["parameters.json"]!),image,bytes:Buffer.byteLength(files[image]!),
    embed:interactive?embedTag:'<img src="'+image+'" width="160" alt="">',verify:["simon","verify",out,...(options.heavy?["--heavy-print"]:[])]};
  if(dry)return {status:"preview",...report,exists:fs.existsSync(out)};
  writeEdition(out,files,pngBytes);
  return {status:"ok",...report};
}
function writeEdition(out:string,files:Record<string,string>,pngBytes?:Buffer){
  if(fs.existsSync(out))throw Error("Destination already exists. Choose a fresh folder with --out.");
  fs.mkdirSync(out);
  try{
    for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(out,name),data,{flag:"wx"});
    if(pngBytes)fs.writeFileSync(path.join(out,"artwork.png"),pngBytes,{flag:"wx"});
    compare(out,files);
  }catch(error){
    throw Error("Incomplete render in "+out+": "+String(error));
  }
}

function attachPng(files:Record<string,string>,bytes:Buffer,w:number,h:number){
  const record=JSON.parse(files["receipt.json"]!);
  if(bytes.readUInt32BE(16)!==w||bytes.readUInt32BE(20)!==h)throw Error("PNG dimensions mismatch");
  record.png={...pngSize(w,h),bytes:bytes.length};
  record.sha256["artwork.png"]=pngHash(bytes);
  files["receipt.json"]=JSON.stringify(record,null,2)+"\n";
}
