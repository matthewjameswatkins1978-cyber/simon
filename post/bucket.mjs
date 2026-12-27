import {names,label} from './living.mjs'

// All edits go through the host port. No handles to live controls or audio.
export function bucket(doc,send,read){
 const $=id=>doc.getElementById(id)
 function button(parent,text,action){
   const b=doc.createElement('button');b.textContent=text;b.onclick=action
   parent.append(b);return b
 }
 let filter,shown=[]
 function rows(){
   if($('bucketPanel').hidden){shown=[];filter=null;return}
   const {assets}=read(),query=$('searchBucket').value.trim().toLowerCase(),kind=$('bucketKind').value
   const key=kind+'|'+query,items=[...assets.values()]
   if(filter===key&&items.length===shown.length&&items.every((x,i)=>shown[i]===x))return
   filter=key;shown=items
   const list=$('results')
   list.replaceChildren()
   for(const item of [...items,...names.map(id=>({id,name:label(id),kind:'art'}))]){
     const {id,name,kind:type}=item
     if(kind&&kind!==type)continue
     const detail=type==='video'?name+' · '+item.start+'s':type==='audio'?name+' · '+item.duration.toFixed(1)+'s':name
     if(!(detail+' '+type+' '+(type==='art'?id:'')).toLowerCase().includes(query))continue
     const row=doc.createElement('div')
     if(item.frames||item.buffer){
       const c=doc.createElement('canvas');c.width=96;c.height=54
       const ctx=c.getContext('2d')
       if(item.frames)ctx.drawImage(item.frames[0],0,0,96,54)
       else{
         const data=item.buffer.getChannelData(0)
         ctx.fillStyle='#95f4cb'
         for(let i=0;i<96;i++){
           let peak=0
           for(let j=0;j<32;j++)peak=Math.max(peak,Math.abs(data[Math.floor((i+j/32)*data.length/96)]))
           ctx.fillRect(i,27-peak*26,1,1+peak*52)
         }
       }
       row.append(c)
     }
     const title=doc.createElement('strong');title.textContent=title.title=detail;row.append(title)
     if(type==='art'){
       for(const key of ['from','to'])button(row,key==='from'?'From':'To',()=>send('art',{...read().fx,enabled:true,[key]:id}))
     }else if(type==='audio')button(row,'Select loop',()=>send('selectLoop',id))
     else{
       for(const side of ['a','b'])button(row,side.toUpperCase(),()=>send('channel',{side,id}))
       if(type==='still')button(row,'Overlay',()=>send('layer',id))
     }
     list.append(row)
   }
   if(!list.childElementCount)list.textContent='No matches'
 }
 $('slots').replaceChildren()
 const pads=Array.from({length:4},(_,i)=>button($('slots'),String(i+1),()=>{
   const action=$('slotMode').value+'Look'
   $('slotMode').value='recall'
   send(action,i+1)
 }))
 function refreshSlots(){
   const {slots,sourceName}=read()
   pads.forEach((b,i)=>{
     const item=slots[i]
     b.classList.toggle('active',!!item)
     const name=item?sourceName(item.look,item.mix>=.5?'b':'a'):'Empty'
     b.title='Look '+(i+1)+' · '+name;b.setAttribute('aria-label',b.title)
   })
 }
 $('searchBucket').oninput=rows;$('bucketKind').onchange=rows
 refreshSlots()
 return {rows,refreshSlots}
}
