import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PAPER,initialState,applyOperation} from '../src/engine.js';
import {creaseSegments,snapIndicator,dimensionBadge,operationOverlay,exportSVG,flapTransform} from '../src/view.js';
import {applyMatrix} from '../src/geometry.js';
import {transformBox} from '../src/handles.js';
import {templates} from '../src/templates.js';
import {cutEdges,cutMarkup,cutPaths} from '../src/cut-preview.js';

const snapshots=ops=>ops.reduce((list,op)=>[...list,applyOperation(list.at(-1),op)],[initialState(DEFAULT_PAPER)]);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ~= ${b}`);
const span=seg=>[Math.min(seg.a[0],seg.b[0]),Math.max(seg.a[0],seg.b[0]),Math.min(seg.a[1],seg.b[1]),Math.max(seg.a[1],seg.b[1])];

test('creases of two half folds map back to full-length centre lines in flat paper space',()=>{
  const snow=templates.find(t=>t.id==='snow');
  const states=snapshots(snow.operations);
  const creases=creaseSegments(snow.operations,states);
  const vertical=creases.filter(c=>Math.abs(c.a[0]-100)<1e-6&&Math.abs(c.b[0]-100)<1e-6);
  const horizontal=creases.filter(c=>Math.abs(c.a[1]-100)<1e-6&&Math.abs(c.b[1]-100)<1e-6);
  assert.equal(vertical.length,1);
  const [,, y0,y1]=span(vertical[0]);close(y0,0);close(y1,200);
  assert.equal(horizontal.length,2);
  const covered=horizontal.map(span).sort((p,q)=>p[0]-q[0]);
  close(covered[0][0],0);close(covered[0][1],100);close(covered[1][0],100);close(covered[1][1],200);
  // The flipped layer shows the opposite crease type when the sheet is opened.
  assert.deepEqual(horizontal.map(c=>c.kind).sort(),['mountain','valley']);
});

test('creases respect the cursor and ignore non-fold steps',()=>{
  const snow=templates.find(t=>t.id==='snow');
  const states=snapshots(snow.operations);
  assert.equal(creaseSegments(snow.operations,states,0).length,0);
  assert.equal(creaseSegments(snow.operations,states,1).length,1);
});

test('fold preview draws the landing ghost and a curved flip arrow',()=>{
  const svg=operationOverlay({type:'fold',a:[100,0],b:[100,200],side:-1,kind:'valley'},initialState(DEFAULT_PAPER));
  assert.match(svg,/<clipPath/);
  assert.match(svg,/<use href="#flap-.*transform="matrix/);
  assert.match(svg,/stroke-dasharray="3.5 2"/);
  assert.match(svg,/Q/);
});

test('existing cut rims follow the flap without marking hinges or original edges',()=>{
  const fold={type:'fold',a:[100,0],b:[100,200],side:-1,kind:'valley'};
  const sheet=initialState(DEFAULT_PAPER),folded=applyOperation(sheet,fold);
  assert.deepEqual(cutEdges(folded),[]);
  const cut=applyOperation(folded,{type:'cut',polygon:[[40,30],[65,30],[65,40],[40,40]]});
  const edges=cutEdges(cut);
  assert.equal(new Set(edges.map(e=>e.id)).size,2);
  close(edges.reduce((n,{a,b})=>n+Math.hypot(b[0]-a[0],b[1]-a[1]),0),140);
  const next={...fold,a:[50,0],b:[50,200]};
  assert.match(operationOverlay(next,cut),/data-cut-rim/);
  assert.doesNotMatch(operationOverlay(next,cut,{showCuts:false}),/data-cut-rim/);
  assert.doesNotMatch(exportSVG(cut),/data-cut-rim|data-waste/);
});

test('cut overlay uses folded coordinates and a screen-space outline even on thin cuts',()=>{
  const loss=[{id:'p1',rings:[[[180,20],[190,20],[190,20.1],[180,20.1]]]}];
  const folded=cutPaths(loss,[{face:'p1',matrix:[-1,0,0,1,200,0]}],true);
  assert.match(folded[0].d,/M20,20L10,20/);
  assert.match(cutPaths(loss,[],false)[0].d,/M180,20/);
  assert.match(cutMarkup('test',folded,.5),/vector-effect="non-scaling-stroke"/);
  assert.match(cutMarkup('test',folded,.5),/cut-hatch-test/);
  assert.doesNotMatch(cutMarkup('test',folded,.5,true),/pattern/);
});

test('the moving flap projects onto the crease halfway through a fold',()=>{
  for(const [time,x] of [[0,160],[.5,100],[1,40]]) {
    const matrix=flapTransform([100,0],[100,200],time);
    const [u,v]=applyMatrix(matrix,[160,70]);
    close(u,x);close(v,70);
    close(applyMatrix(matrix,[100,35])[0],100);
  }
});

test('resizing a rotated cutter preserves its opposite corner and Shift locks the ratio',()=>{
  const box={x:100,y:100,w:40,h:20,angle:90};
  const resized=transformBox(box,'2',[90,120],[80,140],false);
  close(resized.w,60);close(resized.h,30);
  close(resized.x+resized.h/2,110);close(resized.y-resized.w/2,80);
  const locked=transformBox(box,'2',[90,120],[95,160],true);
  close(locked.w,80);close(locked.h,40);
  close(locked.x+locked.h/2,110);close(locked.y-locked.w/2,80);
});

test('overlay helpers escape text and stay out of exported SVG',()=>{
  assert.match(dimensionBadge(0,0,'<b>',1),/&lt;b&gt;/);
  assert.match(snapIndicator({point:[1,2],kind:'vertex'},1),/rotate\(45 1 2\)/);
  assert.equal(snapIndicator(null),'');
  const exported=exportSVG(initialState(DEFAULT_PAPER));
  assert.doesNotMatch(exported,/filter|feTurbulence|data-overlay/);
});

test('flat artwork joins subdivision edges and keeps the inner contour of a cutout',()=>{
  const sheet=applyOperation(initialState(),{type:'cut',polygon:[[60,60],[90,60],[90,90],[60,90]]});
  const art=exportSVG(sheet,false);
  assert.equal(sheet.pieces.length,4);
  const fold=operationOverlay({type:'fold',a:[100,0],b:[100,200],side:1},sheet);
  const flap=fold.match(/<g id="flap-.*?<\/g>/)[0];
  assert.equal(flap.match(/M/g).length,2);
  assert.equal(art.match(/M/g).length,2);
  assert.match(art,/fill-rule="nonzero"/);
});
