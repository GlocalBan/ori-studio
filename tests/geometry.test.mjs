import test from 'node:test';
import assert from 'node:assert/strict';
import {rect,area,clipHalfPlane,subtractConvex,reflection,applyMatrix,inverse,multiply,isConvex,ellipse} from '../src/geometry.js';
const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} ~= ${b}`);
test('rectangle area is independent of drawing direction',()=>{close(area(rect(10,20,-10,-20)),800);});
test('line clipping conserves area',()=>{const p=rect(0,0,200,200);close(area(clipHalfPlane(p,[0,30],[200,180],1))+area(clipHalfPlane(p,[0,30],[200,180],-1)),40000);});
test('reflection has fixed crease points',()=>{const m=reflection([10,30],[60,90]);const p=applyMatrix(m,[35,60]);close(p[0],35);close(p[1],60);});
test('reflect twice is identity',()=>{const m=reflection([0,20],[130,80]);const p=applyMatrix(m,applyMatrix(m,[111,45]));close(p[0],111);close(p[1],45);});
test('affine inverse composes to identity',()=>{const m=multiply(reflection([0,0],[100,100]),reflection([50,0],[50,100]));const q=applyMatrix(inverse(m),applyMatrix(m,[13,99]));close(q[0],13);close(q[1],99);});
test('zero-length crease rejected',()=>assert.throws(()=>reflection([1,1],[1,1])));
test('subtract an interior square creates a hole with correct area',()=>{const pieces=subtractConvex(rect(0,0,100,100),rect(25,25,75,75));close(pieces.reduce((s,p)=>s+area(p),0),7500);assert.ok(pieces.every(isConvex));});
test('cutter outside sheet does not fragment it',()=>assert.equal(subtractConvex(rect(0,0,100,100),rect(120,0,150,100)).length,1));
test('cut touching edge only leaves area unchanged',()=>{const pieces=subtractConvex(rect(0,0,100,100),rect(100,20,140,80));close(pieces.reduce((s,p)=>s+area(p),0),10000);});
test('full-cover cut removes subject',()=>assert.deepEqual(subtractConvex(rect(0,0,100,100),rect(-1,-1,101,101)),[]));
test('concave polygon is not accepted as a convex cutter',()=>assert.equal(isConvex([[0,0],[10,0],[5,4],[10,10],[0,10]]),false));
test('ellipse cutter has 32 vertices and approximates expected area',()=>{const p=ellipse(0,0,100,100);assert.equal(p.length,32);assert.ok(isConvex(p));assert.ok(Math.abs(area(p)-Math.PI*2500)<60);});
test('deterministic random cuts conserve retained plus intersection area',()=>{
  let seed=42;const rnd=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/2**32;};
  for(let k=0;k<150;k++) {
    const x=rnd()*150-25,y=rnd()*150-25,w=rnd()*90+1,h=rnd()*90+1;
    const intersection=Math.max(0,Math.min(100,x+w)-Math.max(0,x))*Math.max(0,Math.min(100,y+h)-Math.max(0,y));
    const pieces=subtractConvex(rect(0,0,100,100),rect(x,y,x+w,y+h));
    close(pieces.reduce((s,p)=>s+area(p),0),10000-intersection);assert.ok(pieces.every(isConvex));
  }
});
test('self-intersecting star and repeated-loop polygons are rejected',()=>{
  const star=Array.from({length:5},(_,i)=>[Math.cos(i*4*Math.PI/5)*10,Math.sin(i*4*Math.PI/5)*10]);
  assert.equal(isConvex(star),false);
  assert.equal(isConvex([...rect(0,0,10,10),...rect(0,0,10,10)]),false);
});
