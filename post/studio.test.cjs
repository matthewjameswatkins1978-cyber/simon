const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const {admit}=await import('./studio.mjs')
 assert.equal(admit('{"kind":"scene","elements":[{"shape":"script","fill":"#000000"}]}'),undefined)
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const p=await browser.newPage({viewport:{width:1200,height:820}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(5000)
 await p.goto('http://127.0.0.1:47823/post/index.html')
 await p.waitForSelector('#run:enabled')
 const enter=async s=>{await p.fill('#prompt',s);await p.press('#prompt','Enter')}
 const times=[]
 for(const s of ['make me a nice drawing with two circles','add two squares','make me a nice drawing with two circles and two squares']){
   const n=await p.locator('article').count()
   await p.fill('#prompt',s)
   const start=Date.now()
   await p.press('#prompt','Enter')
   await p.waitForFunction(n=>document.querySelectorAll('article svg').length>n,n)
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
   times.push(Date.now()-start)
   assert.equal(await p.locator('article:last-child circle').count(),2)
   assert.equal(await p.locator('article:last-child rect').count(),n?2:0)
 }
 console.log('local Enter through two frames ms',times)
 await p.fill('#prompt','explain this drawing')
 assert.match(await p.innerText('#run'),/Send to Pi/)
 await p.selectOption('#provider','off')
 await p.click('#run')
 assert.equal(await p.inputValue('#prompt'),'explain this drawing')
 await p.selectOption('#provider','pi')
 if(process.env.POST_LIVE==='1'){
   for(const s of ['What shapes are in the current scene? Answer briefly.','@Pi What is the total number? Answer in one word.']){
     const start=Date.now()
     await enter(s)
     await p.waitForSelector('#activity:visible')
     console.log('feedback',Date.now()-start)
     await p.waitForSelector('#activity',{state:'hidden',timeout:53000})
     const reply=await p.locator('.speech').last().innerText()
     console.log('reply',Date.now()-start,reply.slice(0,220))
     assert(!reply.includes('Restore question'))
   }
 }
 await p.setViewportSize({width:390,height:800})
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.querySelector('#run').getBoundingClientRect().bottom<=innerHeight))
 assert.deepEqual(errors,[])
 console.log('PASS',browser.version())
 }finally{await browser.close()}
})()