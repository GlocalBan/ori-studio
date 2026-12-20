import {applyMatrix,inverse,clipHalfPlane,area,cross,distance,EPS} from './geometry.js';

export const sub=(a,b)=>a.map((v,i)=>v-b[i]);
export const add=(a,b)=>a.map((v,i)=>v+b[i]);
export const scale=(a,s)=>a.map(v=>v*s);
export const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
export const normal=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=a=>scale(a,1/(Math.hypot(...a)||1));
export const faceId=p=>p.face||'p';
export const pose=p=>{
  const [a,b,c,d,x,y]=p.matrix;
  return p.pose||[[a,b,0],[c,d,0],[x,y,0]];
};
export const locate=([u,v,o],[x,y])=>add(o,add(scale(u,x),scale(v,y)));
export const point3=(p,xy)=>locate(pose(p),xy);
export const flatPlane=[[1,0,0],[0,1,0],[0,0,0]];
export function facePlane(state,id) {
  if(!id)return flatPlane;
  const p=state.pieces.find(p=>faceId(p)===id);
  if(!p)throw new Error('Mặt giấy đã chọn không còn tồn tại.');
  const xy=inverse(p.matrix),world=q=>point3(p,applyMatrix(xy,q)),o=world([0,0]);
  return [sub(world([1,0]),o),sub(world([0,1]),o),o];
}
export function projection(piece,[u,v,o]) {
  const [a,b,t]=pose(piece);
  return [dot(a,u),dot(a,v),dot(b,u),dot(b,v),dot(sub(t,o),u),dot(sub(t,o),v)];
}
export function projected(state,plane) {
  if(!plane&&!state.pieces.some(p=>p.pose))return state;
  const basis=facePlane(state,plane);
  return {paper:state.paper,pieces:state.pieces.map(p=>({...p,matrix:projection(p,basis)}))
    .filter(({matrix:m})=>Math.abs(m[0]*m[3]-m[1]*m[2])>EPS)};
}
export function turn(frame,origin,axis,radians) {
  const c=Math.cos(radians),s=Math.sin(radians);
  function rotate(v) {
    return add(add(scale(v,c),scale(normal(axis,v),s)),scale(axis,dot(axis,v)*(1-c)));
  }
  return [rotate(frame[0]),rotate(frame[1]),add(origin,rotate(sub(frame[2],origin)))];
}
export const signedAngle=op=>op.angle??(op.kind==='mountain'?-180:180);
const onAxis=(p,a,axis)=>Math.hypot(...normal(sub(p,a),axis))<1e-5;

// Compute the two subassemblies once. Only edges lying on the hinge can
// separate the subassemblies. Adjacent non-coplanar panels follow their hinge.
export function hinge(state,op) {
  const plane=facePlane(state,op.plane);
  const origin=locate(plane,op.a),axis=unit(sub(locate(plane,op.b),origin));
  const n=unit(normal(plane[0],plane[1]));
  const groups=new Map(),order=[],targets=op.targets&&new Set(op.targets);
  if(targets){
    const all=new Set(state.pieces.map(faceId));
    if(op.targets.some(id=>!all.has(id)))throw new Error('Lớp của nếp gấp không còn tồn tại.');
  }
  function push(p,side,name) {
    const id=faceId(p);
    const key=id+':'+name;
    if(!groups.has(key)) groups.set(key,{id,side,pieces:[],neighbors:new Set()});
    const group=groups.get(key);
    group.pieces.push(p);order.push([group,p]);
  }
  for(const p of state.pieces) {
    const coplanar=(!targets||targets.has(faceId(p)))&&p.polygon.every(xy=>Math.abs(dot(n,sub(point3(p,xy),plane[2])))<1e-5);
    if(!coplanar){push(p,0,'linked');continue;}
    const m=projection(p,plane),inv=inverse(m),poly=p.polygon.map(x=>applyMatrix(m,x));
    for(const side of [-1,1]) {
      const clipped=clipHalfPlane(poly,op.a,op.b,op.side*side);
      if(clipped.length&&area(clipped)>EPS) push({...p,polygon:clipped.map(x=>applyMatrix(inv,x))},side,side);
    }
  }
  if(!order.some(([g])=>g.side===1)||!order.some(([g])=>g.side===-1))throw new Error('Nếp gấp cần chia giấy thành hai phía.');
  const edges=[];
  for(const [g,p] of order) for(let i=0;i<p.polygon.length;i++) {
    const a=p.polygon[i],b=p.polygon[(i+1)%p.polygon.length];
    if(onAxis(point3(p,a),origin,axis)&&onAxis(point3(p,b),origin,axis))continue;
    const k=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])?0:1;
    edges.push({g,a,b,k,x:Math.min(a[0],b[0]),r:Math.max(a[0],b[0])});
  }
  edges.sort((a,b)=>a.x-b.x);
  for(let i=0;i<edges.length;i++){
    const {g,a,b,k,r}=edges[i],len=distance(a,b);
    for(let j=i+1;j<edges.length&&edges[j].x<=r+EPS;j++){
      const {g:h,a:c,b:d}=edges[j];
      if(g===h||g.neighbors.has(h)||Math.abs(cross(a,b,c))>len*EPS||Math.abs(cross(a,b,d))>len*EPS)continue;
      if(Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))-Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]))<=EPS)continue;
      g.neighbors.add(h);h.neighbors.add(g);
    }
  }
  const queue=[...groups.values()].filter(g=>g.side);
  for(const g of queue) for(const h of g.neighbors) {
    if(!h.side){h.side=g.side;queue.push(h);}
    if(h.side!==g.side)throw new Error('Nếp này kéo rách mặt liên kết. Hãy mở nếp trước hoặc chọn thêm lớp.');
  }
  const split=new Set([...groups.values()].filter(g=>g.side===1&&groups.has(g.id+':-1')).map(g=>g.id));
  const panels=order.map(([g,p])=>({...p,face:split.has(g.id)?g.id+(g.side===1?'1':'0'):g.id,moving:g.side===1}));
  return {origin,axis,panels,side:op.side};
}
export function bend(assembly,degrees) {
  const {origin,axis,panels,side}=assembly;
  const moving=[],fixed=[];
  for(const {moving:rotates,...p} of panels) {
    const frame=rotates?turn(pose(p),origin,axis,side*degrees*Math.PI/180):pose(p);
    const q={...p,pose:frame};
    if(Math.abs(frame[0][2])+Math.abs(frame[1][2])+Math.abs(frame[2][2])<1e-6) {
      q.matrix=[...frame[0].slice(0,2),...frame[1].slice(0,2),...frame[2].slice(0,2)];
    }
    (rotates?moving:fixed).push(q);
  }
  return degrees<0?[...moving.reverse(),...fixed]:[...fixed,...moving.reverse()];
}
