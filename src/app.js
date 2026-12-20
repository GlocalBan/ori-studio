import {connectedParts,DEFAULT_PAPER,LIMITS,initialState,applyOperation,worldPolygon,worldBounds,materialArea,appendOperation,validateLesson} from './engine.js';
import {cross,distance,area,cutOutline,pathData,bounds} from './geometry.js';
import {saveLesson,saveProducts,listLessons,deleteLesson,saveDraft,getDraft} from './storage.js';
import {templates} from './templates.js';
import {maskFromRGBA,normalizeMask,planSilhouette,components} from './planner.js';
import {icon,hydrateIcons,thumbnail,renderSVG,fitBox,operationOverlay,exportSVG} from './view.js';
const $=id=>document.getElementById(id);
const clone=value=>structuredClone(value);
let lesson,states=[],savedId=null,dirty=false,revision=0,documentToken=0;
let shapePreview=false;
let tool='fold',draftPoints=[],pointer=null,drag=null,measurement=null,zoomBox;
let previewFolded=false,learning=false,playTimer=null,toastTimer,draftTimer;
let draftQueue=Promise.resolve(),storageWarning=false;
let stream=null,cameraToken=0,sourceReady=false,imageMask=null,generated=null,imageToken=0;
let animationFrame=null;
hydrateIcons();
function toast(message,error=false) {
  clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.toggle('error',error);$('toast').hidden=false;
  toastTimer=setTimeout(()=>{$('toast').hidden=true;},error?7000:3800);
}
function report(error) { console.warn(error);toast(error?.message||'Có lỗi xảy ra.',true); }
const state=()=>states[lesson.cursor];
function blank(paper=DEFAULT_PAPER) {return {schemaVersion:1,title:'Bài gấp mới',paper:{...paper},operations:[],cursor:0};}
function compile(candidate) {
  const validated=validateLesson(candidate),snapshots=[initialState(validated.paper)];
  let vertexBudget=4;
  for(const op of validated.operations) {
    const next=applyOperation(snapshots.at(-1),op);
    vertexBudget+=next.pieces.reduce((sum,p)=>sum+p.polygon.length,0);
    if(vertexBudget>LIMITS.snapshotVertices) throw new Error('Bai hoc qua phuc tap de hien thi an toan. Hay giam so buoc hoac do chi tiet.');
    snapshots.push(next);
  }
  return {validated,snapshots};
}
function confirmReplace() {return !dirty||confirm('Bài hiện tại có thay đổi chưa Lưu bài. Thay thế sẽ ghi đè bản nháp. Tiếp tục? Hủy để lưu/xuất JSON trước.');}
function loadLesson(candidate,{ask=true,id=null,isDirty=false}={}) {
  const {validated,snapshots}=compile(candidate);
  if(ask&&!confirmReplace()) return false;
  pause();learning=false;lesson=validated;states=snapshots;savedId=id;dirty=isDirty;revision++;documentToken++;
  shapePreview=false;draftPoints=[];drag=null;measurement=null;zoomBox=fitBox(initialState(lesson.paper));
  syncInputs();render(true);scheduleDraft();return true;
}
function syncInputs() {
  $('lesson-title').value=lesson.title;
  for(const [id,key] of [['paper-width','width'],['paper-height','height'],['front-color','front'],['back-color','back']]) $(id).value=lesson.paper[key];
}
function scheduleDraft() {
  clearTimeout(draftTimer);$('save-status').textContent='Đang lưu nháp…';
  draftTimer=setTimeout(flushDraft,350);
}
function flushDraft() {
  if(!lesson) return;
  clearTimeout(draftTimer);
  const payload={lesson:clone(lesson),savedId,dirty},atRevision=revision;
  draftQueue=draftQueue.catch(()=>{}).then(()=>saveDraft(payload)).then(()=>{
    if(atRevision===revision) $('save-status').textContent='Đã lưu nháp cục bộ';
  }).catch(error=>{
    $('save-status').textContent='Lỗi lưu nháp';
    if(!storageWarning){storageWarning=true;toast('Không lưu được cục bộ. Hãy xuất JSON để tránh mất bài.',true);}
    console.warn(error);
  });
}
function touch() {dirty=true;revision++;scheduleDraft();}
function commit(op) {
  if(learning) {toast('Thoát chế độ học để chỉnh sửa.');return false;}
  try {
    const next=validateLesson(appendOperation(lesson,op));
    const nextState=applyOperation(state(),next.operations.at(-1));
    const nextStates=[...states.slice(0,lesson.cursor+1),nextState];
    const vertexCost=nextStates.reduce((total,s)=>total+s.pieces.reduce((count,p)=>count+p.polygon.length,0),0);
    if(vertexCost>LIMITS.snapshotVertices)throw new Error('Bai hoc qua phuc tap. Hay luu bai hien tai va bat dau bai moi.');
    if(lesson.cursor<lesson.operations.length&&!confirm('Thao tác mới sẽ thay thế các bước phía sau con trỏ (mất nhánh redo). Tiếp tục?')) return false;
    pause();states=nextStates;lesson=next;shapePreview=false;draftPoints=[];drag=null;measurement=null;
    touch();render(true);return true;
  }catch(error){report(error);return false;}
}
function goto(index,{stop=true}={}) {
  if(stop) pause();
  const next=Math.max(0,Math.min(lesson.operations.length,index));
  lesson.cursor=next;shapePreview=false;draftPoints=[];drag=null;measurement=null;revision++;scheduleDraft();render(false);
  const item=$('timeline').querySelector(`[data-step="${next}"]`);
  if(item){const parent=$('timeline'),r=item.getBoundingClientRect(),pr=parent.getBoundingClientRect();if(r.left<pr.left)parent.scrollLeft-=pr.left-r.left;else if(r.right>pr.right)parent.scrollLeft+=r.right-pr.right;}
}
function labelFor(op) {return !op?'Chuẩn bị giấy':op.type==='fold'?(op.kind==='mountain'?'Gấp núi 180°':'Gấp thung lũng 180°'):op.type==='slit'?(op.points.length===2?'Cắt thẳng':'Cắt nối đoạn'):op.type==='region'?(op.keep==='inside'?'Xóa phần ngoài':'Xóa phần trong'):op.type==='cut'?'Cắt xuyên các lớp':'Mở hết giấy';}
function description(op) {
  if(!op) return 'Chọn hai điểm cho nếp gấp, hoặc mở một mẫu trong thư viện.';
  if(op.note) return op.note;
  if(op.part) return `Cắt theo nét đánh dấu rồi ${op.part.rest?'bỏ':'chỉ giữ'} mảnh ${op.part.index+1} khi trải phẳng.`;
  if(op.type==='slit') return `Cắt khe rộng ${op.width} mm qua các điểm (mm) `+op.points.map(p=>'('+p.map(v=>v.toFixed(1)).join(', ')+')').join(' → ');
  if(op.type==='region') return op.keep==='inside'?'Cắt theo đường bao qua mọi lớp và chỉ giữ phần bên trong.':'Cắt theo đường bao qua mọi lớp và bỏ phần bên trong.';
  if(op.type==='cut'){const b=bounds([op.polygon]);return `Loại bỏ vùng tô đỏ: x=${b.x.toFixed(1)}, y=${b.y.toFixed(1)} mm; khung ${b.width.toFixed(1)} × ${b.height.toFixed(1)} mm. Cắt xuyên tất cả các lớp.`;}
  if(op.type==='fold') return `Gấp 180° theo đường (${op.a.map(v=>v.toFixed(1)).join(', ')}) → (${op.b.map(v=>v.toFixed(1)).join(', ')}) mm, theo mũi tên hướng dẫn.`;
  return 'Mở lại các nếp gấp để quan sát thành phẩm.';
}
function render(rebuild=false) {
  renderCanvases();
  const current=lesson.operations[lesson.cursor-1],n=lesson.operations.length;
  $('step-counter').textContent=lesson.cursor?`BƯỚC ${String(lesson.cursor).padStart(2,'0')} / ${String(n).padStart(2,'0')}`:'CHUẨN BỊ';
  $('step-title').textContent=labelFor(current);$('step-text').textContent=description(current);
  $('next-step-text').textContent=learning&&lesson.cursor<n?'Tiếp theo: '+description(lesson.operations[lesson.cursor]):'';
  $('timeline-total').textContent=`${n} bước · ${learning?'Chế độ học — chỉ xem':'Mọi thao tác đều có thể quay lại'}`;
  $('undo-btn').disabled=$('prev-btn').disabled=$('first-btn').disabled=lesson.cursor===0;
  $('redo-btn').disabled=$('next-btn').disabled=$('last-btn').disabled=lesson.cursor===n;
  $('play-btn').disabled=n===0;$('note-btn').disabled=!current||learning;
  $('scrubber').max=n;$('scrubber').value=lesson.cursor;
  $('paper-label').textContent=`${lesson.paper.width} × ${lesson.paper.height} mm`;
  $('area-label').textContent=`${(100*materialArea(state())/(lesson.paper.width*lesson.paper.height)).toFixed(1)}% diện tích giấy`;
  $('pieces-label').textContent=`${state().pieces.length} miếng hình học`;
  $('pieces-label').title='Số polygon nội bộ, không phải số lớp hay số mảnh rời.';
  document.body.classList.toggle('learning',learning);
  $('play-mode').innerHTML=icon(learning?'edit':'play')+(learning?'Thoát chế độ học':'Chế độ học');
  for(const id of ['fold-v','fold-h','unfold-btn','numeric-fold','front-color','back-color','resize-paper']) $(id).disabled=learning;
  $('tool-buttons').querySelectorAll('button').forEach(b=>{b.disabled=learning;});
  if(rebuild) renderTimeline();
  $('timeline').querySelectorAll('[data-step]').forEach(b=>{const i=Number(b.dataset.step);b.classList.toggle('active',i===lesson.cursor);b.classList.toggle('future',i>lesson.cursor);b.setAttribute('aria-current',i===lesson.cursor?'step':'false');});
  updateHint();
}
function renderTimeline() {
  const root=$('timeline');root.replaceChildren();
  states.forEach((s,i)=>{
    const button=document.createElement('button');button.className='timeline-step';button.dataset.step=i;
    button.innerHTML=thumbnail(s,true);const label=document.createElement('span');label.textContent=`${String(i).padStart(2,'0')} · ${i?labelFor(lesson.operations[i-1]):'Tờ giấy'}`;button.append(label);
    button.title=i?description(lesson.operations[i-1]):'Tờ giấy ban đầu';button.addEventListener('click',()=>goto(i));root.append(button);
  });
}
function draftOverlay() {
  if(learning) return operationOverlay(lesson.operations[lesson.cursor],state());
  let overlay='';
  if(tool==='fold'&&draftPoints.length) {
    const a=draftPoints[0],b=draftPoints[1]||pointer||a;
    const side=draftPoints.length===2&&pointer?Math.sign(cross(a,b,pointer)):undefined;
    overlay=operationOverlay({type:'fold',a,b,side,kind:$('fold-kind').value},state(),{draft:true});
    if(draftPoints.length===1) overlay+=`<circle cx="${a[0]}" cy="${a[1]}" r="1.7" fill="#426954"/>`;
  }
  if(isLineTool()&&draftPoints.length) {
    const points=pointer?[...draftPoints,pointer]:draftPoints;
    if(tool==='polyline'&&draftPoints.length>=3) {
      overlay+=operationOverlay({type:'region',polygon:draftPoints},state());
      const [x,y]=draftPoints[0];
      overlay+=`<circle cx="${x}" cy="${y}" r="2.6" fill="white" stroke="#ad5141" stroke-width=".8"/>`;
    }
    overlay+=operationOverlay({type:'slit',points,width:slitWidth()},state());
  }
  if(isShapeTool()&&(drag||shapePreview)) {
    const polygon=shapePolygon(drag);
    if(polygon) overlay+=operationOverlay({type:'cut',polygon},state(),{draft:true});
  }
  const measure=tool==='measure'&&drag?drag:measurement;
  if(measure) {
    const {a,b}=measure,d=distance(a,b),deg=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
    overlay+=`<path d="M${a}L${b}" stroke="#456e86" stroke-width=".8"/><circle cx="${a[0]}" cy="${a[1]}" r="1.3" fill="#456e86"/><circle cx="${b[0]}" cy="${b[1]}" r="1.3" fill="#456e86"/><text x="${(a[0]+b[0])/2}" y="${(a[1]+b[1])/2-4}" text-anchor="middle" fill="#31586b" font-size="4">${d.toFixed(1)} mm / ${deg.toFixed(1)}°</text>`;
  }
  return overlay;
}
function renderCanvases() {
  if(!lesson) return;
  renderSVG($('editor'),state(),{folded:true,grid:$('grid-toggle').checked,gridSize:Number($('grid-size').value),margin:Math.max(0,Math.min(50,Number($('margin').value)||0)),mesh:$('mesh-toggle').checked,box:zoomBox,paperGuide:true,overlay:draftOverlay()});
  renderSVG($('preview'),state(),{folded:previewFolded});
  $('zoom-label').textContent=Math.round(fitBox(initialState(lesson.paper)).width/zoomBox.width*100)+'%';
}
function queueCanvasRender() {if(animationFrame===null)animationFrame=requestAnimationFrame(()=>{animationFrame=null;renderCanvases();});}
function updateHint() {
  let text=learning?'Vùng đánh dấu hiển thị bước tiếp theo. Dùng Next để thực hiện.':{
    fold:draftPoints.length===2?'Chọn phía giấy cần lật; Esc để hủy.':draftPoints.length===1?'Chọn điểm thứ hai cho nếp gấp.':'Chọn 2 điểm cho nếp gấp, sau đó chọn phía cần lật.',
    line:'Kéo từ mép đến mép để chọn mảnh cần giữ hoặc tách đôi.',
    polyline:'Chọn nút phía trên để cắt vùng. Enter cắt theo nét và chọn mảnh nếu giấy rời.',
    rect:'Kéo hoặc đặt tâm. Chỉnh bo góc và góc xoay ở thanh công cụ.',triangle:'Đỉnh 0% hoặc 100% tạo tam giác vuông, 50% tạo tam giác cân.',ellipse:'Đặt rộng bằng cao để cắt tròn. Tăng số cạnh để viền mịn hơn.',measure:'Kéo giữa hai điểm để đo chiều dài và góc.',pan:'Kéo để di chuyển bàn giấy. Lăn chuột để zoom.'
  }[tool];
  $('tool-hint').textContent=!learning&&isShapeTool()&&shapePreview
    ? 'Đang xem trước. Bấm “Cắt ngay” để cắt hoặc Esc để hủy.'
    : text;
  $('shape-settings').hidden=learning||!isShapeTool();
  for(const el of document.querySelectorAll('[data-shape]')) el.hidden=el.dataset.shape!==tool;
  $('line-settings').hidden=learning||!isLineTool();
  $('region-tools').hidden=learning||tool!=='polyline';
  $('region-count').textContent=draftPoints.length<3
    ? `Chọn ít nhất 3 điểm (${draftPoints.length}/3)` : `Vùng kín · ${draftPoints.length} điểm`;
  for(const button of $('region-tools').querySelectorAll('button')) button.disabled=draftPoints.length<3;
  $('cut-region').disabled=draftPoints.length<3;
  $('path-actions').hidden=learning||tool!=='polyline';
  $('remove-point').disabled=!draftPoints.length;
  $('finish-path').disabled=draftPoints.length<2;
}
function selectTool(value) {
  if(learning) return;
  tool=value;shapePreview=false;draftPoints=[];drag=null;measurement=null;
  $('tool-buttons').querySelectorAll('[data-tool]').forEach(b=>{const on=b.dataset.tool===value;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  $('editor').style.cursor=value==='pan'?'grab':'crosshair';render(false);
}
function pointerPosition(e,{snap=true}={}) {
  const matrix=$('editor').getScreenCTM();
  if(!matrix) return [0,0];
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  let p=[pt.x,pt.y];
  if(snap&&!e.altKey&&$('snap-toggle').checked) {
    const step=Number($('grid-size').value),candidates=[[Math.round(p[0]/step)*step,Math.round(p[1]/step)*step]];
    const {width:w,height:h}=lesson.paper;candidates.push([w/2,h/2],[w/2,0],[w/2,h],[0,h/2],[w,h/2]);
    if(state().pieces.length<400) for(const piece of state().pieces) candidates.push(...worldPolygon(piece));
    const tolerance=9/Math.max(Math.abs(matrix.a),.01);
    let closest=tolerance;const unsnapped=[...p];
    for(const q of candidates){const d=distance(unsnapped,q);if(d<closest){p=q;closest=d;}}
  }
  const constrain=tool==='fold'?draftPoints.length===1:isLineTool()&&draftPoints.length;
  if(snap&&constrain&&(e.shiftKey||$('angle-toggle').checked)) {
    const a=draftPoints.at(-1),d=distance(a,p),theta=Math.round(Math.atan2(p[1]-a[1],p[0]-a[0])/(Math.PI/12))*(Math.PI/12);
    p=[a[0]+d*Math.cos(theta),a[1]+d*Math.sin(theta)];
  }
  return p.map(v=>Math.max(-LIMITS.coordinate,Math.min(LIMITS.coordinate,v)));
}
function isLineTool() {return tool==='line'||tool==='polyline';}
function removePoint() {
  draftPoints.pop();
  pointer=null;
  render(false);
}
function finishPath() {
  if(draftPoints.length>=2) cutLine(draftPoints);
}
function slitWidth() {
  return $('slit-width').checkValidity()?$('slit-width').valueAsNumber:.6;
}
function cutLine(points) {
  if($('slit-width').reportValidity()) offerCut({type:'slit',points,width:slitWidth(),note:''});
}
$('slit-width').required=true;
$('slit-width').addEventListener('input',queueCanvasRender);
$('cut-region').addEventListener('click',cutRegion);
const regionDialog=$('region-dialog');
const sides=['outside','inside'];
let sideNames,choices,pendingCut;
function offerCut(op) {
  try {
    const result=applyOperation(state(),op);
    const parts=connectedParts(result.pieces);
    if(parts.length<=1||parts.length<=connectedParts(state().pieces).length) return commit(op);
    pause();
    pendingCut=op;
    if(tool==='line') draftPoints=[];
    pointer=null;
    const picker=$('part-index');
    picker.replaceChildren(...parts.map((pieces,i)=>{
      const share=100*materialArea({pieces})/materialArea(state());
      return new Option(`Mảnh ${i+1} · ${share.toFixed(1)}%`,i);
    }));
    showParts();
    regionDialog.showModal();
  } catch(error) {report(error);}
}
function showParts() {
  const index=Number($('part-index').value),count=$('part-index').length;
  showChoices({
    outside:{...pendingCut,part:{index,rest:false}},
    inside:{...pendingCut,part:{index,rest:true}}
  },{outside:`Mảnh ${index+1}`,inside:count===2?'Mảnh 2':'Các mảnh còn lại'});
}
$('part-index').addEventListener('change',showParts);
$('keep-all').addEventListener('click',()=>{
  regionDialog.close();
  commit(pendingCut);
});
const regionOperation=keep=>({type:'region',polygon:draftPoints,keep,note:''});
let products=null;
$('remove-inside').addEventListener('click',()=>commit(regionOperation('outside')));
$('remove-outside').addEventListener('click',()=>commit(regionOperation('inside')));
$('split-direct').addEventListener('click',()=>{
  cutRegion();
  if(regionDialog.open) $('split-products').click();
});
function cutRegion() {
  if(draftPoints.length<3) return;
  pause();
  pointer=null;
  renderCanvases();
  try {
    pendingCut=null;
    showChoices({outside:regionOperation('outside'),inside:regionOperation('inside')},
      {outside:'Phần ngoài',inside:'Phần trong'});
    regionDialog.showModal();
  } catch(error) {report(error);}
}
function showChoices(operations,names) {
  products=null;
  choices=operations;
  sideNames=names;
  for(const side of sides) {
    const result=applyOperation(state(),choices[side]);
    const preview=$(side+'-preview');
    preview.innerHTML=thumbnail(result,false);
    const share=100*materialArea(result)/materialArea(state());
    preview.append(document.createTextNode(sideNames[side]+' · '+share.toFixed(1)+'%'));
    const other=side==='inside'?'outside':'inside';
    $('keep-'+side).querySelector('strong').textContent=pendingCut
      ? 'Giữ '+sideNames[side].toLowerCase() : 'Xóa '+sideNames[other].toLowerCase();
  }
  $('region-title').textContent=pendingCut?'Vết cắt chia giấy thành '+$('part-index').length+' mảnh':'Chọn phần cần cắt';
  $('region-info').textContent='Mỗi hình cho thấy phần giấy còn lại khi trải phẳng.';
  $('part-picker').hidden=!pendingCut||$('part-index').length<=2;
  $('keep-all').hidden=!pendingCut;
  $('region-error').hidden=true;
  $('split-products').hidden=$('split-info').hidden=false;
}
for(const side of sides) {
  $('keep-'+side).addEventListener('click',()=>{
    if(products) {
      const {lesson:product,id}=products[side];
      if(loadLesson(product,{id})) regionDialog.close();
    } else {
      regionDialog.close();
      commit(choices[side]);
    }
  });
}
regionDialog.addEventListener('cancel',e=>{
  if($('split-products').disabled) e.preventDefault();
});
$('split-products').addEventListener('click',async()=>{
  const buttons=regionDialog.querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  $('region-error').hidden=true;
  try {
    const pair={},updatedAt=new Date().toISOString();
    for(const side of sides) {
      const candidate=appendOperation(lesson,choices[side]);
      const suffix=' — '+sideNames[side];
      candidate.title=lesson.title.trim().slice(0,120-suffix.length)+suffix;
      const {validated}=compile(candidate);
      pair[side]={id:newID(),lesson:validated,updatedAt};
    }
    await saveProducts([pair.inside,pair.outside]);
    products=pair;
    draftPoints=[];
    render(false);
    $('region-title').textContent='Đã tách thành 2 sản phẩm';
    $('region-info').textContent='Cả hai bài đã lưu trong thư viện. Chọn một phần để chỉnh sửa hoặc đóng để trở về bài gốc.';
    for(const side of sides) $('keep-'+side).querySelector('strong').textContent='Mở '+sideNames[side].toLowerCase();
    $('part-picker').hidden=$('keep-all').hidden=true;
    $('split-products').hidden=$('split-info').hidden=true;
  } catch(error) {
    $('region-error').textContent='Không thể tách sản phẩm. '+error.message;
    $('region-error').hidden=false;
  } finally {
    buttons.forEach(b=>b.disabled=false);
  }
});
$('remove-point').addEventListener('click',removePoint);
$('finish-path').addEventListener('click',finishPath);
function isShapeTool() {return ['rect','triangle','ellipse'].includes(tool);}
function shapeBox({a,b}) {
  return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,w:Math.abs(a[0]-b[0]),h:Math.abs(a[1]-b[1])};
}
function shapePolygon(selection,report=false) {
  const values=selection?shapeBox(selection):{};
  for(const input of $('shape-settings').querySelectorAll('input[type=number]')) {
    const key=input.id.slice(4);
    if(input.parentElement.hidden||key in values) continue;
    if(!input.checkValidity()) {
      if(report) input.reportValidity();
      return null;
    }
    values[key]=input.valueAsNumber;
  }
  const {x,y,w,h}=values;
  if(w<.1||h<.1) return null;
  return cutOutline(tool,[x,y],w,h,values);
}
function applyShape() {
  const polygon=shapePolygon(null,true);
  if(polygon) offerCut({type:'cut',polygon,note:''});
}
function previewShape() {
  shapePreview=true;
  updateHint();
  queueCanvasRender();
}
for(const input of $('shape-settings').querySelectorAll('input[type=number]')) {
  input.required=true;
  input.addEventListener('input',previewShape);
}
$('preview-shape').addEventListener('click',previewShape);
$('apply-shape').addEventListener('click',applyShape);
$('editor').addEventListener('pointerdown',e=>{
  if(learning||e.button!==0) return;
  $('editor').setPointerCapture(e.pointerId);const p=pointerPosition(e);pointer=p;
  if(tool==='polyline') {
    if(draftPoints.length>=3&&(distance(p,draftPoints[0])<.1||(!e.altKey&&distance(pointerPosition(e,{snap:false}),draftPoints[0])*Math.abs($('editor').getScreenCTM().a)<=8))) {
      cutRegion();
      return;
    }
    if(draftPoints.length>=LIMITS.vertices) return toast('Tối đa 64 điểm. Chọn cách cắt để hoàn tất.');
    if(!draftPoints.length||distance(draftPoints.at(-1),p)>=.1) draftPoints.push(p);
    render(false);
  } else if(tool==='line') {
    if(!draftPoints.length) draftPoints.push(p);
    drag={a:draftPoints[0],b:p};
    renderCanvases();
  } else if(tool==='fold') {
    if(draftPoints.length<2) {
      if(draftPoints.length===1&&distance(draftPoints[0],p)<.1){toast('Chọn hai điểm khác nhau.');return;}
      draftPoints.push(p);
    } else {
      const [a,b]=draftPoints,side=Math.sign(cross(a,b,p));
      if(Math.abs(cross(a,b,p))/distance(a,b)<.2){toast('Chọn một phía, không chọn ngay trên nếp.');return;}
      commit({type:'fold',a,b,side,kind:$('fold-kind').value,note:''});
    }
    render(false);
  } else {
    drag={a:p,b:p,screen:[e.clientX,e.clientY],box:{...zoomBox},matrix:$('editor').getScreenCTM()};
  }
});
$('editor').addEventListener('pointermove',e=>{
  pointer=pointerPosition(e);$('pointer-label').textContent=`${pointer[0].toFixed(1)}, ${pointer[1].toFixed(1)} mm`;
  if(drag) {
    if(tool==='pan') {zoomBox={...drag.box,x:drag.box.x-(e.clientX-drag.screen[0])/drag.matrix.a,y:drag.box.y-(e.clientY-drag.screen[1])/drag.matrix.d};}
    else drag.b=pointer;
  }
  if(drag||draftPoints.length)queueCanvasRender();
});
$('editor').addEventListener('pointerup',e=>{
  if(!drag) return;
  const d=drag;
  if(tool!=='pan')d.b=pointerPosition(e);
  drag=null;
  if(tool==='line') {
    pointer=d.b;
    if(distance(d.a,d.b)>=.1) cutLine([d.a,d.b]);
    renderCanvases();
  } else if(tool==='measure') {measurement=d;render(false);}
  else if(isShapeTool()) {
    const box=shapeBox(d),click=distance(d.a,d.b)<.1;
    if(!click&&(box.w<.1||box.h<.1)) {
      toast('Vùng cắt cần rộng và cao ít nhất 0,1 mm.');
      renderCanvases();
      return;
    }
    for(const [key,value] of Object.entries(box)) {
      if(click&&(key==='w'||key==='h')) continue;
      $('cut-'+key).value=Number(value.toFixed(4));
    }
    previewShape();
  }
});
$('editor').addEventListener('pointercancel',()=>{if(tool==='line')draftPoints=[];drag=null;renderCanvases();});
function zoom(factor,pivot) {
  const original=fitBox(initialState(lesson.paper));
  if(zoomBox.width*factor<original.width/8||zoomBox.width*factor>original.width*4) return;
  const p=pivot||[zoomBox.x+zoomBox.width/2,zoomBox.y+zoomBox.height/2];
  zoomBox={x:p[0]-(p[0]-zoomBox.x)*factor,y:p[1]-(p[1]-zoomBox.y)*factor,width:zoomBox.width*factor,height:zoomBox.height*factor};renderCanvases();
}
$('editor').addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.12:1/1.12,pointerPosition(e,{snap:false}));},{passive:false});
document.querySelectorAll('[data-zoom]').forEach(button=>button.addEventListener('click',()=>{const value=button.dataset.zoom;if(value==='fit'){zoomBox=fitBox(initialState(lesson.paper));renderCanvases();}else zoom(value==='in'?1/1.2:1.2);}));
$('tool-buttons').addEventListener('click',e=>{const button=e.target.closest('[data-tool]');if(button)selectTool(button.dataset.tool);});
$('fold-v').addEventListener('click',()=>{const b=worldBounds(state()),x=b.x+b.width/2;commit({type:'fold',a:[x,b.y],b:[x,b.y+b.height],side:-1,kind:$('fold-kind').value,note:'Gấp nửa phải sang trái theo đường giữa khung giấy hiện tại.'});});
$('fold-h').addEventListener('click',()=>{const b=worldBounds(state()),y=b.y+b.height/2;commit({type:'fold',a:[b.x,y],b:[b.x+b.width,y],side:1,kind:$('fold-kind').value,note:'Gấp nửa dưới lên trên theo đường giữa khung giấy hiện tại.'});});
$('numeric-fold').addEventListener('click',()=>{
  const values=['ax','ay','bx','by'].map(id=>Number($(id).value));
  if(values.some(v=>!Number.isFinite(v)||Math.abs(v)>LIMITS.coordinate)){toast('Tọa độ phải nằm trong -5000 đến 5000 mm.',true);return;}
  const a=values.slice(0,2),b=values.slice(2);
  if(distance(a,b)<.1){toast('Hai điểm phải khác nhau.',true);return;}
  selectTool('fold');draftPoints=[a,b];render(false);
});
$('unfold-btn').addEventListener('click',()=>commit({type:'unfold',note:'Mở lần lượt các nếp gấp về mặt phẳng ban đầu.'}));
for(const id of ['grid-toggle','snap-toggle','angle-toggle','grid-size','margin','mesh-toggle','fold-kind']) $(id).addEventListener('change',renderCanvases);
$('preview-flat').addEventListener('click',()=>{previewFolded=false;$('preview-flat').classList.add('selected');$('preview-folded').classList.remove('selected');renderCanvases();});
$('preview-folded').addEventListener('click',()=>{previewFolded=true;$('preview-folded').classList.add('selected');$('preview-flat').classList.remove('selected');renderCanvases();});
$('undo-btn').addEventListener('click',()=>goto(lesson.cursor-1));$('redo-btn').addEventListener('click',()=>goto(lesson.cursor+1));
$('prev-btn').addEventListener('click',()=>goto(lesson.cursor-1));$('next-btn').addEventListener('click',()=>goto(lesson.cursor+1));
$('first-btn').addEventListener('click',()=>goto(0));$('last-btn').addEventListener('click',()=>goto(lesson.operations.length));
$('scrubber').addEventListener('input',()=>goto(Number($('scrubber').value)));
function pause() {clearTimeout(playTimer);playTimer=null;$('play-btn').innerHTML=icon('play');$('play-btn').setAttribute('aria-label','Phát bài học');}
function playbackTick() {
  if(lesson.cursor>=lesson.operations.length){pause();return;}
  goto(lesson.cursor+1,{stop:false});
  if(lesson.cursor>=lesson.operations.length){pause();return;}
  playTimer=setTimeout(playbackTick,Number($('play-speed').value));
}
function play() {
  if(playTimer){pause();return;}
  if(!lesson.operations.length)return;
  learning=true;if(lesson.cursor===lesson.operations.length)goto(0);
  $('play-btn').innerHTML=icon('pause');$('play-btn').setAttribute('aria-label','Tạm dừng');render(false);
  playTimer=setTimeout(playbackTick,Number($('play-speed').value));
}
$('play-btn').addEventListener('click',play);
$('play-speed').addEventListener('change',()=>{if(playTimer){pause();play();}});
$('play-mode').addEventListener('click',()=>{pause();learning=!learning;shapePreview=false;draftPoints=[];drag=null;if(learning)goto(0);else render(false);});
$('lesson-title').addEventListener('input',()=>{lesson.title=$('lesson-title').value.trim()||'Bài không tên';touch();});
$('new-btn').addEventListener('click',()=>loadLesson(blank()));
$('resize-paper').addEventListener('click',()=>{
  const w=Number($('paper-width').value),h=Number($('paper-height').value);
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<50||w>500||h<50||h>500){toast('Kích thước giấy từ 50 đến 500 mm.',true);return;}
  if(lesson.operations.length&&!confirm('Đổi kích thước sẽ tạo bài trống và thay bản nháp. Hãy lưu/xuất bài hiện tại trước. Tiếp tục?'))return;
  loadLesson(blank({...lesson.paper,width:w,height:h}),{ask:false});
});
for(const [id,key] of [['front-color','front'],['back-color','back']]) $(id).addEventListener('change',()=>{lesson.paper[key]=$(id).value;const compiled=compile(lesson);states=compiled.snapshots;touch();render(true);});
$('save-btn').addEventListener('click',async()=>{
  try {
    const payload=validateLesson(lesson),atRevision=revision,atDocument=documentToken,id=savedId||newID();
    $('save-btn').disabled=true;
    await saveLesson({id,lesson:payload,updatedAt:new Date().toISOString()});
    if(documentToken===atDocument){savedId=id;if(revision===atRevision)dirty=false;scheduleDraft();}toast('Đã lưu toàn bộ timeline vào thư viện cục bộ.');
  }catch(error){report(error);}finally{$('save-btn').disabled=false;}
});
function newID() {
  if(crypto.randomUUID)return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
function download(blob,name) {
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function filename(ext) {return (lesson.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,80)||'ori-lesson')+'.'+ext;}
$('export-btn').addEventListener('click',()=>{try{download(new Blob([JSON.stringify(validateLesson(lesson),null,2)],{type:'application/json'}),filename('json'));}catch(error){report(error);}});
$('import-btn').addEventListener('click',()=>$('json-file').click());
$('json-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{if(file.size>2*1024*1024)throw new Error('File JSON tối đa 2 MB.');const value=JSON.parse(await file.text());if(loadLesson(value,{isDirty:true}))toast('Đã kiểm tra và nhập bài học.');}catch(error){report(error);}
});
$('svg-export').addEventListener('click',()=>download(new Blob([exportSVG(state(),previewFolded)],{type:'image/svg+xml'}),filename('svg')));
$('png-export').addEventListener('click',async()=>{
  const url=URL.createObjectURL(new Blob([exportSVG(state(),previewFolded)],{type:'image/svg+xml'}));
  try {
    const image=new Image();image.src=url;await image.decode();
    const canvas=document.createElement('canvas'),ratio=image.width/image.height;
    canvas.width=ratio>=1?1600:Math.round(1600*ratio);canvas.height=ratio>=1?Math.round(1600/ratio):1600;
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('Không xuất được PNG.');download(blob,filename('png'));
  }catch(error){report(error);}finally{URL.revokeObjectURL(url);}
});
$('note-btn').addEventListener('click',()=>{if(!lesson.cursor)return;pause();$('note-input').value=lesson.operations[lesson.cursor-1].note||'';$('note-dialog').showModal();});
$('note-save').addEventListener('click',()=>{if(lesson.cursor){lesson.operations[lesson.cursor-1].note=$('note-input').value.slice(0,1200);touch();render(true);}$('note-dialog').close();});
$('help-btn').addEventListener('click',()=>{$('help-dialog').showModal();pause();});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
$('studio-tab').addEventListener('click',()=>window.scrollTo({top:0,behavior:'smooth'}));
async function openLibrary() {
  pause();$('template-list').replaceChildren();$('saved-list').replaceChildren();
  for(const item of templates) lessonCard(item,$('template-list'));
  $('library-dialog').showModal();
  try {
    const saved=(await listLessons()).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    if(!saved.length){const p=document.createElement('p');p.className='muted';p.textContent='Chưa có bài được lưu.';$('saved-list').append(p);}
    for(const item of saved) {
      try {lessonCard(item.lesson,$('saved-list'),item.id);}catch(error){console.warn('Skipped invalid saved lesson',error);}
    }
  }catch(error){report(error);}
}
function lessonCard(item,parent,id=null) {
  const {validated,snapshots}=compile(item),card=document.createElement('article');card.className='lesson-card';
  card.innerHTML=thumbnail(snapshots.at(-1),false);
  const h=document.createElement('h4');h.textContent=validated.title;card.append(h);
  const p=document.createElement('p');p.textContent=item.description||`${item.operations.length} bước · ${item.paper.width} × ${item.paper.height} mm`;card.append(p);
  const row=document.createElement('div');row.className='lesson-card-actions';
  const open=document.createElement('button');open.textContent='Mở bài ↗';open.addEventListener('click',()=>{if(loadLesson(validated,{id}))$('library-dialog').close();});row.append(open);
  if(id) {
    const remove=document.createElement('button');remove.className='delete';remove.textContent='Xóa';
    remove.addEventListener('click',async()=>{
      if(!confirm('Xóa bài này khỏi thư viện? Không có thùng rác; hãy xuất JSON trước nếu cần.'))return;
      try{await deleteLesson(id);if(savedId===id){savedId=null;dirty=true;scheduleDraft();}card.remove();toast('Đã xóa bài khỏi thư viện.');}catch(error){report(error);}
    });row.append(remove);
  }
  card.append(row);parent.append(card);
}
$('library-btn').addEventListener('click',openLibrary);
function stopCamera() {
  cameraToken++;if(stream)stream.getTracks().forEach(track=>track.stop());stream=null;
  $('camera-video').srcObject=null;$('camera-video').hidden=true;$('source-image').hidden=false;$('camera-capture').hidden=true;$('camera-start').disabled=false;
}
function resetImage() {
  sourceReady=false;imageMask=null;generated=null;$('generate-lesson').disabled=true;
  for(const id of ['source-image','mask-preview']) {const ctx=$(id).getContext('2d');ctx.clearRect(0,0,320,320);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,320,320);}
}
$('image-btn').addEventListener('click',()=>{pause();$('image-dialog').showModal();});
$('image-dialog').addEventListener('close',()=>{stopCamera();imageToken++;});
$('upload-image').addEventListener('click',()=>$('image-file').click());
$('image-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const token=++imageToken;
  try {
    if(file.size>8*1024*1024)throw new Error('Ảnh tối đa 8 MB.');
    if(!['image/png','image/jpeg','image/webp','image/bmp'].includes(file.type))throw new Error('Chỉ nhận PNG, JPEG, WebP hoặc BMP; không nhận SVG.');
    const bitmap=await createImageBitmap(file);
    try {
      if(token!==imageToken||!$('image-dialog').open)return;
      if(bitmap.width*bitmap.height>24_000_000)throw new Error('Ảnh tối đa 24 megapixel.');
      stopCamera();drawSource(bitmap,bitmap.width,bitmap.height);
    }finally{bitmap.close();}
  }catch(error){report(error);}
});
function drawSource(image,width,height) {
  const canvas=$('source-image'),ctx=canvas.getContext('2d',{willReadFrequently:true}),scale=Math.min(320/width,320/height);
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,320,320);ctx.drawImage(image,(320-width*scale)/2,(320-height*scale)/2,width*scale,height*scale);
  sourceReady=true;updateImage();
}
$('image-example').addEventListener('click',()=>{
  stopCamera();const ctx=$('source-image').getContext('2d',{willReadFrequently:true});ctx.fillStyle='#ffffff';ctx.fillRect(0,0,320,320);ctx.fillStyle='#222222';ctx.beginPath();ctx.moveTo(160,272);ctx.bezierCurveTo(120,235,35,168,45,102);ctx.bezierCurveTo(55,35,125,32,160,91);ctx.bezierCurveTo(195,32,265,35,275,102);ctx.bezierCurveTo(285,168,200,235,160,272);ctx.fill();sourceReady=true;$('image-invert').checked=false;updateImage();
});
function updateImage() {
  generated=null;imageMask=null;$('generate-lesson').disabled=true;if(!sourceReady)return;
  try {
    const rgba=$('source-image').getContext('2d',{willReadFrequently:true}).getImageData(0,0,320,320).data;
    const source=maskFromRGBA(rgba,320,320,Number($('threshold').value),$('image-invert').checked);
    imageMask=normalizeMask(source,Number($('image-resolution').value),$('image-symmetry').checked);
    const ctx=$('mask-preview').getContext('2d'),n=imageMask.length,size=320/n;
    ctx.fillStyle='#f0f3ea';ctx.fillRect(0,0,320,320);ctx.fillStyle='#e49371';
    imageMask.forEach((row,y)=>row.forEach((on,x)=>{if(on)ctx.fillRect(x*size,y*size,size+.1,size+.1);}));
    const count=components(imageMask);
    $('image-status').textContent=`Silhouette ${n} × ${n}; ${count} vùng liền theo lưới. ${count>1?'Cảnh báo: hình sẽ có các phần rời. ':''}${$('image-symmetry').checked?'Đã ép đối xứng bằng hợp hai nửa; hình có thể khác ảnh gốc.':'Không ép đối xứng: bài sẽ chỉ cắt, không gấp.'}`;
    $('generate-lesson').disabled=false;
  }catch(error){$('image-status').textContent=error.message;const ctx=$('mask-preview').getContext('2d');ctx.clearRect(0,0,320,320);}
}
for(const id of ['threshold','image-resolution','image-invert','image-symmetry']) $(id).addEventListener('input',updateImage);
$('generate-lesson').addEventListener('click',()=>{
  if(!imageMask)return;
  try {
    generated=planSilhouette(imageMask,{symmetric:$('image-symmetry').checked,size:200,title:'Silhouette từ ảnh'});
    if(loadLesson(generated,{isDirty:true})) { $('image-dialog').close();toast(`Đã tạo ${generated.operations.length} bước. Mở chế độ học để xem từ đầu.`);}
  }catch(error){report(error);}
});
$('camera-start').addEventListener('click',async()=>{
  if(!navigator.mediaDevices?.getUserMedia){toast('Camera cần HTTPS hoặc localhost và trình duyệt hỗ trợ.',true);return;}
  stopCamera();const token=++cameraToken;$('camera-start').disabled=true;
  try {
    const incoming=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    if(token!==cameraToken||!$('image-dialog').open){incoming.getTracks().forEach(t=>t.stop());return;}
    stream=incoming;$('camera-video').srcObject=stream;$('camera-video').hidden=false;$('source-image').hidden=true;
    await $('camera-video').play();if(token===cameraToken)$('camera-capture').hidden=false;
  }catch(error){if(token===cameraToken){stopCamera();toast(error.name==='NotAllowedError'?'Quyền camera bị từ chối. Bạn vẫn có thể chọn file ảnh.':'Không mở được camera. Kiểm tra thiết bị và quyền truy cập.',true);}}
});
$('camera-capture').addEventListener('click',()=>{const video=$('camera-video');if(!video.videoWidth){toast('Camera chưa có khung hình.',true);return;}drawSource(video,video.videoWidth,video.videoHeight);stopCamera();});
window.addEventListener('pagehide',()=>{stopCamera();pause();flushDraft();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();stopCamera();flushDraft();}});
window.addEventListener('keydown',e=>{
  const typing=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable;
  if(regionDialog.open)return;
  if(e.key==='Escape'){shapePreview=false;draftPoints=[];drag=null;measurement=null;pause();render(false);return;}
  if(document.querySelector('dialog[open]'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('save-btn').click();return;}
  if(typing)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();goto(lesson.cursor+(e.shiftKey?1:-1));return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();goto(lesson.cursor+1);return;}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(!learning&&tool==='polyline'&&draftPoints.length) {
    if(e.key==='Backspace'){e.preventDefault();removePoint();return;}
    if(e.key==='Enter'){e.preventDefault();finishPath();return;}
  }
  if(e.code==='Space'){e.preventDefault();play();return;}
  if(e.key==='ArrowLeft'){e.preventDefault();goto(lesson.cursor-1);return;}
  if(e.key==='ArrowRight'){e.preventDefault();goto(lesson.cursor+1);return;}
  const tools={l:'line',p:'polyline',f:'fold',r:'rect',t:'triangle',c:'ellipse',m:'measure',h:'pan'};
  if(tools[e.key.toLowerCase()])selectTool(tools[e.key.toLowerCase()]);
});
async function init() {
  document.body.inert=true;resetImage();
  try {
    const draft=await getDraft();
    if(draft?.lesson){loadLesson(draft.lesson,{ask:false,id:typeof draft.savedId==='string'?draft.savedId:null,isDirty:Boolean(draft.dirty)});}
    else loadLesson({...templates[0],title:'Hoa giấy bốn cánh',cursor:5},{ask:false});
  }catch(error){loadLesson(blank(),{ask:false});toast('Không khôi phục được bản nháp. Bạn có thể nhập bản JSON đã xuất.',true);console.warn(error);}
  document.body.inert=false;
  if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Offline cache unavailable',error));
}
init();
