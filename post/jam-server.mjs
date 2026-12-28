import http from 'node:http'
import {readFileSync} from 'node:fs'
const assets=new Map()
// Match the Windows resource allowlist so the development host includes every module.
const manifest=readFileSync(new URL('desktop/POST.csproj',import.meta.url),'utf8')
const files=manifest.match(/<EmbeddedResource Include="([^"]+)"/)[1].split(';')
for(const relative of files){
 const name=relative.slice(3)
 if(!/^[a-zA-Z0-9.-]+$/.test(name))throw Error('Unexpected app resource')
 const type=({html:'text/html; charset=utf-8',css:'text/css',mp4:'video/mp4',wav:'audio/wav'})[name.split('.').pop()]||'text/javascript'
 assets.set(name==='worker.js'?'/exhibit/repl-worker.bundle.js':'/post/'+name,[type,readFileSync(new URL(name,import.meta.url))])
}
const port=Number(process.env.POST_DEV_PORT||47830)
const server=http.createServer((r,s)=>{
 if(r.headers.host!=='127.0.0.1:'+server.address().port||r.method!=='GET')return s.writeHead(403).end()
 if(r.url==='/favicon.ico')return s.writeHead(204).end();if(r.url==='/')return s.writeHead(302,{Location:'/post/runtime.html'}).end();const file=assets.get(r.url)
 if(!file)return s.writeHead(404).end()
 s.writeHead(200,{'Content-Type':file[0],'X-Frame-Options':'SAMEORIGIN','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"})
 s.end(file[1])
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/post/runtime.html#studio'))
