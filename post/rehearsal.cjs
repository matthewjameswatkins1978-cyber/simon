// Headless acceptance rehearsal. Run sequentially against matching source
// snapshots with the same POST_DEV_PORT and POST_REHEARSAL_SECONDS (default 1800).
const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict'),os=require('node:os'),fs=require('node:fs')
const seconds=Number(process.env.POST_REHEARSAL_SECONDS||1800)
const host=require('node:child_process').spawn(process.execPath,[process.argv[2]||__dirname+'/jam-server.mjs'],{env:{...process.env,POST_DEV_PORT:'0'},windowsHide:true})
const online=new Promise((resolve,reject)=>{
 host.once('exit',()=>reject(Error('Server unavailable')))
 host.stderr.on('data',chunk=>process.stderr.write(chunk))
 host.stdout.once('data',chunk=>resolve(chunk.toString().trim()))
})
const sample=async page=>page.evaluate(async()=>{
 const api=await import('./jam.mjs')
 const r=api.report(),s=api.observer.state()
 return {beat:r.beat,anchor:r.audioStart,running:r.running,audio:r.audioState,frames:r.frames,missed:r.missed,
  gaps:r.meter?.gaps,blocks:r.meter?.blocks,missing:r.meter?.missing,heap:r.heap,max:r.max,p95:r.p95,notes:s.studio.keyboard?.notes,
  picture:r.health.picture.failures,space:s.studio.space,queued:!!s.patch.queued,film:s.patch.active.film,
  mode:s.patch.active.ports[4].mode,slot:s.tape.slot}
})
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const screen={width:1920,height:1080}
  const page=await browser.newPage({viewport:screen})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  console.log(JSON.stringify({timestamp:new Date(),seconds,platform:os.version(),build:os.release(),cpu:os.cpus()[0].model,cores:os.cpus().length,memory:os.totalmem(),chrome:browser.version(),screen}))
  page.setDefaultTimeout(24000)
  await page.goto(await online)
  const desk=page.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
  const space=n=>el('smSpace').selectOption(String(n))
  await el('start:enabled').waitFor()
  await click('start')
  await page.waitForTimeout(1000)
  const start=await sample(page)
  await space(12)
  await el('tpBars').selectOption('1')
  await click('tpRecord')
  await desk.getByText('1 / 4 layers',{exact:true}).waitFor()
  const download=async()=>{
   const [dl]=await Promise.all([page.waitForEvent('download'),click('tpSave')])
   return fs.readFileSync(await dl.path())
  }
  const tape=await download()
  // Exercise the actual file path. Sending megabytes through DevTools as a
  // base64 string can itself stall animation for hundreds of milliseconds.
  const path=require('node:path')
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'post-rehearsal-')),file=path.join(dir,'take.posttape')
  try{
   fs.writeFileSync(file,tape)
   await el('tpFile').setInputFiles(file)
   await el('tpOpen:enabled').waitFor()
  }finally{fs.unlinkSync(file);fs.rmdirSync(dir)}
  assert(tape.equals(await download()))
  await space(0);await el('smGridTime').selectOption('0')
  const first=await sample(page),at=Date.now()
  assert(first.running&&first.blocks>0&&first.anchor===start.anchor)
  let last=first,edits=0,patches=0,switches=0,high=0
  for(let i=0;i<100;i++){
   const delay=at+i*seconds*10-Date.now()
   if(delay>0)await page.waitForTimeout(delay)
   if(i%10===0){await space([1,2,3,6,7,10,11,12,17,18][i/10]);switches++}
   const handle=el('smBox0').locator('.smHead')
   const before=await handle.boundingBox()
   await handle.press(before.x>12?'ArrowLeft':'ArrowRight')
   assert.notEqual((await handle.boundingBox()).x,before.x)
   edits++
   if(i%10===0){await space(0);switches++}
   if(i%2===0){
    await el('smSource').selectOption('8')
    await el('smDest').selectOption('4')
    await click(i%4===0?'smReplace':'smNormal')
    patches++
   }
   const s=await sample(page)
   assert(s.running&&s.audio==='running'&&s.anchor===first.anchor&&s.beat>=last.beat)
   assert.equal(s.mode,patches%2?'replace':'normal')
   assert.equal(s.queued,false)
   assert.equal(s.slot,first.slot)
   assert.equal(s.notes?.length||0,0)
   high=Math.max(high,s.heap)
   if(i%5===0)console.log(JSON.stringify({edits,patches,switches,...s}))
   last=s
  }
  await page.waitForTimeout(Math.max(500,at+seconds*1000-Date.now()))
  const end=await sample(page)
  console.log(JSON.stringify({elapsed:(Date.now()-at)/1000,edits,patches,switches,tapeBytes:tape.length,missedDuringSetup:first.missed-start.missed,missedDuringEdits:end.missed-first.missed,heapGrowth:end.heap-first.heap,peakHeap:high,errors,end}))
  assert.equal(end.gaps,0);assert.equal(end.picture,0);assert.deepEqual(errors,[])
  assert(end.running&&end.blocks>first.blocks&&end.anchor===first.anchor)
  await click('stop')
  console.log('PASS',seconds>=1800?'full duration':'short rehearsal')
 }finally{host.kill();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
