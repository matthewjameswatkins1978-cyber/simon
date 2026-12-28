const {chromium}=require(process.env.PW||'playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const p=await browser.newPage()
  const result=await p.evaluate(async code=>{
   const {mixer}=await import(URL.createObjectURL(new Blob([code],{type:'text/javascript'})))
   async function render(type,commands=[]){
    const rate=48000,a=new OfflineAudioContext(2,rate,rate)
    const bus=a.createGain(),master=a.createGain()
    bus.connect(master);master.connect(a.destination)
    const inputs=Array.from({length:8},()=>{const n=a.createGain();n.connect(bus);return [n]})
    const m=mixer(a,bus,inputs,master)
    m.command({slot:0,key:'type',value:type})
    m.command({slot:0,channel:0,key:'send',value:100})
    for(const cmd of commands)m.command(cmd)
    const saved=m.read()
    m.restore(saved)
    if(JSON.stringify(saved)!==JSON.stringify(m.read()))throw Error('restore')
    const src=a.createBufferSource()
    src.buffer=a.createBuffer(1,128,rate);src.buffer.getChannelData(0)[0]=1
    src.connect(inputs[0][0]);src.start(.3)
    const audio=await a.startRendering()
    return [0,1].map(ch=>{
     const x=audio.getChannelData(ch)
     let wet=0,peak=0,time=0
     for(let i=14401;i<x.length;i++){wet+=x[i]**2;if(Math.abs(x[i])>peak){peak=Math.abs(x[i]);time=(i-14400)/rate}}
     return {dry:x[14400],wet,time}
    })
   }
   const out=[]
   for(let i=0;i<6;i++)out.push(await render(i))
   for(const v of [{key:'mute',channel:0,value:true},{key:'solo',channel:1,value:true},{key:'master',value:0},{key:'bypass',slot:0,value:true},{key:'send',channel:0,slot:0,value:0},{key:'pan',channel:0,value:100},{key:'volume',channel:0,value:50}])out.push(await render(2,[v]))
   return out
  },require('node:fs').readFileSync(__dirname+'/returns.mjs','utf8'))
  for(const pair of result.slice(0,6))for(const x of pair)assert(x.dry>.6&&x.wet>1e-7,JSON.stringify(x))
  assert(Math.abs(result[2][0].time-.375)<.002)
  for(const pair of result.slice(6,9))for(const x of pair)assert(Math.abs(x.dry)<.00001&&x.wet<1e-8)
  for(const pair of result.slice(9,11))for(const x of pair)assert(x.dry>.6&&x.wet<1e-8)
  assert(Math.abs(result[11][0].dry)<.001&&result[11][1].dry>.95)
  assert(Math.abs(result[12][0].dry/result[2][0].dry-.25)<.0001)
  assert(Math.abs(result[12][0].wet/result[2][0].wet-.0625)<.0001)
  console.log('PASS six FX impulse responses, 375ms dotted delay, mute, solo, master, bypass, dry, pan, post-fader energy, restore')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
