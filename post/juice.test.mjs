import vm from 'node:vm'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {juice} from './returns.mjs'
let Juice,meter
vm.runInNewContext(fs.readFileSync('post/meter.js','utf8'),{
 sampleRate:48000,AudioWorkletProcessor:class{port={postMessage:m=>meter=m}},
 registerProcessor:(name,cls)=>{if(name==='post-juice')Juice=cls}
})
function render(changes={},hz=1000){
 const fx=new Juice({processorOptions:{...juice(),...changes}})
 let sum=0,diff=0,link=0
 const left=new Float32Array(128),right=new Float32Array(128),out=[new Float32Array(128),new Float32Array(128)]
 for(let n=0;n<240;n++){
  for(let i=0;i<128;i++){
   left[i]=.72*Math.sin(2*Math.PI*hz*(128*n+i)/48000)
   right[i]=left[i]*.25
  }
  fx.process([[left,right]],[out])
  for(let i=0;i<128;i++){
   assert(Number.isFinite(out[0][i])&&Number.isFinite(out[1][i]))
   if(n>160)sum+=out[0][i]**2
   diff+=Math.abs(out[0][i]-left[i])
   link+=Math.abs(out[0][i]-4*out[1][i])
  }
 }
 const reduction=meter.reduction
 for(let n=0;n<500;n++)fx.process([[]],[out])
 assert(meter.reduction<.05)
 return {sum,diff,link,reduction}
}
assert.equal(render({dry:true}).diff,0)
assert.equal(render({blend:0}).diff,0)
assert.equal(render({glue:0,drive:0}).diff,0)
assert.equal(render({drive:0}).link,0)
assert(render({drive:80,glue:0}).diff>0)
assert(render({hpf:100},45).reduction<render({hpf:0},45).reduction)
const modes=[0,1,2].map(flavour=>render({flavour}))
assert(modes[0].sum>modes[1].sum&&modes[1].sum>modes[2].sum)
console.log('PASS Juice stereo link, bypass, blend, bass relief, drive, release and characters',modes.map(m=>m.reduction.toFixed(2)))
