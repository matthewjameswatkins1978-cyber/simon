const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const duration=Number(process.argv[2]||15)*1000
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 const errors=[],samples=[]
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.log(m.text())})
 page.setDefaultTimeout(7000)
 await page.context().route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:47830/')?r.continue():r.abort())
 await page.goto('http://127.0.0.1:47830/post/jam.html')
 const read=()=>page.evaluate(async()=> (await import('./jam.mjs')).report())
 const click=id=>page.click('#'+id)
 const wait=ms=>page.waitForTimeout(ms)
 const change=(id,value)=>page.evaluate(([id,value])=>{
 const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('input'))
 },[id,value])
 console.log(browser.version())
 await page.waitForFunction(()=>!!document.querySelector('#take').onclick)
 await page.evaluate(()=>document.querySelector('#take').click())
 await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:15000}).catch(async e=>{console.log(await page.innerText('body'));throw e})
 const initial=await read()
 assert.equal(initial.receipts.find(r=>r.action==='arm').result,'refused')
 assert.equal(initial.uniqueFrames,96)
 console.log('ready',initial.prepMs)
 await change('scrub',63);assert.equal((await read()).frame,63)
 await click('trigger');assert.equal((await read()).frame,0)
 await click('start')
 const begin=Date.now()
 await wait(300)
 await click('both');await click('take');await click('cancel')
 assert.equal((await read()).mix,0)
 await wait(1900)
 assert.equal((await read()).mix,0)
 await click('take');await click('b')
 await wait(2100)
 const first=await read()
 assert.equal(first.mix,.5)
 console.log('first take',first.late)
 const popup=page.waitForEvent('popup')
 await click('out')
 const output=await popup
 assert.equal(await output.locator('canvas').count(),1)
 assert.equal(await output.innerText('body'),'')
 await click('terminalTab')
 const term=page.frames()[1]
 async function send(code,expected){
 await term.fill('#prompt',code);await term.click('#run')
 await term.waitForSelector('#run:enabled')
 assert.equal(await term.locator('article').last().locator('pre').first().innerText(),expected)
 }
 await send('6 * 7','42')
 const before=await read()
 await term.evaluate(()=>{
 const el=document.querySelector('#prompt')
 el.value='['+'1,'.repeat(30000)+'1]'
 document.querySelector('#run').click()
 if(document.querySelector('#stop').disabled)throw Error('No pending command')
 document.querySelector('#stop').click()
 })
 await term.waitForSelector('#run:enabled')
 console.log(await term.innerText('#state'))
 await send('40 + 3','43')
 await click('previewTab')
 assert.ok((await read()).beat>before.beat)
 assert.equal((await read()).rev,before.rev)
 await click('reverse')
 const frame=(await read()).frame
 await wait(300)
 const delta=(frame-(await read()).frame+96)%96
 assert.ok(delta>=4&&delta<=15)
 await click('reverse');await click('trigger')
 await click('take');await click('black');assert.equal((await read()).pending,null)
 assert.equal((await read()).muted,false)
 assert.equal(await output.evaluate(()=>document.querySelector('canvas').getContext('2d').getImageData(0,0,640,360).data.every((v,i)=>i%4===3||v===0)),true)
 await click('take');await click('mute');assert.equal((await read()).pending,null);await click('black')
 assert.equal((await read()).muted,true)
 await click('mute')
 await page.evaluate(()=>{for(let i=0;i<150;i++){const el=document.querySelector('#mix');el.value=i%101;el.dispatchEvent(new Event('input'))}})
 assert.equal((await read()).mix,.48)
 console.log('control checks passed')
 await page.context().setOffline(true)
 await click('terminalTab');await send('7 * 7','49');await click('previewTab')
 let cycle=0
 while(Date.now()-begin<duration){
 await wait(Math.min(30000,Math.max(1,duration-(Date.now()-begin))))
 const {frames,missed,beat,meter,rev,p50,p95,max,heap,outputLagMs,running}=await read()
 assert.ok(running&&beat>0&&meter?.blocks>0)
 samples.push({elapsed:Date.now()-begin,frames,missed,beat,meter,rev,p50,p95,max,heap,outputLagMs})
 fs.writeFileSync('../samples-'+duration+'.json',JSON.stringify(samples))
 console.log(samples.at(-1).elapsed,frames,missed,meter.gaps,meter.silent)
 if(Date.now()-begin>=duration)break
 await click('terminalTab');await click('previewTab')
 await change('look',cycle++%2?25:75)
 if(cycle%3===0){
   // Leave enough time to deliver both physical clicks before the downbeat.
   if((await read()).beat%4>2.5)await wait(850)
   await click('take');await click('cancel');assert.equal((await read()).pending,null)
 }else await click('take')
 }
 const end=await read()
 await click('take');await click('stop')
 const stopped=await read()
 assert.equal(stopped.running,false);assert.equal(stopped.pending,null)
 assert.equal(end.meter.gaps,0);assert.equal(end.meter.silent,0)
 assert.deepEqual(errors,[])
 fs.writeFileSync('../run-'+duration+'.json',JSON.stringify({browser:browser.version(),first,end,samples,stopped,errors},null,2))
 console.log('PASS',end.frames,end.missed,end.p50,end.p95,end.max)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})



