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

 await click('gbNotes')
 await desk.locator('#gbGrid .gbrow').nth(4).locator('button').first().click()
 await el('gbRoute').selectOption('Low')
 await el('gbRelease').selectOption('2')
 await click('gbNow')
 await click('start');await click('tpRecord');await layers(1)
 await el('tpMix').fill('100')
 await el('gb-backing').fill('0');await click('gbNow')
 const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
 if(!file){
   const s=await read()
   assert.equal(s.groove.live.backing,0)
   assert.equal(s.groove.live.rows[4].release,2)
 }
 await el('tpGrid').selectOption('8')
 for(const action of ['mute','black']){
   await click('tpPad1')
   assert.equal(await el('tpPad1').getAttribute('data-cued'),'true')
   await click(action)
   assert.equal(await el('tpPad1').getAttribute('data-cued'),'false')
   await click(action)
 }
 await click('gbSampler');await click('spGrab')
 await el('spSlot').locator('option[value="1"]').waitFor({state:'attached',timeout:16000})
 const [dl]=await Promise.all([p.waitForEvent('download'),click('spSave')])
 const wav=require('fs').readFileSync(await dl.path())
 let peak=0
 for(let i=44;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)))
 assert.ok(peak>200)
 assert.equal(await el('tpPad0').getAttribute('aria-pressed'),'true')
 if(!file){
   const s=await read()
   assert.equal(s.tape.queued,null);assert.equal(s.tape.chain,false)
   assert.equal(s.meter.gaps,0);assert.ok(s.running)
 }
 await click('stop');assert.deepEqual(errors,[])
 console.log('PASS visual release, queued tape safety, tape-only resample peak',peak)
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})