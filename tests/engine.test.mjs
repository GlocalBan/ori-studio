import test from 'node:test';
import assert from 'node:assert/strict';
import {connectedParts,DEFAULT_PAPER,initialState,applyOperation,replay,materialArea,worldBounds,appendOperation,validateLesson} from '../src/engine.js';
import {rect,pointInConvex,area,cutOutline} from '../src/geometry.js';
import {templates} from '../src/templates.js';
const fold={type:'fold',a:[100,0],b:[100,200],side:-1,kind:'valley'};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} ~= ${b}`);
const blank=()=>({schemaVersion:1,title:'Test',paper:{...DEFAULT_PAPER},operations:[],cursor:0});
test('fold preserves original material area and halves world width',()=>{const s=applyOperation(initialState(),fold);close(materialArea(s),40000);close(worldBounds(s).width,100);assert.equal(s.pieces.length,2);});
test('fold and cut removes both layers in unfolded space',()=>{
  const s=replay(DEFAULT_PAPER,[fold,{type:'cut',polygon:rect(20,20,40,40)}]);close(materialArea(s),39200);
  assert.equal(s.pieces.some(p=>pointInConvex([30,30],p.polygon)),false);
  assert.equal(s.pieces.some(p=>pointInConvex([170,30],p.polygon)),false);
  assert.equal(s.pieces.some(p=>pointInConvex([100,100],p.polygon)),true);
});
test('two folds and one square cut remove four copies',()=>{
  const s=replay(DEFAULT_PAPER,[fold,{type:'fold',a:[0,100],b:[100,100],side:1,kind:'valley'},{type:'cut',polygon:rect(20,20,40,40)}]);close(materialArea(s),38400);
});
test('unfold restores coordinates while preserving cuts',()=>{
  const ops=[fold,{type:'cut',polygon:rect(20,20,40,40)},{type:'unfold'}],s=replay(DEFAULT_PAPER,ops);
  close(materialArea(s),39200);close(worldBounds(s).width,200);assert.ok(s.pieces.every(p=>p.matrix.every((v,i)=>v===[1,0,0,1,0,0][i])));
});
test('operations do not mutate previous snapshot',()=>{const s=initialState(),before=JSON.stringify(s);applyOperation(s,fold);assert.equal(JSON.stringify(s),before);});
test('fold missing sheet is rejected',()=>assert.throws(()=>applyOperation(initialState(),{...fold,a:[300,0],b:[300,200]})));
test('cut missing sheet is rejected',()=>assert.throws(()=>applyOperation(initialState(),{type:'cut',polygon:rect(300,300,400,400)})));
test('cut removing all paper is rejected',()=>assert.throws(()=>applyOperation(initialState(),{type:'cut',polygon:rect(-1,-1,201,201)})));
test('branch after undo removes redo operations',()=>{
  let history=appendOperation(blank(),fold);history=appendOperation(history,{type:'unfold'});history.cursor=1;
  const branched=appendOperation(history,{type:'cut',polygon:rect(0,0,10,10)});
  assert.equal(branched.operations.length,2);assert.equal(branched.operations[1].type,'cut');assert.equal(history.operations[1].type,'unfold');
});
test('replay at undo/redo cursor produces deterministic snapshots',()=>{const s=replay(DEFAULT_PAPER,[fold],0);close(materialArea(s),40000);close(worldBounds(s).width,200);assert.deepEqual(replay(DEFAULT_PAPER,[fold],1),replay(DEFAULT_PAPER,[fold],1));});
test('invalid replay cursor is rejected',()=>assert.throws(()=>replay(DEFAULT_PAPER,[],1)));
test('JSON round trip preserves geometry',()=>{const l=validateLesson({...blank(),operations:[fold],cursor:1});const round=validateLesson(JSON.parse(JSON.stringify(l)));assert.deepEqual(replay(l.paper,l.operations),replay(round.paper,round.operations));});
test('unknown operations, invalid colors, NaN and oversized inputs rejected',()=>{
  assert.throws(()=>validateLesson({...blank(),operations:[{type:'eval',script:'alert(1)'}]}));
  assert.throws(()=>validateLesson({...blank(),paper:{...DEFAULT_PAPER,front:'url(evil)'}}));
  assert.throws(()=>validateLesson({...blank(),operations:[{...fold,a:[NaN,0]}]}));
  assert.throws(()=>validateLesson({...blank(),operations:Array(201).fill({type:'unfold'})}));
  assert.throws(()=>validateLesson({...blank(),cursor:-1}));
});
test('metadata and prototype pollution fields are not copied',()=>{const raw=JSON.parse(JSON.stringify(blank()).slice(0,-1)+',"__proto__":{"polluted":true},"extra":"ignored"}');const l=validateLesson(raw);assert.equal(l.extra,undefined);assert.equal(Object.prototype.polluted,undefined);assert.equal(Object.hasOwn(l,'__proto__'),false);});
test('all bundled templates replay successfully',()=>{for(const t of templates){const l=validateLesson(t);const s=replay(l.paper,l.operations);assert.ok(materialArea(s)>0);}});
test('invalid import does not mutate a valid lesson object',()=>{const l=blank(),snapshot=JSON.stringify(l);assert.throws(()=>validateLesson({...l,operations:[{type:'bad'}]}));assert.equal(JSON.stringify(l),snapshot);});

test('finite straight slit crosses both folded layers and survives unfolding',()=>{
  const slit={type:'slit',points:[[50,-10],[50,210]]};
  const result=replay(DEFAULT_PAPER,[fold,slit,{type:'unfold'}]);
  close(materialArea(result),40000-2*200*.6);
  for(const x of [50,150])assert.ok(!result.pieces.some(p=>pointInConvex([x,100],p.polygon)));
});
test('connected slit stays open and replays as one step',()=>{
  const op={type:'slit',points:[[20,20],[80,20],[80,80]]};
  const lesson=validateLesson({...blank(),operations:[op],cursor:1});
  const result=replay(lesson.paper,lesson.operations);
  const contains=q=>result.pieces.some(p=>pointInConvex(q,p.polygon));
  for(const q of [[50,20],[80,20],[80,50]])assert.ok(!contains(q));
  for(const q of [[50,50],[90,20],[80,90]])assert.ok(contains(q));
  close(materialArea(replay(lesson.paper,lesson.operations,0)),40000);
});
test('rejects malformed or off-paper slits',()=>{
  for(const points of [[],[[0,0]],[[1,1],[1,1]],[[1,1],[Infinity,2]],Array.from({length:65},(_,i)=>[i,1])])
    assert.throws(()=>validateLesson({...blank(),operations:[{type:'slit',points}]}));
  assert.throws(()=>applyOperation(initialState(),{type:'slit',points:[[-1,-1],[-2,-2]]}));
});

test('concave region cuts both layers in one step, preserving the notch',()=>{
  const outline=[[10,10],[90,10],[90,80],[60,80],[60,40],[40,40],[40,80],[10,80]];
  for(const polygon of [outline,outline.slice().reverse()]) {
    const operations=[fold,{type:'region',polygon},{type:'unfold'}];
    const lesson=validateLesson({...blank(),operations});
    const result=replay(DEFAULT_PAPER,lesson.operations);
    close(materialArea(result),40000-2*area(outline));
    for(const x of [50,150]) assert.ok(result.pieces.some(p=>pointInConvex([x,60],p.polygon)));
    for(const x of [20,180]) assert.ok(!result.pieces.some(p=>pointInConvex([x,60],p.polygon)));
  }
});
test('rejects crossing or degenerate regions and accepts straight subdivisions',()=>{
  for(const polygon of [[[0,0],[20,20],[0,10],[30,0]],[[0,0],[1,1],[2,2]],[[0,0],[10,0],[0,10],[10,0],[20,40]]])
    assert.throws(()=>validateLesson({...blank(),operations:[{type:'region',polygon}]}));
  close(materialArea(applyOperation(initialState(),{type:'region',polygon:[[0,0],[5,0],[10,0],[10,10],[0,10]]})),39900);
});
test('rounded, rotated, asymmetric and high resolution shapes cut their exact polygon area',()=>{
  for(const [kind,options] of [['rect',{radius:8}],['rect',{radius:50}],['triangle',{apex:0}],['ellipse',{segments:64}]]) {
    const polygon=cutOutline(kind,[100,100],40,20,{...options,angle:47});
    const result=applyOperation(initialState(),{type:'cut',polygon});
    close(materialArea(result),40000-area(polygon));
    if(kind==='ellipse')assert.equal(polygon.length,64);
    if(kind==='triangle')close(area(polygon),400);
    if(kind==='rect')assert.ok(area(polygon)<800);
  }
});
test('custom slit width is preserved and bounded',()=>{
  const slit={type:'slit',points:[[0,100],[200,100]],width:2};
  const lesson=validateLesson({...blank(),operations:[slit]});
  close(materialArea(replay(DEFAULT_PAPER,lesson.operations)),39600);
  for(const width of [-1,0,11]) assert.throws(()=>validateLesson({...blank(),operations:[{...slit,width}]}));
});

test('inside and outside partition a folded, previously cut sheet after JSON replay',()=>{
  const polygon=[[-10,20],[80,20],[80,80],[60,80],[60,40],[40,40],[40,80],[-10,80]];
  const prefix=[fold,{type:'cut',polygon:rect(10,30,20,40)}];
  const base=replay(DEFAULT_PAPER,prefix);
  const products=['inside','outside'].map(keep=>{
    const operations=[...prefix,{type:'region',polygon,keep},{type:'unfold'}];
    const saved=validateLesson(JSON.parse(JSON.stringify({...blank(),operations,cursor:4})));
    assert.equal(saved.operations[2].keep,keep);
    return replay(saved.paper,saved.operations);
  });
  const [inside,outside]=products;
  close(materialArea(inside),2*(80*60-20*40-100));
  close(materialArea(inside)+materialArea(outside),materialArea(base));
  const has=(s,q)=>s.pieces.some(p=>pointInConvex(q,p.polygon));
  for(const x of [15,185])assert.ok(products.every(s=>!has(s,[x,35])));
  for(const x of [30,170])assert.ok(has(inside,[x,60])&&!has(outside,[x,60]));
  for(const x of [50,150])assert.ok(!has(inside,[x,60])&&has(outside,[x,60]));
});
test('legacy regions remove the interior and invalid or empty selections are rejected',()=>{
  const region={type:'region',polygon:rect(20,30,80,90)};
  const lesson=validateLesson({...blank(),operations:[region]});
  assert.equal(lesson.operations[0].keep,'outside');
  close(materialArea(replay(lesson.paper,lesson.operations)),40000-3600);
  assert.throws(()=>validateLesson({...blank(),operations:[{...region,keep:'other'}]}));
  for(const polygon of [rect(-50,-50,-10,-10),rect(-10,-10,210,210)]) {
    for(const keep of ['inside','outside'])assert.throws(()=>applyOperation(initialState(),{type:'region',polygon,keep}));
  }
});

test('a finite slit only separates paper when no bridge remains',()=>{
  const count=operations=>connectedParts(replay(DEFAULT_PAPER,operations).pieces).length;
  const slit={type:'slit',points:[[0,100],[190,100]]};
  assert.equal(count([slit]),1);
  assert.equal(count([slit,{type:'slit',points:[[190,100],[210,100]]}]),2);
  assert.equal(count([{type:'slit',points:[[0,0],[200,200]]}]),2);
  assert.equal(count([{type:'cut',polygon:rect(30,30,170,170)}]),1);
  assert.equal(count([fold]),1);
  assert.equal(count([fold,{type:'slit',points:[[40,-10],[40,210]]}]),3);
});
test('selected component and complement survive replay and conserve post-cut area',()=>{
  for(const op of [{type:'slit',points:[[0,20],[40,70],[200,50]],width:1},
                   {type:'cut',polygon:rect(-1,80,201,120)}]) {
    const whole=applyOperation(initialState(),op);
    const pieces=connectedParts(whole.pieces);
    assert.equal(pieces.length,2);
    const products=[false,true].map(rest=>{
      const saved=validateLesson({...blank(),operations:[{...op,part:{index:0,rest}}]});
      return replay(DEFAULT_PAPER,saved.operations);
    });
    close(materialArea(products[0])+materialArea(products[1]),materialArea(whole));
    close(materialArea(products[0]),materialArea({pieces:pieces[0]}));
    assert.throws(()=>applyOperation(initialState(),{...op,part:{index:2,rest:false}}));
    assert.throws(()=>validateLesson({...blank(),operations:[{...op,part:{index:-1,rest:false}}]}));
  }
});
