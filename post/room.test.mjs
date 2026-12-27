import assert from 'node:assert/strict'
import {followClock} from './tempo.mjs'
const maps=[]
const c=followClock(m=>maps.push(m))
c.start(0)
c.set(0,'mic')
let t=0
function pulse(interval){
 t+=interval
 const b=c.time(t+.025),speed=c.state(t).bpm
 c.micHit(t+.025,t)
 assert.ok(Math.abs(c.time(t+.025)-b)<1e-8)
 assert.ok(Math.abs(c.state(t).bpm-speed)<=2)
}
function groove(rate,n,drift=0){
 for(let i=0;i<n;i++)pulse(60/rate+drift*Math.sin(i*1.7))
}
groove(124,20,.005)
assert.equal(c.state(t).bpm,124)
const before=maps.length
t+=9
assert.equal(c.state(t).status,'Hold')
for(const v of [.27,.65,.84,.22,.72,.39,.94,.24,.53,.71,.33])pulse(v)
assert.equal(maps.length,before)
assert.equal(c.state(t).bpm,124)
groove(62,18)
assert.equal(c.state(t).bpm,124)
groove(124,14)
assert.equal(c.state(t).status,'Locked')
c.hold(true);groove(140,16)
assert.equal(c.state(t).status,'Held')
assert.equal(c.state(t).bpm,124)
c.hold(false);groove(98,32,.007)
assert.ok(Math.abs(c.state(t).bpm-98)<=1)
groove(142,42,.006)
assert.ok(Math.abs(c.state(t).bpm-142)<=1)
c.set(t,113)
groove(96,22)
assert.equal(c.state(t).bpm,113)
console.log('PASS mic confidence, drift, hold, irregular fill, half time, resume, manual override, slew and phase continuity')
