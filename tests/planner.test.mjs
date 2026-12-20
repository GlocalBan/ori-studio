import test from 'node:test';
import assert from 'node:assert/strict';
import {maskFromRGBA,normalizeMask,planSilhouette,components} from '../src/planner.js';
import {replay,materialArea,validateLesson} from '../src/engine.js';
import {pointInConvex} from '../src/geometry.js';
test('alpha is composited over white',()=>{const m=maskFromRGBA(new Uint8ClampedArray([0,0,0,0,0,0,0,255]),2,1);assert.deepEqual(m,[[false,true]]);});
test('inverted threshold handles a bright subject',()=>assert.deepEqual(maskFromRGBA([255,255,255,255,0,0,0,255],2,1,150,true),[[true,false]]));
test('empty and all-foreground image masks are rejected',()=>{assert.throws(()=>normalizeMask([[false,false]],16));assert.throws(()=>normalizeMask([[true,true]],16));});
test('normalization creates symmetric output when requested',()=>{const m=Array.from({length:10},(_,y)=>Array.from({length:10},(_,x)=>x>1&&x<4&&y>1&&y<8));const out=normalizeMask(m,16,true);assert.ok(out.every(r=>r.every((v,x)=>v===r[15-x])));});
test('component counter distinguishes isolated regions',()=>assert.equal(components([[true,false,true],[false,false,true]]),2));
for(const symmetric of [true,false])test(`silhouette plan reproduces every target cell, symmetric=${symmetric}`,()=>{
  const n=16,m=Array.from({length:n},(_,y)=>Array.from({length:n},(_,x)=>x>=3&&x<13&&y>=3&&y<13&&!(x>=6&&x<10&&y>=6&&y<10)));
  const plan=planSilhouette(m,{symmetric}),l=validateLesson(plan),s=replay(l.paper,l.operations);
  const filled=plan.mask.flat().filter(Boolean).length;assert.ok(Math.abs(materialArea(s)-filled*(200/n)**2)<1e-4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)assert.equal(s.pieces.some(p=>pointInConvex([(x+.5)*200/n,(y+.5)*200/n],p.polygon)),plan.mask[y][x]);
  assert.equal(l.operations.some(o=>o.type==='fold'),symmetric);assert.ok(l.operations.length<=200);
});
test('planner rejects unsupported resolution and empty shape',()=>{assert.throws(()=>planSilhouette(Array.from({length:8},()=>Array(8).fill(true))));assert.throws(()=>planSilhouette(Array.from({length:16},()=>Array(16).fill(false))));});
