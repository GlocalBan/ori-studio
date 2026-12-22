import {ccw,signedArea,distance,cross,area} from './geometry.js';

// Recover contours of a non-overlapping partition, including T junctions.
// Co-linear intervals cancel in opposite directions. Work in material space
// so stacked faces are never cancelled against one another.
export function boundaries(polygons,keepVertices=false,onEdge) {
  const lines=new Map(),vertices=new Map();
  function vertex(p) {
    const key=p.map(v=>Math.round(v*1e6)).join(',');
    if(!vertices.has(key))vertices.set(key,p);
    return vertices.get(key);
  }
  for(const [index,raw] of polygons.entries()) {
    const ring=ccw(raw).map(vertex);
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      if(a===b||distance(a,b)<1e-7)continue;
      const k=Math.abs(a[0]-b[0])>=Math.abs(a[1]-b[1])?0:1;
      const slope=(a[1-k]-b[1-k])/(a[k]-b[k]);
      const key=[k,Math.round(slope*1e6),Math.round((a[1-k]-a[k]*slope)*1e5)].join(':');
      if(!lines.has(key))lines.set(key,{k,events:new Map(),owners:onEdge?new Map():null});
      const {events,owners}=lines.get(key);
      events.set(a,(events.get(a)||0)+1);
      events.set(b,(events.get(b)||0)-1);
      if(owners){
        owners.set(a,(owners.get(a)||0)+index);
        owners.set(b,(owners.get(b)||0)-index);
      }
    }
  }
  const edges=new Map();
  for(const {k,events,owners} of lines.values()) {
    const pts=[...events.keys()].sort((a,b)=>a[k]-b[k]);
    let sum=0,owner=0;
    for(let i=0;i<pts.length-1;i++) {
      sum+=events.get(pts[i]);
      if(owners)owner+=owners.get(pts[i]);
      if(!sum)continue;
      const from=pts[sum>0?i:i+1],to=pts[sum>0?i+1:i];
      // Only one polygon occupies a surviving boundary interval in a
      // partition. Both endpoints can be T junctions on a longer edge.
      if(onEdge&&Math.abs(sum)===1)onEdge(from,to,owner*sum);
      if(!edges.has(from))edges.set(from,[]);
      edges.get(from).push(to);
    }
  }
  const loops=[];
  for(const origin of edges.keys()){
    while(edges.get(origin)?.length) {
      let p=origin,previous=null;
      const ring=[];
      do {
        ring.push(p);
        const targets=edges.get(p);
        if(!targets?.length)throw new Error('Không khép được biên của mặt giấy.');
        if(previous&&targets.length>1) {
          const turn=q=>Math.atan2(cross(previous,p,q),(p[0]-previous[0])*(q[0]-p[0])+(p[1]-previous[1])*(q[1]-p[1]));
          targets.sort((a,b)=>turn(a)-turn(b));
        }
        previous=p;p=targets.pop();
      } while(p!==origin);
      const clean=keepVertices?ring:ring.filter((q,i)=>Math.abs(cross(ring[(i+ring.length-1)%ring.length],q,ring[(i+1)%ring.length]))>1e-8);
      if(clean.length>2&&area(clean)>1e-7)loops.push(clean);
    }
  }
  const outer=loops.filter(r=>signedArea(r)>0).sort((a,b)=>area(a)-area(b)).map(r=>[r]);
  for(const hole of loops.filter(r=>signedArea(r)<0)) {
    const [x,y]=hole[0];
    const region=outer.find(([ring])=>{
      let inside=false;
      for(let i=0;i<ring.length;i++){
        const [a,b]=ring[i],[c,d]=ring[(i+1)%ring.length];
        if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))inside=!inside;
      }
      return inside;
    });
    if(region)region.push(hole);
  }
  const original=polygons.reduce((n,p)=>n+area(p),0);
  const reconstructed=outer.flat().reduce((n,p)=>n+signedArea(p),0);
  if(Math.abs(original-reconstructed)>Math.max(.00001,original*1e-8))throw new Error('Diện tích đường bao không khớp.');
  return outer;
}
