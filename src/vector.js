import {area,cross,distance,signedArea,ellipse,EPS} from './geometry.js';
import {segmentDistance,roundStroke} from './drawing.js';
import {brushStrips,roundedLine,validateBrush,dynamic} from './brush.js';
import {boolean as poly} from './vendor-kernel.js';
import {unionRegions} from './profiles.js';

export function contains(r,[x,y]){
  let hit=false;
  for(let i=0,j=r.length-1;i<r.length;j=i++){
    const [u,v]=r[i],[s,t]=r[j];
    if((v>y)!==(t>y)&&x<(s-u)*(y-v)/(t-v)+u)hit=!hit;
  }
  return hit;
}
export const inside=(rings,p)=>contains(rings[0],p)&&!rings.slice(1).some(r=>contains(r,p));
export const surface=regions=>regions.reduce((n,[outer,...holes])=>n+area(outer)-holes.reduce((s,r)=>s+area(r),0),0);
const key=([x,y])=>Math.round(x*1e6)+','+Math.round(y*1e6);
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const fail=()=>{throw new Error('Bản vẽ quá phức tạp. Hãy giảm số điểm hoặc chia thành nhóm nhỏ.');};

// Split crossing and overlapping segments. Each directed edge borders one
// face. Walk clockwise at junctions to trace the bounded faces independently.
export function regionsOf(lines,gap=.5,preserveHoles=false){
  if(lines.length>512||lines.reduce((n,l)=>n+l.length,0)>16000)fail();
  const edges=[],ends=[],bridges=[];
  function edge(a,b){
    if(distance(a,b)<1e-6)return;
    edges.push({a,b,l:Math.min(a[0],b[0]),r:Math.max(a[0],b[0]),points:[a,b]});
  }
  for(const path of lines){
    if(path.length<2)continue;
    for(let i=1;i<path.length;i++)edge(path[i-1],path[i]);
    if(key(path[0])!==key(path.at(-1)))ends.push(path[0],path.at(-1));
  }
  const counts=new Map();
  for(const p of ends)counts.set(key(p),(counts.get(key(p))||0)+1);
  const loose=ends.filter(p=>counts.get(key(p))===1&&!edges.some(({a,b})=>a!==p&&b!==p&&segmentDistance(p,a,b)<EPS));
  const open=[],used=new Set();
  for(const p of loose){
    if(used.has(p))continue;
    let best=gap+EPS,match;
    for(const q of loose){
      if(q===p||used.has(q))continue;
      const d=distance(p,q);
      if(d<best&&!edges.some(e=>e.a===p&&e.b===q||e.b===p&&e.a===q)){best=d;match=q;}
    }
    if(match){used.add(p);used.add(match);bridges.push([p,match]);edge(p,match);}
    else open.push(p);
  }
  edges.sort((a,b)=>a.l-b.l);
  let tests=0,cuts=0;
  for(let i=0;i<edges.length;i++){
    const e=edges[i],{a,b}=e;
    for(let j=i+1;j<edges.length&&edges[j].l<=e.r+EPS;j++){
      if(++tests>3000000)fail();
      const f=edges[j],{a:c,b:d}=f;
      if(Math.max(a[1],b[1])<Math.min(c[1],d[1])-EPS||Math.min(a[1],b[1])>Math.max(c[1],d[1])+EPS)continue;
      const u=cross(a,b,c),v=cross(a,b,d),s=cross(c,d,a),t=cross(c,d,b);
      if(Math.abs(u-v)<1e-10){
        for(const p of [a,b])if(segmentDistance(p,c,d)<EPS)f.points.push(p);
        for(const p of [c,d])if(segmentDistance(p,a,b)<EPS)e.points.push(p);
      }else if(u*v<=1e-14&&s*t<=1e-14){
        const p=lerp(c,d,Math.max(0,Math.min(1,u/(u-v))));
        e.points.push(p);f.points.push(p);
      }else continue;
      if(++cuts>60000)fail();
    }
  }
  const nodes=new Map();
  function node(p){
    const id=key(p);
    if(!nodes.has(id))nodes.set(id,{p,links:new Set(),seen:new Set()});
    return nodes.get(id);
  }
  for(const {a,points} of edges){
    let last;
    for(const p of points.sort((u,v)=>distance(a,u)-distance(a,v))){
      const n=node(p);
      if(last&&last!==n){last.links.add(n);n.links.add(last);}
      last=n;
    }
  }
  for(const n of nodes.values()){
    const angle=q=>Math.atan2(q.p[1]-n.p[1],q.p[0]-n.p[0]);
    n.next=[...n.links].sort((a,b)=>angle(a)-angle(b));
  }
  const rings=[];
  for(const n of nodes.values())for(const next of n.next){
    const path=[],positions=new Map();
    let a=n,b=next;
    while(!a.seen.has(b)){
      a.seen.add(b);
      if(positions.has(a)){
        const i=positions.get(a);
        while(path.length>i)positions.delete(path.pop());
      }
      positions.set(a,path.length);path.push(a);
      const list=b.next;
      [a,b]=[b,list[(list.indexOf(a)+list.length-1)%list.length]];
    }
    const r=path.map(v=>v.p);
    if(r.length>=3&&signedArea(r)>1e-5)rings.push(r);
    if(rings.length>512)fail();
  }
  rings.sort((a,b)=>area(a)-area(b));
  // Only immediate children are holes. Repeated vertices and shared edges
  // are resolved by polygon clipping, including nested disconnected paths.
  const children=rings.map(()=>[]);
  const parent=new Int32Array(rings.length).fill(-1);
  for(let i=0;i<rings.length;i++){
    const r=rings[i];
    for(let j=i+1;j<rings.length;j++){
      const outer=rings[j];
      if(r.every(p=>contains(outer,p)||outer.some((a,k)=>segmentDistance(p,a,outer[(k+1)%outer.length])<EPS))){
        children[j].push([r]);parent[i]=j;break;
      }
    }
  }
  const depth=new Uint16Array(rings.length);
  for(let i=rings.length-1;i>=0;i--)if(parent[i]>=0)depth[i]=depth[parent[i]]+1;
  const cells=rings.flatMap((r,i)=>preserveHoles&&depth[i]%2?[]:
    children[i].length?poly.difference([r],...children[i]):[[r]]);
  return {cells,open,bridges};
}

// Resolve the fill on copies. A closing segment belongs only to the mask,
// so changing the fill mode never alters the original pen samples.
export function drawingFill({lines,gap=.5,kind='auto',holes=true,close=true,settings={},pressures=[],roundness=0,brush,flows=[]}){
  let graph={cells:[],open:[],bridges:[]};
  const closures=[],loops=lines.slice();
  if(kind!=='stroke'){
    graph=regionsOf(lines,close?gap:0,holes);
    if(close&&graph.open.length){
      const loose=new Set(graph.open.map(key));
      for(const [i,l] of lines.entries()){
        if(l.length<3||!loose.has(key(l[0]))||!loose.has(key(l.at(-1))))continue;
        if(!l.some(p=>Math.abs(cross(l[0],l.at(-1),p))>1e-5))continue;
        closures.push([l.at(-1),l[0]]);
        loops[i]=[...l,l[0]];
      }
      if(closures.length)graph=regionsOf(loops,gap,holes);
    }
  }
  const loose=new Set(graph.open.map(key));
  const stroke=kind!=='auto'||!graph.cells.length||loose.size>0;
  const masks=graph.cells.map(r=>[r]);
  if(stroke)for(const [i,l] of loops.entries()){
    if(kind==='auto'&&graph.cells.length&&!loose.has(key(l[0]))&&!loose.has(key(l.at(-1))))continue;
    let pressure=pressures[i];
    if(pressure&&l!==lines[i])pressure=[...pressure,pressure[0]];
    // Round the centreline before offsetting it. Keep area fills and the
    // editable samples intact, even when the user drags the slider repeatedly.
    let line=l;
    if(kind==='stroke'&&roundness>0&&l.length>2){
      line=roundedLine(l,settings.width??2,roundness);
      if(pressure)pressure=line.map((_,j)=>pressure[Math.round(j*(pressure.length-1)/Math.max(1,line.length-1))]);
    }
    const band=ribbon(line,{...settings,pressure,brush:kind==='stroke'?brush:null,flow:flows[i]});
    if(band.length)masks.push(band);
  }
  return {...graph,closures:graph.cells.length?closures:[],stroke,regions:combine(masks)};
}

export function strokeStyle(style,count){
  const {width,pitch,cap,pattern,fill}=style;
  const inRange=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
  if(!inRange(width,.1,50)||!inRange(pitch,.2,500)||!['flat','round','square'].includes(cap)||!['solid','wave','dash','parallel','saw'].includes(pattern))
    throw new Error('Kiểu nét không hợp lệ.');
  const result={width,pitch,cap,pattern};
  if(fill!==undefined){
    const {kind,holes,close,gap,selected,pressure}=fill||{};
    if(!['auto','stroke','both'].includes(kind)||![holes,close,pressure].every(v=>typeof v==='boolean')||
      !inRange(gap,0,5)||!Array.isArray(selected)||selected.length>count||
      !selected.every(i=>Number.isInteger(i)&&i>=0&&i<count)||new Set(selected).size!==selected.length)
      throw new Error('Tùy chọn làm đầy nét không hợp lệ.');
    result.fill={kind,holes,close,gap,selected:[...selected],pressure};
    if(fill.brush)result.fill.brush=validateBrush(fill.brush);
    if(fill.roundness!==undefined){
      if(!inRange(fill.roundness,0,100))throw new Error('Độ bo nét không hợp lệ.');
      result.fill.roundness=fill.roundness;
    }
  }
  return result;
}

export function combine(items,mode='union'){
  if(!items.length)return [];
  if(items.length===1)return items[0];
  if(mode==='union')return unionRegions(items);
  if(!['difference','intersection','xor'].includes(mode))throw new Error('Phép ghép không hợp lệ.');
  return poly[mode](...items);
}
export function sample(line,step){
  const out=[];
  let offset=0,total=0;
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],len=distance(a,b);
    if(len<EPS)continue;
    while(offset<len){
      out.push({p:lerp(a,b,offset/len),n:[(a[1]-b[1])/len,(b[0]-a[0])/len],d:total+offset});
      if(out.length>4096)fail();
      offset+=step;
    }
    offset-=len;total+=len;
  }
  if(out.length)out.push({...out.at(-1),p:line.at(-1),d:total});
  return out;
}
export function ribbon(line,{width=2,cap='round',style='solid',pitch=8,pressure,brush,flow}={}){
  if(!Number.isFinite(width)||width<.1||width>50||!(pitch>=.2&&pitch<=500))throw new Error('Kiểm tra độ rộng và bước nét.');
  if(line.length<2)return [];
  const loop=distance(line[0],line.at(-1))<EPS;
  // Close periodic patterns with a whole number of cycles at the seam.
  const length=line.slice(1).reduce((sum,p,i)=>sum+distance(line[i],p),0);
  const periodFor=step=>loop&&length>EPS?length/Math.max(1,Math.round(length/step)):step;
  const strips=[];
  function add(points){
    if(points.length<2)return;
    if(cap==='round')strips.push(...roundStroke(points,width));
    else{
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],len=distance(a,b);
        if(len<1e-6)continue;
        const k=width/2/len;
        const p=i===1&&cap==='square'?lerp(a,b,-k):a;
        const q=i===points.length-1&&cap==='square'?lerp(a,b,1+k):b;
        const x=(b[1]-a[1])*k,y=(a[0]-b[0])*k;
        strips.push([[[p[0]+x,p[1]+y],[q[0]+x,q[1]+y],[q[0]-x,q[1]-y],[p[0]-x,p[1]-y]]]);
        if(i>1)strips.push([ellipse(a[0]-width/2,a[1]-width/2,a[0]+width/2,a[1]+width/2,24)]);
      }
    }
  }
  if(style==='solid'&&cap==='round'&&dynamic(brush)){
    strips.push(...brushStrips(line,width,brush,flow));
  }else if(style==='solid'&&pressure?.length===line.length){
    for(let i=1;i<line.length;i++)strips.push(...roundStroke(line.slice(i-1,i+1),Math.max(.1,width*pressure[i])));
  }else if(style==='solid')add(line);
  else if(style==='dash'){
    // Round and square caps add half a width at each end. Keep a real gap.
    const period=periodFor(cap==='flat'?pitch:Math.max(pitch,width*3.5));
    let path=[],on=true,left=period*.6;
    for(let i=1;i<line.length;i++){
      let a=line[i-1],b=line[i],len=distance(a,b);
      while(len>EPS){
        const step=Math.min(left,len),p=lerp(a,b,step/len);
        if(on){if(!path.length)path.push(a);path.push(p);}
        a=p;len-=step;left-=step;
        if(left<EPS){if(on)add(path);path=[];on=!on;left=period*(on?.6:.4);}
        if(strips.length>5000)fail();
      }
    }
    add(path);
  }else{
    const period=periodFor(pitch);
    const samples=sample(line,period/(style==='wave'?16:4));
    if(loop&&samples.length)samples.at(-1).n=samples[0].n;
    for(const sign of style==='parallel'?[-1,1]:[1]){
      add(samples.map(({p,n,d})=>{
        const q=d/period;
        const amount=style==='parallel'?sign*pitch/2:style==='wave'?Math.sin(q*2*Math.PI)*pitch/4:(1-4*Math.abs(q-Math.floor(q)-.5))*pitch/4;
        return p.map((v,i)=>v+n[i]*amount);
      }));
    }
  }
  // A single strip may overlap itself at the seam or at a crossing.
  // Resolve it before even-odd rendering so overlaps don't become pinholes.
  return strips.length===1?poly.union(strips):unionRegions(strips.map(p=>[p]));
}

// Advisory check for narrow necks. Compare opposing contour edges across
// material, ignoring gaps that lie in a cutout or outside the sheet.
export function narrowBridge(contours,limit=1){
  let best=limit,found=null,checks=0;
  for(const rings of contours){
    const edges=[];
    for(const ring of rings){
      const points=distance(ring[0],ring.at(-1))<EPS?ring.slice(0,-1):ring;
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length],d=distance(a,b);
        if(d>EPS)edges.push({a,b,d,x:Math.min(a[0],b[0]),r:Math.max(a[0],b[0])});
      }
    }
    edges.sort((a,b)=>a.x-b.x);
    for(let i=0;i<edges.length;i++){
      const u=edges[i];
      for(let j=i+1;j<edges.length&&edges[j].x<u.r+best;j++){
        if(++checks>50000)return found;
        const v=edges[j];
        if(u.a===v.b||u.b===v.a)continue;
        const cos=((u.b[0]-u.a[0])*(v.b[0]-v.a[0])+(u.b[1]-u.a[1])*(v.b[1]-v.a[1]))/(u.d*v.d);
        if(Math.abs(cos)<.75)continue;
        const project=(p,{a,b,d})=>((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(d*d);
        const s=project(v.a,u),t=project(v.b,u);
        const start=Math.max(0,Math.min(s,t)),end=Math.min(1,Math.max(s,t));
        if(end-start<EPS)continue;
        // Measure within the overlapping span, away from cap boundaries.
        const p=lerp(u.a,u.b,(start+end)/2),k=project(p,v);
        if(k<=0||k>=1)continue;
        const q=lerp(v.a,v.b,k),width=distance(p,q);
        if(width<EPS||width>=best||!inside(rings,lerp(p,q,.5)))continue;
        found={p,q,width};best=width;
      }
    }
  }
  return found;
}
