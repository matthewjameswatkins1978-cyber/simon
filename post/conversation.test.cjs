const {chromium}=require(process.env.PW||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const {connect}=await import('./peer.mjs')
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const page=await browser.newPage()
 page.on('pageerror',e=>console.error(e.message))
 page.setDefaultTimeout(4500)
 await page.addInitScript(()=>{
   window.SpeechRecognition=class{
     start(){ this.onresult({results:[[{transcript:'Explain this'}]]});this.onend() }
     abort(){}
   }
 })
 await page.goto('http://127.0.0.1:47823/post/index.html')
 const input=page.locator('#prompt')
 async function enter(source){
   await input.fill(source)
   await page.click('#run')
   await page.waitForSelector('#run:enabled')
 }
 await page.waitForSelector('#run:enabled')
 await page.click('#mic')
 await page.check('#consent')
 await page.click('#dismiss')
 await page.click('#mic')
 assert.equal(await input.inputValue(),'@ Explain this')
 assert.equal(await page.locator('article').count(),0)
 await enter('fn twice(x: num) -> num { x * 2 }')
 await enter('twice(7)')
 await page.click('article:last-child [aria-pressed]')
 await page.selectOption('#provider','peer')
 await enter('@ Can you use this?')
 assert.match(await input.inputValue(),/Can you/)
 await page.click('#pairAI')
 await page.waitForSelector('#invite:visible')
 const code=await page.innerText('#key')
 const ai=await connect(code,'Fixture')
 await assert.rejects(()=>connect(code,'Other'))
 await page.waitForSelector('#control:enabled')
 await enter('@Other hello')
 assert.equal(await input.inputValue(),'@Other hello')
 await enter('@Fixture Can you use this?')
 const q=await ai.read()
 assert.equal(q.selected[0].result,'14')
 assert.equal(q.workspace.definitions[0].name,'twice')
 await ai.send({kind:'reply',id:q.id,text:'<b>Review</b>',source:'twice(8)'})
 await page.click('.speech button')
 assert.equal(await input.inputValue(),'twice(8)')
 await page.click('#run')
 await page.waitForSelector('#run:enabled')
 assert.equal(await page.locator('article:last-child pre').first().innerText(),'16')
 await page.click('#control')
 const grant=await ai.read()
 assert.equal(grant.kind,'grant')
 let v=(await ai.read()).data.version
 let seq=0
 async function operate(op,text){
   await ai.send({kind:'operate',grant:grant.grant,command:{op,text,seq:++seq,version:v}})
   const result=(await ai.read()).data
   v=result.version
   return result
 }
 await operate('draft','twice(missing)')
 assert.equal((await operate('submit')).status,'validation_error')
 await operate('draft','[1,twice(3),4]')
 assert.equal((await operate('submit')).status,'ok')
 assert.equal(await page.locator('.bars i').count(),3)
 await operate('draft','twice(11)')
 await page.keyboard.press('Escape')
 assert.equal(await input.inputValue(),'twice(11)')
 await enter('twice(9)')
 assert.equal(await page.locator('article:last-child pre').first().innerText(),'18')
 await ai.close()
 console.log('PASS conversation, consent, context, review, handover and reclaim',browser.version())
 }finally{await browser.close()}
})()