// From the repository root run node post/build-offline.mjs [output.html].
import fs from 'node:fs'
import {build} from 'esbuild'
const read=name=>fs.readFileSync('post/'+name,'utf8')
const b64=name=>fs.readFileSync('post/'+name).toString('base64')
function swap(s,match,replacement){
 if(!s.includes(match))throw Error('Missing offline binding '+match)
 return s.replaceAll(match,()=>replacement)
}
async function bundle(src){
 const result=await build({stdin:{contents:src},bundle:true,format:'iife',write:false,minify:true,target:'es2022',
   plugins:[{name:'post',setup(b){
     b.onResolve({filter:/^\.\/[\w-]+\.m?js$/},a=>({path:a.path.slice(2),namespace:'post'}))
     b.onLoad({filter:/.*/,namespace:'post'},a=>({contents:read(a.path),loader:'js'}))
   }}]})
 return '<script>'+result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>'
}
const style=name=>'<style>'+read(name+'.css')+'</style>'
const attr=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;')
const inline=(page,id,body)=>swap(page,'src="'+id+'.html"','srcdoc="'+attr(body)+'"')
const workerURL="'data:text/javascript;base64,"+b64('worker.js')+"'"
const terminalCode='const localWorker='+workerURL+';\n'+swap(read('app.mjs'),"'../exhibit/repl-worker.bundle.js'",'localWorker')
const terminal=swap(swap(read('index.html').replace(/<meta http-equiv="Content-Security-Policy"[^>]+>/,''),
 '<link rel="stylesheet" href="style.css">',style('style')),
 '<script type="module" src="app.mjs"></script>',await bundle(terminalCode))
let desk=swap(read('jam.html'),'<link rel=stylesheet href=jam.css>',style('jam'))
desk=inline(swap(desk,'<script type=module src=boot.mjs></script>',''),'index',terminal)
let host=swap(read('jam.mjs'),"shell.src='jam.html'","shell.srcdoc=shell.srcdoc")
host=swap(host,"fetch('pulse.wav').then(r=>r.arrayBuffer())","Promise.resolve(bytes('"+b64('pulse.wav')+"').buffer)")
host=swap(host,"await (await fetch('tide.mp4')).blob()","new Blob([bytes('"+b64('tide.mp4')+"')],{type:'video/mp4'})")
host=swap(host,"audio.audioWorklet.addModule('resonance.js')","audio.audioWorklet.addModule('data:text/javascript;base64,"+b64('resonance.js')+"')")
host=swap(host,"audio.audioWorklet.addModule('meter.js')","audio.audioWorklet.addModule(meterURL)")
host="const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));const meterURL='data:text/javascript;base64,"+b64('meter.js')+"';\n"+host
const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' blob: data:; style-src \'unsafe-inline\'; worker-src blob: data:; media-src blob:; frame-src \'self\' about:; img-src data: blob:; base-uri \'none\'; form-action \'none\'">'
let page=swap(read('runtime.html'),'<link rel=stylesheet href=runtime.css>',policy+style('runtime'))
page=inline(page,'jam',desk)
page=swap(page,'<script type=module src="jam.mjs"></script>',await bundle(host))
fs.writeFileSync(process.argv[2]||'../POST-Web-Player.html',page)


