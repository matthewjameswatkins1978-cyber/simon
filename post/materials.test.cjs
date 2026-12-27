const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const host=process.argv[2]&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=host?await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))}):'http://127.0.0.1:47830/'
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 p.setDefaultTimeout(10000)
 await p.goto(url)
 const frame=p.frameLocator('#desk'),el=id=>frame.locator('#'+id),click=id=>el(id).click()
 const state=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 const load=async file=>{
   const count=(await state()).receipts.filter(r=>r.action==='import').length
   await el('file').setInputFiles(file)
   let r=await state()
   for(let i=0;i<200&&r.receipts.filter(r=>r.action==='import').length<=count;i++){
     await p.waitForTimeout(80);r=await state()
   }
   console.log(await el('fileStatus').innerText(),r.loading)
   console.log(r.receipts.at(-1))
   return r
 }
 await click('mediaTab');await click('start')
 await p.waitForTimeout(400)
 const initial=await state()
 const png=await p.evaluate(()=>{
   const c=document.createElement('canvas');c.width=640;c.height=360
   const ctx=c.getContext('2d');ctx.fillStyle='#ef4931';ctx.fillRect(0,0,640,360)
   return c.toDataURL().split(',')[1]
 })
 const still=await load({name:'Red.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})
 assert.equal(still.receipts.at(-1).result,'applied')
 assert.equal(still.rev,initial.rev);assert.equal(still.live.a,'tide')
 const id=still.work.a;assert.notEqual(id,'tide')
 if((await state()).beat%4>2)await p.waitForTimeout(1050)
 await click('take')
 await el('deck').selectOption('tide')
 await p.waitForTimeout(2150)
 const active=await state()
 assert.equal(active.live.a,id);assert.equal(active.work.a,'tide')
 const pixel=await el('program').evaluate(c=>Array.from(c.getContext('2d').getImageData(20,20,1,1).data))
 assert.deepEqual(pixel,[239,73,49,255])
 await el('layer').selectOption(id)
 await el('alpha').fill('50')
 await click('take');await p.waitForTimeout(2150)
 assert.equal((await state()).live.overlay,id)
 await el('trim').fill('2')
 const video=await load('post/tide.mp4')
 assert.equal(video.materials.at(-1).frames,48)
 assert.equal(video.live.a,'tide');assert.equal(video.live.overlay,id)
 await el('layer').selectOption('')
 await click('take');await p.waitForTimeout(2100)
 assert.equal((await state()).live.a,video.work.a)
 const wave=await load('post/pulse.wav')
 assert.equal(wave.sound,'pulse')
 assert.ok(await el('applyAudio').isDisabled())
 await click('stop');await click('applyAudio')
 assert.notEqual((await state()).sound,'pulse')
 await click('mediaTab');await click('start');await p.waitForTimeout(1200)
 const bad=await load({name:'broken.mp4',mimeType:'video/mp4',buffer:Buffer.alloc(100)})
 assert.equal(bad.receipts.at(-1).result,'refused')
 assert.equal(bad.live.a,video.work.a)
 assert.ok(bad.running)
 await p.keyboard.press('Control+Alt+r')
 await p.waitForTimeout(700)
 const after=await state()
 assert.equal(after.live.a,video.work.a);assert.ok(after.operatorAttached)
 assert.equal(after.rev,bad.rev)
 await click('freeze')
 const picture=()=>el('program').evaluate(c=>c.toDataURL())
 const frozen=await picture()
 await p.waitForTimeout(300);assert.equal(await picture(),frozen)
 assert.ok((await state()).beat>after.beat)
 await click('black');assert.notEqual(await picture(),frozen)
 await click('black');assert.equal(await picture(),frozen)
 await click('freeze')
 await click('b');await click('cut')
 assert.equal((await state()).mix,1)
 await click('a');await click('cut');await click('mediaTab')
 await el('layer').selectOption(id)
 const saved=p.waitForEvent('download')
 await click('save')
 const path=await (await saved).path()
 const manifest={name:'POST-show.json',mimeType:'application/json',buffer:require('node:fs').readFileSync(path)}
 const raw=JSON.parse(manifest.buffer.toString())
 assert.equal(raw.refs.length,3)
 assert.ok(manifest.buffer.length<4096)
 await p.reload()
 await el('start').evaluate(e=>new Promise(resolve=>{const t=setInterval(()=>{if(!e.disabled){clearInterval(t);resolve(true)}},100)}))
 const open=async files=>{
   const count=(await state()).receipts.length
   await el('project').setInputFiles(files)
   for(let i=0;i<180;i++){
     const r=await state()
     if(r.receipts.length>count&&!r.loading)return r
     await p.waitForTimeout(100)
   }
   throw Error('Restore timeout')
 }
 const refused=await open([manifest]);assert.equal(refused.receipts.at(-1).result,'refused')
 assert.equal(refused.live.a,'tide')
 const restored=await open([manifest,{name:'Red.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')},
   ...['tide.mp4','pulse.wav'].map(name=>({name,mimeType:name.endsWith('mp4')?'video/mp4':'audio/wav',buffer:require('node:fs').readFileSync('post/'+name)}))])
 console.log('restore',restored.receipts.at(-1))
 assert.equal(restored.running,false);assert.equal(restored.pending,null)
 assert.deepEqual(restored.live,raw.live);assert.deepEqual(restored.work,raw.work)
 assert.equal(restored.sound,raw.sound)
 await click('mediaTab');await click('start');await p.waitForTimeout(600)
 await p.screenshot({path:'../materials.png'})
 await click('stop')
 assert.deepEqual(errors,[])
 console.log('PASS private still, frozen cue, overlay, trim, WAV, refusal, reload',after.meter,after.bytes)
 }finally{host?.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})



