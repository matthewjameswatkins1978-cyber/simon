import {validResonance} from './resonance-data.mjs'
import {validEdit,sources} from './groove.mjs'
import {validate} from './patch.mjs'
import {validate as scoreCheck} from './score.mjs'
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
 check(vector(p?.kit,4,id=>int(id,0,count+3)))
 check(p&&int(p.swing,0,45)&&int(p.transpose,-12,12)&&int(p.backing,0,100))
 check(vector(p.rows,8,r=>r&&int(r.length,1,16)&&int(r.level,0,100)&&int(r.chance,0,100)&&sources.includes(r.route)&&
  validEdit({row:4,key:'release',value:r.release})&&vector(r.steps,16,n=>int(n,0,3))&&
  vector(r.notes,16,n=>int(n,-12,24))&&vector(r.slides,16,n=>typeof n==='boolean')))
 const k=p.keys
 check(k&&int(k.voice,0,6)&&int(k.level,0,100)&&int(k.sample?.id,k.voice===6?1:0,count))
 check(validEdit({row:3,key:'sample',value:{...k.sample,id:1}}))
 check(vector(k.steps,16,value=>validEdit({row:3,key:'chord',step:1,value})))
}
export function saveStudio(g,patch,performance,resonator){
 const {active,scenes}=patch.read()
 return {format:'POST-STUDIO-1',resonator:resonator?.read().cfg,...g.exportBanks(),samples:g.soundshelf.map(encode),active,scenes,performance:performance.exportData()}
}
export function prepareStudio(s){
 if(s===undefined)return null
 check(s?.format==='POST-STUDIO-1'&&int(s.bank,0,7)&&int(s.liveBank,0,7)&&vector(s.mutes,8,m=>typeof m==='boolean'))
 check(Array.isArray(s.samples)&&s.samples.length<=16&&vector(s.banks,8,Boolean))
 for(const p of [...s.banks,s.live])validatePattern(p,s.samples.length)
 validate(s.active)
 if(s.resonator!==undefined)check(validResonance(s.resonator)&&s.resonator.sample<=s.samples.length)
 check(vector(s.scenes,4,v=>v===null||validate(v)))
 scoreCheck(s.performance)
 return {...s,samples:s.samples.map(decode)}
}
