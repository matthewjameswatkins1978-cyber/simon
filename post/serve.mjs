import {wake} from './wake.mjs'
import {relay} from './relay.mjs'
const bridge=relay('http://127.0.0.1:47823')
import http from 'node:http'
import fs from 'node:fs'
const allowed=new Set(['index.html','app.mjs','model.mjs','studio.mjs','conversation.mjs','style.css','harness.html','harness.mjs'])
const server=http.createServer((req,res)=>{
  if(req.headers.host!=='127.0.0.1:47823') return res.writeHead(403).end()
  if(req.url==='/ask')return wake(req,res)
  if(req.url==='/bridge')return bridge(req,res)
  if(req.method!=='GET')return res.writeHead(405).end()
  if(req.url==='/') return res.writeHead(302,{Location:'/post/index.html'}).end()
  const url=req.url
  const path=url==='/exhibit/repl-worker.bundle.js'?'../exhibit/repl-worker.bundle.js':
    url.startsWith('/post/') && allowed.has(url.slice(6))?url.slice(6):null
  if(!path) return res.writeHead(404).end()
  fs.readFile(new URL(path,import.meta.url),(err,data)=>{
    if(err) return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css':'text/javascript','X-Frame-Options':'DENY','Cache-Control':'no-store'})
    res.end(data)
  })
})
server.listen(47823,'127.0.0.1',()=>console.log('POST http://127.0.0.1:47823/post/index.html'))
