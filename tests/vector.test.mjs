import test from 'node:test';
import assert from 'node:assert/strict';
import {regionsOf,ribbon,combine,inside,surface} from '../src/vector.js';
import {applyOperation,initialState,appendOperation,validateLesson,materialArea,replay} from '../src/engine.js';
import {rect} from '../src/geometry.js';
import {exportSVG} from '../src/view.js';
import {flower} from '../src/templates.js';
import {runTask} from '../src/tasks.js';

const close=r=>[...r,r[0]];
const square=rect(10,10,90,90),inner=rect(20,20,80,80);
const lines=square.map((p,i)=>[p,square[(i+1)%4]]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' != '+b);
const paint=(regions,extra={})=>({type:'paint',color:'#197864',opacity:1,side:'visible',regions,...extra});
const mask=[[square,inner]];
test('one-click fill closes open strokes temporarily and preserves nested holes',()=>{
  const fill=data=>runTask('drawingFill',data);
  const open=[[0,0],[100,0],[50,60]];
  const result=fill({lines:[open]});
  near(surface(result.regions),3000);
  assert.deepEqual(result.closures,[[open.at(-1),open[0]]]);
  assert.equal(open.length,3);
  assert.equal(fill({lines:[open],close:false}).stroke,true);
  const tinyGap=[...open,[.1,.2]];
  assert.equal(fill({lines:[tinyGap],close:false}).cells.length,0);
  assert.equal(fill({lines:[tinyGap]}).cells.length,1);
  const paths=[...lines,close(inner),close(rect(40,40,60,60))];
  near(surface(fill({lines:paths}).regions),3200);
  near(surface(fill({lines:paths,holes:false}).regions),6400);
  near(surface(fill({lines:[close([[0,0],[100,100],[100,0],[0,100]])]}).regions),5000);
});
test('stroke fill supports isolated lines, closure, outlines and mixed drawings',()=>{
  const fill=(lines,kind)=>runTask('drawingFill',{lines,kind,settings:{cap:'flat',width:4}});
  const stroke=[[0,100],[100,100]];
  near(surface(fill([stroke]).regions),400);
  near(surface(fill([...lines,stroke]).regions),6800);
  near(surface(fill([close(square)]).regions),6400);
  assert.ok(surface(fill([close(square)],'both').regions)>6400);
  assert.ok(!fill([close(square)],'stroke').regions.some(r=>inside(r,[50,50])));
  const multi=fill([close(square),[[100,0],[110,10],[120,0]]]);
  near(surface(multi.regions),6500);
});
test('round pen softens turns without closing open paths or punching holes at crossings',()=>{
  const pen=(path,roundness)=>runTask('drawingFill',{kind:'stroke',roundness,lines:[path],settings:{width:6}}).regions;
  const hit=(mask,p)=>mask.some(r=>inside(r,p));
  const path=[[0,0],[100,0],[100,100]];
  const rounded=pen(path,70);
  assert.ok(hit(rounded,[-2,0])&&hit(rounded,[100,102]));
  assert.ok(!hit(rounded,[-2.8,2.8])&&!hit(rounded,[80,20]));
  assert.ok(hit(pen(path,0),[102,0])&&!hit(rounded,[102,0]));
  const loop=pen(close(square),70);
  assert.ok(!hit(loop,[50,50]));
  for(const p of square)assert.ok(hit(loop,p));
  assert.ok(hit(pen([[0,0],[100,100],[100,0],[0,100]],70),[50,50]));
  assert.deepEqual(path,[[0,0],[100,0],[100,100]]);
});
test('saved fill settings preserve selection and reject invalid indices',()=>{
  const fill={kind:'both',holes:true,close:true,selected:[0],gap:.5,pressure:true,roundness:70};
  const style={width:2,pitch:6,cap:'round',pattern:'solid',fill};
  const base=appendOperation({...flower,cursor:0},paint(mask,{style,sketch:[close(square)]}));
  assert.deepEqual(validateLesson(base).operations[0].style,style);
  base.operations[0].style.fill.roundness=101;
  assert.throws(()=>validateLesson(base),/Độ bo/);
  base.operations[0].style.fill.roundness=70;
  base.operations[0].style.fill.selected=[1];
  assert.throws(()=>validateLesson(base),/làm đầy/);
});
test('detect a face between four independent strokes and suggest small bridges',()=>{
  const a=lines.map(l=>l.map(p=>[...p]));
  assert.equal(regionsOf(a).cells.length,1);
  a[3][1][1]+=.4;
  assert.equal(regionsOf(a,0).cells.length,0);
  const result=runTask('cells',{lines:a,gap:.5});
  assert.equal(result.bridges.length,1);
  near(surface(result.cells),6400);
  assert.equal(a[3][1][1],10.4);
});
test('self-crossing, touching, overdrawn and nested loops retain individual faces',()=>{
  const bow=close([[0,0],[100,100],[100,0],[0,100]]);
  const {cells}=regionsOf([bow]);
  assert.equal(cells.length,2);
  near(surface(cells),5000);
  assert.equal(cells.filter(r=>inside(r,[10,50])).length,1);
  const g=regionsOf([...lines,...lines,[[-10,50],[110,50]]]);
  assert.equal(g.cells.length,2);near(surface(g.cells),6400);
  const nest=regionsOf([close(square),close(inner),close(rect(40,40,60,60))]);
  assert.equal(nest.cells.length,3);
  near(surface(nest.cells),6400);
  near(surface(nest.cells.filter(r=>inside(r,[15,15]))),2800);
});
test('stroke caps, saw, dashed, parallel and pressure strips have physical widths',()=>{
  const path=[[0,0],[100,0]];
  near(surface(ribbon(path,{cap:'flat'})),200);
  near(surface(ribbon(path,{cap:'square'})),204);
  for(const style of ['wave','dash','parallel','saw'])assert.ok(surface(ribbon(path,{style}))>0);
  assert.ok(surface(ribbon(path,{pressure:[.2,.5]}))<surface(ribbon(path)));
  assert.ok(surface(ribbon(path,{width:50}))>5000);
  assert.throws(()=>ribbon(path,{width:51}));
});
test('union, subtraction, intersection and xor on selected vectors',()=>{
  for(const [op,expected] of Object.entries({union:6400,difference:2800,intersection:3600,xor:2800}))
    near(surface(combine([[[square]],[[inner]]],op)),expected);
});
test('ink stays in material coordinates through a fold, cut, refold and SVG export',()=>{
  const base=applyOperation(initialState(),paint(mask,{side:'both'}));
  const folded=applyOperation(base,flower.operations[0]);
  const cut=applyOperation(folded,{type:'cut',polygon:rect(10,10,20,20)});
  const open=applyOperation(cut,{type:'refold',foldUid:folded.folds[0].uid,angle:0});
  near(materialArea(open),39800);
  for(const p of open.paint)near(surface(p.regions),2700);
  near(surface(base.paint[0].regions),2800);
  assert.match(exportSVG(open,false),/data-paint="front"/);
  const erased=applyOperation(open,paint([[square]],{erase:true}));
  assert.equal(erased.paint.length,1);assert.equal(erased.paint[0].side,'back');
});
test('visible paint selects just the exposed folded surface',()=>{
  const s=applyOperation(initialState(),flower.operations[0]);
  const result=applyOperation(s,paint([[inner]]));
  assert.equal(result.paint.length,1);
  assert.equal(result.paint[0].side,'back');
  near(surface(result.paint[0].regions),3600);
  assert.ok(inside(result.paint[0].regions[0],[150,50]));
});
test('repair clips to the original sheet and restores only missing paper',()=>{
  const cut=applyOperation(initialState(),{type:'cut',polygon:rect(-5,15,50,50)});
  const s=applyOperation(cut,{type:'repair',regions:[[rect(-50,0,25,60)]]});
  near(materialArea(s),40000-25*35);
  assert.throws(()=>applyOperation(s,{type:'repair',regions:[[rect(-50,0,25,60)]]}));
  const folded=flower.operations.slice(0,2).reduce(applyOperation,initialState());
  const hole=applyOperation(folded,{type:'cut',polygon:inner});
  near(materialArea(applyOperation(hole,{type:'repair',regions:[[inner]],front:true})),materialArea(hole)+3600);
  near(materialArea(applyOperation(hole,{type:'repair',regions:[[inner]]})),40000);
});
test('v3 sketch round trip, deterministic replay and malformed input rejection',()=>{
  const base={...flower,cursor:0};
  const v=validateLesson(appendOperation(base,paint(mask,{sketch:lines})));
  assert.equal(v.schemaVersion,3);
  assert.deepEqual(v.operations[0].sketch,lines);
  assert.deepEqual(runTask('compile',JSON.parse(JSON.stringify(v))).frames.at(-1)[1],replay(v.paper,v.operations));
  for(const extra of [{opacity:2},{color:'invalid'},{side:'invalid'},{sketch:[[[0,0]]]}])
    assert.throws(()=>validateLesson(appendOperation(base,paint(mask,extra))));
});

import {layersSVG,dxf,trimCreases,sequence} from '../src/publish.js';
import {narrowBridge} from '../src/vector.js';
import {paperIndex} from '../src/scene.js';
import * as T from '../src/vendor-render.js';
test('guide and cutting exports retain holes and trim crossing creases',async()=>{
  const base=applyOperation(initialState(),paint(mask));
  const s=applyOperation(base,{type:'cut',polygon:rect(90,90,110,110)});
  const lines=[{a:[0,100],b:[200,100],kind:'mountain'}];
  const clipped=trimCreases(s,lines);
  assert.equal(clipped.length,2);near(clipped[0].b[0],90);near(clipped[1].a[0],110);
  const svg=layersSVG(s,lines);
  for(const name of ['cut','fold','front','back','guides'])assert.ok(svg.includes('id="'+name+'"'));
  const text=dxf(s,lines);
  assert.equal(text.match(/MOUNTAIN/g).length,2);
  assert.equal(text.match(/CUT/g).length,8);
  assert.ok(text.includes('$INSUNITS'));
  const zip=new Uint8Array(await sequence([base,s]).arrayBuffer());
  assert.deepEqual([...zip.slice(0,4)],[80,75,3,4]);
});
test('warn about a submillimetre web of material, excluding open air',()=>{
  const thin=narrowBridge([[rect(0,0,200,200),rect(.6,40,80,100)]]);
  near(thin.width,.6);
  assert.equal(narrowBridge([[rect(0,0,200,200),rect(10,50,10.5,100)]]),null);
});
test('a dense folded panel has the same ray hits with and without the index',()=>{
  const geometry=new T.PlaneGeometry(100,100,32,32).toNonIndexed();
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial());
  const pick=paperIndex(geometry);
  mesh.rotation.y=.8;mesh.updateMatrixWorld();
  for(const x of [-50,-32,-12,0,12,18,37]){
    const ray=new T.Raycaster(new T.Vector3(x,3,100),new T.Vector3(0,0,-1));
    const result=[],baseline=[];
    mesh.raycast(ray,baseline);pick.call(mesh,ray,result);
    assert.deepEqual(result.map(v=>v.faceIndex).sort(),baseline.map(v=>v.faceIndex).sort());
  }
  assert.equal(geometry.drawRange.count,Infinity);
});
test('stored styles and locked named layers round trip without executable metadata',()=>{
  const op=paint(mask,{sketch:lines,layers:lines.map(()=>({name:'Viền',locked:true,extra:42})),
    style:{width:4,pitch:9,cap:'round',pattern:'dash'}});
  const data=validateLesson(appendOperation({...flower,cursor:0},op));
  assert.deepEqual(data.operations[0].layers[0],{name:'Viền',locked:true,hidden:false});
  assert.equal(data.operations[0].style.pattern,'dash');
  assert.throws(()=>validateLesson({...data,operations:[{...op,layers:[]}]}));
});
