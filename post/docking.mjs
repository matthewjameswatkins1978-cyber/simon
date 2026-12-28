// Views share geometry only. No engine references or copied controls.
export const shown=p=>!p.hide&&(!p.stack||p.front)
export const tabs=(view,p)=>view.filter(q=>q===p||p.stack&&q.stack===p.stack)
const bounds=({x,y,w,h})=>({x,y,w,h})
const geometry=p=>({...bounds(p),mini:p.mini,z:p.z})
export function checkTabs(view){
 for(const p of view){
  if(p.stack===undefined){
   if(p.front!==undefined||p.home!==undefined)throw Error('Orphan tab')
   continue
  }
  const list=tabs(view,p)
  if(p.group||p.hide||typeof p.front!=='boolean'||list.length<2||
   p.stack!==view.indexOf(list[0])+1||list.filter(q=>q.front).length!==1||
   list.some(q=>q.lock!==p.lock)||!p.home||
   !Object.values(bounds(p.home)).every(v=>Number.isFinite(v)&&Math.abs(v)<1e6))
   throw Error('Invalid tab stack')
 }
}
export function syncTabs(view,p){
 if(p.stack)for(const q of tabs(view,p))Object.assign(q,geometry(p))
}
export function selectTab(view,p){
 if(p.stack)for(const q of tabs(view,p))q.front=p===q
}
function clear(p){
 delete p.front;delete p.home;delete p.stack
}
export function detach(view,p){
 if(!p.stack)return
 const rest=tabs(view,p).filter(q=>q!==p)
 if(rest.length===1)clear(rest[0])
 else{
  for(const q of rest)q.stack=view.indexOf(rest[0])+1
  if(p.front)rest[0].front=true
 }
 Object.assign(p,p.home,{mini:false});clear(p)
}
export function attach(view,p,anchor){
 const list=[...tabs(view,anchor),p]
 const stack=Math.min(...list.map(q=>view.indexOf(q)))+1
 for(const q of list){
  q.home??=bounds(q)
  Object.assign(q,geometry(anchor),{stack,front:q===p,hide:false,mini:false})
 }
}
