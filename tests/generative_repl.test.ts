import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { check, plan } from "../src/core/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { createConsoleHost } from "../src/host/console-capabilities.js";
import { loadCartridge } from "../src/cartridge/index.js";
import { evaluate } from "../exhibit/live-worker.js";

function ask(source: string, operation: Parameters<typeof evaluate>[0]["operation"]="eval") {
  return evaluate({source,operation,definitions:[]});
}
function value(source: string) {
  const r = ask(source);
  assert.ok("value" in r && r.status === "ok", JSON.stringify(r).slice(0,450));
  return r.value;
}
test("gather selects text, records and repeated indices in pipe order",()=>{
  assert.deepEqual(value('["red","blue"] |> gather(indices: [1,0,1])'),["blue","red","blue"]);
  assert.deepEqual(JSON.parse(JSON.stringify(value("gather([{x:1},{x:9}], [1])"))),[{x:9}]);
  assert.deepEqual(value("gather([4], [])"),[]);
  for(const x of ["-1","1","0.2","true"]) assert.notEqual(ask("gather([1], ["+x+"])").status,"ok");
});
test("permutations are deterministic bijections for empty, singleton and longer inputs",()=>{
  for(const n of [0,1,2,13,128]){
    const s="rand.permutation(42,"+n+")";
    const a=value(s) as number[];
    assert.deepEqual(value(s),a);
    assert.deepEqual([...a].sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
  }
  assert.notDeepEqual(value("rand.permutation(1,16)"),value("rand.permutation(2,16)"));
  for(const n of [-1,1.5,999999]) assert.notEqual(ask("rand.permutation(1,"+n+")").status,"ok");
});
test("weights avoid zero, advance the seed, and reject invalid distributions",()=>{
  assert.equal(value("rand.weighted(12,[0,3,0]).value"),1);
  assert.equal(value("rand.weighted(12,[1]).seed"),value("rand.next(12).seed"));
  for(const w of ["[]","[0,0]","[1,-1]","[1e308,1e308]"])
    assert.notEqual(ask("rand.weighted(9,"+w+")").status,"ok");
});
test("noise interpolates the original hash on either side of zero",()=>{
  for(const i of [-2,-1,0,1]){
    const a=Number(value("rand.hash(5,"+i+")")),b=Number(value("rand.hash(5,"+(i+1)+")"));
    assert.equal(value("rand.noise(5,"+i+")"),a);
    assert.equal(value("rand.noise(5,"+(i+.5)+")"),(a+b)/2);
  }
});
test("generation charges fuel and observes the host's list ceiling",()=>{
  const host=createConsoleHost();
  for(const limits of [{maxFuel:25},{maxListLength:8}]){
    const c=check("on go() -> {state:list<num>, actions:list<action>} = {state:rand.permutation(7,128), actions:[]}",
      {manifest:host.manifest,libraries:ALL_STD_LIBRARIES,limits});
    assert.equal(c.status,"valid");
    assert.equal(plan(c,"go",null,null).ok,false);
  }
});
for(const name of ["orbit","garden","tide","bells"]) test("offline cartridge replays "+name+" exactly",()=>{
  const src=readFileSync("examples/generative/"+name+".simon","utf8");
  const r=ask(src,"run"), exportResult=ask(src,"cartridge");
  assert.ok(r.status==="ok" && "actions" in r && r.actions?.length);
  assert.ok("json" in exportResult);
  const host=createConsoleHost();
  const loaded=loadCartridge(exportResult.json,{...host,libraries:ALL_STD_LIBRARIES});
  assert.ok(loaded.ok);
  const p=plan(loaded.loaded.checked,"render",null,null);
  assert.ok(p.ok);
  assert.deepEqual(p.actions,r.actions);
});

test("editor diagnostics point to declarations and final expressions in the original sketch",()=>{
  const head="// Test\nfn double(x: num) -> num = x * 2\n\nlet n = 4\n\n";
  for(const src of [head+"double(bad)",head.replace("= 4","= bad")+"double(n)"]){
    const r=ask(src,"run");
    assert.ok("diagnostics" in r);
    const span=r.diagnostics?.[0]?.span;
    assert.equal(span?.start,src.indexOf("bad"));
    assert.equal(span?.line,src.slice(0,src.indexOf("bad")).split("\n").length);
  }
});

test("plate preview isolates segment authority and responds deterministically to controls",()=>{
  const source=readFileSync("examples/generative/loom.simon","utf8");
  const preview=(phase:number)=>evaluate({operation:"run",source,parameters:{phase,turn:1},definitions:[]});
  const a=preview(0),b=preview(0),c=preview(1);
  assert.ok("segments" in a && "segments" in b && "segments" in c);
  assert.equal(a.segments?.length,144);
  assert.deepEqual(a.segments,b.segments);
  assert.notDeepEqual(a.segments,c.segments);
  assert.notEqual(ask(source+"\nfn outside() -> action = console.clear()","run").status,"ok");
  assert.equal(ask('"gfx.segment("',"run").status,"ok");
});
