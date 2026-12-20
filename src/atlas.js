import {faceId,facePlane,normal,dot,point3,sub} from './space.js';
import {applyMatrix,inverse,pathData,bounds,pointInConvex} from './geometry.js';
import {faceContours,faceGroups} from './profiles.js';
import {joints} from './joints.js';

const $=id=>document.getElementById(id);
const indices=new WeakMap();
// Bucket projected polygons, but count material faces, never triangles.
export function layersAt(source,board,plane,point){
  let data=indices.get(board);
  if(!data){
    const basis=facePlane(source,plane),n=normal(...basis);
    const buckets=new Map(),faces=new Map(),size=Math.max(10,source.paper.width/10);
    for(const p of board.pieces){
      const id=faceId(p);
      if(!faces.has(id))faces.set(id,{index:faces.size,back:inverse(p.matrix),p});
      const poly=p.polygon.map(v=>applyMatrix(p.matrix,v)),b=bounds([poly]);
      for(let x=Math.floor(b.x/size);x<=Math.floor((b.x+b.width)/size);x++)
        for(let y=Math.floor(b.y/size);y<=Math.floor((b.y+b.height)/size);y++){
          const key=x+','+y;
          if(!buckets.has(key))buckets.set(key,[]);
          buckets.get(key).push({poly,id});
        }
    }
    data={basis,n,buckets,faces,size};indices.set(board,data);
  }
  const {basis,n,buckets,faces,size}=data;
  const hits=new Map();
  for(const {id,poly} of buckets.get(point.map(x=>Math.floor(x/size)).join(','))||[]){
    if(hits.has(id)||!pointInConvex(point,poly))continue;
    const {index,back,p}=faces.get(id);
    const depth=dot(n,sub(point3(p,applyMatrix(back,point)),basis[2]));
    hits.set(id,{id,index,depth});
  }
  return [...hits.values()].sort((a,b)=>Math.abs(a.depth-b.depth)<1e-7?b.index-a.index:b.depth-a.depth).map(v=>v.id);
}
export function atlas(api){
  let current,source,groups=[],lines=[],stack=[],spread=false,loss=[],active='',blocker='',picking=false;
  function resetSpread(){
    spread=false;$('editor-wrap').classList.remove('is-spread');$('spread').setAttribute('aria-pressed','false');
    $('stack-card').hidden=true;$('stack-btn').setAttribute('aria-expanded','false');
    $('stack-info').hidden=true;
  }
  function sync(){
    const board=api.board(),state=api.state();
    if(current===board&&source===state)return;
    current=board;source=state;resetSpread();loss=[];active=blocker='';
    groups=faceGroups(board.pieces).map(g=>({...g,d:faceContours(g.parts).flat().map(r=>pathData(r.map(p=>applyMatrix(g.first.matrix,p)))).join('')}));
    const byId=new Map(groups.map(g=>[g.id,g.first.matrix]));
    lines=[];
    for(const j of joints(state))for(const {p,q,a,b} of j.segments){
      const m=byId.get(faceId(p))||byId.get(faceId(q));
      if(m)lines.push({uid:j.uid,a:applyMatrix(m,a),b:applyMatrix(m,b),mountain:j.angle<0});
    }
    // Full unfold retires the hinges. Keep their printed guides on surviving paper.
    if(!state.folds?.length&&state.step){
      lines=api.flatCreases().map(({a,b,kind})=>({uid:null,a,b,mountain:kind==='mountain'}));
    }
    const sample=board.pieces.at(-1)?.polygon;
    if(sample){
      const center=sample.reduce(([x,y],p)=>[x+p[0]/sample.length,y+p[1]/sample.length],[0,0]);
      stack=layersAt(state,board,api.layers().plane,applyMatrix(board.pieces.at(-1).matrix,center));
    }else stack=[];
    $('stack-count').textContent=stack.length+' lớp';
  }
  function inspect(p) {
    sync();
    if(!$('stack-card').hidden||spread)return;
    const {plane,ids,targets,first}=api.layers();
    const hits=layersAt(source,current,plane,p);
    if(!hits.length){$('stack-info').hidden=true;return;}
    stack=hits;
    const cut=stack.filter(id=>targets.includes(id)).slice(0,first?1:undefined);
    if(stack.length)$('stack-count').textContent=stack.length+' lớp';
    const info=$('stack-info');
    info.hidden=stack.length<2;
    const label=stack.length+' lớp  ·  Cắt '+cut.length+'  ·  Mặt '+(ids.indexOf(stack[0])+1);
    if(!info.hidden&&info.textContent!==label)info.textContent=label;
  }
  function populate(){
    const {ids,targets,first,hidden,locked}=api.layers();
    const list=$('stack-list');list.replaceChildren();
    const visible=stack.length?stack:groups.map(g=>g.id).reverse();
    const top=visible.find(id=>targets.includes(id));
    for(const id of visible){
      const el=document.createElement('button'),cut=targets.includes(id)&&(!first||top===id);
      el.textContent='Mặt '+(ids.indexOf(id)+1)+'   ·   '+(locked.has(id)?'Khóa':cut?'Dao xuyên':'Giữ')+(hidden.has(id)?' · Ẩn':'');
      el.className=cut?'target':'';
      el.onclick=()=>{resetSpread();api.pick(id);};
      list.append(el);
    }
  }
  $('stack-close').onclick=()=>{resetSpread();api.paint();};
  $('stack-btn').onclick=()=>{
    if(!$('stack-card').hidden)return $('stack-close').click();
    populate();$('stack-card').hidden=false;$('stack-btn').setAttribute('aria-expanded','true');
  };
  function fan(){
    $('editor-wrap').classList.toggle('is-spread',spread);
    $('spread').setAttribute('aria-pressed',String(spread));
    api.paint();
  }
  $('spread').onclick=()=>{spread=!spread;fan();};
  $('spread-gap').oninput=()=>{spread=true;fan();};
  for(const id of ['map-folds','map-cuts','map-side'])$(id).onchange=api.paint;
  function overlay(scale){
    sync();
    let out='';
    const {hidden,plane,ids}=api.layers();
    if(spread){
      const svg=$('editor'),w=svg.clientWidth,h=svg.clientHeight;
      const pad=w>420?195:0,top=pad?30:90;
      const area=bounds(current.pieces.map(p=>p.polygon.map(q=>applyMatrix(p.matrix,q))));
      const gap=Math.min(+$('spread-gap').value,Math.min(w-pad,h-top)*.38/Math.max(1,groups.length-1));
      const offset=gap*(groups.length-1),k=scale*Math.max(.1,Math.min((w-pad-offset-64)/area.width,(h-top-offset-46)/area.height));
      const box=svg.viewBox.baseVal;
      const cx=box.x+box.width/2+(16-pad/2)*scale,cy=box.y+box.height/2+top*scale/2;
      const labels=[];
      const paths=groups.map(({id,d,first},i)=>{
        if(hidden.has(id))return '';
        const off=scale*(gap*i-offset/2);
        const x=cx+off-k*(area.x+area.width/2),y=cy-off-k*(area.y+area.height/2);
        const m=first.matrix,front=m[0]*m[3]-m[1]*m[2]>0;
        if(gap>=12||i===groups.length-1)labels.push(`<g transform="translate(${x+area.x*k-7*scale} ${y+(area.y+area.height)*k}) scale(${scale})" pointer-events="none"><circle r="9" fill="#164061" stroke="white"/><text fill="white" font-size="11" text-anchor="middle" y="4">${ids.indexOf(id)+1}</text></g>`);
        return `<path d="${d}" data-layer="${id}" transform="translate(${x},${y}) scale(${k})" stroke="#133f62" stroke-width="1.6" vector-effect="non-scaling-stroke" fill="${front?'#fffdf3':'#cfe7fe'}" fill-opacity=".94"/>`;
      });
      return paths.join('')+labels.join('');
    }
    if(plane&&!hidden.has(plane)){
      const g=groups.find(g=>g.id===plane);
      if(g)out+=`<path d="${g.d}" stroke="#007f8e" stroke-width="${scale*2.5}" fill="#0fa4af" fill-opacity=".12" pointer-events="none"/>`;
    }
    if($('map-folds').checked||picking||active){
      const historical=lines[0]?.uid===null;
      if(historical){
        const d=groups.filter(g=>!hidden.has(g.id)).map(g=>g.d).join('');
        out+=`<defs><clipPath id="paper-guides"><path d="${d}" clip-rule="evenodd"/></clipPath></defs><g clip-path="url(#paper-guides)" pointer-events="none">`;
      }
      for(const {uid,a,b,mountain} of lines){
        const chosen=active===uid||blocker===uid;
        const color=blocker===uid?'#bd3011':chosen?'#007865':mountain?'#7437b8':'#135db7';
        const dash=(mountain?[8,3,2,3]:[6,4]).map(n=>n*scale).join(' ');
        out+=`<path d="M${a}L${b}" stroke="white" stroke-width="${scale*(chosen?6:3.5)}" opacity=".86"/>`+
          `<path d="M${a}L${b}" stroke="${color}" stroke-width="${scale*(chosen?3.6:2)}" stroke-dasharray="${dash}"/>`;
        if(picking&&uid)out+=`<path d="M${a}L${b}" data-joint="${uid}" stroke="transparent" stroke-width="${16*scale}" cursor="pointer"/>`;
      }
      if(historical)out+='</g>';
    }
    if(active&&$('joint-tools').hidden===false){
      const l=lines.filter(s=>s.uid===active).sort((u,v)=>Math.hypot(...sub(v.a,v.b))-Math.hypot(...sub(u.a,u.b)))[0];
      if(l){
        const x=(l.a[0]+l.b[0])/2,y=(l.a[1]+l.b[1])/2;
        const theta=Math.atan2(l.b[1]-l.a[1],l.b[0]-l.a[0])*180/Math.PI;
        out+=`<g transform="translate(${x} ${y}) rotate(${theta}) scale(${scale})" pointer-events="none"><circle r="15" fill="#00695e" stroke="white" stroke-width="2"/><path d="M0 -9V9M-4 -5L0 -9L4 -5M-4 5L0 9L4 5" fill="none" stroke="white" stroke-width="2"/></g>`;
      }
    }
    if(loss.length&&$('map-cuts').checked){
      out+=`<defs><pattern id="waste-hatch" patternUnits="userSpaceOnUse" width="${scale*7}" height="${scale*7}" patternTransform="rotate(40)"><rect width="100%" height="100%" fill="#ff6884" fill-opacity=".2"/><path d="M0 0V${7*scale}" stroke="#b81849" stroke-width="${2.4*scale}"/></pattern></defs>`;
      for(const {id,rings} of loss){
        const g=groups.find(g=>g.id===id);
        if(g)out+=`<path data-waste="${id}" d="${rings.map(r=>pathData(r.map(p=>applyMatrix(g.first.matrix,p)))).join('')}" fill-rule="evenodd" fill="url(#waste-hatch)" pointer-events="none"/>`;
      }
    }
    return out;
  }
  return {overlay,inspect,resetSpread,loss(v){loss=v||[];},select(uid,mode,bad=''){sync();active=uid;picking=mode;blocker=bad;},
    get spread(){return spread;},get hidden(){return api.layers().hidden;}};
}
