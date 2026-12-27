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

 await click('gbChords')
 await el('gbVoice').selectOption('1')
 await click('note-0-0');await click('note-4-0')
 assert.equal(await gate(0,0),'1');assert.equal(await gate(4,0),'1')
 await click('gbClear')
 await click('gbMidi');await el('gbInputs').selectOption('keys')
 await click('gbEntry')
 for(const k of [60,64,67])await note(k)
 await note(60,0);await note(64,0)
 assert.equal(await gate(0,0),'0')
 await note(67,0)
 for(const i of [0,4,7])assert.equal(await gate(i,0),'1')
 assert.match(await el('gbStack').textContent(),/Step 5 /)
 await click('gbEntry');await click('gbNow');await click('start')
 await p.waitForTimeout(500);await click('gbRecord')
 await el('gbInputs').evaluate(e=>{
   const hit=e.ownerDocument.defaultView.note
   for(const k of [62,65,69])hit(k,110)
 })
 await p.waitForTimeout(260)
 for(const k of [62,65,69])await note(k,0)
 assert.match(await el('gbStack').textContent(),/D4  F4  A4/)
 assert.ok(Number(await el('gbGate').inputValue())>=2)
 await click('gbRecord');await click('gbNow');await click('stop')
 assert.deepEqual(errors,[])
 console.log('PASS poly roll, step entry, gate advance, live triad and apply')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})