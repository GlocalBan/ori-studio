import {distance,EPS} from './geometry.js';
import {roundStroke,smoothStroke} from './drawing.js';

export const brushes={
  round:{tip:'round',start:0,end:0,sensitivity:0,angle:35},
  ink:{tip:'ink',start:8,end:24,sensitivity:55,angle:35},
  soft:{tip:'soft',start:29,end:42,sensitivity:88,angle:35},
  flat:{tip:'flat',start:0,end:0,sensitivity:15,angle:35}
};
export function validateBrush({tip,start,end,sensitivity,angle}={}){
  const valid=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
  if(!Object.hasOwn(brushes,tip)||!valid(start,50)||!valid(end,50)||!valid(sensitivity,100)||!valid(angle,180))
    throw new Error('Thông số đầu bút không hợp lệ.');
  return {tip,start,end,sensitivity,angle};
}
export const validFlow=a=>Array.isArray(a)&&a.length>=2&&a.length<=129&&a.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
export const dynamic=b=>!!(b&&(b.tip==='flat'||b.start||b.end||b.sensitivity));
export function sensor(e){
  return {time:e.timeStamp,force:e.pointerType==='pen'&&e.pressure>0?e.pressure:null};
}
function lengths(line){
  const d=new Float64Array(line.length);
  for(let i=1;i<line.length;i++)d[i]=d[i-1]+distance(line[i-1],line[i]);
  return d;
}
// Sample the input independently of geometry simplification. Even a perfectly
// straight stroke can have multiple pressure peaks. Use screen pixels/ms for
// velocity so the input response stays consistent while zooming.
export function flowProfile(line,samples,pixel){
  if(line.length<2||samples?.length!==line.length)return;
  const d=lengths(line),total=d.at(-1);
  if(total<EPS)return;
  const n=Math.max(4,Math.min(128,Math.ceil(total/(3*pixel))));
  const values=[];
  for(let i=0,j=1;i<=n;i++){
    const pos=total*i/n;
    while(j<line.length-1&&d[j]<pos)j++;
    const a=samples[j-1],b=samples[j],len=d[j]-d[j-1];
    let v;
    if(a.force!=null||b.force!=null){
      const x=a.force??b.force,y=b.force??a.force;
      v=Math.sqrt(x+(y-x)*Math.max(0,Math.min(1,(pos-d[j-1])/(len||1))));
    }else{
      // Estimate speed over several samples. Individual pointer events
      // often arrive together, even though the pen moved at a steady pace.
      const lo=Math.max(0,j-3),hi=Math.min(line.length-1,j+2);
      const dt=samples[hi].time-samples[lo].time;
      const speed=dt>0?(d[hi]-d[lo])/(pixel*dt):.5;
      v=.16+.84/(1+speed*1.15);
    }
    values.push(Math.max(0,Math.min(1,v)));
  }
  for(let k=0;k<3;k++){
    let prev=values[0];
    for(let j=0;j<=n;j++){
      const now=values[j];
      values[j]=(prev+2*now+(values[j+1]??now))/4;
      prev=now;
    }
  }
  return values.map(v=>Math.round(v*1000)/1000);
}
const mix=(x,y,t)=>x+(y-x)*t;
function readFlow(flow,t){
  if(!flow)return 1;
  const f=t*(flow.length-1),i=Math.floor(f);
  return mix(flow[i],flow[i+1]??flow[i],f-i);
}
const taper=t=>t>=1?1:.06+.94*t*(2-t);
export function roundedLine(line,width,roundness){
  if(!roundness||line.length<3)return line;
  return smoothStroke(line,roundness,width/16,distance(line[0],line.at(-1))<EPS);
}
// Build one sweep for live ink and final vector masks. A flat nib is a
// circular pen in a rotated and stretched plane. Undo the stretch at the end.
export function brushStrips(line,width,brush,flow){
  if(!dynamic(brush)||line.length<2)return roundStroke(line,width);
  const d=lengths(line),total=d.at(-1);
  if(total<EPS)return [];
  const closed=distance(line[0],line.at(-1))<EPS;
  const flat=brush.tip==='flat',theta=brush.angle*Math.PI/180;
  const c=Math.cos(theta),s=Math.sin(theta),aspect=.29;
  const radii=new Map(),points=[];
  const {start,end,sensitivity}=brush;
  const stops=new Set(d);
  if(!closed)for(let i=1;i<=12;i++){
    if(start)stops.add(total*start*i/1200);
    if(end)stops.add(total*(1-end*i/1200));
  }
  if(sensitivity&&flow)for(let i=1;i<flow.length-1;i++)stops.add(total*i/(flow.length-1));
  let j=1;
  for(const pos of [...stops].sort((a,b)=>a-b)){
    while(j<line.length-1&&d[j]<pos)j++;
    const t=pos/total,u=(pos-d[j-1])/(d[j]-d[j-1]||1);
    const x=mix(line[j-1][0],line[j][0],u),y=mix(line[j-1][1],line[j][1],u);
    const p=flat?[x*c+y*s,(y*c-x*s)/aspect]:[x,y];
    let force=readFlow(flow,t);
    if(closed&&flow){
      const seam=(flow[0]+flow.at(-1))/2;
      force=mix(seam,force,Math.min(1,Math.min(t,1-t)*16));
    }
    let factor=1-sensitivity/100*(1-force);
    if(!closed){
      if(start)factor*=taper(t*100/start);
      if(end)factor*=taper((1-t)*100/end);
    }
    radii.set(p,width*.5*Math.max(.025,factor));
    points.push(p);
  }
  const strips=roundStroke(points,width,p=>radii.get(p));
  if(!flat)return strips;
  return strips.map(([ring])=>[ring.map(([x,y])=>[x*c-y*aspect*s,x*s+y*aspect*c])]);
}
