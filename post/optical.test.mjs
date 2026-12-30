import test from 'node:test';
import assert from 'node:assert/strict';
import {opticalDefault,opticalModes,opticalPresets,opticalPreset,restoreOptical,validOptical,sameOptical,earsOptical,describePixels,opticalPlan,printOptical} from './optical.mjs';
test('old looks are untreated and the new look is immutable, serializable and strictly bounded',()=>{
 assert.equal(restoreOptical().preset,'off');
 for(const name of opticalPresets){
  const p=opticalPreset(name,101);
  assert(Object.isFrozen(p));assert(validOptical(JSON.parse(JSON.stringify(p))));
  assert(sameOptical(p,restoreOptical(JSON.parse(JSON.stringify(p)))));
 }
 assert(!sameOptical(opticalDefault,opticalPreset('flight')));
 for(const bad of [{...opticalDefault,warp:2},{...opticalDefault,wear:NaN},{...opticalDefault,seed:-1},{...opticalDefault,warpMode:'unknown'},{...opticalDefault,extra:1}])assert(!validOptical(bad));
 assert(!validOptical(undefined));
});
test('Ears analysis is mapped as a signal, not a clock or chord label',()=>{
 const frame={kind:'post.ears.v1',measured:{level:.8,centroidHz:3000,flatness:.3,width:.6},estimated:{energyFast:.7,pulse:.9,novelty:.2,bpm:117}};
 const result=earsOptical(frame);assert.equal(result.energy,.7);assert.equal(result.attack,.9);assert.equal(result.width,.6);assert(result.brightness>0);assert(!('bpm' in result));
 assert.deepEqual(earsOptical({...frame,silent:true}),earsOptical(null));
});
test('perceptual descriptor ignores transparent pixels and reports material edges',()=>{
 const w=4,h=4,rgba=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<w*h;i++){const a=i*4;rgba[a]=i%w<2?12:230;rgba[a+1]=i%w<2?30:200;rgba[a+2]=i%w<2?60:170;rgba[a+3]=255}
 rgba[3]=0;
 const d=describePixels(rgba,w,h);
 assert.equal(d.palette.length,6);assert.equal(d.edgeRows.length,h);assert.equal(d.edgeCols.length,w);assert(d.edgeCols[2]>0);assert.notEqual(d.roles.ground,d.roles.highlight);
 rgba.fill(0);assert.equal(describePixels(rgba,w,h),null);
 assert.throws(()=>describePixels(new Uint8Array(8),w,h));
});
test('optical plan deterministic, bounded, and without sudden global inversion',()=>{
 for(const name of opticalPresets){
  const p=opticalPreset(name,200),x=opticalPlan(p,42.25,{energy:5,attack:3,brightness:2,texture:2,width:2});
  assert.deepEqual(x,opticalPlan(p,42.25,{energy:5,attack:3,brightness:2,texture:2,width:2}));
  for(const k of ['warp','wear','exposure','graft','warmth','pan'])assert(x[k]>=0&&x[k]<=1);
  assert(Math.abs(x.gateX)<=2&&Math.abs(x.gateY)<=1.3);
  assert(!('invert' in x));
 }
});
test('all warp families issue bounded canvas commands; style is restored on failures',()=>{
 const commands=[],stack=[];
 const ctx={globalAlpha:1,globalCompositeOperation:'source-over',
  save(){stack.push([this.globalAlpha,this.globalCompositeOperation])},
  restore(){[this.globalAlpha,this.globalCompositeOperation]=stack.pop()},
  translate(...args){commands.push(args)},rotate(...args){commands.push(args)},scale(...args){commands.push(args)},
  fillRect(...args){commands.push(args)},drawImage(_, ...args){commands.push(args)},
  createRadialGradient(){return {addColorStop(){}}}
 };
 const src={width:640,height:360};
 for(const warpMode of opticalModes){
  commands.length=0;
  printOptical(ctx,src,{...opticalPreset('collage'),warpMode},10.1,{energy:.5,attack:.8});
  assert(commands.length>10&&commands.length<250,warpMode);
  assert(commands.flat().every(Number.isFinite));assert.equal(stack.length,0);assert.equal(ctx.globalAlpha,1);assert.equal(ctx.globalCompositeOperation,'source-over');
 }
 commands.length=0;printOptical(ctx,src,opticalDefault,0);assert.equal(commands.length,1);
 const old=ctx.drawImage;ctx.drawImage=()=>{throw Error('device lost')};
 assert.throws(()=>printOptical(ctx,src,opticalPreset('flight'),1),/device lost/);
 assert.equal(stack.length,0);ctx.drawImage=old;
});
