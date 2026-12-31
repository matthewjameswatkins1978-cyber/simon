import test from "node:test";
import assert from "node:assert/strict";
import { analyse, develop, contracts } from "../exhibit/darkroom.js";

const data=new Uint8ClampedArray([0,0,0,0,128,128,128,255,255,255,255,255]);
const frame={width:3,height:1,data};
const recipe=(steps:string)=>"on render() -> list<action> { ["+steps+"] }";
const apply=(steps:string)=>develop(recipe(steps),frame);

test("darkroom histogram ignores transparent pixels",()=>{
  const stats=analyse(frame);
  assert.equal(stats.count,2);
  assert.equal(stats.low,128);
  assert.equal(stats.high,255);
  assert.equal(stats.histogram[128],1);
});
test("exposure is linear and leaves original bytes untouched",()=>{
  const original=data.slice();
  const result=apply("photo.expose(1)");
  assert.deepEqual(Array.from(result.frame!.data.slice(4,8)),[176,176,176,255]);
  assert.deepEqual(data,original);
  assert.equal(result.actions?.length,1);
});
test("ellipse masks isolate edits and clear resets the selection",()=>{
  const r=apply('photo.mask(0.5,0.5,0.2,1,0),photo.expose(-2),photo.clear(),photo.expose(-1)');
  assert.equal(r.frame!.data[8],188);
  assert.ok(r.frame!.data[4]!<80);
});
test("grain is repeatable and recipe order matters",()=>{
  const a=apply("photo.grain(0.6,12),photo.expose(-1)");
  assert.deepEqual(a.frame,apply("photo.grain(0.6,12),photo.expose(-1)").frame);
  assert.notDeepEqual(a.frame,apply("photo.expose(-1),photo.grain(0.6,12)").frame);
});
test("bad actions and out of range arguments fail closed",()=>{
  for(const steps of ["photo.expose(8)","photo.etch(0,\"#000000\",\"#ffffff\")","photo.grain(1,0.5)","console.log(1)",Array(13).fill("photo.auto(1)").join(",")]){
    const result=apply(steps);
    assert.notEqual(result.status,"ok");
    assert.equal(result.frame,undefined);
  }
  assert.throws(()=>analyse({...frame,width:9000}));
  assert.throws(()=>analyse({...frame,height:2}));
});
test("every operation runs through the gated SIMON host",()=>{
  const steps=['auto(0.75)','expose(0.25)','tint("#001122","#394857","#ffbb99")','solarise(0.5,0.6)','grain(0.1,5)',
    'screen(5,25,"#112233","#aaeeff")','etch(4,"#112233","#ffffff")','split(-1)','mask(0,0,1,1,0.5)','clear()'];
  assert.deepEqual(steps.map(x=>"photo."+x.split("(")[0]),contracts.map(c=>c.name));
  const result=apply(steps.map(s=>"photo."+s).join(","));
  assert.equal(result.status,"ok");
  assert.equal(result.frame!.data[3],0);
});
