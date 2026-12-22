import {compute} from './tasks.js';
import {networkCreases,verticesAt,locateTriangle,creaseParts} from './network.js';
import {distance,cross} from './geometry.js';
import {dot,sub,add,scale} from './space.js';
import {simplify,segmentDistance} from './drawing.js';
import {blade} from './surface-cut.js';
import {surface} from './vector.js';
import {brushControls} from './brush-controls.js';
import {flowProfile,sensor} from './brush.js';
import {cutMarkup,cutPaths,foldedRims,paintMarkup} from './cut-preview.js';
const $=id=>document.getElementById(id);
const clamp=n=>Math.round(Math.max(-180,Math.min(180,n))*10)/10;
const messages={
  draw:'Kéo trên giấy để vẽ một đoạn nếp · Có thể dừng giữa tờ',
  pull:'Kéo lên hoặc xuống trên mặt giấy · Shift để chọn thêm mặt',
  orbit:'Kéo để xoay · Cuộn để thu phóng · Home để căn lại',
  select:'Bấm để chọn nhiều mặt · Alt + bấm để chọn lớp phía sau',
  pin:'Bấm mặt hoặc đỉnh để ghim · Bấm lại để thả',
  paint:'Vẽ trên mặt giấy 3D · Kiểm tra màu trên bản trải rồi bấm Tô màu',
  cut:'Vẽ trên giấy 3D · Kiểm tra vùng đỏ trước khi áp dụng'
};
export function networkEditor(api){
  let source,active=false,mode='draw',index=0,net,base,op,cut,gesture,revision=0;
  let waiting=false,queued,running=false,panels=[],lossPanel=null,timer,doc,session=0;
  let stroke,afterPose,after=false,live,liveBusy=false;
  const onSurface=m=>m==='cut'||m==='paint';
  const painting=()=>mode==='paint'||stroke?.mode==='paint';
  const widths={paint:'5',cut:$('net-width').value};
  const pen=brushControls($('net-brush'),()=>{if(stroke)finishKnife(stroke);});
  let widthTool='cut';
  const pigment=()=>({color:$('net-ink-color').value,opacity:+$('net-ink-opacity').value/100,side:$('net-ink-side').value});
  const boardHint=()=>mode==='paint'?'Bản trải · Vẽ tô ở khung 3D':mode==='cut'?'Bản trải · Vẽ cắt ở khung 3D':messages[mode];
  const line=()=>net?.lines[index];
  const text=(msg,bad=false)=>{
    $('net-info').textContent=msg;
    $('net-info').classList.toggle('danger',bad);
  };
  function modeTo(next){
    mode=next;
    for(const b of document.querySelectorAll('[data-net]'))b.setAttribute('aria-pressed',String(b.dataset.net===mode));
    const knife=onSurface(mode)||!!stroke;
    const paint=painting();
    const nextWidth=paint?'paint':'cut';
    if(nextWidth!==widthTool){
      if($('net-width').value&&$('net-width').validity.valid)widths[widthTool]=$('net-width').value;
      widthTool=nextWidth;
      $('net-width').value=widths[widthTool];
    }
    $('net-ink-options').hidden=!paint;
    $('net-cut-kind').parentElement.hidden=$('net-depth').parentElement.hidden=paint;
    $('net-width-label').textContent=paint?'Độ rộng nét (mm)':'Độ rộng khe (mm)';
    $('net-depth-hint').textContent=paint?'Màu được chiếu vuông góc với mặt tại điểm đầu nét.':'Dao vuông góc tại điểm bắt đầu. Chọn mặt trước khi vẽ nếu cần giới hạn lớp.';
    $('net-edit').hidden=knife;
    $('net-cut-options').hidden=!knife;
    $('net-slider').hidden=knife;
    text(messages[mode]);
    $('tool-hint').textContent=boardHint();
  }
  function inputs(){
    const l=line(),alive=l&&net.actual[index]!=null;
    $('net-list').replaceChildren(...(net?.lines||[]).map((p,i)=>{
      const dead=net.actual[i]===null;
      const option=new Option('Nếp '+(i+1)+' · '+(dead?'Đã cắt đứt':(p.locked?'🔒 ': '')+(p.angle<0?'Núi':p.angle?'Thung lũng':'Chưa gấp')),i);
      option.disabled=dead;
      return option;
    }));
    $('net-list').value=index;
    const n=clamp(l?.angle??45);
    $('net-angle').value=$('net-slider').value=n;
    $('net-stiffness').value=l?.stiffness??.85;
    $('net-radius').value=l?.radius??25;
    $('net-lock').textContent=l?.locked?'Mở khóa':'Khóa góc';
    $('net-lock').disabled=!alive||!!op;
    $('net-divide').hidden=!alive||!!op||l.locked||creaseParts(net,index).length<2;
    $('net-list').disabled=!l||!!op;
    for(const id of ['net-angle','net-slider','net-radius','net-stiffness','net-open-one'])$(id).disabled=!!l?.locked||!alive||!!op?.splitId||!!op&&!['crease','foldGroup'].includes(op.type);
    for(const id of ['net-flat','net-full','net-level'])$(id).disabled=!alive||!!op&&op.type!=='foldGroup';
    if(!op)level();
  }
  function level(){
    const ids=$('net-group').value==='selected'?groupIds():null;
    const ratios=(net?.lines||[]).filter((p,i)=>!p.locked&&net.actual[i]!=null&&p.rest&&(!ids||ids.has(p.id)))
      .map(p=>Math.round(100*p.angle/p.rest));
    const n=ratios[0]??0;
    $('net-level').value=n;
    $('net-percent').textContent=ratios.every(r=>r===n)?n+'%':'Nhiều mức';
  }
  function visibleTraces(){
    const traces=(cut||live)?.traces||[];
    return lossPanel===null?traces:traces.filter(t=>t.id===lossPanel);
  }
  function show(){
    if(!active||!net)return;
    const l=line(),actual=net.actual[index];
    const traces=visibleTraces(),paint=painting();
    if(after)api.show(afterPose,{guides:false});
    else api.show(net,{line:mode==='pull'?index:-1,panels,traces,paint:paint?pigment():null,wire:$('net-wire').checked,heat:!traces.length&&$('net-heat').checked,guides:$('net-guides').checked,
      rims:$('net-rims').checked&&(mode==='pull'||mode==='draw'||op?.type==='foldGroup')});
    $('net-stats').textContent=net.lines.length+' nếp · '+net.faces.length+' mặt · '+net.tris.length+' tam giác';
    $('net-selection').textContent=panels.length?'Mặt đã chọn · '+panels.map(k=>k+1).join(', '):'';
    $('net-readout').textContent=paint?'Làm đầy nét':mode==='cut'||stroke?'Cắt trên giấy':
      l?'Đích '+clamp(l.angle)+'° · Thực '+(actual==null?'—':clamp(actual)+'°'):'Chưa có nếp';
    const flags=[];
    if(net.hits.length)flags.push('Xuyên giấy · '+net.hits.length+' tam giác');
    if(mode==='pull'&&net.peak>.015)flags.push('Giãn mép tối đa '+(net.peak*100).toFixed(1)+'%');
    if(mode==='pull'&&actual!=null&&Math.abs(actual-l.angle)>5)flags.push('Nếp bị giữ');
    const split=$('net-cut-kind').value==='split';
    $('net-after').hidden=!cut||paint;
    $('net-apply').textContent=paint?'Tô màu':'Áp dụng';
    $('net-after').disabled=waiting;
    $('net-after').setAttribute('aria-pressed',String(after));
    $('net-after').textContent=after?'Xem nét cắt':split?'Xem phần ngoài':'Xem sau cắt';
    let hint=op?'Xem trước · Áp dụng để lưu, Esc để hủy':messages[mode];
    if(cut||live){
      const mask=cut||live;
      const label=lossPanel===null?mask.layers.length+' mặt':'Mặt '+(lossPanel+1);
      const area=lossPanel===null?surface(mask.regions):surface(traces.map(t=>t.rings));
      $('net-readout').textContent=label+' · '+Number(area.toFixed(2)).toLocaleString('vi-VN')+' mm²';
      hint=after?'Hình sau cắt · Kéo để xoay · Chưa áp dụng':lossPanel!==null?
        'Đang xem riêng một mặt · Áp dụng vẫn '+(paint?'tô ':'cắt ')+mask.layers.length+' mặt':paint?
        'Xem trước màu · Giữ nguyên diện tích giấy':
        (split?'Vùng gạch đỏ sẽ được tách riêng':'Vùng gạch đỏ sẽ bị loại')+' · '+(live?'Đang vẽ':'Chưa áp dụng');
    }
    text([...flags,waiting?'Đang tính…':hint].join(' · '),!!flags.length);
    $('net-apply').disabled=waiting||!op;
    $('net-cancel').disabled=!op&&!waiting&&!stroke;
    api.overlay();
  }
  function clear(){
    session++;
    for(const p of $('net-pen').children)p.removeAttribute('d');
    revision++;clearTimeout(timer);queued=null;gesture=null;op=null;cut=null;lossPanel=null;waiting=false;
    stroke=afterPose=live=null;after=false;$('net-after').hidden=true;
    $('net-loss').replaceChildren();$('net-level').value=100;$('net-percent').textContent='100%';
    $('net-apply').disabled=$('net-cancel').disabled=true;
  }
  function cancel(){
    const next=op?.type==='crease'&&!op.splitId?'draw':mode;
    clear();net=base;index=Math.max(0,Math.min(index,(net?.lines.length||0)-1));
    modeTo(next);
    inputs();show();
  }
  async function pump(){
    if(running||!queued)return;
    running=true;
    const request=queued;queued=null;
    try{
      const result=await compute('network',request.data,request.id);
      if(!active)return;
      if(request.id!==revision){
        // Show the last available drag sample while newer input is queued.
        // Only the final, fully relaxed pose can enable Apply.
        if(queued&&queued.session===request.session&&request.data.fast&&request.data.state===source){
          net=result;show();
        }
        return;
      }
      base??=result;
      net=result;waiting=request.data.fast;
      if(!gesture)inputs();
      show();
    }catch(e){
      if(request.id===revision){
        cancel();text(e.message,true);
      }
    }finally{running=false;pump();}
  }
  function preview(value,fast=false){
    clearTimeout(timer);
    op=value;waiting=true;
    $('net-apply').disabled=true;$('net-cancel').disabled=false;
    queued={id:++revision,session,data:{op:value,state:source,fast}};
    pump();
    if(fast)timer=setTimeout(()=>{if(op===value)preview(value);},110);
  }
  function reset(state){
    const chosen=line()?.id;
    source=state;panels=[];clear();net=base=state.net;
    const pin=document.querySelector('[data-net=pin]');
    pin.disabled=!net;
    pin.title=net?'Ghim mặt hoặc đỉnh':'Áp dụng nếp đầu tiên trước khi ghim';
    index=net?.lines.findIndex((l,i)=>l.id===chosen&&net.actual[i]!=null)??-1;
    if(index<0)index=Math.max(0,net?.actual.findLastIndex(a=>a!=null)??0);
    $('net-group').value='one';
    modeTo(net?.lines.length?'pull':'draw');
    inputs();
    if(!net){
      queued={id:revision,data:{op:{type:'crease',lines:[]},state,fast:false}};
      pump();
    }else show();
  }
  function toggle(on){
    active=on;
    document.body.classList.toggle('net-mode',on);
    for(const id of ['net-panel','net-tools','net-info','net-actions'])$(id).hidden=!on;
    $('net-open').setAttribute('aria-pressed',String(on));
    $('net-open').textContent=on?'← Công cụ thường':'Mạng nếp 3D';
    if(on){
      $('net-depth').value=$('layer-mode').value;
      reset(api.state());
    }
    else{clear();source=null;net=base=null;api.overlay();}
  }
  $('net-open').onclick=async()=>{
    if(active){toggle(false);api.restore();return;}
    if(!await api.start())return;
    toggle(true);
  };
  function sync(state,enabled,learning,docId){
    const changed=doc!==docId;
    doc=enabled&&!learning?docId:undefined;
    if(changed)$('net-depth').value=$('layer-mode').value;
    $('net-open').disabled=learning;
    if(!enabled||learning||state.folds?.length){
      if(active)toggle(false);
      return;
    }
    if(changed&&active&&!state.net)toggle(false);
    if(state.net&&!active&&changed)toggle(true);
    else if(active&&state!==source)reset(state);
  }
  function angle(n,fast=false,anchor){
    if(!line()||net.actual[index]==null||line().locked||!Number.isFinite(n)||op?.splitId)return;
    const update={id:line().id,angle:clamp(n),stiffness:+$('net-stiffness').value,radius:Math.min(500,Math.max(1,+$('net-radius').value))};
    $('net-slider').value=update.angle;
    if(document.activeElement!==$('net-angle'))$('net-angle').value=update.angle;
    if(op?.type==='crease'){
      preview({...op,...(anchor?{anchor}:{}),lines:[{...op.lines[0],...update}]},fast);return;
    }
    const targets=groupIds();
    const changes=base.lines.filter((l,i)=>targets.has(l.id)&&!l.locked&&base.actual[i]!=null).map(l=>l.id===update.id?update:
      {id:l.id,angle:clamp(l.angle+update.angle-base.lines[index].angle)});
    if(!changes.length)return text('Chọn ít nhất một mặt có nếp mở khóa.',true);
    preview({type:'foldGroup',changes,...(anchor?{anchor}:{})},fast);
  }
  function groupIds(){
    if($('net-group').value==='selected')return new Set(net.links.filter(e=>e.line>=0&&
      (panels.includes(net.panels[e.left])||panels.includes(net.panels[e.right]))).map(e=>net.lines[e.line].id));
    return new Set(($('net-group').value==='all'?net.lines:[line()]).map(l=>l.id));
  }
  function group(n){
    if(!base?.lines.length)return;
    if($('net-group').value==='one')$('net-group').value='all';
    $('net-level').value=n;$('net-percent').textContent=n+'%';
    const ids=groupIds();
    const changes=base.lines.filter((l,i)=>ids.has(l.id)&&!l.locked&&base.actual[i]!=null).map(l=>({id:l.id,angle:l.rest*n/100}));
    if(changes.length)preview({type:'foldGroup',changes},true);
    else text('Chọn ít nhất một nếp mở khóa.',true);
  }
  $('net-level').oninput=e=>group(+e.target.value);
  $('net-group').onchange=level;
  $('net-flat').onclick=()=>group(0);
  $('net-full').onclick=()=>group(100);
  $('net-list').onchange=e=>{index=+e.target.value;inputs();modeTo('pull');show();};
  $('net-lock').onclick=()=>preview({type:'lockAngle',id:line().id,locked:!line().locked});
  $('net-divide').onclick=()=>{
    const l=line(),parts=creaseParts(net,index);
    const lines=parts.map(({a,b})=>({id:api.id(),a,b,angle:l.angle,radius:l.radius,stiffness:l.stiffness}));
    index=net.lines.length-1;
    preview({type:'crease',lines,splitId:l.id});
  };
  $('net-slider').oninput=e=>angle(+e.target.value,true);
  $('net-angle').onchange=e=>angle(e.target.valueAsNumber);
  $('net-radius').onchange=$('net-stiffness').oninput=()=>angle(+$('net-angle').value,true);
  $('net-open-one').onclick=()=>{$('net-group').value='one';angle(0);};
  $('net-finish').onclick=()=>api.finish();
  for(const id of ['net-heat','net-guides','net-wire','net-rims'])$(id).onchange=show;
  for(const btn of document.querySelectorAll('[data-net]'))btn.onclick=()=>{
    const next=btn.dataset.net;
    if(stroke&&onSurface(next)){
      const switching=stroke.mode!==next;
      stroke.mode=next;
      modeTo(next);
      if(switching){
        if(next==='paint'){
          $('net-ink-kind').value='stroke';
          $('net-brush').hidden=$('net-round').parentElement.hidden=false;
          $('net-ink-depth').value=$('net-depth').value;
        }
        finishKnife(stroke);
      }else show();
      return;
    }
    if(stroke&&next!=='orbit')cancel();
    else if(op&&next!==mode&&next!=='orbit'&&!(next==='pull'&&['crease','foldGroup'].includes(op.type)))cancel();
    modeTo(next);show();
  };
  $('net-cancel').onclick=cancel;
  $('net-apply').onclick=async()=>{
    if(!op||waiting)return;
    const current=op;
    $('net-apply').disabled=true;
    if(current.type==='surfaceCut'){
      const command=source.net?current:{...current,type:'profile'};
      if($('net-cut-kind').value==='split')await api.splitCut({inside:{...command,keep:'inside'},outside:{...command,keep:'outside'}});
      else if($('net-cut-kind').value==='slit')await api.cut(command);
      else await api.commit(command);
    }else await api.commit(current);
    if(op===current)$('net-apply').disabled=false;
  };
  function stamp(a,b){
    if(distance(a,b)<.2)return;
    const l={id:api.id(),a,b,angle:45,stiffness:.85,radius:25};
    index=base.lines.length;
    modeTo('pull');$('net-group').value='one';
    preview({type:'crease',lines:[l]});
  }
  function select(hit){
    const panel=net.panels[hit.index];
    panels=panels.includes(panel)?panels.filter(k=>k!==panel):[...panels,panel];
    level();
    show();
  }
  function begin(e,hit){
    if(!hit||!net||mode==='orbit'||after)return false;
    if(waiting&&!gesture)return true;
    if((op||stroke)&&mode!=='pull')cancel();
    const {uv,index:k}=hit;
    if(mode==='select'||mode==='pull'&&e.shiftKey){select(hit);return true;}
    if(mode==='pin'){
      const kind=$('net-pin-kind').value;
      const ids=verticesAt(net,uv,kind);
      const fixed=!net.pins.some(p=>p.kind===kind&&verticesAt(net,p.at,p.kind).every(i=>ids.includes(i)));
      preview({type:'pin',kind,at:uv,fixed});return true;
    }
    if(mode==='draw'){gesture={mode,start:uv,end:uv,screen:[[e.clientX,e.clientY]]};return true;}
    if(onSurface(mode)){
      gesture={mode,plane:blade(net,k,hit.point,hit.side),path:[[0,0]],start:uv,end:uv,screen:[[e.clientX,e.clientY]],
        motion:[[e.clientX,e.clientY]],samples:[sensor(e)]};return true;
    }
    if(mode==='pull'&&net.lines.length){
      if(!op){
        const candidates=networkCreases(net);
        let best=Infinity;
        for(const c of candidates){
          const d=segmentDistance(uv,c.a,c.b);
          if(d<best){index=c.line;best=d;}
        }
        inputs();show();
      }
      if(!line()||net.actual[index]==null){text('Nếp đã bị cắt đứt. Hãy vẽ nếp mới.',true);return true;}
      if(line().locked){text('Mở khóa góc để kéo nếp này.',true);return true;}
      const l=line(),sign=Math.sign(cross(l.a,l.b,uv));
      const other=net.tris.find(t=>t.every(i=>cross(l.a,l.b,net.uv[i])*sign<=1e-6));
      const anchor=other?.reduce((p,i)=>add(p,scale(net.uv[i],1/3)),[0,0]);
      gesture={mode,y:e.clientY,n:l.angle,anchor};
      return true;
    }
    return false;
  }
  function bladeRequest(g){
    const paint=g.mode==='paint',kind=$('net-cut-kind').value,closed=!paint&&kind!=='slit';
    const path=simplify(g.path,.15,512);
    return {net,plane:g.plane,path,closed,width:+$('net-width').value,selected:panels,mode:$(paint?'net-ink-depth':'net-depth').value,
      ...(paint?{brush:pen.value,flow:flowProfile(g.motion,g.samples,1)}:{}),
      removeOutside:!paint&&kind==='inside',fill:paint?$('net-ink-kind').value:null,roundness:paint?+$('net-round').value:0};
  }
  async function sampleKnife(g){
    // Bound work during a stroke. Only the release sample can become a command.
    if(liveBusy||g.path.length<2||performance.now()<(g.nextSample||0))return;
    liveBusy=true;g.nextSample=performance.now()+90;
    try{
      const sample=await compute('blade',bladeRequest(g),revision);
      if(gesture===g){live=sample;show();}
    }catch{
      if(gesture===g&&live){live=null;show();}
    }finally{liveBusy=false;}
  }
  function focusPanel(panel){
    after=false;
    lossPanel=lossPanel===panel?null:panel;
    for(const item of $('net-loss').children)item.setAttribute('aria-pressed',String(item.dataset.panel===String(lossPanel)));
    show();
  }
  function finishKnife(g){
    stroke=g;live=cut=op=lossPanel=afterPose=null;after=false;
    const id=++revision;waiting=true;
    $('net-loss').replaceChildren();show();
    compute('blade',bladeRequest(g),id).then(result=>{
      if(id!==revision)return;
      cut=result;waiting=false;
      op=g.mode==='paint'?{type:'paint',regions:cut.regions,...pigment()}:
        {type:'surfaceCut',regions:cut.regions,keep:'outside',note:'Cắt vuông góc tại điểm đầu trên '+cut.layers.length+' mặt.'};
      const choices=cut.layers.length>1?[null,...cut.layers]:cut.layers;
      $('net-loss').replaceChildren(...choices.map(panel=>{
        const b=document.createElement('button');
        b.textContent=panel===null?'Tất cả':'Mặt '+(panel+1);
        b.dataset.panel=String(panel);
        b.setAttribute('aria-pressed',String(panel===null));
        b.onclick=()=>focusPanel(panel);
        return b;
      }));
      show();
    }).catch(e=>{
      if(id!==revision)return;
      waiting=false;show();text(e.message,true);
      $('net-cancel').disabled=false;
    }).finally(()=>{
      if(id===revision)for(const p of $('net-pen').children)p.removeAttribute('d');
    });
  }
  $('net-after').onclick=async()=>{
    if(waiting||!cut)return;
    const id=revision;
    if(!afterPose){
      waiting=true;show();
      try{
        const value=await compute('cutPose',{state:{...source,net},op},id);
        if(id!==revision)return;
        afterPose=value;
      }catch(e){
        if(id===revision){waiting=false;show();text(e.message,true);}
        return;
      }
      waiting=false;
    }
    after=!after;
    if(after)lossPanel=null;
    for(const b of $('net-loss').children)b.setAttribute('aria-pressed',String(b.dataset.panel==='null'));
    show();
  };
  for(const id of ['net-ink-color','net-ink-opacity','net-ink-side'])$(id).oninput=()=>{
    $('net-ink-percent').textContent=$('net-ink-opacity').value+'%';
    if(op?.type==='paint')op={...op,...pigment()};
    show();
  };
  $('net-round').oninput=()=>{
    $('net-round-value').textContent=$('net-round').value+'%';
    if(stroke)finishKnife(stroke);
  };
  for(const id of ['net-cut-kind','net-depth','net-width','net-ink-kind','net-ink-depth'])$(id).onchange=()=>{
    if(id==='net-ink-kind')$('net-brush').hidden=$('net-round').parentElement.hidden=$('net-ink-kind').value!=='stroke';
    if(id==='net-depth')$('layer-mode').value=$('net-depth').value;
    if(stroke)finishKnife(stroke);
  };
  function pointer(type,e,hit,ray){
    if(!active)return false;
    if(type==='down')return begin(e,hit);
    if(!gesture)return false;
    if(type==='cancel'){cancel();return true;}
    const g=gesture,done=type==='up';
    if(g.screen&&ray){
      const r=$('net-pen').getBoundingClientRect();
      if(g.mode==='draw')g.screen.length=1;
      g.screen.push([e.clientX,e.clientY]);
      const d=g.screen.map(([x,y],i)=>(i?'L':'M')+(x-r.x)+' '+(y-r.y)).join('');
      const [halo,ink,closing]=$('net-pen').children,knife=onSurface(g.mode);
      const closed=g.mode==='paint'?$('net-ink-kind').value!=='stroke':knife&&$('net-cut-kind').value!=='slit';
      for(const p of [halo,ink])p.setAttribute('d',done&&!knife?'':d);
      const color=g.mode==='paint'?pigment().color:knife?'#ba073e':'#006d68';
      ink.setAttribute('stroke',color);closing.setAttribute('stroke',color);
      ink.setAttribute('fill',closed?color+'25':'none');
      closing.setAttribute('d',closed?'M'+[e.clientX-r.x,e.clientY-r.y]+'L'+[g.screen[0][0]-r.x,g.screen[0][1]-r.y]:'');
    }
    if(hit)g.end=hit.uv;
    if(g.mode==='pull'){
      if(Math.abs(g.y-e.clientY)>1)angle(g.n+(g.y-e.clientY)*.8,!done,g.anchor);
    }else if(onSurface(g.mode)){
      const {origin,u,v,n}=g.plane,den=dot(ray.direction,n);
      if(Math.abs(den)>.01){
        const q=sub(add(ray.origin,scale(ray.direction,dot(sub(origin,ray.origin),n)/den)),origin);
        const p=[dot(q,u),dot(q,v)];
        if(distance(g.path.at(-1),p)>.15){
          g.path.push(p);g.motion.push([e.clientX,e.clientY]);g.samples.push(sensor(e));
        }
      }
      if(done)finishKnife(g);else sampleKnife(g);
    }else if(done)stamp(g.start,g.end);
    if(done)gesture=null;
    api.overlay();return true;
  }
  function overlay(scale){
    if(!active||!net)return '';
    const paths=networkCreases(net).map(({a,b,line:i})=>{
      const l=net.lines[i],color=i===index?'#008376':l.locked?'#4d5968':l.angle<0?'#7c32d4':l.angle?'#165dcc':'#607788';
      return '<path d="M'+a+'L'+b+'" stroke="white" stroke-width="'+5*scale+'"/><path d="M'+a+'L'+b+'" stroke="'+color+'" stroke-dasharray="'+(l.angle<0?'8 3 2 3':'7 3')+'" vector-effect="non-scaling-stroke" stroke-width="2.5"/>';
    });
    if($('net-rims').checked&&['pull','draw'].includes(mode))paths.push(foldedRims(source,source));
    if(gesture?.mode==='draw')paths.push('<path d="M'+gesture.start+'L'+gesture.end+'" stroke="#008374" stroke-width="'+scale*3+'"/>');
    for(const p of net.pins)paths.push('<circle cx="'+p.at[0]+'" cy="'+p.at[1]+'" r="'+scale*5+'" fill="#263457"/>');
    if(cut||live){
      const mask=cutPaths(visibleTraces(),[],false);
      paths.push(painting()?paintMarkup(mask,pigment()):cutMarkup('pattern',mask,scale));
    }
    return '<g pointer-events="none">'+paths.join('')+'</g>';
  }
  const board=$('editor');
  let contact=null;
  for(const type of ['down','move','up','cancel'])board.addEventListener('pointer'+type,e=>{
    if(!active||!net||type==='down'&&e.button!==0||type!=='down'&&contact!==e.pointerId)return;
    e.stopImmediatePropagation();
    if(onSurface(mode)||mode==='orbit')return;
    const uv=api.point(e),index=locateTriangle(net,uv);
    if(type==='down'){contact=e.pointerId;board.setPointerCapture(contact);}
    pointer(type,e,index>=0||mode==='draw'?{uv,index}:null);
    if(type==='up'||type==='cancel')contact=null;
  },true);
  return {sync,toggle,pointer,overlay,cancel,get hint(){return boardHint();},get active(){return active;},get busy(){return !!op||!!stroke||waiting||!!gesture;}};
}
