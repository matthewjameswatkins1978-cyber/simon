import test from "node:test";
import assert from "node:assert/strict";
import { logistic, lorenz, cells, synchrony } from "../src/baby/maths/dynamics.js";
import { MATHS_FUNCTIONS } from "../src/baby/maths/callables.js";
import { DataBoundaryError } from "../src/core/data.js";
import { DEFAULT_LIMITS } from "../src/core/types.js";

test("logistic endpoints, exact fixed point and divergence of nearby orbits",()=>{
  assert.deepEqual(logistic(0.5,4,3).values,[0.5,1,0,0]);
  assert.equal(logistic(0.75,4,64).final,0.75);
  const a=logistic(0.2,4,64),b=logistic(0.2000001,4,64);
  assert.ok(a.values.some((x,i)=>Math.abs(x-b.values[i]!)>0.5));
  assert.deepEqual(a,logistic(0.2,4,64));
  assert.ok(Object.isFrozen(a.values));
});

test("Lorenz preserves equilibria and matches the short-time solution under step refinement",()=>{
  assert.equal(lorenz(0,0,0,28,0.02,500).zs[500],0);
  const fixed=lorenz(8,8,24,25,0.01,100);
  assert.equal(fixed.xs[100],8);
  assert.equal(fixed.zs[100],24);
  const errors=[5,10,20].map(n=>{
    const t=lorenz(0,0,10,28,0.1/n,n);
    return Math.abs(t.zs[n]!-10*Math.exp(-8/30));
  });
  assert.ok(errors[1]!<errors[0]!/12 && errors[2]!<errors[1]!/12);
  const run=lorenz(1,1,1,28,0.01,10);
  assert.ok(Math.abs(run.xs[10]!-2.1331076)<0.0001);
  assert.ok(Math.abs(run.ys[10]!-4.4714202)<0.0001);
});

test("elementary rules retain the initial row, orientation and boundary choice",()=>{
  const r=cells(90,7,"1",3,false);
  assert.deepEqual(r.rows,["0001000","0010100","0100010","1010101"]);
  assert.deepEqual(r.counts,[1,2,2,4]);
  assert.equal(cells(240,3,"001",1,true).rows[1],"100");
  assert.equal(cells(240,3,"001",1,false).rows[1],"000");
  assert.equal(cells(30,3,"100",1,false).rows[1],"110");
  assert.equal(cells(255,191,"0",127,true).counts[127],191);
});

test("Kuramoto uses simultaneous transitions and preserves phase symmetry",()=>{
  const free=synchrony([1,1],[0,Math.PI],0,0.02,50);
  assert.ok(free.order.every(r=>r<1e-12));
  assert.ok(Math.abs(free.phases[0]!-1)<1e-12);
  const pair=synchrony([0,0],[0,Math.PI/2],2,0.05,100);
  assert.equal(pair.phases.length,2);
  assert.ok(pair.order[100]!>0.9999);
  assert.ok(Math.abs(pair.phases[0]!+pair.phases[1]!-Math.PI/2)<1e-12);
});

test("dynamics refuse invalid inputs and precharge evaluator fuel",()=>{
  for(const job of [()=>cells(256,32,"1",2,false),()=>cells(30,32,"10x",3,true),
    ()=>logistic(0.1,4.1,80),()=>logistic(1,2,1.5),()=>lorenz(0,1,1,28,0.1,1),
    ()=>synchrony([1,1],[1],1,0.02,10),()=>synchrony(Array(10).fill(0),Array(10).fill(0),1,0.01,512)])
    assert.throws(job,DataBoundaryError);
  const fn=MATHS_FUNCTIONS.find(f=>f.name==="maths.dyn_lorenz")!;
  assert.throws(()=>fn.impl([1,1,1,28,0.02,500],{limits:DEFAULT_LIMITS,alloc:()=>{},burnFuel:(n=1)=>{
    if(n>=30000)throw Error("budget");
  }}),/budget/);
});
