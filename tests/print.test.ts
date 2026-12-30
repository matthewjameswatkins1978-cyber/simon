import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { proof, printCatalog } from "../exhibit/print.js";

for(const file of ["carrier","receiver","sounding","loop"]){
  test("print room / "+file,()=>{
    const source=readFileSync("examples/print/"+file+".simon","utf8");
    assert.match(source,/^\/\/ @print/);
    const sheet=proof(source).print;
    assert.ok(sheet);
    assert.equal(sheet.count,sheet.layers.reduce((n,l)=>n+l.marks,0));
    assert.ok(sheet.svg===proof(source).print?.svg);
    assert.ok(sheet.svg!==proof(source,{seed:21}).print?.svg);
    assert.equal(sheet.layers.length,sheet.svg.match(/data-layer=/g)?.length);
  });
}

test("print room / authority, curves and layer validation",()=>{
  const paper='print.paper(200,100,"#ffffff")';
  const layer='print.layer("Test",print.group([scene.circle(10,10,4,"#ffffff","none")]))';
  function attempt(actions:string){
    try {return !!proof("on render() -> list<action> { ["+actions+"] }").print;}
    catch {return false;}
  }
  assert.ok(attempt(paper+","+layer));
  for(const actions of [layer,paper,paper+","+layer+","+layer,paper.replace("200","1601")+","+layer,
    paper+","+layer.replace("#ffffff","url(external)"),paper+","+layer+',console.log("test")',
    paper+ ',print.layer("x",print.group([scene.polyline(print.curve([0,0,1]),"#ffffff",1)]))']){
    assert.equal(attempt(actions),false,actions);
  }
  for(const name of ["print.curve","gfx.press_riso","gfx.ink_hatch","print.layer"]){
    assert.ok(printCatalog.some(f=>f.name===name&&f.signature.includes(name)));
  }
});
