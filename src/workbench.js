import {area,applyMatrix,pathData} from './geometry.js';
import {compute} from './tasks.js';
import {signedAngle,faceId,projected} from './space.js';
import {params,material} from './cloth.js';

const $=id=>document.getElementById(id);
const checked=id=>$(id).checked;
const value=id=>$(id).value;
const stops=[-180,-135,-120,-90,-60,-45,-30,-15,0,15,30,45,60,90,120,135,180];

export function workbench(api) {
  let enabled=false,scene,model,token=0,documentId,ids=[],plane='',projectionCache,options=material('origami');
  let affected=[],warning=[],alert='',selected='',angleMode=false,adjust,angle,session,lastTime=0,showingDraft=false;
  const hidden=new Set(),locked=new Set(),included=new Set();
  function settings() {
    return {hidden,selected,warning,affected,quality:value('quality'),bg:value('scene-bg'),ortho:checked('orthographic'),axes:checked('show-axes'),
      gap:+value('layer-gap'),pick:value('pick-mode'),angleTool:angleMode};
  }
  function update(){
    if(enabled&&model)scene.options(settings());
    $('metrics').hidden=!checked('show-metrics');
  }
  function hint(text='') {
    $('space-hint').classList.toggle('danger',!!alert);
    $('space-hint').textContent=[alert,text].filter(Boolean).join(' · ')||
      (checked('soft-mode')?'Kéo để uốn · Shift + bấm để ghim':angleMode?'Kéo giấy lên xuống để chỉnh góc':'Kéo để xoay · Chọn một mặt để đặt bàn cắt');
  }
  function stats({fps,p95,triangles,faces,mb,frames}) {
    $('metrics').dataset.frames=frames;
    $('metrics').textContent=`${fps} FPS · P95 ${p95} ms · ${triangles} tam giác · ${faces} mặt · ${lastTime} ms tính${mb?' · '+mb+' MB JS':''}`;
  }
  function fields() {
    params.forEach(k=>$('mat-'+k).value=options[k]);
  }
  const labels=['Độ dày (mm)','Định lượng (g/m²)','Độ cứng','Giảm chấn','Trọng lực (m/s²)','Độ nhám'];
  params.forEach((key,i)=>{
    const label=document.createElement('label');label.className='field';label.textContent=labels[i];
    const input=document.createElement('input');
    Object.assign(input,{id:'mat-'+key,type:'number',min:[.01,10,0,0,0,0][i],max:[3,500,1,1,30,1][i],step:'any',required:true});
    input.onchange=()=>{
      if(!input.reportValidity())return;
      options[key]=input.valueAsNumber;refresh();
    };
    label.append(input);$('material-fields').append(label);
  });
  $('paper-type').onchange=()=>{options=material(value('paper-type'));fields();refresh();};
  $('material-save').onclick=()=>api.material({...options});
  function choose(id,text='') {
    selected=plane=id;projectionCache=null;highlightCache=null;
    $('work-plane').value=id;
    update();api.redraw();
    hint(id?'Mặt '+(ids.indexOf(id)+1)+(text?' · '+text:''):'');
  }
  $('work-plane').onchange=()=>choose(value('work-plane'));
  $('layer-mode').onchange=()=>{api.redraw();buildLayers();};
  function buildLayers(){
    const list=$('layer-list');
    $('layer-count').textContent=ids.length;
    list.replaceChildren();$('work-plane').replaceChildren(new Option('Mặt phẳng gốc',''));
    for(const [i,id] of ids.entries()) {
      const name='Mặt '+(i+1);
      $('work-plane').add(new Option(name,id));
      const row=document.createElement('div');
      const target=document.createElement('input');target.type='checkbox';target.checked=included.has(id);
      target.hidden=value('layer-mode')!=='checked';target.setAttribute('aria-label','Cắt '+name);
      target.onchange=()=>{if(target.checked)included.add(id);else included.delete(id);api.redraw();};
      const button=document.createElement('button');button.textContent=name;button.onclick=()=>choose(id);
      row.append(target,button);
      for(const [set,on,off] of [[hidden,'Hiện','Ẩn'],[locked,'Mở','Khóa']]) {
        const toggle=document.createElement('button');
        toggle.textContent=set.has(id)?on:off;
        toggle.setAttribute('aria-label',toggle.textContent+' '+name);
        toggle.setAttribute('aria-pressed',String(set.has(id)));
        toggle.onclick=()=>{
          if(set.has(id))set.delete(id);else set.add(id);
          buildLayers();update();api.redraw();
        };
        row.append(toggle);
      }
      list.append(row);
    }
    $('work-plane').value=plane;
  }
  function layerInfo(folding=false) {
    const config={};
    if(plane)config.plane=plane;
    const mode=value('layer-mode');
    if(locked.size||mode==='checked') {
      config.targets=ids.filter(id=>!locked.has(id)&&(mode!=='checked'||included.has(id)));
      if(!config.targets.length)throw new Error('Chọn ít nhất một mặt giấy đã mở khóa.');
    }
    if(!folding&&mode==='first')config.front=true;
    return config;
  }
  function board(state) {
    if(!plane&&!state.pieces.some(p=>p.pose))return state;
    if(!projectionCache||projectionCache.source!==state)projectionCache={source:state,view:projected(state,plane)};
    projectionCache.view.paper=state.paper;return projectionCache.view;
  }
  function detect(state,op) {
    const current=++token,time=performance.now();
    compute('contact',{state,op},current).then(result=>{
      if(current!==token||!enabled)return;
      lastTime=Math.round(performance.now()-time);
      warning=result.ids;scene.contacts(result.contacts);
      alert=warning.length?'Xuyên giấy'+(result.angle!==undefined?' từ '+result.angle+'°':'')+' · Mặt '+warning.map(id=>ids.indexOf(id)+1).join(', '):'';
      hint();update();
    }).catch(e=>{if(current===token)hint(e.message);});
  }
  function setAngle(n) {
    angle=n;$('bend-slider').value=n;$('bend-value').value=n;
  }
  function changeAngle(n,snap=true) {
    if(n===undefined)return angle;
    if(!session||!enabled)return;
    n=Math.min(180,Math.max(-180,Math.round(n*10)/10));
    if(snap)n=stops.find(v=>Math.abs(v-n)<1.6)??n;
    try{
      if(!adjust) {
        $('soft-mode').checked=false;
        adjust=scene.folding(session.before,session.op);
      }
      setAngle(n);adjust(n);
      $('bend-apply').disabled=n===signedAngle(session.op);
      const ref=session;
      clearTimeout(session.timer);
      session.timer=setTimeout(()=>{if(session===ref)detect(ref.before,{...ref.op,angle:n});},120);
    }catch(e){api.error(e);}
  }
  function disableAngle() {
    angleMode=false;adjust=null;session=null;
    $('bend-drag').setAttribute('aria-pressed','false');
    $('bend-apply').disabled=true;$('space-angle').hidden=true;
  }
  function refresh(reset=false) {
    if(!enabled||!scene)return;
    const {lesson,states,learning}=api.read(),i=lesson.cursor,op=lesson.operations[i-1];
    model=states[i];disableAngle();alert='';warning=[];affected=[];showingDraft=false;
    try {
      const canAdjust=op?.type==='fold'&&!op.disabled&&!learning;
      $('space-angle').hidden=!canAdjust||checked('soft-mode');
      scene.set(model,options,reset);
      if(canAdjust) {
        session={before:states[i-1],op};
        setAngle(signedAngle(op));
        detect(session.before,op);
      } else if(model.pieces.some(p=>p.pose))detect(model);
      else token++;
      update();hint();
      if(checked('soft-mode'))scene.soften(true,+value('soft-grid'));
    }catch(e){api.error(e);}
  }
  function sync() {
    const {lesson,states,doc,learning}=api.read(),state=states[lesson.cursor];
    if(documentId!==doc) {
      documentId=doc;model=null;
      plane=selected='';projectionCache=null;
      hidden.clear();locked.clear();included.clear();$('layer-mode').value='all';
      $('soft-mode').checked=false;options=lesson.material?{...lesson.material}:material('origami');fields();
    }
    const names=[...new Set(state.pieces.map(faceId))];
    if((plane&&!names.includes(plane))||(!plane&&projectionCache?.source!==state)){
      plane=selected='';
      if(state.pieces.some(p=>p.pose)&&!projected(state).pieces.length)plane=names.at(-1);
      projectionCache=null;
    }
    for(const set of [hidden,locked,included])for(const id of set)if(!names.includes(id))set.delete(id);
    if(names.join('/')!==ids.join('/')||documentId!==lastLayerDoc){ids=names;lastLayerDoc=documentId;buildLayers();}
    $('layer-panel').hidden=learning||(!enabled&&ids.length<2);
    $('new-angle').disabled=learning;
    $('material-save').disabled=learning;
    if(enabled&&scene&&(model!==state||model.paper.front!==sessionColor||learning!==lastLearning||showingDraft)){
      refresh(true);sessionColor=state.paper.front;lastLearning=learning;
    }
  }
  let sessionColor,lastLearning,lastLayerDoc;
  async function toggle(on) {
    if(on&&!scene) {
      try{
        $('mode-space').disabled=true;
        const {createScene}=await import('./scene.js');
        scene=createScene($('space-wrap'),{stats,pick:choose,angle:changeAngle,lost:()=>{toggle(false);api.error(new Error('Đã mất kết nối GPU. Bản 2D vẫn được giữ.'));}});
      }catch(error){api.error(new Error('Không mở được WebGL2. '+error.message));return;}
      finally{$('mode-space').disabled=false;}
    }
    enabled=on;token++;model=null;disableAngle();
    $('layer-panel').open=on;
    document.body.classList.toggle('space-on',on);
    document.body.classList.remove('space-wide','expanded');
    $('space-wrap').hidden=!on;
    for(const [id,active] of [['mode-flat',!on],['mode-space',on]]) {
      $(id).classList.toggle('selected',active);$(id).setAttribute('aria-pressed',String(active));
    }
    if(!on){$('soft-mode').checked=false;plane=selected='';projectionCache=null;$('work-plane').value='';}
    $('expand-editor').setAttribute('aria-pressed','false');
    scene?.show(on);
    api.mobile(on&&matchMedia('(max-width:720px)').matches);
    sync();api.redraw();
  }
  $('mode-space').onclick=()=>toggle(true);$('mode-flat').onclick=()=>toggle(false);
  $('scene-options').onclick=()=>$('scene-dialog').showModal();
  $('camera-view').onchange=()=>scene.view(value('camera-view'));
  $('reset-camera').onclick=()=>{$('camera-view').value='iso';scene.view();};
  $('expand-space').onclick=()=>document.body.classList.toggle('space-wide');
  $('glb').onclick=async()=>{try{api.download(await scene.glb(),'glb');}catch(e){api.error(e);}};
  $('photo').onclick=async()=>api.download(await scene.capture(),'png');
  for(const id of ['show-axes','show-metrics','scene-bg','quality','orthographic','layer-gap','pick-mode'])$(id).oninput=update;
  for(const id of ['soft-mode','soft-grid'])$(id).onchange=()=>refresh(true);
  $('stops').replaceChildren(...stops.map(v=>new Option(String(v),v)));
  $('bend-slider').oninput=e=>changeAngle(e.target.valueAsNumber);
  $('bend-value').oninput=e=>{if(e.target.checkValidity()&&e.target.value!=='')changeAngle(e.target.valueAsNumber,false);};
  $('bend-apply').onclick=()=>{if(session)api.replaceFold(angle);};
  $('bend-reset').onclick=()=>refresh(true);
  $('bend-drag').onclick=()=>{
    angleMode=!angleMode;$('bend-drag').setAttribute('aria-pressed',String(angleMode));update();hint();
  };
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!document.querySelector('dialog[open]')) {
      if(adjust)refresh(true);else document.body.classList.remove('space-wide');
    }
  });
  let highlightCache;
  function highlight(snapshot){
    if(!selected)return '';
    if(highlightCache?.snapshot===snapshot&&highlightCache.id===selected)return highlightCache.markup;
    const d=snapshot.pieces.filter(p=>faceId(p)===selected).map(p=>pathData(p.polygon.map(q=>applyMatrix(p.matrix,q)))).join('');
    const markup=`<path d="${d}" fill="#02889b" fill-opacity=".25" pointer-events="none"/>`;
    highlightCache={snapshot,id:selected,markup};return markup;
  }
  function sizes(frame) {
    const result=new Map();
    for(const p of frame.pieces)result.set(faceId(p),(result.get(faceId(p))||0)+area(p.polygon));
    return result;
  }
  return {sync,layerInfo,board,refresh,toggle,highlight,get active(){return enabled;},
    preview(snapshot) {
      if(!enabled||!scene||adjust||checked('soft-mode'))return;
      if(!snapshot){if(showingDraft)refresh(false);return;}
      showingDraft=true;
      try{
        const start=sizes(model),end=sizes(snapshot);
        affected=ids.filter(id=>start.get(id)-(end.get(id)||0)>.000001);
        scene.set(snapshot,options,false);update();
        hint('Cắt mặt '+affected.map(id=>ids.indexOf(id)+1).join(', ')+' · Chưa áp dụng');
      }catch(e){hint(e.message);}
    },
    animate(before,op,after,reverse){
      if(enabled&&!checked('soft-mode'))try{scene.animate(before,op,after,reverse);}catch(e){hint(e.message);}
    }};
}
