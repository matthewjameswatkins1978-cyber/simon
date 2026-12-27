import assert from 'node:assert/strict'
import {Governor} from './governor.mjs'
const g=new Governor()
assert.equal(g.sample({}).cpu,null)
assert.equal(g.sample({lagMs:51}).backgroundAllowed,false)
assert.equal(g.sample({cpu:.91}).aiAllowed,false)
assert.equal(g.sample({memoryPressure:.9}).previewDivider,3)
assert.equal(g.sample({decodeBacklog:5}).uiDivider,2)
for(let i=0;i<19;i++)assert.ok(g.sample({}).level>0)
assert.equal(g.sample({}).level,0)
assert.equal(g.sample({gaps:1}).level,4)
assert.equal(g.sample({gaps:1}).pressure,false)
console.log('PASS pressure ramp, hysteresis, missing sensors, audio priority')
