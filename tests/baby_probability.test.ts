import test from "node:test";
import assert from "node:assert/strict";
import { binomial, bootstrapMean, markov, simulateBinomial } from "../src/baby/maths/probability.js";
import { MATHS_FUNCTIONS } from "../src/baby/maths/callables.js";
import { DEFAULT_LIMITS } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";

test("binomial tails match exhaustive small event counts and retain tiny tails", () => {
  for (let n=1;n<=8;n++) {
    const outcomes=Array.from({length:2**n},(_,i)=>i.toString(2).split("1").length-1);
    for(let k=0;k<=n;k++){
      const r=binomial(n,0.5,k);
      assert.equal(r.atLeast,outcomes.filter(v=>v>=k).length/outcomes.length);
      assert.equal(r.exactly,outcomes.filter(v=>v===k).length/outcomes.length);
    }
  }
  assert.ok(Math.abs(binomial(4,1/6,1).atLeast-(1-(5/6)**4))<1e-14);
  assert.ok(binomial(128,0.1,128).atLeast>0);
  assert.equal(binomial(128,1,128).exactly,1);
  assert.equal(binomial(2,0,1).atLeast,0);
});

test("simulation replays with uncertainty and agrees with an analytical benchmark",()=>{
  const trial=simulateBinomial(42,1000,4,1/6,1);
  assert.deepEqual(trial,simulateBinomial(42,1000,4,1/6,1));
  assert.notEqual(trial.hits,simulateBinomial(43,1000,4,1/6,1).hits);
  assert.ok(Math.abs(trial.estimate-binomial(4,1/6,1).atLeast)<0.06);
  assert.ok(trial.low95<trial.estimate && trial.high95>trial.estimate);
  assert.equal(simulateBinomial(0,10,2,0,1).low95,0);
  assert.equal(simulateBinomial(0,10,2,1,2).high95,1);
});

test("bootstrap respects constant samples and two-state paths count transitions",()=>{
  const res=bootstrapMean(42,100,[7,7,7,7]);
  assert.deepEqual([res.mean,res.low95,res.high95],[7,7,7]);
  const m=markov(42,4,0,1,0);
  assert.deepEqual(m.states,[1,0,1,0]);
  assert.deepEqual([m.switches,m.occupied,m.finalProbability],[4,2,0]);
  assert.ok(Object.isFrozen(m.states));
  assert.equal(markov(0,2,0,0.5,0.75).finalProbability,0.625);
});

test("simulation limits refuse invalid settings and meter work before it begins",()=>{
  for(const run of [()=>binomial(1,1.1,1),()=>binomial(0,0,0),()=>binomial(2,0.5,3),
    ()=>bootstrapMean(1,500,Array(10).fill(1)),()=>simulateBinomial(0,1000,5,0.4,1),
    ()=>markov(-1,5,1,0,1),()=>markov(1,513,0,0,1),()=>markov(1,5,0.5,0,1)])
    assert.throws(run,DataBoundaryError);
  const fn=MATHS_FUNCTIONS.find(f=>f.name==="maths.sim_binomial")!;
  assert.throws(()=>fn.impl([1,1000,4,0.5,1],{limits:DEFAULT_LIMITS,alloc:()=>{},burnFuel:(n=1)=>{
    if(n>=32000)throw Error("budget");
  }}),/budget/);
});
