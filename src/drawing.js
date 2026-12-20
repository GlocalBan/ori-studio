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
export function simplify(points,tolerance=.2) {
  if(points.length<=2)return points;
  const keep=new Set([0,points.length-1]),stack=[[0,points.length-1]];
  while(stack.length) {
    const [i,j]=stack.pop();let index=-1,max=tolerance;
    for(let k=i+1;k<j;k++){
      const d=segmentDistance(points[k],points[i],points[j]);
      if(d>max){index=k;max=d;}
    }
    if(index>=0){keep.add(index);stack.push([i,index],[index,j]);}
  }
  return points.filter((_,i)=>keep.has(i));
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
export function pointerPath(kind,start,end) {
  if(kind==='line')return [start,end];
  const x=end[0]-start[0],y=end[1]-start[1];
  return [start,[start[0]+x*.3+y*.3,start[1]+y*.3-x*.3],[start[0]+x*.7+y*.3,start[1]+y*.7-x*.3],end];
}
