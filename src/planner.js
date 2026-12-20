import {rect} from './geometry.js';
import {DEFAULT_PAPER,replay,applyOperation} from './engine.js';
/** Raster silhouette planner, not AI or reconstruction of an unknown 3D object. */
export function maskFromRGBA(data,width,height,threshold=150,invert=false) {
  if (data.length!==width*height*4) throw new Error('Du lieu anh khong hop le.');
  const mask=[];
  for(let y=0;y<height;y++) {
    const row=[];
    for(let x=0;x<width;x++) {
      const i=(y*width+x)*4,a=data[i+3]/255;
      const lum=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])*a+255*(1-a);
      row.push(invert?lum>threshold:lum<threshold);
    }
    mask.push(row);
  }
  return mask;
}
export function normalizeMask(mask,n=20,symmetric=true) {
  const h=mask.length,w=mask[0]?.length;
  if (!h||!w||mask.some(row=>row.length!==w)) throw new Error('Mask khong hop le.');
  let x0=w,y0=h,x1=-1,y1=-1,count=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(mask[y][x]) {x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);count++;}
  if (!count) throw new Error('Chưa tìm thấy chủ thể. Thử thay ngưỡng hoặc đảo màu.');
  if (count>w*h*.97) throw new Error('Gần như toàn bộ ảnh là chủ thể. Hãy tách nền hoặc đảo màu.');
  const bw=x1-x0+1,bh=y1-y0+1,scale=(n-2)/Math.max(bw,bh);
  const ox=(n-bw*scale)/2,oy=(n-bh*scale)/2;
  const out=Array.from({length:n},()=>Array(n).fill(false));
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const sx=Math.floor(x0+(x+.5-ox)/scale),sy=Math.floor(y0+(y+.5-oy)/scale);
    out[y][x]=sx>=x0&&sx<=x1&&sy>=y0&&sy<=y1&&Boolean(mask[sy][sx]);
  }
  if(symmetric) for(let y=0;y<n;y++) for(let x=0;x<n/2;x++) out[y][x]=out[y][n-1-x]=out[y][x]||out[y][n-1-x];
  if (!out.some(r=>r.some(Boolean))) throw new Error('Chi tiết quá nhỏ. Hãy crop ảnh gần chủ thể hơn.');
  return out;
}
export function components(mask) {
  const h=mask.length,w=mask[0].length,seen=new Set();let count=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const key=y*w+x;
    if(!mask[y][x]||seen.has(key)) continue;
    count++;const queue=[[x,y]];seen.add(key);
    for(let k=0;k<queue.length;k++) {
      const [a,b]=queue[k];
      for(const [u,v] of [[a-1,b],[a+1,b],[a,b-1],[a,b+1]]) {
        const id=v*w+u;
        if(u>=0&&u<w&&v>=0&&v<h&&mask[v][u]&&!seen.has(id)) {seen.add(id);queue.push([u,v]);}
      }
    }
  }
  return count;
}
/** Greedily merge background cells into rectangles, then cut the folded stack. */
export function planSilhouette(mask,{symmetric=true,size=200,title='Bài cắt từ ảnh'}={}) {
  const n=mask.length;
  if(![12,16,20,24].includes(n)||mask.some(row=>row.length!==n)) throw new Error('Do phan giai silhouette khong duoc ho tro.');
  if(!mask.some(r=>r.some(Boolean))) throw new Error('Silhouette rong.');
  const m=mask.map(r=>r.map(Boolean));
  if(symmetric) for(let y=0;y<n;y++) for(let x=0;x<n/2;x++) m[y][x]=m[y][n-1-x]=m[y][x]||m[y][n-1-x];
  const paper={...DEFAULT_PAPER,width:size,height:size};
  const operations=[];
  if(symmetric) operations.push({type:'fold',a:[size/2,0],b:[size/2,size],side:-1,kind:'valley',note:'Gấp nửa phải sang trái theo trục dọc ở giữa tờ giấy.'});
  let state=replay(paper,operations);
  const limit=symmetric?n/2:n,used=Array.from({length:n},()=>Array(n).fill(false));
  const cell=size/n;
  for(let y=0;y<n;y++) for(let x=0;x<limit;x++) {
    if(m[y][x]||used[y][x]) continue;
    let w=1,h=1;
    while(x+w<limit&&!m[y][x+w]&&!used[y][x+w]) w++;
    while(y+h<n&&Array.from({length:w},(_,i)=>!m[y+h][x+i]&&!used[y+h][x+i]).every(Boolean)) h++;
    for(let v=y;v<y+h;v++) for(let u=x;u<x+w;u++) used[v][u]=true;
    const op={type:'cut',polygon:rect(x*cell,y*cell,(x+w)*cell,(y+h)*cell),note:`Bỏ vùng nền tại x=${(x*cell).toFixed(1)}, y=${(y*cell).toFixed(1)} mm; rộng ${(w*cell).toFixed(1)} mm, cao ${(h*cell).toFixed(1)} mm. Vùng nằm bên trong cần dao cắt/đục lỗ, không chỉ kéo.`};
    state=applyOperation(state,op);operations.push(op);
  }
  if(symmetric) operations.push({type:'unfold',note:'Mở hết nếp gấp, giữ lại silhouette. Các vùng tách rời không tự dính vào nhau.'});
  if(operations.length>200) throw new Error('Quá nhiều bước cắt. Chọn độ chi tiết thấp hơn.');
  return {schemaVersion:1,title,paper,operations,cursor:operations.length,componentCount:components(m),mask:m};
}
