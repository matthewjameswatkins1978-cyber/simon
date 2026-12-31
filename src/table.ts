import {check,plan,type SimonValue} from "./core/index.js";
import {sha256Hex} from "./core/hash.js";
import {ALL_STD_LIBRARIES} from "./stdlib/index.js";
import {createManifest} from "./host/registry.js";
import {DATA_CAPABILITIES} from "./host/reference-capabilities.js";
import {run} from "./host/runner.js";
import {evaluate} from "../exhibit/live-worker.js";
import {printImports,prepareProof} from "../exhibit/print.js";
import {clockLibrary} from "../exhibit/clock.js";
import {csv,versions} from "./publication-meta.js";

export interface TableOptions {event?:string;payload?:unknown;state?:unknown}
const json=(v:unknown)=>JSON.stringify(v,null,2)+"\n";
export function composeTable(source:string,options:TableOptions={}){
  const {event,payload=null,state=null}=options;
  if(Buffer.byteLength(source)>65536||Buffer.byteLength(json(options))>65536)throw Error("Source and table inputs must each fit in 64 KiB");
  let result:unknown;
  const emitted:Record<string,unknown>[]=[];
  if(/^\s*\/\/\s*@print\b/.test(source)){
    if(state!==null)throw Error("Print tables are stateless");
    const r=prepareProof(source,event??"render")((payload??{}) as Record<string,number>);
    if(!r.print)throw Object.assign(Error("Invalid print table"),{diagnostics:r.diagnostics??[r.error]});
    result=r.readouts;
  }else if(event){
    const manifest=createManifest(DATA_CAPABILITIES.filter(c=>c.name==="data.emit"));
    const c=check(source,{manifest,libraries:[...ALL_STD_LIBRARIES,clockLibrary,...printImports(source)]});
    if(c.status!=="valid")throw Object.assign(Error("Invalid event programme"),{diagnostics:c.diagnostics});
    const p=plan(c,event,payload as SimonValue,state as SimonValue);
    if(!p.ok)throw Object.assign(Error("Cannot plan "+event),{diagnostics:[p.error]});
    const r=run(p,manifest,{allowedCapabilities:new Set(["data.emit"]),maxActions:1024,maxPayloadBytes:1000000},{
      "data.emit":([channel,value])=>{emitted.push({channel,...value as Record<string,unknown>});return "ok";}
    });
    if(r.status!=="ok")throw Error("Table actions refused: "+r.status);
    result=p.state;
  }else{
    if(payload!==null||state!==null)throw Error("Provide --event for table inputs");
    const r=evaluate({operation:"run",source,definitions:[]});
    if(r.status!=="ok"||!("value" in r)||r.actions?.length)throw Object.assign(Error("Expected a pure expression or a named event"),{diagnostics:"diagnostics" in r?r.diagnostics:[]});
    result=r.value;
  }
  const list=emitted.length?emitted:Array.isArray(result)?result:[result];
  const rows=list.map(x=>x&&typeof x==="object"&&!Array.isArray(x)?x:{value:x});
  if(!emitted.length&&result==null)throw Error("No data returned");
  const files:Record<string,string>={"source.simon":source,"parameters.json":json({event,payload,state}),
    "data.json":json(rows),"data.csv":csv(rows),"result.json":json(result)};
  if(Buffer.byteLength(files["data.csv"]!)>12000000)throw Error("Table exceeds 12 MB");
  const sha256=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,sha256Hex(s)]));
  files["receipt.json"]=json({format:"simon.table/1",...versions(source),event,rows:rows.length,sha256});
  return files;
}
