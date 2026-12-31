import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {relative,resolve,dirname,sep} from "node:path";

let digest:string|undefined;
/** Hash the actual transitive ESM build, including uncommitted compiler changes.
 * No working directory, git executable, wall clock or absolute paths in the ID. */
export function compilerBuild(){
  if(digest)return digest;
  const root=fileURLToPath(new URL("../",import.meta.url));
  const files=new Map<string,string>();
  function visit(file:string){
    const name=relative(root,file).split(sep).join("/");
    if(files.has(name)||name.startsWith(".."))return;
    const contents=readFileSync(file,"utf8").replaceAll("\r\n","\n");
    files.set(name,contents);
    for(const m of contents.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"'\n]+\.js)["']/g))
      visit(resolve(dirname(file),m[1]!));
  }
  visit(resolve(root,"src/cli.js"));
  visit(resolve(root,"src/publish.js"));
  const h=createHash("sha256");
  for(const name of [...files.keys()].sort())h.update(JSON.stringify([name,files.get(name)]));
  digest="sha256:"+h.digest("hex");
  return digest;
}
