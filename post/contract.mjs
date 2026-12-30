import {favourites} from './favourites.mjs'
import {validColour,original,triggers,automation} from './colour.mjs'
import {validMixer,channels,types,divisions as fxDivisions} from './returns.mjs'
import {resonanceSpec} from './resonance-data.mjs'
import {patchSpec} from './patch.mjs'
import {performanceChecks,performanceSpec} from './score.mjs'
import {grooveSpec,validEdit} from './groove.mjs'
import {validClip,modes,divisions,speeds} from './film.mjs'
import {validOptical,opticalPresets,opticalModes,opticalDefault} from './optical.mjs'
import {names,validFX,cycles} from './living.mjs'
import {templates} from './studio-file.mjs'
const commands=Object.freeze({...Object.fromEntries(Object.keys(automation).map(k=>[k,'normalized'])),colour:'colour',mixer:'mixer',studioSet:'studioSet',resonator:'resonator',panel:"panel",patch:"patch",
 scoreCue:'cue',gestureShape:'shape',gesturePlay:'gesture',scoreLoop:'boolean',scoreHarvest:'gesture',scoreSection:'section',scorePlay:'none',performanceStop:'none',tapeLaunch:'tapeNumber',tapeLevel:'normalized',
 grooveHit:'hit',grooveLiveEdit:'padEdit',grooveEdit:'padEdit',grooveBank:'bank',groovePreset:'pattern',grooveUndo:'none',grooveCopy:'none',grooveMute:'laneMute',grooveNow:'none',grooveTake:'none',sceneTake:'none',
 fadeBeats:'duration',beatPush:'normalized',stageInk:'inkPatch',channel:'route',editSide:'side',artTarget:'side',filmTarget:'side',clip:'clip',quantize:'grid',hand:'delta',punch:'hold',storeLook:'slot',recallLook:'slot',clearLook:'slot',selectLoop:'asset',visualiser:'boolean',music:'track',useLoop:'none',follow:'boolean',vizFrom:'recipe',vizTo:'recipe',vizPalette:'ink',vizMorph:'normalized',vizMotion:'normalized',response:'normalized',
 optical:'optical',art:'effect',liveMorph:'normalized',liveCycle:'cycle',liveMotion:'normalized',freeze:'boolean',cut:'none',save:'none',open:'files',import:'localFile',deck:'asset',layer:'asset',opacity:'normalized',sound:'asset',remove:'asset',
 start:'none',stop:'none',mix:'normalized',preview:'normalized',arm:'none',updateCue:'none',cancel:'none',
 reverse:'boolean',seek:'frame',retrigger:'none',mute:'boolean',blackout:'boolean',output:'none'
})
const valid={optical:validOptical,colour:validColour,mixer:validMixer,studioSet:v=>Number.isInteger(v)&&v>=-1&&v<templates.length,resonator:v=>!!v&&['note','control','set','panic'].includes(v.op),panel:v=>!!v&&typeof v.op==='string',patch:v=>!!v&&typeof v.op==="string",...performanceChecks,
 hit:v=>!!v&&Number.isInteger(v.row)&&v.row>=0&&v.row<11&&Number.isInteger(v.note)&&v.note>=-12&&v.note<=24&&typeof v.write==='boolean'&&typeof v.accent==='boolean',
 padEdit:validEdit,bank:v=>Number.isInteger(v)&&v>=0&&v<8,pattern:v=>Number.isInteger(v)&&v>=0&&v<grooveSpec.presets.length,
 laneMute:v=>v&&Number.isInteger(v.row)&&v.row>=0&&v.row<11&&typeof v.on==='boolean',
 inkPatch:v=>!!v&&['a','b'].includes(v.side)&&validFX(v.fx),side:v=>v==='a'||v==='b',route:v=>v&&['a','b'].includes(v.side)&&typeof v.id==='string'&&v.id.length<=96,
 duration:v=>[0,1,2,4,8,16,32].includes(v),clip:validClip,grid:v=>[1,4,8,16].includes(v),hold:v=>['off','roll','punch'].includes(v),
 delta:v=>!!v&&['mix','motion','morph','both'].includes(v.target)&&Number.isFinite(v.delta)&&Math.abs(v.delta)<=1,
 slot:v=>Number.isInteger(v)&&v>=1&&v<=4,recipe:v=>names.includes(v),ink:v=>v==='paper'||v==='night',effect:validFX,cycle:v=>cycles.includes(v),
 asset:v=>typeof v==='string'&&v.length<=96,
 track:v=>Object.prototype.toString.call(v)==='[object File]',
 files:v=>Array.isArray(v)&&v.length>0&&v.length<=10&&v.every(x=>Object.prototype.toString.call(x)==='[object File]'),
 localFile:v=>Object.prototype.toString.call(v?.file)==='[object File]',
 none:v=>v===undefined,
 normalized:v=>Number.isFinite(v)&&v>=0&&v<=1,
 boolean:v=>typeof v==='boolean',
 frame:v=>Number.isInteger(v)&&v>=0&&v<96
}
export function validCommand(action,value){
 return Object.hasOwn(commands,action)&&valid[commands[action]](value)
}
// Ports are issued locally by the host. The request cannot declare its own grant.
export function port(actions,state,allowed=[],report){
 const permits=new Set(allowed)
 const snapshot=()=>structuredClone(state())
 return Object.freeze({
   discover:()=>({version:1,commands:{...commands},allowed:[...permits],studioSet:{templates,undo:-1,requires:"stopped"},colour:{defaults:original(),triggers:[...triggers],fields:"partial update, rate 0..3 for quarter to double Ink speed, hue a/b 0..359, hold 0..100 half-beat fraction, tail 10..400 hundredths of beat, mode accent 0 duck 1, other levels 0..100"},mixer:structuredClone({channels,types,divisions:fxDivisions,fields:"channel 0..7, slot 0..2, key volume/pan/send/level/amount/master 0..100, mute/solo/bypass boolean, type/division index, flavour 0..2, glue/drive/hpf/blend 0..100, dry boolean, value"}),resonator:structuredClone(resonanceSpec),panel:{controls:[...favourites.keys()],operations:['open','close','space','move','resize','hide','show','collapse','lock','unlock','group','stack','tab','split','focus','order','layout','pin','unpin','pinOrder'],fields:'op, pin or unpin id 30 with control from controls, pinOrder also uses with for target control, layout mode 0 snap 1 free 2 rack, focus toggles editor id, order moves id to unlocked rack position with, stack adds id to panel with (integer), tab selects id, split frees id, group 0 ungroup or 1..4, id from studio.panels, space 0..20 from studio.spaces, x,y or w,h in pixels'},patch:structuredClone(patchSpec),outcomes:['applied','queued','refused'],
     input:{version:1,action:'command name',expectedRevision:'integer',value:'per command'},
     performance:structuredClone(performanceSpec),groove:structuredClone(grooveSpec),transition:{fadeBeats:[0,1,2,4,8,16,32],beatPush:[0,1]},optical:{presets:opticalPresets,modes:opticalModes,defaults:opticalDefault,scope:'private look; cue promotion only'},film:{modes:[...modes],divisions:[...divisions],speeds:[...speeds],gridBeats:[1,4,8,16]},hand:{targets:['mix','motion','morph','both'],delta:[-1,1],hold:['off','roll','punch']},channels:{a:['video','still','ink','field'],b:['video','still','ink','field']},lookSlots:[1,2,3,4],motionPeriods:[2,4,8,16,32],variation:[0,99],recipes:[...names],cycles:[...cycles],sensitivity:{min:0,max:1,default:.8},palettes:['night','paper','source'],parameters:[{id:'post.graphics.morph',min:0,max:1,unit:'normalized'},{id:'post.graphics.motion',min:0,max:1,unit:'normalized'},{id:'post.video.mix',min:0,max:1,unit:'normalized'}],
     resources:{maxTrackMiB:512,maxFileMiB:64,maxVideos:2,maxImages:6,maxWavs:3,clipSeconds:4},frames:[0,95],clock:'Baby Connect SharedClock',audio:'web-audio',media:'H264 + PCM16',devices:[],maxPending:1}),
   state:snapshot,
   async send(request){
     const {action,value,expectedRevision,version}=request??{}
     const record=r=>{report?.(action,r);return r}
     const reject=detail=>record({version:1,result:'refused',detail,revision:state().rev})
     if(version!==1||typeof action!=='string'||!Object.hasOwn(commands,action))return reject('Unknown command or version')
     if(!permits.has(action))return reject('No grant for '+action)
     if(!validCommand(action,value))return reject('Expected '+commands[action])
     const safety=action==='performanceStop'||(action==='punch'&&value==='off')||action==='stop'||action==='cancel'||((action==='blackout'||action==='mute')&&value)
     if(!safety&&expectedRevision!==state().rev)return reject('Refresh state before retrying')
     try{
       const r=await actions[action](value)
       if(r?.result)return record(structuredClone(r))
       return {version:1,action,result:'applied',revision:state().rev}
     }catch(e){return reject(e.message)}
   }
 })
}
export const humanCommands=Object.freeze(Object.keys(commands))

