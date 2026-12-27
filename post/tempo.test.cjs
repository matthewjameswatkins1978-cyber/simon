const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
function music(bpm){
 const wav=Buffer.alloc(44+48000*2*16)
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
 wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
 wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34)
 wav.write('data',36);wav.writeUInt32LE(wav.length-44,40)
 for(let j=0;j<48000*16;j++){
   const t=j/48000-.17,u=t%(60/bpm)
   const y=t<0?0:16000*Math.exp(-u*22)*Math.sin(390*u)+1300*Math.sin(2900*t)
   wav.writeInt16LE(Math.round(y),44+j*2)
 }
 return {name:'beat'+bpm+'.wav',mimeType:'audio/wav',buffer:wav}
}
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
 await p.goto(url)
 const frame=p.frameLocator('#desk'),el=id=>frame.locator('#'+id),click=id=>el(id).click()
 await el('start:enabled').waitFor()
 console.log('header',await el('out').evaluate(e=>[e.getBoundingClientRect().right,innerWidth]))
 for(const bpm of [96,145]){
   await el('trackFile').setInputFiles(music(bpm))
   await p.waitForTimeout(500);await click('start')
   await p.waitForTimeout(5300)
   const value=Number(await el('tempoInput').inputValue())
   console.log(bpm,value,await el('tempoAuto').textContent(),await el('beat').textContent(),await el('metrics').textContent())
   assert.equal(value,bpm)
   if(!file){
     const read=()=>p.evaluate(async()=> (await import('./jam.mjs')).report())
     const a=await read(),start=performance.now();await p.waitForTimeout(1350);const b=await read(),elapsed=performance.now()-start
     const rate=(b.beat-a.beat)*60/(elapsed/1000)
     console.log('transport',rate,b.tempo)
     assert.ok(Math.abs(rate-bpm)<10)
   }
   await click('a');await click('cut');assert.equal(await el('mix').inputValue(),'0');await click('synthPair');await click('b');await click('take')
   await p.waitForTimeout(3100);assert.equal(await el('mix').inputValue(),'100')
   await click('stop')
 }
 await el('tempoInput').fill('109.8');await el('tempoInput').press('Enter')
 assert.equal(await el('tempoInput').inputValue(),'110')
 assert.equal(await el('tempoAuto').textContent(),'Manual')
 await click('tempoAuto');assert.equal(await el('tempoAuto').textContent(),'Auto')
 assert.deepEqual(errors,[])
 console.log('PASS music, cue and override')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})