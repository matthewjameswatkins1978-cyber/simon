import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LIMITS, type SimonValue } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";
import { BABY_CONNECT_LIBRARY } from "../src/baby/connect/library.js";

function call(name:string,...args:SimonValue[]){
  const fn=BABY_CONNECT_LIBRARY.functions.find(f=>f.name==="connect."+name)!;
  return fn.impl(args,{limits:DEFAULT_LIMITS,burnFuel(){},alloc(){}});
}

test("control cable checks preserve explicit unit and rate boundaries",()=>{
  assert.deepEqual(call("check","hz","hz",20,20),{ok:true,code:"OK",error:"",suggestions:[]});
  assert.deepEqual((call("check","midi","hz",20,20) as {suggestions:string[]}).suggestions,["midi_to_hz"]);
  assert.equal((call("check","hz","hz",20,24) as {code:string}).code,"RATE_MISMATCH");
  assert.equal((call("check","bogus","hz",20,20) as {ok:boolean}).ok,false);
});

test("allowed Connect kernels preserve reference units, tempo and range",()=>{
  assert.deepEqual(call("convert",[57,69,81],"midi_to_hz",120),[220,440,880]);
  assert.deepEqual(call("convert",[440],"hz_to_midi",100),[69]);
  assert.deepEqual(call("convert",[0,1,2],"beat_to_sec",120),[0,0.5,1]);
  assert.deepEqual(call("convert",[1],"sec_to_beat",90),[1.5]);
  assert.deepEqual(call("convert",[180],"deg_to_rad",60),[Math.PI]);
  assert.deepEqual(call("convert",[Math.PI],"rad_to_deg",60),[180]);
  assert.deepEqual(call("convert",[-1,0,1],"bipolar_to_norm",60),[0,0.5,1]);
});
test("routing preserves endpoints, one-pole state, replay and mix limits",()=>{
  assert.deepEqual(call("route",[0,0.5,1],48,72,25,0),[48,60,72]);
  assert.deepEqual(call("route",[0,1],0,1,100,100),[0,1-Math.exp(-1)]);
  assert.deepEqual(call("route",[0,1],0,1,100,100),call("route",[0,1],0,1,100,100));
  assert.deepEqual(call("mix",[1,-1,0],[1,-1,1],1,0.25),[1,-1,0.25]);
});
test("invalid and oversized streams or host adapters cannot execute",()=>{
  for(const f of [()=>call("convert",[69],"audio_envelope_follow",120),
    ()=>call("convert",[0],"hz_to_midi",100),()=>call("convert",[1],"beat_to_sec",0),
    ()=>call("route",[1.1],0,1,1,0),()=>call("route",Array(257).fill(1),0,1,1,0),
    ()=>call("mix",[1],[1,1],1,1)])assert.throws(f,DataBoundaryError);
});
