import {maskFromRGBA,normalizeMask,components} from './planner.js';
import {simplify} from './drawing.js';
import {signedArea,area} from './geometry.js';
import {DEFAULT_PAPER} from './engine.js';

// Boundary edges point clockwise around an occupied pixel. At a diagonal
// contact turn right first, preserving two physically separate components.
function contours(mask) {
  const n=mask.length,step=n+1,next=new Map(),rings=[];
  const link=(a,b)=>{if(!next.has(a))next.set(a,[]);next.get(a).push(b);};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(mask[y][x]) {
    const a=y*step+x;
    if(!mask[y-1]?.[x])link(a,a+1);
    if(!mask[y][x+1])link(a+1,a+1+step);
    if(!mask[y+1]?.[x])link(a+1+step,a+step);
    if(!mask[y][x-1])link(a+step,a);
    if(next.size>48000)throw new Error('Ảnh quá nhiều nhiễu. Thử tách nền hoặc tăng chi tiết tối thiểu.');
  }
  const directions=[1,step,-1,-step];
  while(next.size) {
    const start=next.keys().next().value,ring=[];
    let v=start,previous;
    do {
      ring.push([v%step,Math.floor(v/step)]);
      const options=next.get(v);
      if(!options)throw new Error('Không thể khép kín đường bao.');
      const right=directions[(directions.indexOf(v-previous)+1)%4];
      const index=options.indexOf(v+right);
      const [end]=options.splice(index<0?0:index,1);
      if(!options.length)next.delete(v);
      previous=v;v=end;
    }while(v!==start);
    rings.push(ring);
  }
  return rings;
}
function contains(poly,[x,y]){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [a,b]=poly[i],[c,d]=poly[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}
export function traceMask(mask,{size=200,smooth=.6,minDetail=1}={}) {
  const n=mask.length,mm=size/n;
  let narrow=false;
  const reach=Math.max(1,Math.ceil(minDetail/mm/2));
  for(let y=1;y<n-1&&!narrow;y++)for(let x=1;x<n-1;x++){
    if(!mask[y][x])continue;
    if((!mask[y][x-reach]&&!mask[y][x+reach]&&mask[y-1][x]&&mask[y+1][x])||
      (!mask[y-reach]?.[x]&&!mask[y+reach]?.[x]&&mask[y][x+1]&&mask[y][x-1])){narrow=true;break;}
  }
  const loops=[];
  for(const source of contours(mask)) {
    if(area(source)*mm*mm<minDetail*minDetail)continue;
    const pts=source.map(p=>p.map(x=>x*mm));
    let ring=simplify([...pts,pts[0]],Math.max(.01,smooth)).slice(0,-1);
    if(ring.length<3)ring=simplify([...pts,pts[0]],.01).slice(0,-1);
    if(smooth>0) {
      const rounded=[];
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],f=Math.min(.25,smooth/Math.hypot(a[0]-b[0],a[1]-b[1]));
        rounded.push(a.map((v,j)=>v*(1-f)+b[j]*f),b.map((v,j)=>v*(1-f)+a[j]*f));
      }
      ring=rounded;
    }
    if(ring.length>=3)loops.push(ring);
    if(loops.length>512)throw new Error('Ảnh quá nhiều vùng. Hãy lọc chi tiết nhỏ.');
  }
  const regions=loops.filter(r=>signedArea(r)>0).map(r=>[r]).sort((a,b)=>area(a[0])-area(b[0]));
  for(const hole of loops.filter(r=>signedArea(r)<0))regions.find(r=>contains(r[0],hole[0]))?.push(hole);
  if(!regions.length)throw new Error('Không tìm thấy đường bao đủ lớn.');
  if(regions.flat(2).length>16000)throw new Error('Quá nhiều đỉnh. Tăng độ mượt hoặc ngưỡng lọc.');
  return {regions,narrow,count:regions.length};
}
export function vectorLesson(regions,size) {
  return {schemaVersion:2,title:'Đường cắt từ ảnh',paper:{...DEFAULT_PAPER,width:size,height:size},cursor:1,
    operations:[{type:'profile',regions,keep:'inside',note:'Giữ hình theo đường bao, khoét các lỗ bên trong.'}]};
}
export function processImage({rgba,threshold,invert,symmetric,size,mode,smooth,minDetail,zoom,x,y,angle,flip,contrast,brush}) {
  const n=320,out=new Uint8ClampedArray(rgba.length);
  out.fill(255);
  const c=Math.cos(angle),s=Math.sin(angle);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const a=(i-160-x)/zoom,b=(j-160-y)/zoom;
    const u=Math.round(160+(flip?-1:1)*(a*c+b*s)),v=Math.round(160-a*s+b*c);
    if(u<0||v<0||u>=n||v>=n) continue;
    for(let channel=0;channel<3;channel++)out[4*(j*n+i)+channel]=(rgba[4*(v*n+u)+channel]-128)*contrast+128;
  }
  const mask=maskFromRGBA(out,n,n,threshold,invert);
  for(let i=0;i<brush.length;i++)if(brush[i])mask[Math.floor(i/n)][i%n]=brush[i]===1;
  const vector=mode==='vector',grid=normalizeMask(mask,vector?320:+mode,symmetric);
  const result=vector?traceMask(grid,{size,smooth,minDetail}):{count:components(grid)};
  return {...result,out,grid};
}
