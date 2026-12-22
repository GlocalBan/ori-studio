import {Delaunator,Constrainautor} from './vendor-triangulate.js';
import {cross,distance,area} from './geometry.js';
import {faceContours} from './profiles.js';
import {inside} from './vector.js';
import {segmentDistance} from './drawing.js';
import {add,sub,dot,normal,unit,scale,turn} from './space.js';
import {networkHits} from './contact.js';

const eps=1e-6,rad=Math.PI/180;
const pair=(i,j)=>i<j?i+':'+j:j+':'+i;
const lerp=(p,q,t)=>p.map((x,k)=>x+(q[k]-x)*t);
const fail=msg=>{throw new Error(msg);};
const limit=()=>fail('Lưới quá dày. Hãy giảm số giao điểm hoặc chi tiết đường cắt.');
export const netTypes=['crease','foldGroup','pin','lockAngle'];
export function networkOp(op,point){
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(s);
  const angle=n=>Number.isFinite(n)&&Math.abs(n)<=180;
  const valid=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
  const check=ok=>{if(!ok)fail('Thông số mạng nếp không hợp lệ.');};
  if(op.type==='pin'){
    check(point(op.at)&&['face','vertex'].includes(op.kind)&&typeof op.fixed==='boolean');
    return {at:[...op.at],kind:op.kind,fixed:op.fixed};
  }
  if(op.type==='lockAngle'){
    check(id(op.id)&&typeof op.locked==='boolean');
    return {id:op.id,locked:op.locked};
  }
  const list=op.type==='crease'?op.lines:op.changes;
  check(Array.isArray(list)&&list.length&&list.length<=256);
  const items=list.map(l=>{
    check(id(l?.id)&&angle(l.angle)&&valid(l.stiffness??.85,0,1)&&valid(l.radius??25,1,500));
    const item={id:l.id,angle:l.angle};
    if(l.radius!=null)item.radius=l.radius;
    if(l.stiffness!=null)item.stiffness=l.stiffness;
    if(op.type==='crease'){
      check(point(l.a)&&point(l.b)&&distance(l.a,l.b)>.05);
      Object.assign(item,{a:[...l.a],b:[...l.b],stiffness:l.stiffness??.85,radius:l.radius??25});
    }
    return item;
  });
  check(new Set(items.map(l=>l.id)).size===items.length);
  if(op.anchor!==undefined)check(point(op.anchor));
  if(op.splitId!==undefined)check(op.type==='crease'&&id(op.splitId));
  return {...(op.anchor?{anchor:[...op.anchor]}:{}),...(op.splitId?{splitId:op.splitId}:{}),[op.type==='crease'?'lines':'changes']:items};
}

// Construct a planar straight-line graph in original millimetres. Split all
// crossings, including T junctions and partial overlaps with cut boundaries.
function topology(pieces,lines){
  const regions=faceContours(pieces);
  const material=p=>regions.some(r=>inside(r,p));
  const segments=[];
  function segment(a,b,line=-1){
    if(distance(a,b)>eps)segments.push({a,b,line,pts:[a,b],lo:Math.min(a[0],b[0]),hi:Math.max(a[0],b[0])});
  }
  for(const ring of regions.flat())ring.forEach((a,i)=>segment(a,ring[(i+1)%ring.length]));
  lines.forEach(({a,b},i)=>segment(a,b,i));
  if(segments.length>12000)limit();
  segments.sort((a,b)=>a.lo-b.lo);
  let tests=0;
  for(const [i,e] of segments.entries()){
    const {a,b}=e;
    for(let j=i+1;j<segments.length&&segments[j].lo<=e.hi+eps;j++){
      if(++tests>3000000)limit();
      const f=segments[j],{a:c,b:d}=f;
      if(Math.min(a[1],b[1])>Math.max(c[1],d[1])+eps||Math.min(c[1],d[1])>Math.max(a[1],b[1])+eps)continue;
      const u=cross(a,b,c),v=cross(a,b,d),s=cross(c,d,a),t=cross(c,d,b);
      if(Math.abs(u-v)>1e-10&&u*v<=0&&s*t<=0){
        const p=lerp(c,d,u/(u-v));e.pts.push(p);f.pts.push(p);
      }else{
        for(const p of [a,b])if(segmentDistance(p,c,d)<eps)f.pts.push(p);
        for(const p of [c,d])if(segmentDistance(p,a,b)<eps)e.pts.push(p);
      }
    }
  }
  const uv=[],ids=new Map(),constraints=new Map(),degree=[],boundary=new Set();
  function vertex(p){
    const key=p.map(x=>Math.round(x/eps)).join(',');
    if(!ids.has(key)){ids.set(key,uv.length);uv.push(p);degree.push(0);}
    return ids.get(key);
  }
  for(const {a,pts,line} of segments){
    let prev;
    for(const p of pts.sort((p,q)=>distance(p,a)-distance(q,a))){
      if(prev&&distance(prev,p)>eps&&(line<0||material(lerp(prev,p,.5)))){
        const u=vertex(prev),v=vertex(p),key=pair(u,v);
        const existing=constraints.get(key);
        if(line<0){boundary.add(u);boundary.add(v);}
        if(existing&&existing.line>=0&&line>=0&&existing.line!==line)fail('Hai nếp trùng nhau. Chọn nếp cũ để chỉnh góc.');
        if(u!==v&&(!existing||line<0)){
          constraints.set(key,{u,v,line});
          if(line>=0){degree[u]++;degree[v]++;}
        }
      }
      prev=p;
    }
  }
  const loose=i=>degree[i]===1&&!boundary.has(i);
  // Refine near free tips. Extra edges are bending springs, never new folds.
  const guides=new Map(),edges=[];
  for(const {u,v,line} of constraints.values()){
    const a=uv[u],b=uv[v],span=distance(a,b);
    const free=line>=0&&(loose(u)||loose(v));
    const n=free?Math.max(4,Math.min(12,Math.ceil(span/10))):1;
    let last=u;
    for(let i=1;i<=n;i++){
      const next=i===n?v:vertex(lerp(a,b,i/n));
      edges.push([last,next]);if(line>=0)guides.set(pair(last,next),line);
      last=next;
    }
    if(!free)continue;
    const dir=unit(sub(b,a)),width=Math.min(lines[line].radius,span*.6);
    for(let i=-2;i<=n+2;i++)for(let j=-3;j<=3;j++){
      if(!j)continue;
      const p=add(lerp(a,b,i/n),scale([-dir[1],dir[0]],width*j/3));
      if(material(p)&&!segments.some(e=>segmentDistance(p,e.a,e.b)<.01))vertex(p);
    }
  }
  if(uv.length>8000||uv.length<3)limit();
  const del=Delaunator.from(uv);
  try{new Constrainautor(del).constrainAll(edges);}
  catch{fail('Không chia được lưới tại giao điểm. Thử bắt dính hai đầu nếp gần nhau.');}
  const tris=[],links=new Map(),neighbors=[];
  for(let k=0;k<del.triangles.length;k+=3){
    const tri=Array.from(del.triangles.slice(k,k+3));
    const [a,b,c]=tri.map(i=>uv[i]);
    if(!material(scale(add(add(a,b),c),1/3)))continue;
    if(cross(a,b,c)<0)tri.reverse();
    const index=tris.length;tris.push(tri);neighbors.push([]);
    for(let r=0;r<3;r++){
      const i=tri[r],j=tri[(r+1)%3],v=tri[(r+2)%3],key=pair(i,j);
      const e=links.get(key);
      if(!e)links.set(key,{i,j,c:v,left:index,length:distance(uv[i],uv[j]),line:guides.get(key)??-1});
      else{
        e.d=v;e.right=index;
        neighbors[index].push(e);neighbors[e.left].push(e);
      }
    }
  }
  const total=tris.reduce((s,t)=>s+area(t.map(i=>uv[i])),0);
  if(!tris.length||Math.abs(total-pieces.reduce((s,p)=>s+area(p.polygon),0))>Math.max(.0001,total*1e-7))fail('Lưới không khớp diện tích giấy.');
  const faces=[],panels=new Int32Array(tris.length).fill(-1);
  for(let t=0;t<tris.length;t++)if(panels[t]<0){
    const group=[t],id=faces.length;faces.push(group);panels[t]=id;
    for(const k of group)for(const e of neighbors[k])if(e.line<0){
      const next=k===e.left?e.right:e.left;
      if(panels[next]<0){panels[next]=id;group.push(next);}
    }
  }
  return {uv,tris,links:[...links.values()],faces,panels};
}

export function locateTriangle(net,p){
  return net.tris.findIndex(tri=>tri.every((v,i)=>{
    const a=net.uv[v],b=net.uv[tri[(i+1)%3]];
    return cross(a,b,p)>=-eps*distance(a,b);
  }));
}
export function interpolate(net,p){
  const t=locateTriangle(net,p);
  if(t<0)return null;
  const [i,j,k]=net.tris[t],a=net.uv[i],b=net.uv[j],c=net.uv[k],den=cross(a,b,c);
  const [x,y,z]=[i,j,k].map(n=>net.xyz[n]);
  return add(x,add(scale(sub(y,x),cross(a,p,c)/den),scale(sub(z,x),cross(a,b,p)/den)));
}
export function verticesAt(net,at,kind){
  const t=locateTriangle(net,at);
  if(t<0)return [];
  if(kind==='vertex')return [net.tris[t].reduce((i,j)=>distance(at,net.uv[i])<distance(at,net.uv[j])?i:j)];
  return [...new Set(net.faces[net.panels[t]].flat())];
}
function adjacent(net){
  const list=net.tris.map(()=>[]);
  for(const e of net.links)if(e.right!==undefined){list[e.left].push(e);list[e.right].push(e);}
  return list;
}
// Seed a spanning forest by rigid rotations. The relaxation below reconciles
// the competing angles at cycles and flexes the material near short creases.
function seed(net,root){
  const adj=adjacent(net),poses=[],sum=net.uv.map(()=>[0,0,0]),count=new Uint32Array(sum.length);
  const flat=[[1,0,0],[0,1,0],[0,0,0]];
  const at=(m,i)=>add(m[2],add(scale(m[0],net.uv[i][0]),scale(m[1],net.uv[i][1])));
  for(const t of [root,...net.tris.keys()])if(t>=0&&!poses[t]){
    poses[t]=flat;
    const q=[t];
    for(const k of q){
      const m=poses[k];
      for(const i of net.tris[k]){sum[i]=add(sum[i],at(m,i));count[i]++;}
      for(const e of adj[k]){
        const left=e.left===k,next=left?e.right:e.left;
        if(poses[next])continue;
        const angle=net.lines[e.line]?.angle||0;
        const a=at(m,e.i),b=at(m,e.j);
        poses[next]=angle?turn(m,a,unit(sub(b,a)),(left?-1:1)*angle*rad):m;
        q.push(next);
      }
    }
  }
  return sum.map((p,i)=>count[i]?scale(p,1/count[i]):[...net.uv[i],0]);
}

// Signed dihedral angle. The two opposite vertices have gradients along
// their face normals divided by the heights above the common edge.
function bend(x,w,e,goal,rate,apply=true){
  const a=e.i*3,b=e.j*3,c=e.c*3,d=e.d*3;
  let u=x[b]-x[a],v=x[b+1]-x[a+1],z=x[b+2]-x[a+2];
  const len=Math.sqrt(u*u+v*v+z*z);
  if(len<eps)return 0;
  u/=len;v/=len;z/=len;
  const ax=x[c]-x[a],ay=x[c+1]-x[a+1],az=x[c+2]-x[a+2];
  const bx=x[d]-x[a],by=x[d+1]-x[a+1],bz=x[d+2]-x[a+2];
  const nx=v*az-z*ay,ny=z*ax-u*az,nz=u*ay-v*ax;
  const mx=by*z-bz*v,my=bz*u-bx*z,mz=bx*v-by*u;
  const h=nx*nx+ny*ny+nz*nz,k=mx*mx+my*my+mz*mz;
  if(Math.min(h,k)<1e-12)return 0;
  const angle=Math.atan2(u*(my*nz-mz*ny)+v*(mz*nx-mx*nz)+z*(mx*ny-my*nx),nx*mx+ny*my+nz*mz);
  if(!apply)return angle;
  const t=(u*ax+v*ay+z*az)/len,s=(u*bx+v*by+z*bz)/len;
  const gx=nx/h,gy=ny/h,gz=nz/h,hx=mx/k,hy=my/k,hz=mz/k;
  const rx=-t*gx-s*hx,ry=-t*gy-s*hy,rz=-t*gz-s*hz;
  const px=-gx-hx-rx,py=-gy-hy-ry,pz=-gz-hz-rz;
  const denom=w[e.c]/h+w[e.d]/k+w[e.i]*(px*px+py*py+pz*pz)+w[e.j]*(rx*rx+ry*ry+rz*rz);
  if(denom<1e-12)return angle;
  let diff=goal-angle;
  if(diff>Math.PI)diff-=2*Math.PI;
  if(diff< -Math.PI)diff+=2*Math.PI;
  // A short hinge between very tall triangles can otherwise displace its
  // neighbours by several edge lengths in a single bending sweep.
  const limit=.35*Math.min(1,e.length/Math.sqrt(Math.min(h,k)));
  const delta=Math.max(-limit,Math.min(limit,diff))*rate/denom;
  const pa=delta*w[e.i],pb=delta*w[e.j],pc=delta*w[e.c],pd=delta*w[e.d];
  x[a]+=px*pa;x[a+1]+=py*pa;x[a+2]+=pz*pa;
  x[b]+=rx*pb;x[b+1]+=ry*pb;x[b+2]+=rz*pb;
  x[c]+=gx*pc;x[c+1]+=gy*pc;x[c+2]+=gz*pc;
  x[d]+=hx*pd;x[d+1]+=hy*pd;x[d+2]+=hz*pd;
  return angle;
}
function solve(net,previous,drivers,fast,remesh){
  const {lines,links,tris,uv,pins}=net;
  const root=locateTriangle(net,pins.find(p=>p.kind==='face')?.at??net.anchor??[0,0]);
  const start=seed(net,root),x=Float64Array.from(start.flat()),w=new Float64Array(uv.length).fill(1);
  const same=previous?.uv===uv;
  const prior=i=>same?previous.xyz[i]:previous&&interpolate(previous,uv[i]);
  // On dense cycles the spanning tree can assign incompatible rotations
  // to the same vertex. Start relaxation from the last connected pose.
  if(!remesh&&same&&links.some(e=>Math.abs(Math.hypot(...sub(start[e.i],start[e.j]))/e.length-1)>.25)){
    for(let i=0;i<uv.length;i++)x.set(previous.xyz[i],3*i);
  }
  function fix(i,p){w[i]=0;x.set(p,i*3);}
  // Cutting removes material without releasing the stored pose. New rim
  // vertices inherit the barycentric position of the original surface.
  if(remesh)for(let i=0;i<uv.length;i++)fix(i,prior(i)??start[i]);
  for(const p of pins)for(const i of verticesAt(net,p.at,p.kind))fix(i,prior(i)??start[i]);
  const active=lines.filter(l=>drivers.has(l.id));
  const internal=links.filter(e=>e.right!==undefined);
  const free=internal.filter(e=>e.line>=0&&net.panels[e.left]===net.panels[e.right]);
  const local=active.length>0&&active.every(l=>free.some(e=>lines[e.line]===l));
  if(local&&!remesh){
    for(const [i,p] of uv.entries()){
      const r=Math.min(...active.map(l=>segmentDistance(p,l.a,l.b)/l.radius));
      if(r>=1)fix(i,prior(i)??[...p,0]);
      else if(w[i])w[i]=Math.min(1,3*(1-r));
    }
  }else if(!remesh&&!pins.length&&root>=0){
    for(const i of tris[root])fix(i,start[i]);
  }
  const springs=links.filter(e=>w[e.i]||w[e.j]);
  const bends=internal.filter(e=>w[e.i]||w[e.j]||w[e.c]||w[e.d]).map(e=>{
    const l=lines[e.line];
    return {e,goal:(l?.angle||0)*rad,rate:!l ? .18 : l.locked ? .94 : (drivers.has(l.id) ? .8 : .22)*l.stiffness};
  });
  const iterations=fast?12:Math.max(18,Math.min(90,Math.floor(180000/links.length)));
  const lambdas=new Float64Array(springs.length);
  for(let n=0;n<iterations;n++){
    const settle=Math.min(1,4*(iterations-1-n)/iterations);
    for(const {e,goal,rate} of bends)bend(x,w,e,goal,rate*settle);
    // XPBD inextensibility constraints. Solve twice per bending sweep.
    for(let pass=0;pass<2;pass++)for(let k=0;k<springs.length;k++){
      const {i,j,length}=springs[k],a=3*i,b=3*j;
      const u=x[b]-x[a],v=x[b+1]-x[a+1],z=x[b+2]-x[a+2];
      const len=Math.sqrt(u*u+v*v+z*z);
      if(len<eps)continue;
      const alpha=.00001,delta=(len-length-alpha*lambdas[k])/(w[i]+w[j]+alpha);
      lambdas[k]+=delta;
      const left=w[i]*delta/len,right=w[j]*delta/len;
      x[a]+=u*left;x[a+1]+=v*left;x[a+2]+=z*left;
      x[b]-=u*right;x[b+1]-=v*right;x[b+2]-=z*right;
    }
  }
  const xyz=uv.map((_,i)=>[x[3*i],x[3*i+1],x[3*i+2]]);
  const strain=new Float32Array(tris.length),actual=lines.map(()=>0),weights=lines.map(()=>0);
  let peak=0;
  for(const e of links){
    const err=Math.abs(Math.hypot(...sub(xyz[e.i],xyz[e.j]))/e.length-1);
    peak=Math.max(peak,err);
    for(const k of [e.left,e.right])if(k!==undefined)strain[k]=Math.max(strain[k],err);
    if(e.line>=0&&e.right!==undefined){
      const a=bend(x,w,e,0,0,false)/rad;
      actual[e.line]+=(Math.abs(a)>179.99?Math.sign(lines[e.line].angle)*180:a)*e.length;
      weights[e.line]+=e.length;
    }
  }
  if(!Number.isFinite(peak)||peak>2)fail('Mạng nếp mất ổn định. Giảm góc hoặc bỏ ghim gần giao điểm.');
  for(let i=0;i<lines.length;i++)actual[i]=weights[i]?actual[i]/weights[i]:null;
  const hits=fast?[]:networkHits({tris,xyz});
  const blocked=lines.filter((l,i)=>l.locked&&actual[i]!=null&&Math.abs(l.angle-actual[i])>1);
  if(!fast&&!remesh&&blocked.length)fail('Xung đột với góc đã khóa ở nếp '+(lines.indexOf(blocked[0])+1)+'. Giảm góc kéo hoặc mở khóa.');
  return {...net,xyz,actual,strain,peak,hits};
}
export function buildNetwork(state,op,fast=false){
  if(state.folds?.length)fail('Chọn Mở hết giấy trước khi bắt đầu mạng nếp trên bản trải.');
  const old=state.net;
  let lines=old?.lines||[],pins=old?.pins||[],anchor=op.anchor??old?.anchor;
  const drivers=new Set();
  const find=id=>{
    const i=lines.findIndex(l=>l.id===id);
    if(i<0)fail('Nếp cần chỉnh không còn trong lịch sử.');
    if(old.actual[i]===null)fail('Nếp này đã bị cắt đứt.');
    return lines[i];
  };
  if(op.type==='crease'){
    if(op.splitId){
      const l=find(op.splitId);
      if(l.locked)fail('Hãy mở khóa trước khi chia nếp.');
      lines=lines.filter(p=>p!==l);
    }
    if(op.lines.some(l=>lines.some(p=>p.id===l.id)))fail('Mã nếp đã tồn tại.');
    lines=[...lines,...op.lines.map(l=>({...l,rest:l.angle}))];
    for(const l of op.lines)drivers.add(l.id);
  }else if(!old)fail('Hãy vẽ một nếp trước.');
  if(lines.length>256)limit();
  if(op.type==='foldGroup'){
    for(const c of op.changes){
      if(find(c.id).locked)fail('Hãy mở khóa nếp trước khi chỉnh.');
      drivers.add(c.id);
    }
    lines=lines.map(l=>{
      const change=op.changes.find(c=>c.id===l.id);
      return change?{...l,...change,rest:l.rest||change.angle}:l;
    });
  }
  if(op.type==='lockAngle'){
    const l=find(op.id);
    lines=lines.map((entry,i)=>entry===l?{...l,angle:old.actual[i]??l.angle,locked:op.locked}:entry);
  }
  if(op.type==='pin'){
    const vertices=verticesAt(old,op.at,op.kind);
    if(!vertices.length)fail('Chọn điểm nằm trên giấy.');
    pins=pins.filter(p=>p.kind!==op.kind||!verticesAt(old,p.at,p.kind).every(i=>vertices.includes(i)));
    if(op.fixed)pins=[...pins,{at:op.at,kind:op.kind}];
  }
  const rebuild=!old||op.type==='crease'||op.type==='remesh'||lines.some((l,i)=>l.radius!==old.lines[i].radius);
  const graph=rebuild?topology(state.pieces,lines):old;
  if(op.type==='crease')for(const l of op.lines){
    if(!graph.links.some(e=>e.right!==undefined&&lines[e.line]?.id===l.id))fail('Đoạn nếp phải đi qua phần giấy còn lại.');
  }
  if(rebuild)pins=pins.filter(p=>locateTriangle(graph,p.at)>=0);
  const net={...graph,lines,pins,anchor};
  if(['pin','lockAngle'].includes(op.type))return net;
  return solve(net,old,drivers,fast,op.type==='remesh');
}
export function networkCreases(net){
  return net.links.filter(e=>e.line>=0&&e.right!==undefined).map(e=>({
    a:net.uv[e.i],b:net.uv[e.j],kind:net.lines[e.line].angle<0?'mountain':'valley',line:e.line
  }));
}
export function creaseParts(net,index){
  const l=net.lines[index],parts=networkCreases(net).filter(s=>s.line===index);
  const joints=new Set();
  for(const e of net.links)if(e.line>=0&&e.line!==index){
    joints.add(net.uv[e.i]);joints.add(net.uv[e.j]);
  }
  const pos=p=>distance(l.a,p);
  for(const p of parts)if(pos(p.a)>pos(p.b))[p.a,p.b]=[p.b,p.a];
  const result=[];
  for(const p of parts.sort((a,b)=>pos(a.a)-pos(b.a))){
    const last=result.at(-1);
    if(last?.b===p.a&&!joints.has(p.a))last.b=p.b;
    else result.push({a:p.a,b:p.b});
  }
  return result;
}
