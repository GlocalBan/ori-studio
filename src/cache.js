import {initialState,applyOperation,validateLesson,worldPolygon,LIMITS} from './engine.js';
import {distance} from './geometry.js';

// Keep a bounded set of recent steps and every tenth checkpoint. Geometry
// depends only on operations, not on palette changes or the playback cursor.
export function compileData(candidate) {
  const validated=validateLesson(candidate);
  let s=initialState(validated.paper),cost=4;
  const frames=[[0,s]],costs=[cost];
  validated.operations.forEach((op,i)=>{
    try {
      s=applyOperation(s,op);
      cost+=vertexCount(s);
      if(cost>LIMITS.snapshotVertices) throw new Error('Vượt giới hạn độ phức tạp. Giảm chi tiết đường cắt.');
      costs.push(cost);
      if((i+1)%10===0||i===validated.operations.length-1||Math.abs(i+1-validated.cursor)<3) frames.push([i+1,s]);
    } catch(e) { throw new Error('Bước '+(i+1)+' · '+e.message); }
  });
  return {validated,frames,costs};
}
const vertexCount=s=>(s.net?.uv.length||0)+s.pieces.reduce((n,p)=>n+p.polygon.length,0)+
  (s.paint||[]).reduce((n,p)=>n+p.regions.reduce((m,rings)=>m+rings.reduce((sum,r)=>sum+r.length,0),0),0);
export function timeline({validated,frames,costs}) {
  const recent=new Map(frames), steps=[];
  let ops=validated.operations,paper=validated.paper;
  function remember(i,frame) {
    recent.set(i,frame);
    if(recent.size>Math.ceil(steps.length/10)+15) {
      for(const key of recent.keys()) if(key%10&&key!==i){recent.delete(key);break;}
    }
  }
  function read(i) {
    if(!recent.has(i)) {
      let k=i;
      while(!recent.has(k)) k--;
      let frame=recent.get(k);
      for(;k<i;k++) {
        frame=applyOperation(frame,ops[k]);
        remember(k+1,frame);
      }
    }
    const value=recent.get(i);
    if(i%10) {recent.delete(i);recent.set(i,value);}
    value.paper=paper;
    return value;
  }
  function define(i) {
    Object.defineProperty(steps,i,{configurable:true,enumerable:true,get:()=>read(i)});
  }
  for(let i=0;i<=ops.length;i++) define(i);
  steps.check=(i,frame)=>{
    if(costs[i]+vertexCount(frame)>LIMITS.snapshotVertices) throw new Error('Bài quá phức tạp. Hãy giảm độ chi tiết.');
  };
  steps.append=(lesson,frame)=>{
    const n=lesson.cursor;
    for(const key of recent.keys()) if(key>=n) recent.delete(key);
    steps.length=n;ops=lesson.operations;paper=lesson.paper;
    costs.length=n;costs.push(costs[n-1]+vertexCount(frame));
    define(n);remember(n,frame);
  };
  steps.recolor=value=>{paper=value;for(const frame of recent.values())frame.paper=paper;};
  return {validated,snapshots:steps};
}
const indices=new WeakMap();
export function snapTargets(state,point,radius) {
  let buckets=indices.get(state);
  const key=(x,y)=>x+','+y, cell=x=>Math.floor(x/10);
  if(!buckets) {
    buckets=new Map();
    const seen=new Set();
    function insert(p,type) {
      const id=p.map(n=>n.toFixed(5)).join(':');
      if(seen.has(id))return;
      seen.add(id);
      const name=key(...p.map(cell));
      if(!buckets.has(name)) buckets.set(name,[]);
      buckets.get(name).push([p,type]);
    }
    const edges=new Map();
    for(const piece of state.pieces) {
      const poly=worldPolygon(piece);
      poly.forEach((a,i)=>{
        insert(a,'vertex');
        const b=poly[(i+1)%poly.length];
        const id=[a,b].map(p=>p.map(v=>v.toFixed(5)).join(',')).sort().join('/');
        edges.set(id,edges.has(id)?null:[(a[0]+b[0])/2,(a[1]+b[1])/2]);
      });
    }
    for(const mid of edges.values()) if(mid)insert(mid,'edge');
    indices.set(state,buckets);
  }
  const [x,y]=point,list=[];
  for(let i=cell(x-radius);i<=cell(x+radius);i++)
    for(let j=cell(y-radius);j<=cell(y+radius);j++)
      for(const target of buckets.get(key(i,j))||[]) if(distance(point,target[0])<radius)list.push(target);
  return list;
}
