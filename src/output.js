import {pathData} from './geometry.js';
import {unionRegions,faceContours} from './profiles.js';
import {worldPolygon} from './engine.js';
import {fitBox} from './view.js';

export function outlineArt(state,folded,creases=[]) {
  const b=folded?fitBox(state):{x:0,y:0,width:state.paper.width,height:state.paper.height};
  const regions=!folded?faceContours(state.pieces):unionRegions(state.pieces.map(p=>[[(folded?worldPolygon(p):p.polygon).map(pt=>pt.map(v=>+v.toFixed(6)))]]));
  const path=regions.flat().map(pathData).join('');
  const edges=creases.map(({a,b,kind})=>`<path d="M${a}L${b}" stroke="${kind==='mountain'?'#a14d32':'#256856'}" stroke-width=".25" stroke-dasharray="${kind==='mountain'?'3 1 .6 1':'2 1'}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b.width}mm" height="${b.height}mm" viewBox="${b.x} ${b.y} ${b.width} ${b.height}"><path d="${path}" fill="none" stroke="#101d1a" stroke-width=".22"/>${edges?`<defs><clipPath id="outline"><path d="${path}" clip-rule="evenodd"/></clipPath></defs><g clip-path="url(#outline)">${edges}</g>`:''}</svg>`;
}

export async function png(art,size,white) {
  const match=art.match(/viewBox="([^"]+)"/);
  const [x,y,w,h]=match[1].split(' ').map(Number);
  const canvas=document.createElement('canvas'),factor=size/Math.max(w,h);
  canvas.width=Math.max(1,Math.round(w*factor));canvas.height=Math.max(1,Math.round(h*factor));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Không đủ bộ nhớ cho kích thước này. Hãy chọn độ phân giải thấp hơn.');
  if(white){ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);}
  // Decode independent SVG tiles to avoid a second full-size GPU texture.
  const tile=size>4096?2048:size;
  const body=art.slice(art.indexOf('>',art.indexOf('<svg'))+1);
  try {
    for(let j=0;j<canvas.height;j+=tile)for(let i=0;i<canvas.width;i+=tile){
      const tw=Math.min(tile,canvas.width-i),th=Math.min(tile,canvas.height-j);
      const box=[x+i/factor,y+j/factor,tw/factor,th/factor];
      const source=`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}" viewBox="${box.join(' ')}">${body}`;
      const url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));
      try{
        const image=new Image();image.src=url;await image.decode();ctx.drawImage(image,i,j);
      }finally{URL.revokeObjectURL(url);}
    }
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('Bộ nhớ không đủ. Thử xuất PNG nhỏ hơn hoặc dùng SVG.');
    return blob;
  } finally {canvas.width=canvas.height=1;}
}
export function printSheets(root,state,creases,title,format) {
  const {width,height}=state.paper;
  const large=format==='A3';
  root.classList.toggle('a3',large);
  const nx=Math.ceil(width/(large?273:186)),ny=Math.ceil(height/(large?335:212));
  const w=width/nx,h=height/ny;
  const svg=outlineArt(state,false,creases);
  const body=svg.slice(svg.indexOf('>')+1,-6);
  root.classList.add('full-scale');
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const i=y*nx+x+1,section=document.createElement('section');
    const header=document.createElement('strong');
    header.textContent=title+' · '+width+' × '+height+' mm · '+i+'/'+nx*ny;
    section.append(header);
    const unique=body.replaceAll('outline','outline-'+i);
    section.insertAdjacentHTML('beforeend',`<div class="template-art"><svg style="width:${w}mm;height:${h}mm" viewBox="${x*w} ${y*h} ${w} ${h}">${unique}</svg></div>
      <footer><svg style="width:51mm;height:51mm" viewBox="0 0 51 51"><rect x=".5" y=".5" width="50" height="50" stroke="#111" stroke-width=".2" fill="none"/><text x="25.5" y="26" font-size="3" text-anchor="middle">50 × 50 mm</text></svg><span>ORI Studio · 100% · Hàng ${y+1}/${ny} · Cột ${x+1}/${nx}<br>Ghép theo đường viền chấm.</span></footer>`);
    root.append(section);
  }
}
