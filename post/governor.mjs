// One sample per second. Unknown sensors stay null. No control of live art or timing.
export class Governor {
 level=0
 good=0
 changes=0
 previous={missed:0,gaps:0,underruns:0,deadlinesMissed:0}
 sample(input){
   const {missed=0,gaps=0,underruns=null,lagMs=0,cpu=null,gpu=null,memoryPressure=null,
     temperatureC=null,throttled=null,decodeBacklog=0,cues=0,deadlinesMissed=null}=input
   const before=this.level
   const critical=(deadlinesMissed??0)>this.previous.deadlinesMissed||gaps>this.previous.gaps || (underruns??0)>this.previous.underruns || throttled===true
   const pressure=critical||input.pictureFault===true||missed>this.previous.missed||lagMs>50||cpu>.85||gpu>.9||memoryPressure>.85||decodeBacklog>4
   this.previous={missed,gaps,underruns:underruns??0,deadlinesMissed:deadlinesMissed??0}
   if(pressure){
     this.level=critical?4:Math.min(4,this.level+1)
     this.good=0
   }else if(++this.good>=5){
     this.level=Math.max(0,this.level-1)
     this.good=0
   }
   const transition=this.level>before?'degraded':this.level<before?'recovering':null
   if(transition)this.changes++
   return Object.freeze({level:this.level,transition,changes:this.changes,pressure,backgroundAllowed:this.level<1,aiAllowed:this.level<2,
     previewDivider:this.level>=3?3:1,uiDivider:this.level>=4?2:1,
     missed,gaps,underruns,lagMs,cpu,gpu,memoryPressure,temperatureC,throttled,decodeBacklog,cues,deadlinesMissed})
 }
}
