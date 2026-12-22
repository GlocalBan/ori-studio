import {joints,prepareTurn,pleatMotion} from './joints.js';
import {area} from './geometry.js';
import {compute} from './tasks.js';
import {faceId,projected} from './space.js';
import {params,material} from './cloth.js';
import {networkEditor} from './network-editor.js';

const $=id=>document.getElementById(id);
const checked=id=>$(id).checked;
const value=id=>$(id).value;
const stops=[-180,-135,-120,-90,-60,-45,-30,-15,0,15,30,45,60,90,120,135,180];

export function workbench(api) {
  let enabled=false,scene,model,token=0,documentId,ids=[],plane='',projectionCache,options=material('origami');
  let affected=[],warning=[],alert='',selected='',angleMode=false,angle,lastTime=0,showingDraft=false;
  const hidden=new Set(),locked=new Set(),included=new Set();
  let mode='orbit',current,choices=[],joint=null,turning=false,picking=false,rotation,angleTimer,creating=null;
  let motion,level=null,playFrame=0,resumeTarget=null;
  const network=networkEditor({...api,state:()=>current,show:(net,opts)=>scene.previewNetwork(net,opts),
    async start(){
      if(api.read().learning||api.pending())return api.error(new Error('Hoàn tất bản nháp trước khi mở mạng nếp.'));
      if(current.folds?.length&&!await api.releaseFolds())return false;
      if(turning||picking)cancelTurn();
      api.prepareNet();
      $('soft-mode').checked=false;
      await toggle(true);
      return enabled;
    },
    finish:async()=>{
      if(current.net&&!await api.releaseFolds())return;
      network.toggle(false);refresh(false);
    },
    restore:()=>{refresh(false);api.hint();}
  });
  function settings() {
    const masked=checked('solo')&&selected?new Set(ids.filter(id=>id!==selected)):hidden;
    return {hidden:masked,xray:checked('xray'),selected,warning,affected,quality:value('quality'),bg:value('scene-bg'),ortho:checked('orthographic'),axes:checked('show-axes'),
      gap:+value('layer-gap'),pick:value('pick-mode'),mode:creating||level!==null?'orbit':mode,joint:joint?.uid,
      rims:checked('map-rims')&&(turning||mode==='joint')};
  }
  function update(){
    if(enabled&&model)scene.options(settings());
    $('solo').disabled=!selected;
    $('metrics').hidden=!checked('show-metrics');
  }
  function hint(text='') {
    if(!text&&model?.net)text='Mở Mạng nếp 3D để kéo gấp hoặc cắt trên mặt cong';
    if(!text&&level!==null)text='Xem trước '+motion.ids.length+' nếp · Áp dụng để lưu một bước';
    if(!text&&!$('pleat-bar').hidden&&mode==='orbit'&&!turning)text='Kéo thanh để gấp mở '+motion.ids.length+' nếp · Kéo giấy để xoay';
    $('space-hint').classList.toggle('danger',!!alert);
    $('space-hint').textContent=[alert,text].filter(Boolean).join(' · ')||
      (checked('soft-mode')?'Kéo để uốn · Shift + bấm để ghim':creating?'Nếp mới · Chỉnh góc hoặc đổi phía rồi áp dụng':mode==='joint'?'Kéo trên mặt để tạo nếp · Kéo nút tròn để đổi góc':mode==='draw'?'Kéo trên mặt giấy để vẽ · Esc để hủy':mode==='select'?'Chọn mặt · Shift để chọn thêm · Nhấp đúp để nhìn thẳng':'Kéo để xoay · Cuộn để thu phóng · Home để căn lại');
  }
  function stats({fps,p95,triangles,faces,mb,frames,gpu}) {
    $('metrics').dataset.frames=frames;
    $('metrics').textContent=`${fps} FPS${gpu?` · GPU ${gpu} ms`:''} · P95 ${p95} ms · ${triangles} tam giác · ${faces} mặt · ${lastTime} ms tính${mb?' · '+mb+' MB JS':''}`;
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
  function choose(id,text='',multi=false) {
    if(id&&multi&&!api.pending()){
      if(value('layer-mode')!=='checked'){included.clear();if(plane)included.add(plane);}
      $('layer-mode').value='checked';
      if(included.has(id))included.delete(id);else included.add(id);
      buildLayers();update();api.redraw();hint('Đã đánh dấu '+included.size+' mặt · Shift để chọn thêm');return;
    }
    if(plane!==id&&api.pending())return hint('Hãy hoàn tất hoặc hủy nét vẽ trước khi đổi mặt.');
    if(turning)cancelTurn();
    selected=plane=id;projectionCache=null;
    $('work-plane').value=id;
    update();api.redraw();buildLayers();
    hint(id?'Mặt '+(ids.indexOf(id)+1)+(text?' · '+text:''):'');
  }
  $('work-plane').onchange=()=>choose(value('work-plane'));
  $('layer-mode').onchange=()=>{api.redraw();buildLayers();};
  $('map-rims').onchange=()=>{update();api.overlay();if(turning&&!enabled)api.previewJoint({type:'refold',foldUid:joint.uid,angle});};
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
      const button=document.createElement('button');button.textContent=name;button.setAttribute("aria-pressed",String(plane===id));button.onclick=()=>choose(id);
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
  function setMode(value){
    mode=value;angleMode=value==='joint';
    for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
    $('bend-drag').setAttribute('aria-pressed',String(angleMode));
    update();hint();
  }
  function setAngle(n){
    angle=n;
    for(const id of ['bend-slider','bend-value','joint-angle','joint-slider'])$(id).value=n;
    $('bend-apply').disabled=$('joint-apply').disabled=creating?n===0:!joint||n===joint.angle;
  }
  function mark(bad=''){
    api.mark(joint&&(turning||picking||angleMode)?joint.uid:'',picking,bad);
    $('pick-joint').setAttribute('aria-pressed',String(picking));
    if(picking||turning)$('tool-hint').textContent='Chọn nếp, chỉnh góc rồi bấm Áp dụng. Esc để hủy.';
    $('pleat-bar').inert=(turning||picking)&&level===null;
  }
  function stopPlay(target=null){
    if(playFrame)cancelAnimationFrame(playFrame);
    resumeTarget=target;
    playFrame=0;
    $('pleat-play').textContent='▶';
    $('pleat-play').setAttribute('aria-pressed','false');
    $('pleat-play').ariaLabel=$('pleat-play').title='Phát gấp mở';
  }
  function showLevel(){
    const n=level??motion?.percent;
    $('pleat-slider').value=n??100;
    $('pleat-level').textContent=n==null?'—':Math.round(n)+'%';
    $('pleat-slider').setAttribute('aria-valuetext',n==null?'Góc tùy chỉnh':Math.round(n)+'% góc mẫu');
    $('pleat-apply').disabled=level===null||motion.matches(level);
    $('pleat-cancel').disabled=level===null;
    $('space-angle').inert=level!==null;
  }
  function previewPleat(n){
    if(!motion||!enabled||api.pending()||api.read().learning||checked('soft-mode')||((turning||picking)&&level===null))return;
    if(level===n)return;
    if(level===null){
      api.pause();level=n;turning=true;
      update();
    }
    if(alert||warning.length){
      alert='';warning=[];scene.contacts([]);update();
    }
    level=n;
    showLevel();
    const sample=motion.at(n);
    scene.pleat(sample);
    clearTimeout(angleTimer);token++;
    angleTimer=setTimeout(()=>detect(sample.snapshot()),140);
    hint();
  }
  $('pleat-slider').oninput=e=>{stopPlay();previewPleat(e.target.valueAsNumber);};
  $('pleat-flat').onclick=()=>{stopPlay();previewPleat(0);};
  $('pleat-full').onclick=()=>{stopPlay();previewPleat(100);};
  $('pleat-play').onclick=()=>{
    if(playFrame)return stopPlay(resumeTarget);
    const from=level??motion.percent??100,to=resumeTarget??(from>=50?0:100);
    resumeTarget=to;
    previewPleat(from);
    const start=performance.now();
    $('pleat-play').textContent='Ⅱ';
    $('pleat-play').setAttribute('aria-pressed','true');
    $('pleat-play').ariaLabel=$('pleat-play').title='Tạm dừng gấp mở';
    function tick(now){
      const t=Math.min(1,Math.max(0,(now-start)/Math.max(400,18*Math.abs(to-from))));
      previewPleat(Math.round(from+(to-from)*t*t*(3-2*t)));
      if(t<1)playFrame=requestAnimationFrame(tick);else stopPlay();
    }
    playFrame=requestAnimationFrame(tick);
  };
  $('pleat-cancel').onclick=cancelTurn;
  $('pleat-apply').onclick=async()=>{
    stopPlay();
    if(level===null||motion.matches(level))return;
    const button=$('pleat-apply');
    button.disabled=true;
    try{
      await api.commit({type:'pleat',foldUids:motion.ids,percent:level,note:'Điều chỉnh đồng thời '+motion.ids.length+' nếp, giữ nguyên màu và đường cắt.'});
    }finally{showLevel();}
  };
  function cancelTurn(){
    stopPlay();
    const wasPleat=level!==null;
    level=null;showLevel();
    clearTimeout(angleTimer);token++;turning=picking=false;rotation=null;
    $('joint-tools').hidden=true;
    if(creating){creating=null;scene.set(current,options,false);}
    if(joint)setAngle(joint.angle);
    alert='';warning=[];mark();
    if(enabled&&scene){
      scene.restore(wasPleat);
      scene.contacts([]);update();hint();
      if(wasPleat)detect(current);
    }
    api.previewJoint(null);api.hint();
  }
  function selectJoint(uid,quick=false){
    if(api.read().learning||api.pending()||checked('soft-mode'))return false;
    const next=choices.find(j=>j.uid===uid);
    if(!next)return false;
    if(turning)cancelTurn();
    joint=next;rotation=null;
    for(const id of ['joint-list','bend-list'])$(id).value=uid;
    setAngle(joint.angle);
    if(quick){picking=true;$('joint-tools').hidden=false;}
    mark();update();
    return true;
  }
  function createCrease(a,b,side=-1,n){
    if(api.read().learning||api.pending()||checked('soft-mode'))return;
    const value=Number($('new-angle').value);
    n??=value>0&&$('fold-kind').value==='mountain'?-value:value;
    try{
      const op={type:'fold',a,b,side,angle:n,kind:n<0?'mountain':'valley',...layerInfo(true)};
      const rotate=scene.folding(current,op,false);
      creating={op,rotate};turning=true;
      syncJoints(current,false);update();changeAngle(n,false);hint();
    }catch(e){api.error(e);}
  }
  $('bend-side').onclick=()=>{
    if(creating){
      const {a,b,side}=creating.op;
      createCrease(a,b,-side,angle);
    }
  };
  function changeAngle(n,snap=true){
    if(n===undefined)return angle;
    if(level!==null)return;
    if((!joint&&!creating)||!Number.isFinite(n)||api.read().learning||checked('soft-mode')||api.pending())return;
    n=Math.min(180,Math.max(-180,Math.round(n*10)/10));
    if(snap)n=stops.find(v=>Math.abs(v-n)<1.6)??n;
    try{
      if(creating){
        setAngle(n);creating.rotate(n);creating.op.angle=n;
        creating.op.kind=n<0?'mountain':'valley';
        clearTimeout(angleTimer);token++;
        angleTimer=setTimeout(()=>{if(creating)detect(current,creating.op);},120);
        return;
      }
      rotation??=prepareTurn(current,joint.uid);
      const start=!turning;
      turning=true;setAngle(n);mark();
      if(start&&enabled)update();
      if(enabled)scene.rotateJoint(rotation,n);
      else api.previewJoint({type:'refold',foldUid:joint.uid,angle:n});
      clearTimeout(angleTimer);token++;
      if(enabled)angleTimer=setTimeout(()=>detect(current,{type:'refold',foldUid:joint.uid,angle:n}),120);
    }catch(e){mark(e.blocker);api.error(e);}
  }
  function openJoint(direction){
    const match=choices.findLast(j=>j.angle&&(!direction||j.direction===direction));
    if(!match){api.error(new Error('Không còn nếp phù hợp để mở.'));return;}
    if(selectJoint(match.uid,true)){if(enabled)setMode('joint');changeAngle(0);}
  }
  function changeChoice(uid){
    const quick=picking;
    if(selectJoint(uid,quick)&&quick&&joint.angle)changeAngle(0);
  }
  async function applyAngle(){
    if(creating)return api.commit(creating.op);
    if(!turning||angle===joint.angle)return;
    const op={type:'refold',foldUid:joint.uid,angle,note:(angle?'Chỉnh':'Mở')+' nếp ở bước '+joint.step+' đến '+angle+'°.'};
    await api.commit(op);
  }
  $('open-x').onclick=()=>openJoint('x');
  $('open-y').onclick=()=>openJoint('y');
  $('pick-joint').onclick=()=>{
    if(picking)return cancelTurn();
    if(choices.length){if(enabled)setMode('joint');selectJoint(joint?.uid||choices.at(-1).uid,true);}
  };
  $('joint-list').onchange=e=>changeChoice(e.target.value);
  $('bend-list').onchange=e=>changeChoice(e.target.value);
  $('joint-slider').oninput=e=>changeAngle(e.target.valueAsNumber);
  $('joint-angle').oninput=e=>{if(e.target.checkValidity())changeAngle(e.target.valueAsNumber,false);};
  $('joint-apply').onclick=applyAngle;
  $('joint-cancel').onclick=cancelTurn;
  function syncJoints(state,learning){
    if(state!==current){
      stopPlay();level=null;
      clearTimeout(angleTimer);rotation=null;creating=null;turning=picking=false;$('joint-tools').hidden=true;
      current=state;choices=joints(state).filter(j=>j.segments.length);
      motion=pleatMotion(state);
      showLevel();
      const op=api.read().lesson.operations[api.read().lesson.cursor-1];
      joint=choices.find(j=>j.uid===op?.foldUid)||choices.at(-1);
      for(const id of ['joint-list','bend-list']){
        $(id).replaceChildren(...choices.map(j=>new Option('Nếp '+j.step+' · '+j.angle+'°',j.uid)));
        if(joint)$(id).value=joint.uid;
      }
      if(joint)setAngle(joint.angle);
      mark();
    }
    const busy=learning||checked('soft-mode')||api.pending();
    $('pleat-bar').hidden=busy||!motion||!enabled||mode==='draw'||!!creating;
    for(const dir of ['x','y'])$('open-'+dir).disabled=busy||!choices.some(j=>j.angle&&j.direction===dir);
    $('pick-joint').disabled=busy||!choices.length;
    $('scene-tools').hidden=checked('soft-mode')||learning||!!state.net;
    $('bend-side').hidden=!creating;
    $('bend-drag').hidden=$('bend-list').hidden=!!creating;
    $('space-angle').hidden=busy||(!joint&&!creating)||!enabled||mode==='draw';
  }
  function refresh(reset=false) {
    if(!enabled||!scene)return;
    if(level!==null)cancelTurn();
    const {lesson,states,learning}=api.read(),i=lesson.cursor,op=lesson.operations[i-1];
    model=states[i];alert='';warning=[];affected=[];showingDraft=false;
    try {
      syncJoints(model,learning);
      scene.set(model,options,reset);
      if(op?.type==='fold'&&!op.disabled)detect(states[i-1],op);
      else if(model.pieces.some(p=>p.pose))detect(model);
      else token++;
      update();hint();
      if(checked('soft-mode'))scene.soften(true,+value('soft-grid'));
    }catch(e){api.error(e);}
  }
  function sync() {
    const {lesson,states,doc,learning}=api.read(),state=states[lesson.cursor];
    const changed=documentId!==doc;
    if(changed) {
      mode='orbit';angleMode=false;
      for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
      $('bend-drag').setAttribute('aria-pressed','false');
      documentId=doc;model=null;
      plane=selected='';projectionCache=null;
      hidden.clear();locked.clear();included.clear();$('layer-mode').value='all';
      $('xray').checked=$('solo').checked=$('soft-mode').checked=false;options=lesson.material?{...lesson.material}:material('origami');fields();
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
    syncJoints(state,learning);
    if(enabled&&scene&&(model!==state||model.paper.front!==sessionColor||learning!==lastLearning)){
      refresh(changed||!model);sessionColor=state.paper.front;lastLearning=learning;
    }
    network.sync(state,enabled&&!checked('soft-mode'),learning,doc);
  }
  let sessionColor,lastLearning,lastLayerDoc;
  async function toggle(on) {
    if(on&&!scene) {
      try{
        $('mode-space').disabled=true;
        const {createScene}=await import('./scene.js');
        scene=createScene($('space-wrap'),{network:network.pointer,stats,pick:choose,angle:changeAngle,joint:selectJoint,crease:createCrease,draw:api.draw,pending:api.pending,error:api.error,cancel:cancelTurn,lost:()=>{toggle(false);api.error(new Error('Đã mất kết nối GPU. Bản 2D vẫn được giữ.'));}});
      }catch(error){api.error(new Error('Không mở được WebGL2. '+error.message));return;}
      finally{$('mode-space').disabled=false;}
    }
    if(turning||picking)cancelTurn();
    enabled=on;token++;model=null;
    $('layer-panel').open=on;
    document.body.classList.toggle('space-on',on);
    document.body.classList.remove('space-wide','expanded');
    $('space-wrap').hidden=!on;
    for(const [id,active] of [['mode-flat',!on],['mode-space',on]]) {
      $(id).classList.toggle('selected',active);$(id).setAttribute('aria-pressed',String(active));
    }
    if(!on)$('soft-mode').checked=false;
    api.split(on);
    $('expand-editor').setAttribute('aria-pressed','false');
    scene?.show(on);
    api.mobile(on&&matchMedia('(max-width:720px)').matches);
    sync();api.redraw();api.hint();
  }
  $('mode-space').onclick=()=>toggle(true);$('mode-flat').onclick=()=>toggle(false);
  $('scene-options').onclick=()=>$('scene-dialog').showModal();
  $('camera-view').onchange=()=>scene.view(value('camera-view'));
  $('reset-camera').onclick=()=>{$('camera-view').value='iso';scene.view();};
  $('expand-space').onclick=()=>document.body.classList.toggle('space-wide');
  $('glb').onclick=async()=>{try{api.download(await scene.glb(),'glb');}catch(e){api.error(e);}};
  $('photo').onclick=async()=>api.download(await scene.capture(),'png');
  for(const id of ['xray','solo','show-axes','show-metrics','scene-bg','quality','orthographic','layer-gap','pick-mode'])$(id).oninput=update;
  for(const id of ['soft-mode','soft-grid'])$(id).onchange=()=>{
    if(turning||picking)cancelTurn();
    if(network.active)network.toggle(false);
    refresh(false);
    network.sync(current,enabled&&!checked('soft-mode'),api.read().learning,documentId);
  };
  $('stops').replaceChildren(...stops.map(v=>new Option(String(v),v)));
  $('bend-slider').oninput=e=>changeAngle(e.target.valueAsNumber);
  $('bend-value').oninput=e=>{if(e.target.checkValidity()&&e.target.value!=='')changeAngle(e.target.valueAsNumber,false);};
  $('bend-apply').onclick=applyAngle;
  $('bend-reset').onclick=cancelTurn;
  $('bend-drag').onclick=()=>{setMode(angleMode?'orbit':'joint');mark();};
  for(const el of document.querySelectorAll('[data-mode]'))el.onclick=()=>{
    if(turning||picking)cancelTurn();
    if(el.dataset.mode==='draw')api.ensureTool();
    setMode(el.dataset.mode);mark();syncJoints(current,api.read().learning);
  };
  for(const el of document.querySelectorAll('[data-view]'))el.onclick=e=>{
    const view=el.dataset.view;
    scene.view(e.shiftKey?({top:'bottom',right:'left',front:'back'})[view]:view);
  };
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'){
      if(network.active&&network.busy){network.cancel();return;}
      if(turning||picking)cancelTurn();else document.body.classList.remove('space-wide');
    }
    if(enabled&&e.key==='Home'&&!e.target.matches('input,textarea,select')){e.preventDefault();scene.view();}
  });
  function sizes(frame) {
    const result=new Map();
    for(const p of frame.pieces)result.set(faceId(p),(result.get(faceId(p))||0)+area(p.polygon));
    return result;
  }
  return {sync,layerInfo,board,refresh,toggle,choose,cancelTurn,changeChoice,network,
    get busy(){return turning||picking||network.busy;},
    buttons(){if(current)syncJoints(current,api.read().learning);},
    get plane(){return plane;},
    get mode(){return mode;},
    layers(){
      const type=value('layer-mode');
      return {plane,ids,hidden,locked,targets:ids.filter(id=>!locked.has(id)&&(type!=='checked'||included.has(id))),first:type==='first'};
    },
    tool(cut){
      if(network.active){network.toggle(false);refresh(false);}
      if(turning||picking)cancelTurn();
      if(enabled)setMode(cut?'draw':'orbit');
    },
    ink(lines,mask,color){if(enabled)scene.ink(lines,plane||ids.at(-1),mask,color);},
    get active(){return enabled;},
    preview(snapshot,loss,traces) {
      if(!enabled||!scene||turning||checked('soft-mode'))return;
      if(!snapshot){if(showingDraft){scene.waste([]);showingDraft=false;affected=[];update();hint();}return;}
      showingDraft=true;
      try{
        const start=sizes(model),end=sizes(snapshot);
        affected=ids.filter(id=>start.get(id)-(end.get(id)||0)>.000001);
        scene.waste(loss||[],traces);update();
        const faces=traces?[...new Set(traces.map(t=>t.id+1))]:affected.map(id=>ids.indexOf(id)+1);
        hint('Cắt mặt '+faces.join(', ')+' · Chưa áp dụng');
      }catch(e){hint(e.message);}
    },
    animate(before,op,after,reverse){
      if(enabled&&!checked('soft-mode'))try{scene.animate(before,op,after,reverse);}catch(e){hint(e.message);}
    }};
}
