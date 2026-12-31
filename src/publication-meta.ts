import {createRequire} from "node:module";
import {SIMON_SEMANTICS_VERSION} from "./core/index.js";
import {printImports,printCatalog} from "../exhibit/print.js";
const compilerVersion:string=createRequire(import.meta.url)("../../package.json").version;
export function versions(source:string){
  const libraries=printImports(source);
  const frameworks:Record<string,string>=Object.fromEntries(libraries.map(l=>[l.id,l.version]));
  if(/^\s*\/\/\s*@print\b/.test(source)){
    for(const name of ["baby.graphics","std.print","std.clock","cap.print"]){
      const fn=printCatalog.find(f=>f.module===name);
      if(fn)frameworks[name]=fn.version;
    }
  }
  return {compilerVersion,semanticsVersion:SIMON_SEMANTICS_VERSION,frameworks};
}

type Row=Record<string,unknown>;
export function csv(rows:readonly Row[]){
  if(!rows.length)throw Error("No rows to export");
  const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))];
  if(!keys.length||keys.length>256||rows.length*keys.length>100000)throw Error("Expected 1..256 columns and at most 100000 cells");
  function cell(value:unknown){
    if(value===null||value===undefined)return "";
    if(typeof value==="number"||typeof value==="boolean")return String(value);
    let s=typeof value==="string"?value:JSON.stringify(value);
    if(/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }
  return [keys.map(cell).join(","),...rows.map(row=>keys.map(k=>cell(Object.hasOwn(row,k)?row[k]:null)).join(","))].join("\n")+"\n";
}
