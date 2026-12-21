const {chromium}=require(process.env.PW||'playwright')
const fs=require('node:fs'),z=require('node:zlib')
console.log(require('node:os').cpus()[0].model)
console.log(['exhibit/repl-worker.bundle.js','post/app.mjs','post/model.mjs','post/style.css','post/index.html'].map(p=>z.gzipSync(fs.readFileSync(p)).length))
;(async()=>{
const b=await chromium.launch({channel:'chrome'})
try{
const p=await b.newPage()
p.setDefaultTimeout(4000)
const starts=[]
for(let i=0;i<20;i++){
 await p.goto('http://127.0.0.1:47821/post/index.html')
 await p.waitForSelector('#run:enabled')
 starts.push(await p.evaluate(()=>performance.now()))
}
console.log('reload',starts.sort((a,b)=>a-b))
for(const rate of [1,4]){
 const client=await p.context().newCDPSession(p)
 await client.send('Emulation.setCPUThrottlingRate',{rate})
 console.log(rate,await p.evaluate(async()=>{
 const out=[], frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
 const input=document.querySelector('#prompt'),button=document.querySelector('#run')
 for(let i=0;i<100;i++){
 input.value=i+' + 1'
 const start=performance.now()
 button.click()
 while(button.disabled && performance.now()-start<3000)await frame()
 await frame()
 out.push(performance.now()-start)
 if(document.querySelector('article:last-child pre')?.textContent!==String(i+1))throw Error('Wrong result '+i)
 }
 out.sort((a,b)=>a-b)
 return [out[49],out[94],out[99],document.querySelectorAll('article').length]
 }))
 await client.detach()
}
}finally{await b.close()}
})()