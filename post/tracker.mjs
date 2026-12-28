import {travelStep,stepAllowed,rules,travels} from './patch.mjs'
const lanes=[0,1,2,3],symbols=['·','●','▲','Ⅱ'],modes=['Rest','Hit','Accent','Double']
const abbreviations=['','ODD','EVEN','4','–4','1']
const numbers=Array.from({length:16},(_,j)=>j)
export const trackerHTML='<div class="smRow"><b id="smCursor">A · 01</b><i></i><button id="smCopyRow">Copy row</button><button id="smPasteRow" disabled>Paste</button><button id="smWipeRow">Clear row</button></div>'+
 '<div class="trackGrid"><div class="trackTitles"><b>№</b>'+lanes.map(i=>'<button data-source="'+(26+i)+'">Seq '+('ABCD'[i])+'</button>').join('')+'</div>'+
 numbers.map(j=>'<div><b>'+String(j+1).padStart(2,'0')+'</b>'+lanes.map(i=>'<button tabindex="-1" data-track="'+(4*j+i)+'"><span></span><small></small></button>').join('')+'</div>').join('')+'</div>'+
 '<small>Arrows move · 0 rest · 1 hit · 2 accent · 3 double · R cycles rule · Shift + click changes rule</small>'
export function trackerRows(seq,row,copy){
 if(!Number.isInteger(row)||row<0||row>15)throw Error('Invalid tracker row')
 return lanes.map(i=>{
  const v=structuredClone(seq[i])
  v.rules??=Array(16).fill(0)
  v.steps[row]=copy?.[i]?.hit??0
  v.rules[row]=copy?.[i]?.rule??0
  return {op:'seq',src:26+i,value:v}
 })
}
export function tracker($,patch,cmd,edit,say){
 const box=$('Box31'),cells=[...box.querySelectorAll('[data-track]')],titles=[...box.querySelectorAll('[data-source]')]
 let pos=0,copy=null
 function point(n,focus=true){
  cells[pos].tabIndex=-1;pos=(n+64)%64;cells[pos].tabIndex=0
  $('Cursor').textContent='ABCD'[pos%4]+' · '+String(1+(pos>>2)).padStart(2,'0')
  if(focus)cells[pos].focus()
 }
 function change(hit,rule,advance){
  if(patch.locked||patch.read().queued)return say(patch.locked?'Perform lock is on':'Wait for the queued patch')
  const j=pos>>2,i=pos%4
  edit(v=>{
   v.rules??=Array(16).fill(0)
   if(rule){
    if(!v.steps[j])v.steps[j]=1
    v.rules[j]=(v.rules[j]+1)%rules.length
   }else{
    v.steps[j]=hit??((v.steps[j]+1)%4)
    if(!v.steps[j])v.rules[j]=0
   }
  },i)
  if(advance)point(pos+4)
 }
 cells.forEach((cell,n)=>{
  cell.onfocus=()=>point(n,false)
  cell.onclick=e=>{point(n);change(null,e.shiftKey,false)}
  cell.onkeydown=e=>{
   if(e.ctrlKey||e.altKey||e.metaKey)return
   const offsets={ArrowUp:-4,ArrowDown:4,ArrowLeft:-1,ArrowRight:1,Home:-(n&60),End:60-(n&60)}
   if(Object.hasOwn(offsets,e.key))point(pos+offsets[e.key])
   else if(/^[0-3]$/.test(e.key))change(+e.key,false,true)
   else if(e.key==='Delete'||e.key==='Backspace')change(0,false,false)
   else if(e.key.toLowerCase()==='r')change(null,true,false)
   else return
   e.preventDefault();e.stopPropagation()
  }
 })
 point(0,false)
 $('CopyRow').onclick=()=>{
  copy=patch.active.seq.map(v=>({hit:v.steps[pos>>2],rule:v.rules?.[pos>>2]??0}))
  $('PasteRow').disabled=false;say('Copied four lanes · '+$('Cursor').textContent)
 }
 const apply=data=>cmd('batch',{operations:trackerRows(patch.active.seq,pos>>2,data),grid:0})
 $('PasteRow').onclick=()=>{if(copy)apply(copy)}
 $('WipeRow').onclick=()=>apply(null)
 let serial=-1,last=-2
 return (k,running)=>{
  if(serial===patch.serial&&last===(running?k:-1))return
  const dirty=serial!==patch.serial
  serial=patch.serial;last=running?k:-1
  lanes.forEach(i=>{
   const row=patch.active.seq[i],at=running?travelStep(row,k):-1
   const pass=running?Math.floor(k/row.length)%4:0
   if(dirty){
    titles[i].title=travels[row.travel??0]+' · '+row.length+' steps · '+row.chance+'% chance'
    titles[i].classList.toggle('trackMuted',patch.active.mute.includes(i+26))
   }
   numbers.forEach(j=>{
    const cell=cells[j*4+i],mode=row.steps[j],rule=row.rules?.[j]??0
    if(dirty){
     cell.dataset.hit=mode
     cell.firstElementChild.textContent=symbols[mode]
     cell.lastElementChild.textContent=mode?abbreviations[rule]:''
     cell.title='Seq '+'ABCD'[i]+' · '+(j+1)+' · '+modes[mode]+' · '+rules[rule]+(j>=row.length?' · outside length':'')
     cell.setAttribute('aria-label',cell.title)
     cell.classList.toggle('trackOutside',j>=row.length)
    }
    cell.classList.toggle('now',at===j)
    cell.classList.toggle('skip',running&&!stepAllowed(rule,pass))
   })
  })
 }
}
