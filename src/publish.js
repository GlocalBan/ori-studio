import {faceContours} from './profiles.js';
import {distance,cross,pathData,EPS} from './geometry.js';
import {contains} from './vector.js';
import {thumbnail} from './view.js';

// Trim crease centre lines at cutouts in the actual sheet, including holes.
export function trimCreases(state,lines){
  if(!lines.length)return [];
  const regions=faceContours(state.pieces),out=[];
  for(const {a,b,kind} of lines){
    const ts=[0,1],at=t=>a.map((x,i)=>x+t*(b[i]-x));
    for(const ring of regions.flat())for(let i=0;i<ring.length;i++){
      const p=ring[i],q=ring[(i+1)%ring.length];
      if(cross(a,b,p)*cross(a,b,q)>EPS)continue;
      const u=cross(p,q,a),v=cross(p,q,b);
      if(Math.abs(u-v)<EPS)continue;
      const t=u/(u-v);
      if(t>EPS&&t<1-EPS)ts.push(t);
    }
    ts.sort((a,b)=>a-b);
    for(let i=1;i<ts.length;i++){
      if(ts[i]-ts[i-1]<EPS)continue;
      const mid=at((ts[i]+ts[i-1])/2);
      if(regions.some(([r,...holes])=>contains(r,mid)&&!holes.some(h=>contains(h,mid))))
        out.push({a:at(ts[i-1]),b:at(ts[i]),kind});
    }
  }
  return out;
}
export function layersSVG(state,creases){
  const {width:w,height:h,front}=state.paper;
  const paper=faceContours(state.pieces).flat().map(pathData).join('');
  const paint=side=>(state.paint||[]).filter(p=>p.side===side).map(p=>
    `<path fill="${p.color}" fill-opacity="${p.opacity}" d="${p.regions.flat().map(pathData).join('')}"/>`).join('');
  const fold=trimCreases(state,creases).map(({a,b,kind})=>`<path stroke="${kind==='mountain'?'#7835b2':'#165dbc'}" d="M${a}L${b}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill-rule="evenodd">
<g id="paper"><path fill="${front}" d="${paper}"/></g>
<g id="front">${paint('front')}</g><g id="back" display="none">${paint('back')}</g>
<g id="cut" stroke="#182f40" stroke-width=".18" fill="none"><path d="${paper}"/></g>
<g id="fold" stroke-width=".2" stroke-dasharray="2 1">${fold}</g>
<g id="guides" display="none"><rect width="${w}" height="${h}" stroke="#778899" fill="none" stroke-width=".1"/></g></svg>`;
}
export function dxf(state,creases){
  const out=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,0,'ENDSEC',0,'SECTION',2,'ENTITIES'];
  const num=v=>+v.toFixed(6);
  function line(a,b,layer){
    if(distance(a,b)<EPS)return;
    out.push(0,'LINE',100,'AcDbEntity',8,layer,100,'AcDbLine',10,num(a[0]),20,num(state.paper.height-a[1]),30,0,11,num(b[0]),21,num(state.paper.height-b[1]),31,0);
  }
  for(const r of faceContours(state.pieces).flat())r.forEach((p,i)=>line(p,r[(i+1)%r.length],'CUT'));
  for(const {a,b,kind} of trimCreases(state,creases))line(a,b,kind==='mountain'?'MOUNTAIN':'VALLEY');
  return [...out,0,'ENDSEC',0,'EOF',''].join('\r\n');
}

// Store the SVG frames without compression so no network codec is required.
export function sequence(frames){
  const encode=new TextEncoder(),files=[],directory=[];
  const words=(...values)=>{
    const a=new Uint8Array(values.length*2),v=new DataView(a.buffer);
    values.forEach((x,i)=>v.setUint16(i*2,x,true));return a;
  };
  let offset=0,size=0;
  for(const [i,state] of frames.entries()){
    const name=encode.encode('ORI-'+String(i).padStart(3,'0')+'.svg');
    const body=encode.encode(thumbnail(state).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600" '));
    let crc=-1;
    for(const b of body){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    crc=~crc;
    const n=body.length,header=words(20,0,0,0,33,crc,crc>>>16,n,n>>>16,n,n>>>16,name.length,0);
    files.push(words(0x4b50,0x0403),header,name,body);
    directory.push(words(0x4b50,0x0201,20),header,words(0,0,0,0,0,offset,offset>>>16),name);
    offset+=30+name.length+n;size+=46+name.length;
    if(offset>100000000)throw new Error('Chuỗi ảnh vượt 100 MB. Hãy giảm số bước.');
  }
  return new Blob([...files,...directory,words(0x4b50,0x0605,0,0,frames.length,frames.length,size,size>>>16,offset,offset>>>16,0)],{type:'application/zip'});
}
