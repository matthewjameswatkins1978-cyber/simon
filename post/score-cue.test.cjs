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



 const capture=async()=>{
  const download=p.waitForEvent('download')
  await click('save')
  return JSON.parse(require('node:fs').readFileSync(await (await download).path(),'utf8')).studio
 }
 await el('smSpace').selectOption('10')
 const original=await capture()
 const cue=async(bank,transpose,travel,every)=>{
  await el('smCueBank').selectOption(String(bank))
  await el('smCuePitch').fill(String(transpose))
  await el('smCueTravel').selectOption(String(travel))
  await el('smCueEvery').selectOption(String(every))
  await click('smCueGo')
 }
 await click('smRecord')
 await cue(2,5,1,2)
 await p.waitForTimeout(450)
 await click('smRecord')
 const first=await capture()
 assert.equal(first.liveBank,2)
 assert.equal(first.live.transpose,5)
 assert.equal(first.active.seq[0].travel,1)
 assert.equal(first.active.filmEvery,4)
 assert.deepEqual(first.banks,original.banks)
 assert.equal(first.bank,original.bank)
 assert.deepEqual(first.performance.score.events.map(e=>e.key),['cue'])
 const hasTrace=await el('smTimeline').evaluate(c=>{
  const px=c.getContext('2d').getImageData(84,5,c.width-84,15).data
  for(let i=0;i<px.length;i+=4)if(px[i]===146&&px[i+1]===241&&px[i+2]===205)return true
  return false
 })
 assert.ok(hasTrace,'Timeline should show the recorded cue')
 await cue(1,0,0,0)
 await click('smReplay')
 await p.waitForTimeout(2100)
 const replay=await capture()
 assert.equal(replay.liveBank,2)
 assert.equal(replay.live.transpose,5)
 assert.equal(replay.active.seq[0].travel,1)
 assert.equal(replay.active.filmEvery,4)
 await click('smLock')
 await cue(0,-7,2,1)
 assert.equal((await capture()).liveBank,2)
 assert.match(await el('smMsg').innerText(),/lock/i)
 assert.deepEqual(errors,[])
 console.log('PASS Score cue, bank, live transpose, direction, division, replay, editor isolation and Perform lock')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
