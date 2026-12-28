export const channels=['Drums','Bass','Keys','Sampler','Layer A','Layer B','Resonator','Backing']
export const types=['Room','Hall','Delay','Tape echo','Chorus','Flanger']
export const divisions=[.25,.5,.75,1,1.5,2]
export const juice=()=>({flavour:0,glue:32,drive:22,hpf:40,blend:80,dry:false})
export const initialMix=()=>({
 glue:juice(),
 channels:channels.map(()=>({volume:100,pan:50,mute:false,solo:false,sends:[0,0,0]})),
 slots:[1,2,4].map(type=>({type,level:50,amount:38,division:2,bypass:false})),master:100
})
const index=(i,n)=>Number.isInteger(i)&&i>=0&&i<n
const pct=v=>index(v,101)
export function validMixer(v){
 if(!v)return false
 const {channel,slot,key,value}=v
 if(key==='flavour')return index(value,3)
 if(key==='dry')return typeof value==='boolean'
 if(['glue','drive','hpf','blend'].includes(key))return pct(value)
 if(key==='master')return pct(value)
 if(key==='send')return index(channel,8)&&index(slot,3)&&pct(value)
 if(['pan','volume','mute','solo'].includes(key))return index(channel,8)&&(['mute','solo'].includes(key)?typeof value==='boolean':pct(value))
 return index(slot,3)&&(key==='type'?index(value,types.length):key==='division'?index(value,6):key==='bypass'?typeof value==='boolean':['level','amount'].includes(key)&&pct(value))
}
export const validMix=m=>!!m&&!!m.glue&&Object.keys(juice()).every(key=>validMixer({key,value:m.glue[key]}))&&pct(m.master)&&Array.isArray(m.channels)&&m.channels.length===8&&m.channels.every(c=>c&&pct(c.volume)&&pct(c.pan)&&typeof c.mute==='boolean'&&typeof c.solo==='boolean'&&Array.isArray(c.sends)&&c.sends.length===3&&c.sends.every(pct))&&Array.isArray(m.slots)&&m.slots.length===3&&m.slots.every(s=>s&&index(s.type,6)&&pct(s.level)&&pct(s.amount)&&index(s.division,6)&&typeof s.bypass==='boolean')

export function mixer(a,bus,sources,master){
 let compressor,last='',dynamics={peak:0,reduction:0},pulse
 function configure(){
  const key=JSON.stringify(mix.glue)
  if(compressor&&last!==key){last=key;compressor.port.postMessage(mix.glue)}
 }
 let mix=initialMix(),revision=0,bpm=120
 const set=(p,value,t=.009)=>p.setTargetAtTime(value,a.currentTime,t)
 const gain=value=>{const n=a.createGain();n.gain.value=value;return n}
 const taps=[],samples=new Float32Array(1024)
 function meter(n){
  const tap=a.createAnalyser();tap.fftSize=samples.length;n.connect(tap);taps.push(tap)
 }
 const impulses=[]
 function impulse(type){
  if(impulses[type])return impulses[type]
  const length=Math.floor(a.sampleRate*(type?2.7:.64)),buf=a.createBuffer(2,length,a.sampleRate)
  let seed=703
  for(let c=0;c<2;c++){
   const d=buf.getChannelData(c)
   for(let i=Math.floor(.012*a.sampleRate);i<length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    d[i]=(seed/2147483648-1)*(1-i/length)**3
   }
  }
  return impulses[type]=buf
 }
 function processor(input,output,type){
  const wet=gain(0),tone=a.createBiquadFilter()
  tone.type='lowpass';tone.Q.value=-3
  wet.connect(output);set(wet.gain,1)
  let update,osc,feedback
  if(type<2){
   const verb=a.createConvolver();verb.buffer=impulse(type)
   input.connect(verb);verb.connect(tone);tone.connect(wet)
   update=s=>set(tone.frequency,16000*Math.pow(.06,s.amount/100))
   return {type,update,dispose(){input.disconnect(verb);set(wet.gain,0);setTimeout(()=>wet.disconnect(),90)}}
  }
  const delay=a.createDelay(4)
  input.connect(delay);delay.connect(tone);tone.connect(wet)
  if(type<4){
   feedback=gain(0);tone.connect(feedback);feedback.connect(delay)
   tone.frequency.value=type===2?16000:2800
   update=s=>{
    set(delay.delayTime,Math.min(3.9,60/bpm*divisions[s.division]),.024)
    set(feedback.gain,.8*s.amount/100)
   }
  }else{
   const depth=gain(0)
   osc=a.createOscillator();osc.frequency.value=type===4?.83:.24
   delay.delayTime.value=type===4?.019:.004
   osc.connect(depth);depth.connect(delay.delayTime);osc.start()
   tone.frequency.value=12000
   update=s=>set(depth.gain,(type===4?.009:.0037)*s.amount/100)
  }
  return {type,update,dispose(){
   input.disconnect(delay);set(wet.gain,0)
   setTimeout(()=>{osc?.stop();feedback?.disconnect();wet.disconnect()},90)
  }}
 }
 const slots=mix.slots.map(()=>{const input=gain(1),output=gain(0);output.connect(bus);return {input,output}})
 const strips=sources.map(nodes=>{
  const fader=gain(1),pan=a.createStereoPanner()
  nodes.forEach(n=>{n.disconnect(bus);n.connect(fader)})
  fader.connect(pan);pan.connect(bus);meter(pan)
  const sends=slots.map(s=>{const n=gain(0);pan.connect(n);n.connect(s.input);return n})
  return {fader,pan,sends}
 })
 slots.forEach(s=>meter(s.output));meter(master)
 function sync(reset=false){
  const solo=mix.channels.some(c=>c.solo)
  mix.channels.forEach((c,i)=>{
   const n=strips[i]
   set(n.fader.gain,c.mute||solo&&!c.solo?0:(c.volume/100)**2)
   set(n.pan.pan,(c.pan-50)/50)
   c.sends.forEach((v,j)=>set(n.sends[j].gain,v/100))
  })
  mix.slots.forEach((s,i)=>{
   const n=slots[i]
   if(reset||n.fx?.type!==s.type){n.fx?.dispose();n.fx=processor(n.input,n.output,s.type)}
   n.fx.update(s);set(n.output.gain,s.bypass?0:s.level/100)
  })
  set(master.gain,(mix.master/100)**2)
  configure();revision++
 }
 sync()
 return {
  init(input){
   if(compressor)return
   compressor=new AudioWorkletNode(a,'post-juice',{numberOfInputs:2,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:mix.glue})
   if(pulse)compressor.port.postMessage({pulse})
   sources[0][0].connect(compressor,0,1)
   compressor.port.onmessage=e=>{dynamics=e.data}
   compressor.onprocessorerror=()=>{
    input.disconnect(compressor);compressor.disconnect();input.connect(master)
    dynamics={peak:0,reduction:0,failed:true}
   }
   input.disconnect(master);input.connect(compressor);compressor.connect(master)
   configure()
  },
  pulse(settings){pulse=settings;compressor?.port.postMessage({pulse})},
  clock(map){compressor?.port.postMessage({clock:map})},
  get dynamics(){return dynamics},
  read:()=>structuredClone(mix),get revision(){return revision},
  levels:draw=>taps.map((n,i)=>{n.getFloatTimeDomainData(samples);draw?.(i,samples);let peak=0;for(const v of samples)peak=Math.max(peak,Math.abs(v));return peak}),
  tempo(value){if(value>0&&bpm!==value){bpm=value;slots.forEach((n,i)=>n.fx.update(mix.slots[i]))}},
  clear(){compressor?.port.postMessage({clock:null});sync(true)},
  restore(v=initialMix()){if(!validMix(v))throw Error('Invalid mixer');mix=structuredClone(v);sync(true)},
  command(v){
   if(!validMixer(v))throw Error('Invalid mixer control')
   const {key,value,slot,channel}=v
   if(Object.hasOwn(juice(),key))mix.glue[key]=value
   else if(key==='master')mix.master=value
   else if(key==='send')mix.channels[channel].sends[slot]=value
   else if(['volume','pan','solo','mute'].includes(key))mix.channels[channel][key]=value
   else mix.slots[slot][key]=value
   sync()
  }
 }
}
