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

 await el('tpBars').selectOption('2')
 await click('start');await click('tpRecord')
 const wait=async n=>desk.getByText(n+' / 4 layers',{exact:true}).waitFor({timeout:24000})
 await wait(1)
 await el('tpInput').selectOption('mix')
 await click('tpRecord');await wait(2)
 await click('tpLayer0');await el('tpSpeed').selectOption('-1')
 await click('stop')
 const save=async()=>{
   const [dl]=await Promise.all([p.waitForEvent('download',{timeout:30000}),click('tpSave')])
   return require('node:zlib').gunzipSync(require('fs').readFileSync(await dl.path()))
 }
 const raw=await save()
 assert.equal(raw.length,10+4*(192000*4+48*320*180*4))
 assert.ok(raw.subarray(10,10+384000*4).some(Boolean))
 assert.ok(raw.subarray(10+384000*4).some(Boolean))
 await p.reload();await el('start:enabled').waitFor()
 await click('grooveTab');await el('tpDeck').locator('summary').click()
 const upload=buffer=>el('tpFile').setInputFiles({name:'loop.posttape',mimeType:'application/octet-stream',buffer})
 await upload(require('node:zlib').gzipSync(raw));await wait(2)
 assert.equal(await el('tpSpeed').inputValue(),'-1')
 assert.equal(await el('tpBars').inputValue(),'2')
 assert.equal(await el('tpLayer0').getAttribute('aria-pressed'),'true')
 await upload(Buffer.from('bad'))
 await desk.getByText(/Could not open tape/).waitFor()
 await wait(2)
 assert.ok((await save()).equals(raw))
 await click('start');await click('tpUndo');await wait(1);await click('stop')
 assert.deepEqual(errors,[])
 console.log('PASS two bars, two layers, audio and image round trip, bad file rejection, mute, reverse and undo')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})