import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {factory,prepareStudio} from './studio-file.mjs'
import {branches,sequence,filtered,sliceAt,validate} from './patch.mjs'
import {bake,bassPlan,motionSignals} from './groove.mjs'
import {trackerRows} from './tracker.mjs'

const demo=prepareStudio(JSON.parse(JSON.stringify(factory(8,{}).studio)))
const {live:p,active:q}=demo
const seq=sequence(p,q,26),steps=Array.from({length:112},(_,i)=>i)
const bass=bassPlan(p,q)
const kickLinks=branches(q,0),zoomLinks=branches(q,4)
assert.equal(kickLinks.length,1)
assert.equal(zoomLinks.length,1)
assert.equal(bass.tracks.length,1)
const kick=bake(p,0,new Float32Array([1,0]),64,q,kickLinks[0])
const kickSteps=steps.filter(i=>kick[(i*64)%kick.length]>0)
assert.deepEqual(kickSteps,steps.filter(i=>[0,2,4,7,8,10,12,15].includes(i%16)))
const env={currentFrame:0,AudioWorkletProcessor:class{},registerProcessor(){}}
const voice=vm.runInNewContext(fs.readFileSync('post/meter.js','utf8')+'\nnew BassVoice()',env)
const hits=[]
voice.plan=bass
const strike=voice.strike.bind(voice)
voice.strike=(note,...args)=>{hits.push(note);strike(note,...args)}
voice.render({anchor:0,position:i=>i/256},new Float32Array(112*256),0)
assert.deepEqual(hits,kickSteps.filter((_,n)=>n%2).map(k=>33+[0,3,7,10,5,12,7][k%7]))
const zoom=steps.filter(i=>filtered(seq,26,i,zoomLinks[0]))
assert.deepEqual(zoom,steps.filter(i=>i%8===0))
const slices=steps.map(i=>sliceAt(seq,26,i,q.filmEvery))
assert.deepEqual(slices.filter((x,i)=>x!==slices[i-1]),Array.from({length:14},(_,i)=>i))
const motion=()=>steps.map(i=>motionSignals(p,i/4,{bands:[0,0,0],groove:{pulse:0}},0,q,Array(8).fill(0),[0,0]))
const before=motion()
p.rows[0].level=p.rows[3].level=0
p.rows[3].notes[2]=11
assert.deepEqual(motion(),before)
assert.deepEqual(steps.map(i=>sliceAt(seq,26,i,q.filmEvery)),slices)
assert.throws(()=>validate({...q,filmEvery:3}))
const ops=trackerRows(q.seq,0)
assert.equal(ops.length,4)
assert.equal(ops[0].value.steps[0],0)
assert.equal(q.seq[0].steps[0],2)
console.log('PASS 112 steps · 56 kicks · 28 bass notes in order · 14 accents · 14 slices · independent picture timing')
