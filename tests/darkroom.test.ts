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
test("single-image operations runs through the gated SIMON host",()=>{
  const steps=['auto(0.75)','expose(0.25)','tint("#001122","#394857","#ffbb99")','solarise(0.5,0.6)','grain(0.1,5)',
    'screen(5,25,"#112233","#aaeeff")','etch(4,"#112233","#ffffff")','split(-1)','mask(0,0,1,1,0.5)','clear()'];
  assert.deepEqual(steps.map(x=>"photo."+x.split("(")[0]),contracts.slice(3).map(c=>c.name));
  const result=apply(steps.map(s=>"photo."+s).join(","));
  assert.equal(result.status,"ok");
  assert.equal(result.frame!.data[3],0);
});

function strip(...values:number[]){
  return {width:values.length,height:1,data:new Uint8ClampedArray(values.flatMap(v=>[v,v,v,255]))};
}
function pixels(a:ReturnType<typeof strip>,steps:string,b?:ReturnType<typeof strip>){
  const r=develop(recipe(steps),a,b);
  assert.equal(r.status,"ok");
  return Array.from(r.frame!.data.filter((_,i)=>i%4===0));
}
test("sort respects threshold gaps, span, direction and source ownership",()=>{
  const a=strip(90,40,20,255,80,50,10,70);
  assert.deepEqual(pixels(a,'photo.sort("rows",20,100,2,0)'),[40,90,20,255,50,80,10,70]);
  assert.deepEqual(pixels({...a,width:1,height:8},'photo.sort("columns",20,100,8,1)'),[90,40,20,255,80,50,10,70]);
  assert.deepEqual(pixels(a,'photo.sort("rows",0,255,8,0)'),[10,20,40,50,70,80,90,255]);
  assert.deepEqual(pixels(a,'photo.mask(0.5,0.5,0.2,1,0),photo.sort("rows",0,255,8,0)'),[90,40,20,50,80,255,10,70]);
  assert.deepEqual(a,strip(90,40,20,255,80,50,10,70));
});
test("two-source screen, multiply and difference match known exposures",()=>{
  const a=strip(0,128,255),b=strip(255,128,0);
  assert.deepEqual(pixels(a,'photo.blend("screen",1)',b),[255,192,255]);
  assert.deepEqual(pixels(a,'photo.blend("multiply",1)',b),[0,64,0]);
  assert.deepEqual(pixels(a,'photo.blend("difference",1)',b),[255,0,255]);
  assert.deepEqual(pixels(a,'photo.blend("normal",0)',b),[0,128,255]);
  assert.deepEqual(b,strip(255,128,0));
});
test("montage placement, transparency and mask",()=>{
  const a=strip(0,0,0,0),b=strip(120,220);
  assert.deepEqual(pixels(a,"photo.montage(0.5,0.5,0.5,0,1)",b),[0,120,220,0]);
  assert.deepEqual(pixels(a,"photo.montage(0.5,0.5,0.5,180,1)",b),[0,220,120,0]);
  b.data[3]=0;
  assert.deepEqual(pixels(a,"photo.montage(0.5,0.5,0.5,0,1)",b),[0,0,220,0]);
});
test("missing second exposure and invalid spans are rejected",()=>{
  assert.throws(()=>apply('photo.blend("screen",1)'),/photograph B/);
  assert.throws(()=>apply('photo.sort("diagonal",0,255,24,0)'),/rows/);
  assert.notEqual(apply('photo.sort("rows",0,255,0,0)').status,"ok");
});
