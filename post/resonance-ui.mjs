import {patches,catalog,macros} from './resonance-data.mjs'
import {inputs,trigger} from './patch.mjs'
const labels=['House','Analogue','FM','Wavetable','Noise','Bass','Piano','Tine EP','Reed EP','Drawbars','Drums','Sample','Cloud']
const short=['Cutoff','Resonance','Attack','Release','Motion','Width','Echo','Space']
const waves=['instrument.brightness','instrument.filterDrive','instrument.decayMs','instrument.sustainLevel','synth.slot0.timbre','synth.slot0.morph','synth.slot0.fmRatio','synth.slot0.fmIndex']
const grain=['granular.position','granular.sizeMs','granular.density','granular.pitchSemitones','granular.positionSpread','granular.stereoSpread','granular.mix','fx.post.1.delay.feedback']
const curves=new Set([macros[0],macros[2],macros[3],waves[2],grain[1],grain[2]])
const rhyth=[-1,9,...inputs.map((_,i)=>i).filter(trigger)]
const keymap='awsedftgyhujkolp;'
export function resonatorPanel(doc,send,g,res,say){
 const box=doc.getElementById('resPanel'),$=id=>doc.getElementById('rs'+id)
 const opt=(a,i)=>'<option value="'+i+'">'+a+'</option>'
 const btn=(k,label)=>'<button id="rs'+k+'">'+label+'</button>'
 const line=(...x)=>'<div class="smRow">'+x.join('')+'</div>'
 const tiles=(paths,labels)=>'<div class="rsTiles">'+paths.map((p,i)=>'<label>'+(labels?.[i]||catalog[p].label)+'<input data-path="'+p+'" type="range" min="0" max="1000"><b></b></label>').join('')+'</div>'
 const keyboard=Array.from({length:17},(_,i)=>'<button data-key="'+i+'" class="'+([1,3,6,8,10].includes(i%12)?'rsSharp':'')+'">'+keymap[i].toUpperCase()+'</button>').join('')
 box.innerHTML=line(btn('On','Enable'),' <b id="rsName"></b>','<i></i>','Level','<input type="range" aria-label="Resonator output" id="rsLevel">','<meter id="rsMeter" min="0" max="1"></meter>','<b id="rsCount"></b>',btn('Panic','All off'))+
 '<div id="rsPatches">'+labels.map((s,i)=>'<button data-patch="'+i+'">'+s+'</button>').join('')+'</div>'+
 line('Play from','<select id="rsSrc">'+rhyth.map(i=>opt(i<0?'Keys only':inputs[i],i)).join('')+'</select>',btn('Arp','Arp'),'Oct','<input type="number" id="rsOct" min="-2" max="2">','Gate','<input type="number" id="rsGate" min="1" max="16">',btn('MIDI','MIDI'),'<select id="rsDevice" aria-label="Resonator MIDI input"></select>')+
 line(btn('Play','Play'),btn('Shape','Shape'),btn('Grain','Grain'),btn('Bars','Organ'),'<i></i>',btn('Save','Store A'),btn('Compare','A / B'),btn('Reset','Reset sound'))+
 '<div id="rsPage"></div>'+
 line(btn('Grains','Grains'),btn('Freeze','Freeze'),'Root','<input id="rsRoot" type="number" min="24" max="96">','<select id="rsSample" aria-label="Sample shelf"></select>',btn('Load','Load sound'),'<input type="file" id="rsFile" hidden accept="audio/*">')+
 '<div id="rsKeys">'+keyboard+'</div>'+
 line('Detail','<select id="rsDetail">'+Object.keys(catalog).sort().map(p=>opt(p,p)).join('')+'</select>','<input id="rsValue" type="range" min="0" max="1000" aria-label="Detail value"><b id="rsRead"></b>')+
 '<div id="rsGuide">Choose ♫ MIDI to play your keyboard. Start for sequenced notes. Pick Orbit to hear a pattern. Use Keys only for live playing.</div>'
 let prev='',page='Play',stored,held=new Map(),visible=false
 const cfg=()=>res.read().cfg
 const value=p=>cfg().controls[p]??catalog[p].value
 const run=async v=>{const r=await send('resonator',v);if(r?.result==='refused')say(r.detail);prev='';refresh()}
 const set=values=>run({op:'set',values})
 const control=(path,v)=>run({op:'control',path,value:v})
 function play(id,key){
  if(held.has(id))return
  if(!res.read().active){say('Start playback, then enable Resonator');return}
  const note=60+key+12*cfg().octave
  held.set(id,note)
  run({op:'note',key:note,velocity:100})
 }
 function up(id){
  if(!held.has(id))return
  const key=held.get(id);held.delete(id)
  if(![...held.values()].includes(key)&&res.read().active)run({op:'note',key,velocity:0})
 }
 function release(){for(const id of [...held.keys()])up(id)}
 $('Keys').onpointerdown=e=>{
  if(e.target.dataset.key==null)return
  e.preventDefault();e.target.setPointerCapture(e.pointerId);play(e.pointerId,+e.target.dataset.key)
 }
 $('Keys').onlostpointercapture=e=>up(e.pointerId)
 doc.addEventListener('keydown',e=>{
  if(!visible||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea,[contenteditable]'))return
  if(e.key==='Escape'){$('Panic').click();return}
  const key=keymap.indexOf(e.key.toLowerCase())
  if(key>=0){e.preventDefault();play(e.code,key)}
 },true)
 doc.addEventListener('keyup',e=>up(e.code))
 doc.defaultView.addEventListener('blur',release)
 $('On').onclick=()=>set({enabled:!cfg().enabled})
 $('Panic').onclick=()=>{release();run({op:'panic'})}
 $('Patches').onclick=e=>{
  if(e.target.dataset.patch==null)return
  const patch=patches[+e.target.dataset.patch]
  if(patch==='sampled'&&!cfg().sample){$('File').click();return}
  set({patch,enabled:true})
 }
 $('Arp').onclick=()=>set({arp:!cfg().arp})
 $('Grains').onclick=()=>control('granular.enabled',!value('granular.enabled'))
 $('Freeze').onclick=()=>control('granular.freeze',!value('granular.freeze'))
 $('Save').onclick=()=>{stored=structuredClone(cfg());say('Stored sound A · tweak, then compare')}
 $('Compare').onclick=()=>{if(!stored){say('Store a sound first');return}const next=stored;stored=structuredClone(cfg());set(next)}
 $('Reset').onclick=()=>set({controls:{},patch:'analog_synth',level:64})
 for(const [id,k] of Object.entries({Src:'src',Oct:'octave',Gate:'gate',Root:'root',Level:'level'}))$(id).onchange=e=>set({[k]:+e.target.value})
 $('Sample').onchange=e=>{if(+e.target.value)set({patch:'sampled',sample:+e.target.value,enabled:true})}
 $('Load').onclick=()=>$('File').click()
 $('File').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  try{
   if(f.size>16*1024*1024)throw Error('Use audio below 16 MB')
   const b=await new OfflineAudioContext(1,1,48000).decodeAudioData(await f.arrayBuffer())
   const pcm=new Float32Array(Math.min(576000,b.length))
   for(let i=0;i<b.numberOfChannels;i++){
    const x=b.getChannelData(i)
    for(let j=0;j<pcm.length;j++)pcm[j]+=x[j]/b.numberOfChannels
   }
   const id=g.storeSample(pcm,f.name)
   set({sample:id,enabled:true,patch:'sampled'})
   say('Added to sample shelf · '+(pcm.length/48000).toFixed(2)+' s')
  }catch(err){say(err.message)}
 }
 $('MIDI').onclick=()=>doc.getElementById('gbMidi').click()
 $('Device').onchange=e=>{
  const el=doc.getElementById('gbInputs');el.value=e.target.value;el.dispatchEvent(new doc.defaultView.Event('change'))
 }
 function display(el,p){
  const d=catalog[p],n=value(p)
  el.value=d.kind==='boolean'?+n*1000:1000*(curves.has(p)?Math.log(n/d.min)/Math.log(d.max/d.min):(n-d.min)/(d.max-d.min))
  el.nextElementSibling.textContent=typeof n==='boolean'?(n?'On':'Off'):Number(n.toFixed(2))
 }
 function input(el,p){
  const d=catalog[p],t=+el.value/1000
  const raw=curves.has(p)?d.min*(d.max/d.min)**t:d.min+(d.max-d.min)*t
  control(p,d.kind==='boolean'?t>=.5:d.kind==='integer'?Math.round(raw):Math.max(d.min,Math.min(d.max,raw)))
 }
 $('Detail').onchange=()=>display($('Value'),$('Detail').value)
 $('Value').oninput=()=>input($('Value'),$('Detail').value)
 $('Page').oninput=e=>input(e.target,e.target.dataset.path)
 for(const id of ['Play','Shape','Grain','Bars'])$(id).onclick=()=>{
  page=id
  $('Page').innerHTML=tiles(id==='Play'?macros:id==='Shape'?waves:id==='Grain'?grain:Array.from({length:9},(_,i)=>'instrument.drawbar'+i),id==='Play'?short:null)
  refresh()
 }
 function refresh(){
  const s=cfg()
  for(const [id,k] of Object.entries({Src:'src',Oct:'octave',Gate:'gate',Root:'root',Level:'level'}))if(doc.activeElement!==$(id))$(id).value=s[k]
  $('Name').textContent=labels[patches.indexOf(s.patch)]
  $('On').textContent=s.enabled?'Enabled':'Enable'
  for(const [id,on] of Object.entries({On:s.enabled,Arp:s.arp,Grains:value('granular.enabled'),Freeze:value('granular.freeze')}))$(id).classList.toggle('active',on)
  for(const id of ['Play','Shape','Grain','Bars'])$(id).classList.toggle('active',id===page)
  for(const b of $('Patches').children)b.classList.toggle('active',patches[b.dataset.patch]===s.patch)
  for(const el of $('Page').querySelectorAll('input'))display(el,el.dataset.path)
  display($('Value'),$('Detail').value)
  $('Sample').replaceChildren(new doc.defaultView.Option('Sample shelf',0),...g.soundshelf.map((x,i)=>new doc.defaultView.Option(x.name,i+1)))
  $('Sample').value=s.sample
  if(res.read().error)say(res.read().error)
 }
 $('Play').click()
 return {release,tick(on){
   if(!on&&visible)release()
   visible=on
   if(!on)return
   const {info,revision,active}=res.read(),menu=doc.getElementById('gbInputs')
   const key=[revision,g.soundshelf.length,menu.options.length,menu.value].join('.')
   if(key!==prev){
    prev=key;refresh()
    $('Device').replaceChildren(...Array.from(menu.options,o=>o.cloneNode(true)))
    $('Device').value=menu.value
    $('MIDI').textContent=doc.getElementById('gbMidi').textContent
   }
   $('Meter').value=info.peak
   $('Count').textContent=active?info.voices+' / 12':'Idle'
 }}
}

