import {area,applyMatrix,cross,distance,pathData} from './geometry.js';
import {unionRegions,faceContours} from './profiles.js';

const $=id=>document.getElementById(id),cache=new WeakMap();
const perimeter=ring=>ring.reduce((n,p,i)=>n+distance(p,ring[(i+1)%ring.length]),0);
function borders(state) {
  if(cache.has(state))return cache.get(state);
  const edges=[];
  const rings=unionRegions(state.pieces.map(p=>[[p.polygon.map(v=>applyMatrix(p.matrix,v).map(x=>+x.toFixed(6)))]]));
  for(const poly of rings)for(const ring of poly)for(let i=1;i<ring.length;i++)edges.push([ring[i-1],ring[i]]);
  cache.set(state,edges);
  return edges;
}
function projection(p,[a,b]) {
  const dx=b[0]-a[0],dy=b[1]-a[1],f=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy);
  if(f<0||f>1||!Number.isFinite(f))return null;
  return [a[0]+f*dx,a[1]+f*dy];
}
export function intersection([a,b],[c,d]) {
  const u=cross(a,b,c),v=cross(a,b,d);
  if(u*v>0||Math.abs(u-v)<1e-8||cross(c,d,a)*cross(c,d,b)>0)return null;
  return c.map((x,i)=>x+(d[i]-x)*u/(u-v));
}
export function guides(redraw) {
  let lines=[],points=[],sheet,lastGuideSet;
  function refresh() {
    const list=$('guide-list');list.replaceChildren();
    for(const line of lines) {
      const button=document.createElement('button');button.textContent=line.label+' ×';
      button.title='Xóa đường dẫn';
      button.onclick=()=>{lines=lines.filter(l=>l!==line);refresh();};
      list.append(button);
    }
    redraw();
  }
  $('guide-add').onclick=()=>{
    const x=$('guide-x').valueAsNumber,y=$('guide-y').valueAsNumber,angle=$('guide-angle').valueAsNumber;
    if(!Number.isFinite(x+y+angle)||lines.length>=20)return;
    const t=angle*Math.PI/180,ends=[-20000,20000].map(d=>[x+Math.cos(t)*d,y-Math.sin(t)*d]);
    lines.push({ends,label:`${x}, ${y} · ${angle}°`});refresh();
  };
  $('measure-mode').onchange=()=>{sheet=null;points=[];redraw();};
  $('clear-ruler').onclick=()=>{points=[];redraw();};
  $('pop-ruler').onclick=()=>{points=points.slice(0,-1);redraw();};
  function measure(state) {
    if($('measure-mode').value==='patch')sheet=state;
    if($('measure-mode').value==='patch') {
      const n=points.length;
      $('measure-info').textContent=n<3?'Chọn ít nhất ba đỉnh trên giấy.':
        `Chu vi ${perimeter(points).toFixed(2)} mm · Diện tích ${area(points).toFixed(2)} mm²`;
    } else if(sheet!==state) {
      const paths=faceContours(state.pieces);
      const total=paths.flat().reduce((n,ring)=>n+perimeter(ring),0);
      const mm=state.pieces.reduce((v,p)=>v+area(p.polygon),0);
      sheet=state;$('measure-info').textContent=`Bản trải · ${mm.toFixed(2)} mm² · Biên ${total.toFixed(2)} mm`;
    }
  }
  function overlay(scale,active,state) {
    let svg=lines.map(({ends:[a,b]})=>`<path d="M${a}L${b}" stroke="#2879a2" stroke-width="${scale}" stroke-dasharray="${6*scale} ${4*scale}"/>`).join('');
    if(!active)return svg;
    const patch=$('measure-mode').value==='patch';
    if(patch&&points.length){
      svg+=`<path d="${pathData(points)}" fill="#398baa25" stroke="#27779e" stroke-width="${1.5*scale}"/>`;
      for(const [x,y] of points)svg+=`<circle cx="${x}" cy="${y}" r="${4*scale}" fill="#257595"/>`;
    }
    if(lastGuideSet!==points||sheet!==state){try{measure(state);}catch{$('measure-info').textContent='Không đo được đường biên.';}lastGuideSet=points;}
    return svg;
  }
  function targets(state,p,radius) {
    const found=[],segments=lines.map(l=>l.ends);
    const near=segments.filter(segment=>{
      const q=projection(p,segment);
      if(!q||distance(q,p)>radius)return false;
      found.push([q,'guide']);return true;
    });
    if(!near.length&&!$('edge-snap').checked)return found;
    const edges=borders(state);
    for(const edge of edges) {
      const q=projection(p,edge);
      if(q&&distance(q,p)<radius)found.push([q,'edge']);
    }
    for(const line of near)for(const segment of [...edges,...near]){
      const q=intersection(line,segment);
      if(q&&distance(p,q)<radius)found.unshift([q,'intersection']);
    }
    return found;
  }
  return {targets,overlay,clear(){points=[];sheet=null;},reset(){points=[];sheet=null;lines=[];$('guide-list').replaceChildren();},
    mark(p){if($('measure-mode').value!=='patch')return false;points=[...points,p];redraw();return true;}};
}
