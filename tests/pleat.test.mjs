import test from 'node:test';
import assert from 'node:assert/strict';
import {applyOperation,appendOperation,materialArea,replay,validateLesson,worldBounds,DEFAULT_PAPER} from '../src/engine.js';
import {joints,pleatMotion} from '../src/joints.js';
import {point3,projected} from '../src/space.js';
import {templates,screenFolds,flower} from '../src/templates.js';
import {compileData,timeline} from '../src/cache.js';
import {rect} from '../src/geometry.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} vs ${b}`);
const move=(state,percent)=>({type:'pleat',foldUids:state.folds.map(j=>j.uid),percent});
const sunset=templates.find(t=>t.id==='sunset');
function continuous(state){
  for(const j of joints(state))for(const {a,b,p,q} of j.segments)
    for(const v of [a,b])point3(p,v).forEach((x,k)=>near(x,point3(q,v)[k]));
}
function samePose(a,b){
  const faces=new Map(b.pieces.map(p=>[p.face,p]));
  for(const p of a.pieces)for(const v of p.polygon){
    const other=point3(faces.get(p.face),v);
    point3(p,v).forEach((x,k)=>near(x,other[k]));
  }
}
for(const t of templates.filter(t=>['sunset','lantern'].includes(t.id))){
  test(t.id+' retains artwork, apertures and hinge orientations across synchronized folds',()=>{
    const start=replay(t.paper,t.operations),motion=pleatMotion(start);
    assert.equal(motion.percent,100);
    let state=start;
    for(const percent of [70,0,25,99,0,100]){
      state=applyOperation(state,move(state,percent));
      near(pleatMotion(state).percent,percent);
      near(materialArea(state),materialArea(start));
      assert.equal(state.paint,start.paint);
      assert.deepEqual(new Set(state.pieces.map(p=>p.polygon)),new Set(start.pieces.map(p=>p.polygon)));
      continuous(state);
      samePose(state,motion.at(percent).snapshot());
      if(percent===0){
        near(worldBounds(projected(state)).width,t.paper.width);
        assert.ok(state.pieces.every(p=>!p.pose));
      }
    }
    samePose(state,start);
    assert.deepEqual(state.folds,start.folds);
  });
}
test('horizontal and vertical screen presets match the seven sunset angles on trimmed paper',()=>{
  for(const vertical of [true,false]){
    const bounds={x:10,y:20,width:160,height:176};
    const trim={type:'region',polygon:rect(10,20,170,196),keep:'inside'};
    const s=replay(DEFAULT_PAPER,[trim,...screenFolds(bounds,vertical)]);
    assert.deepEqual(s.folds.map(j=>j.angle),[26,-52,52,-52,52,-52,52]);
    assert.ok(s.folds.every(j=>j.direction===(vertical?'x':'y')));
    const flat=applyOperation(s,move(s,0));
    for(const [key,value] of Object.entries(bounds))near(worldBounds(flat)[key],value);
    const punched=applyOperation(flat,{type:'cut',polygon:rect(20,25,25,30)});
    const closed=applyOperation(punched,move(punched,100));
    continuous(closed);
    near(materialArea(closed),160*176-25);
    assert.equal(closed.domains,punched.domains);
  }
});
test('mixed angles restore the original template and survive JSON and checkpoint replay',()=>{
  const original=replay(sunset.paper,sunset.operations);
  const edit={type:'refold',foldUid:original.folds[2].uid,angle:17};
  const changed=applyOperation(original,edit);
  assert.equal(pleatMotion(changed).percent,null);
  const op=move(changed,100);
  const lesson=appendOperation(appendOperation(sunset,edit),op);
  const {snapshots}=timeline(compileData(JSON.parse(JSON.stringify(lesson))));
  samePose(snapshots.at(-1),original);
  samePose(snapshots.at(-2),changed);
  for(const invalid of [{percent:101},{percent:-1},{percent:'25'},{foldUids:['a','a']},{foldUids:[]}]){
    assert.throws(()=>validateLesson(appendOperation(sunset,{...op,...invalid})));
  }
  assert.throws(()=>compileData(appendOperation(sunset,{...op,foldUids:op.foldUids.toReversed()})),/song song/);
});
test('crossing or severed hinges are excluded, other folds stay editable',()=>{
  const cross=replay(flower.paper,flower.operations,2);
  assert.equal(pleatMotion(cross),null);
  const s=replay(sunset.paper,sunset.operations),flat=applyOperation(s,move(s,0));
  const split=applyOperation(flat,{type:'cut',polygon:rect(34,-1,36,161)});
  assert.equal(pleatMotion(split),null);
  assert.throws(()=>applyOperation(split,move(flat,30)),/song song/);
  assert.equal(applyOperation(split,{type:'refold',foldUid:split.folds[1].uid,angle:-25}).folds[1].angle,-25);
});
test('24-strip fan works from the opposite end, including a fully stacked sheet',()=>{
  for(const angle of [90,180]){
    const folds=Array.from({length:23},(_,i)=>{
      const x=200*(23-i)/24;
      return {type:'fold',a:[x,0],b:[x,200],side:-1,angle:i%2?-angle:angle};
    });
    const start=replay(DEFAULT_PAPER,folds);
    const flat=applyOperation(start,move(start,0));
    near(worldBounds(flat).width,200);
    const half=applyOperation(flat,move(flat,50));
    continuous(half);
    samePose(applyOperation(half,move(half,100)),start);
  }
});
