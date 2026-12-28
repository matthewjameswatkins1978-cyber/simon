const {chromium}=require(process.env.PW||'playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1600,height:960},offline:true})
 const dir=process.argv[3],save=process.argv[4]
 fs.mkdirSync(dir,{recursive:true})
 const wait=ms=>p.waitForTimeout(ms)
 p.setDefaultTimeout(10000)
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await p.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(to,...args){
   if(to===this.context.destination&&this instanceof GainNode&&!window.tap){
    window.tap=this.context.createMediaStreamDestination()
    connect.call(this,window.tap)
   }
   return connect.call(this,to,...args)
  }
 })
 await p.goto(require('node:url').pathToFileURL(process.argv[2]).href+'#studio')
 const desk=p.frameLocator('#desk'),el=id=>desk.locator('#'+id)
 await el('start:enabled').waitFor({timeout:18000})
 if(!await el('smRoot').isVisible())await el('studioTab').click()
 await el('smGridTime').selectOption('0')
 const c=await p.context().newCDPSession(p),frames=[]
 c.on('Page.screencastFrame',e=>{
  c.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{})
  const t=e.metadata.timestamp
  if(frames.length&&t-frames.at(-1)<.055)return
  fs.writeFileSync(dir+'/'+frames.length+'.jpg',Buffer.from(e.data,'base64'))
  frames.push(t)
 })
 await c.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:1600,maxHeight:960})
 await p.evaluate(()=>{
  const dot=document.createElement('div')
  dot.style='position:fixed;left:0;top:0;z-index:999999;background:#ffbe5f99;border:2px solid #ffe3aa;width:19px;height:19px;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%)'
  document.body.append(dot)
  const d=document.querySelector('#desk')
  d.contentDocument.addEventListener('pointermove',e=>{const r=d.getBoundingClientRect();dot.style.left=r.x+e.clientX+'px';dot.style.top=r.y+e.clientY+'px'},true)
 })
 const click=async id=>{const loc=typeof id==='string'?el(id):id;await loc.hover();await wait(170);await loc.click();await wait(670)}
 const space=async n=>{await el('smSpace').selectOption(String(n));await wait(800)}
 await click('start')
 const audioStart=await p.evaluate(()=>{
  window.parts=[]
  window.rec=new MediaRecorder(window.tap.stream,{mimeType:'audio/webm;codecs=opus'})
  rec.ondataavailable=e=>parts.push(e.data)
  rec.start()
  return Date.now()/1000
 })
 await wait(1000)
 await click('smLink')
 await click(desk.locator('[data-cell="8,4"]'))
 await click('smReplace')
 assert.match(await el('smTrace').innerText(),/Orbit/)
 await wait(1200)
 await click(el('smTrace').locator('[data-drop]'))
 await space(0)
 const h=el('smBox6').locator('.smHead'),box=await h.boundingBox()
 await p.mouse.move(box.x+62,box.y+14);await p.mouse.down()
 for(let i=1;i<=22;i++){await p.mouse.move(box.x+62-i*3,box.y+14+i*4);await wait(28)}
 await p.mouse.up()
 assert.ok((await h.boundingBox()).y>box.y+40)
 await click(h.locator('button').first())
 await space(4)
 await click(desk.locator('[data-patch="6"]'))
 await el('rsSrc').selectOption('8')
 await wait(1800)
 await space(8)
 await click('smShape0');await el('smCount0').fill('5');await el('smCount0').press('Tab')
 await click('smShape1')
 await click('smShape2')
 await click('smAutoLink');await click('smReplace')
 await space(5);await click('smStore');await click('smSlot0');await click('smBind')
 const slide=async (i,n)=>{const b=await el('smMacro'+i).boundingBox()
  await p.mouse.move(b.x+7,b.y+b.height/2);await p.mouse.down()
  for(let j=1;j<=n;j++){await p.mouse.move(b.x+7+(b.width-14)*j/20,b.y+b.height/2);await wait(80)}
  await p.mouse.up()
 }
 await slide(0,16);await slide(2,12)
 await click('smStore');await click('smSlot1')
 const download=p.waitForEvent('download')
 await click('save')
 const data=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'))
 assert.equal(data.studio.active.lanes[0].length,5)
 assert.ok(data.studio.active.macros[0].value>50)
 assert.ok(data.studio.resonator.enabled)
 assert.ok(data.studio.scenes[1])
 fs.writeFileSync(save,JSON.stringify(data))
 await click('stop')
 await el('project').setInputFiles(save)
 await wait(1100)
 console.log(await el('fileStatus').innerText())
 await click('start')
 await el('smFade').selectOption('2')
 await click('smSlot0');await wait(2100)
 await click('smSlot1');await wait(2300)
 const sound=await p.evaluate(()=>new Promise(resolve=>{rec.onstop=async()=>{
  const f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);f.readAsDataURL(new Blob(parts))
 };rec.stop()}))
 fs.writeFileSync(dir+'/audio.webm',Buffer.from(sound,'base64'))
 await c.send('Page.stopScreencast')
 fs.writeFileSync(dir+'/list.txt',frames.map((t,i)=>'file '+i+'.jpg\nduration '+((frames[i+1]??t+.1)-t)).join('\n'))
 fs.writeFileSync(dir+'/offset.txt',String(audioStart-frames[0]))
 console.log('frames',frames.length,'offset',audioStart-frames[0])
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
