// Measures dispatch to canvas submission and the next animation callback.
// Neither timing measures photons or physical audio delivery.
const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const tab=await browser.newPage()
 await tab.goto('http://127.0.0.1:47830/post/jam.html')
 await tab.waitForFunction(()=>!document.querySelector('#start').disabled||document.querySelector('#health').textContent==='Unavailable');console.log(await tab.innerText('#status'));await tab.click('#start',{timeout:2500})
 await tab.waitForTimeout(500)
 const result=await tab.evaluate(async()=>{
   const {report}=await import('./jam.mjs')
   const fader=document.querySelector('#mix')
   const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())))
   const dispatch=[],next=[],phase=[],latency=[]
   let mismatch=0
   for(let j=0;j<240;j++){
     await frame()
     fader.value=String(Math.round(50+50*Math.sin(j*Math.PI/120)))
     const start=performance.now()
     fader.dispatchEvent(new Event('input'))
     dispatch.push(performance.now()-start)
     const s=report()
     if(Math.abs(s.mix-Number(fader.value)/100)>.0001)mismatch++
     const index=Number(document.querySelector('#scrub').value)
     const elapsed=s.beat*500
     phase.push(((elapsed-index*1000/24+6000)%4000)-2000)
     latency.push(s.outputLagMs)
     next.push((await frame())-start)
   }
   function summary(values){
     const sorted=values.sort((a,b)=>a-b)
     return {min:sorted[0],median:sorted[119],p95:sorted[227],max:sorted.at(-1)}
   }
   return {count:dispatch.length,mismatch,dispatchMs:summary(dispatch),nextCallbackMs:summary(next),audioClockMinusFramePtsMs:summary(phase),browserOutputEstimateMs:summary(latency)}
 })
 await tab.click('#stop')
 assert.equal(result.mismatch,0)
 console.log(JSON.stringify(result,null,2))
 fs.writeFileSync('../control-timing.json',JSON.stringify(result,null,2))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

