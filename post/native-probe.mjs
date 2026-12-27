// Offline signal path only. No hardware clock or device opened.
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {createRealtimeEngine} from '../dist/src/host/baby-sound-realtime-engine.js'
import {HostAudioRingBuffer} from '../dist/src/baby/connect/live/audio.js'
const {envelopes}=JSON.parse(readFileSync('tests/fixtures/connect-live-envelope-v1.json'))
const sound=createRealtimeEngine({sampleRate:48000,maxBlockFrames:128,maxVoices:8,patchId:'house_synth'})
for(const e of envelopes)assert.ok(sound.enqueueEvent(e).accepted)
const planes=()=>[new Float32Array(128),new Float32Array(128)]
const ring=new HostAudioRingBuffer(2,512),output=planes(),prepared=planes(),bytes=[]
let peak=0
for(let i=0;i<16;i++){
 sound.process(prepared[0],prepared[1],128)
 assert.equal(ring.push(prepared),128)
 assert.equal(ring.pull(128,output).frames,128)
 for(const plane of output){
   for(const v of plane){assert.ok(Number.isFinite(v));peak=Math.max(peak,Math.abs(v))}
   bytes.push(Buffer.from(new Uint8Array(plane.buffer)))
 }
}
assert.ok(peak>0)
const input=Buffer.concat(bytes)
const test=spawnSync(process.argv[2],[],{input,windowsHide:true})
if(test.error)throw test.error
assert.equal(test.status,0)
assert.ok(input.equals(test.stdout))
console.log(JSON.stringify({fixture:'connect-live-envelope-v1',frames:2048,quantum:128,channels:2,peak,ring:ring.stats,identical:true,emptyOutput:'zero',hardware:false}))
