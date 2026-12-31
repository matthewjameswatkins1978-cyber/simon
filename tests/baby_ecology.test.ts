import test from "node:test";
import assert from "node:assert/strict";
import { trails, forest, flock, pigment } from "../src/baby/maths/ecology.js";
import { DataBoundaryError } from "../src/core/data.js";

test("seeded flock preserves prefixes, bounds and heading agreement",()=>{
  const r=flock(7,14,86,0.44,0.23);
  assert.deepEqual(r.xs.slice(0,14*11),flock(7,14,10,0.44,0.23).xs);
  assert.ok([...r.xs,...r.ys].every(v=>v>=0&&v<1));
  assert.ok(r.order.every(v=>v>=0&&v<=1));
  assert.ok(r.order[86]!>0.98);
  assert.throws(()=>flock(7,24,128,0.4,0.2),DataBoundaryError);
});
test("foragers explore both paths with replayable results",()=>{
  const r=trails(6,180,0.18,1);
  assert.equal(r.probability[0],0.5);
  assert.equal(r.share.at(-1),r.visits/180);
  assert.deepEqual(r,trails(6,180,0.18,1));
  assert.ok(r.probability.every(v=>v>0&&v<1));
  assert.throws(()=>trails(1,4,1.2,1),DataBoundaryError);
});
test("forest updates synchronously through tree, fire, empty and regrowth",()=>{
  const r=forest(3,3,0,1);
  assert.equal(r.cover[0],r.fire[1]);
  assert.equal(r.fire[2],0);
  assert.equal(r.cover[3],0);
  assert.equal(forest(3,1,1,0).cover[1],1);
  assert.equal(forest(3,22,0.12,0.006).rows.length,16);
});
test("periodic diffusion conserves field mean apart from reaction and loss",()=>{
  const r=pigment(4,42,0.035,0.061);
  assert.ok(Math.abs(r.mean[1]!-r.mean[0]!*(1+0.5*0.28-0.096))<1e-12);
  assert.equal(r.values.length,960);
  assert.deepEqual(r.mean.slice(0,5),pigment(4,4,0.035,0.061).mean);
  assert.ok(r.values.every(Number.isFinite));
  assert.throws(()=>pigment(4,43,0.035,0.061),DataBoundaryError);
});
