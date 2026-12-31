import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

async function bundle(entry, define = {}) {
  const result = await build({
    entryPoints: [entry], bundle: true, platform: "browser", format: "iife",
    write: false, minify: true, target: "es2022", define,
    loader: { ".simon": "text" }
  });
  return result.outputFiles[0].text;
}
const worker = await bundle("exhibit/live-worker.ts");
// Ship the optional worker as inert text. Only a print job starts it.
const darkroom = await bundle("exhibit/darkroom-worker.ts");
const press = await bundle("exhibit/print-worker.ts");
const moduleBuild = await build({stdin:{contents:`
  export { contracts } from "./exhibit/darkroom.ts";
  export { printCatalog } from "./exhibit/print.ts";
  import { TYPE_SCENE_EL } from "./src/baby/graphics/element.ts";
  import { typeToString } from "./src/core/index.ts";
  export const markDeclaration = "type Mark = " + typeToString(TYPE_SCENE_EL);
`,resolveDir:process.cwd()},bundle:true,platform:"node",format:"esm",write:false});
const {contracts,printCatalog,markDeclaration}=await import("data:text/javascript;base64,"+Buffer.from(moduleBuild.outputFiles[0].contents).toString("base64"));
const maths = ["maths","connect"].flatMap(module=>{
  const recipes = "examples/baby/"+module+"/recipes/";
  return JSON.parse(readFileSync(recipes+"index.json","utf8")).map(({id,title,group})=>({
    id:module+"_"+id,title,group,source:readFileSync(recipes+id+".simon","utf8").replaceAll("\r\n","\n")
  }));
});
maths.push({id:"tide_dial",profile:"print",title:"Tide dial",group:"Publishing",source:readFileSync("examples/publishing/clock.simon","utf8")});
const app = await bundle("exhibit/live.js", { MATH_RECIPES:JSON.stringify(maths), DARKROOM_SOURCE:JSON.stringify(darkroom), DARKROOM_CONTRACTS:JSON.stringify(contracts), WORKER_SOURCE: JSON.stringify(worker), PRINT_SOURCE:JSON.stringify(press), PRINT_CATALOG:JSON.stringify(printCatalog), MARK_DECLARATION:JSON.stringify(markDeclaration) });
const template = readFileSync("exhibit/live.template.html", "utf8");
const page = template.replace("/* SIMON_APP */", () => app.replace(/<\/script/gi, "<\\/script"));
writeFileSync("exhibit/repl.html", page);
console.log("Built standalone exhibit/repl.html");
