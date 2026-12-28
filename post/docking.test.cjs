const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const file=process.argv[2].endsWith('.html')
 const host=!file&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 let browser
 try{
 const url=file?require('node:url').pathToFileURL(process.argv[2]).href:await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 browser=await chromium.launch({channel:'chrome',headless:true})
 const p=await browser.newPage({viewport:{width:1366,height:768},offline:file})
 p.setDefaultTimeout(6000)
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await p.addInitScript(()=>{
   const device={id:'mock',name:'KeyStep fixture',state:'connected'}
   Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>({inputs:new Map([['mock',device]])})})
   window.ccTest=(n,v)=>device.onmidimessage?.({currentTarget:device,data:[176,n,v]})
   window.midiTest=(n,v)=>device.onmidimessage?.({currentTarget:device,data:[144,n,v]})
 })
 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 await el('start:enabled').waitFor({timeout:18000})

 await click('studioTab')
 await click('smConnect')
 assert.equal(await el('smPort').inputValue(),'mock')
 await click('smRackView')
 const note=(key,value)=>el('smPort').evaluate((e,[key,v])=>e.ownerDocument.defaultView.midiTest(key,v),[key,value])
 const peak=async i=>desk.locator('[data-meter="'+i+'"] i').evaluate(el=>Number(el.style.transform.slice(7,-1)))

 const mixer=el('smBox26'),comp=el('smBox27')
 const old=await comp.boundingBox()
 await el('smTarget').selectOption('keys')
 // Isolate the live keys from sequenced notes on the same channel.
 for(const n of [60,64,67])await note(n,110)
 await p.waitForTimeout(150)
 assert.ok(await peak(2)>.001)
 await mixer.locator('.smTabsMenu').click()
 await el('smTabPicker').locator('input').fill('compressor')
 await el('smTabPicker').locator('[data-add="27"]').click()
 assert.ok(await mixer.isHidden())
 assert.ok(await comp.isVisible())
 await comp.locator('[data-tab="26"]').click()
 assert.ok(await peak(2)>.001)
 await mixer.locator('[title="Lock position"]').click()
 assert.ok(await mixer.locator('[data-split]').isDisabled())
 await mixer.locator('[data-tab="27"]').click()
 assert.ok(await comp.locator('[data-split]').isDisabled())
 await comp.locator('[title="Lock position"]').click()
 await comp.locator('[data-split]').click()
 assert.deepEqual(await comp.boundingBox(),old)
 await click('smBackView')
 assert.ok(await mixer.isHidden())
 assert.match(await el('smNote').innerText(),/C4 E4 G4/)
 await comp.locator('[data-tab="26"]').click()
 for(const n of [60,64,67])await note(n,0)
 assert.doesNotMatch(await el('smNote').innerText(),/C4|E4|G4/)
 const decay=[]
 for(let i=0;i<24;i++){
   await p.waitForTimeout(250)
   decay.push(await peak(2))
   if(decay.at(-1)<.001)break
 }
 assert.ok(decay.at(-1)<.001,'Keys meter '+decay.join(', '))
 assert.deepEqual(errors,[])
 console.log('PASS shared stack, held chord, lock, split, restore and undo')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
