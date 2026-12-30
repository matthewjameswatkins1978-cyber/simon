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
const press = await bundle("exhibit/print-worker.ts");
const moduleBuild = await build({entryPoints:["exhibit/print.ts"],bundle:true,platform:"node",format:"esm",write:false});
const {printCatalog}=await import("data:text/javascript;base64,"+Buffer.from(moduleBuild.outputFiles[0].contents).toString("base64"));
const app = await bundle("exhibit/live.js", { WORKER_SOURCE: JSON.stringify(worker), PRINT_SOURCE:JSON.stringify(press), PRINT_CATALOG:JSON.stringify(printCatalog) });
const template = readFileSync("exhibit/live.template.html", "utf8");
const page = template.replace("/* SIMON_APP */", () => app.replace(/<\/script/gi, "<\\/script"));
writeFileSync("exhibit/repl.html", page);
console.log("Built standalone exhibit/repl.html");
