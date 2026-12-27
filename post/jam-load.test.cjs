const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 let passed=0
 try{
 for(let i=0;i<12;i++){
 const tab=await browser.newPage()
 tab.on('pageerror',e=>console.log(e.message))
 await tab.goto('http://127.0.0.1:47830/post/jam.html')
 await tab.waitForFunction(()=>!document.querySelector('#start').disabled||document.querySelector('#health').textContent==='Unavailable')
 const r=await tab.evaluate(async()=> (await import('./jam.mjs')).report())
 console.log(i,r.prepMs,r.uniqueFrames,r.receipts.at(-1)?.detail)
 if(r.prepared&&r.uniqueFrames===96&&!r.running)passed++
 await tab.close()
 }
 assert.equal(passed,12)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

