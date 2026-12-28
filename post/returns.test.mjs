import assert from 'node:assert/strict'
import {initialMix,validMixer} from './returns.mjs'
import {factory,saveStudio,prepareStudio} from './studio-file.mjs'
import {buses,wiring} from './connections.mjs'
const studio=factory(1,{}).studio
const mix=initialMix()
mix.channels[3].sends[1]=67
mix.channels[2].solo=true
mix.slots[1].type=3
mix.master=86
mix.glue.flavour=2;mix.glue.drive=61
const saved=saveStudio({soundshelf:[],exportBanks:()=>studio},{read:()=>studio},{exportData:()=>studio.performance},undefined,{read:()=>mix})
const loaded=prepareStudio(JSON.parse(JSON.stringify(saved)))
assert.deepEqual(loaded.mixer,mix)
assert(buses(mix).links.find(l=>l.src==='ch3'&&l.dest==='fx1').disabled)
mix.channels[2].solo=false
assert(!buses(mix).links.find(l=>l.src==='ch3'&&l.dest==='fx1').disabled)
assert(!validMixer({key:'send',slot:3,channel:0,value:50}))
assert(!validMixer({key:'send',slot:2,channel:-1,value:50}))
assert(!validMixer({key:'level',slot:2,value:Infinity}))
loaded.mixer.glue.flavour=3
assert.throws(()=>prepareStudio(loaded))
loaded.mixer.glue.flavour=2
loaded.mixer.channels[0].sends[1]=101
assert.throws(()=>prepareStudio(loaded))
for(let id=0;id<8;id++){
 const s=factory(id,{}).studio
 const model=wiring(s.active,s,s.resonator)
 assert(model.links.every(l=>model.nodes.has(l.dest)))
}
console.log('PASS bus graph, factory maps, set recall, invalid levels')
