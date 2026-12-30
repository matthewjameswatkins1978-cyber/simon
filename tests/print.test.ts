import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { proof, printCatalog } from "../exhibit/print.js";

for(const file of ["carrier","receiver","sounding","loop","moth","filament","watch","poppies","medusa","phase","vortex","fern","echo"]){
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


import { studies } from "../exhibit/print-studies.js";

test("every advertised ink and press operation has a runnable study",()=>{
  const gfx=printCatalog.filter(f=>f.name.startsWith("gfx."));
  assert.deepEqual(gfx.map(f=>f.name).sort(),studies.map(s=>s.name).sort());
  assert.equal(new Set(studies.map(s=>s.id)).size,studies.length);
});
for(const {name,source} of studies){
  test(name+" / reproducible across multiple seeds",()=>{
    assert.ok(source.includes(name+"("));
    for(const seed of [0,1,27,83]){
      const p=proof(source,{seed}).print;
      assert.ok(p && p.count>0 && p.count<=500);
      assert.ok(!/NaN|Infinity|undefined/.test(p.svg));
      assert.ok(p.svg===proof(source,{seed}).print?.svg);
    }
  });
}

test("control errors are explicit",()=>{
  const src=studies[0]!.source;
  assert.throws(()=>proof(src,{sead:2}),/Unknown control sead.*seed/);
  assert.throws(()=>proof(src,{seed:Infinity}),/numeric control seed/);
});

test("rotated plates cover all four quadrants in each ink",()=>{
  const field="print.points([0,0,180,0,180,120,0,120])";
  const render=(expression:string)=>proof('on render() -> list<action> { [print.paper(180,120,"#ffffff"),print.layer("dots",'+expression+')] }');
  function coverage(expression:string, inks:string[]){
    const svg=render(expression).print!.svg;
    for(const ink of inks){
      const counts=[0,0,0,0];
      for(const [tag,x,y] of svg.matchAll(/<circle[^>]* cx="([^"]+)" cy="([^"]+)"[^>]*>/g)){
        if(!tag.includes(ink))continue;
        assert.ok(Number(x)>=0 && Number(x)<=180 && Number(y)>=0 && Number(y)<=120);
        counts[Number(Number(x)>90)+2*Number(Number(y)>60)]!++;
      }
      assert.ok(counts.every(n=>n>=20),ink+" "+counts);
    }
  }
  coverage('gfx.press_screen('+field+',0.6,"#e73524","#00508b",12,5)',["#e73524","#00508b"]);
  for(const angle of [-75,0,28,90,175,270]){
    coverage("gfx.pixel_halftone("+field+",0.6,0.6,12,"+angle+",5)",["#1a1410"]);
  }
  assert.equal(render('gfx.press_screen('+field+',0.6,"#e73524","#00508b",6,5)').print,undefined);
});

test("single pigment drop spreads with wetness, rejects invalid controls and dense input",()=>{
  const source=(coords:string,wet:number,steps:number)=>`// @print
on render() -> list<action> {
  [print.paper(320,240,"#ffffff"),print.layer("Drop",
    gfx.pigment_diffuse(print.points([${coords}]),320,240,"#133484",${wet},${steps},11))]
}`;
  function extent(wet:number){
    const svg=proof(source("160,120",wet,12)).print!.svg;
    const coords=Array.from(svg.matchAll(/points="([^"]+)"/g)).flatMap(m=>m[1]!.split(/\s+/).map(p=>Number(p.split(",")[0])));
    assert.ok(coords.length>8);
    return Math.max(...coords)-Math.min(...coords);
  }
  assert.ok(extent(1)>extent(0));
  for(const bad of [source("321,100",1,12),source("10,10",2,12),source("5,5",1,25),
    source("50,30",1,1.5),source(Array(17).fill("32,41").join(","),1,5)]){
    const result=proof(bad);
    assert.equal(result.status,"validation_error");
    assert.equal(result.print,undefined);
  }
});

test("optical exposure scales linear light, clips highlights and preserves empty paint",()=>{
  const expose=(ev:number)=>proof(`on render() -> list<action> {
    let disc=print.group([scene.circle(10,10,7,"#808080","none")])
    [print.paper(20,20,"#ffffff"),print.layer("x",gfx.optics_expose(disc,${ev}))]
  }`);
  for(const [ev,colour] of [[0,"#808080"],[1,"#b0b0b0"],[-1,"#5c5c5c"],[6,"#ffffff"]] as const){
    assert.ok(expose(ev).print?.svg.match(/<circle[^>]+>/)?.[0].includes(colour));
  }
  assert.equal(expose(7).status,"validation_error");
});

test("masks are independent across layers and reject short outlines",()=>{
  const src=`on render() -> list<action> {
    let box=print.group([scene.rect(0,0,60,60,"#223344","none")])
    [print.paper(60,60,"#ffffff"),
     print.mask("West",box,print.points([0,0,0,60,30,30])),
     print.mask("East",box,print.points([60,0,60,60,30,30]))]
  }`;
  const r=proof(src);
  assert.deepEqual(r.print?.layers.map(l=>l.masked),[true,true]);
  for(const id of [0,1]){
    assert.ok(r.print?.svg.includes('id="aperture-'+id+'"'));
    assert.ok(r.print?.svg.includes('url(#aperture-'+id+')'));
  }
  assert.throws(()=>proof(src.replace("0,0,0,60,30,30","0,0,0,60")),/outline/);
});

test("expanded optical scenes never silently drop the tail",()=>{
  const src=readFileSync("examples/print/vortex.simon","utf8").replace("0..105","0..180");
  assert.equal(proof(src).status,"validation_error");
});
