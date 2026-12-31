import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {makePattern,buildScore} from "../src/baby/sound/index.js";
import {makeRat} from "../src/core/rational.js";
import {renderBabyScore} from "../src/host/baby-sound-render.js";
import {fftReal,analyzeSpectrum,correlate,movingAverage,convolve,expSmooth} from "../src/baby/maths/index.js";
import {compose,composeTable,composeFigure,describeFigure,publish} from "../src/publish.js";

const read=(file:string)=>readFileSync(file,"utf8");
const track={id:"voice",presetId:"bass_sub_round",steps:[{index:2,pitch:-12,durationSteps:3}],semantics:{brightness:0.25}};
const base={id:"proof",seed:11,tracks:[track]};
test("cookbook JS 1-6 runs verbatim from a built checkout",()=>{
  const blocks=read("docs/baby/CREATIVE_COOKBOOK.md").split("```js").slice(1,7);
  assert.equal(blocks.length,6);
  for(const [i,block] of blocks.entries()){
    const extra=i===0?'\nif(score.events.length!==6||!rendered.peak||!midiBytes.length||!rendered.wav.length)throw Error("empty demo")':"";
    const res=spawnSync(process.execPath,["--input-type=module"],{input:block.split("```")[0]+extra,encoding:"utf8",timeout:20000});
    assert.equal(res.status,0,res.stderr);
  }
});
test("sparse patterns fill rests, keep semantics and reject ambiguous positions",()=>{
  const p=makePattern({...base,bars:2});
  const score=buildScore(p,"12-edo",makeRat(100,1));
  assert.deepEqual(score.events.map(e=>e.onset),[makeRat(1,2),makeRat(9,2)]);
  assert.deepEqual(score.events[0]!.duration,makeRat(3,4));
  assert.equal(score.events[0]!.sem!.brightness,0.25);
  assert.ok(Object.isFrozen(p.tracks[0]!.steps));
  for(const steps of [[{index:0},{index:0}],[{index:16}],[{index:0,durationSteps:0}]])
    assert.throws(()=>makePattern({...base,tracks:[{...track,steps}]}));
  assert.throws(()=>makePattern({...base,seed:NaN}));
  assert.throws(()=>makePattern({...base,tracks:[{...track,presetId:"bass_sub_funk"}]}));
});
test("Sound buffers cross into Maths unchanged, typed views respect offsets and bounds",()=>{
  const score=buildScore(makePattern(base),"12-edo",makeRat(120,1));
  const audio=renderBabyScore(score,{allowedCapabilities:new Set(["audio.render_wav"]),maxActions:8,maxPayloadBytes:1000000},{sampleRate:8000});
  const opts={sampleRateHz:audio.sampleRate,windowSize:1024};
  assert.deepEqual(analyzeSpectrum(audio.samples,opts),analyzeSpectrum([...audio.samples],opts));
  for(const view of [audio.samples.subarray(2048,2112),Float32Array.from(audio.samples).subarray(2048,2112)]){
    const copy=[...view];
    assert.deepEqual(fftReal(view),fftReal(copy));
    assert.deepEqual(correlate(view,view),correlate(copy,copy));
    assert.deepEqual(convolve(view,[1]),copy);
    assert.deepEqual(movingAverage(view,3),movingAverage(copy,3));
    assert.deepEqual(expSmooth(view,0.3),expSmooth(copy,0.3));
    assert.deepEqual([...view],copy);
  }
  assert.throws(()=>analyzeSpectrum(new Float32Array([NaN,0]),opts));
  assert.throws(()=>fftReal(new Float64Array(8192)));
});
test("named events and tables are reproducible with typed provenance",()=>{
  const source=read("examples/interactive/camera.simon").replace("on render(","on focus(");
  assert.match(compose(source,{event:"focus"})["artwork.svg"]!,/Pinhole/);
  assert.throws(()=>compose(source,{event:"unknown"}));
  assert.equal(JSON.parse(composeFigure(source,{},"focus")["receipt.json"]!).event,"focus");
  const drawing='on paint(e:{x:num}) -> list<action> { [console.draw_circle(e.x,12,4,"#113355")] }';
  assert.match(compose(drawing,{event:"paint",parameters:{x:16}})["artwork.svg"]!,/cx="16.00"/);
  const table=composeTable('[{name:"a,b",v:1},{name:"=x",v:2}]');
  assert.match(table["data.csv"]!,/"a,b",1/);
  assert.match(table["data.csv"]!,/"'=x",2/);
  assert.equal(JSON.parse(table["data.json"]!)[1].name,"=x");
  assert.equal(publish("verify",["examples/publishing/billing"]).status,"verified");
  const r=JSON.parse(read("examples/interactive/futures/receipt.json"));
  assert.equal(r.compilerVersion,JSON.parse(read("package.json")).version);
  for(const name of ["baby.maths","baby.graphics","baby.connect"])assert.ok(r.frameworks[name]);
});
test("readout metadata is validated and raw data kept",()=>{
  const src=read("examples/interactive/futures.simon");
  for(const bad of ['"precision":16','"nearZero":-1','"unit":0'])
    assert.throws(()=>describeFigure(src.replace('"precision":8,"nearZero":1e-10',bad)));
  const rows=JSON.parse(read("examples/interactive/futures/states.json")).states;
  const tiny=rows.find((r:{readouts:Record<string,number>})=>r.readouts["Distance apart"]!>0&&r.readouts["Distance apart"]!<1e-10);
  assert.ok(tiny);
  assert.ok(read("examples/interactive/futures/states.csv").includes(String(tiny.readouts["Distance apart"])));
});
