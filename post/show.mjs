import {prepareStudio} from './studio-file.mjs'
import {clipFor} from './film.mjs'
import {initialFX,restoreFX} from './living.mjs'
import {decodeLocal} from './materials.mjs'
import {restoreOptical} from './optical.mjs'
const requireValue=(ok,msg)=>{if(!ok)throw Error(msg)}
function normalized(v){
 requireValue(Number.isFinite(v)&&v>=0&&v<=1,'Invalid mix or opacity')
 return v
}
function cleanLook(raw,assets){
 requireValue(assets.get(raw?.a)?.frames,'A needs a prepared picture')
 requireValue(raw.overlay===''||assets.get(raw.overlay)?.kind==='still','Overlay image is missing')
 const b=raw.b===undefined?'tide':raw.b
 const inkA=raw.inkA===undefined?false:raw.inkA,inkB=raw.inkB===undefined?true:raw.inkB
 requireValue(assets.get(b)?.frames&&typeof inkA==='boolean'&&typeof inkB==='boolean','Invalid deck source')
 return {b,inkA,inkB,optical:restoreOptical(raw.optical),fxA:restoreFX(raw.fxA===undefined?initialFX:raw.fxA),clipB:clipFor(raw.clipB,assets.get(b).frames.length),clip:clipFor(raw.clip,assets.get(raw.a).frames.length),fx:restoreFX(raw.fx),a:raw.a,overlay:raw.overlay,opacity:normalized(raw.opacity)}
}
export function snapshot(live,work,mix,previewMix,sound,direction,assets,slots=[],directionB=1){
 const ids=new Set([live.a,live.b,live.overlay,work.a,work.b,work.overlay,sound])
 for(const item of slots)if(item){ids.add(item.look.a);ids.add(item.look.b);ids.add(item.look.overlay)}
 const refs=[]
 for(const id of ids){
   const x=assets.get(id)
   if(!x||x.builtin)continue
   refs.push({id,hash:x.hash,name:x.name,start:x.start})
 }
 return {version:1,kind:'post.session',live:{...live},work:{...work},mix,previewMix,sound,direction,directionB,refs,slots}
}
export function download(show){
 const url=URL.createObjectURL(new Blob([JSON.stringify(show)],{type:'application/json'}))
 const a=document.createElement('a')
 a.href=url;a.download='POST-show.json';a.click()
 setTimeout(()=>URL.revokeObjectURL(url),5000)
}
export async function stageShow(files,assets,audio,progress){
 const manifest=files.filter(f=>/\.json$/i.test(f.name))
 requireValue(manifest.length===1&&manifest[0].size<=96*1024*1024&&files.length<=10,'Select one show JSON and up to nine originals')
 const show=JSON.parse(await manifest[0].text())
 requireValue(show?.version===1&&show.kind==='post.session'&&Array.isArray(show.refs)&&show.refs.length<=9,'Unsupported show')
 requireValue(show.direction===1||show.direction===-1,'Invalid playback direction')
 const studio=prepareStudio(show.studio)
 const prepared=new Map(assets)
 const release=()=>{for(const [id,x] of prepared)if(!assets.has(id))x.frames?.forEach(f=>f.close())}
 try{
   const hashes=new Map()
   for(const file of files){
     if(file===manifest[0])continue
     requireValue(file.size<=64*1024*1024,'Original too large')
     const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
     hashes.set(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''),file)
   }
   for(const ref of show.refs){
     requireValue(typeof ref.id==='string'&&ref.id.length<=96&&typeof ref.name==='string'&&ref.name.length<=120,'Invalid material reference')
     if(prepared.has(ref.id))continue
     const file=hashes.get(ref.hash)
     requireValue(file,'Select the JSON together with the original '+ref.name)
     const x=await decodeLocal(file,ref.start,audio,prepared,progress)
     prepared.set(x.id,x)
     requireValue(x.id===ref.id,'Original or clip position changed')
   }
   requireValue(prepared.get(show.sound)?.buffer,'Missing audio loop')
   const saved=show.slots===undefined?[]:show.slots
   requireValue(Array.isArray(saved)&&saved.length<=4,'Invalid look slots')
   requireValue(show.directionB===undefined||[1,-1].includes(show.directionB),'Invalid B playback direction')
   const slots=Array.from({length:4},(_,i)=>saved[i]==null?null:{look:cleanLook(saved[i].look,prepared),mix:normalized(saved[i].mix)})
   return {studio,prepared,release,slots,live:cleanLook(show.live,prepared),work:cleanLook(show.work,prepared),
     sound:show.sound,directionB:show.directionB??1,direction:show.direction,mix:normalized(show.mix),previewMix:normalized(show.previewMix)}
 }catch(e){release();throw e}
}

