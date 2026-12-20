import {pathData,rect,clipHalfPlane,ccw} from './geometry.js';
import {worldPolygon,worldBounds} from './engine.js';
export const escapeHTML = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICONS={
  line:'M4 20 20 4 M3 17v4h4 M17 3h4v4',polyline:'M3 17 9 6l6 12 6-11',
  fold:'M3 5h18v14H3z M3 5l9 14L21 5 M12 5v14',
  square:'M5 5h14v14H5z',triangle:'M12 4 21 20H3Z',circle:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  ruler:'m4 16 12-12 4 4L8 20Z M9 11l2 2 M12 8l2 2 M6 14l2 2',
  hand:'M8 12V5a2 2 0 0 1 4 0v7 M12 8a2 2 0 0 1 4 0v4 M16 10a2 2 0 0 1 4 0v5c0 5-4 7-8 6-3-1-5-4-7-7-2-3 0-5 2-3l1 1',
  unfold:'M3 6 9 3l6 3 6-3v15l-6 3-6-3-6 3Z M9 3v15 M15 6v15',
  undo:'M9 4 4 9l5 5 M4 9h9c9 0 9 11 0 11h-2',redo:'m15 4 5 5-5 5 M20 9h-9c-9 0-9 11 0 11h2',
  save:'M5 3h12l4 4v14H3V3Z M7 3v6h10V3 M7 21v-8h10v8',
  upload:'M12 16V3 M7 8l5-5 5 5 M4 15v6h16v-6',download:'M12 3v13 M7 11l5 5 5-5 M4 16v5h16v-5',
  fit:'M9 3H3v6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  play:'m8 4 12 8-12 8Z',pause:'M8 4v16 M16 4v16',prev:'m15 5-8 7 8 7',next:'m9 5 8 7-8 7',first:'M5 4v16 M19 5l-9 7 9 7',last:'M19 4v16 M5 5l9 7-9 7',
  edit:'m4 16 12-12 4 4L8 20H4Z M13 7l4 4',camera:'M3 7h4l2-3h6l2 3h4v14H3Z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0'
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]||ICONS.fold}"/></svg>`;
export function hydrateIcons(root=document) {
  root.querySelectorAll('[data-icon]').forEach(el=>{
    const name=el.dataset.icon;
    if(!el.querySelector('svg')) el.insertAdjacentHTML('afterbegin',icon(name));
  });
}
export function fitBox(state,folded=true) {
  const b=folded?worldBounds(state):{x:0,y:0,width:state.paper.width,height:state.paper.height};
  const size=Math.max(b.width,b.height,30),pad=size*.18;
  return {x:b.x-pad,y:b.y-pad,width:Math.max(b.width,30)+pad*2,height:Math.max(b.height,30)+pad*2};
}
function paths(state,folded,mesh=false) {
  const groups=[];
  for(const piece of state.pieces) {
    const poly=folded?worldPolygon(piece):piece.polygon;
    const m=piece.matrix,front=!folded||m[0]*m[3]-m[1]*m[2]>0;
    const fill=front?state.paper.front:state.paper.back;
    const d=pathData(ccw(poly));
    if(mesh){groups.push({fill,d});continue;}
    // Adjacent same-color pieces share one path to avoid antialias seams.
    if(groups.length&&groups.at(-1).fill===fill)groups.at(-1).d+=d;
    else groups.push({fill,d});
  }
  return groups.map(g=>`<path d="${g.d}" fill="${g.fill}" fill-rule="nonzero"${mesh?' stroke="#745f50" stroke-width=".22"':''}/>`).join('');
}

let uid=0;
export function renderSVG(svg,state,options={}) {
  const {folded=true,grid=false,gridSize=10,margin=0,mesh=false,box=fitBox(state,folded),overlay='',paperGuide=false}=options;
  const id='g'+(++uid),w=state.paper.width,h=state.paper.height;
  const view=`${box.x} ${box.y} ${box.width} ${box.height}`;
  svg.setAttribute('viewBox',view);
  let guides='';
  if(grid) {
    const tick=Math.max(10,gridSize*2);
    const dot=Math.min(.43,gridSize*.13);
    guides=`<defs><pattern id="${id}" width="${gridSize}" height="${gridSize}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="${dot}" fill="#b6c1b1"/></pattern></defs><rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="url(#${id})"/>`;
    for(let x=0;x<=w;x+=tick) guides+=`<path d="M${x},-6v-3" stroke="#a6b09f" stroke-width=".4"/><text x="${x}" y="-12" fill="#8b9781" text-anchor="middle" font-size="3.4">${x}</text>`;
    for(let y=0;y<=h;y+=tick) guides+=`<path d="M-6,${y}h-3" stroke="#a6b09f" stroke-width=".4"/><text x="-12" y="${y+1.3}" fill="#8b9781" text-anchor="end" font-size="3.4">${y}</text>`;
  }
  if(paperGuide) guides+=`<path d="${pathData(rect(0,0,w,h))}" fill="none" stroke="#b9c6af" stroke-width=".45" stroke-dasharray="2 2"/>`;
  const inner=margin>0&&margin*2<Math.min(w,h)?`<path d="${pathData(rect(margin,margin,w-margin,h-margin))}" fill="none" stroke="#6e8566" stroke-width=".35" stroke-dasharray="2 2" opacity=".5"/>`:'';
  svg.innerHTML=guides+`<g style="filter:drop-shadow(0px 2px 2.5px #23392719)">${paths(state,folded,mesh)}</g>`+inner+overlay;
}
export function thumbnail(state,folded=true) {
  const b=fitBox(state,folded);
  return `<svg viewBox="${b.x} ${b.y} ${b.width} ${b.height}" aria-hidden="true">${paths(state,folded)}</svg>`;
}
export function operationOverlay(op,state,{draft=false}={}) {
  if(!op) return '';
  if(op.type==='slit') return `<polyline points="${op.points.join(' ')}" fill="none" stroke="#ad5141" stroke-width="${op.width??.6}" stroke-linecap="square" stroke-linejoin="round"/>`+
    op.points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.5" fill="#ad5141"/>`).join('');
  if(op.type==='region'&&op.keep==='inside') {
    const {x,y,width,height}=worldBounds(state);
    return `<path d="${pathData(rect(x,y,x+width,y+height))}${pathData(op.polygon)}" fill-rule="evenodd" fill="#cf624c" fill-opacity=".26"/><path d="${pathData(op.polygon)}" fill="none" stroke="#ad5141" stroke-width=".9" stroke-dasharray="2 1"/>`;
  }
  if(op.type==='cut'||op.type==='region') return `<path d="${pathData(op.polygon)}" fill="#cf624c" fill-opacity=".26" stroke="#ad5141" stroke-width=".9" stroke-dasharray="2 1"/>`;
  if(op.type==='fold') {
    const [a,b]=[op.a,op.b],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(len<.01) return '';
    let out='';
    if(op.side) for(const piece of state.pieces) {
      const moving=clipHalfPlane(worldPolygon(piece),a,b,op.side);
      if(moving.length) out+=`<path d="${pathData(moving)}" fill="#589477" fill-opacity=".26"/>`;
    }
    const x=a[0]-dx/len*1000,y=a[1]-dy/len*1000,X=b[0]+dx/len*1000,Y=b[1]+dy/len*1000;
    out+=`<path d="M${x},${y}L${X},${Y}" stroke="#436f51" stroke-width=".8" stroke-dasharray="${op.kind==='mountain'?'4 1 1 1':'3 2'}"/>`;
    for(const p of [a,b]) out+=`<circle cx="${p[0]}" cy="${p[1]}" r="1.7" fill="#fffefa" stroke="#436f51" stroke-width=".8"/>`;
    if(op.side) {
      const nx=-dy/len*op.side,ny=dx/len*op.side,cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2;
      const end=[cx-nx*12,cy-ny*12],start=[cx+nx*12,cy+ny*12];
      out+=`<path d="M${start}L${end}M${end[0]+nx*5-dx/len*3},${end[1]+ny*5-dy/len*3}L${end}L${end[0]+nx*5+dx/len*3},${end[1]+ny*5+dy/len*3}" fill="none" stroke="#436f51" stroke-width="1.1"/>`;
    }
    return out;
  }
  return '';
}
export function exportSVG(state,folded=false) {
  const b=folded?fitBox(state,true):{x:0,y:0,width:state.paper.width,height:state.paper.height};
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${b.width}mm" height="${b.height}mm" viewBox="${b.x} ${b.y} ${b.width} ${b.height}">${paths(state,folded)}</svg>`;
}
