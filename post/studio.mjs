import {tracker,trackerHTML} from './tracker.mjs'
import {favourites,performanceBoard,boardHTML,validPins} from './favourites.mjs'
import {panelBounds,resizeBox,snapBox,ordered,reorder,rackBounds,shown,tabs,selectTab,attach,detach,syncTabs,checkTabs} from './docking.mjs'
import {colourHTML,impactHTML,colourUI} from './colour.mjs'
import {wiringHTML,connectionView} from './connections.mjs'
import {rackHTML,rackUI,glueHTML} from './rack.mjs'
import {drumsHTML,bassHTML,instrumentUI,percussion} from './instruments.mjs'
import {galleryHTML,cueHTML,effectsHTML,pictures} from './pictures.mjs'
import {templates} from './studio-file.mjs'
import {resonatorPanel} from './resonance-ui.mjs'
import {travels,rules,travelStep,stepAllowed,percussive,cycle,trigger,blankLane,inputs,outputs,trace,sequence,validate} from './patch.mjs'
import {voices,cursor} from './groove.mjs'
const names=['Program','Patterns','Link inspector','Pattern levels','Pitch & voice','Routing matrix','Orbit','Scenes','Free sequencers','Film instrument','Synth layers','Sound sources','Resonator','Performance macros','Image analysis','Expression','Studio library','The Score','Picture browser','Live effects','Private preview','Tape deck','Drum machine · Six','Sampler','Mono bass','Connections','Mixer · Three shared FX returns','Master compressor','Colour · Master wash','Beat · Sound and picture','Performance controls','Tracker']
const spaces=['Perform','Patch','Sound','Compose','Resonator','Macros','Vision','Rhythm','Expression','Library','Score','Pictures','Tape','Drums','Sampler','Bass','Band','Connections','Mixer / FX','Colour + Beat','Tracker']
const opts=(items,sel=0)=>items.map((s,i)=>'<option value="'+i+'" '+(i===sel?'selected':'')+'>'+s+'</option>').join('')
const numbered=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const btn=(id,text)=>'<button id="sm'+id+'">'+text+'</button>'
const choices=(id,list)=>'<select id="sm'+id+'" aria-label="'+id+'">'+opts(list)+'</select>'
const row=(...a)=>'<div class="smRow">'+a.join('')+'</div>'
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
export function studioView(doc,send,g,patch,resonator,personal,perform,graphics){
 const win=doc.defaultView,$=id=>doc.getElementById('sm'+id),by=id=>doc.getElementById(id)
 const root=doc.createElement('div')
 root.id='smRoot';root.hidden=true
 doc.body.append(root)
 const bodies=[
 '<canvas width="640" height="360" id="smScreen"></canvas>'+row('A','<input type="range" min="0" max="100" id="smCross" aria-label="Program mix">','B',btn('Output','Projector ↗')),
 row(choices('Bank','ABCDEFGH'.split('')),btn('Take','Apply bank'),choices('Hit',['Hit','Accent','Double']),'<i></i>',btn('UndoBeat','Undo step'))+
 '<div id="smSteps">'+numbered(8,i=>'<div><button data-source="'+i+'">'+inputs[i]+'</button>'+numbered(16,j=>'<button data-i="'+i+'" data-j="'+j+'" aria-label="'+inputs[i]+' step '+(j+1)+'"></button>')+'</div>')+'</div>'+
 row('<b id="smLane"></b>','Length','<input id="smLength" type="number" min="1" max="16">','Chance','<input id="smChance" type="number" min="0" max="100">',btn('SeqMute','Mute lane'),btn('Left','←'),btn('Right','→')),
 row(choices('Source',inputs),'→',choices('Dest',outputs),btn('Link','LINK'))+
 row('Depth','<input id="smAmount" type="range" min="-100" max="100" value="100">','<b id="smPct">100%</b>')+
 row(btn('Follow','Trace'),choices('Every',['All hits','Every 2','Every 4','Every 8']),'<label><input type="checkbox" id="smAccent"> Accents</label>')+
 row(btn('Replace','Replace'),btn('Add','Add'),btn('Edit','Update'),btn('Off','Off'),btn('Normal','Restore'),btn('Try','Hold'))+
 '<div id="smMap">'+row('From','<input type="number" min="-100" max="100" value="0" id="smStartAt">',choices('Curve',['Linear','Ease in','Ease out']))+'</div>'+'<div id="smTrace"></div><canvas width="480" height="54" id="smFlow" aria-label="Live source and destination"></canvas>',
 numbered(4,i=>row('<button data-dest="'+i+'">'+outputs[i]+'</button>','<input aria-label="'+outputs[i]+' level" type="range" id="smVol'+i+'">',btn('Mute'+i,'M')))+
 row('Keys','<input aria-label="Keys level" type="range" id="smKeys">')+row('Track','<input aria-label="Backing level" type="range" id="smBack">'),
 row(choices('Voice',voices),btn('OpenNotes','Notes / MIDI ↗'),'Pitch loop',choices('Pitch',['Auto',...Array.from({length:16},(_,i)=>i+1)]))+
 '<div id="smNotes">'+numbered(16,i=>'<input type="range" aria-label="Bass pitch '+(i+1)+'" min="-12" max="24" id="smNote'+i+'">')+'</div>'+
 row('Bass · semitones','<b id="smPitchVal"></b>','<i></i>',btn('Scale','Minor run'),btn('Chords','Add chords')),
 '<div id="smGrid"><div><b>FROM ↓</b>'+outputs.map((s,i)=>'<button data-dest="'+i+'">'+s+'</button>').join('')+'</div>'+
 inputs.map((s,i)=>'<div><button data-source="'+i+'">'+s+'</button>'+numbered(outputs.length,d=>'<button title="'+s+' → '+outputs[d]+'" data-cell="'+i+','+d+'" '+(!trigger(i)&&percussive(d)?'disabled':'')+'></button>')+'</div>').join('')+'</div>',
 row('Steps','<input type="number" min="1" max="16" id="smOrbitLen">','Hits','<input type="number" min="0" max="16" id="smHits">','Turn','<input type="number" min="0" max="15" id="smTurn">')+
 row('<b id="smEuclid"></b>',btn('OrbitLink','LINK'))+
 row('Wave · beats',choices('Wave',[1,2,4,8,16,32]),btn('WaveLink','LINK')),
 row(btn('Store','Store'),...['I','II','III','IV'].map((s,i)=>btn('Slot'+i,s)))+
 row('Picture + filters',choices('Fade',['Cut','1 beat','4 beats','8 beats','16 beats']))+
 row(btn('Save','Save patch'),btn('Load','Open patch'),btn('Reset','Factory links'),'<input type="file" hidden id="smFile" accept=".json">')+
 '<div id="smHelp">Select a source and destination. Replace suspends the normal. Unplug restores it. Add layers another signal.</div>',
 row(choices('FreeID',['Seq A','Seq B','Seq C','Seq D']),choices('FreeHit',['Hit','Accent','Double']),btn('TrackView','Tracker')+btn('FreeLink','LINK'),btn('FreeClear','Clear'),btn('FreeCopy','Copy next'))+
 '<div id="smFree">'+numbered(4,i=>'<div><button data-source="'+(26+i)+'">'+inputs[26+i]+'</button>'+numbered(16,j=>'<button data-free="'+i+','+j+'" aria-label="Sequence '+(i+1)+' step '+(j+1)+'"></button>')+'</div>')+'</div>'+
 row('Length','<input type="number" id="smFreeLen" min="1" max="16">','Chance','<input type="number" id="smFreeChance" min="0" max="100">','Level','<input type="number" id="smFreeLevel" min="0" max="100">',btn('FreeMute','Mute'),btn('FreeRot','Rotate →'))+
 row('Direction',choices('Travel',travels),'Paint hits',choices('Rule',rules),'<i></i>','<b id="smPass"></b>'),
 row('Film A',choices('Film',['Transport',...inputs.filter((_,i)=>trigger(i)||i===9||i===30)]),choices('FilmEvery',['Every hit','Every 2nd','Every 4th','Every 8th']))+
 row(btn('MIDI','MIDI'),'<select id="smDevice" aria-label="MIDI input"></select>')+
 '<div id="smFilmKeys">'+numbered(16,i=>'<span>'+(i+1)+'</span>')+'</div><div id="smFilmNote">Keys live or Chords · C4 starts slice 1. Velocity sets intensity. Mix toward A.</div>',
 numbered(2,i=>row('<b>'+['I','II'][i]+'</b>',choices('Rhythm'+i,['Off',...inputs.filter((_,k)=>trigger(k)||k===9)]),choices('Tone'+i,voices.slice(0,6)),choices('PitchMode'+i,['Pitch lane','Hold chord','Arpeggio']))+row('Oct','<input type="number" min="-2" max="2" id="smOct'+i+'">','Gate','<input type="number" min="1" max="16" id="smGate'+i+'">','Level','<input type="range" aria-label="Synth '+i+' volume" id="smLayer'+i+'">')),
 numbered(4,i=>row('<button data-dest="'+i+'">'+outputs[i]+'</button>',choices('Kit'+i,outputs.slice(0,4)),btn('Play'+i,'▶')))+row(btn('Samples','Sampler ↗'),btn('Defaults','Factory kit'))+'<small>One-shots · first second of each sample</small>','<div id="resPanel"></div>',
 numbered(4,i=>row('<button data-source="'+(31+i)+'">'+inputs[31+i]+'</button>','<input type="range" aria-label="'+inputs[31+i]+'" id="smMacro'+i+'">','<b id="smVal'+i+'"></b>',btn('Learn'+i,'Learn'),btn('ClearCC'+i,'×')))+
 row(btn('Bind','Wire demo'),'<small>Replace Zoom, Tint, Tilt and both filters</small>')+
 '<small>Click a name to link it. Set From and Depth for each destination. Learn listens to the next MIDI knob.</small>',
 row('Measure',choices('Region',['Full image','Centre','Left','Right','Top','Bottom']))+
 [24,25,35].map(i=>row('<button data-source="'+i+'">'+inputs[i]+'</button>','<meter min="0" max="1" id="smSense'+i+'"></meter>')).join('')+
 '<small>Previous program frame · click a signal to route it</small>',
 numbered(3,i=>'<div class="smStrip">'+row(btn('Run'+i,['Velocity','Gate','Automation'][i]),'Steps','<input type="number" id="smCount'+i+'" min="1" max="16">',choices('Dir'+i,['Forward','Reverse','Pendulum']),btn('Rotate'+i,'→'),btn('Shape'+i,'Shape'),i===2?btn('AutoLink','LINK'):'')+
 '<div class="smBars">'+numbered(16,j=>'<label><input type="range" min="'+(i===1?1:0)+'" max="'+(i===1?16:100)+'" aria-label="'+['Velocity','Gate','Automation'][i]+' step '+(j+1)+'" id="smBar'+i+'_'+j+'"><span></span></label>')+'</div></div>')+
 '<small>Velocity and gate follow the clock for both synth layers and Resonator. Link Automation to a visual or filter.</small>',
 '<div id="smTemplates">'+templates.map(([title,detail],i)=>'<button data-template="'+i+'"><strong>'+title+'</strong><small>'+detail+'</small></button>').join('')+'</div>'+
 row(btn('Use','Load selected'),btn('Previous','Previous set'),'<i></i>',btn('Home','Make startup'),btn('FactoryHome','Reset startup'))+
 '<small id="smLibraryNote">Stop before loading. Previous set swaps back. Startup stores the current set with built-in media only, up to 48 KB. Tape slots, hardware and layouts stay separate.</small>',
 row(btn('Record','● Record'),btn('Marker','Marker'),btn('Replay','Play'),btn('Halt','Stop moves'),btn('SwapTake','Swap take'))+
 row('<b id="smCountScore"></b>','<i></i>',btn('Repeat','Loop'))+
 '<canvas id="smTimeline" width="920" height="90" aria-label="Score pattern cues, scenes, pad hits and movements"></canvas>'+
 row('Pattern',choices('CueBank',Array.from('ABCDEFGH')),'Shift','<input type="number" id="smCuePitch" aria-label="Cue transpose in semitones" value="0" min="-12" max="12">','st',choices('CueSeq',['Seq A','Seq B','Seq C','Seq D']),choices('CueTravel',travels),choices('CueEvery',['Film ×1','Film ×2','Film ×4','Film ×8']))+
 row(btn('CueGo','Apply cue'),'<small id="smCueRead"></small>')+
 '<small>Apply live or record for Score. Replay reads the current bank and scene slots. Shift leaves the stored pattern intact.</small>',
 galleryHTML,effectsHTML,cueHTML,'<div id="smTapeDock"></div>',drumsHTML,'<div id="smSampleDock"></div>',bassHTML,wiringHTML,rackHTML,glueHTML,colourHTML,impactHTML,boardHTML,trackerHTML
 ]
 root.innerHTML='<div id="smTools">'+choices('Space',spaces)+btn('GradeView','Colour + Beat')+btn('MapView','Connections')+btn('RackView','Mixer / FX')+btn('Pictures','Pictures')+btn('Band','Instruments')+'<div id="smQuick">'+[13,15,14,4].map(i=>'<button data-space="'+i+'">'+spaces[i]+'</button>').join('')+'</div>'+choices('Mode',['Snap','Free','Rack'])+btn('Show','Panels ⌕')+btn('Board','☆')+btn('Layout','Reset view')+btn('BackView','↶')+btn('ExportView','View ↓')+btn('ImportView','↑')+'<input type="file" hidden id="smViewFile" accept=".postview,.json">'+'<i></i>'+choices('GridTime',['Now','Next beat','Next bar'])+btn('Undo','Undo link')+btn('Cancel','Cancel')+btn('Lock','Perform lock')+btn('Panic','Panic')+btn('Close','Desk ↗')+'</div><div id="smStage">'+names.map((n,i)=>'<div class="smBox" id="smBox'+i+'"><div class="smHead" tabindex="0"><b class="smTabsMenu" role="button" tabindex="0" title="Add or split tabs" aria-label="Manage tabs for '+n+'">'+String(i+1).padStart(2,'0')+' +</b> '+n+'<i></i><button title="Lock position">◇</button><button title="Collapse">−</button><button title="Hide">×</button><button class="smGroup" title="Group panels for moving, locking and collapsing together">·</button></div><div class="smTabs" hidden></div><div class="smBody">'+bodies[i]+'</div><div class="smGrip"></div></div>').join('')+'</div><div id="smFoot"><button id="smConnect">MIDI</button><select id="smPort" aria-label="Keyboard input"></select><span>→</span><select id="smTarget" aria-label="Keyboard destination"></select><button id="smTestNote">Test ♪</button><span id="smNote" role="status">Select an instrument</span><b id="smMsg"  role="status">Ready · click a row name to patch it</b><i></i><span id="smStatus"></span></div>'
 const stage=$('Stage'),history=[]
 let focus=-1,scrollBefore=0
 const lines=doc.createElement('div')
 lines.className='smGuides';stage.append(lines)
 function focusPanel(id){
  if(drag)return
  if(focus<0)scrollBefore=stage.scrollTop
  focus=focus===id?-1:id
  arrange()
  stage.scrollTop=focus<0?scrollBefore:0
  if(focus>=0)say('Focus · double-click the title or press Escape to return')
 }
 function rackMove(p,to){
  if(!to||p===to||p.lock||to.lock||patch.locked)return
  before();reorder(layout(),p,to);arrange();save()
 }
 function pin(p){
  if($('Mode').value!=='2')return
  const slots=rackBounds(layout(),stage.clientWidth)
  for(const q of members(p)){
   const b=slots.get(q)
   if(b){q.x=b.x;q.y=b.y}
  }
 }
 $('ImportView').title='Open a saved .postview layout'
 $('ExportView').title='Save all workspace positions and locks'
 $('BackView').title='Undo the last panel change'
 let space=0,layouts={},drag=null,high=10,lane=0,store=false,dirty=true,prev='',lastStep=-1,lastPatch=-1
 const say=text=>$('Msg').textContent=text
 const storage='post.studio.layouts.v1'
 try{layouts=JSON.parse(win.localStorage.getItem(storage)||'{}')||{}}catch{}
 const windows=new URLSearchParams(location.search).get('host')==='windows'&&location.hostname==='127.0.0.1'
 const headers={'X-POST-Operator':'1','Content-Type':'application/json'}
 let changed=false,writes=Promise.resolve()
 const save=()=>{
  changed=true
  const body=JSON.stringify(Object.fromEntries(Object.entries(layouts).filter(([k])=>!automatic.has(+k))))
  try{win.localStorage.setItem(storage,body)}catch{if(!windows)say('Use View ↓ · local storage unavailable')}
  if(windows)writes=writes.then(async()=>{
   const res=await fetch('/host/view',{method:'PUT',headers,body,keepalive:true})
   if(!res.ok)throw Error()
  }).catch(()=>say('Use View ↓ · Windows could not save the layout'))
 }
 const automatic=new Set()
 const defaults=()=>{
  const w=Math.max(1120,stage.clientWidth-22),gap=10,l=Math.round(w*.38),m=Math.round(w*.34),r=w-l-m-2*gap
  const make=(x,y,w,h,hide=false)=>({x:x+8,y:y+8,w,h,hide,lock:false,mini:false,z:1})
  const top=Math.max(318,Math.min(stage.clientHeight-300,Math.floor(l*.5625+82))),a=l+gap,c=a+m+gap
  const set=[make(0,0,l,top),make(a,0,m+gap+r,top),make(0,top+gap,l,270),make(a,top+gap,m,270),make(c,top+gap,r,270,true),make(a,0,m+gap+r,604,true),make(c,top+gap,r,162),make(c,top+182,r,185,true)]
  set.push(make(a,0,m+r+gap,270,true),make(c,top+gap,r,240,true),make(a,233,m,242,true),make(c,0,r,260,true))
  set.push(make(a,0,m+r+gap,Math.max(608,top+280),true))
  set.push(make(a,0,m+r+gap,275,true),make(c,top+gap,r,228,true))
  set.push(make(a,0,m+r+gap,526,true))
  set.push(make(a,0,m+r+gap,510,true))
  set.push(make(a,0,m+r+gap,168,true))
  set.push(make(a,0,m+r+gap,top+280,true),make(c,top+gap,r,268,true),make(0,top+gap,l,270,true),make(a,0,m+r+gap,330,true))
  set.push(make(a,0,m+r+gap,337,true),make(a,0,m+r+gap,388,true),make(a,0,m+r+gap,587,true))
  set.push(make(a,0,m+r+gap,590,true),make(a,0,m+r+gap,590,true),make(0,top+gap,l,275,true))
  set.push(make(a,0,m+r+gap,570,true),make(0,top+gap,l,295,true))
  if(space===0){
   set[19].hide=false
   const lower=Math.max(253,stage.clientHeight-top-28)
   set[2].h=set[3].h=set[19].h=lower
   if(lower>366){
    set[19].h=lower-137
    set[6]=make(c,top+lower-117,r,127)
   }else set[6]=make(c,top+lower+20,r,155,true)
  }
  if(space>=5){
   set.forEach((o,i)=>o.hide=i!==0)
   set[2]=make(0,top+gap,l,308)
   if(space===19){
    const side=Math.round(w*.435),height=Math.max(582,stage.clientHeight-16)
    const ph=Math.min(height-283,Math.round(side*.5625)+76)
    set[0]=make(0,0,side,ph)
    set[2].hide=true
    set[29]=make(0,ph+gap,side,height-ph-gap)
    set[28]=make(side+gap,0,w-side-gap,height)
   }else if(space===17||space===18){
    const side=Math.max(364,Math.round(w*.306)),height=Math.max(563,stage.clientHeight-16),ph=Math.round(side*.5625)+74
    set[0]=make(0,0,side,ph)
    const left=height-ph-gap
    set[2].hide=true
    set[space===17?2:27]=make(0,ph+gap,side,left>510?275:left)
    if(left>510)set[19]=make(0,ph+295,side,left-285)
    set[space===17?25:26]=make(side+gap,0,w-side-gap,height)
   }else if(space>=13){
    if(space===16){
     set[22].hide=false
     set[24]=make(a,347,m+r+gap,587)
     set[2].hide=true
     set[23]=make(0,top+gap,l,408)
     set[12]=make(0,top+428,l,600)
    }else if(space===15){
     set[24].hide=false
     set[9]=make(a,597,m,207)
     set[4]=make(c,597,r,230)
    }else if(space===14){
     set[23].hide=false
     set[9]=make(a,398,m,208)
     set[11]=make(c,398,r,238)
    }else{
     set[22].hide=false
     set[3]=make(a,347,m,253)
     set[6]=make(c,347,r,156)
     set[7]=make(c,513,r,203)
    }
   }else if(space===11){
    set[2].hide=true
    set[18].hide=set[20].hide=false
    set[18].h=Math.max(top+280,stage.clientHeight-17)
    set[20].h=Math.max(262,stage.clientHeight-top-26)
   }else if(space===12){
    set[21].hide=false
    set[3]=make(a,340,m,263)
    set[7]=make(c,340,r,205)
   }else if(space===10){
    set[17]=make(a,0,m+r+gap,286)
    set[13]=make(a,296,m+r+gap,244)
    set[7]=make(a,550,m,240)
    set[3]=make(c,550,r,255)
   }else if(space===9){
    set[16].hide=false
    set[7]=make(a,520,m,206)
    set[6]=make(c,520,r,182)
   }else if(space===8){
    set[15].hide=false
    set[10]=make(a,536,m,245)
    set[6]=make(c,536,r,175)
   }else if(space===5){
    set[13].hide=false
    set[3]=make(a,285,m,270)
    set[7]=make(c,285,r,186)
    set[9]=make(c,481,r,190)
   }else if(space===6){
    set[14]=make(a,0,m,225)
    set[9]=make(c,0,r,225)
    set[5]=make(a,235,m+r+gap,top+83)
   }else{
    set[1]=make(a,0,m+r+gap,top)
    set[8]=make(a,top+gap,m+r+gap,270)
    set[6]=make(a,top+247,m,170)
    set[11]=make(c,top+247,r,250)
   }
  }
  if(space===4){
   set[1].hide=set[3].hide=set[6].hide=true
   set[12].hide=false
  }
  if(space===3){
   set[1].hide=set[3].hide=set[6].hide=true
   set[8]=make(a,0,m+r+gap,270)
   set[4]=make(a,280,m,top+48)
   set[9]=make(c,280,r,190)
   set[7]=make(c,480,r,Math.max(170,top-152))
  }
  if(space===1){
   set[1].hide=set[3].hide=set[6].hide=true
   set[5]=make(a,0,m+r+gap,top+280)
   set[7]=make(0,top+290,l,155)
  }
  if(space===2){
   set[1].hide=true
   set[8]=make(a,0,m+r+gap,270)
   set[10]=make(a,280,m,238)
   set[6]=make(c,280,r,174)
   set[3]=make(a,528,m,242)
   set[2].hide=true
   set[4]=make(0,top+gap,l,270)
   set[7]=make(c,726,r,184)
   set[11]=make(c,464,r,252)
  }
  set[31]=make(Math.max(0,w-552),12,540,594,true)
  if(space===20){
   set.forEach((p,i)=>p.hide=![0,8,31].includes(i))
   const tw=Math.floor(w*.43),left=w-tw-gap,ph=Math.max(254,Math.min(stage.clientHeight-296,left*.5625+72))
   set[0]=make(0,0,left,ph)
   set[8]=make(0,ph+gap,left,Math.max(256,stage.clientHeight-ph-gap-16))
   set[31]=make(left+gap,0,tw,Math.max(552,stage.clientHeight-16))
  }
  set[30]=make(Math.max(0,w-446),28,436,336,true)
  return set
 }
 function layout(){
  if(!Array.isArray(layouts[space])||layouts[space].length!==names.length||!layouts[space].every(o=>o&&['x','y','w','h','z'].every(k=>Number.isFinite(o[k])))){layouts[space]=defaults();automatic.add(space)}
  return layouts[space]
 }
 function validateView(all){
  if(!all||typeof all!=='object'||Array.isArray(all))throw Error('Invalid workspace')
  for(const [k,view] of Object.entries(all)){
   if(!Object.hasOwn(spaces,k)||k==='length'||!Array.isArray(view)||![12,13,15,16,17,18,22,25,27,28,30,31,names.length].includes(view.length))throw Error('Unknown workspace')
   while(view.length<names.length)view.push({x:8,y:8,w:560,h:300,z:1,hide:true,mini:false,lock:false})
   for(const o of view)if(!o||![undefined,0,1,2,3,4].includes(o.group)||!['x','y','w','h','z'].every(f=>Number.isFinite(o[f])&&Math.abs(o[f])<1e6)||!['lock','mini','hide'].every(f=>typeof o[f]==='boolean'))throw Error('Invalid panel')
   if(!validPins(view[30].pins??[]))throw Error('Invalid linked controls')
   checkTabs(view)
   if(![undefined,0,1,2].includes(view[0].layoutMode))throw Error('Unknown layout mode')
  }
  for(const view of Object.values(all))for(const p of view){
   if(p.group&&view.some(o=>o.group===p.group&&o.lock))p.lock=true
  }
  return all
 }
 try{validateView(layouts)}catch{layouts={}}
 if(windows)fetch('/host/view',{headers}).then(async res=>{
  if(!res.ok)throw Error()
  const next=validateView(await res.json())
  if(changed||drag||!Object.keys(next).length)return
  automatic.clear();layouts=next
  if(!root.hidden)arrange()
 }).catch(()=>say('Windows view unavailable · use ↑ to import a layout'))
 $('ExportView').onclick=()=>{
  const a=doc.createElement('a')
  a.download='POST-Studio.postview'
  a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'POST-VIEW-1',layouts,space})],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 $('ImportView').onclick=()=>$('ViewFile').click()
 $('ViewFile').onchange=async e=>{
  try{
   const f=e.target.files[0]
   if(!f||f.size>65536)throw Error('Select a POST view')
   const v=JSON.parse(await f.text())
   if(v.format!=='POST-VIEW-1'||!(Number.isInteger(v.space)&&spaces[v.space])||patch.locked)throw Error('Check the layout format or Perform lock')
   const next=validateView(v.layouts)
   for(const [key,arr] of Object.entries(layouts))if(arr.some(o=>o.lock)){
    next[key]??=structuredClone(arr)
    arr.forEach((o,i)=>{if(o.lock)next[key][i]=o})
   }
   before();automatic.clear();layouts=validateView(next);$('Space').value=v.space;resetSpace();save();say('Workspace restored · performance unchanged')
  }catch(err){say(err.message)}finally{e.target.value=''}
 }
 function before(){automatic.delete(space);history.push([space,structuredClone(layout())]);if(history.length>32)history.shift()}
 const sampler=by('sampler'),samplePlace=doc.createComment('Sampler dock')
 sampler.before(samplePlace)
 let sampleHidden=true
 function dockSampler(){
  const dock=$('SampleDock')
  if(!root.hidden&&shown(layout()[23])){
   if(sampler.parentNode!==dock){
    sampleHidden=sampler.hidden;dock.append(sampler);sampler.hidden=false
    graphics.syncSample()
   }
  }else if(sampler.parentNode===dock){samplePlace.after(sampler);sampler.hidden=sampleHidden}
 }
 const tape=by('tpDeck'),place=doc.createComment('Tape dock')
 let tapeWasOpen=false
 tape.before(place)
 function dockTape(){
  const dock=$('TapeDock')
  if(!root.hidden&&shown(layout()[21])){
   if(tape.parentNode!==dock){tapeWasOpen=tape.open;dock.append(tape);tape.open=true}
  }else if(tape.parentNode===dock){place.after(tape);tape.open=tapeWasOpen}
 }
 function arrange(){
  for(const p of layout())if(p.front)syncTabs(layout(),p)
  dockTape();dockSampler()
  g.observe(!root.hidden&&[2,5,6,14,25].some(id=>shown(layout()[id])))
  graphics.invalidate()
  if(focus>=0&&!shown(layout()[focus]))focus=-1
  const rects=$('Mode').value==='2'?rackBounds(layout(),stage.clientWidth):null
  const split=focus>0&&shown(layout()[0])&&!layout()[0].mini?Math.max(240,Math.floor(stage.clientWidth*.29)):0
  stage.classList.toggle('smFocused',focus>=0)
  $('Mode').disabled=patch.locked
  layout().forEach((p,i)=>{
   const el=$('Box'+i)
   el.hidden=!shown(p)||focus>=0&&i!==focus&&!(split&&i===0)
   if(el.hidden)return
   paintTabs(el,p,i)
   high=Math.max(high,p.z)
   let {x,y,w,h}=rects?.get(p)??panelBounds(p,stage.clientWidth)
   if(focus>=0){
    x=8+(i===0?0:split);y=8
    w=i===0&&split?split-8:stage.clientWidth-16-(i===0?0:split)
    h=i===0&&split?Math.floor(w*.5625)+82:stage.clientHeight-16
   }
   Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',zIndex:p.z})
   el.classList.toggle('smMini',p.mini&&focus<0)
   el.classList.toggle('smLocked',!!p.lock||patch.locked)
   const groupButton=el.querySelector('.smGroup')
   groupButton.textContent=p.group?'ABCD'[p.group-1]:'·'
   groupButton.classList.toggle('active',!!p.group)
   el.querySelector('.smHead > button').textContent=p.lock?'◆':'◇'
   el.querySelectorAll('.smHead > button')[1].textContent=p.mini?'+':'−'
  })
 }
 function reveal(i){
  focus=-1
  const p=layout()[i]
  if(patch.locked||p.lock){
   if(p.hide||!shown(p)&&patch.locked)return say('Unlock to reveal '+names[i])
   if(p.stack)selectTab(layout(),p)
   arrange()
   $('Box'+i).scrollIntoView({block:'nearest'})
   $('Box'+i).firstElementChild.focus({preventScroll:true})
   return
  }
  before();selectTab(layout(),p);p.hide=p.mini=false;p.z=++high;arrange();save()
  $('Box'+i).scrollIntoView({block:'nearest'})
  $('Box'+i).firstElementChild.focus({preventScroll:true})
 }
 function resetSpace(){endDrag(true);focus=-1;if(picker.matches(':popover-open'))picker.hidePopover();if(patch.read().held)release();space=+$('Space').value;$('Mode').value=layout()[0].layoutMode??0;lastStep=-1;stage.scrollTop=0;$('GradeView').classList.toggle('active',space===19);$('MapView').classList.toggle('active',space===17);$('RackView').classList.toggle('active',space===18);$('Pictures').classList.toggle('active',space===11);$('Band').classList.toggle('active',space===16)
  for(const button of $('Quick').children)button.classList.toggle('active',+button.dataset.space===space)
  arrange()}
 $('Space').onchange=resetSpace
 $('Quick').onclick=e=>{if(e.target.dataset.space){$('Space').value=e.target.dataset.space;resetSpace()}}
 $('Band').onclick=()=>{$('Space').value=space===16?0:16;resetSpace()}
 $('Pictures').onclick=()=>{$('Space').value=space===11?0:11;resetSpace()}
 $('Show').title='Find any panel in this workspace · Ctrl + K'
 $('Show').onclick=()=>openTabs(-1,$('Show'))
 $('Mode').onchange=()=>{
  if(patch.locked)return
  before();layout()[0].layoutMode=+$('Mode').value;focus=-1;arrange();stage.scrollTop=0;save()
 }
 $('Layout').onclick=()=>{if(!patch.locked){before();layouts[space]=defaults().map((v,i)=>layout()[i].lock?layout()[i]:v);if(!layout().some(p=>p.lock))automatic.add(space);$('Mode').value=layout()[0].layoutMode??0;focus=-1;arrange();save()}}
 $('BackView').onclick=()=>{if(!patch.locked&&history.length){const [s,p]=history.pop();automatic.delete(s);layouts[s]=p;$('Space').value=s;resetSpace();save()}}
 const members=p=>layout().filter(o=>o===p||p.stack&&o.stack===p.stack||p.group&&o.group===p.group)
 function moveSet(points,dx,dy){
  const minX=Math.min(...points.map(o=>o.x)),minY=Math.min(...points.map(o=>o.y))
  const maxX=Math.max(...points.map(o=>o.x+o.p.w))
  dx=clamp(dx,-minX,Math.max(0,stage.clientWidth-maxX))
  dy=Math.max(-minY,dy)
  for(const {p,x,y} of points){p.x=x+dx;p.y=y+dy}
 }
 const pointsFor=p=>members(p).map(o=>({p:o,x:o.x,y:o.y}))
 function join(p,group){
  if(p.stack)throw Error('Split this tab before grouping')
  if(![0,1,2,3,4].includes(group)||group&&layout().some(o=>o.group===group&&o.lock))throw Error('Unlock that group first')
  before();p.group=group;arrange();save()
 }
 const picker=doc.createElement('div')
 picker.id='smTabPicker';picker.popover='auto';root.append(picker)
 const activate=(id,op,withId)=>{
  try{panel({id,op,with:withId})}catch(e){say(e.message)}
 }
 function openTabs(id,button){
  const p=layout()[id],find=id===-1
  if(!find&&(patch.locked||p.lock||p.group))return say('Unlock or ungroup the panel to edit tabs')
  picker.innerHTML='<strong>Add a tab</strong><input placeholder="Find a panel…" aria-label="Find a panel"><div></div>'
  if(find)picker.firstElementChild.textContent='Panels · '+spaces[space]
  const field=picker.querySelector('input'),list=picker.lastElementChild
  function search(){
   list.replaceChildren()
   names.forEach((name,i)=>{
    const item=layout()[i]
    if(!find&&(i===id||item.lock||item.group||item.stack))return
    const state=item.hide?'Hidden':item.lock?'Locked':item.mini?'Collapsed':item.stack?'Tab':'Open'
    if(!(String(i+1).padStart(2,'0')+' '+name+' '+state).toLowerCase().includes(field.value.trim().toLowerCase()))return
    const add=doc.createElement('button')
    add.textContent=name;add.dataset.add=i
    if(find){
     const hint=doc.createElement('small')
     hint.textContent=state;add.append(hint)
    }
    add.onclick=()=>{picker.hidePopover();if(find)reveal(i);else activate(i,'stack',id)}
    list.append(add)
   })
   if(!list.children.length)list.textContent=find?'No matching panels':'No matching unlocked panels'
  }
  field.oninput=search
  picker.onkeydown=e=>{
   if(e.key==='Enter'&&e.target===field){e.preventDefault();list.firstElementChild?.click()}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const next=e.target===field?list.firstElementChild:e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling
    ;(next??field).focus()
   }
  }
  search()
  const r=button.getBoundingClientRect()
  Object.assign(picker.style,{left:clamp(r.left,6,win.innerWidth-275)+'px',top:clamp(r.bottom,6,win.innerHeight-340)+'px'})
  picker.showPopover();field.focus()
 }
 function paintTabs(el,p,id){
  const bar=el.querySelector('.smTabs')
  bar.hidden=!p.stack||p.mini
  if(bar.hidden)return
  const ids=tabs(layout(),p).map(q=>layout().indexOf(q))
  const key=ids.join(',')+'-'+(p.lock||patch.locked)
  if(bar.dataset.key===key)return
  bar.dataset.key=key
  bar.innerHTML='<div>'+ids.map(i=>'<button data-tab="'+i+'" aria-pressed="'+(id===i)+'">'+names[i].split(' · ')[0]+'</button>').join('')+'</div><button data-split title="Return this panel to its original position">Split</button>'
  bar.lastElementChild.disabled=p.lock||patch.locked
  bar.onclick=e=>{
   if(e.target.hasAttribute('data-tab')){
    const next=+e.target.dataset.tab
    activate(next,'tab')
    const b=$('Box'+next).querySelector('[data-tab="'+next+'"]')
    b?.focus({preventScroll:true});b?.scrollIntoView({block:'nearest',inline:'nearest'})
   }else if(e.target.hasAttribute('data-split'))activate(id,'split')
  }
 }
 names.forEach((n,i)=>{
  const box=$('Box'+i),head=box.firstElementChild
  head.title='Double-click or Enter to focus · arrows move · Shift + arrows resize'
  box.ondblclick=e=>{
   const r=head.getBoundingClientRect()
   if(e.clientY>=r.top&&e.clientY<=r.bottom&&!e.target.closest('button,.smTabsMenu,input,select,.miniMix,.smEdge'))focusPanel(i)
  }
  box.lastElementChild.remove()
  for(const edge of ['n','e','s','w','nw','ne','sw','se']){
   const grip=doc.createElement('div')
   grip.dataset.edge=edge;grip.className='smEdge'+(edge==='se'?' smGrip':'')
   box.append(grip)
  }
  const menu=head.querySelector('.smTabsMenu')
  menu.onclick=()=>openTabs(i,menu)
  menu.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();menu.click()}}
  head.querySelectorAll('button').forEach((button,j)=>button.onclick=()=>{
   const p=layout()[i]
   if(patch.locked||j&&p.lock)return
   if(j===2){panel({op:'hide',id:i});return}
   if(j===3){
    if(p.stack){say('Split this tab before grouping');return}
    let next=((p.group||0)+1)%5
    while(next&&layout().some(o=>o.group===next&&o.lock))next=(next+1)%5
    join(p,next);say(next?'Group '+'ABCD'[next-1]+' · move, lock and collapse together':'Ungrouped');return
   }
   before()
   if(j===0&&!p.lock)pin(p)
   if(j===1)focus=-1
   const k=['lock','mini','hide'][j],value=!p[k]
   for(const o of j===2?[p]:members(p))o[k]=value
   arrange();save()
  })
  head.onkeydown=e=>{
   if(e.target!==head)return
   if(e.key==='Enter'){e.preventDefault();focusPanel(i);return}
   if(!e.key.startsWith('Arrow')||patch.locked||layout()[i].lock||focus>=0)return
   e.preventDefault()
   const p=layout()[i],dx=+(e.key==='ArrowRight')-+(e.key==='ArrowLeft'),dy=+(e.key==='ArrowDown')-+(e.key==='ArrowUp')
   if(!e.shiftKey&&$('Mode').value==='2'){
    const list=ordered(layout()).filter(o=>!o.lock)
    rackMove(p,list[list.indexOf(p)+dx+dy]);box.scrollIntoView({block:'nearest'});return
   }
   before()
   if(e.shiftKey){
    p.w=clamp(box.offsetWidth+dx*10,232,stage.clientWidth-16)
    p.h=clamp(p.h+dy*10,100,1800)
   }else moveSet(pointsFor(p),dx*10,dy*10)
   arrange();save()
  }
  box.onpointerdown=e=>{
   if(drag||focus>=0||patch.locked||layout()[i].lock||e.button)return
   const p=layout()[i]
   if(e.target.closest('button,.smTabsMenu,input,select,.miniMix')||!e.target.closest('.smEdge,.smHead'))return
   const edge=e.target.dataset.edge,rack=$('Mode').value==='2'
   if(edge&&p.mini)return
   const old={x:box.offsetLeft,y:box.offsetTop,w:box.offsetWidth,h:box.offsetHeight}
   e.preventDefault();head.focus({preventScroll:true})
   drag={i,space,points:pointsFor(p),x:e.clientX,y:e.clientY,old,edge,rack,pointer:e.pointerId}
   box.setPointerCapture(e.pointerId)
  }
  box.onpointermove=e=>{
   if(drag?.i!==i||drag.pointer!==e.pointerId)return
   if(space!==drag.space||patch.locked||layout()[i].lock)return endDrag(true)
   const p=layout()[i],{old,x,y,edge,rack}=drag,dx=e.clientX-x,dy=e.clientY-y
   if(!drag.moved&&Math.hypot(dx,dy)<3)return
   if(rack&&!edge){
    drag.target?.classList.remove('smInsert')
    const target=doc.elementFromPoint(e.clientX,e.clientY)?.closest('.smBox')
    drag.target=target&&target!==box&&!target.classList.contains('smLocked')?target:null
    drag.target?.classList.add('smInsert')
    return
   }
   if(!drag.moved){before();drag.moved=true;p.z=++high}
   lines.replaceChildren()
   if(edge){
    const rect=resizeBox(old,edge,dx,dy,stage.clientWidth)
    if(rack){p.w=rect.w;p.h=rect.h}else Object.assign(p,rect)
   }else if(p.group)moveSet(drag.points,dx,dy)
   else{
    const rect={...old,x:clamp(old.x+dx,0,Math.max(0,stage.clientWidth-old.w)),y:Math.max(0,old.y+dy)}
    if(!e.altKey&&$('Mode').value==='0'){
     const others=layout().filter(q=>p!==q&&shown(q)).map(q=>panelBounds(q,stage.clientWidth))
     const {result,guides}=snapBox(rect,others,stage.clientWidth)
     for(const {axis,mark} of guides){
      const line=doc.createElement('i')
      if(axis==='x')Object.assign(line.style,{left:mark+'px',top:stage.scrollTop+'px',height:stage.clientHeight+'px',width:'1px'})
      else Object.assign(line.style,{top:mark+'px',left:'0',height:'1px',width:stage.clientWidth+'px'})
      lines.append(line)
     }
     p.x=result.x;p.y=result.y
    }else{p.x=rect.x;p.y=rect.y}
   }
   arrange()
  }
  box.onpointercancel=()=>{if(drag?.i===i)endDrag(true)}
  box.onlostpointercapture=()=>{if(drag?.i===i)endDrag(false)}
 })
 function endDrag(cancel){
  const d=drag
  if(!d)return
  drag=null;lines.replaceChildren();d.target?.classList.remove('smInsert')
  const box=$('Box'+d.i)
  if(box.hasPointerCapture(d.pointer))box.releasePointerCapture(d.pointer)
  if(d.moved){
   if(cancel&&history.at(-1)?.[0]===d.space){layouts[d.space]=history.pop()[1];arrange()}
   else save()
  }else if(!cancel&&d.space===space&&!patch.locked){
   const p=layout()[d.i]
   if(d.target)rackMove(p,layout()[+d.target.id.slice(5)])
   else if(!d.rack&&!p.lock){p.z=++high;syncTabs(layout(),p);box.style.zIndex=high}
  }
 }
 win.addEventListener('resize',()=>{
  if(drag)return
  for(const key of automatic)delete layouts[key]
  if(!root.hidden)arrange()
 })
 win.addEventListener('keydown',e=>{
  if(root.hidden)return
  if(e.ctrlKey&&!e.altKey&&e.code==='KeyK'){e.preventDefault();$('Show').click();return}
  if(e.key!=='Escape')return
  if(picker.matches(':popover-open')){e.postHandled=true;return}
  if(!e.defaultPrevented&&(drag||focus>=0)){
   e.preventDefault()
   if(drag)endDrag(true)
   else focusPanel(focus)
  }
 })
 function toggle(){
  root.hidden=!root.hidden
  by('studioTab').classList.toggle('active',!root.hidden)
  if(root.hidden){endDrag(true);focus=-1;if(picker.matches(':popover-open'))picker.hidePopover();g.observe(false);dockTape();dockSampler();root.onmidireset();g.audition(null,0);resUI.release();return}
  if(automatic.has(space))delete layouts[space]
  $('Mode').value=layout()[0].layoutMode??0
  syncMIDI()
  if(location.hash!=='#studio'&&by('start').disabled===false&&g.state().revision===0)g.studio()
  root.style.top=doc.querySelector('header').offsetHeight+'px'
  arrange();refresh();dirty=true
 }
 by('studioTab').onclick=$('Close').onclick=toggle
 $('Output').onclick=()=>by('out').click()
 $('OpenNotes').onclick=()=>{toggle();by('grooveTab').click();if(by('gbKeys').hidden)by('gbChords')?.click()}
 $('Samples').onclick=()=>{$('Space').value=14;resetSpace()}
 $('Defaults').onclick=async()=>{
  for(let i=0;i<4;i++)await run('grooveEdit',{key:'kit',value:i,row:i})
  if(g.state().bank===g.state().liveBank)run('grooveNow')
 }
 for(let i=0;i<4;i++){
  $('Kit'+i).onchange=e=>{
   const voice=+e.target.value
   if(voice<0)return
   if(i===3&&patch.active.bass.on)cmd('bass',{value:{on:false},grid:0})
   edit('kit',voice,i)
  }
  $('Play'+i).onclick=()=>run('grooveHit',{row:i,note:0,accent:true,write:false})
 }
 $('Cross').oninput=e=>send('mix',+e.target.value/100)
 $('Panic').onclick=()=>{g.audition(null,0);send('stop')}
 $('GridTime').value=1

 async function run(action,v){
  const r=await send(action,v)
  if(r?.detail)say(r.detail)
  dirty=true
  if(action!=='mixer'&&!root.hidden&&v?.op!=='macro'&&v?.op!=='bass')refresh()
  return r?.result!=='refused'
 }
 const cmd=(op,v={})=>run('patch',{op,grid:[0,1,4][+$('GridTime').value],...v})
 const edit=(key,value,row=lane,step)=>run(g.state().bank===g.state().liveBank?'grooveLiveEdit':'grooveEdit',{key,value,row,step})
 const src=()=>+$('Source').value,dest=()=>+$('Dest').value
 function showLink(){
  const i=src(),d=dest(),t=patch.active.ports[d]
  const l=t.links.find(v=>v.src===i)
  const bad=!trigger(i)&&percussive(d)
  graphics.invalidate()
  $('Try').disabled=bad
  $('Map').hidden=percussive(d)
  $('StartAt').value=l?.start??0
  $('Curve').value=l?.curve??0
  $('Every').disabled=$('Accent').disabled=!trigger(i)
  $('Every').value=Math.log2(l?.every||1);$('Accent').checked=!!l?.accent
  $('Amount').min=percussive(d)?0:-100;$('Amount').value=l?.amount??(percussive(d)?100:55)
  $('Amount').oninput()
  $('Replace').disabled=bad;$('Add').disabled=bad||!!l;$('Edit').disabled=!l
  if(bad)say('Choose a rhythm, Orbit or free sequence for a sound')
  const tr=trace(patch.active,g.state().live)[d]
  $('Trace').innerHTML='<div>'+outputs[d]+' · '+(tr.mode==='off'?'OFF · ':'')+'Normal '+tr.normal+(tr.mode==='normal'?' ●':' (asleep)')+'</div>'+tr.links.map(v=>row('<button data-source="'+v.src+'">'+v.source+'</button>',v.role+' · '+v.amount+'%'+(v.every>1?' ÷'+v.every:'')+(v.accent?' accents':''),'<i></i>','<button data-bypass="'+v.src+'">'+(v.muted?'Unmute':'Mute')+'</button><button data-drop="'+v.src+'">Unplug</button>')).join('')
 }
 $('Source').onchange=$('Dest').onchange=showLink
 $('Amount').oninput=()=>$('Pct').textContent=$('Amount').value+'%'
 for(const [id,button] of [['Record','Rec'],['Marker','Mark'],['SwapTake','Undo']])$(id).onclick=()=>{
  by('sc'+button).click()
  say(by('scStatus').textContent)
 }
 $('Replay').onclick=()=>run('scorePlay')
 $('Halt').onclick=()=>run('performanceStop')
 $('Repeat').onclick=()=>run('scoreLoop',!perform.state().loop)
 let template=0
 function selectTemplate(id){
  template=id
  Array.from($('Templates').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===id)))
  $('Use').textContent='Load '+templates[id][0]
 }
 selectTemplate(0)
 $('Templates').onclick=e=>{
  const b=e.target.closest('[data-template]')
  if(b)selectTemplate(+b.dataset.template)
 }
 $('Use').onclick=()=>run('studioSet',template)
 $('Previous').onclick=()=>run('studioSet',-1)
 for(const action of ['Home','FactoryHome'])$(action).onclick=async()=>{
  try{say(await personal(action==='Home'))}catch(e){say(e.message)}
 }
 const linkFields=()=>({dest:dest(),src:src(),amount:+$('Amount').value,every:2**+$('Every').value,accent:$('Accent').checked,...(!percussive(dest())?{start:+$('StartAt').value,curve:+$('Curve').value}:{})})
 for(const op of ['Replace','Add','Edit','Off','Normal'])$(op).onclick=()=>cmd(op.toLowerCase(),linkFields())
 const release=()=>{if(patch.read().held)cmd('release',{grid:0})}
 const holdButton=$('Try')
 holdButton.onpointerdown=e=>{
  if(e.button)return
  e.preventDefault();holdButton.setPointerCapture(e.pointerId)
  cmd('hold',{...linkFields(),grid:0})
 }
 holdButton.onpointercancel=holdButton.onpointerup=holdButton.onlostpointercapture=release
 holdButton.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();if(!e.repeat)cmd('hold',{...linkFields(),grid:0})}}
 holdButton.onkeyup=e=>{if([' ','Enter'].includes(e.key))release()}
 holdButton.onblur=release
 win.addEventListener('blur',release)
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)release()})
 $('Region').onchange=e=>cmd('region',{value:+e.target.value})
 $('Bind').onclick=()=>cmd('batch',{operations:[[31,4,60],[31,5,80],[32,6,50],[33,8,85],[34,9,85]].map(([src,dest,amount])=>({op:'replace',src,dest,amount}))})
 let learn=-1,gesture=0
 const pickup=new Map()
 function learnSlot(slot){
  learn=slot
  for(let j=0;j<4;j++)$('Learn'+j).classList.toggle('active',j===slot)
  say(slot<0?'Learn off':'Move a MIDI controller for '+inputs[31+slot])
 }
 for(let i=0;i<4;i++){
  const slider=$('Macro'+i)
  slider.onpointerdown=()=>gesture++
  slider.oninput=()=>cmd('macro',{slot:i,value:+slider.value,gesture,grid:0})
  slider.onchange=()=>gesture++
  $('Learn'+i).onclick=()=>learnSlot(learn===i?-1:i)
  $('ClearCC'+i).onclick=()=>{learnSlot(-1);cmd('learn',{slot:i,value:-1,grid:0})}
 }
 root.onmidireset=()=>{root.releaseNotes?.();pickup.clear();learnSlot(-1);release()}
 root.onmacro=(cc,n)=>{
  if(cc>=120||root.hidden)return false
  if(learn>=0){
   const slot=learn;learnSlot(-1);pickup.delete(cc)
   cmd('learn',{slot,value:cc,grid:0});return true
  }
  const slot=patch.active.macros.findIndex(m=>m.cc===cc)
  if(slot<0)return false
  const value=Math.round(n*100/127),target=patch.active.macros[slot].value,old=pickup.get(cc)
  pickup.set(cc,value)
  if(Math.abs(value-target)>2&&(old===undefined||(old-target)*(value-target)>0)){
   say(inputs[slot+31]+' · move to '+target+'% for pickup');return true
  }
  cmd('macro',{slot,value,gesture:-cc-1,grid:0});return true
 }
 $('Reset').onclick=()=>cmd('restore')
 $('Lock').onclick=()=>cmd('lock',{value:!patch.locked})
 $('Cancel').onclick=()=>cmd('cancel')
 $('Undo').onclick=()=>cmd('undo')
 $('Link').onclick=()=>{if(space!==1){$('Space').value=1;resetSpace()}showLink();say('Choose a matrix cell, then Add or Replace. ● normal   + added   ◆ main')}
 function pick(i,d){
  if(i!=null)$('Source').value=i
  if(d!=null)$('Dest').value=d
  if(!shown(layout()[2])||layout()[2].mini)reveal(2)
  showLink()
 }
 for(let i=0;i<2;i++){
  for(const k of ['Rhythm','Tone','PitchMode','Oct','Gate','Layer'])$(k+i).onchange=()=>{
   cmd('synth',{slot:i,value:{src:rhythms[+$('Rhythm'+i).value],voice:+$('Tone'+i).value,mode:+$('PitchMode'+i).value,octave:+$('Oct'+i).value,gate:+$('Gate'+i).value,level:+$('Layer'+i).value}})
  }
 }
 const filmInputs=[-1,...inputs.map((_,i)=>i).filter(i=>trigger(i)||i===9||i===30)]
 const rhythms=filmInputs.filter(n=>n!==30)
 $('FilmEvery').onchange=e=>cmd('film',{value:patch.active.film,every:2**+e.target.value})
 $('Film').onchange=e=>cmd('film',{value:filmInputs[+e.target.value]})
 $('BassPort').onclick=$('MIDI').onclick=()=>by('gbMidi').click()
 $('BassDevice').onchange=e=>{$('Device').value=e.target.value;$('Device').onchange(e)}
 $('Device').onchange=e=>{by('gbInputs').value=e.target.value;by('gbInputs').dispatchEvent(new win.Event('change'));syncMIDI()}
 function expression(slot,change){
  const value=structuredClone(patch.active.lanes[slot])
  change(value)
  cmd('lane',{slot,value,grid:0})
 }
 for(let i=0;i<3;i++){
  $('Run'+i).onclick=()=>expression(i,v=>v.on=!v.on)
  $('Count'+i).onchange=e=>expression(i,v=>v.length=+e.target.value)
  $('Dir'+i).onchange=e=>expression(i,v=>v.mode=+e.target.value)
  $('Rotate'+i).onclick=()=>expression(i,v=>v.steps.unshift(v.steps.splice(v.length-1,1)[0]))
  $('Shape'+i).onclick=()=>expression(i,v=>{
   v.on=true
   for(let j=0;j<v.length;j++)v.steps[j]=i===0?[100,40,68,45,88][j%5]:i===1?[1,2,1,5][j%4]:Math.round(100*j/Math.max(1,v.length-1))
  })
  for(let j=0;j<16;j++){
   const bar=$('Bar'+i+'_'+j)
   bar.oninput=()=>bar.nextElementSibling.textContent=bar.value
   bar.onchange=()=>expression(i,v=>{v.steps[j]=+bar.value;v.on=true})
  }
 }
 $('AutoLink').onclick=()=>pick(36,4)
 const freeID=()=>+$('FreeID').value
 function freeEdit(change,i=freeID(),to=i){
  const v=structuredClone(patch.active.seq[i])
  change(v)
  cmd('seq',{src:26+to,value:v,grid:0})
 }
 $('FreeID').onchange=refresh
 $('FreeLink').onclick=()=>pick(26+freeID())
 $('FreeRot').onclick=()=>freeEdit(v=>{
  for(const lane of [v.steps,v.rules])if(lane)lane.unshift(lane.splice(v.length-1,1)[0])
 })
 $('Travel').onchange=e=>freeEdit(v=>v.travel=+e.target.value)
 $('Rule').title='Choose a rule and click a step. Click the same hit and rule again to remove it.'
 $('FreeMute').onclick=()=>cmd('mute',{src:26+freeID()})
 $('FreeClear').onclick=()=>freeEdit(v=>Object.assign(v,blankLane()))
 $('FreeCopy').onclick=()=>freeEdit(()=>{},freeID(),(freeID()+1)%4)
 for(const [label,k] of [['Len','length'],['Chance','chance'],['Level','level']])$('Free'+label).onchange=e=>freeEdit(v=>v[k]=+e.target.value)
 $('OrbitLink').onclick=()=>pick(8)
 $('WaveLink').onclick=()=>pick(14,4)
 root.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  const a=b.dataset
  if(a.source!=null){
   if(+a.source>=26&&+a.source<30){$('FreeID').value=+a.source-26;refresh()}
   if(+a.source<8){lane=+a.source;refresh()}
   pick(+a.source)
  }
  if(a.dest!=null)pick(null,+a.dest)
  if(a.bypass!=null)cmd('bypass',{src:+a.bypass,dest:dest(),value:!patch.active.ports[dest()].links.find(l=>l.src===+a.bypass)?.muted})
  if(a.drop!=null)cmd('remove',{dest:dest(),src:+a.drop})
  if(a.cell)pick(...a.cell.split(',').map(Number))
  if(a.free){
   const [i,j]=a.free.split(',').map(Number)
   $('FreeID').value=i
   const mode=+$('FreeHit').value+1
   freeEdit(v=>{
    const rule=+$('Rule').value
    v.rules??=Array(16).fill(0)
    const erase=v.steps[j]===mode&&v.rules[j]===rule
    v.steps[j]=erase?0:mode
    v.rules[j]=erase?0:rule
   },i)
  }
  if(a.i!=null){
   lane=+a.i
   const v=+$('Hit').value+1
   edit('pad',g.state().work.rows[lane].steps[+a.j]===v?0:v,lane,+a.j+1)
  }
 }
 $('Bank').onchange=()=>run('grooveBank',+$('Bank').value)
 $('Take').onclick=()=>run('grooveNow')
 $('UndoBeat').onclick=async()=>{if(await run('grooveUndo')&&g.state().bank===g.state().liveBank)run('grooveNow')}
 $('Length').onchange=e=>edit('length',+e.target.value)
 $('Chance').onchange=e=>edit('chance',+e.target.value)
 $('SeqMute').onclick=()=>cmd('mute',{src:lane})
 $('Left').onclick=()=>edit('rotate',-1)
 $('Right').onclick=()=>edit('rotate',1)
 for(let i=0;i<4;i++){
  $('Vol'+i).onchange=e=>edit('level',+e.target.value,i)
  $('Mute'+i).onclick=()=>run('grooveMute',{row:i,on:!g.state().mutes[i]})
  $('Slot'+i).onclick=()=>{cmd(store?'store':'recall',{slot:i,morph:store?0:[0,1,4,8,16][+$('Fade').value]});store=false;$('GradeStore').classList.remove('active');$('Store').classList.remove('active')}
 }
 $('GradeFade').onchange=e=>{$('Fade').selectedIndex=e.target.selectedIndex}
 $('Fade').onchange=e=>{$('GradeFade').selectedIndex=e.target.selectedIndex}
 $('GradeStore').onclick=()=>$('Store').click()
 for(let i=0;i<4;i++)$('GradeSlot'+i).onclick=()=>{
  $('Slot'+i).click();$('GradeStore').classList.toggle('active',store)
 }
 $('Store').onclick=()=>{store=!store;$('GradeStore').classList.toggle('active',store);$('Store').classList.toggle('active',store);say(store?'Choose a slot to store routing, colour and beat':'Recall mode')}
 $('Keys').onchange=e=>edit('keysLevel',+e.target.value)
 $('Back').onchange=e=>edit('backing',+e.target.value)
 $('Voice').onchange=e=>edit('voice',+e.target.value)
 $('Pitch').onchange=e=>cmd('pitch',{value:+e.target.value})
 $('Wave').onchange=e=>cmd('wave',{value:2**+e.target.value})
 for(let i=0;i<16;i++){
  $('Note'+i).oninput=e=>$('PitchVal').textContent='Step '+(i+1)+' · '+e.target.value
  $('Note'+i).onchange=e=>edit('note',+e.target.value,3,i+1)
 }
 $('Scale').onclick=async()=>{
  for(const [i,value] of [0,3,7,10,12,7,5].entries())if(!await run('grooveEdit',{key:'note',row:3,step:i+1,value}))return
  if(g.state().bank===g.state().liveBank){await run('grooveNow');cmd('pitch',{value:7})}
 }
 $('Chords').onclick=async()=>{
  for(const [i,notes] of [[60,63,67],[58,62,65],[56,60,63],[55,58,62]].entries())
   if(!await run('grooveEdit',{row:3,step:i*4+1,key:'chord',value:{gate:3,notes:notes.map(key=>({key,velocity:80}))}}))return
  if(g.state().bank===g.state().liveBank)run('grooveNow')
 }
 for(const key of ['Hits','Turn','OrbitLen'])$(key).onchange=()=>cmd('orbit',{value:{length:+$('OrbitLen').value,hits:Math.min(+$('Hits').value,+$('OrbitLen').value),rotate:+$('Turn').value}})
 $('Save').onclick=()=>{
  const a=doc.createElement('a')
  a.download='POST-Routing.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'POST-PATCH-1',active:patch.read().active})],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 $('Load').onclick=()=>$('File').click()
 $('File').onchange=async e=>{
  try{
   const file=e.target.files[0];if(!file||file.size>65536)throw Error('Select a patch under 64 KB')
   const v=JSON.parse(await file.text())
   if(v.format!=='POST-PATCH-1')throw Error('Choose a POST patch')
   await cmd('load',{value:validate(v.active)})
  }catch(err){say(err.message)}finally{e.target.value=''}
 }
 function refresh(){
  instruments.refresh()
  if(sampler.parentNode===$('SampleDock'))graphics.syncSample()
  const s=g.state(),p=s.work,q=patch.active,t=patch.read()
  if(!q.bass.on)instruments.clear()
  $('CueRead').textContent='Live '+String.fromCharCode(65+s.liveBank)+' · '+s.live.transpose+' st'
  const put=(k,v)=>{if(doc.activeElement!==$(k))$(k).value=v}
  q.lanes.forEach((r,i)=>{
   $('Run'+i).classList.toggle('active',r.on)
   put('Count'+i,r.length)
   put('Dir'+i,r.mode)
   r.steps.forEach((n,j)=>{
    const id='Bar'+i+'_'+j,bar=$(id)
    if(doc.activeElement!==bar){bar.value=n;bar.nextElementSibling.textContent=n}
    bar.disabled=j>=r.length
   })
  })
  $('Try').classList.toggle('active',!!t.held)
  put('Region',q.region)
  q.macros.forEach(({value,cc},i)=>{
   $('Macro'+i).value=value
   $('Val'+i).textContent=value+'%'
   $('Learn'+i).textContent=cc<0?'Learn':'CC '+cc
   $('ClearCC'+i).disabled=cc<0
  })
  q.synth.forEach((x,i)=>{
   $('Rhythm'+i).value=rhythms.indexOf(x.src)
   $('Tone'+i).value=x.voice;$('PitchMode'+i).value=x.mode
   put('Oct'+i,x.octave);put('Gate'+i,x.gate);put('Layer'+i,x.level)
  })
  const seq=q.seq[freeID()]
  put('Travel',seq.travel||0);put('FreeLen',seq.length);put('FreeChance',seq.chance);put('FreeLevel',seq.level)
  $('Film').value=filmInputs.indexOf(q.film)
  $('FilmEvery').disabled=!trigger(q.film)
  $('FilmEvery').value=Math.log2(q.filmEvery??1)
  for(let i=0;i<4;i++){
   const cells=$('Free').children[i].children
   cells[0].classList.toggle('active',freeID()===i)
   cells[0].classList.toggle('smMute',q.mute.includes(26+i))
   for(let j=0;j<16;j++){
    const cell=cells[j+1],r=q.seq[i],rule=r.rules?.[j]||0
    cell.dataset.hit=r.steps[j];cell.disabled=j>=r.length
    cell.textContent=['','1·3','2·4','4','–4','1'][rule]
    cell.title=rules[rule]+' · '+travels[r.travel||0]
   }
  }
  put('Bank',s.bank);put('Voice',p.keys.voice);put('Pitch',q.pitch);put('Keys',p.keys.level);put('Back',p.backing)
  $('Take').textContent=s.bank===s.liveBank?'Apply live':'Take draft '+String.fromCharCode(65+s.bank)
  $('Lane').textContent=inputs[lane]
  put('Length',p.rows[lane].length);put('Chance',p.rows[lane].chance)
  $('SeqMute').classList.toggle('active',q.mute.includes(lane))
  put('OrbitLen',q.orbit.length);put('Turn',q.orbit.rotate);put('Hits',q.orbit.hits);put('Wave',Math.log2(q.wave))
  $('Euclid').textContent=sequence(p,q,8).steps.map(x=>x?'●':'·').join(' ')
  for(let i=0;i<4;i++){
   const menu=$('Kit'+i)
   while(menu.options.length>4)menu.remove(4)
   g.soundshelf.forEach((s,j)=>menu.add(new win.Option(s.name,j+4)))
   percussion.forEach((name,j)=>menu.add(new win.Option(name,20+j)))
   if(i===3&&q.bass.on)menu.add(new win.Option('Mono bass',-1))
   menu.value=i===3&&q.bass.on?-1:p.kit[i]
   put('Vol'+i,p.rows[i].level)
   $('Mute'+i).classList.toggle('smMute',s.mutes[i])
   for(const button of [$('Slot'+i),$('GradeSlot'+i)]){
    const scene=t.scenes[i],p=scene?.colour
    button.classList.toggle('active',!!scene)
    button.style.backgroundImage=p?'linear-gradient(100deg,hsl('+p.a+' '+p.sa+'% 32%),hsl('+p.b+' '+p.sb+'% 30%))':''
    button.title=scene?'Recall routing and beat · '+(p?'Wash '+p.wash+'%':'Routing only'):'Empty scene'
   }
  }
  for(let i=0;i<16;i++)put('Note'+i,p.rows[3].notes[i])
  for(let i=0;i<8;i++){
   const cells=$('Steps').children[i].children,r=p.rows[i]
   cells[0].classList.toggle('active',lane===i);cells[0].classList.toggle('smMute',q.mute.includes(i))
   for(let j=0;j<16;j++){cells[j+1].dataset.hit=r.steps[j];cells[j+1].disabled=j>=r.length}
  }
  const paths=trace(q,s.live)
  for(const el of $('Grid').querySelectorAll('[data-cell]')){
   const [i,d]=el.dataset.cell.split(',').map(Number),a=paths[d],link=a.links.find(x=>x.src===i)
   el.textContent=a.mode==='off'?'':link?link.role==='main'?'◆':'+':a.normal===inputs[i]?a.mode==='normal'?'●':'○':''
   el.classList.toggle('active',!!link)
  }
  $('Lock').classList.toggle('active',patch.locked)
  $('Undo').disabled=!t.canUndo||!!t.queued
  $('Cancel').disabled=!t.queued
  if(lastPatch!==patch.serial){
   showLink()
   arrange();lastPatch=patch.serial
  }
  dirty=false
 }
 const midiMenu=by('gbInputs')
 function syncMIDI(){
  $('Device').replaceChildren(...Array.from(midiMenu.options,o=>o.cloneNode(true)))
  $('Device').value=midiMenu.value
  $('BassDevice').replaceChildren(...Array.from(midiMenu.options,o=>o.cloneNode(true)))
  $('BassDevice').value=midiMenu.value
  $('MIDI').textContent=by('gbMidi').textContent
  $('Port').replaceChildren(...Array.from(midiMenu.options,o=>o.cloneNode(true)))
  $('Port').value=midiMenu.value
  $('Connect').textContent=midiMenu.options.length?'MIDI off':'MIDI'
  $('Connect').title=midiMenu.options.length?'Disconnect MIDI':'Connect MIDI input'
  $('Port').hidden=!midiMenu.options.length
 }
 new win.MutationObserver(syncMIDI).observe(midiMenu,{childList:true})
 syncMIDI()
 const ctx=$('Screen').getContext('2d')
 function panel(v){
  if(drag)throw Error('Finish moving the panel first')
  if(v.op==='focus'&&Number.isInteger(v.id)&&!root.hidden&&layout()[v.id]&&shown(layout()[v.id])){
   focusPanel(v.id);return
  }
  if(v.op==='open'||v.op==='close'){
   if(root.hidden===(v.op==='open'))toggle()
   return
  }
  if(v.op==='space'&&Number.isInteger(v.space)&&spaces[v.space]){
   if(root.hidden)toggle()
   $('Space').value=v.space;resetSpace();return
  }
  if(root.hidden||patch.locked)throw Error('Open Studio and release Perform lock')
  if(v.op==='layout'&&[0,1,2].includes(v.mode)){
   $('Mode').value=v.mode;$('Mode').onchange();return
  }
  const p=layout()[v.id]
  if(!Number.isInteger(v.id)||!p)throw Error('Unknown panel')
  if(['pin','unpin','pinOrder'].includes(v.op)){
   if(v.id!==30||p.lock)throw Error('Unlock Performance controls')
   const ids=(p.pins??[]).slice()
   const index=ids.indexOf(v.control)
   if(v.op==='pin'){
    if(!favourites.has(v.control))throw Error('Unknown control')
    if(index<0)ids.push(v.control)
    if(ids.length>16)throw Error('Panel full · remove one link first')
   }else{
    if(index<0)throw Error('No link here')
    const to=ids.indexOf(v.with)
    if(v.op==='pinOrder'&&to<0)throw Error('Unknown link destination')
    ids.splice(index,1)
    if(v.op==='pinOrder')ids.splice(to,0,v.control)
   }
   before();p.pins=ids
   if(v.op==='pin'){
    focus=-1;selectTab(layout(),p);p.hide=p.mini=false;p.z=++high
   }
   arrange();save();updateBoard(ids)
   if(v.op==='pin')$('Box30').scrollIntoView({block:'nearest'})
   return
  }
  if(v.op==='tab'&&p.stack){
   before();selectTab(layout(),p);arrange();save();return
  }
  if(p.lock&&v.op!=='unlock')throw Error('Panel is locked')
  if(v.op==='order'&&Number.isInteger(v.with)&&layout()[v.with]&&shown(p)&&shown(layout()[v.with])&&!layout()[v.with].lock){
   rackMove(p,layout()[v.with]);return
  }
  if(v.op==='stack'){
   const anchor=layout()[v.with]
   if(!Number.isInteger(v.with)||!anchor||p===anchor||anchor.hide||anchor.lock||anchor.group||p.group||p.stack)
    throw Error('Choose a separate unlocked panel outside a group')
   before();attach(layout(),p,anchor);p.z=++high;arrange();save();return
  }
  if(v.op==='split'&&!p.stack)throw Error('Panel is already separate')
  if(v.op==='split'&&p.stack){
   before();detach(layout(),p);p.z=++high;arrange();save()
   $('Box'+v.id).scrollIntoView({block:'nearest'});return
  }
  if(v.op==='group'){join(p,v.group);return}
  const actions={hide:{hide:true},show:{hide:false,mini:false},collapse:{mini:true},lock:{lock:true},unlock:{lock:false}}
  if(v.op==='move'&&[v.x,v.y].every(a=>Number.isFinite(a)&&a>=0&&a<20000))actions.move={x:v.x,y:v.y}
  if(v.op==='resize'&&v.w>=232&&v.h>=100&&v.w<8000&&v.h<=1800&&Number.isFinite(v.w)&&Number.isFinite(v.h))actions.resize={w:v.w,h:v.h}
  if(!Object.hasOwn(actions,v.op))throw Error('Invalid panel operation')
  before()
  if(v.op==='lock')pin(p)
  if(v.op==='hide')detach(layout(),p)
  if(v.op==='show')selectTab(layout(),p)
  if(v.op==='move')moveSet(pointsFor(p),v.x-p.x,v.y-p.y)
  else for(const o of ['lock','unlock','collapse'].includes(v.op)?members(p):[p])Object.assign(o,actions[v.op])
  p.z=++high;syncTabs(layout(),p);arrange();save()
 }
 const visible=i=>!root.hidden&&!$('Box'+i).hidden&&(focus===i||!layout()[i].mini)
 const paintPictures=pictures(doc,graphics,run,patch,g,visible,src,dest)
 const instruments=instrumentUI({$,g,patch,cmd,run,edit,pick,say,visible})
 const destinations=[
  ['keys','Keys',4,2],['bass','Bass',24,1],['drums','Drums',22,0],['sampler','Sampler',23,3],
  ['res','Resonator',12,6],['layer1','Layer A',10,4],['layer2','Layer B',10,5]
 ]
 const routes=new Map(destinations.map(row=>[row[0],row]))
 let lastNote=null,target='keys',timer,held=new Set(),portStatus='MIDI off'
 const signal=(text,on=false)=>{
  $('Note').textContent=text;$('Note').title=text;$('Note').classList.toggle('sounding',on)
 }
 const connect=()=>{
  graphics.audio.resume().catch(()=>signal('Click Test to enable audio'))
  if(!midiMenu.options.length&&!by('gbMidi').disabled)by('gbMidi').click()
 }
 function showTarget(){
  $('Target').value=target
  for(const b of root.querySelectorAll('[data-listen]')){
   const selected=b.dataset.listen===target
   b.classList.toggle('active',selected);b.setAttribute('aria-pressed',selected)
  }
  $('BassMidi').classList.toggle('active',target==='bass')
 }
 root.releaseNotes=()=>{
  clearTimeout(timer)
  for(const k of held)if(target==='res')resonator.audition(k,0)
  held.clear();graphics.invalidate();g.audition(null,0);instruments.clear();signal(portStatus);showTarget()
 }
 function listen(id){
  if(!routes.has(id))return
  root.releaseNotes();target=id;showTarget();connect()
  if(id==='bass')instruments.listen()
  if(id==='res'&&!resonator.read().cfg.enabled)run('resonator',{op:'set',values:{enabled:true}})
  const needsSample=id==='sampler'&&!g.state().work.keys.sample.id
  signal(needsSample?'Load a sample first':portStatus)
  say(routes.get(id)[1]+' · keyboard selected')
 }
 for(const [id,name,panel,channel] of destinations){
  $('Target').add(new win.Option(name,id))
  const button=doc.createElement('button')
  button.dataset.listen=id;button.textContent=panel===10?'♫ '+name:'♫ MIDI'
  button.title='Play '+name+' from the keyboard'
  button.setAttribute('aria-label','Play '+name+' from keyboard')
  button.onclick=()=>listen(id)
  $('Box'+panel).firstElementChild.append(button)
  const label=$('Box26').querySelectorAll('.strip strong')[channel]
  const select=button.cloneNode()
  select.textContent='♫ '+name;select.onclick=button.onclick
  label.firstChild.replaceWith(select)
 }
 $('TestNote').onclick=()=>{
  graphics.audio.resume().catch(()=>signal('Audio unavailable'))
  const key=target==='drums'?36:target==='bass'?33:60
  if(held.has(key))return
  root.playNote(key,104,null)
  clearTimeout(timer);timer=setTimeout(()=>root.playNote(key,0,null),440)
 }
 $('Target').onchange=e=>listen(e.target.value)
 $('Connect').onclick=()=>by('gbMidi').click()
 $('Port').onchange=e=>$('Device').onchange(e)
 $('BassMidi').onclick=()=>listen('bass')
 root.oninputstate=(text,id)=>{
  portStatus=text
  $('Connect').classList.toggle('active',!!id&&text==='Ready')
  signal(text)
 }
 root.playNote=(key,velocity,b)=>{
  if(velocity)lastNote={at:Date.now(),key,velocity,target,source:b===null?'Test':'Note input'}
  if(!velocity&&!held.has(key))return
  if(velocity){
   if(by('health').textContent.includes('Preparing')){signal('Preparing audio');return}
   if(graphics.audio.state!=='running')graphics.audio.resume().catch(()=>signal('Click Test to enable audio'))
   if(target==='sampler'&&!g.state().work.keys.sample.id){signal('Load a sample first');return}
   if(target==='res'&&!resonator.read().cfg.enabled){signal('Enable Resonator');return}
   held.add(key)
  }else held.delete(key)
  if(target==='bass'){
   instruments.keyInput(key,velocity,b,true)
   g.audition(key,velocity,true)
  }else if(target==='res'){
   resonator.audition(key,velocity);g.audition(key,velocity,true)
  }else g.audition(key,velocity,false,target)
  graphics.invalidate()
  const mix=graphics.returns.read(),strip=mix.channels[routes.get(target)[3]]
  const muted=by('mute')?.getAttribute('aria-pressed')==='true'||strip.mute||!strip.volume||!mix.master||mix.channels.some(c=>c.solo)&&!strip.solo
  const notes=[...held].map(n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1)).join(' ')
  signal(notes?notes+(muted?' · muted':graphics.audio.state!=='running'?' · click Test':''):portStatus,!!notes)
 }
 showTarget()
 if(windows&&window.chrome?.webview)connect()
 root.addEventListener('pointerdown',()=>{
  if(graphics.audio.state==='suspended'&&midiMenu.value)graphics.audio.resume().catch(()=>signal('Click Test to enable audio'))
 },true)
 win.addEventListener('blur',()=>root.releaseNotes())
 let lastSpace=0
 const go=key=>{if(space<17)lastSpace=space;$('Space').value=key;resetSpace()}
 const map=connectionView({$,g,engine:graphics.returns,patch,resonator,pick,run,visible,go,invalidate:graphics.invalidate,say})
 const rack=rackUI($,graphics.returns,run,()=>{map.showBuses();go(17)},visible)
 $('MapView').onclick=()=>{map.reset();go(space===17?lastSpace:17)}
 $('RackView').onclick=()=>go(space===18?lastSpace:18)
 $('GradeView').onclick=()=>go(space===19?lastSpace:19)
 $('CueGo').onclick=()=>run('scoreCue',{bank:+$('CueBank').value,transpose:$('CuePitch').valueAsNumber,
  slot:+$('CueSeq').value,travel:+$('CueTravel').value,every:2**+$('CueEvery').value})
 const paintTracker=tracker($,patch,cmd,freeEdit,say)
 $('TrackView').onclick=()=>go(space===20?7:20)
 const updateBoard=performanceBoard(root,$,()=>({patch:patch.active,grade:graphics.grade.read(),mix:graphics.returns.read()}),
  run,(op,control,withId)=>{
   try{panel({op,control,id:30,with:withId})}catch(e){say(e.message)}
  },()=>patch.locked||layout()[30].lock)
 $('Board').title='Performance controls · Shift-click a mixer, macro, bass or colour slider to link it'
 $('Board').onclick=()=>reveal(30)
 const paintGrade=colourUI($,graphics.grade,send,visible,graphics.returns)
 $('Follow').onclick=()=>{const id=src();map.reset();map.select('src',id);if(space!==17)go(17)}
 const resUI=resonatorPanel(doc,send,g,resonator,say)
 if(location.hash==='#studio')toggle()
 return {panel,grading:()=>visible(28),idle:()=>{if(visible(26)||visible(27))rack.tick();if(visible(30))updateBoard(layout()[30].pins??[])},scanning:()=>visible(14)||visible(25),read:()=>({open:!root.hidden,focus,layoutMode:$('Mode').selectedOptions[0]?.textContent,keyboard:{target,input:midiMenu.value,notes:[...held],lastNote,portStatus,status:$('Note').textContent},space,spaces,panels:names.map((name,id)=>({name,id,...layouts[space]?.[id]}))}),tick(b,running,canvas,draw,motion,analysis,base,slow){
  if(root.hidden)return
  const top=doc.querySelector('header').offsetHeight+(by('agentPanel').hidden?0:by('agentPanel').offsetHeight)
  if(root.style.top!==top+'px')root.style.top=top+'px'
  if(visible(30))updateBoard(layout()[30].pins??[])
  if(visible(9)){
   const keys=graphics.slices()
   Array.from($('FilmKeys').children).forEach((cell,i)=>{
    const v=keys.reduce((peak,n)=>n.slice===i?Math.max(peak,n.velocity):peak,0)
    cell.style.setProperty('--strength',v/127)
    cell.classList.toggle('held',!!v)
   })
  }
  paintGrade(canvas,running)
  paintPictures(b,running,base,motion,slow)
  if(visible(25))map.tick(b,running,motion)
  rack.tick()
  if(visible(17)){
   const score=perform.state()
   if(draw)perform.timeline($('Timeline'),b)
   $('Record').classList.toggle('active',score.recording)
   $('Record').textContent=score.recording?'End take':'● Record'
   $('Repeat').classList.toggle('active',score.loop)
   $('CountScore').textContent=(score.recording?'REC '+score.captured:score.playing?'Playing '+score.playing.kind:score.events+' events')+' · '+score.marks.length+' markers'
  }
  if(analysis&&shown(layout()[14]))[24,25,35].forEach((id,i)=>$('Sense'+id).value=analysis[i])
  resUI.tick(visible(12))
  const s=g.state(),k=cursor(b,s.work.swing)
  if(draw&&visible(0))ctx.drawImage(canvas,0,0)
  if(doc.activeElement!==$('Cross'))$('Cross').value=by('mix').value
  const stamp=[s.bank,s.revision,g.soundshelf.length,patch.serial,s.mutes.join('')].join('.')
  if(dirty||prev!==stamp){refresh();prev=stamp;lastStep=-1}
  instruments.tick(running?k:-2)
  if(visible(31))paintTracker(k,running)
  if((running?k:-2)!==lastStep){
   for(let i=0;i<8;i++){
    const line=$('Steps').children[i]
    line.querySelector('.smNow')?.classList.remove('smNow')
    if(running)line.children[1+k%s.work.rows[i].length]?.classList.add('smNow')
   }
   if(shown(layout()[15]))patch.active.lanes.forEach((r,i)=>{
    const indices=cycle({...r,steps:Array.from({length:16},(_,n)=>n)})
    const step=indices&&running?indices[k%indices.length]:-1
    for(let j=0;j<16;j++)$('Bar'+i+'_'+j).parentElement.classList.toggle('smNow',j===step)
   })
   const t=patch.read()
   if(shown(layout()[8]))for(let i=0;i<4;i++){
    const line=$('Free').children[i]
    line.querySelector('.smNow')?.classList.remove('smNow')
    const row=patch.active.seq[i],pass=running?Math.floor(k/row.length)%4:0
    if(i===freeID())$('Pass').textContent='Pass '+(pass+1)+' / 4'
    for(let j=0;j<row.length;j++)line.children[j+1].classList.toggle('restPass',running&&!stepAllowed(row.rules?.[j],pass))
    if(running)line.children[1+travelStep(row,k)]?.classList.add('smNow')
   }
   $('Status').textContent=(t.morph?'MORPH '+Math.round(clamp((b-t.morph.at)/t.morph.beats,0,1)*100)+'%  /  ':'')+(t.queued?'QUEUED '+t.queued.at+'  /  ':'')+'LIVE '+String.fromCharCode(65+s.liveBank)+'  ·  '+(running?'STEP '+(k%16+1):'STOPPED')
   lastStep=running?k:-2
  }
 }}
}
