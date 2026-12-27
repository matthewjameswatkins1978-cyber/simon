const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const host=require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1920,height:1080}})
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
   const Native=window.AudioContext
   window.AudioContext=class extends Native{constructor(...args){super(...args);window.testAudio=this}}
 })
 await p.goto(url)
 const frame=p.frameLocator('#desk'),el=id=>frame.locator('#'+id),click=id=>el(id).click()
 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 const until=async predicate=>{
   for(let i=0;i<85;i++){const s=await read();if(predicate(s))return s;await p.waitForTimeout(80)}
   throw Error('Timed out waiting for performance state')
 }
 await click('start')
 const first=await until(s=>s.visualiser.groove.bpm===120)
 await click('program')
 assert.ok(await el('groovePanel').isVisible())
 await el('beatPush').fill('35')
 assert.equal((await read()).transition.beatPush,.35)
 await click('backToVideo')
 await el('fadeBeats').selectOption('4')
 await el('quant').selectOption('1')
 await click('b');await click('take')
 const t=await until(s=>s.transition.progress>0&&s.transition.progress<.75)
 assert.equal(t.mix,1)
 const before=await el('program').evaluate(c=>c.toDataURL())
 await el('liveMorph').fill('350')
 await el('liveMotion').fill('62')
 await click('press')
 const after=await read()
 assert.equal(after.live.fx.cycle,8)
 assert.notEqual(after.live.fx.from,after.work.fx.from)
 assert.notEqual(await el('program').evaluate(c=>c.toDataURL()),before)
 await until(s=>s.transition.progress===null)
 const start=await read()
 const stress=await p.evaluate(async()=>{
   const win=document.querySelector('#desk').contentWindow
   const api=await import('./jam.mjs')
   const slider=win.document.getElementById('look')
   const motion=win.document.getElementById('liveMotion')
   const start=performance.now()
   let count=0,last=start,max=0
   while(performance.now()-start<3500){
     await new Promise(requestAnimationFrame)
     const now=performance.now()
     max=Math.max(max,now-last);last=now
     for(const input of [slider,motion]){
       input.value=(count*7)%100
       input.dispatchEvent(new win.Event('input'))
     }
     if(!api.observer.state().running)throw Error('Stopped while editing')
     count++
   }
   return {edits:count*2,maxCallbackMs:max}
 })
 const end=await read()
 console.log({stress,seconds:(end.beat-start.beat)/2,frames:end.frames-start.frames,
   missed:end.missed-start.missed,blocks:end.meter.blocks-start.meter.blocks,gaps:end.meter.gaps,peakMs:end.max})
 assert.ok(end.frames>start.frames+40&&end.beat>start.beat+6&&end.meter.blocks>start.meter.blocks)
 assert.ok(end.visualiser.groove.count>first.visualiser.groove.count)
 assert.equal(end.audioStart,first.audioStart)
 assert.equal(end.health.picture.failures,0)
 assert.equal(end.meter.gaps,0)
 await el('liveCycle').selectOption('0');await el('liveMorph').fill('525')
 await p.waitForTimeout(350);assert.equal((await read()).live.fx.morph,.525)
 await el('quant').selectOption('4')
 await until(s=>s.beat%4<1)
 await click('take')
 const queued=await read()
 assert.ok(queued.pending)
 await p.evaluate(()=>testAudio.suspend())
 await until(s=>s.audioState==='suspended')
 await p.waitForTimeout(300)
 const suspended=await read()
 assert.equal(suspended.pending.target,queued.pending.target)
 assert.ok(suspended.running)
 await click('start')
 const resumed=await until(s=>s.audioState==='running'&&s.beat>suspended.beat+.1)
 assert.equal(resumed.audioStart,first.audioStart)
 assert.equal(resumed.pending.target,queued.pending.target)
 console.log('PASS suspended audio context retained position and cue')
 await click('stop')
 assert.deepEqual(errors,[])
 console.log('PASS continuous mix, active morph, manual hold, tempo detection and Groovebox')
 }finally{host.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
