import {ellipse,cutOutline,cleanPolygon,distance,area} from './geometry.js';
export const shapes=['rect','triangle','ellipse','star','polygon','arc','ring'];
const rad=a=>a*Math.PI/180;
const rotate=(point,cx,cy,a)=>{
  const x=point[0]-cx,y=point[1]-cy;
  return [cx+x*Math.cos(a)-y*Math.sin(a),cy+x*Math.sin(a)+y*Math.cos(a)];
};
export function outline(kind,box) {
  const {x,y,w,h,angle=0,sides=6,ratio=45,inner=60,start=0,sweep=110,corners,triangle}=box;
  const pos=a=>[x+w/2*Math.cos(a),y+h/2*Math.sin(a)];
  const spin=p=>rotate(p,x,y,rad(angle));
  if(kind==='ring') {
    const ring=f=>ellipse(x-w*f/2,y-h*f/2,x+w*f/2,y+h*f/2,64).map(spin);
    return [ring(1),ring(inner/100)];
  }
  if(kind==='arc') {
    const n=Math.max(2,Math.ceil(sweep/5));
    return [[[x,y],...Array.from({length:n+1},(_,i)=>spin(pos(rad(start+sweep*i/n))))]];
  }
  if(kind==='polygon'||kind==='star') {
    const count=kind==='star'?sides*2:sides;
    return [Array.from({length:count},(_,i)=>{
      const [u,v]=pos(i*2*Math.PI/count-Math.PI/2);
      const factor=kind==='star'&&i%2?ratio/100:1;
      return spin([x+(u-x)*factor,y+(v-y)*factor]);
    })];
  }
  if(kind==='triangle'&&triangle) {
    const pts=triangle.map(([a,b])=>spin([x+(a/100-.5)*w,y+(b/100-.5)*h]));
    if(area(pts)<.00001)throw new Error('Ba đỉnh không được thẳng hàng.');
    return [pts];
  }
  if(kind==='rect'&&corners) {
    const pts=[];
    for(let i=0;i<4;i++) {
      const r=Math.min(corners[i],w/2,h/2);
      const u=x+([-1,1,1,-1][i])*(w/2-r),v=y+([-1,-1,1,1][i])*(h/2-r);
      for(let j=0;j<=8;j++) {
        const a=(i-2+j/8)*Math.PI/2;
        pts.push(spin([u+r*Math.cos(a),v+r*Math.sin(a)]));
      }
    }
    return [cleanPolygon(pts)];
  }
  return [cutOutline(kind,[x,y],w,h,box)];
}
export function pattern(regions,{mode='none',cx=100,cy=100,count=6,rows=1,columns=1,dx=30,dy=30,angle=0}={}) {
  if(mode==='none')return regions;
  const output=[];
  function copy(fn){for(const poly of regions)output.push(poly.map(r=>r.map(fn)));}
  if(mode==='array') {
    for(let i=0;i<rows;i++)for(let j=0;j<columns;j++)copy(([x,y])=>[x+j*dx,y+i*dy]);
  } else if(mode==='radial') {
    for(let i=0;i<count;i++)copy(p=>rotate(p,cx,cy,i*2*Math.PI/count));
  } else {
    copy(p=>p);
    const a=rad(mode==='vertical'?90:mode==='horizontal'?0:angle);
    copy(p=>{const [x,y]=rotate(p,cx,cy,-a);return rotate([x,2*cy-y],cx,cy,a);});
  }
  if(output.flat(2).length>16000)throw new Error('Hãy giảm số bản sao hoặc độ mịn.');
  return output;
}
export function segmentDistance(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
  return distance(p,[a[0]+t*dx,a[1]+t*dy]);
}
export function simplify(points,tolerance=.2,limit=Infinity) {
  if(points.length<=2)return points;
  const last=points.length-1,keep=new Set([0,last]),pending=[];
  // With a point budget, split the segment with the largest remaining error
  // first. Avoid retrying the whole stroke at successively larger tolerances.
  function consider(i,j) {
    if(j<=i+1)return;
    const [x,y]=points[i],dx=points[j][0]-x,dy=points[j][1]-y,len2=dx*dx+dy*dy||1;
    let at=-1,error=0;
    for(let k=i+1;k<j;k++) {
      const u=points[k][0]-x,v=points[k][1]-y;
      const t=Math.min(1,Math.max(0,(u*dx+v*dy)/len2));
      const d=(u-t*dx)**2+(v-t*dy)**2;
      if(d<=tolerance*tolerance)continue;
      // Prefer balanced splits for nearly equal deviations on noisy lines.
      const score=limit===Infinity?d:d*(1-.08*Math.abs(2*k-i-j)/(j-i));
      if(score>error){at=k;error=score;}
    }
    if(at>=0)pending.push({i,j,at,error});
  }
  consider(0,last);
  while(pending.length&&keep.size<limit) {
    let best=pending.length-1;
    if(limit!==Infinity)for(let k=0;k<pending.length-1;k++) {
      if(pending[k].error>pending[best].error)best=k;
    }
    const {i,j,at}=pending[best];
    pending[best]=pending.at(-1);pending.pop();
    keep.add(at);
    consider(i,at);consider(at,j);
  }
  return points.filter((_,i)=>keep.has(i));
}
// Uniform arc-length samples make smoothing independent of event frequency.
// Three passes of a moving average approximate a Gaussian. Reflect the curve
// about its endpoints to keep the ink under the pen, even on short strokes.
export function smoothStroke(points,strength,pixel,loop=false) {
  if(points.length<3)return points.slice();
  const lengths=new Float64Array(points.length);
  for(let i=1;i<points.length;i++)lengths[i]=lengths[i-1]+distance(points[i-1],points[i]);
  const total=lengths.at(-1);
  if(total<1e-6)return [points[0]];
  const amount=Math.min(1,Math.max(0,strength/100));
  const radius=Math.min(total/(loop?16:7),pixel*(2*amount+22*amount*amount));
  let line=points;
  if(radius>0) {
    const n=Math.min(4096,Math.max(2,Math.ceil(total/Math.max(pixel*.65,radius/9))));
    let x=new Float64Array(n+1),y=new Float64Array(n+1),work=new Float64Array(n+1);
    x[0]=points[0][0];y[0]=points[0][1];
    x[n]=points.at(-1)[0];y[n]=points.at(-1)[1];
    for(let i=1,j=1;i<n;i++){
      const position=i*total/n;
      while(j<points.length-1&&lengths[j]<=position)j++;
      const t=(position-lengths[j-1])/(lengths[j]-lengths[j-1]||1);
      x[i]=points[j-1][0]+t*(points[j][0]-points[j-1][0]);
      y[i]=points[j-1][1]+t*(points[j][1]-points[j-1][1]);
    }
    const half=Math.round(radius*n/total);
    function pass(values){
      const sample=loop?i=>values[(i+n)%n]:
        i=>i<0?2*values[0]-values[-i]:i>n?2*values[n]-values[2*n-i]:values[i];
      let sum=0;
      for(let k=-half;k<=half;k++)sum+=sample(k);
      work[0]=loop?sum/(half*2+1):values[0];work[n]=loop?work[0]:values[n];
      for(let i=1;i<n;i++){
        sum+=sample(i+half)-sample(i-half-1);
        work[i]=sum/(half*2+1);
      }
      const result=work;work=values;return result;
    }
    for(let i=0;i<3;i++){x=pass(x);y=pass(y);}
    line=Array.from(x,(v,i)=>[v,y[i]]);
  }
  // Subpixel tolerance in the view where the stroke was captured. Bound the
  // number of cutting segments while retaining both ends of very long lines.
  const tolerance=Math.max(.004,Math.min(.06,pixel*.12));
  return simplify(line,tolerance,481);
}
export function bezier([a,b,c,d],n=36) {
  return Array.from({length:n+1},(_,i)=>{
    const t=i/n,u=1-t;
    return a.map((v,k)=>u**3*v+3*u*u*t*b[k]+3*u*t*t*c[k]+t**3*d[k]);
  });
}
export function stroke(points,width) {
  const polys=[];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],len=distance(a,b);
    if(len<1e-5)continue;
    const x=width*(b[0]-a[0])/(2*len),y=width*(b[1]-a[1])/(2*len);
    polys.push([[[a[0]-x+y,a[1]-y-x],[b[0]+x+y,b[1]+y-x],[b[0]+x-y,b[1]+y+x],[a[0]-x-y,a[1]-y+x]]]);
  }
  return polys;
}
// Outline the pen as a continuous strip. Small turns share an offset
// vertex, larger outside turns and endpoints have circular joins. Split
// tight reversals into overlapping strips instead of leaving a miter spike.
export function roundStroke(points,width,radiusAt) {
  if(!(width>=.1&&width<=50))throw new Error('Độ rộng khe phải từ 0,1 đến 50 mm.');
  const line=points.filter((p,i)=>!i||distance(p,points[i-1])>1e-6);
  if(line.length<2)return [];
  const step=Math.min(Math.PI/6,2*Math.acos(1-Math.min(.02/width,.1)));
  const size=radiusAt||(()=>width/2);
  const angle=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
  const at=(p,a,r=size(p))=>[p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)];
  function arc(dest,p,a,sweep){
    const n=Math.ceil(Math.abs(sweep)/step);
    for(let i=0;i<=n;i++)dest.push(at(p,a+sweep*i/n));
  }
  const regions=[],left=[],right=[];
  let start=line[0],direction=angle(start,line[1]),first=direction;
  function finish(end){
    const ring=[];
    arc(ring,start,first+Math.PI/2,Math.PI);
    ring.push(...left);
    arc(ring,end,direction-Math.PI/2,Math.PI);
    ring.push(...right.reverse());
    regions.push([ring]);left.length=right.length=0;
  }
  for(let i=1;i<line.length-1;i++){
    const p=line[i],next=angle(p,line[i+1]);
    const turn=Math.atan2(Math.sin(next-direction),Math.cos(next-direction));
    const radius=size(p),offset=radius*Math.abs(Math.tan(turn/2));
    if(offset>.48*Math.min(distance(line[i-1],p),distance(p,line[i+1]))||Math.abs(turn)>Math.PI*.8){
      finish(p);start=p;first=next;
    }else{
      for(const side of [-1,1]){
        const dest=side<0?left:right,normal=direction+side*Math.PI/2;
        if(side*turn<0&&Math.abs(turn)>step)arc(dest,p,normal,turn);
        else dest.push(at(p,normal+turn/2,radius/Math.cos(turn/2)));
      }
    }
    direction=next;
  }
  finish(line.at(-1));
  return regions;
}
export function pointerPath(kind,start,end) {
  if(kind==='line')return [start,end];
  const x=end[0]-start[0],y=end[1]-start[1];
  return [start,[start[0]+x*.3+y*.3,start[1]+y*.3-x*.3],[start[0]+x*.7+y*.3,start[1]+y*.7-x*.3],end];
}
