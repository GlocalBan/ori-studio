import {distance,pathData,bounds,ellipse,rect} from './geometry.js';
import {smoothStroke,segmentDistance,bezier,pointerPath} from './drawing.js';
import {inside,contains,surface,combine,sample} from './vector.js';
import {compute} from './tasks.js';

const $=id=>document.getElementById(id);
const value=k=>$('ink-'+k).value;
const shift=(p,x,y)=>[p[0]+x,p[1]+y];
const close=r=>[...r,r[0]];
const path=s=>s.curve?bezier(s.points,60):s.points;
const line=points=>({points});
const blank=()=>({cells:[],bridges:[],open:[]});
export function sketch(api){
  let mode='line',items=[],selected=new Set(),undo=[],redo=[],drawing=null;
  let graph=blank(),regions=[],hover=-1,chosen=new Set(),serial=0,busy=false,source,face,enabled=false;
  const picks=()=>[...selected].map(i=>items[i]).filter(Boolean);
  const lines=()=>items.map(s=>s.hidden?[]:path(s));
  function objects(){
    $('object-count').textContent='('+items.length+')';
    const list=$('object-list');
    if(!$('ink-objects').open)return;
    list.replaceChildren();
    items.forEach((s,i)=>{
      const row=document.createElement('div'),name=document.createElement('input');
      name.value=s.name||'Nét '+(i+1);name.maxLength=40;name.ariaLabel='Tên nét '+(i+1);
      name.onchange=()=>{save();s.name=name.value.trim();api.save();};
      row.append(name);
      function button(title,label,action,disabled=false){
        const b=document.createElement('button');b.title=title;b.ariaLabel=title+' '+(i+1);
        b.textContent=label;b.disabled=disabled;b.onclick=()=>{
          save();action();selected.clear();rebuild();
        };row.append(b);
      }
      button(s.hidden?'Hiện nét':'Ẩn nét',s.hidden?'○':'●',()=>s.hidden=!s.hidden);
      button(s.locked?'Mở khóa nét':'Khóa nét',s.locked?'Mở':'Khóa',()=>s.locked=!s.locked);
      button('Đưa lên','↑',()=>items.splice(i-1,0,items.splice(i,1)[0]),i===0||s.locked||items[i-1]?.locked);
      button('Đưa xuống','↓',()=>items.splice(i+1,0,items.splice(i,1)[0]),i===items.length-1||s.locked||items[i+1]?.locked);
      list.append(row);
    });
  }
  $('ink-objects').ontoggle=objects;
  const changed=()=>{api.save();api.refresh();};
  function save(){
    undo.push(structuredClone(items));if(undo.length>40)undo.shift();
    redo=[];
  }
  function reset(){
    serial++;items=[];selected.clear();graph=blank();regions=[];chosen.clear();
    hover=-1;busy=false;undo=[];redo=[];drawing=null;face=null;objects();
  }
  function ui(){
    const count=graph.cells.length,area=surface(regions);
    $('ink-info').textContent=busy?'Đang tìm đường bao…':items.length+' nét · '+count+' vùng'+
      (area?' · '+Number(area.toFixed(1))+' mm²':'')+
      (graph.bridges.length?' · '+graph.bridges.length+' khe gợi ý':'')+
      (graph.open.length?' · '+graph.open.length+' đầu hở':'')+
      (selected.size?' · Chọn '+selected.size:'');
    $('ink-apply').disabled=$('ink-go').disabled=busy||!regions.length;
    $('ink-close').disabled=!graph.bridges.length;
    $('ink-undo').disabled=!undo.length;$('ink-redo').disabled=!redo.length;
    $('ink-widths').hidden=mode!=='bold';
    $('ink-paint').hidden=!['paint','erase'].includes(value('action'));
    $('ink-percent').textContent=value('opacity')+'%';
    $('ink-bar').hidden=!enabled||!items.length;
    $('ink-go').textContent=({paint:'Tô màu',erase:'Tẩy màu',cut:'Cắt đặc',inside:'Giữ trong',split:'Tách 2',repair:'Vá giấy'})[value('action')];
    for(const b of document.querySelectorAll('[data-ink]'))b.setAttribute('aria-pressed',String(b.dataset.ink===mode));
  }
  function preview(next){
    regions=next;ui();api.refresh();
  }
  async function rebuild(){
    objects();
    const token=++serial;
    busy=true;regions=[];hover=-1;chosen.clear();graph=blank();ui();changed();
    try{
      if(items.length>512||items.reduce((n,s)=>n+path(s).length,0)>12000)throw new Error('Bản nháp vượt 512 nét hoặc 12.000 điểm.');
      const next=items.length?await compute('cells',{lines:lines(),gap:Math.min(5,Math.max(0,+value('gap')))}):blank();
      if(token!==serial)return;
      graph=next;
      if(mode==='bold'&&items.length){
        const group=selected.size?picks():items.filter(s=>!s.locked&&!s.hidden);
        const settings={width:+value('width'),cap:value('cap'),pitch:+value('pitch'),style:value('style')};
        const result=await compute('ribbon',{lines:group.map(path),settings,pressures:group.map(s=>$('ink-pressure').checked?s.pressure:null)});
        if(token!==serial)return;
        regions=result;
      }
    }catch(e){if(token===serial)api.error(e);}
    if(token===serial){busy=false;ui();api.refresh();}
  }
  function change(next){
    mode=next;drawing=null;hover=-1;chosen.clear();regions=[];
    if(mode==='edit')$('ink-ops').open=true;
    if(mode==='bold'||busy)rebuild();else{ui();api.refresh();}
  }
  function nearest(p,r){
    let found=-1,vertex=-1;
    for(let i=items.length-1;i>=0;i--){
      if(items[i].locked||items[i].hidden)continue;
      const l=path(items[i]);
      for(let j=1;j<l.length;j++){
        const d=segmentDistance(p,l[j-1],l[j]);
        if(d<r){found=i;r=d;}
      }
    }
    return {found,vertex};
  }
  function point(p,r){
    let found=-1,vertex=-1;
    for(const i of selected)items[i]?.points.forEach((q,j)=>{
      if(distance(p,q)<r){r=distance(p,q);found=i;vertex=j;}
    });
    return found>=0?{found,vertex}:nearest(p,r);
  }
  const hit=p=>graph.cells.findIndex(r=>inside(r,p));
  function down(p,e,k){
    if(e.paperSide&&!items.length)face=e.paperSide;
    const multi=e.shiftKey||e.ctrlKey||e.metaKey;
    if(mode==='bucket'){
      const i=hit(p);hover=-1;
      if(!multi)chosen.clear();
      if(i>=0){if(chosen.has(i))chosen.delete(i);else chosen.add(i);}
      preview(combine([...chosen].map(j=>[graph.cells[j]])));
      if(i<0)api.message('Chọn bên trong đường kín. Điểm cam là đầu nét hở.');
      return;
    }
    if(['edit','delete','bold'].includes(mode)){
      const {found,vertex}=point(p,k*10);
      if(mode==='delete'){
        if(found>=0){save();items.splice(found,1);selected.clear();rebuild();}
        return;
      }
      if(!multi&&!selected.has(found))selected.clear();
      if(found>=0){
        if(multi&&selected.has(found))selected.delete(found);else selected.add(found);
      }
      if(mode==='bold'){rebuild();return;}
      drawing={a:p,b:p,before:structuredClone(items),found,vertex,multi,lasso:e.altKey?[p]:null};
      ui();api.overlay();return;
    }
    drawing={a:p,b:p,k,points:[p],pressure:[e.pressure||.5],pen:e.pointerType==='pen'};
    api.overlay();
  }
  function draft(d){
    const {a,b}=d;
    if(mode==='curve')return {curve:true,points:pointerPath('bezier',a,b)};
    if(mode==='pen')return line(d.points);
    if(mode==='oval'||mode==='box'){
      const r=mode==='box'?rect(...a,...b):ellipse(...a,...b,72);
      return line(close(r));
    }
    return line([a,b]);
  }
  function move(p,e){
    if(mode==='bucket'){
      const next=hit(p);
      if(next!==hover){hover=next;api.overlay();}
      return;
    }
    const d=drawing;
    if(!d)return;
    d.b=p;
    if(mode==='pen'&&distance(d.points.at(-1),p)>.4*d.k&&d.points.length<8192){
      d.points.push(p);d.pressure.push(Math.max(.1,e.pressure||d.pressure.at(-1)));
    }
    if(mode==='edit'){
      if(d.lasso)d.lasso.push(p);
      if(d.found>=0){
        const dx=p[0]-d.a[0],dy=p[1]-d.a[1];
        for(const i of selected){
          const l=d.before[i].points;
          items[i].points=l.map((q,j)=>d.vertex<0||i===d.found&&(j===d.vertex||distance(q,l[d.vertex])<1e-6)?shift(q,dx,dy):q);
        }
      }
    }
    api.overlay();
  }
  function up(p,e){
    const d=drawing;
    if(!d)return;
    move(p,e);drawing=null;
    if(mode==='edit'){
      if(d.found<0){
        const r=d.lasso||rect(...d.a,...p);
        for(const [i,s] of items.entries())if(!s.locked&&!s.hidden&&path(s).some(q=>contains(r,q)))selected.add(i);
        ui();api.overlay();return;
      }
      if(distance(d.a,p)>.00001){undo.push(d.before);redo=[];rebuild();}
      else api.overlay();
      return;
    }
    if(distance(d.a,p)<.01&&d.points.length<3){api.overlay();return;}
    const s=draft(d);
    if(mode==='pen'){
      s.points=smoothStroke(d.points,.6,d.k);
      if(d.pen)s.pressure=s.points.map((_,i)=>d.pressure[Math.round(i*(d.pressure.length-1)/(s.points.length-1))]||.5);
    }
    if(s.points.length<2||!s.points.every(p=>p?.every(Number.isFinite)))return;
    save();items.push(s);selected.clear();rebuild();
  }
  function edit(action){
    if(action==='all'){selected=new Set([...items.keys()].filter(i=>!items[i].locked&&!items[i].hidden));ui();api.overlay();return;}
    const chosen=picks(),l=chosen.map(path);
    if(!l.length)return api.message('Dùng Chọn rồi bấm hoặc kéo khung quanh nét.');
    const box=bounds(l),cx=box.x+box.width/2,cy=box.y+box.height/2;
    const rest=items.filter((_,i)=>!selected.has(i));
    let add=[];
    if(action==='copy')add=l.map(r=>line(r.map(p=>shift(p,4,4))));
    if(action==='transform'){
      const t=+value('angle')*Math.PI/180,k=+value('scale')/100;
      if(!(k>=.01&&k<=10))return;
      add=chosen.map(s=>({...s,points:s.points.map(([x,y])=>[cx+k*((x-cx)*Math.cos(t)-(y-cy)*Math.sin(t)),cy+k*((x-cx)*Math.sin(t)+(y-cy)*Math.cos(t))])}));
    }
    if(action==='join')add=[line(l.reduce((r,q)=>r.concat(r.length&&distance(r.at(-1),q.at(-1))<distance(r.at(-1),q[0])?[...q].reverse():q),[]))];
    if(action==='split')for(const r of l){
      const i=Math.floor(r.length/2);
      const mid=r.length===2?r[0].map((v,j)=>(v+r[1][j])/2):r[i];
      add.push(line([...r.slice(0,i),mid]),line(r.length===2?[mid,r[1]]:r.slice(i)));
    }
    if(action==='smooth')add=l.map(r=>line(smoothStroke(r,.85,.3)));
    if(action==='repeat'){
      if(l.length<2)return api.message('Chọn mẫu trước rồi giữ Shift để chọn đường dẫn.');
      const guide=l.pop(),count=Math.max(2,Math.min(64,Math.round(+value('copies'))));
      const length=guide.slice(1).reduce((n,v,i)=>n+distance(v,guide[i]),0);
      if(length<.01)return;
      const box=bounds(l);
      for(const {p} of sample(guide,length/(count-1)).slice(0,count))
        for(const r of l)add.push(line(r.map(q=>shift(q,p[0]-box.x-box.width/2,p[1]-box.y-box.height/2))));
    }
    save();items=action==='copy'?[...items,...add]:[...rest,...add];
    selected=new Set(add.map((_,i)=>items.length-add.length+i));rebuild();
  }
  function operation(){
    if(!regions.length||busy)return;
    const action=value('action'),sketch=items.map(path);
    const layers=items.map(({name,hidden,locked})=>({name:name||'',hidden:!!hidden,locked:!!locked}));
    const style=mode==='bold'?{width:+value('width'),pitch:+value('pitch'),cap:value('cap'),pattern:value('style')}:undefined;
    const {plane,locked,ids,hidden}=api.layers();
    const base={regions,sketch,layers,style,...(plane?{plane}:{})};
    if(action==='paint'||action==='erase'){
      const targets=ids.filter(id=>!locked.has(id)&&!hidden.has(id));
      if(!targets.length)throw new Error('Hãy mở khóa một mặt giấy.');
      return {...base,type:'paint',targets,side:value('side')==='visible'&&face?face:value('side'),color:value('color'),opacity:+value('opacity')/100,erase:action==='erase'};
    }
    const layer=api.layerInfo();
    if(action==='repair')return {...base,...layer,type:'repair'};
    return {...base,...layer,type:'profile',keep:action==='inside'?'inside':'outside'};
  }
  async function apply(){
    try{
      const op=operation();
      if(!op||!enabled)return;
      if(value('action')==='split')return await api.split({inside:{...op,keep:'inside'},outside:op});
      const ok=op.type==='profile'&&op.keep==='outside'?await api.cut(op):await api.commit(op);
      if(ok)reset();
    }catch(e){api.error(e);}
  }
  function history(back){
    const from=back?undo:redo,to=back?redo:undo;
    if(!from.length)return;
    to.push(items);items=from.pop();selected.clear();rebuild();
  }
  for(const b of document.querySelectorAll('[data-ink]'))b.onclick=()=>change(b.dataset.ink);
  for(const b of document.querySelectorAll('[data-change]'))b.onclick=()=>edit(b.dataset.change);
  for(const b of document.querySelectorAll('[data-bool]'))b.onclick=()=>{
    try{
      const group=picks().map(path);
      if(group.length<2||group.some(r=>r.length<4||distance(r[0],r.at(-1))>.001))return api.message('Chọn ít nhất hai đường kín bằng Shift.');
      const mask=combine(group.map(r=>[[r]]),b.dataset.bool);
      change('bucket');preview(mask);
    }catch(e){api.error(e);}
  };
  for(const b of document.querySelectorAll('[data-pigment]')){
    b.style.backgroundColor=b.dataset.pigment;
    b.onclick=()=>{$('ink-color').value=b.dataset.pigment;api.refresh();};
  }
  $('ink-panel').oninput=e=>{
    if(['ink-gap','ink-cap','ink-style','ink-pitch','ink-width','ink-pressure'].includes(e.target.id))return rebuild();
    ui();api.refresh();
  };
  $('ink-lock').onclick=()=>{
    if(!selected.size)return api.message('Chọn nét cần khóa trước.');
    save();for(const s of picks())s.locked=true;selected.clear();rebuild();
  };
  $('ink-unlock').onclick=()=>{save();for(const s of items)s.locked=false;rebuild();};
  $('ink-apply').onclick=$('ink-go').onclick=apply;
  $('ink-clear').onclick=()=>{save();items=items.filter(s=>s.locked);selected.clear();rebuild();};
  $('ink-close').onclick=()=>{save();items.push(...graph.bridges.map(line));rebuild();};
  $('ink-undo').onclick=()=>history(true);$('ink-redo').onclick=()=>history(false);
  $('ink-pick').onclick=()=>change('bucket');$('ink-draw').onclick=()=>change('line');
  function load(paths,layers=[],style){
    if(!paths?.length)return api.message('Bước này chưa có nét. Hãy vẽ một đường mới.');
    save();items.push(...paths.map((r,i)=>({...layers[i],points:r})));selected.clear();mode=style?'bold':'bucket';
    if(style)for(const [k,v] of Object.entries(style))$('ink-'+(k==='pattern'?'style':k)).value=v;
    rebuild();
  }
  $('ink-load').onclick=()=>{
    const op=api.current();
    load(op?.sketch||op?.regions?.flat().map(close)||(op?.polygon?[close(op.polygon)]:op?.points?[op.points]:null),op?.layers,op?.style);
  };
  function overlay(scale){
    const mask=hover>=0&&graph.cells[hover]?[...regions,graph.cells[hover]]:regions;
    const color=['inside','split','cut'].includes(value('action'))?'#d9234e':value('action')==='paint'?value('color'):'#029b83';
    const shapes=mask.map(r=>`<path data-fill d="${r.map(pathData).join('')}" fill="${color}" fill-rule="evenodd" fill-opacity=".45" stroke="${color}" stroke-width="${1.5*scale}"/>`);
    const paths=lines();
    if(drawing&&mode!=='edit')paths.push(path(draft(drawing)));
    let out=shapes.join('');
    const dot=(p,c,r=4)=>`<circle cx="${p[0]}" cy="${p[1]}" r="${r*scale}" fill="${c}" stroke="white" stroke-width="${1.5*scale}"/>`;
    for(const [i,l] of paths.entries()){
      if(!l.length)continue;
      if(mode==='bold'&&regions.length&&(!selected.size||selected.has(i)))continue;
      const d='M'+l.join('L');
      out+=`<path d="${d}" stroke="white" fill="none" stroke-width="${4.6*scale}"/><path data-vector d="${d}" stroke="${items[i]?.locked?'#999daf':selected.has(i)?'#008676':'#153658'}" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="${2*scale}"/>`;
      if(selected.has(i)&&mode==='edit'){
        const q=items[i].points;
        if(items[i].curve)out+=`<polyline points="${q.join(' ')}" stroke="#257097" stroke-width="${scale}" stroke-dasharray="${4*scale}" fill="none"/>`;
        out+=q.map(p=>dot(p,'#087ec3',q.length>24?2.4:5)).join('');
      }
    }
    if(mode==='edit'&&drawing?.found<0)out+=`<path d="${pathData(drawing.lasso||rect(...drawing.a,...drawing.b))}" stroke="#067bcb" stroke-width="${scale}" fill="#067bcb" fill-opacity=".12"/>`;
    for(const [a,b] of graph.bridges)out+=`<path d="M${a}L${b}" stroke="#ed9500" stroke-width="${5*scale}"/>`+dot(a,'#f59200');
    for(const p of graph.open)out+=dot(p,'#ef8532',3.5);
    api.ink(mode==='bold'&&regions.length?[]:paths.filter(l=>l.length),mask,color);
    return '<g pointer-events="none">'+out+'</g>';
  }
  function validate(data){
    let left=12000;
    if(!Array.isArray(data.items)||data.items.length>512||!data.items.every(s=>Array.isArray(s?.points)&&s.points.length>=2&&(!s.curve||s.points.length===4)&&(left-=s.points.length)>=0&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=5000))))throw new Error('Bản nháp không hợp lệ.');
    const mode=[...document.querySelectorAll('[data-ink]')].some(b=>b.dataset.ink===data.mode)?data.mode:'line';
    return {mode,plane:typeof data.plane==='string'&&/^p[01]{0,200}$/.test(data.plane)?data.plane:'',
      items:data.items.map(s=>({points:s.points,curve:!!s.curve,name:String(s.name||'').slice(0,40),hidden:!!s.hidden,locked:!!s.locked,pressure:Array.isArray(s.pressure)&&s.pressure.length===s.points.length&&s.pressure.every(p=>Number.isFinite(p)&&p>0&&p<=1)?s.pressure:undefined}))};
  }
  return {down,move,up,overlay,apply,operation,load,reset,validate,
    sync(on,state){
      if(source!==state){source=state;reset();}
      enabled=on;$('ink-panel').hidden=!on;document.body.classList.toggle('ink-mode',on);ui();
    },
    get preview(){return enabled&&regions.length>0&&!busy;},
    get pending(){return enabled&&(items.length>0||!!drawing);},
    get snap(){return ['line','box','oval','curve'].includes(mode);},
    get data(){return items.length?{items,mode,plane:api.layers().plane}:null;},
    restore(data){if(data?.items?.length){const valid=validate(data);items=valid.items;mode=valid.mode;rebuild();}},
    cancel(){if(drawing?.before)items=drawing.before;drawing=null;hover=-1;chosen.clear();if(regions.length)change('line');else api.overlay();},
    key(e){
      if(e.key==='Enter'){apply();return true;}
      if(!undo.length&&!redo.length&&!items.length)return false;
      if(e.key==='Delete'||e.key==='Backspace'){if(selected.size)edit('remove');else history(true);return true;}
      if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){history(e.key.toLowerCase()==='z'&&!e.shiftKey);return true;}
      return false;
    }
  };
}
