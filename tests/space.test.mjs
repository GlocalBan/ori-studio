import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyOperation,materialArea,replay,validateLesson,DEFAULT_PAPER} from '../src/engine.js';
import {point3,projected} from '../src/space.js';
import {collisions,sweep} from '../src/contact.js';
import {material,cloth} from '../src/cloth.js';
import {rect} from '../src/geometry.js';
import {compileData,timeline} from '../src/cache.js';
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-4,`${x} differs from ${y}`);
const fold={type:'fold',a:[100,0],b:[100,200],side:-1,kind:'valley',angle:90};
const profile={type:'profile',regions:[[rect(120,70,140,90)]],keep:'outside',plane:'p1'};
const original=initialState();
const right=applyOperation(original,fold);
for(const angle of [-180,-90,0,45,90,135,180])test('rigid fold '+angle+' degrees',()=>{
  const result=applyOperation(original,{...fold,angle});
  near(materialArea(result),40000);
  const p=result.pieces.find(p=>p.face==='p1');
  const [x,y,z]=point3(p,[200,40]);
  near(x,100+100*Math.cos(angle*Math.PI/180));near(y,40);near(z,100*Math.sin(angle*Math.PI/180));
  assert.deepEqual(collisions(result).ids,[]);
});
test('reference plane retains true dimensions and ignores an edge-on face',()=>{
  assert.equal(projected(right,'p1').pieces.length,1);
  const cut=applyOperation(right,profile);
  near(materialArea(cut),39600);
  near(materialArea(applyOperation(right,{...profile,keep:'inside'})),400);
  assert.equal(cut.pieces.find(p=>p.face==='p0').polygon.length,4);
});
test('first layer and checked layer cuts through a stacked sheet',()=>{
  const flat=applyOperation(original,{...fold,angle:180});
  const base={...profile,regions:[[rect(10,10,30,30)]]};
  near(materialArea(applyOperation(flat,base)),39200);
  for(const opts of [{targets:['p0']},{front:true}])near(materialArea(applyOperation(flat,{...base,...opts})),39600);
});
test('region with an interior hole preserves its island',()=>{
  const cut=applyOperation(original,{...profile,plane:undefined,regions:[[rect(10,10,60,60),rect(25,25,35,35)]]});
  near(materialArea(cut),37600);
});
test('crossing through an upright panel triggers a warning, stacked surfaces do not',()=>{
  const wall={face:'p1',polygon:rect(0,0,200,200),matrix:[1,0,0,1,0,0],pose:[[0,0,1],[0,1,0],[120,0,-100]]};
  const mixed={pieces:[{...original.pieces[0],face:'p0'},wall]};
  assert.equal(collisions(mixed).ids.length,2);
  assert.equal(sweep(original,{...fold,angle:180}).ids.length,0);
});
test('connected panels follow subsequent folds without changing material area',()=>{
  const op={...fold,plane:'p1',a:[150,0],b:[150,200],angle:45};
  const result=applyOperation(right,op);
  near(materialArea(result),40000);
  assert.equal(result.pieces.length,3);
  near(point3(result.pieces.find(p=>p.face==='p11'),[200,50])[2],50+50*Math.SQRT1_2);
});
test('v2 lesson, worker checkpoints, palette and material round trip',()=>{
  const value={schemaVersion:2,title:'Sample',paper:DEFAULT_PAPER,operations:[fold,profile,...Array.from({length:28},()=>({type:'unfold'}))],cursor:2,material:material('origami')};
  const {validated,snapshots}=timeline(compileData(JSON.parse(JSON.stringify(value))));
  assert.deepEqual(snapshots[17],replay(validated.paper,validated.operations,17));
  near(materialArea(snapshots.at(-1)),39600);
  assert.throws(()=>validateLesson({...value,operations:[{...fold,angle:999}]}));
  assert.throws(()=>validateLesson({...value,operations:[{...profile,targets:['bogus']}]}));
});
test('XPBD keeps the pinned vertex fixed, falls under gravity, and respects the table',()=>{
  const vertices=[[0,0,10],[40,0,10],[0,40,10]];
  const simulation=cloth(vertices,[[0,1,2]],material('thin'),0);
  simulation.pin(0,vertices[0]);
  for(let i=0;i<60;i++)simulation.step();
  assert.equal(simulation.x[2],10);
  assert.ok(simulation.x[5]<10&&simulation.x[5]>=0);
  assert.equal(vertices[1][2],10);
});

test('replaying flat cuts after a fold angle edit uses the original working plane',()=>{
  const polygon=rect(120,70,140,90);
  for(const op of [
    {type:'cut',polygon},
    {type:'region',keep:'outside',polygon},
    {type:'slit',points:[[120,70],[140,90]],width:1}
  ]) assert.throws(()=>applyOperation(right,op),/không chạm/);
  const tilt=applyOperation(original,{...fold,angle:60});
  near(materialArea(applyOperation(tilt,{type:'cut',polygon})),39200);
  near(materialArea(applyOperation(tilt,{type:'region',keep:'inside',polygon})),800);
});
