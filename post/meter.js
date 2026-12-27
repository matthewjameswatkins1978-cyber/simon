// A silent observer branch. The source feeds the program gain directly.
class Meter extends AudioWorkletProcessor {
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
   if(!x){this.last=-1;this.active=false;return true}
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
