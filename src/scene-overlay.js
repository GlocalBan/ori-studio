import {Vector3} from './vendor-render.js';
import {joints} from './joints.js';
import {applyMatrix,inverse} from './geometry.js';
import {faceId} from './space.js';
import {segmentDistance} from './drawing.js';
import {cutMarkup,cutEdges,rimMarkup} from './cut-preview.js';

// Project with the *displayed* transform (including exploded layers). Only
// paper coordinates leave this module, so camera changes never move a cut.
export function sceneOverlay(svg,canvas){
  let mask=[],color,lines=[],plane='',removed=[],anchors=[],previous='';
  function paint(camera,entries,state,mode,selected,hover,active,angle,extra='',rims=false){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const byId=new Map(entries.filter(e=>e.body.visible).map(e=>[e.body.name,e]));
    const point=(entry,p)=>{
      const q=new Vector3(p[0],-p[1],0).applyMatrix4(entry.body.matrix).project(camera);
      return [Math.round((q.x+1)*w*5)/10,Math.round((1-q.y)*h*5)/10];
    };
    const path=(entry,rings)=>rings.map(r=>'M'+r.map(p=>point(entry,p)).join('L')+'Z').join('');
    const parts=[];
    anchors=[];
    if(svg.getAttribute('width')!==String(w)||svg.getAttribute('height')!==String(h)){
      svg.setAttribute('width',w);svg.setAttribute('height',h);
      svg.style.height=h+'px';
    }
    if(mode!=='soft'){
      for(const id of new Set([hover,selected])){
        const e=byId.get(id);
        if(!e)continue;
        parts.push(`<path d="${path(e,e.paths.flat())}" fill="none" stroke="${id===hover?'#fff':'#55f1dd'}" stroke-width="2.4" stroke-linejoin="round"/>`);
      }
      if(rims&&entries.length&&!removed.length){
        let d='';
        for(const {id,a,b} of cutEdges(state)){
          const e=byId.get(id);
          if(e)d+='M'+point(e,a)+'L'+point(e,b);
        }
        parts.push(rimMarkup(d));
      }
      const cuts=[];
      for(const {id,rings} of removed){
        const e=byId.get(id);
        if(e)cuts.push({id,d:path(e,rings)});
      }
      parts.push(cutMarkup('space',cuts));
      if(mode==='joint')for(const joint of joints(state)){
        let longest=0,mid;
        const on=joint.uid===active;
        for(const {p,q,a,b} of joint.segments){
          const e=byId.get(faceId(p))||byId.get(faceId(q));
          if(!e)continue;
          const u=point(e,a),v=point(e,b),length=Math.hypot(v[0]-u[0],v[1]-u[1]);
          if(length>longest){longest=length;mid=u.map((n,i)=>(n+v[i])/2);}
          anchors.push({uid:joint.uid,u,v});
          parts.push(`<path d="M${u}L${v}" stroke="#fff" stroke-width="5"/><path d="M${u}L${v}" stroke="${on?'#007568':'#315691'}" stroke-width="${on?3:2}" stroke-dasharray="${on?'none':'6 3'}"/>`);
        }
        if(!mid)continue;
        const [x,y]=mid;
        parts.push(`<g data-hinge="${joint.uid}" transform="translate(${x} ${y})"><circle r="${on?13:9}" fill="${on?'#007568':'#315691'}" stroke="white" stroke-width="2"/><path d="M0 -5V5M-3 -2L0 -5L3 -2M-3 2L0 5L3 2" fill="none" stroke="white" stroke-width="1.7"/>`);
        if(on){
          const rad=angle*Math.PI/180;
          parts.push(`<path d="M0 -26A26 26 0 0 ${angle>0?1:0} ${26*Math.sin(rad)} ${-26*Math.cos(rad)}" stroke="#ffb948" stroke-linecap="round" stroke-width="4" fill="none"/><rect x="-28" y="-53" width="56" height="22" rx="6" fill="#12384d"/><text y="-38" fill="white" font-size="13" text-anchor="middle">${angle}°</text>`);
        }
        parts.push('</g>');
      }
      const entry=byId.get(plane);
      if(entry&&mask.length){
        const inv=inverse(entry.piece.matrix);
        for(const rings of mask){
          const d=path(entry,rings.map(r=>r.map(p=>applyMatrix(inv,p))));
          parts.push(`<path data-fill d="${d}" fill="${color}" fill-opacity=".6" fill-rule="evenodd" stroke="${color}" stroke-width="1.6"/>`);
        }
      }
      if(entry&&lines.length){
        const inv=inverse(entry.piece.matrix);
        const d=lines.filter(l=>l.length).map(l=>'M'+l.map(v=>point(entry,applyMatrix(inv,v))).join('L')).join('');
        if(d)parts.push(`<g data-pen fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${d}" stroke="#fff" stroke-width="5.5"/><path d="${d}" stroke="#bd0d4d" stroke-width="2.7"/></g>`);
      }
    }
    const next=parts.join('')+extra;
    if(next!==previous){svg.innerHTML=next;previous=next;}
  }
  return {paint,ink(l,id,regions=[],tint='#147d75'){lines=l;plane=id;mask=regions;color=tint;},waste(r){removed=r;},
    pick(event){
      const b=canvas.getBoundingClientRect(),p=[event.clientX-b.left,event.clientY-b.top];
      let target='',distance=event.pointerType==='touch'?23:14;
      for(const {uid,u,v} of anchors){
        const d=segmentDistance(p,u,v);
        if(d<distance){target=uid;distance=d;}
      }
      return target;
    }};
}
