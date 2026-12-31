// Offline numeric controls. Only stateless, authority-free adapter kernels
// listed here can be selected from SIMON. There is no device or wall clock.
import { DataBoundaryError } from "../../core/data.js";
import { TYPE_NUM, TYPE_BOOL, TYPE_TEXT, typeList, typeRecord,
  type PureFnContract, type PureFnContext, type SimonValue } from "../../core/types.js";
import { checkPortCompatibility, type SignalUnit, type PortSpec } from "../shared/contracts.js";
import { ADAPTER_BY_ID } from "./builtins.js";
import { builtinKernelFor, type KernelContext } from "./execute.js";
import { evaluateModulationRoutes } from "./modulation.js";

const adapters=["midi_to_hz","hz_to_midi","deg_to_rad","rad_to_deg","beat_to_sec","sec_to_beat","bipolar_to_norm"];
export const CONTROL_ADAPTERS=Object.freeze(adapters.map(id=>{
  const {spec}=ADAPTER_BY_ID.get(id)!;
  return Object.freeze({id,from:spec.fromUnit,to:spec.toUnit});
}));
const units:readonly SignalUnit[]=["midi","hz","deg","rad","beat","sec","norm","bipolar","px","ms"];
export const CONTROL_INFO=Object.freeze({units,adapters:CONTROL_ADAPTERS,maxSamples:256,
  tempo:"integer BPM 1..999",authority:"pure offline controls only",
  workflow:["connect.check","connect.convert","connect.route","connect.mix"],
  limits:{inputMagnitude:1000000,smoothingMs:[0,60000],dtMs:[0.001,60000],mixGain:[-4,4]}});

function requireInput(ok:boolean,message:string):asserts ok {
  if(!ok)throw new DataBoundaryError("BAD_INPUT",message);
}
function scalar(v:SimonValue|undefined,name:string,min=-1e6,max=1e6) {
  requireInput(typeof v==="number"&&v>=min&&v<=max,name+" must be in ["+min+", "+max+"]");
  return v;
}
function list(v:SimonValue|undefined,ctx:PureFnContext,min=-1e6,max=1e6) {
  requireInput(Array.isArray(v)&&v.length>0&&v.length<=256,"Provide 1..256 samples");
  ctx.burnFuel(32+80*v.length);
  ctx.alloc(8+24*v.length);
  return v.map((x,i)=>scalar(x,"sample "+i,min,max));
}
function wire(from:SimonValue|undefined,to:SimonValue|undefined,a:SimonValue|undefined,b:SimonValue|undefined){
  const port=(unit:SignalUnit,direction:"in"|"out",rate:number):PortSpec=>({
    name:direction,direction,simonType:TYPE_NUM,signalKind:"control",rate:"control",numericRateHz:rate,
    unit,cardinality:"single",required:true
  });
  const source=units.find(s=>s===from),target=units.find(s=>s===to);
  if(!source||!target)return {ok:false,code:"UNIT",error:"Use "+units.join(", "),suggestions:[]};
  const result=checkPortCompatibility(port(source,"out",scalar(a,"sourceHz")),port(target,"in",scalar(b,"targetHz")));
  return result.ok ? {ok:true,code:"OK",error:"",suggestions:[]} :
    {ok:false,code:result.code,error:result.message,suggestions:[...result.suggestedAdapters]};
}
function context(bpm:number,params:Record<string,number>):KernelContext{
  return {step:0,params,state:{history:[],push(){throw new Error("Stateless controls only");}},
    timebase:{tempoBpm:{n:bpm,d:1},meter:{num:4,den:4,beatUnit:"quarter"},ppq:960,sampleRate:48000,fps:24}};
}
const nums=typeList(TYPE_NUM);
const named=(name:string,type=TYPE_NUM)=>({name,type});
export const CONTROL_FUNCTIONS:readonly PureFnContract[]=[
  {
    name:"connect.check",library:"baby.connect",version:"1",
    params:[named("fromUnit",TYPE_TEXT),named("toUnit",TYPE_TEXT),named("sourceHz"),named("targetHz")],
    returnType:typeRecord({ok:TYPE_BOOL,code:TYPE_TEXT,error:TYPE_TEXT,suggestions:typeList(TYPE_TEXT)}),
    summary:"Check a direct numeric control wire for unit and rate compatibility. Suggestions need explicit adapters. Recheck after each change.",
    impl:([from,to,a,b],ctx)=>{ctx.burnFuel(32);ctx.alloc(6);return wire(from,to,a,b);}
  },
  {
    name:"connect.convert",library:"baby.connect",version:"1",
    params:[named("values",nums),named("adapter",TYPE_TEXT),named("bpm")],returnType:nums,
    summary:"Apply one named adapter to 1..256 values at integer BPM 1..999. "+adapters.join(", ")+".",
    impl:([raw,id,tempo],ctx)=>{
      const adapter=CONTROL_ADAPTERS.find(a=>a.id===id);
      requireInput(!!adapter,"Use "+adapters.join(", "));
      const bpm=scalar(tempo,"bpm",1,999);
      requireInput(Number.isInteger(bpm),"Use whole BPM");
      const kernel=builtinKernelFor("baby.connect.adapter."+adapter.id)!;
      const env=context(bpm,{});
      return Object.freeze(list(raw,ctx).map(v=>{
        if(adapter.from==="midi")scalar(v,"MIDI note",0,127);
        if(adapter.from==="hz")scalar(v,"frequency",1e-12,1e6);
        if(adapter.from==="bipolar")scalar(v,"bipolar",-1,1);
        const out=kernel(new Map([["in",v]]),env).get("out");
        requireInput(typeof out==="number"&&Number.isFinite(out),"Invalid conversion");
        return out;
      }));
    }
  },
  {
    name:"connect.route",library:"baby.connect",version:"1",
    params:[named("values",nums),named("low"),named("high"),named("dtMs"),named("smoothingMs")],
    returnType:nums,
    summary:"Map 1..256 normalised [0,1] samples to an increasing range with optional one-pole smoothing. First sample starts at its mapped value.",
    impl:([raw,lo,hi,delta,smooth],ctx)=>{
      const min=scalar(lo,"low"),max=scalar(hi,"high");
      requireInput(max>min,"high must exceed low");
      const dtMs=scalar(delta,"dtMs",0.001,60000),smoothingMs=scalar(smooth,"smoothingMs",0,60000);
      let smoothing:ReadonlyMap<string,number>=new Map();
      const baseValues=new Map([["output.in",0]]);
      return Object.freeze(list(raw,ctx,0,1).map(v=>{
        const result=evaluateModulationRoutes({order:["input","output"],baseValues,dtMs,smoothing,
          sourceValues:new Map([["input.out",2*v-1]]),
          routes:[{id:"control",source:{nodeId:"input",port:"out"},target:{nodeId:"output",port:"in"},
            mode:"bipolar_scale",depth:1,outRange:{min,max},smoothingMs,clamp:true}]});
        if(!result.ok)throw new DataBoundaryError(result.code,result.message);
        smoothing=result.smoothing;
        return result.values.get("output.in")!;
      }));
    }
  },
  {
    name:"connect.mix",library:"baby.connect",version:"1",
    params:[named("a",nums),named("b",nums),named("gainA"),named("gainB")],returnType:nums,
    summary:"Mix equal-length bipolar lists with explicit gains in [-4,4]. Output clamps to [-1,1].",
    impl:([a,b,ga,gb],ctx)=>{
      const x=list(a,ctx,-1,1);
      requireInput(Array.isArray(b)&&b.length===x.length,"Match list lengths before mixing");
      const kernel=builtinKernelFor("baby.connect.mix_scalar")!;
      const env=context(120,{gainA:scalar(ga,"gainA",-4,4),gainB:scalar(gb,"gainB",-4,4)});
      return Object.freeze(x.map((v,i)=>kernel(new Map([["a",v],["b",scalar(b[i],"b sample",-1,1)]]),env).get("out") as number));
    }
  }
];
