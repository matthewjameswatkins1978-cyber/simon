// Exercises the actual integrated BrowserRealtimeHost -> AudioWorklet message path
// in a deterministic Node simulation of the browser host plumbing. Not a real browser or hardware test.
import assert from 'node:assert/strict';
import {makeLiveEnvelope, LiveEnvelopeSequencer, validateLiveEnvelope} from './vendor/js/baby/connect/live/live-envelope.js';
globalThis.sampleRate=48000;globalThis.currentFrame=0;globalThis.currentTime=0;
let Processor, node, peak=0;
globalThis.registerProcessor=(name,ctor)=>{assert.equal(name,'simon-realtime-engine');Processor=ctor};
let outside, inside;
globalThis.AudioWorkletProcessor=class {
 constructor(){inside={onmessage:null,postMessage(data){queueMicrotask(()=>outside.onmessage?.({data}))}};this.port=inside}
};
globalThis.AudioWorkletNode=class {
 constructor(ctx,name,opts){outside={onmessage:null,postMessage(data){queueMicrotask(()=>inside.onmessage?.({data}))}};this.port=outside;this.p=new Processor(opts);node=this}
 connect(){} disconnect(){node=null}
};
globalThis.AudioContext=class {
 constructor(opts){this.sampleRate=opts.sampleRate??48000;this.state='running';this.destination={};this.audioWorklet={addModule:async url=>{await import(url)}}}
 async resume(){} async close(){this.state='closed';this.onstatechange?.()}
};
const {createBrowserRealtimeHost}=await import('./vendor/js/host/baby-sound-realtime-browser.js');
const host=createBrowserRealtimeHost({workletUrl:new URL('./vendor/js/host/baby-sound-realtime-worklet.js',import.meta.url).href,
 audioContextOptions:{sampleRate:48000},engineConfig:{sampleRate:48000,maxVoices:8,masterGain:.3,patchId:'analog_synth',latePolicy:'applyAtBlockStart',effects:{post:[{type:'chorus',mix:.12},{type:'delay',mix:.08},{type:'reverb',mix:.16}],master:[{type:'dynamics',mix:1}]},granular:{bufferSeconds:4,maxGrains:24,mix:.65,seed:100}},telemetryIntervalBlocks:12});
const sequencer=new LiveEnvelopeSequencer();
function send(kind,key,value,channel=15){let ev=makeLiveEnvelope({kind,channel,key,value,onsetSample:currentFrame+128,sourceId:'test'},sequencer.next());assert.equal(validateLiveEnvelope(ev),null);host.enqueueEvent(ev)}
async function pump(blocks){await Promise.resolve();peak=0;for(let i=0;i<blocks;i++){const l=new Float32Array(128),r=new Float32Array(128);assert(node.p.process([],[[l,r]]));for(let sample of [...l,...r]){assert(Number.isFinite(sample));peak=Math.max(peak,Math.abs(sample))}currentFrame+=128;currentTime=currentFrame/48000;}await Promise.resolve();return peak;}
await host.start();let ds=await host.listControls();assert(ds.length>80);console.log('Discovered',ds.length,'controls');
const macroPaths=['instrument.filterCutoffHz','instrument.filterResonance','instrument.attackMs','instrument.releaseMs','engine.modulation','fx.post.0.chorus.mix','fx.post.1.delay.mix','fx.post.2.reverb.mix'];
for(let p of macroPaths){const d=ds.find(x=>x.path===p);assert(d&&d.access==='readwrite');let val=d.min+(d.max-d.min)*.2;let r=await host.setControl(p,val);assert.equal(r.after,val)}
await host.setControl('instrument.attackMs',8);await host.setControl('instrument.releaseMs',120);
for(let patch of ['analog_synth','fm_synth','wavetable_synth','noise_synth','acoustic_piano','tine_ep','organ','digital_drums','granular_cloud']){
 await host.setPatch(patch);send('noteOn',60,100);const pk=await pump(90);let st=await host.getState();assert.equal(st.activePatchId,patch);assert(pk>1e-6,patch+' silent');assert(st.activeVoices>0,patch+' no active voice');send('noteOff',60,0);await pump(460);st=await host.getState();assert.equal(st.activeVoices,0,patch+' stuck note');console.log(patch,'peak',pk.toFixed(5),'release OK');
}
const tone=Float32Array.from({length:24000},(_,i)=>.15*Math.sin(2*Math.PI*261.626*i/48000)*Math.exp(-i/24000));await host.loadSampleAsset('user-sample',tone,48000,60);await host.setPatch('sampled');await host.setControl('instrument.sampleAsset','user-sample');send('noteOn',60,100);assert(await pump(80)>1e-6);send('noteOff',60,0);await pump(400);assert.equal((await host.getState()).activeVoices,0);console.log('Sample asset load / pitch playback / release OK');
await host.setControl('granular.enabled',true);await host.setControl('granular.density',36);await host.setControl('granular.sizeMs',90);await host.setControl('granular.mix',1);send('noteOn',60,100);assert(await pump(160)>1e-6);await host.setControl('granular.freeze',true);assert.equal(await host.getControl('granular.freeze'),true);send('noteOff',60,0);await pump(600);await host.setControl('granular.freeze',false);console.log('Sample-through-grain and freeze control OK');
await host.setPatch('analog_synth');send('noteOn',60,100);send('noteOn',64,100);send('noteOn',67,100);await pump(70);assert((await host.getState()).activeVoices>=3);await host.panic();await pump(120);assert.equal((await host.getState()).activeVoices,0);assert.equal((await host.getState()).queue.pending,0);console.log('Polyphony + panic OK');await host.stop();assert(!host.started);console.log('PASS: actual SIMON 0.2 AudioWorklet processor in simulated host; no hardware or browser qualification.');
