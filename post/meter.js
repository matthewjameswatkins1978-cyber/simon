// A silent observer branch. The source feeds the program gain directly.
class Meter extends AudioWorkletProcessor {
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
   for(let i=0;i<x.length;i++){
     this.right+=.023*(right[i]-this.right)
     this.low+=.023*(x[i]-this.low)
     this.energy+=Math.max(this.low*this.low,this.right*this.right)
     if(++this.count===512){
       const e=this.energy/512,at=currentFrame+i
       if(at>=this.nextHit&&e>.00008&&e>this.floor*2.1&&e>this.prior*1.55){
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
