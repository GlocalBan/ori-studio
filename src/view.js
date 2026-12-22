import {faceContours} from './profiles.js';
import {boolean as poly} from './vendor-kernel.js';
import {transform} from './paint.js';
import {boundaries} from './boundaries.js';
import {facePlane,projection,point3,sub,normal,dot,faceId,pose} from './space.js';
import {pathData,rect,clipHalfPlane,ccw,cross,applyMatrix,inverse,reflection,distance} from './geometry.js';
import {worldPolygon,worldBounds} from './engine.js';
import {networkCreases} from './network.js';
import {foldedRims} from './cut-preview.js';
export const escapeHTML = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICONS={
  bucket:'M3 12 12 3l9 9-9 9z M6 2l8 8 M3 12h18 M20 16q-4 6 0 6t0-6',
  more:'M5 12a1 1 0 1 0-2 0 1 1 0 1 0 2 0 M13 12a1 1 0 1 0-2 0 1 1 0 1 0 2 0 M21 12a1 1 0 1 0-2 0 1 1 0 1 0 2 0',
  flat:'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z M4 10h16M10 10v10',
  panel:'M3 4h18v16H3z M3 10h18M9 4v6M15 4v6M9 10v10M15 10v10M3 15h18',
  list:'M4 5h1 M4 12h1 M4 19h1 M9 5h11 M9 12h11 M9 19h11',
  collapse:'M5 9l7 7 7-7',

  curve:'M3 18C7 2 17 22 21 6M3 18l4-14M17 20l4-14M1 16h4v4H1zM19 4h4v4h-4z',
  pen:'M4 16 16 4l4 4L8 20H4ZM2 22h20',
  polygon:'M12 2 22 9l-4 12H6L2 9Z',
  star:'M12 2l3 7h7l-6 5 2 7-6-4-6 4 2-7-6-5h7Z',
  arc:'M12 12V2A10 10 0 1 1 2 12Z',
  ring:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  print:'M6 8V3h12v5 M6 17H3V8h18v9h-3 M6 14h12v7H6Z M17 11h1',
  plus:'M5 12h14 M12 5v14',
  library:'M3 3v18h4V3Z M10 3v18h3V3Z M15 5l3-1 4 16-3 1Z',
  image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Z M3 17l5-5 4 4 4-6 5 6 M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0 M9 9a3 3 0 1 1 4.5 2.6Q12 12.4 12 14 M12 17h.01',
  workspace:'M3 13V4h9 M21 11v9H10 M3 17v3h3 M18 4h3v3 M8 8h8v8H8Z',
  layers:'M2 7l10-5 10 5-10 5Z M2 12l10 5 10-5 M2 17l10 5 10-5',
  grid:'M3 3h18v18H3Z M9 3v18 M15 3v18 M3 9h18 M3 15h18',
  magnet:'M4 4h5v10a3 3 0 0 0 6 0V4h5v10a8 8 0 0 1-16 0Z M4 9h5 M15 9h5',
  expand:'M14 3h7v7 M21 3l-7 7 M3 14v7h7 M3 21l7-7',
  timeline:'M3 5h18v14H3Z M9 5v14 M15 5v14',
  sliders:'M3 7h10 M17 7h4 M3 17h4 M11 17h10 M17 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  eye:'M2 12Q12-4 22 12 12 28 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  rotate:'M21 10a9 9 0 1 0-3 9 M21 4v6h-6',contrast:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 3v18 M15 4v16 M18 6v12',
  line:'M6 18 18 6 M2 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0',polyline:'M3 18 9 6l6 12 6-11 M7 4h4v4H7Z M13 16h4v4h-4Z',
  fold:'M3 4h18v9l-7 7H3Z M14 20v-7h7 M3 4l2 2m2 2 2 2m2 2 1 1',
  square:'M5 5h14v14H5z',triangle:'M12 4 21 20H3Z',circle:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  ruler:'m4 16 12-12 4 4L8 20Z M9 11l2 2 M12 8l2 2 M6 14l2 2',
  hand:'M8 12V5a2 2 0 0 1 4 0v7 M12 8a2 2 0 0 1 4 0v4 M16 10a2 2 0 0 1 4 0v5c0 5-4 7-8 6-3-1-5-4-7-7-2-3 0-5 2-3l1 1',
  unfold:'M3 6 9 3l6 3 6-3v15l-6 3-6-3-6 3Z M9 3v15 M15 6v15',
  undo:'M9 4 4 9l5 5 M4 9h9c9 0 9 11 0 11h-2',redo:'m15 4 5 5-5 5 M20 9h-9c-9 0-9 11 0 11h2',
  save:'M5 3h12l4 4v14H3V3Z M7 3v6h10V3 M7 21v-8h10v8',
  upload:'M12 16V3 M7 8l5-5 5 5 M4 15v6h16v-6',download:'M12 3v13 M7 11l5 5 5-5 M4 16v5h16v-5',
  fit:'M9 3H3v6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  play:'M8 4.5 19 12 8 19.5Z',pause:'M8 4v16 M16 4v16',prev:'m15 5-8 7 8 7',next:'m9 5 8 7-8 7',first:'M5 4v16 M19 5l-9 7 9 7',last:'M19 4v16 M5 5l9 7-9 7',
  edit:'m4 16 12-12 4 4L8 20H4Z M13 7l4 4',camera:'M3 7h4l2-3h6l2 3h4v14H3Z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  scissors:'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M8.1 7.9 20 20 M8.1 16.1 20 4',
  sheet:'M5 3h14v18H5Z'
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
  const size=Math.max(b.width,b.height,30),pad=size*(folded?.16:.105);
  return {x:b.x-pad-Math.max(0,30-b.width)/2,y:b.y-pad-Math.max(0,30-b.height)/2,
    width:Math.max(b.width,30)+pad*2,height:Math.max(b.height,30)+pad*2};
}
const pathCache=new WeakMap();
// Merge only within one material face. Different faces can overlap after folding.
function surfacePath(pieces,folded) {
  if(pieces.length>1) {
    try {
      const contours=boundaries(pieces.map(piece=>piece.polygon));
      const matrix=pieces[0].matrix;
      return contours.flat().map(ring=>pathData(folded?ring.map(p=>applyMatrix(matrix,p)):ring)).join('');
    } catch {
      // Nearly coincident edges can fail the contour area check. Keep the
      // original partition visible so editing can continue.
    }
  }
  return pieces.map(piece=>pathData(ccw(folded?worldPolygon(piece):piece.polygon))).join('');
}
function paperFaces(state,folded,mesh=false) {
  const key=[folded,mesh].join('/');
  let cache=pathCache.get(state);
  if(!cache)pathCache.set(state,cache=new Map());
  if(cache.has(key))return cache.get(key);
  const groups=[];
  for(const piece of state.pieces) {
    const m=piece.matrix,front=!folded||m[0]*m[3]-m[1]*m[2]>0;
    const id=folded?faceId(piece):'sheet';
    if(mesh||!groups.length||groups.at(-1).id!==id)groups.push({id,front,pieces:[]});
    groups.at(-1).pieces.push(piece);
  }
  const faces=groups.map(g=>{
    let paint='';
    if(state.paint?.length){
      const material=faceContours(g.pieces);
      for(const patch of state.paint){
        if(patch.side!==(g.front?'front':'back'))continue;
        const hit=poly.intersection(patch.regions,material);
        const regions=folded?transform(hit,g.pieces[0].matrix):hit;
        for(const rings of regions)paint+=`<path data-paint="${patch.side}" d="${rings.map(pathData).join('')}" fill-rule="evenodd" fill="${patch.color}" fill-opacity="${patch.opacity}"/>`;
      }
    }
    return {id:g.id,front:g.front,d:surfacePath(g.pieces,folded),paint};
  });
  cache.set(key,faces);
  return faces;
}
function paths(state,folded,mesh=false,drawing=false,hidden,sides=true,showPaint=true) {
  const stroke=mesh?' stroke="#745f50" stroke-width=".22"':drawing?' stroke="#34485e" stroke-width="1.55" stroke-linejoin="round" vector-effect="non-scaling-stroke"':'';
  return paperFaces(state,folded,mesh).filter(g=>!hidden?.has(g.id)).map(({front,d,paint})=>{
    const fill=drawing?(front||!sides?'#fffdf5':'#d0e5fc'):(front?state.paper.front:state.paper.back);
    return `<path d="${d}" fill="${fill}" fill-rule="nonzero"${stroke}/>`+(showPaint?paint:'');
  }).join('');
}

/* Paper material: two soft shadows (contact + ambient) and a fine fibre grain,
   all expressed in millimetres so the texture scales with the sheet. UI only. */
function paperFilter(id) {
  return `<filter id="${id}" x="-12%" y="-12%" width="124%" height="130%" color-interpolation-filters="sRGB">`+
    `<feGaussianBlur in="SourceAlpha" stdDeviation="2.8" result="ambientBlur"/><feOffset in="ambientBlur" dy="2.65" result="ambientOffset"/>`+
    `<feFlood flood-color="#081023" flood-opacity=".27"/><feComposite in2="ambientOffset" operator="in" result="ambient"/>`+
    `<feGaussianBlur in="SourceAlpha" stdDeviation=".3" result="contactBlur"/><feOffset in="contactBlur" dy=".35" result="contactOffset"/>`+
    `<feFlood flood-color="#15101b" flood-opacity=".38"/><feComposite in2="contactOffset" operator="in" result="contact"/>`+
    `<feOffset in="SourceAlpha" dy=".48" result="rimOffset"/><feFlood flood-color="#332028" flood-opacity=".5"/><feComposite in2="rimOffset" operator="in" result="rim"/>`+
    `<feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed="11" result="noise"/>`+
    `<feColorMatrix in="noise" type="matrix" values="0 0 0 0 .13  0 0 0 0 .2  0 0 0 0 .16  .1 0 0 0 -.035" result="grain"/>`+
    `<feComposite in="grain" in2="SourceAlpha" operator="in" result="grainIn"/>`+
    `<feMerge><feMergeNode in="ambient"/><feMergeNode in="contact"/><feMergeNode in="rim"/><feMergeNode in="SourceGraphic"/><feMergeNode in="grainIn"/></feMerge></filter>`;
}

/** Fold creases in flat (unfolded) paper coordinates, for every fold before `cursor`.
 *  Pieces are convex, so each crease clips to one segment per crossed layer.
 *  A layer seen from its back shows the opposite crease type on the front face. */
const creaseCache=new WeakMap();
export function creaseSegments(operations,states,cursor=operations.length) {
  const out=[];
  let cache=creaseCache.get(states);
  if(!cache){cache=new Map();creaseCache.set(states,cache);}
  for(let i=0;i<Math.min(cursor,operations.length);i++) {
    const op=operations[i];
    if(op.type==='unfold'&&!op.disabled&&states[i]?.net)out.push(...networkCreases(states[i].net));
    if(op.type!=='fold'||op.disabled||!states[i]) continue;
    const cached=cache.get(i);
    if(cached&&cached.op===op){out.push(...cached.lines);continue;}
    const start=out.length;
    const basis=facePlane(states[i],op.plane),n=normal(...basis);
    for(const piece of states[i].pieces) {
      if(op.targets&&!op.targets.includes(faceId(piece)))continue;
      if(piece.pose&&piece.polygon.some(v=>Math.abs(dot(n,sub(point3(piece,v),basis[2])))>1e-5))continue;
      let a,b;
      try {const inv=inverse(projection(piece,basis));a=applyMatrix(inv,op.a);b=applyMatrix(inv,op.b);}catch{continue;}
      const segment=clipLineToConvex(piece.polygon,a,b);
      if(!segment||distance(segment[0],segment[1])<.5) continue;
      const m=piece.matrix,flipped=m[0]*m[3]-m[1]*m[2]<0;
      const kind=flipped?(op.kind==='mountain'?'valley':'mountain'):op.kind;
      out.push({a:segment[0],b:segment[1],kind});
    }
    cache.set(i,{op,lines:out.slice(start)});
  }
  if(states[cursor]?.net)out.push(...networkCreases(states[cursor].net));
  return out;
}
function clipLineToConvex(poly,a,b,segment=false) {
  const dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;
  if(len2<1e-12) return null;
  const ts=[];
  for(let i=0;i<poly.length;i++) {
    const p=poly[i],q=poly[(i+1)%poly.length],dp=cross(a,b,p),dq=cross(a,b,q);
    if(Math.abs(dp)<1e-9) ts.push(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len2);
    if((dp<-1e-9&&dq>1e-9)||(dp>1e-9&&dq<-1e-9)) {
      const t=dp/(dp-dq),x=p[0]+t*(q[0]-p[0]),y=p[1]+t*(q[1]-p[1]);
      ts.push(((x-a[0])*dx+(y-a[1])*dy)/len2);
    }
  }
  if(ts.length<2) return null;
  const lo=Math.max(segment?0:-Infinity,Math.min(...ts)),hi=Math.min(segment?1:Infinity,Math.max(...ts));
  if(hi-lo<1e-9) return null;
  return [[a[0]+lo*dx,a[1]+lo*dy],[a[0]+hi*dx,a[1]+hi*dy]];
}
// Project the inset from the original sheet, clipping out holes and discarded paper.
function marginPath(state,margin) {
  const {width,height}=state.paper;
  if(margin<=0||margin*2>=Math.min(width,height))return '';
  const corners=rect(margin,margin,width-margin,height-margin);
  let d='';
  for(const piece of state.pieces)for(let i=0;i<4;i++){
    const segment=clipLineToConvex(piece.polygon,corners[i],corners[(i+1)%4],true);
    if(!segment)continue;
    const [a,b]=segment.map(p=>applyMatrix(piece.matrix,p));
    d+=`M${a}L${b}`;
  }
  return d?`<path d="${d}" fill="none" stroke="#243b54" stroke-width="1" vector-effect="non-scaling-stroke" stroke-dasharray="5 4" opacity=".42"/>`:'';
}
function creaseMarkup(creases,clipId,width) {
  if(!creases.length) return '';
  const w=Math.max(.4,width*.0033);
  const lines=creases.map(({a,b,kind})=>{
    const dash=kind==='mountain'?`${w*9} ${w*2.6} ${w*1.6} ${w*2.6}`:`${w*6.5} ${w*3.2}`;
    return `<path d="M${a}L${b}" stroke="${kind==='mountain'?'#7a3b2a':'#1f3a2e'}" stroke-opacity="${kind==='mountain'?.76:.72}" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linecap="round"/>`;
  }).join('');
  return `<g clip-path="url(#${clipId})" pointer-events="none">${lines}</g>`;
}

let uid=0;
export function renderSVG(svg,state,options={}) {
  const {folded=true,grid=false,gridSize=10,margin=0,mesh=false,box=fitBox(state,folded),overlay='',paperGuide=false,creases=[],drawing=false,texture=true}=options;
  const id=svg.artId||= 'g'+(++uid),w=state.paper.width,h=state.paper.height;
  const space=svg.clientWidth+'x'+svg.clientHeight;
  const {hidden,spread,sides,showPaint=true}=options;
  const key=[hidden?[...hidden].join():'',spread,sides,showPaint,folded,mesh,drawing,texture,margin,paperGuide,creases.length,state.paper.front,state.paper.back].join('/');
  const same=svg.lastSheet===state&&svg.lastKey===key&&svg.querySelector?.('[data-guides]');
  const cameraKey=[box.x,box.y,box.width,box.height,grid,gridSize,space].join('/');
  if(same&&cameraKey===svg.cameraKey){renderOverlay(svg,overlay);return;}
  svg.cameraKey=cameraKey;
  svg.lastSheet=state;svg.lastKey=key;
  svg.setAttribute('viewBox',`${box.x} ${box.y} ${box.width} ${box.height}`);
  let defs=drawing?`<filter id="${id}-paper" x="-15%" y="-15%" width="130%" height="135%">
    <feDropShadow dx="0" dy="1.7" stdDeviation="1.8" flood-color="#152d43" flood-opacity=".22"/>
  </filter>`:texture?paperFilter(id+'-paper'):'',guides='',rulers='';
  const scale=box.height/Math.max(1,svg.clientHeight);
  const pixel=Math.max(scale,box.width/Math.max(1,svg.clientWidth));
  if(grid) {
    // Pad the dot field to cover the full viewport, including wide monitors.
    const width=svg.clientWidth*pixel,height=svg.clientHeight*pixel;
    const left=box.x+(box.width-width)/2,top=box.y+(box.height-height)/2;
    const step=gridSize*Math.max(1,Math.ceil(pixel*12/gridSize));
    const divisions=Math.ceil(46*pixel/step);
    guides+=`<pattern id="${id}-grid" width="${step}" height="${step}" x="${-step/2}" y="${-step/2}" patternUnits="userSpaceOnUse"><circle cx="${step/2}" cy="${step/2}" r="${(drawing?1.02:.94)*pixel}" fill="${drawing?'#637e98':'#a8b8c7'}" fill-opacity="${drawing?.54:1}"/></pattern>`;
    guides+=`<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="url(#${id}-grid)"/>`;
    if(step/pixel>38){
      guides+=`<pattern id="${id}-lines" patternUnits="userSpaceOnUse" width="${step}" height="${step}"><path d="M0 ${step}V0H${step}" stroke="#597fa4" stroke-opacity=".32" stroke-width="${pixel*1.6}" fill="none"/><path d="M${step/2} 0v${step} M0 ${step/2}h${step}" stroke="#597fa4" stroke-opacity=".14" stroke-width="${pixel}"/></pattern><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="url(#${id}-lines)"/>`;
    }
    const edge=23*pixel;
    function ruler(horizontal) {
      const start=horizontal?left:top,extent=horizontal?width:height;
      let marks='',ticks='';
      for(let i=Math.ceil((start+edge)/step);i*step<start+extent;i++) {
        const p=i*step,major=i%divisions===0,len=(major?6:3)*pixel;
        ticks+=horizontal?`M${p} ${top+edge}v${-len}`:`M${left+edge} ${p}h${-len}`;
        if(!major||p<start+edge+10*pixel||p>start+extent-12*pixel)continue;
        const [x,y]=horizontal?[p,top+13*pixel]:[left+13*pixel,p];
        const rotation=horizontal?'':` transform="rotate(-90 ${x} ${y})"`;
        marks+=`<text x="${x}" y="${y}"${rotation}>${p}</text>`;
      }
      return `<path stroke="#91a5b7" stroke-width="${pixel}" d="${ticks}"/>`+marks;
    }
    rulers+=`<path fill="#edf2f8" d="M${left} ${top}h${width}v${edge}H${left+edge}V${top+height}H${left}Z"/>`;
    rulers+=`<g fill="#304760" font-size="${12*pixel}" font-weight="600" text-anchor="middle">${ruler(true)}${ruler(false)}</g>`;
  }
  // The unfolded sheet border only has meaning on the original working plane.
  const flat=paperGuide&&!state.pieces.some(p=>p.face||p.pose);
  if(flat&&!drawing) guides+=`<path d="${pathData(rect(0,0,w,h))}" fill="none" stroke="#8096aa" stroke-width="${pixel}" stroke-dasharray="${4*pixel} ${4*pixel}"/>`;
  if(same) {
    same.innerHTML=guides;
    svg.querySelector('[data-rulers]').innerHTML=rulers;
    renderOverlay(svg,overlay);
    return;
  }
  const inner=spread?'':marginPath(state,margin);
  const paper=spread?'':paths(state,folded,mesh,drawing,hidden,sides,showPaint);
  let creaseLayer='';
  // Use one continuous light gradient across the entire sheet to avoid
  // seams along the convex decomposition of cuts.
  let finish='';
  if(texture&&!drawing) {
    defs+=`<linearGradient id="${id}-light" x1="0" y1="0" x2=".72" y2="1"><stop stop-color="#fff5d6" stop-opacity=".24"/><stop offset=".52" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#581827" stop-opacity=".135"/></linearGradient>`;
    // Painting the same paths directly avoids a giant SVG clip path for perforated sheets.
    finish=paper.replace(/fill="#[0-9a-f]+"/gi,`fill="url(#${id}-light)"`);
  }
  if(creases.length&&!folded) {
    defs+=`<mask id="${id}-mask" mask-type="alpha">${paper}</mask>`;
    creaseLayer=creaseMarkup(creases,id+'-mask',Math.max(w,h)).replace('clip-path=', 'mask=');
    if(texture&&creases.length<120) {
      const depth=Math.min(w,h)*.16;
      defs+=`<linearGradient id="${id}-ridge" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#60240d" stop-opacity="0"/>
        <stop offset=".49" stop-color="#60240d" stop-opacity=".14"/>
        <stop offset=".5" stop-color="#fff4de" stop-opacity=".28"/>
        <stop offset="1" stop-color="#fff4de" stop-opacity="0"/>
      </linearGradient>`;
      const ridges=creases.map(({a,b,kind})=>{
        const angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
        const sign=kind==='mountain'?1:-1;
        return `<rect x="0" y="${-depth}" width="${distance(a,b)}" height="${depth*2}" fill="url(#${id}-ridge)" transform="translate(${a}) rotate(${angle}) scale(1 ${sign})"/>`;
      });
      finish+=`<g mask="url(#${id}-mask)">${ridges.join('')}</g>`;
    }
  }
  const gridLayer=`<g data-guides pointer-events="none">${guides}</g>`;
  const sheet=`<g${texture||drawing?` filter="url(#${id}-paper)"`:''}>${paper}${finish}</g>`;
  svg.innerHTML=(defs?`<defs>${defs}</defs>`:'')+(drawing?sheet+gridLayer:gridLayer+sheet)+creaseLayer+inner+
    `<g data-overlay>${overlay}</g><g data-rulers pointer-events="none">${rulers}</g>`;
}
/** Redraw only the interactive overlay layer (snap ring, drafts) without re-rendering paper. */
export function renderOverlay(svg,overlay) {
  const layer=svg.querySelector('[data-overlay]');
  if(layer) layer.innerHTML=overlay;
}
// Orthographic projection of a flap rotating around its crease. The
// reflected endpoint gives twice the displacement along the crease normal.
export function flapTransform(a,b,progress) {
  const reflected=reflection(a,b);
  const amount=(1-Math.cos(Math.PI*progress))/2;
  return reflected.map((value,i)=>{
    const identity=i===0||i===3?1:0;
    return identity+(value-identity)*amount;
  });
}

export function playFold(svg,before,after,op,reverse=false) {
  const still=[],moving=[];
  for(const piece of before.pieces) {
    const world=worldPolygon(piece);
    const flipped=piece.matrix[0]*piece.matrix[3]-piece.matrix[1]*piece.matrix[2]<0;
    const top=flipped?before.paper.back:before.paper.front;
    const bottom=flipped?before.paper.front:before.paper.back;
    const face=(shape,fill,isBack=flipped)=>{
      let out=`<path d="${pathData(shape)}" fill="${fill}" stroke="${fill}" stroke-width=".05"/>`;
      for(const patch of before.paint||[]){
        if(patch.side!==(isBack?'back':'front'))continue;
        const hit=poly.intersection(transform(patch.regions,piece.matrix),[shape]);
        for(const rings of hit)out+=`<path d="${rings.map(pathData).join('')}" fill-rule="evenodd" fill="${patch.color}" fill-opacity="${patch.opacity}"/>`;
      }
      return out;
    };
    const fixed=clipHalfPlane(world,op.a,op.b,-op.side);
    const flap=clipHalfPlane(world,op.a,op.b,op.side);
    if(fixed.length) still.push(face(fixed,top));
    if(flap.length) moving.push([face(flap,top),face(flap,bottom,!flipped)]);
  }
  const layer=`<g data-flap><g>${moving.map(pair=>pair[0]).join('')}</g><g>${moving.reverse().map(pair=>pair[1]).join('')}</g></g>`;
  const stationary=still.join('');
  svg.innerHTML=op.kind==='mountain'?layer+stationary:stationary+layer;
  const flap=svg.querySelector('[data-flap]');
  const start=performance.now(),from=fitBox(before),to=fitBox(after);
  let frame;
  function draw(now) {
    const t=Math.min(1,Math.max(0,(now-start)/650));
    const smooth=t*t*(3-2*t);
    const u=reverse?1-smooth:smooth;
    const view=['x','y','width','height'].map(k=>from[k]+(to[k]-from[k])*u);
    svg.setAttribute('viewBox',view.join(' '));
    flap.setAttribute('transform',`matrix(${flapTransform(op.a,op.b,u).join(' ')})`);
    flap.children[0].style.display=u<.5?'':'none';
    flap.children[1].style.display=u<.5?'none':'';
    flap.style.filter=`brightness(${1-.23*Math.sin(u*Math.PI)})`;
    if(t<1) frame=requestAnimationFrame(draw);
    else svg.replaceChildren();
  }
  draw(start);
  return ()=>{
    cancelAnimationFrame(frame);
    svg.replaceChildren();
  };
}

export function stepDiagram(before,op) {
  const box=fitBox(before);
  const scale=Math.max(box.width,box.height)/240;
  const overlay=operationOverlay(op,before,{scale});
  return `<svg viewBox="${box.x} ${box.y} ${box.width} ${box.height}" aria-hidden="true">${paths(before,true)}${overlay}</svg>`;
}
export const projectNetworkPoint=([x,y,z])=>[x*.91-y*.41,x*.24+y*.53-z*.81];
export function networkProjection(state){
  const {xyz,uv,tris}=state.net;
  const screen=xyz.map(projectNetworkPoint);
  const pieces=tris.map((t,index)=>{
    const [a,b,c]=t.map(i=>uv[i]),[p,q,r]=t.map(i=>screen[i]);
    const basis=inverse([...sub(b,a),...sub(c,a),...a]);
    const map=([x,y])=>[p[0]+x*(q[0]-p[0])+y*(r[0]-p[0]),p[1]+x*(q[1]-p[1])+y*(r[1]-p[1])];
    const o=map(applyMatrix(basis,[0,0]));
    const matrix=[...sub(map(applyMatrix(basis,[1,0])),o),...sub(map(applyMatrix(basis,[0,1])),o),...o];
    const depth=t.reduce((sum,i)=>sum+dot(xyz[i],[.33,.74,.59]),0);
    return {face:'tri'+index,matrix,polygon:[a,b,c],depth};
  }).sort((a,b)=>a.depth-b.depth);
  return {...state,pieces};
}
export function thumbnail(state,folded=true) {
  if(folded&&state.net){
    const view=networkProjection(state),box=fitBox(view);
    const art=view.pieces.map(p=>{
      const [a,b,c]=p.polygon.map(v=>applyMatrix(p.matrix,v));
      const color=cross(a,b,c)>0?state.paper.front:state.paper.back;
      return '<path d="'+pathData([a,b,c])+'" fill="'+color+'" stroke="#354859" stroke-opacity=".25" stroke-width=".5"/>';
    }).join('');
    return '<svg viewBox="'+[box.x,box.y,box.width,box.height].join(' ')+'" aria-hidden="true">'+art+'</svg>';
  }
  if(folded&&state.pieces.some(p=>p.pose)) {
    const screen=([x,y,z])=>[x*.91-y*.41,x*.24+y*.53-z*.81];
    state={...state,pieces:state.pieces.map(piece=>{
      const [u,v,o]=pose(piece);
      return {...piece,matrix:[...screen(u),...screen(v),...screen(o)]};
    })};
  }
  const b=fitBox(state,folded);
  return `<svg viewBox="${b.x} ${b.y} ${b.width} ${b.height}" aria-hidden="true">${paths(state,folded)}</svg>`;
}
/** Snap target ring; `scale` is millimetres per screen pixel so the ring stays a constant size. */
export function snapIndicator(snap,scale=1) {
  if(!snap) return '';
  const [x,y]=snap.point,r=6*scale,s=3*scale,w=1.3*scale;
  const color=snap.kind==='vertex'?'#a9533a':snap.kind==='grid'?'#6b7f70':'#33573f';
  const mark=snap.kind==='vertex'
    ? `<rect x="${x-s}" y="${y-s}" width="${s*2}" height="${s*2}" fill="none" stroke="${color}" stroke-width="${w}" transform="rotate(45 ${x} ${y})"/>`
    : `<path d="M${x-s},${y}h${s*2}M${x},${y-s}v${s*2}" stroke="${color}" stroke-width="${w}"/>`;
  return `<g pointer-events="none"><circle cx="${x}" cy="${y}" r="${r}" fill="#fffefa" fill-opacity=".55" stroke="${color}" stroke-width="${w}"/>${mark}</g>`;
}
/** Readable dimension label with a soft background; constant on-screen size. */
export function dimensionBadge(x,y,text,scale=1) {
  const font=12*scale,padX=6*scale,height=font*1.7,width=String(text).length*font*.58+padX*2;
  return `<g pointer-events="none"><rect x="${x-width/2}" y="${y-height/2}" width="${width}" height="${height}" rx="${height/2}" fill="#22362f" fill-opacity=".88"/>`+
    `<text x="${x}" y="${y+font*.36}" text-anchor="middle" fill="#ffffff" font-size="${font}" font-weight="600" font-family="Inter,Segoe UI,sans-serif">${escapeHTML(text)}</text></g>`;
}
// Constant screen-space contrast is independent of the physical blade width.
export function inkOverlay(lines,width,pixel,active=false) {
  const points=lines[0];
  if(!points?.length)return '';
  const path=lines.map(line=>'M'+line.map(([x,y])=>x.toFixed(4)+','+y.toFixed(4)).join('L')).join('');
  const ink=Math.max(2.6*pixel,width);
  const marker=([x,y],r,color)=>`<circle cx="${x}" cy="${y}" r="${r*pixel}" stroke="#fff" stroke-width="${2*pixel}" fill="${color}"/>`;
  return `<g data-ink pointer-events="none" fill="none" stroke-linejoin="round" stroke-linecap="round">
    <path d="${path}" stroke="#fff" stroke-width="${ink+3.2*pixel}" stroke-opacity=".96"/>
    <path d="${path}" stroke="#b50946" stroke-width="${ink}"/>
    ${marker(points[0],4.5,'#142c4b')}${marker(points.at(-1),active?4:5,'#b50946')}</g>`;
}
export function operationOverlay(op,state,{draft=false,scale=.5,showCuts=true}={}) {
  if(!op||op.disabled) return '';
  if(op.type==='crease'||op.type==='foldGroup'){
    const list=op.lines||state.net?.lines.filter(l=>op.changes.some(c=>c.id===l.id))||[];
    return list.map(l=>'<path d="M'+l.a+'L'+l.b+'" stroke="'+(l.angle<0?'#8531bf':'#165dcc')+'" stroke-width="'+2*scale+'" stroke-dasharray="5 3"/>').join('');
  }
  if(op.type==='surfaceCut')return operationOverlay({...op,type:'profile'},state,{scale});
  if(['paint','repair'].includes(op.type))return op.regions.map(rings=>`<path d="${rings.map(pathData).join('')}" fill-rule="evenodd" fill="${op.color||'#00a384'}" fill-opacity=".45" stroke="#006d61" stroke-width="${1.6*scale}"/>`).join('');
  if(op.type==='profile')return op.regions.map(rings=>`<path d="${rings.map(pathData).join('')}" fill-rule="evenodd" fill="#c92353" fill-opacity=".2" stroke="#911b40" stroke-width="${1.5*scale}" stroke-dasharray="${5*scale} ${3*scale}"/>`).join('');
  if(op.type==='slit') return `<polyline points="${op.points.join(' ')}" fill="none" stroke="white" stroke-width="${Math.max(op.width??.6,2.6*scale)+3*scale}" stroke-linecap="square" stroke-linejoin="round"/>`+
    `<polyline points="${op.points.join(' ')}" fill="none" stroke="#991e40" stroke-width="${Math.max(op.width??.6,2.6*scale)}" stroke-linecap="square" stroke-linejoin="round"/>`+
    op.points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${4.5*scale}" fill="white" stroke="#991e40" stroke-width="${1.7*scale}"/>`).join('');
  if(op.type==='region'&&op.keep==='inside') {
    const {x,y,width,height}=worldBounds(state);
    return `<path d="${pathData(rect(x,y,x+width,y+height))}${pathData(op.polygon)}" fill-rule="evenodd" fill="#cf624c" fill-opacity=".24"/><path d="${pathData(op.polygon)}" fill="none" stroke="#ad5141" stroke-width=".9" stroke-dasharray="2 1"/>`;
  }
  if(op.type==='cut'||op.type==='region') return `<path d="${pathData(op.polygon)}" fill="#c92353" fill-opacity="${draft?.2:.26}" stroke="#911b40" stroke-width="${1.8*scale}" stroke-dasharray="${6*scale} ${3*scale}"/>`;
  if(op.type==='fold') {
    const [a,b]=[op.a,op.b],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(len<.01) return '';
    let out='';
    if(op.side) {
      const r=op.angle===undefined?reflection(a,b):flapTransform(a,b,Math.abs(op.angle)/180);
      // Clip merged face contours once. Outlining each triangle of a cut
      // would put the internal mesh across the entire landing preview.
      const {x,y,width,height}=worldBounds(state),pad=4*scale;
      const clip=clipHalfPlane(rect(x-pad,y-pad,x+width+pad,y+height+pad),a,b,op.side);
      if(clip.length) {
        const id='flap-'+(++uid);
        const faces=paperFaces(state,true).map(({d})=>`<path d="${d}"/>`).join('');
        out+=`<defs><clipPath id="${id}-clip"><path d="${pathData(clip)}"/></clipPath>`+
          `<g id="${id}" clip-path="url(#${id}-clip)">${faces}</g></defs>`+
          `<use href="#${id}" transform="matrix(${r.join(' ')})" fill="#447fd8" fill-opacity=".16" stroke="#2258ab" stroke-width="${1.65*scale}" stroke-linejoin="round" stroke-dasharray="${5*scale} ${3*scale}"/>`+
          `<use href="#${id}" opacity=".32" fill="#009581"/>`;
        if(showCuts){
          const rims=foldedRims(state,state);
          if(rims)out+=`<g transform="matrix(${r.join(' ')})" clip-path="url(#${id}-clip)">${rims}</g>`;
        }
      }
    }
    const extra=Math.max(1000,4000*scale);
    const x=a[0]-dx/len*extra,y=a[1]-dy/len*extra,X=b[0]+dx/len*extra,Y=b[1]+dy/len*extra;
    const axis=`M${x},${y}L${X},${Y}`;
    const dash=(op.kind==='mountain'?[10,3,2,3]:[7,4]).map(n=>n*scale).join(' ');
    out+=`<path d="${axis}" stroke="white" stroke-opacity=".86" stroke-width="${4*scale}"/>`+
      `<path d="${axis}" stroke="#005c56" stroke-width="${2.2*scale}" stroke-dasharray="${dash}"/>`;
    for(const p of [a,b]) out+=`<circle cx="${p[0]}" cy="${p[1]}" r="${4.6*scale}" fill="#fff" stroke="#005c56" stroke-width="${2*scale}"/>`;
    if(op.side) {
      const ux=dx/len,uy=dy/len,nx=-uy*op.side,ny=ux*op.side,cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2;
      const reach=Math.min(42*scale,Math.max(24*scale,len*.12));
      const start=[cx+nx*reach,cy+ny*reach],end=[cx-nx*reach,cy-ny*reach],ctrl=[cx+ux*reach*1.1,cy+uy*reach*1.1];
      // Tangent at the end of the quadratic curve gives the arrowhead direction.
      let tx=end[0]-ctrl[0],ty=end[1]-ctrl[1];const tl=Math.hypot(tx,ty)||1;tx/=tl;ty/=tl;
      const head=9*scale,hx=-ty,hy=tx;
      const left=[end[0]-tx*head+hx*head*.6,end[1]-ty*head+hy*head*.6],right=[end[0]-tx*head-hx*head*.6,end[1]-ty*head-hy*head*.6];
      const arrow=`M${start}Q${ctrl} ${end}M${left}L${end}L${right}`;
      out+=`<g fill="none" stroke-linecap="round" stroke-linejoin="round">`+
        `<path d="${arrow}" stroke="white" stroke-width="${5.5*scale}"/>`+
        `<path d="${arrow}" stroke="#004f4e" stroke-width="${2.6*scale}"/></g>`;
    }
    return out;
  }
  return '';
}
export function exportSVG(state,folded=false,creases=[]) {
  const b=folded?fitBox(state,true):{x:0,y:0,width:state.paper.width,height:state.paper.height};
  const paper=paths(state,folded);
  const lines=!folded&&creases.length
    ? `<defs><clipPath id="sheet">${paper}</clipPath></defs>`+creaseMarkup(creases,'sheet',Math.max(b.width,b.height))
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${b.width}mm" height="${b.height}mm" viewBox="${b.x} ${b.y} ${b.width} ${b.height}">${paper}${lines}</svg>`;
}
