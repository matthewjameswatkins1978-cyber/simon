import { makeRat } from "../../core/rational.js";
import { validatePattern, type BabyPattern, type BabyStep } from "./groovebox.js";
import { BABY_SOUND_LIMITS, BabySoundError, getFactoryPreset, SEMANTIC_CONTROL_NAMES, type BabySemanticControls } from "./presets.js";

export interface PatternInput {
  readonly id:string;
  readonly seed:number;
  readonly bars?:number;
  readonly stepsPerBar?:number;
  readonly swing?:number;
  readonly tracks:readonly {
    readonly id:string;
    readonly presetId:string;
    readonly lengthSteps?:number;
    readonly channel?:number;
    readonly semantics?:Partial<BabySemanticControls>;
    readonly steps:readonly (Pick<BabyStep,"velocity"|"accent"|"probability"|"ratchet"> &
      {readonly index:number;readonly pitch?:number;readonly durationSteps?:number})[];
  }[];
}
function invalid(message:string):never {throw new BabySoundError("INVALID_PATTERN",message);}
function count(n:number,max:number,name:string){
  if(!Number.isSafeInteger(n)||n<1||n>max)invalid(name+" must be an integer in 1.."+max);
  return n;
}

/** Sparse four-quarter grid. Missing positions are rests, not implicit notes. */
export function makePattern(input:PatternInput):BabyPattern {
  if(!input||!Array.isArray(input.tracks))invalid("Expected tracks");
  count(input.tracks.length,BABY_SOUND_LIMITS.maxTracks,"tracks");
  const grid=count(input.stepsPerBar??16,BABY_SOUND_LIMITS.maxStepsPerPattern,"stepsPerBar");
  const ids=new Set<string>();
  const tracks=input.tracks.map((t:PatternInput["tracks"][number])=>{
    if(!t||typeof t.id!=="string"||!t.id.trim()||ids.has(t.id))invalid("Use unique track IDs");
    ids.add(t.id);
    const preset=getFactoryPreset(t.presetId);
    const length=count(t.lengthSteps??grid,BABY_SOUND_LIMITS.maxStepsPerPattern,t.id+".lengthSteps");
    if(!Array.isArray(t.steps)||t.steps.length>length)invalid(t.id+": expected at most one note per position");
    const steps:BabyStep[]=Array(length).fill(Object.freeze({on:false}));
    for(const note of t.steps){
      const i=note?.index;
      if(!Number.isInteger(i)||i<0||i>=length||steps[i]!.on!==false)invalid(t.id+": duplicate or out-of-range step "+i);
      const duration=count(note.durationSteps??1,BABY_SOUND_LIMITS.maxStepsPerPattern,"durationSteps");
      if(note.accent!==undefined&&typeof note.accent!=="boolean")invalid("accent must be boolean");
      steps[i]=Object.freeze({on:true,step:note.pitch??0,velocity:note.velocity,accent:note.accent,
        ratchet:note.ratchet,probability:note.probability,gateBeats:makeRat(4*duration,grid)});
    }
    for(const [k,v] of Object.entries(t.semantics??{})){
      if(!SEMANTIC_CONTROL_NAMES.includes(k as keyof BabySemanticControls)||typeof v!=="number"||!Number.isFinite(v)||v<0||v>1)
        invalid(t.id+": invalid semantic control "+k);
    }
    return Object.freeze({id:t.id,presetId:preset.id,kind:preset.category==="drums"?"drums" as const:"synth" as const,
      channel:t.channel,lengthSteps:length,steps:Object.freeze(steps),
      ...(t.semantics?{semantics:Object.freeze({...preset.semantics,...t.semantics})}:{})});
  });
  const pattern=Object.freeze({id:input.id,seed:input.seed,bars:input.bars??1,stepsPerBar:grid,
    subdivisionBeats:makeRat(4,grid),swing:input.swing??0,tracks:Object.freeze(tracks)});
  validatePattern(pattern);
  return pattern;
}
