import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compose,composeFigure,describeFigure,publish} from "../src/publish.js";
import {printImports,proof} from "../exhibit/print.js";

const root="examples/interactive/";
const read=(file:string)=>readFileSync(root+file,"utf8");
const camera=read("camera.simon"),futures=read("futures.simon");
test("interactive packages verify against current source and saved states",()=>{
  for(const [id,n] of [["camera",78],["arms",120],["futures",90]] as const){
    assert.equal(read(id+".simon"),read(id+"/source.simon"));
    const result=publish("verify",[root+id]);
    assert.ok("states" in result && result.states===n);
    assert.equal(compose(read(id+".simon"))["artwork.svg"],read(id+"/artwork.svg"));
  }
});
test("print profile binds qualified calls, no transport, labels have no authority",()=>{
  assert.equal(printImports('// maths.dyn_cells(\n"connect.mix("').length,0);
  assert.deepEqual(printImports(futures).map(l=>l.id),["baby.maths","baby.connect"]);
  const r=proof(futures,{rate:4,steps:4});
  let x=0.2;
  for(let i=0;i<4;i++)x=4*x*(1-x);
  assert.equal(r.readouts?.Blue,x);
  assert.match(r.print!.svg,/polyline/);
  assert.ok(proof(futures,{rate:2.8,steps:60}).readouts!["Distance apart"]!<1e-9);
  assert.ok(proof(futures,{rate:4,steps:36}).readouts!["Distance apart"]!>0.5);
});
test("camera geometry, chosen start and loose inputs",()=>{
  const a=proof(camera,{depth:8,distance:20}),b=proof(camera,{depth:16,distance:20});
  assert.equal(a.readouts!.Magnification!*2,b.readouts!.Magnification);
  const files=composeFigure(camera,{depth:8});
  assert.equal(JSON.parse(files["parameters.json"]!).depth,8);
  assert.throws(()=>composeFigure(camera,{depth:7}));
  assert.throws(()=>composeFigure(camera,{typo:1}));
  assert.throws(()=>proof(camera.replace('print.readout("Magnification"','print.readout("Tip to centre"')));
});
test("figure refuses invalid grids and safely quotes supplied text",()=>{
  assert.throws(()=>describeFigure(camera.replace('"start":24','"start":0')));
  assert.throws(()=>describeFigure(read("arms.simon").replace('[2,3,4,6,9]','[1,2,3,4,6,9]')));
  const html=composeFigure(camera.replace("The world upside down","</script><script>alert(1)</script>"))["figure.html"]!;
  assert.doesNotMatch(html,/<script>alert/);
  assert.match(html,/default-src 'none'/);
  assert.equal((html.match(/<script/g)??[]).length,2);
});
