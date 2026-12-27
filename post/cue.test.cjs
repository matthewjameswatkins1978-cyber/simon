const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const host=process.argv[2]&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=host?await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))}):'http://127.0.0.1:47830/'
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1320,height:840}})
 p.on('pageerror',e=>console.log(e.message))
 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 await el('start:enabled').waitFor()
 const state=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 async function check(){
  const result=await p.evaluate(async()=>{
   const {report}=await import('./jam.mjs'),s=report(),d=document.querySelector('#desk').contentDocument
   const img=id=>d.getElementById(id).getContext('2d').getImageData(0,0,640,360).data
   const a=img('program'),b=img('preview');let diff=0;for(let i=0;i<a.length;i++)diff+=Math.abs(a[i]-b[i])
   return [s.receipts.at(-1).detail,s.mix,s.previewMix,s.live.fx.from,s.work.fx.from,diff===0,diff,s.health.level,d.getElementById('preview').width]
  })
  console.log(result)
  return result[5]
 }
 await click('press')
 const pixels=id=>el(id).evaluate(c=>Array.from(c.getContext('2d').getImageData(260,140,120,80).data))
 const before=await pixels('preview')
 assert.notDeepEqual(before,await pixels('program'))
 await click('cut');const stopped=await check()
 const after=await pixels('program')
 assert.ok(after.reduce((n,v,i)=>n+Math.abs(v-before[i]),0)/after.length<1)
 assert.equal((await state()).running,false)
 await click('start');await click('rosette');await click('cut');await check()
 await click('take');await click('press');await click('cut');const replace=await check()
 await p.waitForTimeout(2100);const stable=await check()
 for(const id of ['tideFX','original','press','both','a','b']){
   await click(id);await click('cut');assert.ok(await check(),id)
 }
 assert.ok(stopped&&replace&&stable)
 await click('rosette');await el('morph').fill('327');await el('motion').fill('77');await el('palette').selectOption('source')
 await click('take');await p.waitForTimeout(2150)
 assert.ok(await check())
 const r=await state()
 assert.deepEqual(r.live,r.work);assert.equal(r.live.fx.morph,.327)
 if(r.beat%4>1.8)await p.waitForTimeout(1150)
 await click('press');await click('take')
 const queued=(await state()).pending
 await click('tideFX')
 assert.equal((await state()).pending.look.fx.from,'press_riso')
 assert.equal(await el('take').innerText(),'Update cue')
 await click('take')
 const updated=(await state()).pending
 assert.equal(updated.target,queued.target)
 assert.equal(updated.look.fx.from,'field_flow')
 await p.waitForTimeout(2100)
 assert.ok(await check())
 await click('freeze');await click('press');await click('cut')
 assert.equal((await state()).live.fx.from,'field_flow')
 await click('freeze');await click('black');await click('cut')
 assert.equal((await state()).black,1)
 assert.equal((await state()).live.fx.from,'press_riso')
 await click('black');assert.ok(await check())
 await click('stop')
 console.log('PASS')
 }finally{host?.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

