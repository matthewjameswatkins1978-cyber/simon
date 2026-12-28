// Views share geometry only. No engine references or copied controls.
export const shown=p=>!p.hide&&(!p.stack||p.front)
export const tabs=(view,p)=>view.filter(q=>q===p||p.stack&&q.stack===p.stack)
const bounds=({x,y,w,h})=>({x,y,w,h})
const geometry=p=>({...bounds(p),mini:p.mini,z:p.z,order:p.order})
export function checkTabs(view){
 for(const p of view){
  if(p.order!==undefined&&(!Number.isInteger(p.order)||p.order<0||p.order>=view.length))throw Error('Invalid rack order')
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

const limit=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
export function panelBounds(p,width){
 const w=limit(p.w,232,width-16)
 return {x:limit(p.x,0,width-w),y:Math.max(0,p.y),w,h:p.mini?34:limit(p.h,100,1800)}
}
export function resizeBox(old,edge,dx,dy,width){
 let {x,y,w,h}=old
 if(edge.includes('w')){
  const right=x+w
  x=limit(x+dx,0,right-232);w=right-x
 }else if(edge.includes('e'))w=limit(w+dx,232,width-x)
 if(edge.includes('n')){
  const bottom=y+h
  y=limit(y+dy,Math.max(0,bottom-1800),bottom-100);h=bottom-y
 }else if(edge.includes('s'))h=limit(h+dy,100,1800)
 return {x,y,w,h}
}
export function snapBox(box,others,width){
 const result={...box},guides=[]
 for(const [axis,size] of [['x','w'],['y','h']]){
  let best=9,mark
  for(const target of others){
   const start=target[axis],end=start+target[size]
   for(const [value,guide] of [[start,start],[end-box[size],end],[end+10,end],[start-box[size]-10,start]]){
    if(value<0||axis==='x'&&value+box.w>width)continue
    const distance=Math.abs(value-box[axis])
    if(distance<best){best=distance;result[axis]=value;mark=guide}
   }
  }
  if(mark!==undefined)guides.push({axis,mark})
 }
 return {result,guides}
}
export function ordered(view){
 return view.filter(shown).sort((a,b)=>(a.order??view.indexOf(a))-(b.order??view.indexOf(b)))
}
export function reorder(view,from,to){
 const list=ordered(view).filter(q=>!q.lock)
 if(!list.includes(from)||!list.includes(to)||from===to)return false
 const at=list.indexOf(to)
 list.splice(list.indexOf(from),1);list.splice(at,0,from)
 list.forEach((q,i)=>{for(const t of tabs(view,q))t.order=i})
 return true
}
// Fill shelves in reading order, skipping fixed rectangles without moving them.
export function rackBounds(view,width){
 const result=new Map(),fixed=[]
 for(const q of view)if(shown(q)&&q.lock){
  const rect=panelBounds(q,width)
  result.set(q,rect);fixed.push(rect)
 }
 let x=8,y=8,bottom=8
 for(const q of ordered(view)){
  if(q.lock)continue
  const {w,h}=panelBounds(q,width)
  for(;;){
   if(x>8&&x+w>width-8){x=8;y=bottom}
   const hit=fixed.find(b=>x<b.x+b.w+8&&x+w+8>b.x&&y<b.y+b.h+8&&y+h+8>b.y)
   if(!hit)break
   const right=hit.x+hit.w+8
   if(right+w<=width-8)x=right
   else{y=Math.max(bottom,hit.y+hit.h+8);x=8}
  }
  result.set(q,{x,y,w,h})
  x+=w+8;bottom=Math.max(bottom,y+h+8)
 }
 return result
}
