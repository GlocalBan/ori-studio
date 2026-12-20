import test from 'node:test';
import assert from 'node:assert/strict';
import {pattern,bezier,outline,stroke,simplify,smoothStroke,roundStroke} from '../src/drawing.js';
import {traceMask,vectorLesson} from '../src/trace.js';
import {initialState,applyOperation,materialArea,validateLesson,appendOperation,connectedParts,DEFAULT_PAPER} from '../src/engine.js';
import {rect} from '../src/geometry.js';
import {snapTargets} from '../src/cache.js';
import {outlineArt} from '../src/output.js';
const profile=(regions,keep='outside')=>({type:'profile',regions,keep,note:''});
const square=initialState();
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,`${x} vs ${y}`);
for(const kind of ['rect','triangle','ellipse','arc','ring','polygon','star']){
  test('both sides of rotated '+kind+' partition the material',()=>{
    const shape=outline(kind,{x:125,y:108,w:56,h:32,angle:37,corners:[0,3,7,4],triangle:[[4,30],[84,12],[100,95]]});
    const regions=[shape];
    const a=applyOperation(square,profile(regions)),b=applyOperation(square,profile(regions,'inside'));
    near(materialArea(a)+materialArea(b),40000);
  });
}
test('mirror, polar and array copies union overlapping cuts exactly once',()=>{
  const source=[[rect(30,50,40,70)]];
  const cut=config=>40000-materialArea(applyOperation(square,profile(pattern(source,config))));
  near(cut({mode:'vertical'}),400);
  near(cut({mode:'radial',count:4}),800);
  near(cut({mode:'array',columns:3,rows:1,dx:5}),400);
});
test('a cubic stroke respects its endpoints and can split through the sheet',()=>{
  const pts=bezier([[-10,100],[45,80],[160,125],[210,90]]);
  assert.deepEqual(pts[0],[-10,100]);assert.deepEqual(pts.at(-1),[210,90]);
  const out=applyOperation(square,profile(stroke(pts,.6)));
  assert.ok(materialArea(out)<39900);
  assert.equal(simplify([[0,0],[1,.01],[2,0]],.1).length,2);
});
test('freehand smoothing removes jitter without moving either endpoint or changing the source',()=>{
  const noisy=Array.from({length:201},(_,i)=>[i,100+2*Math.sin(i*Math.PI/2)]);
  const raw=structuredClone(noisy),curve=smoothStroke(noisy,60,.5);
  assert.deepEqual(noisy,raw);
  assert.deepEqual(curve[0],raw[0]);
  assert.deepEqual(curve.at(-1),raw.at(-1));
  assert.ok(curve.every(p=>Math.abs(p[1]-100)<.2));
  assert.ok(smoothStroke(raw,0,.5).some(p=>p[1]===102));
});
test('extra samples along the same segments do not change a smoothed corner',()=>{
  const sparse=[[0,0],[30,40],[100,40],[100,120]];
  const dense=[[0,0],[3,4],[15,20],[30,40],[40,40],[60,40],[100,40],[100,120]];
  const result=smoothStroke(sparse,60,.5);
  assert.ok(result.length>sparse.length);
  assert.deepEqual(smoothStroke(dense,60,.5),result);
  assert.deepEqual(smoothStroke([[3,4],[3,4],[3,4]],100,1),[[3,4]]);
});
test('the drawing budget keeps both ends and detail throughout a long noisy stroke',()=>{
  const input=Array.from({length:8192},(_,i)=>[i/50,100+(i%2?1:-1)]);
  const curve=smoothStroke(input,0,.5);
  assert.ok(curve.length<=481);
  assert.deepEqual(curve[0],input[0]);
  assert.deepEqual(curve.at(-1),input.at(-1));
  for(const x of [15,80,140])assert.ok(curve.some(p=>Math.abs(p[0]-x)<5));
});
test('round caps respect the physical kerf and doubling back removes the strip only once',()=>{
  const a=[50,50],b=[150,50];
  const removed=line=>40000-materialArea(applyOperation(square,profile(roundStroke(line,2))));
  assert.ok(Math.abs(removed([a,b])-(200+Math.PI))<.05);
  near(removed([a,b,a]),removed([a,b]));
});
test('curved edge cuts, crossing strokes and closed outlines separate the expected pieces',()=>{
  const wave=Array.from({length:201},(_,i)=>[i,100+45*Math.sin(i*.049)]);
  for(const path of [smoothStroke(wave,60,.5),[[50,50],[150,150],[50,150],[150,50]],
    [[50,50],[150,50],[150,150],[50,150],[50,50]]]){
    const regions=roundStroke(path,.6);
    assert.equal(regions.length,1);
    const after=applyOperation(square,profile(regions));
    assert.equal(connectedParts(after.pieces).length,2);
    assert.ok(materialArea(after)>39700);
  }
});
test('tracing retains islands inside holes and keeps diagonal contacts disconnected',()=>{
  const grid=Array.from({length:20},(_,y)=>Array.from({length:20},(_,x)=>
    (x>=2&&x<18&&y>=2&&y<18&&!(x>=6&&x<14&&y>=6&&y<14))||(x>=9&&x<11&&y>=9&&y<11)));
  const {regions,count}=traceMask(grid,{size:200,smooth:0});
  assert.equal(count,2);assert.equal(regions.flat().length,3);
  const lesson=validateLesson(vectorLesson(regions,200));
  const state=applyOperation(square,lesson.operations[0]);
  near(materialArea(state),19600);
  assert.equal(traceMask([[1,0],[0,1]],{smooth:0}).count,2);
  assert.match(outlineArt(state,false),/width="200mm"/);
});
test('a branch following reordered v2 operations retains unique step identifiers',()=>{
  const base=validateLesson({schemaVersion:2,title:'A',paper:DEFAULT_PAPER,cursor:1,operations:[
    {type:'unfold',uid:'step-1'},{type:'unfold',uid:'step-0'}
  ]});
  const next=validateLesson(appendOperation(base,{type:'unfold'}));
  assert.equal(new Set(next.operations.map(op=>op.uid)).size,2);
});
test('snap index remains active for more than 400 polygons',()=>{
  const parts=Array.from({length:450},(_,i)=>({matrix:[1,0,0,1,0,0],polygon:rect(i*2,0,i*2+1,1)}));
  assert.deepEqual(snapTargets({pieces:parts},[850,0],.1)[0],[[850,0],'vertex']);
});

import {flower} from '../src/templates.js';
import {ellipse,area} from '../src/geometry.js';
import {faceContours} from '../src/profiles.js';
import {intersection} from '../src/guides.js';

test('thirty holes through four layers keep area and closed contours',()=>{
  let s=flower.operations.slice(0,2).reduce(applyOperation,square);
  let expected=40000;
  for(let i=0;i<30;i++) {
    const x=5+i%5*17,y=5+Math.floor(i/5)*14,polygon=ellipse(x,y,x+7,y+7,24);
    s=applyOperation(s,s.pieces.length<350?{type:'cut',polygon}:profile([[polygon]]));
    expected-=4*area(polygon);
  }
  near(materialArea(s),expected);
  assert.equal(faceContours(s.pieces).flat().length,121);
});
test('construction guides intersect at their finite crossing, not parallel edges',()=>{
  assert.deepEqual(intersection([[1,1],[5,5]],[[1,5],[5,1]]),[3,3]);
  assert.equal(intersection([[0,1],[10,1]],[[0,2],[10,2]]),null);
});
