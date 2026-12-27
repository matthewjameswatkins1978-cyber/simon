const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const file=process.argv[2]?.endsWith('.html')
 const host=!file&&process.argv[2]&&require('node:child_process').spawn(process.argv[2],['--test-host'],{windowsHide:true})
 const url=host?await new Promise((resolve,reject)=>{host.once('exit',()=>reject(Error('host failed')));host.stdout.once('data',b=>resolve(b.toString().trim()))}):file?require('node:url').pathToFileURL(process.argv[2]).href:'http://127.0.0.1:47830/'
 const browser=await chromium.launch({channel:process.argv[3]||'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720},offline:!!file})
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});p.setDefaultTimeout(9500)
 await p.goto(url)
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id),click=id=>el(id).click()
 const wait=ms=>p.waitForTimeout(ms),pick=(id,v)=>el(id).selectOption(v)

 await el('start:enabled').waitFor()
 await click('commands')
 const command=async text=>{
   await el('agentText').fill(text)
   await el('agentText').press('Enter')
   await desk.locator('#agentSend:enabled').waitFor()
   const reply=await el('agentReply').innerText()
   console.log(text,reply)
   return reply
 }
 if(!file){
   await p.evaluate(async()=>{
     const {connectAssistant}=await import('./jam.mjs')
     window.replies=[]
     connectAssistant('Adapter test',async({text,tools,signal})=>{
       const s=tools.read(),req={version:1,expectedRevision:s.rev,expectedWorkRevision:s.workRevision}
       const run=(action,value)=>tools.run({...req,action,value})
       if(text==='delay'){
         await new Promise(r=>signal.addEventListener('abort',r,{once:true}))
         replies.push(await run('blackout',true))
         return 'late'
       }
       if(text==='performance'){
         const r=await run('scoreLoop',true)
         return r.result+' '+String(tools.read().performance.loop)
       }
       if(text==='private')return (await run('cut')).detail
       const result=await run('simon','6 * 7')
       replies.push(result)
       replies.push(await run('preview',Number(result.detail)/100))
       replies.push(await run('cut'))
       const next=tools.read()
       replies.push(await tools.run({...req,action:'cut',expectedWorkRevision:next.workRevision}))
       return 'Calculated and taken'
     })
   })
   // Resolve the module once, then poll a synchronous predicate. A pending
   // dynamic import is truthy even while the governor is deferring requests.
   await p.evaluate(async()=>{window.testDesk=(await import('./jam.mjs')).observer})
   const admitted=()=>p.waitForFunction(()=>window.testDesk.state().health.level===0,undefined,{timeout:30000,polling:300})
   await admitted()
   await pick('agentScope','private')
   await admitted()
   assert.match(await command('private'),/outside granted/)
   assert.match(await command('performance'),/outside granted/)
   assert.equal(await p.evaluate(()=>testDesk.state().performance.loop),false)
   await pick('agentScope','full')
   await admitted()
   assert.equal(await command('performance'),'applied true')
   await command('change it')
   const replies=await p.evaluate(()=>window.replies)
   console.log(replies)
   assert.deepEqual(replies.map(r=>r.result),['applied','applied','refused','applied'])
   assert.equal(await el('mix').inputValue(),'42')
   await admitted()
   await el('agentText').fill('delay');await click('agentSend');await click('agentCancel');await wait(150)
   assert.equal(await p.evaluate(()=>replies.at(-1).result),'refused')
   assert.equal(await el('black').getAttribute('aria-pressed'),'false')
   await click('agentDisconnect')
 }
 await click('terminalTab')
 const prompt=desk.frameLocator('iframe').locator('#prompt')
 await prompt.fill('my draft')
 assert.equal(await command('SIMON 6 * 7'),'42')
 assert.equal(await prompt.inputValue(),'my draft')
 await click('previewTab')
 await pick('agentScope','private')
 assert.match(await command('Put Living Ink on A and take it live'),/Full control/)
 assert.equal(await el('deck').inputValue(),'tide')
 await command('Put Living Ink on A')
 assert.equal(await el('liveA').innerText(),'Solar tide')
 await pick('agentScope','full')
 await command('Put Living Ink on A, slow it down and take it live.')
 assert.ok((await el('liveA').innerText()).includes('Flow'))
 await pick('artTarget','a');assert.equal(await el('liveCycle').inputValue(),'16')
 assert.equal(await command('SIMON let agentNumber = 6 * 7').then(()=>command('SIMON agentNumber')),'42')
 await command('crossfade to 35 percent')
 await wait(220)
 assert.equal(await el('mix').inputValue(),'35')

 assert.match(await command('play path 1'),/Draw into|Start the desk/)
 await command('play')
 assert.match(await command('stop moves'),/Controls updated/)
 const beat=await el('beat').innerText();await wait(650)
 assert.notEqual(await el('beat').innerText(),beat)
 await command('stop')
 assert.deepEqual(errors,[])
 console.log('PASS',browser.version())
 }finally{if(host)host.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
