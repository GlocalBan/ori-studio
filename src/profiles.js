import {boundaries} from './boundaries.js';
import {boolean as poly,earcut} from './vendor-kernel.js';
import {applyMatrix,area,ccw,EPS,inverse,clipHalfPlane,rect} from './geometry.js';
import {faceId,facePlane,projection,point3,normal,dot,sub} from './space.js';

const snap=p=>p.map(x=>Math.round(x*1e8)/1e8);
export function triangles(rings) {
  const paths=rings.map(r=>ccw(r)).filter(r=>r.length);
  if(!paths.length)return [];
  const vertices=paths.flat(),holes=[];
  let n=0;
  for(const path of paths){if(n)holes.push(n);n+=path.length;}
  const indices=earcut(vertices.flat(),holes,2),out=[];
  for(let i=0;i<indices.length;i+=3) {
    const tri=ccw(indices.slice(i,i+3).map(j=>vertices[j]));
    if(tri.length)out.push(tri);
  }
  const target=area(paths[0])-paths.slice(1).reduce((a,r)=>a+area(r),0);
  if(Math.abs(target-out.reduce((sum,t)=>sum+area(t),0))>Math.max(.00001,target*.000001))
    throw new Error('Vùng cắt không hợp lệ. Hãy giảm số đỉnh hoặc kiểm tra các lỗ.');
  return out;
}
export function unionRegions(regions) {
  let shapes=regions.filter(r=>r.length);
  while(shapes.length>1) {
    const next=[];
    for(let i=0;i<shapes.length;i+=12)next.push(poly.union(...shapes.slice(i,i+12)));
    shapes=next.filter(r=>r.length);
  }
  return shapes[0]||[];
}
export function faceContours(parts) {
  const polygons=parts.map(p=>p.polygon);
  try{return boundaries(polygons);}catch{return unionRegions(polygons.map(p=>[[p.map(snap)]]));}
}
export function faceGroups(pieces) {
  const groups=new Map();
  for(const p of pieces) {
    const id=faceId(p);
    if(!groups.has(id))groups.set(id,{id,first:p,parts:[]});
    groups.get(id).parts.push(p);
  }
  return [...groups.values()];
}
// Compare depth at each point, so crossing, tilted panels can occlude one another.
export function visibleRegion(face,layers) {
  let surface=face.shape;
  for(const other of layers) {
    if(other===face||!surface.length)continue;
    const d=xy=>other.z(xy)-face.z(xy);
    const c=d([0,0]),x=d([1,0])-c,y=d([0,1])-c;
    if(Math.hypot(x,y)<EPS) {
      if(c>EPS||(Math.abs(c)<=EPS&&other.index>face.index))surface=poly.difference(surface,other.shape);
    } else {
      const a=Math.abs(x)>Math.abs(y)?[-c/x,0]:[0,-c/y];
      const side=clipHalfPlane(rect(-20000,-20000,20000,20000),a,[a[0]+y,a[1]-x],1);
      if(side.length)surface=poly.difference(surface,poly.intersection([side],other.shape));
    }
  }
  return surface;
}
export function cutProfile(state,op,limit) {
  const basis=facePlane(state,op.plane),n=normal(basis[0],basis[1]);
  const targets=op.targets&&new Set(op.targets),result=[],layers=[];
  const groups=faceGroups(state.pieces);
  if(targets&&op.targets.some(id=>!groups.some(g=>g.id===id)))throw new Error('Lớp giấy đã thay đổi. Chọn lại các lớp cắt.');
  for(const {id,first:p,parts} of groups) {
    const m=projection(p,basis);
    if((targets&&!targets.has(id))||Math.abs(m[0]*m[3]-m[1]*m[2])<EPS) {
      if(op.keep!=='inside')result.push(...parts);
      continue;
    }
    const back=inverse(m),z=xy=>dot(n,sub(point3(p,applyMatrix(back,xy)),basis[2]));
    const shape=faceContours(parts).map(poly=>poly.map(ring=>ring.map(pt=>snap(applyMatrix(m,pt)))));
    layers.push({p,parts,back,z,shape,index:layers.length});
  }
  const region=unionRegions(op.regions.map(r=>[r]));
  for(const layer of layers) {
    const {p,back,shape}=layer;
    const hit=poly.intersection(op.front?visibleRegion(layer,layers):shape,region);
    if(op.keep!=='inside'&&!hit.length){result.push(...layer.parts);continue;}
    const output=op.keep==='inside'?hit:poly.difference(shape,hit);
    for(const polygon of output) {
      for(const tri of triangles(polygon)) {
        result.push({...p,polygon:ccw(tri.map(pt=>applyMatrix(back,pt)))});
        if(result.length>limit)throw new Error('Quá nhiều chi tiết. Hãy giảm số bản sao hoặc độ mịn.');
      }
    }
  }
  return result;
}
