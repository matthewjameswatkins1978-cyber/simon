import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {compose,publish} from "../src/publish.js";
import {catalog} from "../src/print-discovery.js";
import {checkPrint,proof} from "../exhibit/print.js";
import {pngSize} from "../src/print-png.js";

const fixture="examples/publishing/rotations.simon";
const components="examples/publishing/components";
const program=(count=1,x=100)=>'// @print\non render() -> list<action> { [print.paper(3000,1000,"#ffffff"),'+
  Array.from({length:count},(_,i)=>'print.layer("Band '+i+'",print.group([scene.circle('+x+',50,10,"#132630","none")]))').join(",")+"] }";

test("independent viewBox, logical bounds and raster limits",()=>{
  const f=compose(program(),{viewBox:[50,0,150,100],svgSize:[600,400]});
  assert.match(f["artwork.svg"]!,/width="600" height="400" viewBox="50 0 150 100"/);
  assert.deepEqual(JSON.parse(f["receipt.json"]!).logical,[3000,1000]);
  assert.deepEqual(JSON.parse(f["budget.json"]!).bounds,{x1:90,y1:40,x2:110,y2:60});
  assert.equal(pngSize(3000,1000).rgbaBytes,12000000);
  assert.throws(()=>pngSize(5000,5000),/PNG limit/);
  assert.throws(()=>compose(program(),{viewBox:[0,0,0,5]}));
  assert.throws(()=>compose(program(1,200000)),(e:Error)=>/cx must be finite/.test(e.message)&&JSON.stringify(e).includes("scene.circle"));
  assert.throws(()=>compose(program().replace("3000","18000")));
});

test("heavy print requires explicit offline authority including verification",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"simon-heavy-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const src=path.join(root,"test.simon"),out=path.join(root,"heavy");
  fs.writeFileSync(src,program(34));
  assert.throws(()=>compose(program(34)));
  assert.throws(()=>checkPrint(program(),{heavy:true}),/offline/);
  assert.throws(()=>publish("render",[src,"--interactive","--heavy-print"]));
  assert.equal(proof(program()).status,"validation_error");
  publish("render",[src,"--out",out,"--heavy-print"]);
  assert.throws(()=>publish("verify",[out]),/heavy-print/);
  assert.equal(publish("verify",[out,"--heavy-print"]).status,"verified");
});

test("pinned components reproduce without the original library and isolate proofs",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"simon-components-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,"wheel.simon"),out=path.join(root,"final"),phone=path.join(root,"phone");
  fs.copyFileSync(components+"/workshop/wheel.simon",file);
  publish("render",[fixture,"--module","workshop.wheel="+file,"--out",out]);
  fs.writeFileSync(file,"changed");
  assert.equal(publish("verify",[out]).status,"verified");
  const get=(name:string)=>fs.readFileSync(path.join(out,name),"utf8");
  const receipt=JSON.parse(get("receipt.json")),budget=JSON.parse(get("budget.json"));
  assert.match(receipt.compilerBuild,/^sha256:[0-9a-f]{64}$/);
  assert.match(receipt.modules[0].source,/module workshop.wheel/);
  assert.equal(receipt.modules[0].version,receipt.modules[0].digest);
  assert.equal(budget.marks,519);
  assert.equal(budget.layers[2].marks,168);
  assert.ok(budget.functionsInclusive["workshop.wheel.spoke"].fuel>0);
  const args=[fixture,"--module-dir",components,"--preview","phone","--layer","East","--out"];
  assert.throws(()=>publish("render",[...args,out]),/already exists/);
  publish("render",[...args,phone]);
  const svg=fs.readFileSync(path.join(phone,"preview.svg"),"utf8");
  assert.match(svg,/width="360" height="120"/);
  assert.match(svg,/data-layer="East"/);
  assert.doesNotMatch(svg,/data-layer="West"/);
  assert.ok(!fs.existsSync(path.join(phone,"artwork.svg")));
  assert.equal(publish("verify",[phone]).status,"verified");
  assert.equal(publish("verify",[out]).status,"verified");
  receipt.modules[0].source+=" ";
  fs.writeFileSync(path.join(out,"receipt.json"),JSON.stringify(receipt));
  assert.throws(()=>publish("verify",[out]),/digest/);
});

test("scene discovery examples typecheck and typo diagnostics point to the real name",()=>{
  assert.ok(catalog.every(f=>f.signature&&f.example));
  const scene=catalog.filter(f=>f.name.startsWith("scene."));
  assert.equal(scene.length,15);
  for(const f of scene){
    const input=program().replace("{ [print.paper","{ let sample="+f.example+"\n [print.paper");
    assert.equal(checkPrint(input,{offline:true}).checked.status,"valid",f.example);
  }
  for(const f of catalog){
    if(f.exampleKind==="programme"){compose(f.example,{preview:"phone"});continue;}
    const input=program().replace("{ [print.paper","{ let sample="+f.example+"\n [print.paper");
    compose(input,{preview:"phone"});
  }
  assert.throws(()=>compose(program().replace("circle","circel")),(e:Error)=>JSON.stringify(e).includes("scene.circle"));
});
