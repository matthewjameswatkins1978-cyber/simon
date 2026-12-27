const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const file=process.argv[2].endsWith('.html')
 const host=!file&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 let browser
 try{
 const url=file?require('node:url').pathToFileURL(process.argv[2]).href:await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 browser=await chromium.launch({channel:'chrome',headless:true})
 const p=await browser.newPage({viewport:{width:1320,height:840},offline:file})
 p.setDefaultTimeout(12000)
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await p.addInitScript(()=>{
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
    const ac=new AudioContext({sampleRate:48000})
    await ac.resume()
    const sink=ac.createMediaStreamDestination()
    window.fixture=sink.stream.getAudioTracks()[0]
    window.pulses=(n,bpm)=>{
     for(let j=0;j<n;j++){
      const start=ac.currentTime+.12+j*60/bpm
      const o=ac.createOscillator(),g=ac.createGain()
      o.frequency.value=82;g.gain.setValueAtTime(.28,start);g.gain.exponentialRampToValueAtTime(.0001,start+.1)
      o.connect(g);g.connect(sink);o.start(start);o.stop(start+.12)
     }
    }
    window.pulses(13,128)
    return sink.stream
   }})
 })
 await p.goto(url+'#studio')
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id)
 await el('smRoot').waitFor()
 await el('start').click()
 await p.waitForTimeout(400)
 assert.equal(await p.evaluate(()=>!!window.fixture),false)
 await el('roomMic').click()
 await el('roomHold').waitFor()
 const info=async()=>[await el('tempoAuto').innerText(),Number(await el('tempoInput').inputValue())]
 await p.waitForTimeout(6190)
 console.log('Following',await info())
 assert.ok(Math.abs((await info())[1]-128)<=1)
 await p.waitForTimeout(2050)
 const hold=await info()
 assert.equal(hold[0],'Hold')
 await el('roomHold').click()
 await p.evaluate(()=>pulses(10,153))
 await p.waitForTimeout(4250)
 assert.deepEqual(await info(),['Held',hold[1]])
 await el('roomHold').click()
 await p.evaluate(()=>pulses(11,128))
 await p.waitForTimeout(4600)
 assert.equal((await info())[0],'Locked')
 await el('stop').click()
 assert.equal(await p.evaluate(()=>fixture.readyState),'ended')
 assert.deepEqual(errors,[])
 console.log('PASS synthetic microphone input, gated access, follow, dropout, manual hold, reacquisition and stop')
 }finally{await browser?.close();if(host)host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
