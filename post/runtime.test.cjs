const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 let host,url='http://127.0.0.1:47830/'
 if(process.argv[2]){
   host=require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
   host.stderr.pipe(process.stderr)
   url=await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('App quit')));host.stdout.once('data',buf=>resolve(buf.toString().trim()))})
 }
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text())})
 p.setDefaultTimeout(12000)
 await p.goto(url)
 const click=id=>p.frameLocator('#desk').locator('#'+id).click()
 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 const send=(action,value,expectedRevision,who='localOperator')=>p.evaluate(async args=>{
 const [action,value,expectedRevision,key]=args
 const api=(await import('./jam.mjs'))[key]
 return api.send({version:1,action,value:value===null?undefined:value,expectedRevision})
 },[action,value,expectedRevision,who])
 await click('start')
 await click('both')
 await click('take')
 await p.waitForTimeout(2250)
 const a=await read()
 assert.equal(a.mix,.5)
 assert.equal((await send('mix',1,a.rev-1)).result,'refused')
 assert.equal((await send('mix',2,a.rev)).result,'refused')
 assert.equal((await send('mix',0,a.rev,'observer')).result,'refused')
 const open=p.waitForEvent('popup');await click('out')
 const out=await open
 await p.evaluate(()=>document.querySelector('#desk').src='about:blank')
 await p.waitForTimeout(2100)
 const b=await read()
 assert.equal(b.operatorAttached,false)
 assert.ok(b.beat>a.beat+3&&b.frames>a.frames+35)
 assert.equal(b.rev,a.rev)
 assert.equal(b.mix,.5)
 assert.ok(b.meter.blocks>a.meter.blocks)
 console.log(b.meter);assert.equal(b.meter.gaps,0)
 assert.equal(b.outputOpen,true)
 assert.equal(await out.innerText('body'),'')
 assert.equal(await out.evaluate(()=>document.querySelector('canvas').width),1920)
 await p.keyboard.press('Control+Alt+r')
 await click('terminalTab')
 const term=p.frameLocator('#desk').frameLocator('iframe')
 await term.locator('#prompt').fill('6 * 7')
 await term.locator('#run').click()
 assert.equal(await term.locator('article pre').first().innerText(),'42')
 await click('previewTab')
 const c=await read()
 if(process.argv[3]){
   await p.context().setOffline(true)
   for(let i=0;i<Number(process.argv[3]);i++){
     await p.waitForTimeout(5000)
     const r=await read()
     assert.ok(r.running&&r.frames>c.frames&&r.outputOpen)
     console.log(JSON.stringify({time:r.beat/2,frames:r.frames,missed:r.missed,gaps:r.meter.gaps,silent:r.meter.silent,p95:r.p95,max:r.max,heap:r.heap}))
     await send('mix',i%2?.75:.25,r.rev)
   }
   await p.context().setOffline(false)
 }
 assert.equal(c.rev,a.rev)
 assert.equal(c.mix,.5)
 await out.close()
 await p.waitForTimeout(150)
 assert.equal((await read()).running,true)
 await p.keyboard.press('Control+Alt+m');await p.keyboard.press('Control+Alt+b');await p.frameLocator('#desk').locator('summary').click();await click('recover')
 await p.waitForTimeout(500)
 const d=await read()
 assert.ok(d.muted&&d.black&&d.running&&d.operatorAttached)
 assert.equal((await send('stop',undefined,0)).result,'applied')
 assert.equal((await read()).running,false)
 assert.deepEqual(errors,[])
 console.log(JSON.stringify({browser:browser.version(),absent:{beats:b.beat-a.beat,frames:b.frames-a.frames,audioBlocks:b.meter.blocks-a.meter.blocks},mix:c.mix,rev:c.rev,health:c.health,restored:d.operatorAttached,errors},null,2))
 }finally{host?.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})


