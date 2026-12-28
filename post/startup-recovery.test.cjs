const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const host=require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))})
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  for(const permanent of [false,true]){
   const p=await browser.newPage()
   await p.addInitScript(permanent=>{
    const bitmap=window.createImageBitmap.bind(window)
    let calls=0,last
    window.createImageBitmap=async(image,...args)=>{
     if(!(image instanceof HTMLVideoElement)||image.videoWidth!==640)return bitmap(image,...args)
     ++calls
     if(calls===6||permanent&&calls>=6)return bitmap(last)
     return last=await bitmap(image,...args)
    }
   },permanent)
   await p.goto(url+'#studio')
   const frame=p.frameLocator('#desk')
   const health=frame.locator('#health')
   if(permanent){
    await frame.getByText('Startup failed · Video frame 6',{exact:false}).first().waitFor()
    assert.ok(await frame.locator('#start').isDisabled())
    await frame.locator('#commands').click()
    await frame.locator('#agentDebug').click()
    assert.match(await frame.locator('#agentReply').textContent(),/Video frame 6/)
   }else{
    await frame.locator('#start:enabled').waitFor()
    assert.match(await health.textContent(),/96 frames/)
    const report=await p.evaluate(async()=> (await import('./jam.mjs')).report())
    assert.equal(report.uniqueFrames,96)
    assert.equal(report.frameRetries,1)
   }
   await p.close()
  }
  console.log('PASS repeated frame retry, bounded failure and local startup diagnosis')
 }finally{host.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
