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
 await click('stop')
 const download=async()=>{
   const [dl]=await Promise.all([p.waitForEvent('download',{timeout:40000}),click('tpSaveSet')])
   return require('fs').readFileSync(await dl.path())
 }
 const raw=await download()
 assert.ok(raw.length>10000)
 await p.reload();await el('start:enabled').waitFor()
 await click('grooveTab');await el('tpDeck').locator('summary').click()
 const upload=buffer=>el('tpSet').setInputFiles({name:'set.postset',mimeType:'application/octet-stream',buffer})
 await upload(raw);await layers(1)
 assert.equal(await el('tpName').inputValue(),'Sunrise')
 await click('tpPad1');await live(1)
 assert.equal(await el('tpSpeed').inputValue(),'-1')
 assert.equal(await el('tpBars').inputValue(),'2')
 await upload(raw.subarray(0,raw.length-500))
 await desk.getByText(/Cannot load set/).waitFor()
 assert.equal(await el('tpName').inputValue(),'Night')
 await click('tpPad0')
 assert.ok(raw.equals(await download()))
 await click('start');await click('tpPad1');await live(1)
 await click('tpChain');await live(0);await live(1);await click('tpChain')
 assert.equal(await el('tpChain').getAttribute('aria-pressed'),'false')
 await click('stop')
 assert.deepEqual(errors,[])
 console.log('PASS bank record, queue, cancel, keyboard, variable duration, reload, damaged set and exact round trip')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})