import assert from 'node:assert/strict'
import {whole,frameAt,bounds,clipFor,divisions,modes,speeds} from './film.mjs'
for(const length of [1,4,7,15,16,23,47,89,96]){
 for(const parts of divisions){
   if(parts>length){assert.throws(()=>clipFor({...whole,parts},length));continue}
   let last=0
   for(let slice=0;slice<parts;slice++){
     const {start,end}=bounds({parts,slice},length)
     assert.equal(start,last);last=end
     for(const mode of modes)for(const speed of speeds)for(const direction of [1,-1]){
       const clip=clipFor({parts,slice,mode,speed},length)
       for(let t=0;t<102;t++){
         const frame=frameAt(clip,length,t,0,0,direction)
         assert.ok(frame>=start&&frame<end&&Number.isInteger(frame))
         if(mode==='beat'&&t%12===0||mode==='bar'&&t%48===0)assert.equal(frame,start)
       }
     }
   }
   assert.equal(last,length)
 }
}
const seq=mode=>Array.from({length:8},(_,i)=>frameAt({...whole,mode},4,i,0,0,1))
assert.deepEqual(seq('bounce'),[0,1,2,3,2,1,0,1])
assert.deepEqual(seq('loop'),[0,1,2,3,0,1,2,3])
assert.throws(()=>clipFor({...whole,speed:Infinity},96))
assert.throws(()=>clipFor({...whole,mode:'invalid'},96))
console.log('PASS slice coverage, reverse, tempo resets, ping-pong, bounds and invalid inputs')
import {filmVoices,filmBlend} from './film.mjs'
const chords=Array.from({length:16},()=>({notes:[],gate:1}))
chords[15]={notes:[{key:60,velocity:127},{key:64,velocity:64}],gate:3}
chords[0]={notes:[{key:67,velocity:96}],gate:1}
const layers=filmVoices(whole,96,48,chords,16)
assert.deepEqual(layers.map(v=>v.slice),[0,4,7])
assert.equal(filmVoices(whole,96,54,chords,18).length,0)
const keys=new Map([[48,70],[72,124]])
assert.equal(filmVoices(whole,96,14,chords,0,keys).length,2)
const context={globalAlpha:1,sum:0,drawImage(frame){this.sum=this.sum*(1-this.globalAlpha)+frame*this.globalAlpha}}
filmBlend(context,Array.from({length:96},(_,i)=>i),0,layers)
assert(Math.abs(context.sum-layers.reduce((s,v)=>s+v.frame*v.velocity,0)/287)<1e-6)
assert.equal(context.globalAlpha,1)
console.log('PASS gated film chords, live layers, velocity weighting')
