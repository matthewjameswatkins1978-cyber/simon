import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {compose,publish} from "../src/publish.js";
import {evaluate} from "../exhibit/live-worker.js";
const source=fs.readFileSync("examples/publishing/clock.simon","utf8");
const options={parameters:{},frames:1,stepMs:200};

test("clock samples at pause, seek and cycle boundaries",()=>{
  const sample=(source:string)=>evaluate({source,operation:"eval",definitions:[]});
  const r=sample("[clock.elapsed_ms(1,3),clock.countdown_ms(15,12),clock.loop_ms(100,10),clock.phase(125,50),clock.pause_ms(16,10),clock.seek_ms(20,10,55)]");
  assert.deepEqual("value" in r?r.value:null,[0,0,0,0.5,10,65]);
  for(const s of ["clock.phase(1,0)","clock.pause_ms(-1,0)"])assert.notEqual(sample(s).status,"ok");
});

test("publish drawing commands and print layers using checked renderers",()=>{
  const c=compose('[console.draw_circle(20,20,8,"#aaeebb")]',options);
  assert.match(c["artwork.svg"]!,/<circle /);
  const a=compose(source,{...options,frames:6});
  assert.deepEqual(a,compose(source,{...options,frames:6}));
  assert.match(a["artwork.svg"]!,/data-layer="Tide"/);
  assert.match(a["replay.svg"]!,/prefers-reduced-motion/);
  assert.equal(a["replay.svg"]!.split('data-layer="Tide"').length,2);
  assert.doesNotMatch(a["replay.svg"]!,/<script|<foreignObject/);
  assert.notEqual(a["artwork.svg"],compose(source,{...options,parameters:{time_ms:3000}})["artwork.svg"]);
});
test("fail closed for unknown controls, missing time inputs and excessive work",()=>{
  assert.throws(()=>compose(source,{...options,parameters:{typo:0}}));
  assert.throws(()=>compose(source.replaceAll("time_ms","other"),{...options,frames:2}));
  assert.throws(()=>compose(source,{...options,frames:121}));
  assert.throws(()=>compose("1+2",options));
});
test("receipt replay detects edits and refuses to overwrite prior editions",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"simon-publish-"));
  try{
    const dir=path.join(root,"edition");
    const args=["examples/publishing/clock.simon","--svg","--out",dir,"--param","seed=4"];
    publish("render",[...args]);
    assert.equal(publish("verify",[dir]).status,"verified");
    assert.throws(()=>publish("render",[...args]));
    fs.appendFileSync(path.join(dir,"artwork.svg"),"!");
    assert.throws(()=>publish("verify",[dir]));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("agent preview is write-free and parameter overrides reuse saved editions",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"simon-preview-"));
  try{
    const params=path.join(root,"settings.json"),dir=path.join(root,"check");
    fs.writeFileSync(params,JSON.stringify({time_ms:500,seed:12}));
    const result=publish("render",["examples/publishing/clock.simon","--params",params,"--param","seed=16","--dry-run","--out",dir]);
    assert.equal(result.status,"preview");
    assert.deepEqual("parameters" in result?result.parameters:null,{time_ms:500,seed:16});
    assert.equal(fs.existsSync(dir),false);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test("all existing editorial sources render as standalone editions",()=>{
  for(const name of fs.readdirSync("examples/print").filter(n=>n.endsWith(".simon"))){
    const files=compose(fs.readFileSync("examples/print/"+name,"utf8"),options);
    assert.match(files["artwork.svg"]!,/^<svg/);
    assert.doesNotMatch(files["proof.html"]!,/<script|https?:/);
  }
});
test("animated clipping paths retain local references and unique IDs",()=>{
  const input=fs.readFileSync("examples/print/echo.simon","utf8").replaceAll("flight","time_ms");
  const svg=compose(input,{...options,frames:2,stepMs:16})["replay.svg"]!;
  const ids=Array.from(svg.matchAll(/ id="([^"]+)"/g),m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  assert.match(svg,/clip-path=/);
  for(const m of svg.matchAll(/url\(#([^)]+)\)/g))assert.ok(ids.includes(m[1]));
});
