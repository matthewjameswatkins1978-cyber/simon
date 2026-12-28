// A master grade and a single tempo envelope shared by audio and picture.
export const automation={
 washDepth:['wash','Wash'],shadowHue:['a','Shadow hue',359],lightHue:['b','Highlight hue',359],
 shadowChroma:['sa','Shadow chroma'],lightChroma:['sb','Highlight chroma'],
 beatSound:['sound','Beat sound'],beatZoom:['zoom','Beat zoom'],beatWash:['colour','Beat wash'],
 beatHold:['hold','Beat hold'],beatTail:['tail','Beat release',400,10]
}
export const normalised=(p,[key,,max=100,min=0])=>(p[key]-min)/(max-min)
export const units=(v,[key,,max=100,min=0])=>({[key]:Math.round(min+v*(max-min))})
export const original=()=>({rate:2,a:205,sa:86,b:32,sb:88,wash:0,linked:false,off:false,
 trigger:0,mode:0,sound:0,zoom:0,colour:0,hold:17,tail:70,bypass:false})
export const triggers=['Every beat','Every 2 beats','Bar','Kick','Music onsets']
const limits={rate:3,a:359,b:359,trigger:4,mode:1,tail:400}
export function validColour(v){
 return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length>0&&Object.entries(v).every(([k,x])=>
  Object.hasOwn(original(),k)&&(typeof original()[k]==='boolean'?typeof x==='boolean':Number.isInteger(x)&&x>=(k==='tail'?10:0)&&x<=(limits[k]??100)))
}
const paints=[['Dusk',248,91,24,96],['Lagoon',208,94,161,78],['Rose',301,88,355,81],['Gold',12,94,47,89],['Ice',234,81,187,52],['Silver',0,0,0,0]]
const beats=[['Punch',0,0,60,47,30,16,64],['Breathe',1,1,50,22,45,26,155],['Stomp',1,0,82,76,62,40,119],['Drift',2,1,26,27,68,50,337]]
const hue=(a,s)=>'hsl('+a+' '+s+'% '+(100-s/2)+'%)'
const swatch=(p,k)=>hue(p[k],p['s'+k])
const range=(key,name,max=100,min=0)=>'<label>'+name+'<input type="range" data-grade="'+key+'" min="'+min+'" max="'+max+'"><output></output></label>'
const buttons=(items,kind)=>items.map(([name],i)=>'<button data-'+kind+'="'+i+'">'+name+'</button>').join('')
export const colourHTML='<div class="palette"><div class="gradeRow">'+buttons(paints,'paint')+'<i></i><select aria-label="Algorithm rate" data-grade="rate"><option value="0">Ink ×¼</option><option value="1">Ink ×½</option><option value="2">Ink ×1</option><option value="3">Ink ×2</option></select><button id="smWashOff">Bypass</button></div>'+
 '<div class="colourFace"><div class="wheelPad"><canvas id="smWheel" width="600" height="600" aria-label="Drag A for shadows and B for highlights"></canvas></div>'+
 '<div class="gradeSide">'+['a','b'].map((k,i)=>'<div class="toneCard"><button data-tone="'+k+'">'+(i?'B · Highlights':'A · Shadows')+'</button>'+range(k,'Hue',359)+range('s'+k,'Chroma')+'</div>').join('')+
 '<div class="gradeRow"><button id="smPair">Rotate pair</button><button id="smSwap">Swap A ↔ B</button></div><div id="smRamp"></div>'+range('wash','Wash')+
 '<div class="comparison"><div>Source<canvas id="smPlain" width="240" height="135"></canvas></div><div>Program<canvas id="smWashed" width="240" height="135"></canvas></div></div></div></div>'+
 '<div class="gradeRow gradeSlots">Scenes <button id="smGradeStore">Store</button>'+[0,1,2,3].map(i=>'<button id="smGradeSlot'+i+'">'+['I','II','III','IV'][i]+'</button>').join('')+'<select id="smGradeFade" aria-label="Scene morph"><option>Cut</option><option>1 beat</option><option>4 beats</option><option>8 beats</option><option>16 beats</option></select></div><small>Drag either point. Move towards the centre to take colour out. Shift-drag to rotate both.</small></div>'
export const impactHTML='<div class="impact"><div class="gradeRow">'+buttons(beats,'feel')+'<i></i><button id="smBeatOff">Bypass</button></div>'+
 '<div class="gradeRow"><select data-grade="trigger" aria-label="Beat source">'+triggers.map((n,i)=>'<option value="'+i+'">'+n+'</option>').join('')+'</select><select aria-label="Sound movement" data-grade="mode"><option value="0">Accent</option><option value="1">Duck</option></select><b id="smGainRead"></b></div>'+
 '<canvas id="smContour" width="820" height="134" aria-label="Beat envelope and audio gain"></canvas>'+
 '<div class="beatControls">'+range('sound','Sound')+range('zoom','Zoom')+range('hold','Hold')+range('colour','Wash hit')+range('tail','Release',400,10)+'<span id="smLengthRead"></span></div></div>'

export function interpolatePalette(from,to,t){
 if(t>=1)return {...to}
 const next={...to}
 for(const [k] of Object.values(automation)){
  const circular=k==='a'||k==='b'
  const distance=circular?(to[k]-from[k]+540)%360-180:to[k]-from[k]
  const v=Math.round(from[k]+distance*t)
  next[k]=circular?(v+360)%360:v
 }
 return next
}
export function grading(target,returns){
 const plain=target(),mono=target(),shade=target()
 let state=original(),version=0,peak=0,speed=120
 let phase=0,previous=0,transition=null
 function recall(to,at,length){
  if(!to){transition=null;return}
  if(length)transition={from:{...state},to:{...original(),...to},at,length}
  else update(to,true)
 }
 function settle(){if(transition)update(transition.to,true)}
 function advance(beat){
  if(transition){
   const {from,to,at,length}=transition
   const t=Math.min(1,Math.max(0,(beat-at)/length))
   update(interpolatePalette(from,to,t*t*(3-2*t)),false,true)
   if(t>=1)transition=null
  }
  if(beat<previous)phase=0
  phase+=(beat<previous?beat:beat-previous)*2**(state.rate-2)
  previous=beat
  return phase
 }
 function update(v,reset=false,morph=false){
  if(!validColour(v))throw Error('Invalid colour or beat control')
  if(!morph)transition=null
  state={...(reset?original():state),...v};version++
  const {trigger,mode,sound,hold,tail,bypass}=state
  if(reset||version===1||['trigger','mode','sound','hold','tail','bypass'].some(k=>Object.hasOwn(v,k)))returns.pulse({trigger,mode,sound,hold,tail,bypass})
 }
 update(state)
 function apply(ctx,playing,monitor,bpm){
  speed=bpm||120
  const p=state
  peak=playing&&!p.bypass?returns.dynamics.pulse||0:0
  const amount=p.off?0:Math.min(1,(p.wash+peak*p.colour)*.01)
  const zoom=peak*p.zoom*.0016
  if(!monitor&&!amount&&!zoom)return
  const input=plain.canvas
  plain.drawImage(ctx.canvas,0,0)
  if(zoom){
   ctx.drawImage(input,-320*zoom,-180*zoom,640*(1+zoom),360*(1+zoom))
  }
  if(!amount)return
  // Map image luminance to the two endpoints, then transfer chroma only.
  mono.drawImage(ctx.canvas,0,0)
  const fill=(c,op,colour)=>{
   c.globalCompositeOperation=op;c.fillStyle=colour;c.fillRect(0,0,640,360)
   c.globalCompositeOperation='source-over'
  }
  fill(mono,'saturation','#000')
  shade.drawImage(mono.canvas,0,0)
  fill(shade,'multiply',swatch(p,'b'))
  fill(mono,'difference','#fff')
  fill(mono,'multiply',swatch(p,'a'))
  shade.globalCompositeOperation='lighter';shade.drawImage(mono.canvas,0,0);shade.globalCompositeOperation='source-over'
  ctx.save();ctx.globalCompositeOperation='color';ctx.globalAlpha=amount
  ctx.drawImage(shade.canvas,0,0);ctx.restore()
 }
 return {update,apply,advance,recall,settle,get enabled(){return (!state.off&&state.wash)||(!state.bypass&&(state.zoom||state.colour))},read:()=>({...state}),get version(){return version},get peak(){return peak},get bpm(){return speed},plain:plain.canvas}
}

export function colourUI($,grade,send,visible,engine){
 const wheel=$('Wheel'),c=wheel.getContext('2d'),disk=wheel.ownerDocument.createElement('canvas')
 disk.width=disk.height=600
 const d=disk.getContext('2d'),r=268,rad=Math.PI/180
 const circle=(g,x,y,t)=>{g.beginPath();g.arc(x,y,t,0,2*Math.PI)}
 const spectrum=d.createConicGradient(0,300,300)
 for(let i=0;i<=360;i+=5)spectrum.addColorStop(i/360,hue(i,100))
 circle(d,300,300,r);d.fillStyle=spectrum;d.fill()
 const fade=d.createRadialGradient(300,300,0,300,300,r)
 fade.addColorStop(0,'white');fade.addColorStop(1,'#ffffff00');d.fillStyle=fade;d.fill()
 d.strokeStyle='#ffffff44';d.lineWidth=1
 for(let i=1;i<=4;i++){circle(d,300,300,r*i/4);d.stroke()}
 for(let i=0;i<360;i+=5){
  const a=i*rad,x=Math.cos(a),y=Math.sin(a)
  d.beginPath();d.moveTo(300+x*(r+7),300+y*(r+7));d.lineTo(300+x*(r+(i%30?12:23)),300+y*(r+(i%30?12:23)));d.stroke()
 }
 let active='a',drag=null,last=-1
 const root=$('Root'),controls=root.querySelectorAll('[data-grade]')
 const pos=(p,k)=>[300+r*p['s'+k]*.01*Math.cos(p[k]*rad),300+r*p['s'+k]*.01*Math.sin(p[k]*rad)]
 const labels={hold:' beat',tail:' beat',a:'°',b:'°'}
 const flip=(el,on)=>{el.classList.toggle('active',on);el.setAttribute('aria-pressed',on)}
 function refresh(){
  const p=grade.read()
  last=grade.version
  c.clearRect(0,0,600,600);c.drawImage(disk,0,0)
  c.beginPath();c.moveTo(...pos(p,'a'));c.lineTo(...pos(p,'b'))
  c.strokeStyle='#101920';c.lineWidth=6;c.stroke();c.strokeStyle='white';c.lineWidth=2;c.stroke()
  for(const k of active==='a'?['b','a']:['a','b']){
   const [x,y]=pos(p,k)
   circle(c,x,y,active===k?25:21);c.fillStyle='#0e1b27';c.fill()
   c.lineWidth=4;c.strokeStyle='white';c.stroke()
   c.font='bold 25px system-ui';c.textAlign='center';c.fillStyle='white';c.fillText(k.toUpperCase(),x,y+9)
   const btn=root.querySelector('[data-tone='+k+']')
   btn.style.setProperty('--swatch',swatch(p,k));flip(btn,k===active)
  }
  $('Ramp').style.background='linear-gradient(90deg,'+swatch(p,'a')+','+swatch(p,'b')+')'
  for(const el of controls){
   const k=el.dataset.grade
   el.value=p[k]
   if(el.tagName==='INPUT')el.nextElementSibling.textContent=(k==='hold'?p[k]/200:k==='tail'?p[k]/100:p[k])+(labels[k]||'%')
  }
  flip($('Pair'),p.linked);flip($('WashOff'),p.off);flip($('BeatOff'),p.bypass)
 }
 function set(v){send('colour',v).then(refresh)}
 function point(k,h,s,link){
  const p=grade.read(),other=k==='a'?'b':'a'
  active=k
  const v={[k]:h,['s'+k]:s,off:false,wash:p.wash||68}
  if(link||p.linked)v[other]=(p[other]+h-p[k]+360)%360
  set(v)
 }
 function xy(e){
  const rect=wheel.getBoundingClientRect()
  return [600*(e.clientX-rect.left)/rect.width-300,600*(e.clientY-rect.top)/rect.height-300]
 }
 const move=e=>{
  if(!drag)return
  const [x,y]=xy(e),distance=Math.hypot(x,y)
  point(drag,distance<3?grade.read()[drag]:(Math.round(Math.atan2(y,x)/rad)+360)%360,Math.min(100,Math.round(distance*100/r)),e.shiftKey)
 }
 wheel.onpointerdown=e=>{
  if(e.button)return
  const [x,y]=xy(e),p=grade.read()
  const dist=k=>{const [u,v]=pos(p,k);return Math.hypot(u-x-300,v-y-300)}
  const a=dist('a'),b=dist('b')
  drag=Math.min(a,b)<43&&Math.abs(a-b)>1?(a<b?'a':'b'):active
  wheel.setPointerCapture(e.pointerId);move(e)
 }
 wheel.onpointermove=move;wheel.onlostpointercapture=()=>{drag=null}
 for(const el of controls)el.oninput=()=>{
  const key=el.dataset.grade,p=grade.read(),v=+el.value
  if(['a','b','sa','sb'].includes(key)){
   const k=key.at(-1);point(k,key===k?v:p[k],key===k?p['s'+k]:v,false)
  }else if(key==='rate')set({rate:v})
  else if(key==='wash')set({wash:v,off:false})
  else set({[key]:v,bypass:false,...(key==='colour'?{off:false}:{})})
 }
 for(const btn of root.querySelectorAll('[data-tone]'))btn.onclick=()=>{active=btn.dataset.tone;refresh()}
 for(const btn of root.querySelectorAll('[data-paint]')){
  const [,a,sa,b,sb]=paints[btn.dataset.paint]
  btn.style.setProperty('--pair','linear-gradient(90deg,'+hue(a,sa)+','+hue(b,sb)+')')
  btn.onclick=()=>set({a,sa,b,sb,wash:grade.read().wash||72,off:false})
 }
 for(const btn of root.querySelectorAll('[data-feel]'))btn.onclick=()=>{
  const [,trigger,mode,sound,zoom,colour,hold,tail]=beats[btn.dataset.feel]
  set({trigger,mode,sound,zoom,colour,hold,tail,bypass:false})
 }
 $('Pair').onclick=()=>set({linked:!grade.read().linked})
 $('Swap').onclick=()=>{const {a,b,sa,sb}=grade.read();set({a:b,b:a,sa:sb,sb:sa,off:false})}
 $('WashOff').onclick=()=>set({off:!grade.read().off})
 $('BeatOff').onclick=()=>set({bypass:!grade.read().bypass})
 const chart=$('Contour').getContext('2d'),trace=new Float32Array(164)
 refresh()
 return (program,playing)=>{
  if(!visible(28)&&!visible(29))return
  if(last!==grade.version)refresh()
  if(visible(28)){
   $('Plain').getContext('2d').drawImage(grade.plain,0,0,240,135)
   $('Washed').getContext('2d').drawImage(program,0,0,240,135)
  }
  if(!visible(29))return
  const p=grade.read(),length=p.hold/200+p.tail/100
  $('LengthRead').textContent=Math.round(60000*length/grade.bpm)+' ms · '+Math.round(grade.bpm)+' BPM'
  const gain=Math.round(200*Math.log10(engine.dynamics.beatGain||1))/10||0
  $('GainRead').textContent=(gain>0?'+':'')+gain.toFixed(1)+' dB'
  trace.copyWithin(0,1);trace[163]=playing?grade.peak:0
  chart.clearRect(0,0,820,134)
  for(let i=0;i<=8;i++){chart.fillStyle=i%2?'#1a2d3a':'#36505d';chart.fillRect(5+i*101,0,2,134)}
  const line=(points,colour)=>{
   chart.beginPath();points.forEach((y,i)=>chart.lineTo(5+i*810/(points.length-1),123-y*110))
   chart.strokeStyle=colour;chart.lineWidth=3;chart.stroke()
  }
  line(Array.from(trace,(_,i)=>{
   const t=Math.max(0,Math.min(1,(4*i/163-p.hold/200)*100/p.tail))
   return (1-t)**2*(1+2*t)
  }),'#ffc083')
  line(trace,'#79efcd')
 }
}
