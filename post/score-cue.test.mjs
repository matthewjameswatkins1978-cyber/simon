import assert from 'node:assert/strict'
import {validCommand} from './contract.mjs'
import {performanceDesk,validate} from './score.mjs'
const cue={bank:2,slot:1,travel:3,transpose:-7,every:4}
const data=performanceDesk({}).exportData()
data.score={bpm:120,length:4,events:[{b:1,ms:500,key:'cue',value:cue}],marks:[]}
assert.ok(validCommand('scoreCue',cue))
validate(data)
for(const change of [{every:3},{bank:8},{transpose:13},{slot:4},{travel:5},{bank:'3'},{action:'start'}]){
 const invalid=structuredClone(data)
 const value=Object.assign(invalid.score.events[0].value,change)
 assert.equal(validCommand('scoreCue',value),false)
 assert.throws(()=>validate(invalid))
}
console.log('PASS Score file and operator validate cue types and bounds')
