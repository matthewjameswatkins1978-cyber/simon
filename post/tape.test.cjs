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
 await click('start')
 const layers=async n=>desk.getByText(n+' / 4 layers',{exact:true}).waitFor({timeout:16000})
 await click('tpRecord');await layers(1)
 await click('gbChords')
 await click('gbMidi');await el('gbInputs').selectOption('keys')
 await click('tpRecord')
 await desk.getByText(/Recording ·/).first().waitFor()
 await note(60);await note(67);await p.waitForTimeout(300);await note(60,0);await note(67,0)
 await layers(2)
 await el('tpSpeed').selectOption('-1')
 await click('tpBypass');await click('tpBypass')
 await click('tpUndo');await layers(1)
 await click('tpRecord');await click('tpCancel');await layers(1)
 await click('stop');await layers(1)
 await click('start');await click('tpRecord');await click('stop');await layers(1)
 assert.deepEqual(errors,[])
 console.log('PASS tape bar, MIDI dub, reverse control, undo, cancel and retention')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})