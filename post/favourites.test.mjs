import assert from 'node:assert/strict'
import {favourites,validPins} from './favourites.mjs'
import {validCommand} from './contract.mjs'
import {fresh} from './patch.mjs'
import {original} from './colour.mjs'
import {initialMix} from './returns.mjs'
const state={patch:fresh(),grade:original(),mix:initialMix()}
for(const [id,spec] of favourites){
 const value=spec.read(state)
 assert.ok(Number.isFinite(value)&&value>=spec.min&&value<=spec.max,id)
 for(const n of [spec.min,value,spec.max]){
  const [action,v]=spec.write(n,1)
  assert.ok(validCommand(action,v),id)
 }
}
assert.ok(validPins(['missing.old','grade.wash']))
assert.ok(!validPins(['wrong target']))
assert.ok(!validPins(['a','a']))
assert.ok(!validPins([...favourites.keys()]))
console.log('PASS',favourites.size,'linked controls and layout checks')
