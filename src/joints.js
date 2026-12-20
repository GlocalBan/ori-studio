import {dot,faceId,facePlane,locate,normal,point3,pose,sub,turn,unit,signedAngle} from './space.js';
import {distance,cross} from './geometry.js';
import {faceGroups,faceContours} from './profiles.js';

// Face IDs form a prefix tree. Cuts partition the material without changing
// its face, so descendants still belong to the original moving assembly.
export function rememberFold(state,op,moving) {
  const basis=facePlane(state,op.plane);
  const axis=unit(sub(locate(basis,op.b),locate(basis,op.a)));
  const origins=new Map(state.pieces.map(p=>[faceId(p),p]));
  const members={};
  for(const id of moving){
    const [u,v]=pose(origins.get(id)??origins.get(id.slice(0,-1)));
    members[id]=[dot(axis,u),dot(axis,v),dot(axis,normal(u,v))];
  }
  const [dx,dy]=sub(op.b,op.a).map(Math.abs);
  return {uid:op.uid??'step-'+(state.step||0),step:(state.step||0)+1,side:op.side,
    angle:signedAngle(op),direction:dx<dy*.009?'x':dy<dx*.009?'y':'diagonal',members};
}
const EPS=1e-5;
const cache=new WeakMap();
function seams(state) {
  const edges=[],out=[];
  for(const group of faceGroups(state.pieces)){
    for(const ring of faceContours(group.parts).flat())for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],len=distance(a,b);
      if(len>EPS)edges.push({a,b,len,p:group.first,id:group.id,x:Math.min(a[0],b[0]),end:Math.max(a[0],b[0])});
    }
  }
  edges.sort((a,b)=>a.x-b.x);
  for(let i=0;i<edges.length;i++){
    const edge=edges[i],{a,b,len}=edge;
    const d=sub(b,a),t=p=>dot(sub(p,a),d)/(len*len),at=n=>a.map((x,k)=>x+n*d[k]);
    for(let j=i+1;j<edges.length&&edges[j].x<=edge.end+EPS;j++){
      const other=edges[j];
      if(edge.id===other.id||Math.abs(cross(a,b,other.a))>len*EPS||Math.abs(cross(a,b,other.b))>len*EPS)continue;
      const l=t(other.a),r=t(other.b),lo=Math.max(0,Math.min(l,r)),hi=Math.min(1,Math.max(l,r));
      if((hi-lo)*len>EPS)out.push({one:edge.p,two:other.p,a:at(lo),b:at(hi)});
    }
  }
  return out;
}
function member(joint,id){
  while(id){if(joint.members[id])return joint.members[id];id=id.slice(0,-1);}
}
export function joints(state){
  if(!state.folds?.length)return [];
  if(cache.has(state))return cache.get(state);
  const edges=seams(state),ids=[...new Set(state.pieces.map(faceId))];
  const list=state.folds.map(fold=>{
    const members=new Map(ids.map(id=>[id,member(fold,id)]).filter(([,m])=>m));
    const segments=[],links=[];
    for(const {one,two,a,b} of edges){
      const l=members.has(faceId(one)),r=members.has(faceId(two));
      if(l&&r)links.push([faceId(one),faceId(two)]);
      if(l===r)continue;
      const p=l?one:two,q=l?two:one;
      segments.push({p,q,a,b,from:point3(p,a),to:point3(p,b)});
    }
    return {...fold,segments,links,members};
  });
  cache.set(state,list);
  return list;
}
export function prepareTurn(state,uid){
  const joint=joints(state).find(j=>j.uid===uid);
  if(!joint?.segments.length)throw new Error('Nếp không còn nối hai mặt giấy. Kiểm tra bước gấp và vết cắt.');
  const parent=new Map([...joint.members.keys()].map(id=>[id,id]));
  function root(id){
    while(parent.get(id)!==id){parent.set(id,parent.get(parent.get(id)));id=parent.get(id);}
    return id;
  }
  for(const [a,b] of joint.links)parent.set(root(a),root(b));
  const axes=new Map();
  for(const {p,from,to} of joint.segments){
    const id=faceId(p),key=root(id);
    if(!axes.has(key)){
      const [u,v]=pose(p),basis=[u,v,normal(u,v)],d=joint.members.get(id);
      const ref=u.map((_,i)=>basis.reduce((s,w,k)=>s+d[k]*w[i],0));
      const line=unit(sub(to,from));
      axes.set(key,{origin:from,axis:dot(line,ref)<0?line.map(v=>-v):line});
    }
    const {origin,axis}=axes.get(key);
    if([from,to].some(v=>Math.hypot(...normal(sub(v,origin),axis))>EPS)){
      const conflict=joints(state).findLast(j=>j.step>joint.step&&j.angle&&j.segments.some(s=>joint.members.has(faceId(s.p))));
      const error=new Error('Nếp bị giữ bởi mặt liên kết. Hãy mở '+(conflict?'nếp ở bước '+conflict.step:'nếp giao nhau')+' trước.');
      error.blocker=conflict?.uid;
      throw error;
    }
  }
  const pivots=new Map([...parent.keys()].map(id=>[id,axes.get(root(id))]).filter(([,axis])=>axis));
  return {joint,pivots,frame(p,angle){
    const pivot=pivots.get(faceId(p));
    return pivot?turn(pose(p),pivot.origin,pivot.axis,(angle-joint.angle)*joint.side*Math.PI/180):pose(p);
  }};
}
export function refold(state,op) {
  const rotation=prepareTurn(state,op.foldUid);
  const folds=state.folds.map(j=>j.uid===op.foldUid?{...j,angle:op.angle}:j);
  const groups=faceGroups(state.pieces);
  // Rebuild stack order from the active fold signs, preserving cut fragments.
  let ordered=groups;
  for(const j of folds){
    if(!j.angle)continue;
    const moving=[],fixed=[];
    for(const g of ordered)(member(j,g.id)?moving:fixed).push(g);
    ordered=j.angle<0?[...moving.reverse(),...fixed]:[...fixed,...moving.reverse()];
  }
  const pieces=ordered.flatMap(g=>{
    const frame=rotation.frame(g.first,op.angle);
    const flat=frame.every(v=>Math.abs(v[2])<1e-7);
    return g.parts.map(p=>{
      const q={...p,pose:frame};
      if(flat){
        q.matrix=frame.flatMap(v=>v.slice(0,2).map(n=>Math.abs(n)<1e-10?0:n));
        delete q.pose;
      }
      return q;
    });
  });
  return {paper:state.paper,pieces,folds,step:state.step+1};
}
