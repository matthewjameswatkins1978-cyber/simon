import assert from 'node:assert/strict'
import {attach,checkTabs,detach,selectTab,shown,syncTabs} from './docking.mjs'
const view=Array.from({length:4},(_,i)=>({x:i*300,y:20,h:280,w:300,z:i,hide:false,lock:false,mini:false}))
const [a,b,c,d]=view
attach(view,c,b);attach(view,a,b)
checkTabs(view)
assert.deepEqual(view.filter(shown),[a,d])
selectTab(view,b)
b.x=340;b.h=400;syncTabs(view,b)
assert.equal(c.h,400)
assert.equal(a.x,340)
for(const patch of [{lock:true},{front:true},{hide:true},{group:1},{stack:5},{home:null}]){
 const changed=structuredClone(view)
 Object.assign(changed[0],patch)
 assert.throws(()=>checkTabs(changed))
}
detach(view,a);checkTabs(view)
assert.equal(a.x,0)
assert.equal(b.stack,2)
detach(view,b);checkTabs(view)
assert.equal(b.x,300)
assert.equal(c.x,340)
assert.ok(view.every(shown))
console.log('PASS multi-tab layout, moving, inactive split, reindex, import validation')
