import {soundValid} from './instruments.mjs'
import {initial,validResonance} from './resonance-data.mjs'
import {pattern,validEdit,sources} from './groove.mjs'
import {fresh,change,validate} from './patch.mjs'
import {performanceDesk,validate as scoreCheck} from './score.mjs'
export const templates=[
 ['Audiovisual','Transit with drum-driven picture and bass'],
 ['Groovebox','Broken beat and a dry picture'],
 ['Ambient','Slow moving filters, pad and soft bells'],
 ['Tape Studio','Half-light groove ready to capture on the Desk'],
 ['VJ','Backing loop with audio-driven colour and movement'],
 ['Live Keys','Play piano and Film A from the keyboard'],
 ['Laboratory','Orbit, independent pitch, FM and image feedback'],
 ['Empty','Silent patterns and no modulation, with Solar tide on screen'],
 ['Seven / Sixteen','Seq A drives kick, half-time bass, accent zoom and every fourth hit on Film A']
]
export function factory(id,look){
 if(!Number.isInteger(id)||!templates[id])throw Error('Unknown studio')
 const bank=[1,2,4,4,0,0,3,0,1][id]
 const banks=Array.from({length:8},(_,i)=>pattern(id===7||i>=5?0:i))
 const p=banks[bank],resonator=initial()
 let active=fresh()
 const route=(src,dest,amount)=>{active=change(active,{op:'replace',src,dest,amount})}
 for(const b of banks)b.backing=0
 if(id===0||id===3){
  for(let i=0;i<4;i++)p.rows[i+4].route=['Kick','Snare','Hat','Bass'][i]
  p.rows[7].level=18
 }
 if(id===1||id===7)for(let dest=4;dest<8;dest++)active=change(active,{op:'off',dest})
 if(id===2){
  for(let i=0;i<4;i++)p.rows[i].level=0
  for(const row of p.extra)row.level=0
  active.wave=16;active.orbit={hits:3,length:16,rotate:0}
  Object.assign(active.synth[0],{src:8,voice:1,gate:12,mode:1,octave:0,level:28})
  Object.assign(active.synth[1],{src:8,voice:5,gate:5,mode:2,level:23})
  route(14,4,44);route(14,5,65);route(24,6,35)
 }
 if(id===4){p.backing=76;route(10,4,80);route(11,5,70);route(12,6,45);route(13,7,40)}
 if(id===5){Object.assign(resonator,{enabled:true,src:-1,patch:'acoustic_piano'});active.film=30;route(30,5,82)}
 if(id===6){
  Object.assign(resonator,{enabled:true,src:8,patch:'fm_synth',level:38})
  active.pitch=7;route(8,4,52);route(25,8,80);route(35,5,60)
 }
 if(id===8){
  p.swing=p.transpose=0
  Object.assign(active.seq[0],{steps:[2,0,1,0,1,0,0,1,2,0,1,0,1,0,0,1]})
  p.rows[3].notes.splice(0,7,0,3,7,10,5,12,7)
  p.rows[3].slides.fill(false)
  active.pitch=7
  route(26,0,100)
  active=change(active,{op:'replace',src:26,dest:3,every:2,amount:100})
  active=change(active,{op:'replace',src:26,dest:4,accent:true,amount:100})
  active=change(active,{op:'film',value:26,every:4})
 }
 const studio={format:'POST-STUDIO-1',banks,bank,liveBank:bank,live:structuredClone(p),mutes:Array(8).fill(false),
   samples:[],resonator,active,scenes:[null,null,null,null],performance:performanceDesk({}).exportData()}
 return {version:1,kind:'post.session',studio,live:structuredClone(look),work:structuredClone(look),
   mix:id===5||id===8?0:.25,previewMix:1,sound:'pulse',direction:1,directionB:1,refs:[],slots:[]}
}
const check=v=>{if(!v)throw Error('Invalid studio data · set retained')}
const vector=(a,n,test)=>Array.isArray(a)&&a.length===n&&a.every(test)
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b
function encode({name,pcm}){
 const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength),chunks=[]
 for(let i=0;i<bytes.length;i+=24576)chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
 return {name:String(name).slice(0,512),pcm:chunks.join('')}
}
function decode(s){
 check(typeof s?.name==='string'&&s.name.length<=512&&typeof s.pcm==='string'&&s.pcm.length<=3072000)
 const raw=atob(s.pcm)
 check(raw.length>=4&&raw.length%4===0)
 const bytes=new Uint8Array(raw.length)
 for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i)
 const pcm=new Float32Array(bytes.buffer)
 check(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<=32))
 return {name:s.name,pcm}
}
function validatePattern(p,count){
 check(vector(p?.kit,4,id=>soundValid(id,count)))
 check(vector(p.extra,3,r=>r&&soundValid(r.sound,count)&&typeof r.muted==='boolean'&&int(r.length,1,16)&&int(r.chance,0,100)&&int(r.level,0,100)&&vector(r.steps,16,n=>int(n,0,3))))
 check(p&&int(p.swing,0,45)&&int(p.transpose,-12,12)&&int(p.backing,0,100))
 check(vector(p.rows,8,r=>r&&int(r.length,1,16)&&int(r.level,0,100)&&int(r.chance,0,100)&&sources.includes(r.route)&&
  validEdit({row:4,key:'release',value:r.release})&&vector(r.steps,16,n=>int(n,0,3))&&
  vector(r.notes,16,n=>int(n,-12,24))&&vector(r.slides,16,n=>typeof n==='boolean')))
 const k=p.keys
 check(k&&int(k.voice,0,6)&&int(k.level,0,100)&&int(k.sample?.id,k.voice===6?1:0,count))
 check(validEdit({row:3,key:'sample',value:{...k.sample,id:1}}))
 check(vector(k.steps,16,value=>validEdit({row:3,key:'chord',step:1,value})))
}
import {validColour} from './colour.mjs'
import {validMix} from './returns.mjs'
export function saveStudio(g,patch,performance,resonator,returns,grade){
 const {active,scenes}=patch.read()
 return {format:'POST-STUDIO-1',colour:grade?.read(),mixer:returns?.read(),resonator:resonator?.read().cfg,...g.exportBanks(),samples:g.soundshelf.map(encode),active,scenes,performance:performance.exportData()}
}
export function prepareStudio(s){
 if(s===undefined)return null
 check(s?.format==='POST-STUDIO-1'&&int(s.bank,0,7)&&int(s.liveBank,0,7)&&vector(s.mutes,8,m=>typeof m==='boolean'))
 check(Array.isArray(s.samples)&&s.samples.length<=16&&vector(s.banks,8,Boolean))
 for(const p of [...s.banks,s.live])validatePattern(p,s.samples.length)
 validate(s.active)
 if(s.colour!==undefined)check(validColour(s.colour))
 if(s.mixer!==undefined)check(validMix(s.mixer))
 if(s.resonator!==undefined)check(validResonance(s.resonator)&&s.resonator.sample<=s.samples.length)
 check(vector(s.scenes,4,v=>v===null||validate(v)))
 scoreCheck(s.performance)
 return {...s,samples:s.samples.map(decode)}
}
