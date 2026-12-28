// Original one-shots. Slots 4..19 stay reserved for the session sampler.
export const percussion=['Deep kick','Tight kick','Dust snare','Clap','Closed hat','Open hat','Low tom','High tom','Rim','Bell','Shaker','Zap']
export const drumRows=[0,1,2,8,9,10]
export const drumSources=[0,1,2,37,38,39]
export const drumPorts=[0,1,2,10,11,12]
export const soundNames=['Kick','Snare','Hat','Tine bass']
export const drumKits=[
 ['Classic',0,1,2,23,25,26],
 ['Circuit',20,22,24,23,25,28],
 ['Warehouse',21,23,30,22,29,31],
 ['Toms',20,28,24,27,26,29]
]
export const soundValid=(n,count=16)=>Number.isInteger(n)&&((n>=0&&n<4+count)||(n>=20&&n<20+percussion.length))
export const extraDrums=()=>[23,25,26].map(sound=>({sound,steps:Array(16).fill(0),level:65,length:16,chance:100,muted:false}))
export const drumRow=(p,i)=>i<3?p.rows[i]:p.extra[i-3]
export function oneShot(id){
 const voice=id-20
 if(!percussion[voice])throw Error('Unknown percussion voice')
 const out=new Float32Array(48000)
 let seed=42,prev=0,phase=0,peak=.001
 for(let i=0;i<out.length;i++){
  const t=i/48000
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const noise=seed/2147483648-1,hp=noise-prev
  prev=noise
  const wave=f=>Math.sin(2*Math.PI*f*t),decay=k=>Math.exp(-k*t)
  let x
  if(voice<2||voice===6||voice===7||voice===11){
   const root=voice===0?47:voice===1?63:voice===6?102:voice===7?161:84
   const pitch=root+(voice===11?1350:voice<2?174:60)*decay(voice===11?16:voice<2?70:20)
   phase+=2*Math.PI*pitch/48000
   x=Math.tanh(1.6*Math.sin(phase))*decay(voice===0?5:voice===1?14:8)+.15*hp*decay(300)
  }else if(voice===2)x=.7*wave(189)*decay(23)+hp*.48*decay(14)
  else if(voice===3)x=hp*((t<.039?.72*Math.exp(-180*(t%.013)):0)+.35*decay(11))
  else if(voice===8)x=(wave(520)+.5*wave(1410)+.3*hp)*decay(58)
  else if(voice===9)x=(wave(559)+wave(841)+.24*wave(1750))*decay(10)
  else if(voice===10)x=hp*t*75*decay(45)
  else x=(hp+.3*Math.sign(wave(4331)*wave(6553)))*decay(voice===4?60:9)
  out[i]=x*Math.min(1,i/12,(out.length-i)/240)
  peak=Math.max(peak,Math.abs(out[i]))
 }
 for(let i=0;i<out.length;i++)out[i]*=(voice<2?.41:.31)/peak
 return out
}
export const bassPatches=[
 ['Round',{cutoff:29,env:60,decay:41,shape:0,drive:28,sub:42,glide:24,resonance:32}],
 ['Rubber',{shape:1,env:74,cutoff:20,resonance:64,decay:37,sub:26,glide:42,drive:41}],
 ['Sub',{shape:2,blend:7,sub:72,env:18,cutoff:17,resonance:4,drive:40,gate:96}],
 ['Bite',{shape:0,detune:51,cutoff:46,env:85,resonance:49,drive:64,decay:29,gate:63}],
 ['Glass',{shape:1,detune:31,glide:58,cutoff:61,env:28,resonance:53,drive:14,gate:88}]
]
export const bassDefault=()=>({on:true,shape:0,detune:18,blend:35,sub:42,cutoff:29,resonance:32,env:60,decay:41,glide:24,drive:28,octave:0,gate:76})
export function validBass(value){
 return value&&typeof value.on==='boolean'&&Object.keys(bassDefault()).every(key=>{
  if(key==='on')return true
  const x=value[key]
  return Number.isInteger(x)&&x>=(key==='octave'?-1:0)&&x<=(key==='shape'||key==='octave'?2:100)
 })
}

const grid=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const select=(id,labels)=>`<select id="sm${id}" aria-label="${id}">${labels.map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select>`
export const drumsHTML=`
 <div class="smRow">${select('DrumKit',drumKits.map(k=>k[0]))}<button id="smLoadKit">Load kit</button>
 ${select('DrumMode',['Hit','Accent','Double'])}<button id="smDrumUndo">Undo</button>
 <i></i>Swing <input type="range" id="smSwing" max="45" aria-label="Swing"><b id="smSwingValue"></b></div>
 <div id="smDrums">${grid(6,i=>`<div class="drLane"><button id="smHitD${i}">▶ ${i+1}</button>
 <select id="smSound${i}" aria-label="Drum ${i+1} sound"></select><button id="smSilence${i}" aria-label="Mute drum ${i+1}">M</button>
 ${grid(16,k=>`<button data-drum="${i},${k}" aria-label="Drum ${i+1} step ${k+1}">${k+1}</button>`)}
 </div>`).trim()}</div>
 <div class="smRow"><b id="smDrumName"></b> Level <input type="range" id="smDrumLevel" aria-label="Drum level">
 Chance <input type="number" id="smDrumChance" min="0" max="100"> Length <input type="number" id="smDrumLength" min="1" max="16">
 <button id="smDrumLink">LINK</button><button id="smDrumClear">Clear part</button></div>`
const noteName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1)
const sliders=['blend','detune','sub','cutoff','resonance','env','decay','drive','glide','gate']
export const bassHTML=`
 <div class="smRow"><button id="smBassOn">Bass</button>${select('BassPatch',bassPatches.map(p=>p[0]))}${select('ShapeBass',['Saw','Square','Triangle'])}
 ${select('BassOct',['−1 oct','Centre','+1 oct','+2 oct'])}<button id="smBassPort">MIDI</button><select id="smBassDevice" aria-label="Bass MIDI device"></select><button id="smBassMidi">KeyStep</button><button id="smBassRec">● Record</button>
 <i></i><button id="smBassLink">LINK</button><button id="smBassUndo">Undo</button></div>
 <div id="smBassSliders">${sliders.map(k=>`<label>${k}<input type="range" id="smBass${k}" max="100"><b></b></label>`).join('')}</div>
 <div class="smRow">${select('Register',['A0 – A1','A1 – A2','A2 – A3'])}
 ${select('Articulation',['Note','Accent','Double','Slide','Rest'])}
 <button id="smBassLeft">←</button><button id="smBassRight">→</button>
 <i></i> Pitch length <input id="smBassLen" type="number" min="1" max="16">
 <button id="smBassClear">Clear</button></div>
 <div id="smBassRoll"></div><canvas width="728" height="40" id="smBassWave" aria-label="Bass output"></canvas><small id="smBassHint">Click to place a note. Repeat a note to rest. Slide connects to the next note. Shift adds an accent.</small>`
export function instrumentUI({$,g,patch,cmd,run,edit,pick,say,visible}){
 let part=0,armed=false,midi=false,octave=1,tag='',last=-1,pressed=new Map()
 const button=$('DrumName')
 const selectPart=i=>{
  part=i
  const r=drumRow(g.state().work,i)
  button.textContent='PART '+(i+1)
  for(const k of ['Level','Chance','Length'])$('Drum'+k).value=r[k.toLowerCase()]
  for(let n=0;n<6;n++)$('Drums').children[n].classList.toggle('chosen',n===i)
 }
 $('Drums').onclick=e=>{
  const b=e.target.closest('[data-drum]')
  if(!b)return
  const [i,k]=b.dataset.drum.split(',').map(Number)
  selectPart(i)
  const value=e.shiftKey?2:+$('DrumMode').value+1
  edit('pad',drumRow(g.state().work,i).steps[k]===value?0:value,drumRows[i],k+1)
 }
 $('DrumUndo').onclick=$('BassUndo').onclick=()=>$('UndoBeat').click()
 $('LoadKit').onclick=()=>edit('drumKit',+$('DrumKit').value,0)
 $('Swing').onchange=e=>edit('swing',+e.target.value,0)
 $('Swing').oninput=e=>$('SwingValue').textContent=e.target.value+'%'
 $('DrumClear').onclick=()=>edit('clearPart',true,drumRows[part])
 $('DrumLink').onclick=()=>pick(drumSources[part],drumPorts[part])
 for(const k of ['Level','Chance','Length'])$('Drum'+k).onchange=e=>edit(k.toLowerCase(),+e.target.value,drumRows[part])
 for(let i=0;i<6;i++){
  const row=drumRows[i]
  $('Sound'+i).onchange=e=>{selectPart(i);edit('kit',+e.target.value,row)}
  $('HitD'+i).onclick=()=>{selectPart(i);run('grooveHit',{row,note:0,accent:true,write:false})}
  $('Silence'+i).onclick=()=>{
   selectPart(i)
   const s=g.state()
   run('grooveMute',{row,on:!(i<3?s.mutes[i]:s.live.extra[i-3].muted)})
  }
 }
 let touch=0
 const bass=(value,gesture)=>cmd('bass',{value,grid:0,gesture})
 const roll=$('BassRoll')
 const register=()=>{
  roll.innerHTML=grid(13,j=>{
   const key=33+(octave-1)*12+12-j
   return `<div class="${noteName(key).includes('♯')?'sharp':''}"><button data-key="${key}">${noteName(key)}</button>${grid(16,k=>`<button data-bnote="${key-33},${k}" aria-label="${noteName(key)} step ${k+1}"></button>`)}</div>`
  })
 }
 register()
 $('Register').value=1
 $('Register').onchange=e=>{octave=+e.target.value;register();refresh();last=-1}
 function clear(){
  for(const k of pressed.keys())g.audition(k,0,true)
  pressed.clear();g.bassKey(null,0);armed=false;midi=false
  $('BassHint').textContent='Choose KeyStep to play · click the piano roll to write notes'
  $('BassMidi').classList.remove('active');$('BassRec').classList.remove('active')
 }
 function keyInput(key,velocity,beat,manual=false){
  if(!manual&&!midi)return false
  if(!patch.active.bass.on){clear();return false}
  if(key==null){clear();return true}
  if(!velocity){
   if(!pressed.delete(key))return false
   const prev=[...pressed.values()].at(-1)
   g.bassKey(prev?.key??null,prev?.velocity??0)
   return true
  }
  const p=g.state().work
  let note=key-33-p.transpose
  while(note>24)note-=12
  while(note< -12)note+=12
  const pitch=33+note+p.transpose
  pressed.delete(key);pressed.set(key,{key:pitch,velocity})
  g.bassKey(pitch,velocity)
  $('BassHint').textContent=noteName(pitch+12*patch.active.bass.octave)+' · '+(armed?'Recording':'Live')
  if(armed&&Number.isFinite(beat)){
   const step=Math.floor(Math.max(0,beat*4+.5-p.swing*.005))%p.rows[3].length
   const nextOct=Math.min(2,Math.floor((note+12)/12))
   if(octave!==nextOct){$('Register').value=nextOct;$('Register').onchange({target:$('Register')})}
   edit('place',{note,gate:velocity>=105?2:1},3,step+1)
  }
  return true
 }
 $('BassMidi').onclick=()=>{
  if(midi)clear()
  else{if(!patch.active.bass.on)bass({on:true});midi=true;$('BassMidi').classList.add('active');$('BassHint').textContent='Live mono input · last held key wins';say('Bass input · choose a MIDI device above')}
 }
 $('BassRec').onclick=()=>{
  if(!midi)$('BassMidi').click()
  armed=!armed;$('BassHint').textContent=armed?'Recording notes on the nearest sixteenth':'Record off · live mono input';$('BassRec').classList.toggle('active',armed)
  say(armed?'Bass record · nearest sixteenth. Two octaves above A1 and one below.':'Bass record off')
 }
 roll.onpointerdown=e=>{
  if(!e.target.dataset.key)return
  e.target.setPointerCapture(e.pointerId);keyInput(+e.target.dataset.key,106,null,true)
 }
 roll.onlostpointercapture=e=>{if(e.target.dataset.key)keyInput(+e.target.dataset.key,0,null,true)}
 roll.onclick=e=>{
  if(!e.target.dataset.bnote)return
  const [note,k]=e.target.dataset.bnote.split(',').map(Number),r=g.state().work.rows[3],mode=e.shiftKey?1:+$('Articulation').value
  if(mode===3){edit('slide',!r.slides[k],3,k+1);return}
  const gate=mode===4||r.notes[k]===note&&r.steps[k]===mode+1?0:mode+1
  edit('place',{note,gate},3,k+1)
 }
 $('BassPatch').onchange=e=>bass({...bassDefault(),...bassPatches[+e.target.value][1]})
 $('BassOn').onclick=()=>{clear();bass({on:!patch.active.bass.on})}
 $('ShapeBass').onchange=e=>bass({shape:+e.target.value})
 $('BassOct').onchange=e=>bass({octave:+e.target.value-1})
 $('BassLen').onchange=e=>cmd('pitch',{value:+e.target.value,grid:0})
 $('BassClear').onclick=()=>edit('clearPart',true,3)
 $('BassLeft').onclick=()=>edit('rotate',-1,3)
 $('BassRight').onclick=()=>edit('rotate',1,3)
 $('BassLink').onclick=()=>pick(3,3)
 for(const k of sliders){
  const bar=$('Bass'+k)
  let frame=0
  bar.onpointerdown=()=>touch++
  bar.oninput=()=>{
   bar.nextElementSibling.textContent=bar.value
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;bass({[k]:+bar.value},touch)})
  }
  bar.onchange=()=>{
   if(frame){cancelAnimationFrame(frame);frame=0;bass({[k]:+bar.value},touch)}
   touch++
  }
 }
 function refresh(){
  const s=g.state(),p=s.work,q=patch.active
  const stamp=JSON.stringify(g.soundshelf.map(a=>a.name))
  for(let i=0;i<6;i++){
   const r=drumRow(p,i),menu=$('Sound'+i)
   if(tag!==stamp){
    menu.replaceChildren()
    const add=(name,index)=>{const o=menu.ownerDocument.createElement('option');o.textContent=name;o.value=index;menu.append(o)}
    soundNames.forEach(add);percussion.forEach((name,j)=>add(name,20+j))
    g.soundshelf.forEach((item,j)=>add('S'+(j+1)+' · '+item.name,4+j))
   }
   menu.value=i<3?p.kit[i]:r.sound
   $('Silence'+i).classList.toggle('smMute',i<3?s.mutes[i]:s.live.extra[i-3].muted)
   const cells=$('Drums').children[i].querySelectorAll('[data-drum]')
   cells.forEach((el,j)=>{el.dataset.hit=r.steps[j];el.disabled=j>=r.length})
  }
  tag=stamp;selectPart(part)
  $('Swing').value=p.swing;$('SwingValue').textContent=p.swing+'%'
  const r=p.rows[3]
  const preset=bassPatches.findIndex(([,settings])=>Object.entries(settings).every(([k,x])=>x===q.bass[k]))
  if($('BassPatch').options.length===bassPatches.length){
   const custom=$('BassPatch').ownerDocument.createElement('option')
   custom.textContent='Custom';custom.disabled=true;custom.value=-1;$('BassPatch').append(custom)
  }
  $('BassPatch').value=preset
  $('BassOn').classList.toggle('active',q.bass.on)
  $('BassOn').textContent=q.bass.on?'Mono bass':'Tine bass'
  $('BassOct').value=q.bass.octave+1;$('ShapeBass').value=q.bass.shape
  $('BassLen').value=q.pitch||r.length
  for(const k of sliders){
   const bar=$('Bass'+k)
   if(bar.ownerDocument.activeElement!==bar)bar.value=q.bass[k]
   bar.nextElementSibling.textContent=bar.value
  }
  for(const b of roll.querySelectorAll('[data-bnote]')){
   const [note,k]=b.dataset.bnote.split(',').map(Number)
   b.dataset.hit=r.notes[k]===note?r.steps[k]:0
   b.textContent=r.slides[k]&&r.notes[k]===note?'↗':''
   b.disabled=k>=r.length
  }
 }
 const scope=$('BassWave').getContext('2d')
 let lastDraw=-1
 function tick(k){
  if(visible(24)&&performance.now()-lastDraw>45){
   lastDraw=performance.now()
   const s=g.waveform()
   scope.fillStyle='#0b131b';scope.fillRect(0,0,728,40)
   scope.strokeStyle='#253641';scope.beginPath();scope.moveTo(0,20);scope.lineTo(728,20);scope.stroke()
   let start=0
   while(start<1024&&!(s[start]<0&&s[start+1]>=0))start++
   scope.strokeStyle='#ffb57c';scope.lineWidth=1.4;scope.beginPath()
   for(let j=0;j<1024;j++)scope.lineTo(j*728/1024,20-(k<0?0:s[start+j])*48)
   scope.stroke()
  }
  if(k===last)return
  last=k
  const p=g.state().work
  if(visible(22))for(let i=0;i<6;i++){
   const row=$('Drums').children[i],r=drumRow(p,i)
   row.querySelector('.smNow')?.classList.remove('smNow')
   if(k>=0)row.querySelectorAll('[data-drum]')[k%r.length].classList.add('smNow')
  }
  if(visible(24))for(const row of roll.children){
   row.querySelector('.smNow')?.classList.remove('smNow')
   if(k>=0)row.children[k%p.rows[3].length+1].classList.add('smNow')
  }
 }
 return {refresh,tick,clear,keyInput}
}
