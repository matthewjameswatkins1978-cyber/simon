import {channels,types} from './returns.mjs'
export const glueHTML='<div class="glue"><div><strong>POST · Juice</strong><select id="smFlavour" aria-label="Compressor character">'+['Silk','Punch','Heat'].map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')+'</select><button id="smDry">Bypass</button></div><canvas id="smGlueCurve" width="720" height="124"></canvas><div id="smGR">Gain reduction</div><div id="smJuice"></div><small>Mix + tape → Juice → Master</small></div>'
const fields=['Damping','Damping','Feedback','Feedback','Depth','Depth']
const choices=items=>items.map((x,i)=>'<option value="'+i+'">'+x+'</option>').join('')
const hue=i=>' style="--fx:'+['#85d7fc','#f5b677','#c4abff'][i]+'"'
const knob=(i,key,j=-1)=>'<button class="dial" role="slider" aria-valuemin="0" aria-valuemax="100" data-key="'+key+'" data-ch="'+i+'" data-slot="'+j+'"'+(j>=0?hue(j):'')+'><b></b><span></span></button>'
const sends=i=>[0,1,2].map(j=>knob(i,'send',j)).join('')
const bar=i=>'<div class="mixBar" data-meter="'+i+'"><i></i></div>'
const range=(i,key)=>'<input type="range" min="0" max="100" data-ch="'+i+'" data-key="'+key+'" aria-label="'+(channels[i]||'Master')+' volume"><output></output>'
export const rackHTML='<div class="console"><div class="fxRack">'+[0,1,2].map(j=>
 '<section'+hue(j)+'><div><b>FX '+(j+1)+'</b><select aria-label="FX '+(j+1)+' type" data-key="type" data-slot="'+j+'">'+choices(types)+'</select><button data-slot="'+j+'" data-key="bypass">Bypass</button></div>'+
 '<div><label></label>'+knob(-1,'amount',j)+'<select aria-label="Delay division" data-key="division" data-slot="'+j+'">'+choices(['1/16','1/8','1/8 ·','1/4','1/4 ·','1/2'])+'</select><span>Return</span>'+knob(-1,'level',j)+'</div>'+bar(8+j)+'<small></small></section>').join('')+'</div>'+
 '<div class="mixLine mixLabels"><b>CHANNEL</b><span>M</span><span>S</span><span>Pan</span><span>Level</span><span></span>'+[0,1,2].map(j=>'<b'+hue(j)+'></b>').join('')+'</div>'+
 channels.map((c,i)=>'<div class="mixLine strip"><strong>'+c+'<canvas width="188" height="46"></canvas></strong><button data-key="mute" data-ch="'+i+'" aria-label="Mute '+c+'">M</button><button data-key="solo" data-ch="'+i+'" aria-label="Solo '+c+'">S</button>'+knob(i,'pan')+'<div>'+range(i,'volume')+bar(i)+'</div><span></span>'+sends(i)+'</div>').join('')+
 '<div class="masterLine"><b>MASTER</b>'+range(-1,'master')+bar(11)+'<button id="smUnsolo">Clear solo</button><button id="smRoutes">Trace buses ↗</button></div></div>'

export function rackUI($,engine,run,go,visible){
 const box=$('Box26'),consoleEl=box.querySelector('.console')
 const soloFlag=$('Tools').ownerDocument.createElement('button')
 soloFlag.id='smSoloFlag';soloFlag.hidden=true
 $('RackView').after(soloFlag)
 soloFlag.onclick=()=>$('Unsolo').click()
 const scopes=[...consoleEl.querySelectorAll('canvas')].map(c=>c.getContext('2d'))
 const names={glue:'Glue',drive:'Drive',hpf:'Bass relief',blend:'Blend'}
 $('Juice').innerHTML=Object.entries(names).map(([key,name])=>'<label>'+name+knob(-1,key)+'</label>').join('')
 const controls=[...consoleEl.querySelectorAll('[data-key]'),...$('Juice').querySelectorAll('.dial')]
 const curve=$('GlueCurve').getContext('2d'),history=new Float32Array(180)
 $('Flavour').onchange=e=>run('mixer',{key:'flavour',value:+e.target.value}).then(sync)
 $('Dry').onclick=()=>run('mixer',{key:'dry',value:!engine.read().glue.dry}).then(sync)
 function trace(){
  const {reduction,peak,failed}=engine.dynamics
  history.copyWithin(0,1);history[179]=reduction
  curve.clearRect(0,0,720,124)
  curve.font='20px Consolas'
  for(const db of [0,3,6,9]){
   curve.fillStyle='#334855';curve.fillRect(0,8+db*11,670,2)
   curve.fillStyle='#a4bdc9';curve.fillText(db,682,18+db*11)
  }
  curve.beginPath()
  for(let i=0;i<180;i++)curve.lineTo(i*3.73,8+11*Math.min(10,history[i]))
  curve.lineWidth=4;curve.strokeStyle='#ffbd7a';curve.stroke()
  $('GR').textContent=failed?'Processor unavailable · dry output':'Reduction '+reduction.toFixed(1)+' dB   ·   Peak '+(peak>.00001?(20*Math.log10(peak)).toFixed(1):'−∞')+' dBFS'
 }
 const cards=consoleEl.querySelectorAll('section'),strips=consoleEl.querySelectorAll('.strip')
 const labels=consoleEl.querySelectorAll('.mixLabels b')
 for(const [id,i] of [[22,0],[24,1],[4,2],[23,3],[12,6]]){
  const head=$('Box'+id).firstElementChild
  const mini=head.ownerDocument.createElement('div')
  mini.className='miniMix'
  mini.innerHTML=knob(i,'volume')+sends(i)
  head.append(mini)
  controls.push(...mini.querySelectorAll('button'))
  mini.onpointerdown=e=>e.stopPropagation()
  mini.ondblclick=e=>e.stopPropagation()
 }
 let version=-1,last=0
 const bars=box.querySelectorAll('.mixBar'),peaks=Array(12).fill(0)
 function sync(){
  if(version===engine.revision)return
  version=engine.revision
  const m=engine.read(),solo=m.channels.some(c=>c.solo)
  $('Flavour').value=m.glue.flavour
  $('Dry').classList.toggle('active',m.glue.dry)
  $('Dry').setAttribute('aria-pressed',m.glue.dry)
  m.slots.forEach((s,j)=>{
   const card=cards[j]
   card.querySelector('label').textContent=fields[s.type]
   card.querySelector('[data-key=division]').hidden=![2,3].includes(s.type)
   const feeds=channels.filter((_,i)=>m.channels[i].sends[j]>0)
   const text=feeds.length?feeds.join(' · '):'Raise send '+(j+1)+' below'
   card.querySelector('small').textContent=text;card.title=text
   card.classList.toggle('bypassed',s.bypass)
   labels[j+1].textContent=(j+1)+' · '+types[s.type]
  })
  m.channels.forEach((c,i)=>strips[i].classList.toggle('silent',c.mute||solo&&!c.solo))
  $('Unsolo').disabled=!solo
  soloFlag.hidden=!solo
  soloFlag.textContent='Solo '+m.channels.filter(c=>c.solo).length+' ×'
  soloFlag.title='Clear solo · '+channels.filter((name,i)=>m.channels[i].solo).join(', ')
  for(const el of controls){
   const {key}=el.dataset,i=+el.dataset.ch,j=+el.dataset.slot
   const v=Object.hasOwn(names,key)?m.glue[key]:key==='master'?m.master:key==='send'?m.channels[i].sends[j]:(i>=0?m.channels[i]:m.slots[j])[key]
   if(el.classList.contains('dial')){
    const name=names[key]||(channels[i]||'')+(j>=0?' FX '+(j+1)+' '+types[m.slots[j].type]:'')+' '+key
    el.setAttribute('aria-label',name);el.setAttribute('aria-valuenow',v)
    if(key==='hpf')el.setAttribute('aria-valuetext',v*2+' Hz')
    const text=key==='hpf'?v*2+' Hz':key==='pan'?v===50?'C':(v<50?'L':'R')+Math.abs(v-50)*2:v
    el.title=name+' · '+text+' · drag up/down, Shift for fine, double-click to reset'
    el.firstElementChild.textContent=key==='send'?j+1:key==='volume'?'V':''
    el.lastElementChild.textContent=text
    el.style.setProperty('--v',v*2.7+'deg')
    el.classList.toggle('fed',key==='send'&&v>0)
   }else if(typeof v==='boolean'){
    el.setAttribute('aria-pressed',v);el.classList.toggle('active',v)
   }else{
    el.value=v
    if(el.tagName==='INPUT')el.nextElementSibling.textContent=v
   }
  }
 }
 for(const el of controls){
  const {key}=el.dataset,channel=+el.dataset.ch,slot=+el.dataset.slot
  const change=value=>{
   run('mixer',{key,value,...(channel>=0?{channel}:{}),...(slot>=0?{slot}:{})}).then(sync)
  }
  if(el.classList.contains('dial')){
   const get=()=>+el.getAttribute('aria-valuenow')
   const set=v=>{v=Math.max(0,Math.min(100,Math.round(v)));if(get()!==v)change(v)}
   let drag
   el.onpointerdown=e=>{if(e.button)return;el.setPointerCapture(e.pointerId);drag={y:e.clientY,x:e.clientX,v:get()}}
   el.onpointermove=e=>{if(drag)set(drag.v+(drag.y-e.clientY+e.clientX-drag.x)*(e.shiftKey?.15:1))}
   el.onlostpointercapture=()=>{drag=null}
   el.ondblclick=()=>set(({volume:100,glue:32,drive:22,hpf:40,blend:80,amount:38,pan:50,level:50})[key]??0)
   el.onkeydown=e=>{
    if(!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home','End'].includes(e.key))return
    e.preventDefault();e.stopPropagation()
    set(e.key==='Home'?0:e.key==='End'?100:get()+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?1:5))
   }
  }else if(el.tagName==='BUTTON')el.onclick=()=>change(el.getAttribute('aria-pressed')!=='true')
  else el.oninput=()=>change(+el.value)
 }
 $('Routes').onclick=go
 $('Unsolo').onclick=()=>engine.read().channels.forEach((c,channel)=>{if(c.solo)run('mixer',{channel,key:'solo',value:false}).then(sync)})
 sync()
 return {tick(){
  sync()
  if(performance.now()-last<40)return
  last=performance.now()
  if(visible(27))trace()
  if(!visible(26))return
  engine.levels((i,x)=>{
   const ctx=scopes[i]
   if(!ctx||!ctx.canvas.clientWidth)return
   ctx.clearRect(0,0,188,46);ctx.strokeStyle='#72cebd';ctx.lineWidth=1.6;ctx.beginPath()
   for(let j=0;j<188;j++)ctx.lineTo(j,23-22*Math.tanh(4*x[j*5]))
   ctx.stroke()
  }).forEach((v,i)=>peaks[i]=Math.max(v,peaks[i]*.78))
  for(const bar of bars){
   const v=peaks[+bar.dataset.meter]
   bar.firstElementChild.style.transform='scaleX('+Math.min(1,Math.sqrt(v))+')'
   bar.classList.toggle('hot',v>=1)
  }
 }}
}
