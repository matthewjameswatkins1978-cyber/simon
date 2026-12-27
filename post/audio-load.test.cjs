const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const host=process.argv[2]&&require('child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=host?await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))}):'http://127.0.0.1:47830/'
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 for(const hint of process.argv.slice(3).length?process.argv.slice(3):['default']){
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 if(hint!=='default')await p.addInitScript(h=>{const Native=AudioContext;window.AudioContext=class extends Native{constructor(opts){super({...opts,latencyHint:h})}}},hint)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(url)
 const desk=p.frameLocator('#desk'),click=id=>desk.locator('#'+id).click()
 await desk.locator('#start:enabled').waitFor({timeout:14000})
 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 const popup=p.waitForEvent('popup')
 await click('out');await popup
 await click('start');await click('press');await click('cut')
 await click('rosette')
 if(await desk.locator('#filmTab').count()){
   await click('filmTab')
   await desk.locator('#parts').selectOption('16')
   await desk.locator('#slices button').nth(7).click()
   await desk.locator('#mode').selectOption('beat')
   await click('both');await click('cut')
   await desk.locator('#handTarget').selectOption('both')
   await desk.locator('#handPad').focus()
   for(let i=0;i<10;i++)await p.keyboard.press(i%2?'ArrowLeft':'ArrowRight')
   await desk.locator('#roll').focus()
   await p.keyboard.down('Space');await p.waitForTimeout(200);await p.keyboard.up('Space')
 }
 await p.waitForTimeout(1200)
 await click('stop')
 await click('start')
 await p.waitForTimeout(1800)
 await p.keyboard.press('Control+Alt+r')
 await p.waitForTimeout(1100)
 const r=await read()
 console.log(JSON.stringify({hint,base:r.baseLatency,latency:r.latency,frames:r.frames,missed:r.missed,lag:r.outputLagMs,m:r.meter}))
 assert.ok(r.running&&r.outputOpen&&r.operatorAttached&&r.meter.blocks>=750)
 assert.deepEqual(errors,[])
 await click('stop')
 await p.close()
 }
 }finally{host?.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
