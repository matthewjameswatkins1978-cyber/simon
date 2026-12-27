const {chromium}=require(process.env.PW||'playwright'),http=require('node:http'),fs=require('node:fs')
const server=http.createServer((req,res)=>{
 const file=req.url==='/exhibit/repl-worker.bundle.js'?'post/worker.js':req.url.slice(1)
 if(!/^(post\/[\w.-]+|exhibit\/repl-worker.bundle.js)$/.test(file)|| !fs.existsSync(file)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript')
 res.end(fs.readFileSync(file))
})
server.listen(0,'127.0.0.1',async()=>{
 let b
 try{
 b=await chromium.launch({channel:'chrome',headless:true})
 const p=await b.newPage()
 p.setDefaultTimeout(3500)
 p.on('pageerror',e=>console.error(e.message))
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150))})
 await p.goto('http://127.0.0.1:'+server.address().port+'/post/index.html')
 const send=async s=>{await p.fill('#prompt',s); await p.click('#run');await p.waitForSelector('#run:enabled');const last=p.locator('article').last()
 const actual=await last.locator('pre').first().innerText()
 if(await last.getAttribute('data-error')==='true' && s!=='unknown + 1') throw Error(s+': '+actual)
 console.log(s.slice(0,30),actual.slice(0,45))
 return actual}
 for(const s of ['6 * 7','let n = 9','n + 3','fn twice(x: num) -> num { x * 2 }','twice(4)','[1,2,3]','true','"hello"',':help',':type n','unknown + 1']) await send(s)
 const assert=require('node:assert/strict')
 assert.equal(await send('twice(n)'),'18')
 assert.equal(await send(':type n'),'num')
 assert.match(await send('unknown + 1'),/Undefined/)
 await send('['+Array(512).fill('1').join(',')+']')
 await p.selectOption('#layout','Split')
 const [h]=await Promise.all([p.waitForEvent('popup'),p.click('#pair')])
 h.setDefaultTimeout(3000)
 await p.click('#control')
 await h.waitForFunction(()=>document.querySelector('#result').innerText.includes('version'))
 for(const s of ['twice(missing)','[1, twice(3), 4]']){
 await h.fill('#source',s);await h.click('#draft');await p.waitForFunction(v=>document.querySelector('#prompt').value===v,s)
 await h.waitForFunction(v=>document.querySelector('#result').innerText.includes(v),s)
 await h.click('#submit')
 await h.waitForFunction(()=>document.querySelector('#result').innerText.includes('status'))
 const answer=JSON.parse(await h.innerText('#result'))
 if(s.includes('missing')) assert.equal(answer.status,'validation_error')
 else {assert.equal(answer.status,'ok');assert.equal(await p.locator('article:last-child .bars i').count(),3)}
 console.log(answer.status,answer.result)
 }
 await h.fill('#source','n + 5');await h.click('#draft')
 await p.waitForFunction(()=>document.querySelector('#prompt').value==='n + 5')
 await p.keyboard.press('Escape')
 console.log('reclaimed',await p.inputValue('#prompt'))
 assert.equal(await p.inputValue('#prompt'),'n + 5')
 assert.equal(await send('n + 7'),'16')
 await h.click('#submit')
 assert.equal(await send('twice(n)'),'18')
 console.log('PASS',b.version())
 }catch(e){console.error(e.message);process.exitCode=1}finally{if(b)await b.close();server.close()}
})

