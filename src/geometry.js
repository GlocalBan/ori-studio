/** Pure geometry in millimetres. All material pieces remain convex. */
export const EPS = 1e-7;
export const IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);
export const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function signedArea(p) {
  return p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
}
export const area = p => Math.abs(signedArea(p));
export function cleanPolygon(poly) {
  const p = poly.filter((v, i) => i === 0 || distance(v, poly[i - 1]) > EPS);
  if (p.length > 1 && distance(p[0], p.at(-1)) < EPS) p.pop();
  return p.length >= 3 && area(p) > EPS ? p : [];
}
export function ccw(poly) {
  const p = cleanPolygon(poly.map(v => [...v]));
  return signedArea(p) < 0 ? p.reverse() : p;
}
export function isConvex(poly) {
  const p = ccw(poly);
  return p.length >= 3 && p.every((v,i)=>p.every((q,j)=>i===j||distance(v,q)>EPS)) && p.every((v,i)=>p.every(q=>cross(v,p[(i+1)%p.length],q)>=-EPS));
}
export const applyMatrix = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function multiply(a, b) {
  return [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
}
export function inverse(m) {
  const d = m[0]*m[3]-m[1]*m[2];
  if (Math.abs(d) < EPS) throw new Error('Ma tran hinh hoc khong kha nghich.');
  return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d];
}
export function reflection(a, b) {
  const len = distance(a, b);
  if (len < EPS) throw new Error('Đường gấp phải có hai điểm khác nhau.');
  const ux = (b[0]-a[0])/len, uy = (b[1]-a[1])/len;
  const r = [2*ux*ux-1, 2*ux*uy, 2*ux*uy, 2*uy*uy-1, 0, 0];
  const p = applyMatrix(r, a);
  r[4] = a[0]-p[0]; r[5] = a[1]-p[1];
  return r;
}
/** Clip by the infinite line a->b; sign=1 keeps the positive cross-product half. */
export function clipHalfPlane(poly, a, b, sign=1) {
  if (poly.length < 3) return [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i+1)%poly.length];
    const dp = sign*cross(a,b,p), dq = sign*cross(a,b,q);
    const ip = dp >= -EPS, iq = dq >= -EPS;
    if (ip) out.push([...p]);
    if (ip !== iq) {
      const t = dp/(dp-dq);
      out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);
    }
  }
  return cleanPolygon(out);
}
/** Return a disjoint convex decomposition of subject minus a convex cutter. */
export function subtractConvex(subject, cutter) {
  let inside = ccw(subject);
  const cut = ccw(cutter), outside = [];
  for (let i=0; i<cut.length && inside.length; i++) {
    const a=cut[i], b=cut[(i+1)%cut.length];
    const piece=clipHalfPlane(inside,a,b,-1);
    if (piece.length) outside.push(piece);
    inside=clipHalfPlane(inside,a,b,1);
  }
  // Avoid splitting untouched polygons: stabilizes repeated replay and size.
  if (!inside.length || area(inside) < EPS) return [subject.map(p=>[...p])];
  return outside;
}
export function rect(x1,y1,x2,y2) {
  const x=Math.min(x1,x2), y=Math.min(y1,y2), X=Math.max(x1,x2), Y=Math.max(y1,y2);
  return [[x,y],[X,y],[X,Y],[x,Y]];
}
export function ellipse(x1,y1,x2,y2,segments=32) {
  const cx=(x1+x2)/2,cy=(y1+y2)/2,rx=Math.abs(x2-x1)/2,ry=Math.abs(y2-y1)/2;
  return Array.from({length:segments},(_,i)=>[cx+rx*Math.cos(2*Math.PI*i/segments),cy+ry*Math.sin(2*Math.PI*i/segments)]);
}
export function bounds(polys) {
  const points=polys.flat();
  if (!points.length) return {x:0,y:0,width:0,height:0};
  let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
  for (const p of points) { x=Math.min(x,p[0]); y=Math.min(y,p[1]); X=Math.max(X,p[0]); Y=Math.max(Y,p[1]); }
  return {x,y,width:X-x,height:Y-y};
}
export function pointInConvex(p, poly) {
  const q=ccw(poly);
  return q.length>=3 && q.every((a,i)=>cross(a,q[(i+1)%q.length],p)>=-EPS);
}
export const pathData = poly => poly.length ? 'M'+poly.map(p=>p.map(n=>Number(n.toFixed(5))).join(',')).join('L')+'Z' : '';

// A simple closed outline can be cut one ear at a time, including concave corners.
export function regionCutters(points) {
  const p=ccw(points);
  const invalid=()=>{throw new Error('Vùng cắt cần ít nhất 3 đỉnh khác nhau, không thẳng hàng hoặc tự giao.');};
  if(p.length<3||p.length!==points.length) invalid();
  const between=(a,b,c)=>b.every((v,k)=>v>=Math.min(a[k],c[k])-EPS&&v<=Math.max(a[k],c[k])+EPS);
  for(let i=0;i<p.length;i++) {
    const a=p[i], b=p[(i+1)%p.length];
    for(let j=i+1;j<p.length;j++) {
      if(j===i+1||(i===0&&j===p.length-1)) continue;
      const c=p[j], d=p[(j+1)%p.length];
      const u=cross(a,b,c),v=cross(a,b,d),w=cross(c,d,a),z=cross(c,d,b);
      if((u*v<0&&w*z<0)||(Math.abs(u)<=EPS&&between(a,c,b))||
         (Math.abs(v)<=EPS&&between(a,d,b))||(Math.abs(w)<=EPS&&between(c,a,d))||
         (Math.abs(z)<=EPS&&between(c,b,d))) invalid();
    }
  }
  const parts=[];
  while(p.length>3) {
    if(isConvex(p)) break;
    const i=p.findIndex((b,i)=>{
      const a=p.at(i-1),c=p[(i+1)%p.length];
      if(Math.abs(cross(a,b,c))<=EPS) return between(a,b,c);
      return cross(a,b,c)>0&&!p.some(q=>q!==a&&q!==b&&q!==c&&
        cross(a,b,q)>=-EPS&&cross(b,c,q)>=-EPS&&cross(c,a,q)>=-EPS);
    });
    if(i<0) invalid();
    const ear=[p.at(i-1),p[i],p[(i+1)%p.length]];
    if(area(ear)>EPS) parts.push(ear);
    p.splice(i,1);
  }
  if(!isConvex(p)) invalid();
  return [...parts,p];
}

export function cutOutline(kind,[cx,cy],width,height,{angle=0,radius=0,apex=50,segments=32}={}) {
  const x=width/2,y=height/2,r=Math.min(radius,x,y);
  let poly;
  if(kind==='ellipse') poly=ellipse(-x,-y,x,y,segments);
  else if(kind==='triangle') poly=[[-x+width*apex/100,-y],[x,y],[-x,y]];
  else if(r>0) {
    poly=[];
    for(const [i,[a,b]] of [[x-r,y-r],[r-x,y-r],[r-x,r-y],[x-r,r-y]].entries()) {
      for(let j=0;j<=8;j++) {
        const t=(i+j/8)*Math.PI/2;
        poly.push([a+r*Math.cos(t),b+r*Math.sin(t)]);
      }
    }
    poly=cleanPolygon(poly);
  } else poly=rect(-x,-y,x,y);
  const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  return poly.map(([u,v])=>[cx+c*u-s*v,cy+s*u+c*v]);
}
