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
import {rackBounds,resizeBox,snapBox,ordered,reorder} from './docking.mjs'
const box={x:50,y:40,w:300,h:180}
assert.deepEqual(resizeBox(box,'nw',120,150,700),{x:118,y:120,w:232,h:100})
assert.deepEqual(resizeBox(box,'ne',500,-80,700),{x:50,y:0,w:650,h:220})
assert.deepEqual(resizeBox(box,'sw',-80,60,700),{x:0,y:40,w:350,h:240})
assert.deepEqual(resizeBox(box,'se',30,60,700),{x:50,y:40,w:330,h:240})
const snap=snapBox(box,[{...box,x:48,y:41},{...box,x:53,y:37}],720)
assert.deepEqual(snap.result,{...box,x:48,y:41})
assert.equal(snap.guides.length,2)
for(const width of [400,1024,1366,1920]){
 const panels=Array.from({length:24},(_,i)=>({...box,w:260+71*(i%6),h:100+45*(i%5),lock:i===4||i===11,y:i*65,mini:i%7===1}))
 const fixed=panels[4]
 assert.equal(reorder(panels,panels[2],fixed),false)
 assert.equal(reorder(panels,panels[0],panels[7]),true)
 assert.equal(ordered(panels).filter(q=>!q.lock)[6],panels[0])
 const positions=rackBounds(panels,width)
 assert.equal(positions.get(fixed).y,fixed.y)
 for(const [p,r] of positions)if(!p.lock){
  assert.ok(r.x+r.w<=width)
  for(const [q,t] of positions)if(p!==q)assert.ok(r.x+r.w<=t.x||r.y+r.h<=t.y||t.x+t.w<=r.x||t.y+t.h<=r.y)
 }
}
console.log('PASS edge geometry, nearest snap, rack insertion and locked obstacles')
