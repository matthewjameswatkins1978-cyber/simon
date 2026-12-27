import assert from 'node:assert/strict'
import {followClock} from './tempo.mjs'
for(const bpm of [70,90,96,110,128,145,174]){
 let map
 const c=followClock(m=>map=m)
 c.start(8)
 for(let k=0;k<24;k++){
   const t=8.17+k*60/bpm,now=t+.03
   const before=c.time(now)
   if(k!==12)c.hit(now,t)
   assert.ok(Math.abs(c.time(now)-before)<1e-8)
   const d=.05
   assert.ok(c.time(now+d)>before)
   if(k>15){
     const b=2*c.time(t+.03)-.03*bpm/60
     assert.ok(Math.abs(b-Math.round(b))<.02,bpm+' phase '+b)
   }
 }
 assert.ok(Math.abs(map.bpm-bpm)<.01)
 assert.equal(c.state(40).status,'Hold')
 c.stop()
}
const c=followClock(()=>{})
c.start(0)
let t=.21
for(const bpm of [100,140,88]){
 for(let k=0;k<15;k++){c.hit(t+.02,t);t+=60/bpm}
 assert.ok(Math.abs(c.state(t).bpm-bpm)<.2)
}
c.set(t,112);assert.equal(c.state(t).mode,'manual')
for(let i=0;i<5;i++)c.tap(t+i*.5,t+i*.5)
assert.equal(c.state(t+3).bpm,120)
c.set(t+3,'auto');assert.equal(c.state(t+3).status,'Listening')
for(const [input,expected] of [[96.1,96],[145.2,145],[127.9,128]]){
 let rate
 const clock=followClock(m=>rate=m.bpm)
 clock.start(0)
 for(let i=0;i<12;i++)clock.hit(i*60/input+.01,i*60/input)
 assert.equal(rate,expected)
 clock.set(9,input);assert.equal(rate,expected)
 for(let i=0;i<4;i++)clock.tap(10+i*60/input,10+i*60/input)
 assert.equal(rate,expected)
}
console.log('PASS tempo, phase, missing kick, hold, tempo changes and taps')