import test from 'node:test';
import assert from 'node:assert/strict';
import {applyOperation,initialState,materialArea,worldBounds,validateLesson,replay,appendOperation} from '../src/engine.js';
import {joints} from '../src/joints.js';
import {layersAt} from '../src/atlas.js';
import {projected,point3} from '../src/space.js';
import {flower,templates} from '../src/templates.js';
import {compileData,timeline} from '../src/cache.js';
import {runTask} from '../src/tasks.js';
import {rect,area} from '../src/geometry.js';

const change=(foldUid,angle=0)=>({type:'refold',foldUid,angle});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} vs ${b}`);
const ref=(s,i,n=0)=>applyOperation(s,change(s.folds[i].uid,n));
const square=flower.operations.slice(0,2).reduce(applyOperation,initialState());
const holes=flower.operations.slice(0,-1).reduce(applyOperation,initialState());
for(const [first,next] of [[0,1],[1,0]]){
  test('open the cut flower in order '+[first,next].join(', '),()=>{
    const partial=ref(holes,first),flat=ref(partial,next);
    near(worldBounds(partial).width,first?99:198);
    near(worldBounds(partial).height,first?198:99);
    near(worldBounds(flat).width,198);near(worldBounds(flat).height,198);
    assert.equal(partial.folds[next].angle,180);
    for(const state of [partial,flat]){
      near(materialArea(state),materialArea(holes));
      assert.deepEqual(new Set(state.pieces.map(p=>p.polygon)),new Set(holes.pieces.map(p=>p.polygon)));
    }
    for(const p of flat.pieces)for(const v of p.polygon)point3(p,v).forEach((x,i)=>near(x,v[i]||0));
  });
}
test('cursor hits count material layers and respect holes and angle changes',()=>{
  const count=s=>layersAt(s,projected(s),'',[30,30]).length;
  assert.equal(count(square),4);
  assert.equal(count(ref(square,0)),2);
  assert.equal(count(ref(ref(square,1),0)),1);
  const punched=applyOperation(square,{type:'cut',polygon:rect(20,20,40,40)});
  assert.equal(count(punched),0);
  assert.equal(count(ref(square,0,90)),2);
});
test('a refold keeps tilted lantern seams connected and does not trim the sheet',()=>{
  const {paper,operations}=templates.find(t=>t.id==='lantern');
  const base=replay(paper,operations);
  let s=ref(base,1,-34);
  assert.equal(s.folds[1].angle,-34);
  assert.equal(base.folds[1].angle,-96);
  for(const i of [3,0,2,4,1]){
    s=ref(s,i);
    for(const j of joints(s))for(const {p,q,a,b} of j.segments)for(const v of [a,b]){
      const u=point3(p,v),w=point3(q,v);
      u.forEach((x,k)=>near(x,w[k]));
    }
  }
  near(materialArea(s),materialArea(base));near(worldBounds(projected(s)).width,240);
  assert.ok(s.pieces.every(p=>!p.pose));
});
test('a partial crossing fold blocks a bent axis until the crossing opens',()=>{
  const bent=ref(square,1,90);
  assert.throws(()=>ref(bent,0),e=>e.blocker===bent.folds[1].uid);
  near(worldBounds(ref(ref(bent,1),0)).width,200);
});
test('a cut across the entire hinge invalidates that crease',()=>{
  const s=applyOperation(square,{type:'cut',polygon:rect(97,-1,105,110)});
  assert.throws(()=>ref(s,0),/không còn/);
  assert.equal(ref(s,1).folds[1].angle,0);
});
test('v1 upgrade, worker checkpoints, UID validation and full unfold',()=>{
  const base={...flower,cursor:11};
  const lesson=validateLesson(JSON.parse(JSON.stringify(appendOperation(base,change('step-0')))));
  assert.equal(lesson.schemaVersion,2);
  assert.equal(lesson.operations[11].foldUid,lesson.operations[0].uid);
  const frames=timeline(compileData(lesson)).snapshots;
  assert.equal(frames[11].folds[0].angle,180);
  assert.equal(frames[12].folds[0].angle,0);
  assert.throws(()=>compileData(appendOperation(lesson,change('missing'))),/Bước 13/);
  assert.throws(()=>validateLesson(appendOperation(lesson,change('step-1',181))));
  assert.throws(()=>applyOperation(applyOperation(square,{type:'unfold'}),change('step-0')),/không còn/);
});
test('preview identifies removed material on the first unlocked layer only',()=>{
  const targets=square.pieces.slice(0,-1).map(p=>p.face);
  const op={type:'profile',regions:[[rect(15,15,35,35)]],keep:'outside',front:true,targets};
  const {loss,snapshot}=runTask('preview',{state:square,op});
  assert.equal(loss.length,1);
  assert.equal(loss[0].id,targets.at(-1));
  near(area(loss[0].rings[0]),400);
  near(materialArea(snapshot),39600);
  assert.equal(layersAt(snapshot,snapshot,'',[25,25]).length,3);
});
