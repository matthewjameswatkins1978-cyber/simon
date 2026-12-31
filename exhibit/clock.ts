import {TYPE_NUM, type PureFnContract} from "../src/core/types.js";
import {DataBoundaryError} from "../src/core/data.js";

function time(name:string, args:string[], summary:string, f:(...xs:number[])=>number):PureFnContract {
  return {name:"clock."+name, library:"std.clock", version:"1", summary,
    params:args.map(name=>({name,type:TYPE_NUM})), returnType:TYPE_NUM,
    impl(values,ctx){
      ctx.burnFuel(1);
      const xs=values as readonly number[];
      if(xs.some((x,i)=>!Number.isFinite(x)||x<0||x>Number.MAX_SAFE_INTEGER||
        (args[i]==="period_ms" && x===0)))
        throw new DataBoundaryError("INVALID_ARGUMENT","Use non-negative finite milliseconds and a positive period.");
      const result=f(...xs);
      if(!Number.isFinite(result)||result>Number.MAX_SAFE_INTEGER)
        throw new DataBoundaryError("INVALID_ARGUMENT","Clock overflow");
      return result;
    }};
}

export const clockFunctions=[
  time("elapsed_ms",["now_ms","start_ms"],"Elapsed milliseconds, clamped before start.",(n,s)=>Math.max(0,n-s)),
  time("countdown_ms",["elapsed_ms","duration_ms"],"Milliseconds left, stopping at zero.",(t,d)=>Math.max(0,d-t)),
  time("loop_ms",["elapsed_ms","period_ms"],"Position in a repeating interval in milliseconds.",(t,p)=>t%p),
  time("phase",["elapsed_ms","period_ms"],"Fraction through this cycle in [0,1).",(t,p)=>t%p/p),
  time("pause_ms",["elapsed_ms","at_ms"],"Freeze at the given elapsed millisecond.",Math.min),
  time("seek_ms",["elapsed_ms","anchor_ms","target_ms"],"At anchor jump to target, then continue from there.",(t,a,x)=>t<a?t:x+(t-a))
];

export const clockLibrary={id:"std.clock",version:"1",functions:clockFunctions};
