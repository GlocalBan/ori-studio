import {applyMatrix,pathData} from './geometry.js';
import {faceId} from './space.js';
import {boundaries} from './boundaries.js';

// Only the ink has a minimum screen width. Never widen the material mask.
export function cutMarkup(name,paths,scale=1,outline=false){
  if(!paths.length)return '';
  const pattern='cut-hatch-'+name,tile=8*scale;
  const defs=outline?'':`<defs><pattern id="${pattern}" patternUnits="userSpaceOnUse" width="${tile}" height="${tile}" patternTransform="rotate(40)"><rect width="${tile}" height="${tile}" fill="#ff315e" fill-opacity=".27"/><path d="M${tile/2} 0V${tile}" stroke="#be1245" stroke-opacity=".85" stroke-width="${2*scale}"/></pattern></defs>`;
  const fill=outline?'none':'url(#'+pattern+')';
  const all=paths.map(p=>p.d).join('');
  const lines=paths.map(({id,d})=>`<path data-waste="${id}" d="${d}" fill="${fill}" fill-rule="evenodd" stroke="#ba073e" stroke-width="${outline?1.85:2.35}" vector-effect="non-scaling-stroke"/>`).join('');
  return `<g data-cut-preview="${name}" pointer-events="none" stroke-linejoin="round" stroke-linecap="round">${defs}<path d="${all}" fill="none" stroke="#fff" stroke-width="${outline?4:5.5}" stroke-opacity=".95" vector-effect="non-scaling-stroke"/>${lines}</g>`;
}

export function cutPaths(loss,pieces,folded){
  const matrices=folded?new Map(pieces.map(p=>[faceId(p),p.matrix])):null;
  return loss.flatMap(({id,rings})=>{
    const m=matrices?.get(id);
    if(folded&&!m)return [];
    return [{id,d:rings.map(r=>pathData(m?r.map(p=>applyMatrix(m,p)):r)).join('')}];
  });
}

export function projectedTraces(traces,project){
  return traces.map(({id,world})=>({id,d:world.map(r=>pathData(r.map(project))).join('')}));
}

export function paintMarkup(paths,{color,opacity}){
  return paths.map(({d})=>`<path data-fill d="${d}" fill="${color}" fill-rule="evenodd" fill-opacity="${opacity}" stroke="${color}" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/>`).join('');
}

export function isCutEdge(a,b,paper){
  return ![paper.width,paper.height].some((size,i)=>[0,size].some(x=>Math.abs(a[i]-x)<1e-6&&Math.abs(b[i]-x)<1e-6));
}
const rimCache=new WeakMap();
// Work on the unfolded partition so creases and triangulation seams cancel.
// Retain split points because adjoining segments may rotate independently.
export function cutEdges({pieces,paper}){
  if(rimCache.has(pieces))return rimCache.get(pieces);
  const edges=[];
  try{
    boundaries(pieces.map(p=>p.polygon),true,(a,b,i)=>{
      if(pieces[i]&&isCutEdge(a,b,paper))edges.push({id:faceId(pieces[i]),a,b});
    });
  }catch{return [];}
  rimCache.set(pieces,edges);
  return edges;
}
export function rimMarkup(d){
  if(!d)return '';
  return `<g data-cut-rim fill="none" pointer-events="none" stroke-linecap="round"><path d="${d}" stroke="white" stroke-opacity=".88" stroke-width="4" vector-effect="non-scaling-stroke"/><path d="${d}" stroke="#b54409" stroke-width="1.9" vector-effect="non-scaling-stroke"/></g>`;
}
export function foldedRims(source,view){
  const matrices=new Map(view.pieces.map(p=>[faceId(p),p.matrix]));
  let d='';
  for(const {id,a,b} of cutEdges(source)){
    const m=matrices.get(id);
    if(m)d+='M'+applyMatrix(m,a)+'L'+applyMatrix(m,b);
  }
  return rimMarkup(d);
}
