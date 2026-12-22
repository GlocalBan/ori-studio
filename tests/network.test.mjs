import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyOperation,appendOperation,materialArea,validateLesson,DEFAULT_PAPER,connectedParts} from '../src/engine.js';
import {buildNetwork,networkCreases,creaseParts,verticesAt,interpolate} from '../src/network.js';
import {templates} from '../src/templates.js';
import {compileData,timeline} from '../src/cache.js';
import {runTask} from '../src/tasks.js';
import {rect,distance} from '../src/geometry.js';
import {surface} from '../src/vector.js';
import {surfaceMask,blade,worldOnTriangle,materialTraces} from '../src/surface-cut.js';
import {creaseSegments,networkProjection} from '../src/view.js';
import {dxf,layersSVG} from '../src/publish.js';
const close=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`);
const l=(a,b,id='a',angle=60)=>({a,b,id,angle,stiffness:.85,radius:30});
const crease=(...lines)=>({type:'crease',lines});
const move=(angle,id='a')=>({type:'foldGroup',changes:[{id,angle}]});
const vertical=l([100,0],[100,200]),horizontal=l([0,100],[200,100],'b',-30);
const start=initialState();
const short=crease(l([100,50],[100,150]));
const plane={origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]};
const lesson={schemaVersion:1,title:'Test',paper:DEFAULT_PAPER,cursor:0,operations:[]};
test('finite fold bends a connected sheet locally without extending the guide',()=>{
  const s=applyOperation(start,short),m=s.net;
  assert.equal(m.faces.length,1);
  assert.ok(m.xyz.some(v=>Math.abs(v[2])>1));
  for(const [i,p] of m.uv.entries())if(Math.abs(p[0]-100)>30)assert.deepEqual(m.xyz[i],[...p,0]);
  const lines=networkCreases(m);
  close(lines.reduce((v,e)=>v+distance(e.a,e.b),0),100);
  close(materialArea(s),40000);
  assert.equal(connectedParts(s.pieces).length,1);
  const flat=applyOperation(s,move(0));
  assert.ok(flat.net.xyz.every(p=>Math.abs(p[2])<1e-6));
  assert.equal(start.net,undefined);
});
test('crossing creates a shared vertex and can be edited as independent segments',()=>{
  const s=applyOperation(start,crease(vertical,horizontal));
  assert.equal(s.net.faces.length,4);
  assert.equal(s.net.uv.filter(p=>distance([100,100],p)<1e-6).length,1);
  const parts=creaseParts(s.net,0);
  assert.equal(parts.length,2);
  const edit={...crease(...parts.map(({a,b},i)=>l(a,b,'part'+i))),splitId:'a'};
  const split=applyOperation(s,edit);
  assert.deepEqual(split.net.lines.map(x=>x.id),['b','part0','part1']);
  const moved=applyOperation(split,move(25,'part1'));
  assert.equal(moved.net.lines[1].angle,60);
  assert.equal(moved.net.lines[2].angle,25);
  assert.ok(moved.net.xyz.flat().every(Number.isFinite));
  assert.throws(()=>applyOperation(s,crease({...vertical,id:'overlap'})),/trùng/);
  assert.throws(()=>applyOperation(s,crease(l([20,0],[30,0],'rim'))),/phần giấy/);
});
test('pin a face or vertex, enforce angle locks and release constraints',()=>{
  const s=applyOperation(start,crease(vertical));
  for(const kind of ['face','vertex']){
    const at=[140,75],p=applyOperation(s,{type:'pin',at,kind,fixed:true});
    const q=applyOperation(p,move(90));
    for(const i of verticesAt(p.net,at,kind))assert.deepEqual(q.net.xyz[i],s.net.xyz[i]);
    assert.equal(applyOperation(q,{type:'pin',at,kind,fixed:false}).net.pins.length,0);
  }
  const locked=applyOperation(s,{type:'lockAngle',id:'a',locked:true});
  assert.throws(()=>applyOperation(locked,move(10)),/khóa/);
  close(applyOperation(applyOperation(locked,{type:'lockAngle',id:'a',locked:false}),move(30)).net.actual[0],30);
});
test('100 opening and closing cycles have no accumulated error',()=>{
  let s=applyOperation(start,crease(vertical));
  const original=s.net.xyz;
  for(let i=0;i<100;i++)s=applyOperation(applyOperation(s,move(0)),move(60));
  assert.deepEqual(s.net.xyz,original);
  close(s.net.peak,0);
});
test('3D cutter clips steep and stacked layers before mapping to original mm',()=>{
  for(const angle of [135,180]){
    const s=applyOperation(start,{...crease({...vertical,angle}),anchor:[30,100]});
    const opt={net:s.net,plane,path:rect(60,80,80,120),closed:true};
    const all=surfaceMask({...opt,mode:'all'}),front=surfaceMask({...opt,mode:'first'});
    const expected=800/Math.abs(Math.cos(angle*Math.PI/180));
    close(surface(all.regions),800+expected);
    close(surface(front.regions),expected);
    assert.equal(all.layers.length,2);
    const preview=runTask('blade',{...opt,mode:'all'});
    assert.deepEqual(preview.traces.map(t=>t.id).sort(),[0,1]);
    close(surface(preview.traces.map(t=>t.rings)),surface(all.regions));
    const focused=preview.traces.filter(t=>front.layers.includes(t.id));
    close(surface(focused.map(t=>t.rings)),expected);
    const chosen=surfaceMask({...opt,mode:'checked',selected:front.layers});
    close(surface(chosen.regions),expected);
    const trim=surfaceMask({...opt,mode:'checked',selected:front.layers,removeOutside:true});
    close(surface(trim.regions),20000-expected);
    const outside=applyOperation(s,{type:'surfaceCut',keep:'outside',regions:all.regions});
    const inside=applyOperation(s,{type:'surfaceCut',keep:'inside',regions:all.regions});
    close(materialArea(outside)+materialArea(inside),40000);
    close(materialArea(inside),800+expected);
    assert.ok(inside.net.actual[0]===null);
    assert.throws(()=>applyOperation(inside,move(15)),/cắt đứt/);
    for(const [i,p] of outside.net.uv.entries()){
      const old=interpolate(s.net,p);
      old.forEach((x,k)=>close(outside.net.xyz[i][k],x));
    }
  }
});
test('the starting panel wins a coplanar depth tie along the whole slit',()=>{
  const s=applyOperation(start,{...crease({...vertical,angle:180}),anchor:[30,100]});
  for(const panel of [0,1]){
    const frame=blade(s.net,s.net.faces[panel][0],[50,100,0]);
    const opt={net:s.net,plane:frame,path:[[-20,-10],[20,10]],closed:false,width:1};
    const first=runTask('blade',{...opt,mode:'first'}),all=runTask('blade',{...opt,mode:'all'});
    assert.deepEqual(first.layers,[panel]);
    close(surface(first.regions)*2,surface(all.regions),1e-4);
  }
});
test('surface outlines keep bends and holes without outlining triangle seams',()=>{
  const s=applyOperation(start,short);
  const rings=[rect(62,65,140,135),rect(80,80,120,110)];
  const traces=materialTraces(s.net,[{id:'p',rings}]);
  assert.equal(traces.length,1);
  assert.equal(traces[0].rings.length,2);
  close(surface([traces[0].rings]),surface([rings]));
  assert.ok(traces[0].world.flat().some(p=>Math.abs(p[2])>.01));
  traces[0].rings.forEach((ring,i)=>ring.forEach((uv,j)=>{
    const p=traces[0].world[i][j];
    interpolate(s.net,uv).forEach((n,k)=>close(p[k],n));
  }));
});
test('cutting a curved crease preserves paint, removes the cut from guides and permits replay',()=>{
  const red={type:'paint',regions:[[rect(10,10,190,190)]],color:'#ff0000',side:'both',opacity:1};
  const base=[red,short].reduce(appendOperation,lesson);
  const s=timeline(compileData(base)).snapshots.at(-1);
  const i=s.net.tris.findIndex(t=>t.some(j=>Math.abs(s.net.xyz[j][2])>1));
  const p=s.net.uv[s.net.tris[i][0]];
  const frame=blade(s.net,i,worldOnTriangle(s.net,i,p));
  assert.ok(frame.n.every(Number.isFinite));
  const mask=runTask('blade',{net:s.net,plane,path:[[80,100],[120,100]],closed:false,width:1,mode:'all'});
  const next=appendOperation(base,{type:'surfaceCut',regions:mask.regions,keep:'outside'});
  const {snapshots,validated}=timeline(compileData(JSON.parse(JSON.stringify(next))));
  const after=snapshots.at(-1);
  assert.equal(validated.schemaVersion,4);
  assert.ok(materialArea(after)<40000&&after.paint.length);
  const guides=creaseSegments(validated.operations,snapshots);
  assert.ok(guides.every(e=>Math.min(e.a[1],e.b[1])>100||Math.max(e.a[1],e.b[1])<100));
  assert.ok(dxf(after,guides).length);
  assert.ok(layersSVG(after,guides).includes('svg'));
  assert.equal(networkProjection(after).pieces.length,after.net.tris.length);
  const unfold={type:'unfold'},flat=applyOperation(after,unfold);
  assert.equal(flat.net,undefined);
  assert.deepEqual(creaseSegments([...validated.operations,unfold],[...snapshots,flat]),guides);
});
test('origami presets compile, preserve UV area and replay deterministically',()=>{
  for(const t of templates.filter(t=>t.schemaVersion===4)){
    const {snapshots}=timeline(compileData(t)),s=snapshots.at(-1);
    assert.deepEqual(s.net.xyz,timeline(compileData(t)).snapshots.at(-1).net.xyz);
    const before=snapshots[t.operations.findIndex(op=>op.type==='crease')];
    close(materialArea(s),materialArea(before));
    if(t.id==='lantern-net')assert.ok(materialArea(before)<t.paper.width*t.paper.height);
    assert.equal(s.net.hits.length,0);
    close(s.net.peak,0);
  }
});
test('dense incompatible cycles relax from the previous mesh without corrupting the sheet',()=>{
  const lines=Array.from({length:98},(_,i)=>{
    const x=200*(i+1)/99;
    return l([x,0],[x,200],String(i),0);
  });
  for(const y of [200/3,400/3])lines.push(l([0,y],[200,y],String(lines.length),0));
  const s=applyOperation(start,crease(...lines));
  const op={type:'foldGroup',changes:lines.map(({id},i)=>({id,angle:i%2?40:-40}))};
  for(const fast of [true,false]){
    const m=buildNetwork(s,op,fast);
    assert.equal(m.faces.length,297);
    assert.equal(m.uv,s.net.uv);
    assert.ok(m.xyz.flat().every(Number.isFinite));
    assert.ok(m.peak<.25);
  }
  assert.ok(s.net.xyz.every(p=>p[2]===0));
});
test('v4 validation rejects invalid drivers and preserves legacy operations',()=>{
  const base=appendOperation(lesson,short);
  for(const angle of [181,null,NaN,'90'])assert.throws(()=>validateLesson(appendOperation(base,move(angle))));
  assert.throws(()=>validateLesson({...base,schemaVersion:3}));
  assert.throws(()=>compileData(appendOperation(base,move(20,'gone'))),/Bước 2/);
  assert.throws(()=>compileData(appendOperation(base,short)),/tồn tại/);
  assert.throws(()=>validateLesson(appendOperation(base,{type:'pin',at:[1,Infinity],fixed:true,kind:'vertex'})));
  assert.equal(lesson.schemaVersion,1);
});
