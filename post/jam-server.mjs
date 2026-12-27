import http from 'node:http'
import {readFileSync} from 'node:fs'
const assets=new Map()
for(const name of 'index.html app.mjs style.css model.mjs runtime.html runtime.css boot.mjs contract.mjs governor.mjs jam.html jam.css jam.mjs pulse.wav tide.mp4 engine.js meter.js tempo.mjs materials.mjs show.mjs living.mjs plates.js visualiser.mjs bucket.mjs film.mjs groove.mjs groove-ui.mjs assistant.mjs planner.mjs worker.js'.split(' ')){
 const type=({html:'text/html; charset=utf-8',css:'text/css',mp4:'video/mp4',wav:'audio/wav'})[name.split('.').pop()]||'text/javascript'
 assets.set(name==='worker.js'?'/exhibit/repl-worker.bundle.js':'/post/'+name,[type,readFileSync(new URL(name,import.meta.url))])
}
http.createServer((r,s)=>{
 if(r.headers.host!=='127.0.0.1:47830'||r.method!=='GET')return s.writeHead(403).end()
 if(r.url==='/favicon.ico')return s.writeHead(204).end();if(r.url==='/')return s.writeHead(302,{Location:'/post/runtime.html'}).end();const file=assets.get(r.url)
 if(!file)return s.writeHead(404).end()
 s.writeHead(200,{'Content-Type':file[0],'X-Frame-Options':'SAMEORIGIN','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"})
 s.end(file[1])
}).listen(47830,'127.0.0.1',()=>console.log('http://127.0.0.1:47830/'))
