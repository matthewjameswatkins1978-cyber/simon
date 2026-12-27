const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const fs=require('node:fs'),http=require('node:http')
 // Isolated test host, using only the bundled Pulse fixture. The shipped
 // worklet does not copy or retain PCM. Check an entire 12-second interval.
 const meter=fs.readFileSync('post/meter.js','utf8').replace('class Meter extends AudioWorkletProcessor {',`class Meter extends AudioWorkletProcessor {
   samples=new Float32Array(48000*12); cursor=0; first=-1
 `).replace('this.last=currentFrame+x.length',`
   if(this.cursor===0)this.first=currentFrame
   if(this.cursor<this.samples.length){
     this.samples.set(x,this.cursor)
     this.cursor+=x.length
     if(this.cursor===this.samples.length)this.port.postMessage({fixture:this.samples,first:this.first},[this.samples.buffer])
   }
   this.last=currentFrame+x.length`)
 const jam=fs.readFileSync('post/jam.mjs','utf8').replace('if(data.ready)',`
    if(data.fixture){
      const actual=data.fixture,ref=buffer.getChannelData(0)
      let start=Math.round(stats.audioStart*audio.sampleRate)-data.first
      let wrong=0,firstMismatch=null,max=0
      for(let i=0;i<actual.length;i++){
        const expected=i<start?0:ref[(i-start)%ref.length]
        const diff=Math.abs(actual[i]-expected)
        if(diff>1e-6){wrong++;firstMismatch??=i}
        max=Math.max(diff,max)
      }
      stats.fixture={wrong,max,firstMismatch,start,samples:actual.length,pcm:ref.length}
      return
    }
    if(data.ready)`)
 const server=http.createServer((req,res)=>{
   let f=req.url.slice(6)
   if(req.url==='/exhibit/repl-worker.bundle.js')f='worker.js'
   else if(!/^\/post\/[a-z0-9-]+\.(mjs|js|css|html|mp4|wav)$/.test(req.url)){res.writeHead(404);return res.end()}
   if(!fs.existsSync('post/'+f)){res.writeHead(404);return res.end()}
   res.setHeader('Content-Type',({html:'text/html',css:'text/css',wav:'audio/wav',mp4:'video/mp4'})[f.split('.')[1]]||'text/javascript')
   res.end(f==='meter.js'?meter:f==='jam.mjs'?jam:fs.readFileSync('post/'+f))
 })
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 server.unref()
 const url='http://127.0.0.1:'+server.address().port+'/post/runtime.html'
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8000)

 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 await el('start:enabled').waitFor({timeout:14000})
 await click('start')
 const popup=p.waitForEvent('popup');await click('out');await popup
 await click('both');await click('cut')
 for(let i=0;i<6;i++){
   await click('mediaTab')
   await el('trim').fill(i%2?'0':'2')
   await el('file').setInputFiles('post/tide.mp4')
   await p.waitForTimeout(1200)
   await click('artTab');await click(i%2?'press':'tideFX');await click('cut')
   await p.keyboard.press('Control+Alt+r');await p.waitForTimeout(1200)
 }
 const result=await p.evaluate(async()=> (await import('./jam.mjs')).report())
 console.log(result.fixture,result.meter)
 assert.equal(result.fixture.samples,576000);assert.equal(result.fixture.wrong,0)
 await click('stop');assert.deepEqual(errors,[])
 }finally{server.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
