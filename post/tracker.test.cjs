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
 await p.addInitScript(()=>{
   if(window===top){
    window.restores=0
    window.chrome??={}
    window.chrome.webview=Object.assign(new EventTarget(),{postMessage(text){if(text==='post-window-restore')window.restores++}})
   }
 })
 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 await el('start:enabled').waitFor({timeout:18000})
 await click('start');await click('studioTab');await p.waitForTimeout(950)


 await el('smSpace').selectOption('20')
 await el('smGridTime').selectOption('0')
 const cell=n=>desk.locator('[data-track="'+n+'"]')
 const hit=async(n,val)=>{await desk.locator('[data-track="'+n+'"][data-hit="'+val+'"]').waitFor()}
 await cell(0).focus()
 await p.keyboard.press('2');await hit(0,2)
 await p.keyboard.press('3');await hit(4,3)
 await cell(0).focus();await p.keyboard.press('r')
 await p.waitForTimeout(220)
 assert.equal(await cell(0).locator('small').innerText(),'ODD')
 await click('smCopyRow')
 await cell(8).focus()
 await click('smPasteRow');await hit(8,2)
 await click('smWipeRow');await hit(8,0)
 await click('smUndo');await hit(8,2)
 assert.equal(await cell(8).locator('small').innerText(),'ODD')
 await click('smLock')
 await cell(8).focus();await p.keyboard.press('0')
 await p.waitForTimeout(200);await hit(8,2)
 await click('smLock')
 await el('smSpace').selectOption('1');await el('smSpace').selectOption('20')
 await hit(8,2)
 assert.equal(await desk.locator('.trackGrid .now').count(),4)
 assert.ok(await el('smScreen').isVisible())
 assert.deepEqual(errors,[])
 console.log('PASS tracker entry, rule, row clipboard, batch undo, lock, workspace return and playheads')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
