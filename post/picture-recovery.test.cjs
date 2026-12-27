const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const host=require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.goto(url)
 const click=id=>p.frameLocator('#desk').locator('#'+id).click()
 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 const until=async predicate=>{
   for(let i=0;i<65;i++){const s=await read();if(predicate(s))return s;await p.waitForTimeout(100)}
   throw Error('Timed out waiting for recovery')
 }
 await click('start')
 const open=p.waitForEvent('popup');await click('out');const out=await open
 const a=await until(s=>s.meter?.blocks>0&&s.health.cpu!=null)
 assert.ok(a.health.cpu>=0&&a.health.cpu<=1&&a.health.memoryPressure>0)
 await click('both')
 await click('take')
 await p.evaluate(()=>{
   const proto=CanvasRenderingContext2D.prototype
   const original=proto.drawImage
   proto.drawImage=function(){throw Error('simulated compositor fault')}
   window.restoreDrawing=()=>{proto.drawImage=original}
 })
 const fault=await until(s=>s.health.picture.program)
 assert.ok(fault.running)
 const taken=await until(s=>s.mix===.5&&!s.pending&&s.meter.blocks>a.meter.blocks)
 assert.ok(taken.running&&taken.beat>a.beat)
 await click('black')
 assert.equal(await out.evaluate(()=>document.querySelector('canvas').style.visibility),'hidden')
 await click('black')
 await p.evaluate(()=>restoreDrawing())
 const b=await until(s=>!s.health.picture.program&&s.health.picture.recoveries>0)
 assert.ok(b.running&&b.mix===.5)
 await out.evaluate(()=>{
   const c=document.querySelector('canvas').getContext('2d')
   c.drawImage=()=>{throw Error('simulated audience failure')}
 })
 await until(s=>s.health.picture.audience)
 await out.evaluate(()=>{delete document.querySelector('canvas').getContext('2d').drawImage})
 await until(s=>!s.health.picture.audience)
 await out.close()
 await click('out')
 const c=await until(s=>s.running&&s.outputOpen&&s.meter.blocks>b.meter.blocks)
 assert.equal(c.mix,.5)
 assert.equal(c.health.picture.failures,c.health.picture.recoveries)
 assert.deepEqual(errors,[])
 console.log(JSON.stringify({beatAdvance:c.beat-a.beat,blocks:c.meter.blocks-a.meter.blocks,gaps:c.meter.gaps,missed:c.missed,cpu:c.health.cpu,ram:c.health.memoryPressure,picture:c.health.picture}))
 await click('stop')
 console.log('PASS cue during compositor fault, blackout, audience recovery and audio continuity')
 }finally{host.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
