const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const file=process.argv[2].endsWith('.html')
 const host=!file&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=file?require('node:url').pathToFileURL(process.argv[2]).href:await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720},offline:file})
 p.setDefaultTimeout(14000)
 const errors=[];p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 // Tap the real master output in this test page, before the virtual speakers.
 await p.addInitScript(()=>{
   window.slow=[]
   new PerformanceObserver(list=>{for(const e of list.getEntries())slow.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask'})
   const connect=AudioNode.prototype.connect
   AudioNode.prototype.connect=function(dest,...args){
     if(dest===this.context.destination&&this instanceof GainNode){
       const tap=this.context.createAnalyser()
       connect.call(this,tap)
       const buf=new Float32Array(tap.fftSize)
       window.peak=()=>{tap.getFloatTimeDomainData(buf);return Math.max(...buf.map(Math.abs))}
     }
     return connect.call(this,dest,...args)
   }
 })
 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 const bank=i=>desk.locator('#gbBanks button').nth(i).click()
 const pad=(i,j)=>click('pad-'+i+'-'+j)
 const wait=ms=>p.waitForTimeout(ms)
 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 await el('start:enabled').waitFor()
 await click('grooveTab');await bank(1)
 await click('gbNow');await click('start')
 await wait(300)
 await p.waitForFunction(()=>peak()>.008)
 assert.equal(await el('gbLive').innerText(),'LIVE B')
 await el('gbWrite').click()
 await pad(3,1)
 await el('gbNote').selectOption('12');await click('gbSlide')
 await el('gb-length').fill('13')
 await el('gbWrite').click()
 if(!file){
   const s=await read()
   assert.equal(s.groove.live.rows[3].length,13)
   assert.equal(s.groove.live.rows[3].notes[1],12)
   assert.ok(s.groove.live.rows[3].slides[1])
 }
 await click('gbRecord');await p.keyboard.press('s')
 assert.match(await el('status').innerText(),/Recorded in draft/)
 await click('gbRecord')
 if(!file)console.log('after editing', (await read()).missed)
 await click('mute');await wait(250)
 assert.ok((await p.evaluate(()=>peak()))<.0001)
 await click('mute')
 await bank(2)
 await el('gbGridSize').selectOption('4')
 await click('gbQueue')
 await bank(3)
 await el('gbLive').getByText('LIVE C',{exact:true}).waitFor()
 if(!file){
   const s=await read()
   assert.equal(s.mix,0)
   assert.equal(s.groove.liveBank,2)
   assert.equal(s.groove.bank,3)
   assert.equal(s.groove.live.rows[2].length,16)
 }
 if(!file)console.log('after groove', (await read()).missed)
 await click('previewTab');await click('both');await click('grooveTab')
 await click('gbScene')
 await el('gbLive').getByText('LIVE D',{exact:true}).waitFor()
 await wait(620)
 assert.equal(await el('mix').inputValue(),'50')
 if(!file)console.log('before reload', (await read()).missed)
 await p.keyboard.press('Control+Alt+r')
 await click('grooveTab')
 assert.equal(await el('gbLive').innerText(),'LIVE D')
 await p.waitForFunction(()=>peak()>.008)
 if(!file){
   const s=await read()
   console.log('long tasks',await p.evaluate(()=>slow))
   console.log({meter:s.meter,frames:s.frames,missed:s.missed,worklet:s.meter.blocks,gaps:s.meter.gaps,failures:s.health.picture.failures})
   assert.equal(s.health.picture.failures,0);assert.equal(s.meter.gaps,0)
   assert.equal(s.groove.live.rows[2].length,15)
 }
 await click('stop');await wait(200)
 assert.equal(await p.evaluate(()=>peak()),0)
 assert.deepEqual(errors,[])
 console.log('PASS live step writing, bass, pad recording, master audio, launch isolation, paired cue, reload and stop')
 }finally{if(host)host.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
