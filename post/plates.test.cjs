const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 await p.goto('http://127.0.0.1:47830/post/runtime.html#visualiser')
 await p.frameLocator('#desk').locator('#vizFrom:visible').waitFor({timeout:5000})
 const result=await p.evaluate(async()=>{
  const {surface,names,label,initialFX}=await import('./living.mjs')
  const render=surface(),sheet=document.createElement('canvas')
  sheet.width=1000;sheet.height=Math.ceil(names.length/5)*135
  const c=sheet.getContext('2d',{willReadFrequently:true})
  const counts=names.map((id,i)=>{
    const x=i%5*200,y=Math.floor(i/5)*135
    c.drawImage(render({...initialFX,from:id,to:id,morph:0,cycle:0},3),x,y,200,112)
    c.fillStyle='#151925';c.fillRect(x,y+112,200,23)
    c.fillStyle='white';c.font='12px sans-serif';c.fillText(label(id),x+5,y+128)
    const pixels=c.getImageData(x,y,200,112).data
    let count=0
    for(let k=0;k<pixels.length;k+=4)if(pixels[k]>23||pixels[k+1]>27||pixels[k+2]>43)count++
    return [id,count]
  })
  return {counts,png:sheet.toDataURL().split(',')[1]}
 })
 require('node:fs').writeFileSync('../plates.png',Buffer.from(result.png,'base64'))
 console.log(result.counts)
 assert.equal(result.counts.length,35)
 assert.ok(result.counts.every(([,n])=>n>10))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
