import {faceGroups,faceContours,triangles,visibleRegion,unionRegions} from './profiles.js';
import {facePlane,normal,point3,dot,sub,projection} from './space.js';
import {applyMatrix,EPS,inverse,rect} from './geometry.js';
import {boolean as poly} from './vendor-kernel.js';

export const transform=(regions,m)=>regions.map(rings=>rings.map(r=>r.map(p=>applyMatrix(m,p))));
export function paintPaper(state,op){
  const basis=facePlane(state,op.plane),n=normal(...basis);
  const layers=[];
  const faces=faceGroups(state.pieces);
  if(op.targets?.some(id=>!faces.some(g=>g.id===id)))throw new Error('Mặt tô đã thay đổi. Hãy chọn lại.');
  for(const {first,parts,id} of faces){
    if(op.plane&&id!==op.plane)continue;
    const m=projection(first,basis),det=m[0]*m[3]-m[1]*m[2];
    if(Math.abs(det)<EPS)continue;
    const inv=inverse(m);
    layers.push({id,index:layers.length,inv,front:det>0,
      z:p=>dot(n,sub(point3(first,applyMatrix(inv,p)),basis[2])),
      shape:transform(faceContours(parts),m)});
  }
  const mask=unionRegions(op.regions.map(r=>[r]));
  let paint=state.paint||[],hit=false;
  for(const layer of layers){
    if(op.targets&&!op.targets.includes(layer.id))continue;
    const regions=transform(poly.intersection(visibleRegion(layer,layers),mask),layer.inv);
    if(!regions.length)continue;
    hit=true;
    const side=op.side==='visible'?(layer.front?'front':'back'):op.side;
    for(const face of side==='both'?['front','back']:[side]){
      if(op.erase||op.opacity===1){
        paint=paint.map(p=>p.side===face?{...p,regions:poly.difference(p.regions,regions)}:p).filter(p=>p.regions.length);
      }
      if(!op.erase)paint=[...paint,{side:face,color:op.color,opacity:op.opacity,regions}];
    }
  }
  if(!hit)throw new Error('Vùng tô không chạm mặt giấy có thể chỉnh sửa.');
  if(paint.reduce((n,p)=>n+p.regions.flat(2).length,0)>64000)throw new Error('Quá nhiều vùng màu. Hãy giảm chi tiết.');
  return paint;
}
export function clipPaint(paint,pieces){
  if(!paint?.length)return [];
  const remaining=faceContours(pieces);
  return paint.map(p=>({...p,regions:poly.intersection(p.regions,remaining)})).filter(p=>p.regions.length);
}
// A folded patch must belong to an extant face and its pre-cut material
// footprint. A full unfold re-enables the entire original sheet.
export function restorePaper(state,op){
  const basis=facePlane(state,op.plane),pieces=[],n=normal(...basis);
  const sheet=[[rect(0,0,state.paper.width,state.paper.height)]];
  const mask=unionRegions(op.regions.map(r=>[r]));
  let missing=poly.difference(sheet,faceContours(state.pieces)),count=0;
  const groups=faceGroups(state.pieces),layers=[];
  if(op.targets?.some(id=>!groups.some(g=>g.id===id)))throw new Error('Mặt cần vá đã thay đổi.');
  for(const {first,id} of groups){
    const domain=state.folds?.length?state.domains?.[id]:sheet;
    if(!domain||op.targets&&!op.targets.includes(id))continue;
    const m=projection(first,basis);
    if(Math.abs(m[0]*m[3]-m[1]*m[2])<EPS)continue;
    const inv=inverse(m);
    layers.push({id,index:layers.length,inv,shape:transform(domain,m),
      z:p=>dot(n,sub(point3(first,applyMatrix(inv,p)),basis[2]))});
  }
  for(const {first,parts,id} of groups){
    pieces.push(...parts);
    const layer=layers.find(l=>l.id===id);
    if(!layer||!missing.length)continue;
    const region=poly.intersection(missing,transform(poly.intersection(mask,
      op.front?visibleRegion(layer,layers):layer.shape),layer.inv));
    for(const rings of region)for(const polygon of triangles(rings)){count++;pieces.push({...first,polygon});}
    if(region.length)missing=poly.difference(missing,region);
  }
  if(!count)throw new Error('Chưa chạm phần giấy bị mất. Nếu đã đổi nếp, hãy mở hết giấy để vá.');
  return pieces;
}
