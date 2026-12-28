// Fixed playback port. Baby Sound prepares PCM outside the callback.
// All cursors use the very same audio frame that anchors Connect.
// Two band-limited oscillators, sub and a four-stage resonant low pass.
function saw(t,dt){
 let y=2*t-1
 if(t<dt){const w=t/dt-1;y+=w*w}
 else if(t>1-dt){const w=(t-1)/dt+1;y-=w*w}
 return y
}
class BassVoice{
 constructor(){
  this.phase=this.phase2=this.sub=this.a=this.b=this.c=this.d=this.amp=this.env=this.target=this.vol=0
  this.freq=55;this.last=-1;this.key=null;this.end=0
 }
 strike(note,level,end,slide=false){
  this.target=440*2**((note+12*this.plan.octave-69)/12)
  this.vol=level;this.end=end
  if(!slide||!this.amp){this.freq=this.target;this.env=1}
 }
 live(note,velocity){
  if(!this.plan)return
  if(!velocity){this.key=null;this.end=-1;return}
  this.strike(note,velocity/127*this.plan.level/100,Infinity,this.key!=null);this.key=note
 }
 render(reader,dst,start){
  const p=this.plan
  if(!p)return
  const blend=p.blend*.01,detune=2**(p.detune/4800),sub=p.sub*.01,drive=1+p.drive*.04
  const fall=Math.exp(-1/(48000*(.024+.72*(p.decay*.01)**2)))
  const glide=1-Math.exp(-1/(1+11520*(p.glide*.01)**2))
  const resonance=p.resonance*.035,base=50*2**(p.cutoff*.066)
  let g=0
  for(let j=start;j<dst.length;j++){
   const at=reader.position(currentFrame+j),n=Math.floor(at)
   const step=n-((n&1)&&at-n<p.swing?1:0)
   const length=1+(step&1?-p.swing:p.swing)
   const fraction=(at-step-(step&1?p.swing:0))/length
   const index=step*2+(fraction>=.5?1:0)
   if(index!==this.last){
    this.last=index
    if(this.key==null&&reader.anchor>=0){
     let level=0,twice=false
     for(let z=0;z<p.tracks.length;z++){
      const track=p.tracks[z],value=track[step%track.length]
      if((index&1)&&value>=0)continue
      if(Math.abs(value)>level){level=Math.abs(value);twice=value<0}
     }
     if(level){
      const k=step%p.notes.length
      const tied=p.slides[k]&&(!twice||index&1)
      this.strike(p.notes[k],level,tied?at+length+.015:at+length*(twice?.5:1)*Math.max(.04,p.gate*.01),step>0&&p.slides[(step+p.notes.length-1)%p.notes.length]&&!(index&1))
     }
    }
   }
   this.amp+=((at<this.end?this.vol:0)-this.amp)*(at<this.end?.009:.002)
   if(this.amp<.00001){this.amp=0;continue}
   this.freq+=(this.target-this.freq)*glide
   const dt=Math.min(.24,this.freq/48000)
   this.phase=(this.phase+dt)%1;this.phase2=(this.phase2+dt*detune)%1;this.sub=(this.sub+.5*dt)%1
   const a=saw(this.phase,dt)
   const x=p.shape===1?a-saw((this.phase+.5)%1,dt):p.shape===2?1-4*Math.abs(this.phase-.5):a
   const input=x*(1-blend)+saw(this.phase2,dt*detune)*blend+sub*Math.sin(this.sub*6.2831853)
   this.env*=fall
   if(!(j&7)||!g)g=1-Math.exp(-.0001309*Math.min(6700,base*(1+this.env*p.env*.19)))
   const y=Math.tanh(input*drive-this.d*resonance)
   this.a+=g*(y-this.a);this.b+=g*(this.a-this.b)
   this.c+=g*(this.b-this.c);this.d+=g*(this.c-this.d)
   dst[j]+=this.d*this.amp*.42
  }
 }
}
class GrooveReader extends AudioWorkletProcessor{
 constructor(){
   super()
   this.bass=new BassVoice()
   this.anchor=-1
   this.size=this.previousSize=6000;this.map=null
   this.loops=[null,null,null,null]
   this.old=[null,null,null,null]
   this.fade=0
   this.hits=Array.from({length:16},()=>({row:0,t:0,speed:1,gain:0}))
   this.index=0
   this.samples=[]
   this.voices=Array.from({length:24},()=>({gain:0}))
   this.lastStep=-1;this.layers=[]
   // Harmonic weights, attack, decay to sustain, sustain, release in seconds.
   this.tones=[
     [[1,.21,.07,.12],.004,.45,.17,.13],
     [[1,.34,.18,.09,.04],.15,.65,.83,.42],
     [[1,.67,.48,.05,.16,.08,.04,.14],.009,.12,.91,.055],
     [[1,.12,.43,.09,.22,.05,.07],.002,.12,0,.09],
     [[1,.5,.33,.25,.2,.16,.14,.12,.11,.1],.055,.3,.72,.22],
     [[1,0,.18,.02,.41,0,.12],.006,.64,0,.34]
   ].map(([weights,a,d,s,r])=>({
     table:Float32Array.from({length:2048},(_,i)=>weights.reduce((v,w,h)=>v+w*Math.sin((h+1)*Math.PI*i/1024),0)),
     attack:1/(48000*a),decay:Math.exp(-1/(48000*d)),sustain:s,release:Math.exp(-4/(48000*r))
   }))
   this.port.onmessage=({data})=>{
     if('bass' in data){
       if(!data.bass)this.bass=new BassVoice()
       this.bass.plan=data.bass;return
     }
     if(data.bassKey){this.bass.live(data.key,data.velocity);return}
     if(data.pcm){this.samples[data.id]=data.pcm;return}
     if(data.layers){
       this.layers=data.layers
       for(const v of this.voices)if(v.layer&&!v.live&&v.gain)v.releasing=true
       return
     }
     if(data.part){
       this.part=data.part;this.swing=data.swing*.01
       for(const v of this.voices)if(!v.live&&v.gain)v.releasing=true
       return
     }
     if(data.audition){
       for(const v of this.voices)if(v.live&&(data.key==null||v.key===data.key))v.releasing=true
       if(data.velocity)this.trigger(data,data,true,Infinity,1,data.layer||false)
       return
     }
     if(data.kit){this.kit=data.kit;return}
     if(data.tempo){this.map=data.tempo;return}
     if(data.stop){
       this.bass=new BassVoice();this.lastStep=-1;this.part=null;this.layers=[]
       for(const v of this.voices)v.gain=0
       this.map=null
       this.anchor=-1
       for(const h of this.hits)h.gain=0
       this.loops.fill(null);this.old.fill(null);this.fade=0
     }else if(data.loops){
       this.previousSize=this.size;this.size=data.stepSize||6000
       this.old=this.loops
       this.loops=data.loops
       this.fade=this.anchor<0?0:192
       this.anchor=data.anchor
       this.port.postMessage(1)
     }else if(data.hit&&(this.anchor>=0||data.manual)){
       if(data.row===3&&this.bass.plan){
        this.bass.strike(33+12*Math.log2(data.speed),data.gain,this.position(currentFrame)+1);return
       }
       const h=this.hits[this.index++%16]
       h.row=data.row;h.t=0;h.gain=data.gain;h.speed=data.speed
     }
   }
 }
 trigger(note,part,live,end,level=1,layer=false){
   let v=this.voices[0]
   for(const x of this.voices){
     if(!x.gain){v=x;break}
     if(x.gain*x.env<v.gain*v.env)v=x
   }
   v.output=layer?7+layer:part.voice===6?10:4;v.layer=!!layer;v.live=live;v.end=end;v.key=note.key;v.tone=this.tones[part.voice]
   v.phase=v.env=0;v.attacking=true;v.releasing=false
   v.speed=2048*440/48000*2**((note.key-69)/12)
   v.gain=.115*level*part.level/100*note.velocity/127
   v.pcm=null
   if(part.voice!==6)return
   const s=part.sample,pcm=this.samples[s?.id]
   if(!pcm){v.gain=0;return}
   const index=((note.key-60)%16+16)%16
   const width=(s.hi-s.lo)/(s.slices?16:1)
   const start=s.lo+(s.slices?index*width:0)
   v.lo=Math.floor(start*pcm.length/1000)
   v.hi=Math.min(pcm.length,Math.floor((start+width)*pcm.length/1000))
   if(v.hi-v.lo<2){v.gain=0;return}
   v.pcm=pcm;v.loop=s.loop;v.grit=s.grit;v.filtered=0
   v.speed=(s.slices?1:2**((note.key-s.root)/12))*(s.reverse?-1:1)
   v.phase=s.reverse?v.hi-1:v.lo
   v.tone=this.tones[2]
   v.gain*=1.8
   if(v.gain)this.port.postMessage({sampleHit:note.velocity/127,frame:currentFrame})
 }
 readVoice(v){
   const p=v.phase,i=Math.floor(p),a=v.pcm[i]
   let x=a+(v.pcm[Math.min(i+1,v.hi-1)]-a)*(p-i)
   if(v.grit){
     v.filtered+=.32*(Math.round(x*2048)/2048-v.filtered)
     x=v.filtered
   }
   const edge=Math.min(p-v.lo,v.hi-p-1)
   x*=Math.max(0,Math.min(1,edge/Math.min(64,(v.hi-v.lo)/4)))
   v.phase+=v.speed
   if(v.phase>=v.hi||v.phase<v.lo){
     if(!v.loop)v.gain=0
     else{
       const n=v.hi-v.lo
       v.phase=v.lo+((v.phase-v.lo)%n+n)%n
     }
   }
   return x
 }
 position(frame){
   const m=this.map
   if(!m)return (frame-this.anchor)/6000
   const dt=frame/48000-m.at
   return 8*Math.max(0,m.pos+dt*m.bpm/120+m.delta*Math.min(1,Math.max(0,dt/m.span)))
 }
 chords(dst,start,out){
   for(let j=start;j<dst.length;j++){
     const at=this.position(currentFrame+j),i=Math.floor(at)
     const step=i-((i&1)&&at-i<this.swing?1:0)
     if(this.anchor>=0&&this.part&&step!==this.lastStep){
       this.lastStep=step
       const chord=this.part.steps[step%16]
       for(let k=0;k<chord.notes.length;k++)this.trigger(chord.notes[k],this.part,false,step+chord.gate)
       for(let n=0;n<this.layers.length;n++){
        const layer=this.layers[n]
        if(!layer)continue
        const level=layer.levels[step%layer.levels.length]*(layer.velocityLoop?layer.velocityLoop[step%layer.velocityLoop.length]/100:1)
        const gate=layer.gateLoop?layer.gateLoop[step%layer.gateLoop.length]:layer.gate
        if(!level)continue
        const notes=layer.notes[step%layer.notes.length]
        if(layer.mode===2)this.trigger(notes[step%notes.length],layer,false,step+gate,level,n+1)
        else for(let k=0;k<notes.length;k++)this.trigger(notes[k],layer,false,step+gate,level,n+1)
       }
     }
     let mix=0
     for(let k=0;k<this.voices.length;k++){
       const v=this.voices[k]
       if(!v.gain)continue
       const t=v.tone
       if(v.releasing||step>=v.end){
         v.env*=t.release
         if(v.env<.0001)v.gain=0
       }else if(v.attacking){
         v.env+=t.attack
         if(v.env>=1)v.attacking=false
       }else v.env=t.sustain+(v.env-t.sustain)*t.decay
       const value=v.gain*v.env*(v.pcm?this.readVoice(v):t.table[v.phase|0])
       if(v.output!==4&&out?.[v.output])out[v.output][0][j]+=value
       else mix+=value
       if(v.pcm)continue
       v.phase+=v.speed
       if(v.phase>=2048)v.phase-=2048
     }
     dst[j]=mix
   }
 }
 sample(buf,steps,size){
   if(!buf)return 0
   if(Array.isArray(buf)){
     let mix=0
     for(let j=0;j<buf.length;j++)mix+=this.sample(buf[j],steps,size)
     return mix/Math.sqrt(buf.length||1)
   }
   const k=(steps*size)%buf.length,i=Math.floor(k)
   return buf[i]+(buf[(i+1)%buf.length]-buf[i])*(k-i)
 }
 process(_,out){
   const idle=this.anchor<0
   const n=out[0][0].length,pos=idle?0:currentFrame-this.anchor
   if((this.part||idle)&&out[4]?.[0])this.chords(out[4][0],Math.max(0,-pos),out)
   for(let row=0;!idle&&row<this.loops.length;row++){
     const dst=out[row<4?row:row+1][0],a=this.loops[row],b=this.old[row]
     if(!a&&!b)continue
     for(let j=Math.max(0,-pos);j<n;j++){
       const steps=this.position(currentFrame+j)
       const x=this.sample(a,steps,this.size)
       dst[j]=j<this.fade?x+(this.sample(b,steps,this.previousSize)-x)*(this.fade-j)/192:x
     }
   }
   if(this.bass.plan)this.bass.render(this,out[3][0],Math.max(0,-pos))
   if(this.fade>0){
     this.fade=Math.max(0,this.fade-n)
     if(!this.fade)this.old.fill(null)
   }
   for(let i=0;i<16;i++){
     const h=this.hits[i]
     if(!h.gain)continue
     const src=this.kit[h.row],dst=out[h.row<4?h.row:h.row+1][0]
     for(let j=0;j<n;j++){
       const k=Math.floor(h.t)
       if(k>=src.length-1){h.gain=0;break}
       dst[j]+=h.gain*(src[k]+(src[k+1]-src[k])*(h.t-k))
       h.t+=h.speed
     }
   }
   return true
 }
}
registerProcessor('post-groove',GrooveReader)
// A silent observer branch. The source feeds the program gain directly.
class Meter extends AudioWorkletProcessor {
 constructor(options){
   super()
   this.room=!!options?.processorOptions?.room
   this.port.onmessage=({data})=>{
     if(data.map)this.map=data.map
     if(data.grab)this.grab=data.grab
     if(data.cancel)this.grab=null
   }
 }
 captureBar(x,right){
   const m=this.map,g=this.grab
   for(let i=0;i<x.length;i++){
     const dt=(currentFrame+i)/48000-m.at
     const b=2*(m.pos+dt*m.bpm/120+m.delta*Math.min(1,Math.max(0,dt/m.span)))
     if(b<g.target)continue
     if(b>=g.target+4||g.length>=g.pcm.length){
       this.grab=null
       this.port.postMessage({grab:g},[g.pcm.buffer])
       return
     }
     g.pcm[g.length++]=(x[i]+right[i])*.5
   }
 }
 // A short low-frequency envelope catches kick attacks between video frames.
 low=0; right=0; energy=0; count=0; floor=0; prior=0; nextHit=0
 last=-1; gaps=0; blocks=0; silent=0; peak=0; missing=0; repeated=0
 lastDelta=0; lastAt=0; longest=0; empty=0; active=false
 warm=false; stable=0; expected=-1; startupGaps=0; startupFrames=0
 process(inputs,outputs){
   const channels=inputs[0], x=channels[0]
   // The first device callbacks can arrive in a burst. Observe them with
   // no source connected. Never discard a discontinuity during playback.
   if(!this.warm&&outputs?.[0]?.[0]){
     const n=outputs[0][0].length
     if(this.expected>=0&&currentFrame!==this.expected){
       this.startupGaps++;this.startupFrames+=Math.abs(currentFrame-this.expected)
       this.stable=0
     }
     this.expected=currentFrame+n
     this.stable+=n
     if(this.stable>=2048){
       this.warm=true
       this.port.postMessage({ready:true,startupGaps:this.startupGaps,startupFrames:this.startupFrames,frame:currentFrame})
     }
   }
   if(!x){
     this.last=-1;this.active=false
     this.right=this.low=this.energy=this.count=this.floor=this.prior=this.nextHit=0
     return true
   }
   const delta=this.last<0?0:currentFrame-this.last
   if(delta!==0){
     this.gaps++
     this.lastDelta=delta;this.lastAt=currentFrame
     if(delta>0)this.missing+=delta
     else this.repeated-=delta
     this.longest=Math.max(this.longest,Math.abs(delta))
   }
   this.last=currentFrame+x.length
   let peak=0
   for(let c=0;c<channels.length;c++){
     const a=channels[c]
     for(let i=0;i<a.length;i++)peak=Math.max(peak,Math.abs(a[i]))
   }
   // Fixed 48 kHz host. 512 samples per window, 190 ms retrigger guard.
   const right=channels[1]||x
   if(this.grab&&this.map)this.captureBar(x,right)
   for(let i=0;i<x.length;i++){
     this.right+=.023*(right[i]-this.right)
     this.low+=.023*(x[i]-this.low)
     this.energy+=Math.max(this.low*this.low,this.right*this.right)
     if(++this.count===512){
       const e=this.energy/512,at=currentFrame+i
       if(at>=this.nextHit&&e>(this.room?.000003:.00008)&&e>this.floor*2.1&&e>this.prior*1.55){
         this.nextHit=at+9120
         this.port.postMessage({hit:at})
       }
       this.floor+=.055*(e-this.floor)
       this.prior=e;this.count=this.energy=0
     }
   }
   if(peak)this.active=true
   else if(this.active)this.silent++
   this.peak=Math.max(peak,this.peak)
   this.blocks++
   if(this.blocks%375===0||delta!==0)this.port.postMessage({
     blocks:this.blocks,gaps:this.gaps,silent:this.silent,peak:this.peak,frame:currentFrame,
     quantum:x.length,missing:this.missing,repeated:this.repeated,lastDelta:this.lastDelta,
     lastAt:this.lastAt,longest:this.longest,startupGaps:this.startupGaps,startupFrames:this.startupFrames
   })
   return true
 }
}
registerProcessor('meter',Meter)

// The return is downstream of both inputs. No pass ever records its own playback.
// One bar at 60 BPM in beat coordinates. Interpolate across clock-rate changes.
class TapeDeck extends AudioWorkletProcessor{
 constructor(){
   super()
   this.bank=[];this.slot=0
   this.n=192000;this.origin=0;this.mask=0
   this.layers=Array.from({length:4},()=>new Float32Array(this.n))
   this.count=0;this.run=false;this.mix=0;this.level=.7;this.speed=1
   this.port.onmessage=({data:d})=>{
     if(d.map){this.map=d.map;this.run=true}
     if(d.read){
       const {i,k,offset,id}=d.read
       const track=(i===this.slot?this.layers:this.bank[i])?.[k]
       const chunk=track?.slice(offset,offset+32768)
       this.port.postMessage({id,chunk},chunk?[chunk.buffer]:[])
       return
     }
     if(d.finishImport&&this.launch?.incoming)this.select(this.launch)
     if(d.incoming){
       const a=d.launch
       this.bank[this.slot]=this.layers
       a.layers=d.incoming[a.index]
       a.incoming=d.whole?d.incoming:this.bank.slice()
       a.incoming[a.index]=a.layers
       if(d.instant)this.select(a)
       else this.launch=a
       return
     }
     if(d.getSet){
       this.bank[this.slot]=this.layers
       this.port.postMessage({tracks:d.getSet.map((count,i)=>count?this.bank[i].slice(0,count):[])})
     }
     if(d.set){
       this.bank=d.set.map((tracks,i)=>{
         if(!tracks.length)return null
         while(tracks.length<4)tracks.push(new Float32Array(tracks[0].length))
         return tracks
       })
       const a=d.current
       a.layers=this.bank[a.index]?.[0].length===a.n?this.bank[a.index]:Array.from({length:4},()=>new Float32Array(a.n))
       this.select(a)
     }
     if(d.launch){
       this.bank[this.slot]=this.layers
       const a=d.launch
       a.layers=this.bank[a.index]?.[0].length===a.n?this.bank[a.index]:Array.from({length:4},()=>new Float32Array(a.n))
       if(d.instant)this.select(a)
       else this.launch=a
     }
     if(d.unqueue)this.launch=null
     if(d.stop){if(this.launch?.incoming)this.select(this.launch);this.launch=null;this.origin=0;this.run=false;this.take=null;this.mix=0}
     if(d.bars){
       const n=d.bars*192000
       if(n!==this.n){
         this.n=n
         this.layers=Array.from({length:4},()=>new Float32Array(n))
       }
     }
     if(d.mask!=null)this.mask=d.mask
     if(d.origin!=null)this.origin=d.origin
     if(d.snapshot)this.port.postMessage({tracks:this.layers.slice(0,this.count)})
     if(d.restore){
       this.origin=0;this.count=d.restore.length
       for(let i=0;i<this.count;i++)this.layers[i]=d.restore[i]
     }
     if(d.arm)this.take={...d.arm,next:0,last:0}
     if(d.cancel)this.take=null
     if(d.count!=null)this.count=d.count
     if(d.speed!=null)this.speed=d.speed
     if(d.level!=null)this.level=d.level
     if(d.bypass!=null)this.bypass=d.bypass
   }
 }
 select(a){
   if(a.incoming)this.bank=a.incoming
   this.slot=a.index;this.layers=a.layers;this.count=a.count
   this.n=a.n;this.mask=a.mask;this.speed=a.speed;this.level=a.level
   this.origin=a.origin;this.bypass=a.bypass;this.launch=null
 }
 wet(s){
   const all=(1<<s.count)-1
   return !s.bypass&&(s.mask&all)!==all?s.level:0
 }
 play(s,b){
   const phase=(b-s.origin)*s.speed*48000/s.n
   const p=(phase-Math.floor(phase))*s.n,j=Math.floor(p)
   let active=0,sum=0
   for(let k=0;k<s.count;k++){
     if(s.mask&(1<<k))continue
     const l=s.layers[k]
     sum+=l[j]+(l[(j+1)%s.n]-l[j])*(p-j)
     active++
   }
   return sum*Math.min(1,p/128,(s.n-p)/128)/Math.sqrt(active||1)
 }
 process(inputs,outputs){
   const x=inputs[0],keys=inputs[1]?.[0],out=outputs[0],m=this.map,n=this.n
   for(let i=0;i<out[0].length;i++){
     let y=0,monitor=0,wet=this.run?this.wet(this):0
     if(this.run&&m&&(this.count||this.take||this.launch)){
       const dt=(currentFrame+i)/48000-m.at
       const b=2*(m.pos+dt*m.bpm/120+m.delta*Math.min(1,Math.max(0,dt/m.span)))
       const t=this.take
       if(t&&b>=t.start){
         const layer=this.layers[this.count],p=(b-t.start)*48000
         const a=t.keys?(keys?.[i]||0):((x[0]?.[i]||0)+((x[1]||x[0])?.[i]||0))*.5
         if(t.keys)monitor=a
         const first=t.next
         while(t.next<=p&&t.next<n){
           layer[t.next]=first===0?a:t.last+(a-t.last)*(t.next-first+1)/(Math.floor(p)-first+1)
           t.next++
         }
         t.last=a
         if(p>=n){
           this.count++;this.take=null
           this.port.postMessage({done:t.id})
         }
       }
       const a=this.launch
       if(a&&b>=a.origin){
         const t=a.fade?Math.min(1,(b-a.origin)/a.fade):1
         const from=(1-t)*wet,to=t*this.wet(a)
         wet=from+to
         if(wet)y=(from*this.play(this,b)+to*this.play(a,b))/wet
         if(t===1)this.select(a)
       }else if(this.count)y=this.play(this,b)
     }
     this.mix+=(wet-this.mix)*.006
     for(let c=0;c<out.length;c++)out[c][i]=((x[c]||x[0])?.[i]||0)*(1-this.mix)+(y+monitor)*this.mix
   }
   return true
 }
}
registerProcessor('post-tape',TapeDeck)

// Stereo-linked feed-forward compressor. No look-ahead or delay in the dry branch.
// The high-pass is confined to the detector. Both channels get the same envelope.
class Juice extends AudioWorkletProcessor{
 constructor(options){
  super()
  this.loL=this.loR=this.power=this.gr=this.count=this.peak=this.crest=0
  this.g=1
  this.configure(options.processorOptions)
  this.wet=this.mix;this.heat=this.drive
  this.pulse=null;this.clock=null;this.lastHit=-1e6;this.grid=-1;this.beatGain=1
  this.fast=0;this.slow=0;this.envelope=0;this.crest=0
  this.port.onmessage=({data})=>{
   if(data.pulse){
    if(this.pulse?.trigger!==data.pulse.trigger){this.grid=-1;this.lastHit=-1e6}
    this.pulse=data.pulse
   }else if('clock' in data){
    this.clock=data.clock
    if(!this.clock){this.lastHit=-1e6;this.grid=-1;this.fast=this.slow=this.crest=this.envelope=0}
   }else this.configure(data)
  }
 }
 configure(p){
  const mode=p.flavour,amount=p.glue*.01
  this.mix=p.dry?0:p.blend*.01
  this.drive=p.drive*[.014,.019,.029][mode]
  this.hp=1-Math.exp(-2*Math.PI*2*p.hpf/sampleRate)
  this.attack=1-Math.exp(-8/(sampleRate*[.022,.034,.007][mode]))
  this.release=1-Math.exp(-8/(sampleRate*[.16,.085,.19][mode]))
  this.threshold=-15-22*amount
  this.slope=amount/(amount+[.42,.23,.13][mode])
  this.powerRate=1-Math.exp(-1/(sampleRate*.004))
 }
 process(inputs,outputs){
  const x=inputs[0],y=outputs[0],left=x[0],right=x[1]||left
  const p=this.pulse,m=this.clock,kick=inputs[1]?.[0]
  const active=p&&m&&!p.bypass
  const interval=active?2**Math.min(2,p.trigger):1
  const start=active?currentFrame/sampleRate-m.at:-1
  const depth=active?p.sound*.01:0
  const hold=active?p.hold*.005:0,tail=active?p.tail*.01:1
  for(let i=0;i<y[0].length;i++){
   const l=left?.[i]||0,r=right?.[i]||0
   this.loL+=this.hp*(l-this.loL);this.loR+=this.hp*(r-this.loR)
   const a=this.hp?l-this.loL:l,b=this.hp?r-this.loR:r
   this.power+=this.powerRate*(Math.max(a*a,b*b)-this.power)
   if((i&7)===0){
    const over=10*Math.log10(this.power+1e-16)-this.threshold
    const target=this.slope*(over<=-4?0:over>=4?over:(over+4)**2/16)
    // Longer recovery for sustained material. Short hits breathe back sooner.
    this.gr+=(target-this.gr)*(target>this.gr?this.attack:this.release/(1+.09*this.gr))
    this.target=10**(-this.gr/20)
   }
   this.wet+=.004*(this.mix-this.wet);this.heat+=.004*(this.drive-this.heat)
   this.g+=.11*(this.target-this.g)
   const wet=this.wet<1e-7?0:this.wet
   const u=this.g*l,v=this.g*r,d=this.heat*this.heat
   // Smooth odd-harmonic soft saturation, unity slope at zero.
   // Shared transport phase, in quarter notes. Onset modes use the actual kick or tape mix.
   let gain=1
   if(active&&start+i/sampleRate>=0){
    const dt=start+i/sampleRate
    const beat=2*(m.pos+dt*m.bpm/120+m.delta*Math.min(1,dt/m.span))
    if(p.trigger<3){
     const grid=Math.floor(beat/interval)
     if(grid!==this.grid){this.lastHit=grid*interval;this.grid=grid}
    }else{
     const sample=p.trigger===3?Math.abs(kick?.[i]||0):Math.max(Math.abs(l),Math.abs(r))
     this.fast+=.012*(sample-this.fast);this.slow+=.00028*(sample-this.slow)
     if(this.fast>.008&&this.fast>this.slow*2.1&&beat-this.lastHit>.30)this.lastHit=beat
    }
    const t=Math.max(0,Math.min(1,(beat-this.lastHit-hold)/tail))
    this.envelope=(1-t)*(1-t)*(1+2*t)
    this.crest=Math.max(this.crest,this.envelope)
    if(depth&&this.lastHit>=0)gain=p.mode===1?1-.78*depth*this.envelope:1+depth*(.73*this.envelope-.5)
   }else this.envelope=0
   this.beatGain+=(gain-this.beatGain)*.008
   const outL=(l+wet*(u/Math.sqrt(1+d*u*u)-l))*this.beatGain
   const outR=(r+wet*(v/Math.sqrt(1+d*v*v)-r))*this.beatGain
   y[0][i]=outL;y[1][i]=outR
   this.peak=Math.max(this.peak,Math.abs(outL),Math.abs(outR))
  }
  this.count+=y[0].length
  if(this.count>=sampleRate/24){
   this.port.postMessage({pulse:this.crest,beatGain:this.beatGain,peak:this.peak,reduction:-20*Math.log10(1-this.wet+this.wet*this.g)})
   this.count=this.peak=0
  }
  return true
 }
}
registerProcessor('post-juice',Juice)
