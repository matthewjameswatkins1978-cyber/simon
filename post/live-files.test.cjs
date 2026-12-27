const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const file=process.argv[2].endsWith('.html')
 const host=!file&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 let browser
 try{
 const url=file?require('node:url').pathToFileURL(process.argv[2]).href:await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 browser=await chromium.launch({channel:'chrome',headless:true})
 const p=await browser.newPage({viewport:{width:1280,height:720},offline:file})
 p.setDefaultTimeout(10000)
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await p.addInitScript(()=>{
   const device={id:'keys',name:'Keyboard fixture',state:'connected'}
   const api={inputs:new Map([['keys',device]])}
   Object.defineProperty(navigator,'requestMIDIAccess',{value:async opts=>{if(opts.sysex)throw Error('sysex');return api}})
   window.note=(n,v)=>device.onmidimessage?.({currentTarget:device,data:[144,n,v]})
 })
 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 await el('start:enabled').waitFor()
 await click('grooveTab');await click('gbNotes')
 const note=(n,v=87)=>el('gbInputs').evaluate((e,[n,v])=>e.ownerDocument.defaultView.note(n,v),[n,v])
 const gate=(i,j)=>el('note-'+i+'-'+j).getAttribute('data-gate')



 await el('tpDeck').locator('summary').click()


 const layers=async n=>desk.getByText(n+' / 4 layers',{exact:true}).waitFor({timeout:24000})
 const live=async i=>desk.locator('#tpPad'+i+'[aria-pressed=true]').waitFor({timeout:15000})
 await el('tpName').fill('Sunrise')
 await click('start');await click('tpRecord');await layers(1)
 await click('tpPad1');await click('tpPad1');await live(0)
 assert.equal(await el('tpPad1').getAttribute('data-cued'),'false')
 await el('tpGrid').selectOption('1')
 await el('tpFade').selectOption('0.5')
 await click('tpPad1');await live(1)
 await el('tpName').fill('Night')
 await el('tpBars').selectOption('2')
 await click('tpRecord');await layers(1)
 await el('tpSpeed').selectOption('-1')
 await el('tpPad1').focus();await p.keyboard.press('1');await live(0)
 assert.equal(await el('tpName').inputValue(),'Sunrise')

 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 const before=file?null:await read()
 const download=async id=>{
   const [dl]=await Promise.all([p.waitForEvent('download',{timeout:40000}),click(id)])
   return require('fs').readFileSync(await dl.path())
 }
 const upload=async(id,name,buffer,interrupt=false)=>{
   const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'post-test-')),local=path.join(dir,name)
   fs.writeFileSync(local,buffer)
   try{
     await el(id).setInputFiles(local)
     if(interrupt){
       await el('tpOpen:disabled').waitFor()
       await click('black')
     }
     await el('tpOpen:enabled').waitFor({timeout:30000})
   }finally{fs.rmSync(dir,{recursive:true,force:true})}
 }
 const tape=await download('tpSave')
 await click('tpChain')
 const set=await download('tpSaveSet')
 assert.equal(await el('tpChain').getAttribute('aria-pressed'),'true')
 await click('tpChain')
 await el('tpGrid:enabled').waitFor()
 if(await el('tpPad1').getAttribute('aria-pressed')!=='true'){await click('tpPad1');await live(1)}
 await upload('tpFile','live.posttape',tape)
 assert.equal(await el('tpBars').inputValue(),'1')
 assert.ok(tape.equals(await download('tpSave')))
 await upload('tpSet','bad.postset',set.subarray(0,set.length-100))
 assert.match(await el('tpInfo').innerText(),/Cannot load set/)
 assert.equal(await el('tpName').inputValue(),'Night')
 await el('tpGrid').selectOption('8')
 await upload('tpSet','cancel.postset',set,true)
 assert.equal(await el('tpName').inputValue(),'Night')
 assert.match(await el('tpInfo').innerText(),/cancelled/i)
 await click('black')
 await el('tpGrid').selectOption('1')
 await upload('tpSet','live.postset',set)
 await live(0)
 assert.ok(set.equals(await download('tpSaveSet')))
 await click('tpPad1');await live(1)
 assert.equal(await el('tpBars').inputValue(),'2')
 await upload('tpFile','bad.posttape',Buffer.from('broken'))
 assert.match(await el('tpInfo').innerText(),/Could not open tape/)
 assert.equal(await el('tpBars').inputValue(),'2')
 if(!file){
   const end=await read()
   console.log({beat:before.beat,end:end.beat,gaps:end.meter.gaps,missed:end.missed-before.missed})
   assert.ok(end.running&&end.beat>before.beat)
   assert.equal(end.meter.gaps,before.meter.gaps)
 }
 await click('stop')
 assert.deepEqual(errors,[])
 console.log('PASS live tape and set transfers, Chain, byte equality and invalid file recovery')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})