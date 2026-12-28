import {build} from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
for(const [input,outfile] of [['post/resonance-worklet.mjs','post/resonance.js'],['post/plates.mjs','post/plates.js'],['exhibit/repl-worker.ts','post/worker.js'],['post/engine.mjs','post/engine.js']]){
 const r=await build({entryPoints:[input],bundle:true,write:false,format:'esm',minify:true,plugins:[{name:'local',setup(b){
 b.onResolve({filter:/.*/},a=>{
 let p=path.resolve(path.dirname(a.importer||'./'),a.path)
 if(!fs.existsSync(p))p=p.replace(/\.js$/,'.ts')
 return {path:p,namespace:'local'}
 })
 b.onLoad({filter:/.*/,namespace:'local'},a=>({contents:fs.readFileSync(a.path),loader:a.path.endsWith('.ts')?'ts':'js'}))
 }}]})
 fs.writeFileSync(outfile,r.outputFiles[0].contents)
}
