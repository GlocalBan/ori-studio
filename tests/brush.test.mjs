import test from 'node:test';
import assert from 'node:assert/strict';
import {brushes,flowProfile,validateBrush,validFlow} from '../src/brush.js';
import {drawingFill,inside,surface} from '../src/vector.js';
import {appendOperation,validateLesson} from '../src/engine.js';
import {flower} from '../src/templates.js';

const stroke=(line,brush,flow)=>drawingFill({lines:[line],kind:'stroke',settings:{width:10},brush,flows:[flow]}).regions;
const path=[[20,100],[180,100]];
const hit=(r,p)=>r.some(q=>inside(q,p));
test('pressure survives straight-line simplification and controls the physical width',()=>{
  const raw=[[20,100],[100,100],[180,100]];
  const samples=[.04,1,.04].map((force,i)=>({time:10*i,force}));
  const flow=flowProfile(raw,samples,1);
  assert.ok(validFlow(flow));
  assert.ok(flow[0]<.4&&flow[Math.floor(flow.length/2)]>.94);
  const mask=stroke(path,{...brushes.round,sensitivity:100},flow);
  assert.ok(hit(mask,[100,104])&&!hit(mask,[23,104]));
  assert.equal(mask.length,1);
});
test('faster motion thins a brush independently of zoom, fixed-width pen ignores speed',()=>{
  const speed=dt=>[{time:0},{time:dt}];
  const slow=flowProfile(path,speed(900),1),fast=flowProfile(path,speed(50),1);
  assert.deepEqual(fast,flowProfile([[10,50],[90,50]],speed(50),.5));
  assert.ok(surface(stroke(path,brushes.soft,fast))<surface(stroke(path,brushes.soft,slow))*.65);
  assert.deepEqual(stroke(path,brushes.round,slow),stroke(path,brushes.round,fast));
});
test('independent tapers preserve loop seams and angled nib rotates',()=>{
  const pen={...brushes.round,end:35};
  const shape=stroke(path,pen);
  assert.ok(hit(shape,[21,104])&&!hit(shape,[179,104])&&hit(shape,[179,100]));
  const loop=[...path,[180,170],[20,170],path[0]];
  assert.deepEqual(stroke(loop,pen),stroke(loop,brushes.round));
  const along=stroke(path,{...brushes.flat,angle:0}),across=stroke(path,{...brushes.flat,angle:90});
  assert.ok(!hit(along,[90,104])&&hit(across,[90,104]));
  assert.ok(surface(across)>surface(along)*3);
});
test('saved brush and input samples reproduce the same outline after JSON round trip',()=>{
  const brush=brushes.ink,flow=[.35,1,.6];
  const fill={brush,kind:'stroke',roundness:0,holes:true,close:false,selected:[],gap:.5,pressure:false};
  const style={width:10,pitch:6,cap:'round',pattern:'solid',fill};
  const op={type:'paint',color:'#225577',opacity:1,side:'visible',regions:stroke(path,brush,flow),style,sketch:[path],layers:[{flow}]};
  const lesson=appendOperation({...flower,cursor:0},op);
  const restored=validateLesson(JSON.parse(JSON.stringify(lesson))).operations[0];
  assert.deepEqual(stroke(restored.sketch[0],restored.style.fill.brush,restored.layers[0].flow),op.regions);
  for(const bad of [{angle:181},{start:-1},{end:99},{sensitivity:NaN},{tip:'unknown'}])
    assert.throws(()=>validateBrush({...brush,...bad}));
  assert.ok(!validFlow([.5,2])&&!validFlow(new Array(130).fill(1)));
});
