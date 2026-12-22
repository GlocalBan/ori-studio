import {prepareTurn} from './joints.js';
import {point3,faceId,sub,dot,normal,unit,turn,locate,pose,hinge,signedAngle} from './space.js';

const axes=[0,1,2],eps=1e-6;
function box(tris) {
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
  for(const t of tris)for(const p of t.v)for(const k of axes) {
    if(p[k]<lo[k])lo[k]=p[k];
    if(p[k]>hi[k])hi[k]=p[k];
  }
  return {lo,hi};
}
function tree(tris) {
  const bounds=box(tris);
  if(tris.length<8)return {...bounds,tris};
  const span=sub(bounds.hi,bounds.lo),k=span.indexOf(Math.max(...span));
  tris.sort((a,b)=>a.v[0][k]-b.v[0][k]);
  const mid=tris.length>>1;
  return {...bounds,left:tree(tris.slice(0,mid)),right:tree(tris.slice(mid))};
}
const overlaps=(a,b)=>axes.every(k=>a.lo[k]<b.hi[k]+eps&&a.hi[k]>b.lo[k]-eps);
function intersects(a,b) {
  // Intersect both triangle interiors with the line of their two planes.
  // Resting coplanar layers and contact along an edge are permitted.
  const direction=normal(a.n,b.n);
  if(Math.hypot(...direction)<eps)return false;
  const line=unit(direction);
  function interval(t,other) {
    const d=t.v.map(p=>dot(sub(p,other.v[0]),other.n));
    if(Math.max(...d)<=eps||Math.min(...d)>=-eps)return null;
    const x=t.v.map(p=>dot(p,line)),values=[];
    for(const i of axes) {
      const j=(i+1)%3;
      if(Math.abs(d[i])<eps)values.push(x[i]);
      if(d[i]*d[j]<0)values.push(x[i]+(x[j]-x[i])*d[i]/(d[i]-d[j]));
    }
    return [Math.min(...values),Math.max(...values)];
  }
  const u=interval(a,b),v=u&&interval(b,a);
  return v&&Math.min(u[1],v[1])>Math.max(u[0],v[0])+eps;
}
function triangulate(pieces,transform=point3) {
  const out=[];
  for(const piece of pieces) {
    const pts=piece.polygon.map(p=>transform(piece,p));
    for(let i=2;i<pts.length;i++) {
      const v=[pts[0],pts[i-1],pts[i]],n=unit(normal(sub(v[1],v[0]),sub(v[2],v[0])));
      out.push({v,n,id:faceId(piece)});
    }
  }
  return out;
}
function test(moving,root) {
  const ids=new Set(),contacts=[];
  function check(a,node,bounds) {
    if(!overlaps(bounds,node))return;
    if(!node.tris){check(a,node.left,bounds);check(a,node.right,bounds);return;}
    for(const b of node.tris) if(a.id!==b.id&&intersects(a,b)) {
      ids.add(a.id);ids.add(b.id);
      if(contacts.length<80)contacts.push(a.v,b.v);
    }
  }
  for(const a of moving)check(a,root,box([a]));
  return {ids:[...ids],contacts};
}
export function collisions(state) {
  const tris=triangulate(state.pieces);
  return test(tris,tree([...tris]));
}
export function networkHits({tris,xyz}){
  const mesh=tris.map((triangle,id)=>{
    const v=triangle.map(i=>xyz[i]);
    return {v,id,n:unit(normal(sub(v[1],v[0]),sub(v[2],v[0])))};
  });
  return test(mesh,tree([...mesh])).ids;
}
export function sweep(state,op) {
  if(op.type==='refold'){
    const turn=prepareTurn(state,op.foldUid),start=turn.joint.angle;
    const moving=state.pieces.filter(p=>turn.pivots.has(faceId(p)));
    const root=tree(triangulate(state.pieces.filter(p=>!turn.pivots.has(faceId(p)))));
    const steps=Math.ceil(Math.abs(op.angle-start)/2);
    for(let i=1;i<=steps;i++){
      const angle=start+(op.angle-start)*i/steps;
      const hit=test(triangulate(moving.map(p=>({...p,pose:turn.frame(p,angle)}))),root);
      if(hit.ids.length)return {...hit,angle:Math.round(angle*10)/10};
    }
    return {ids:[],contacts:[]};
  }
  const a=hinge(state,op),angle=signedAngle(op),count=Math.max(1,Math.ceil(Math.abs(angle)/2));
  const root=tree(triangulate(a.panels.filter(p=>!p.moving))),moving=a.panels.filter(p=>p.moving);
  function at(value) {
    const mesh=moving.map(p=>({...p,pose:turn(pose(p),a.origin,a.axis,value*a.side*Math.PI/180)}));
    return test(triangulate(mesh,(p,v)=>locate(p.pose,v)),root);
  }
  for(let i=1;i<=count;i++) {
    const hit=at(angle*i/count);
    if(!hit.ids.length)continue;
    let lo=angle*(i-1)/count,hi=angle*i/count;
    for(let k=0;k<6;k++){
      const mid=(lo+hi)/2;
      if(at(mid).ids.length)hi=mid;else lo=mid;
    }
    return {...hit,angle:Math.round(hi*10)/10};
  }
  return {ids:[],contacts:[]};
}
