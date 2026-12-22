import {dxf,sequence,layersSVG} from './publish.js';
import {networkProjection,projectNetworkPoint} from './view.js';
import {cutMarkup,cutPaths,projectedTraces,foldedRims} from './cut-preview.js';
import {sketch} from './sketch.js';
import {atlas} from './atlas.js';
import {projected} from './space.js';
import {refold,prepareTurn,pleatMotion} from './joints.js';
import {guides} from './guides.js';
import {outlineArt,png,printSheets} from './output.js';
import {revisionEditor} from './revisions.js';
import {cutControls} from './cuts.js';
import {brushControls,nibCursor} from './brush-controls.js';
import {dynamic,flowProfile,sensor} from './brush.js';
import {shapes,pointerPath,bezier,smoothStroke} from './drawing.js';
import {workbench} from './workbench.js';
import {signedAngle} from './space.js';
import {compileData,timeline,snapTargets} from './cache.js';
import {compute} from './tasks.js';
import {shapeHandles,transformBox,closestVertex} from './handles.js';
import {connectedParts,DEFAULT_PAPER,LIMITS,applyOperation,worldBounds,materialArea,appendOperation,validateLesson} from './engine.js';
import {cross,distance,pathData,bounds} from './geometry.js';
import {editRecord,listDrafts,dropDraft,importRecords,saveLesson,saveProducts,listLessons,deleteLesson,saveDraft,getDraft} from './storage.js';
import {templates,flower,screenFolds} from './templates.js';
import {photoEditor} from './photo.js';
import {playFold,stepDiagram,icon,hydrateIcons,thumbnail,renderSVG,renderOverlay,fitBox,operationOverlay,inkOverlay,exportSVG,snapIndicator,dimensionBadge,creaseSegments} from './view.js';
const $=id=>document.getElementById(id);
const clone=value=>structuredClone(value);
let draftId=newID(),savedVersion;
let lesson,states=[],savedId=null,dirty=false,revision=0,documentToken=0;
let shapePreview=false,jointPreview=null;
let tool='fold',draftPoints=[],pointer=null,drag=null,measurement=null,zoomBox;
let previewFolded=false,learning=false,playFromStart=true,playTimer=null,toastTimer,draftTimer;
let draftQueue=Promise.resolve(),storageWarning=false;
let stream=null,cameraToken=0,imageToken=0;
let animationFrame=null,overlayFrame=null,lastSnap=null,angleLocked=false,hovering=false,showCreases=true;
const SNAP_LABELS={vertex:'Đỉnh',center:'Tâm giấy',edge:'Mép giấy',grid:'Lưới',guide:'Đường dẫn',intersection:'Giao điểm'};
const fmt=v=>Number.isFinite(v)?String(Math.round(v*10)/10):'—';
const screenAngle=(a,b)=>((-Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI)+360)%360;
/** In-app confirmation. Escape, the close button or Cancel all resolve to false. */
function askConfirm({title,message,ok='Tiếp tục',danger=false}) {
  const dialog=$('confirm-dialog');
  if(dialog.open) return Promise.resolve(false);
  $('confirm-title').textContent=title;$('confirm-message').textContent=message;
  $('confirm-ok').textContent=ok;$('confirm-ok').classList.toggle('danger',danger);
  dialog.returnValue='';
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='ok'),{once:true});
    dialog.showModal();$('confirm-cancel').focus();
  });
}
hydrateIcons();
const fileMenu=$('file-menu');
fileMenu.addEventListener('click',e=>{
  if(e.target.closest('button')&&fileMenu.matches(':popover-open'))fileMenu.hidePopover();
});
for(const button of document.querySelectorAll('#tool-buttons .tool')){
  const shortcut=button.querySelector('kbd').textContent;
  button.title=button.textContent.trim().slice(0,-shortcut.length).trim()+' ('+shortcut+')';
  button.setAttribute('aria-keyshortcuts',shortcut);
}
function densityToggle(id,target,cls,label,icons){
  const button=$(id);
  button.onclick=()=>{
    const compact=target.classList.toggle(cls);
    button.setAttribute('aria-expanded',String(!compact));
    button.title=(compact?'Mở rộng ':'Thu gọn ')+label;
    button.setAttribute('aria-label',button.title);
    if(icons)button.innerHTML=icon(icons[+compact]);
    if(id==='timeline-toggle'&&!compact){
      const current=$('timeline').querySelector('.active');
      if(current)$('timeline').scrollLeft=current.offsetLeft-$('timeline').offsetLeft-36;
    }
  };
}
densityToggle('timeline-toggle',document.querySelector('.studio-content'),'steps-compact','các bước');
densityToggle('tool-toggle',document.querySelector('.toolbox'),'tools-compact','công cụ',['panel','list']);
const divider=$('pane-divider');
const panes=divider.parentElement;
function splitPanes(percent) {
  const width=panes.clientWidth;
  if(!width)return;
  const min=Math.min(50,Math.max(30,Math.ceil(34000/width)));
  const value=Math.round(Math.min(100-min,Math.max(min,percent)));
  divider.setAttribute('aria-valuemin',min);
  divider.setAttribute('aria-valuemax',100-min);
  divider.setAttribute('aria-valuenow',value);
  divider.setAttribute('aria-valuetext',value+'%');
  panes.style.setProperty('--split',value+'%');
}
divider.onpointerdown=e=>{
  if(e.isPrimary&&e.button===0)divider.setPointerCapture(e.pointerId);
};
divider.onpointermove=e=>{
  if(!divider.hasPointerCapture(e.pointerId))return;
  const rect=panes.getBoundingClientRect();
  splitPanes((e.clientX-rect.left)*100/rect.width);
};
divider.ondblclick=()=>splitPanes(50);
divider.onkeydown=e=>{
  const value=Number(divider.getAttribute('aria-valuenow'));
  const next={ArrowLeft:value-2,ArrowRight:value+2,Home:0,End:100,Enter:50};
  if(!Object.hasOwn(next,e.key))return;
  e.preventDefault();e.stopPropagation();splitPanes(next[e.key]);
};
new ResizeObserver(()=>{
  if(divider.offsetWidth)splitPanes(Number(divider.getAttribute('aria-valuenow')));
}).observe(panes);
$('mat-toggle').onclick=()=>{
  const dark=document.querySelector('.result-wrap').classList.toggle('dark-mat');
  $('mat-toggle').setAttribute('aria-pressed',String(dark));
};
function toast(message,error=false) {
  clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.toggle('error',error);$('toast').hidden=false;
  toastTimer=setTimeout(()=>{$('toast').hidden=true;},error?7000:3800);
}
function report(error) { console.warn(error);toast(error?.message||'Có lỗi xảy ra.',true); }
const state=()=>states[lesson.cursor];
const readProject=()=>({lesson,states,learning,doc:documentToken,revision});
const splits=[50,33];
let splitMode=0;
function switchSplit(on){
  splits[splitMode]=Number(divider.getAttribute('aria-valuenow'));
  splitMode=Number(on);
  splitPanes(splits[splitMode]);
}
function spatialPointer(type,event,point,samples,scale,side){
  const input={target:$('editor'),paperPoint:point,samples,scale,button:0,isPrimary:true,pointerType:event.pointerType,paperSide:side,pressure:event.pressure,timeStamp:event.timeStamp,ctrlKey:event.ctrlKey,
    clientX:event.clientX,clientY:event.clientY,altKey:event.altKey,shiftKey:event.shiftKey};
  if(type==='down')invalidateCut();
  if(type==='hover'){if(tool==='fill')ink.move(point,input);return;}
  ({down:beginDrawing,move:moveDrawing,up:endDrawing,cancel:cancelDrawing})[type](input);
}
const pending=()=>!learning&&(ink.pending||shapePreview||draftPoints.length>0);
const space=workbench({commit,pause,hint:updateHint,draw:spatialPointer,pending,split:switchSplit,
  id:newID,point:pointerPosition,overlay:queueOverlayRender,cut:offerCut,splitCut:cutRegion,
  prepareNet(){pause();selectTool('fold');},
  async releaseFolds(){
    if(!await askConfirm({title:'Trải phẳng để kết thúc bộ nếp hiện tại?',message:'Màu và vết cắt được giữ lại. Có thể hoàn tác bước này.',ok:'Mở hết giấy'}))return false;
    return commit({type:'unfold',note:'Trải phẳng và kết thúc bộ nếp.'});
  },
  ensureTool(){if(tool!=='fill'&&!isLineTool()&&!isShapeTool()){ $('extra-grid').hidden=false;$('more-tools').setAttribute('aria-expanded','true');selectTool('freehand');}},
  mark(...args){map.select(...args);queueOverlayRender();},
  previewJoint(op){
    jointPreview=op?{source:state(),future:projected(refold(state(),op)),angle:op.angle}:null;
    renderResult.key=null;
    renderCanvases();
  },
  read:readProject,error:report,mobile:setMobileResult,
  redraw(){zoomBox=fitBox(board());renderCanvases();},
  material(material){
    if(learning)return;
    ensureModern();lesson.material=material;touch();toast('Đã lưu vật liệu.');
  },
  download:(blob,ext)=>download(blob,filename(ext))});
function ensureModern(){
  if(lesson.schemaVersion>=2)return;
  lesson=validateLesson({...lesson,schemaVersion:2});
  savedId=null;
}
async function replaceProject(candidate,asCopy=false){
  const stamp=revision;
  try {
    const data=timeline(await compute('compile',candidate,documentToken));
    if(stamp!==revision)return false;
    if(asCopy||(lesson.schemaVersion===1&&candidate.schemaVersion===2))savedId=null;
    lesson=data.validated;states=data.snapshots;documentToken++;
    pause();shapePreview=false;draftPoints=[];drag=null;measurement=null;
    zoomBox=fitBox(state());syncInputs();touch();render(true);return true;
  }catch(error){report(error);return false;}
}
const board=()=>space.board(state());
const map=atlas({board,state,flatCreases:()=>creaseSegments(lesson.operations,states,lesson.cursor),
  layers:space.layers,pick:space.choose,paint:renderCanvases});
const ruler=guides(()=>{measurement=null;render(false);});
const freeBrush=brushControls($('free-brush'),queueCanvasRender);
const cuts=cutControls({
  pen:()=>({brush:freeBrush.value,flow:freeFlow}),
  select:selectTool,layers:()=>space.layerInfo(),spatial:()=>state().pieces.length>=350||state().pieces.some(p=>p.pose),
  refresh:()=>isShapeTool()?previewShape():render(false)
});
revisionEditor({read:readProject,pause,error:report,id:newID,replace:replaceProject});
const ink=sketch({current:()=>lesson.operations[lesson.cursor-1],save:scheduleDraft,refresh:()=>{
    if(lesson){renderResult.key=null;queueCanvasRender();updateHint();}
  },layers:space.layers,layerInfo:space.layerInfo,ink:space.ink,overlay:queueOverlayRender,
  commit,cut:offerCut,split:cutRegion,error:report,message:toast});
let freePoints=[],freeSamples=[],freeFlow,strokePixel=1,draftSide;
function drawnPoints(){
  return tool==='bezier'&&draftPoints.length===4?bezier(draftPoints):draftPoints;
}
const hasPath=()=>!learning&&!drag?.drawing&&['line','freehand','bezier'].includes(tool)&&draftPoints.length>=2;
const hasPolyline=()=>tool==='polyline'&&draftPoints.length>=2;
const hasPreview=()=>!learning&&(ink.preview||hasPath()||hasPolyline()||isShapeTool()&&shapePreview);
function pendingOperation(){
  if(tool==='fill')return ink.operation();
  if(isShapeTool())return shapeOp(null);
  if(hasPath()||hasPolyline())return cuts.path(drawnPoints());
  return null;
}
function blank(paper=DEFAULT_PAPER) {return {schemaVersion:1,title:'Bài gấp mới',paper:{...paper},operations:[],cursor:0};}
let loadRequest=0;
function confirmReplace() {
  return !dirty?Promise.resolve(true):askConfirm({title:'Thay bài đang mở?',message:'Bài hiện tại có thay đổi chưa lưu vào thư viện, bản nháp sẽ bị ghi đè. Bấm Hủy nếu muốn Lưu bài hoặc Xuất JSON trước.',ok:'Thay bài',danger:true});
}
const openLesson=(candidate,options)=>loadLesson(candidate,options).catch(error=>{report(error);return false;});
async function loadLesson(candidate,{ask=true,id=null,isDirty=false,version,draftKey}={}) {
  const request=++loadRequest,stamp=revision;
  const compiled=candidate?.operations?.length===0
    ? compileData(candidate)
    : await compute('compile',candidate,documentToken);
  const {validated,snapshots}=timeline(compiled);
  if(request!==loadRequest||stamp!==revision)return false;
  if(ask&&dirty&&!await confirmReplace()) return false;
  if(request!==loadRequest||stamp!==revision)return false;
  if(lesson&&(dirty||ink.data))await flushDraft();
  if(request!==loadRequest||stamp!==revision)return false;
  draftId=draftKey||newID();savedVersion=version;
  pause();setMobileResult(false);learning=false;lesson=validated;states=snapshots;savedId=id;dirty=isDirty;revision++;documentToken++;
  shapePreview=false;draftPoints=[];drag=null;measurement=null;zoomBox=fitBox(state());
  playFromStart=true;ruler.reset();
  $('pattern').value='none';$('new-angle').value=180;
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
  const payload={lesson:clone(lesson),savedId,savedVersion,draftId,dirty,sketch:clone(ink.data)},atRevision=revision;
  return draftQueue=draftQueue.catch(()=>{}).then(()=>saveDraft(payload)).then(()=>{
    if(atRevision===revision) $('save-status').textContent='Đã lưu nháp cục bộ';
  }).catch(error=>{
    $('save-status').textContent='Lỗi lưu nháp';
    if(!storageWarning){storageWarning=true;toast('Không lưu được cục bộ. Hãy xuất JSON để tránh mất bài.',true);}
    console.warn(error);
  });
}
function touch() {dirty=true;revision++;scheduleDraft();}
async function commit(op,prepared) {
  if(learning) {toast('Thoát chế độ học để chỉnh sửa.');return false;}
  const generation=cutRequest;
  try {
    if(op.type==='fold'&&op.angle===undefined) {
      const input=$('new-angle');
      if(!input.reportValidity()||input.value==='')return false;
      const value=input.valueAsNumber;
      const angle=value<0?value:op.kind==='mountain'?-value:value;
      const layers=space.layerInfo(true);
      if(Math.abs(angle)!==180||space.active||layers.plane||layers.targets||state().pieces.some(p=>p.pose)) {
        op={...op,...layers,angle,kind:angle<0?'mountain':'valley'};
      }
    }
    const next=validateLesson(appendOperation(lesson,op));
    const stamp=revision;
    const operation=next.operations.at(-1);
    const nextState=prepared??(state().net||operation.type==='crease'||state().pieces.length>350||['profile','paint','repair'].includes(operation.type)||(operation.angle!==undefined&&state().pieces.length>80)
      ? (await compute('apply',{state:state(),op:operation},documentToken)).snapshot
      : applyOperation(state(),operation));
    if(stamp!==revision)return false;
    if(op.sketch&&generation!==cutRequest)return false;
    states.check(lesson.cursor,nextState);
    if(lesson.cursor<lesson.operations.length) {
      const token=documentToken,cursor=lesson.cursor,total=lesson.operations.length,dropped=total-cursor;
      const ok=await askConfirm({title:'Thay thế các bước phía sau?',message:`Bạn đang ở bước ${cursor}/${total}. Thao tác mới sẽ xóa ${dropped} bước phía sau và không thể làm lại chúng nữa.`,ok:'Thay thế',danger:true});
      if(!ok||token!==documentToken||cursor!==lesson.cursor||total!==lesson.operations.length) return false;
    }
    if(learning||stamp!==revision||op.sketch&&generation!==cutRequest)return false;
    if(lesson.schemaVersion<next.schemaVersion)savedId=null;
    pause();playFromStart=false;states.append(next,nextState);lesson=next;shapePreview=false;draftPoints=[];drag=null;measurement=null;
    if(['fold','refold','pleat','unfold'].includes(op.type)||op.part||op.keep==='inside') zoomBox=fitBox(state());
    touch();
    render(true);
    if(operation.type==='refold'&&!space.active)animateJoint(states[lesson.cursor-1],operation,state(),false);
    return true;
  }catch(error){report(error);return false;}
}
let stopFold;
function animateJoint(before,op,after,reverse){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(space.active){space.animate(before,op,after,reverse);return;}
  const motion=op.type==='pleat'?pleatMotion(before):null;
  const rotation=motion?null:prepareTurn(before,op.foldUid),svg=$('fold-motion');
  const start=performance.now(),from=rotation?.joint.angle;
  let frame;
  function paint(time){
    const t=Math.min(1,(time-start)/420),u=(1-Math.cos(Math.PI*t))/2;
    const progress=reverse?1-u:u;
    const poseAt=motion?motion.at(op.percent,progress).frame:p=>rotation.frame(p,from+(op.angle-from)*progress);
    const snapshot=projected({...before,pieces:before.pieces.map(p=>({...p,pose:poseAt(p)}))});
    if(snapshot.pieces.length)renderSVG(svg,snapshot,{folded:true,drawing:true,box:fitBox(snapshot)});
    if(t<1)frame=requestAnimationFrame(paint);else svg.replaceChildren();
  }
  frame=requestAnimationFrame(paint);
  stopFold=()=>{cancelAnimationFrame(frame);svg.replaceChildren();};
}
function goto(index,{stop=true}={}) {
  playFromStart=false;
  const previous=lesson.cursor;
  if(stop) pause();
  const next=Math.max(0,Math.min(lesson.operations.length,index));
  lesson.cursor=next;zoomBox=fitBox(state());shapePreview=false;draftPoints=[];drag=null;measurement=null;revision++;scheduleDraft();render(false);
  const step=Math.min(previous,next);
  const op=lesson.operations[step];
  if(Math.abs(previous-next)===1&&['refold','pleat'].includes(op?.type)&&!op.disabled)animateJoint(states[step],op,states[next],next<previous);
  if(Math.abs(previous-next)===1&&op?.type==='foldGroup'&&!op.disabled&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
    space.animate(states[step],op,states[next],next<previous);
  if(learning&&Math.abs(previous-next)===1&&op?.type==='fold'&&!op.disabled&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    space.animate(states[step],op,states[next],next<previous);
    if(op.angle===undefined)stopFold=playFold($('fold-motion'),states[step],states[step+1],op,next<previous);
  }
  const item=$('timeline').querySelector(`[data-step="${next}"]`);
  if(item){const parent=$('timeline'),r=item.getBoundingClientRect(),pr=parent.getBoundingClientRect();if(r.left<pr.left)parent.scrollLeft-=pr.left-r.left;else if(r.right>pr.right)parent.scrollLeft+=r.right-pr.right;}
}
const networkLabels={crease:'Vẽ mạng nếp',foldGroup:'Gấp mạng nếp',pin:'Ghim giấy',lockAngle:'Khóa góc',surfaceCut:'Cắt mặt cong'};
function labelFor(op) {
  if(op?.disabled)return 'Tạm tắt · '+op.type;
  if(networkLabels[op?.type])return op.type==='pin'&&!op.fixed?'Thả ghim':op.type==='lockAngle'&&!op.locked?'Mở khóa góc':networkLabels[op.type];
  if(op?.type==='paint')return op.erase?'Tẩy màu':'Tô màu';
  if(op?.type==='repair')return 'Vá giấy';
  if(op?.type==='pleat')return 'Gấp đồng thời · '+op.percent+'%';
  if(op?.type==='refold')return op.angle?'Chỉnh nếp '+op.angle+'°':'Mở một nếp';
  if(op?.type==='profile')return op.keep==='inside'?'Giữ vùng chọn':'Cắt đường bao';
  if(op?.type==='fold')return (op.kind==='mountain'?'Gấp núi ':'Gấp thung lũng ')+Math.abs(signedAngle(op))+'°';
  return !op?'Chuẩn bị giấy':op.type==='slit'?(op.points.length===2?'Cắt thẳng':'Cắt nối đoạn'):op.type==='region'?(op.keep==='inside'?'Xóa phần ngoài':'Xóa phần trong'):op.type==='cut'?'Cắt xuyên các lớp':'Mở hết giấy';}
function shortLabel(op) {
  if(!op) return 'Tờ giấy';
  if(op.disabled)return 'Tạm tắt';
  if(networkLabels[op.type])return labelFor(op);
  if(op.type==='pleat')return 'Gấp '+op.percent+'%';
  if(op.type==='paint'||op.type==='repair')return labelFor(op);
  if(op.type==='refold')return op.angle?'Chỉnh nếp':'Mở nếp';
  if(op.type==='profile')return 'Đường bao';
  if(op.type==='fold') return op.kind==='mountain'?'Gấp núi':'Gấp nếp';
  if(op.type==='slit') return op.part?'Cắt & tách mảnh':op.points.length===2?'Cắt thẳng':'Cắt nối đoạn';
  if(op.type==='region') return op.keep==='inside'?'Giữ trong':'Bỏ trong';
  if(op.type==='cut') return op.part?'Cắt & tách mảnh':'Cắt giấy';
  return 'Mở giấy';
}
function glyphFor(op) {
  if(!op) return 'sheet';
  return {paint:'bucket',repair:'sheet',fold:'fold',slit:op.points?.length>2?'polyline':'line',region:'polyline',cut:'scissors',profile:'scissors',unfold:'unfold',refold:'unfold'}[op.type]||'fold';
}
function description(op) {
  if(!op) return 'Chọn hai điểm cho nếp gấp, hoặc mở một mẫu trong thư viện.';
  if(op.disabled)return 'Bước này đang tạm tắt trong lịch sử.';
  if(op.type==='fold'&&op.angle!==undefined)return 'Gấp '+Math.abs(op.angle)+'° theo nếp đã chọn. '+(op.note||'');
  if(op.note) return op.note;
  if(networkLabels[op.type])return op.type==='crease'?'Thêm '+op.lines.length+' đoạn nếp hữu hạn.':op.type==='foldGroup'?'Điều chỉnh '+op.changes.length+' nếp liên kết.':labelFor(op);
  if(op.type==='paint')return op.erase?'Tẩy màu trong vùng đã chọn.':'Tô vùng bằng màu '+op.color+' · Độ đậm '+Math.round(op.opacity*100)+'%.';
  if(op.type==='repair')return 'Khôi phục vật liệu đã cắt trong khung giấy gốc.';
  if(op.type==='profile')return 'Cắt theo đường bao trên '+(op.front?'lớp đầu tiên':op.targets?'các mặt đã chọn':'tất cả lớp')+'.';
  if(op.part) return `Cắt theo nét đánh dấu rồi ${op.part.rest?'bỏ':'chỉ giữ'} mảnh ${op.part.index+1} khi trải phẳng.`;
  if(op.type==='slit') return `Cắt khe rộng ${op.width} mm qua các điểm (mm) `+op.points.map(p=>'('+p.map(v=>v.toFixed(1)).join(', ')+')').join(' → ');
  if(op.type==='region') return op.keep==='inside'?'Cắt theo đường bao qua mọi lớp và chỉ giữ phần bên trong.':'Cắt theo đường bao qua mọi lớp và bỏ phần bên trong.';
  if(op.type==='cut'){const b=bounds([op.polygon]);return `Loại bỏ vùng tô đỏ: x=${b.x.toFixed(1)}, y=${b.y.toFixed(1)} mm; khung ${b.width.toFixed(1)} × ${b.height.toFixed(1)} mm. Cắt xuyên tất cả các lớp.`;}
  if(op.type==='fold') return `Gấp 180° theo đường (${op.a.map(v=>v.toFixed(1)).join(', ')}) → (${op.b.map(v=>v.toFixed(1)).join(', ')}) mm, theo mũi tên hướng dẫn.`;
  return 'Mở lại các nếp gấp để quan sát thành phẩm.';
}
const counts=new WeakMap();
function pieceCount(snapshot) {
  if(!counts.has(snapshot)) counts.set(snapshot,connectedParts(snapshot.pieces).length);
  return counts.get(snapshot);
}
function render(rebuild=false) {
  ink.sync(!learning&&tool==='fill',state());
  space.sync();
  renderCanvases();
  const current=lesson.operations[lesson.cursor-1],n=lesson.operations.length;
  $('step-counter').textContent=`BƯỚC ${String(lesson.cursor).padStart(2,'0')} / ${String(n).padStart(2,'0')}`;
  $('cursor-hud').hidden=true;
  $('step-title').textContent=labelFor(current);$('step-text').textContent=description(current);
  document.querySelector('.detail-icon').innerHTML=icon(glyphFor(current));
  $('next-step-text').textContent=learning&&lesson.cursor<n?'Tiếp theo: '+description(lesson.operations[lesson.cursor]):'';
  $('undo-btn').disabled=$('prev-btn').disabled=$('first-btn').disabled=lesson.cursor===0;
  $('redo-btn').disabled=$('next-btn').disabled=$('last-btn').disabled=lesson.cursor===n;
  $('play-btn').disabled=n===0;$('note-btn').disabled=!current||learning;
  $('scrubber').max=n;$('scrubber').value=lesson.cursor;
  $('scrubber').style.setProperty('--progress',(n?lesson.cursor/n*100:0)+'%');
  $('paper-label').textContent=`${lesson.paper.width} × ${lesson.paper.height} mm`;
  for(const swatch of $('palette').querySelectorAll('button')) {
    swatch.disabled=learning;
    if(swatch.dataset.color) swatch.setAttribute('aria-pressed',String(swatch.dataset.color===lesson.paper.front));
  }
  document.body.classList.toggle('learning',learning);
  $('lesson-title').readOnly=learning;
  $('rename').disabled=learning;
  $('note-btn').setAttribute('aria-label','Ghi chú bước');
  $('play-mode').innerHTML=icon(learning?'edit':'play')+(learning?'Thoát chế độ học':'Chế độ học');
  for(const id of ['fold-v','fold-h','unfold-btn','numeric-fold','front-color','back-color','resize-paper','screen-fold','pleat','mirror-fold']) $(id).disabled=learning;
  document.querySelectorAll('[data-tool]').forEach(b=>{b.disabled=learning;});
  if(rebuild) {
    renderTimeline();
    const active=$('timeline').children[lesson.cursor];
    if(active) $('timeline').scrollLeft=active.offsetLeft-$('timeline').offsetLeft-$('timeline').clientWidth+active.offsetWidth+12;
  }
  $('timeline').querySelectorAll('[data-step]').forEach(b=>{const i=Number(b.dataset.step);b.classList.toggle('active',i===lesson.cursor);b.classList.toggle('future',i>lesson.cursor);b.setAttribute('aria-current',i===lesson.cursor?'step':'false');});
  updateHint();
}
function paintStep(button) {
  const i=Number(button.dataset.step);
  if(!lesson||!button.isConnected||i>=states.length||button.dataset.ready)return;
  button.firstElementChild.outerHTML=thumbnail(states[i],true);
  button.dataset.ready='1';
}
const visibleSteps=new IntersectionObserver(entries=>{
  for(const entry of entries) if(entry.isIntersecting) paintStep(entry.target);
},{root:$('timeline'),rootMargin:'0px 90px'});
function renderTimeline() {
  const root=$('timeline');
  while(root.children.length>states.length) {
    visibleSteps.unobserve(root.lastElementChild);
    root.lastElementChild.remove();
  }
  for(let i=0;i<states.length;i++) {
    const op=lesson.operations[i-1];
    const key=[documentToken,lesson.paper.front,lesson.paper.back,JSON.stringify(op)].join('/');
    let button=root.children[i];
    if(button?.stepKey===key) continue;
    if(button)visibleSteps.unobserve(button);
    const node=document.createElement('button');
    node.stepKey=key;node.className='timeline-step';node.dataset.step=i;
    node.innerHTML=`<svg aria-hidden="true"></svg><span class="step-index">${String(i).padStart(2,'0')}</span>`;
    const label=document.createElement('span');label.className='step-label';label.textContent=shortLabel(op);node.append(label);
    node.title=i?description(op):'Tờ giấy ban đầu';node.addEventListener('click',()=>goto(i));
    if(button)button.replaceWith(node);else root.append(node);
    visibleSteps.observe(node);
  }
}
function editorScale() {
  // The pending viewBox can differ from the last painted one during zoom.
  const svg=$('editor'),width=svg.clientWidth,height=svg.clientHeight;
  return width&&height?Math.max(zoomBox.width/width,zoomBox.height/height):.5;
}
function draftOverlay() {
  const scale=editorScale();
  if(space.network.active)return space.network.overlay(scale);
  if(map.spread)return map.overlay(scale);
  if(learning){
    space.ink([]);
    const op=lesson.operations[lesson.cursor];
    if(op?.type==='refold'){
      map.select(op.foldUid,false);
      return map.overlay(scale);
    }
    return operationOverlay(op,state(),{scale});
  }
  let overlay=map.overlay(scale)+($('map-guides').checked?ruler.overlay(scale,tool==='measure',state()):'');
  const cursor=hovering&&!drag&&pointer&&!learning;
  if(tool==='fill')return overlay+ink.overlay(scale)+(cursor?ink.cursor(pointer,scale):'');
  if(tool==='freehand'&&cursor)overlay+=nibCursor(pointer,slitWidth(),freeBrush.value,scale);
  let outlines=[],brushMask;
  if(tool==='fold'&&draftPoints.length) {
    const a=draftPoints[0],b=draftPoints[1]||pointer||a;
    const side=draftPoints.length===2&&pointer?Math.sign(cross(a,b,pointer)):undefined;
    overlay+=operationOverlay({type:'fold',a,b,side,angle:+$('new-angle').value,kind:$('fold-kind').value},board(),{draft:true,scale,showCuts:$('map-rims').checked});
    if(draftPoints.length===1) overlay+=`<circle cx="${a[0]}" cy="${a[1]}" r="${4*scale}" fill="#33573f"/>`;
  }
  if(['freehand','bezier'].includes(tool)&&draftPoints.length) {
    const points=drawnPoints();
    let lines;
    try{lines=cuts.centerlines(points);}catch{lines=[points];}
    outlines=lines;
    if(tool==='freehand'&&dynamic(freeBrush.value)){
      try{brushMask=cuts.freePreview(points,slitWidth());}catch{}
    }
    if(brushMask?.length){
      overlay+='<path data-brush-cut fill="#b50946" d="'+brushMask.flat().map(pathData).join('')+'"/>';
      outlines=[];
    }else overlay+=inkOverlay(lines,slitWidth(),scale,!!drag?.drawing);
    if(tool==='bezier'&&draftPoints.length===4) {
      overlay+=`<polyline points="${draftPoints.join(' ')}" fill="none" stroke="#304b65" stroke-dasharray="${4*scale}" stroke-width="${1.5*scale}"/>`;
      overlay+=draftPoints.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${5*scale}" fill="white" stroke="#064d58" stroke-width="${1.8*scale}"/>`).join('');
    }
  } else if(isLineTool()&&draftPoints.length) {
    const points=pointer&&hovering&&!drag?.vertexEdit&&!hasPath()?[...draftPoints,pointer]:drawnPoints();
    try{outlines=cuts.centerlines(points);}catch{outlines=[points];}
    if(tool==='polyline'&&draftPoints.length>=3) {
      overlay+=operationOverlay({type:'region',polygon:draftPoints},state(),{scale});
      const [x,y]=draftPoints[0];
      overlay+=`<circle cx="${x}" cy="${y}" r="${7*scale}" fill="#fffefa" stroke="#ad5141" stroke-width="${1.5*scale}"/>`;
    }
    if($('pattern').value!=='none') {
      try{if(points.length>=2)overlay+=inkOverlay(cuts.centerlines(points),slitWidth(),scale);}catch{}
      overlay+=draftPoints.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${5*scale}" fill="white" stroke="#125947" stroke-width="${1.4*scale}"/>`).join('');
    } else overlay+=operationOverlay({type:'slit',points,width:slitWidth()},state(),{scale});
  }
  if(isShapeTool()&&((drag&&!drag.pan)||shapePreview)) {
    const op=shapeOp(drag?.handle||drag?.pan?null:drag);
    if(op) {
      outlines=(op.regions?.flat()||[op.polygon]).map(r=>[...r,r[0]]);
      overlay+=operationOverlay(op,state(),{draft:true,scale});
      if(shapePreview&&(!drag||drag.handle||drag.pan)) overlay+=shapeHandles(currentBox(),scale);
    }
  }
  const measure=tool==='measure'&&drag&&!drag.pan?drag:measurement;
  if(measure) {
    const {a,b}=measure,d=distance(a,b);
    overlay+=`<path d="M${a}L${b}" stroke="#456e86" stroke-width="${1.4*scale}"/><circle cx="${a[0]}" cy="${a[1]}" r="${3*scale}" fill="#456e86"/><circle cx="${b[0]}" cy="${b[1]}" r="${3*scale}" fill="#456e86"/>`;
    if(d>.05) overlay+=dimensionBadge((a[0]+b[0])/2,(a[1]+b[1])/2-14*scale,`${d.toFixed(1)} mm · ${screenAngle(a,b).toFixed(1)}°`,scale);
  }
  if(hovering&&lastSnap&&tool!=='pan'&&tool!=='freehand'&&!drag?.pan) overlay+=snapIndicator(lastSnap,scale);
  space.ink(outlines,brushMask,'#b50946');
  return overlay;
}
function renderCanvases() {
  if(!lesson) return;
  stopFold?.();
  stopFold=null;
  $('grid-btn').setAttribute('aria-pressed',String($('grid-toggle').checked));
  $('snap-btn').setAttribute('aria-pressed',String($('snap-toggle').checked));
  renderSVG($('editor'),board(),{folded:true,showPaint:$('map-paint').checked,hidden:map.hidden,spread:map.spread,sides:$('map-side').checked,drawing:$('drawing-view').getAttribute('aria-pressed')==='true',grid:$('grid-toggle').checked,gridSize:Number($('grid-size').value),margin:Math.max(0,Math.min(50,Number($('margin').value)||0)),mesh:$('mesh-toggle').checked,box:zoomBox,paperGuide:true,overlay:draftOverlay()});
  const key=[documentToken,revision,space.busy,previewFolded,showCreases,learning,hasPreview(),tool,space.active].join();
  if(hasPreview())queueResult();else if(renderResult.key!==key)renderResult();
  renderResult.key=key;
  $('preview-flat').setAttribute('aria-pressed',String(!previewFolded));
  $('preview-folded').setAttribute('aria-pressed',String(previewFolded));
  $('crease-toggle').hidden=previewFolded;
  $('zoom-label').textContent=Math.round(fitBox(board()).width/zoomBox.width*100)+'%';
}
let resultTimer,resultSerial=0;
function queueResult() {
  clearTimeout(resultTimer);
  const id=++resultSerial;
  resultTimer=setTimeout(async()=>{
    const stamp=revision;
    try {
      const op=pendingOperation();
      if(!op||!hasPreview())return renderResult();
      const {snapshot,parts,loss,bridge,traces}=await compute('preview',{state:state(),op},documentToken);
      if(id!==resultSerial||stamp!==revision||!hasPreview())return;
      counts.set(snapshot,parts.length);
      renderResult({snapshot,loss,bridge,traces,caption:'Xem trước'});
    } catch {
      if(id===resultSerial&&stamp===revision&&hasPreview())renderResult({snapshot:state(),caption:'Kiểm tra vùng cắt',invalid:true});
    }
  },45);
}
function resultView(snapshot) {
  if(!previewFolded)return snapshot;
  if(snapshot.net)return networkProjection(snapshot);
  const view=projected(snapshot);
  return view.pieces.length?view:projected(snapshot,snapshot.pieces[0]?.face);
}
function previewResult() {
  if(!hasPreview())return {snapshot:state(),caption:'Thành phẩm'};
  try {
    const op=pendingOperation();
    if(op)return {snapshot:applyOperation(state(),op),caption:'Xem trước'};
  } catch {}
  return {snapshot:state(),caption:'Kiểm tra vùng cắt',invalid:true};
}
function renderResult(preview) {
  ++resultSerial;
  clearTimeout(resultTimer);
  if(jointPreview?.source!==state())jointPreview=null;
  if(jointPreview&&!space.active&&space.busy&&!hasPreview()){
    $('result-title').textContent='Xem trước · '+jointPreview.angle+'°';
    const flat=jointPreview.future;
    if(flat.pieces.length)renderSVG($('preview'),flat,{folded:true,overlay:$('map-rims').checked?foldedRims(state(),flat):''});
    for(const id of ['svg-export','png-export','expand-preview'])$(id).disabled=true;
    return;
  }
  const {snapshot:result,caption,invalid}=preview||previewResult();
  const pending=hasPreview();
  renderResult.key=null;
  $('result-title').textContent=space.active?'Không gian 3D':caption;
  map.loss(preview?.loss);
  queueOverlayRender();
  const inkMode=tool==='fill'&&['paint','erase','repair'].includes($('ink-action').value);
  space.preview(pending&&!invalid&&!inkMode?result:null,preview?.loss,preview?.traces);
  const creases=!previewFolded&&showCreases?creaseSegments(lesson.operations,states,lesson.cursor):[];
  let trace='';
  if(pending&&preview?.loss?.length&&$('map-cuts').checked){
    const paths=previewFolded&&preview.traces?projectedTraces(preview.traces,projectNetworkPoint)
      :cutPaths(preview.loss,previewFolded?resultView(state()).pieces:[],previewFolded);
    trace=cutMarkup('result',paths,1,true);
  }
  renderSVG($('preview'),resultView(result),{folded:previewFolded,creases,overlay:trace});
  const lost=materialArea(state())-materialArea(result);
  const summary=$('cut-summary');
  summary.hidden=!pending||!preview?.loss?.length;
  if(!summary.hidden){
    const bridge=preview.bridge;
    summary.textContent='−'+fmt(lost)+' mm² · '+new Set((preview.traces||preview.loss).map(p=>p.id)).size+' mặt · '+pieceCount(result)+' mảnh'+
      (bridge?' · Có chỗ mỏng '+bridge.width.toFixed(2)+' mm':'');
    summary.classList.toggle('warn',!!bridge);
  }
  const ratio=materialArea(result)/(lesson.paper.width*lesson.paper.height);
  $('area-label').textContent=`${(ratio*100).toFixed(1)}% diện tích giấy`;
  $('pieces-label').textContent=`${pieceCount(result)} mảnh`;
  $('expand-preview').disabled=!!invalid;
  $('expand-preview').title=pending?'Phóng to bản xem trước':'Phóng to thành phẩm';
  for(const id of ['svg-export','png-export']) {
    $(id).disabled=pending;
    if(pending) $(id).title='Xác nhận hoặc hủy vết cắt trước';
    else $(id).title=id==='svg-export'?'Xuất SVG':'Xuất PNG';
  }
}
function queueCanvasRender() {if(animationFrame===null)animationFrame=requestAnimationFrame(()=>{animationFrame=null;renderCanvases();});}
function queueOverlayRender() {
  if(overlayFrame!==null)return;
  overlayFrame=requestAnimationFrame(()=>{
    overlayFrame=null;
    if(!lesson)return;
    if(drag?.inkDirty){
      smoothFreehand();
      drag.inkDirty=false;
      $('pointer-label').textContent=`${pointer[0].toFixed(1)}, ${pointer[1].toFixed(1)} mm`;
    }
    renderOverlay($('editor'),draftOverlay());
  });
}
for(const id of ['map-paint','map-guides'])$(id).onchange=renderCanvases;
$('drawing-view').onclick=()=>{
  const button=$('drawing-view'),on=button.getAttribute('aria-pressed')!=='true';
  button.setAttribute('aria-pressed',String(on));
  $('editor-wrap').classList.toggle('drafting',on);
  renderCanvases();
};
function updateHud(e) {
  const hud=$('cursor-hud');
  if(e.paperPoint){hud.hidden=true;return;}
  if(learning||!hovering||!pointer||tool==='pan'){hud.hidden=true;return;}
  const lock=angleLocked,segment=a=>`${fmt(distance(a,pointer))} mm · ${fmt(screenAngle(a,pointer))}°`;
  let text='',locked=false;
  if(tool==='fold'&&draftPoints.length===1){text=segment(draftPoints[0]);locked=lock;}
  else if(tool==='fold'&&draftPoints.length===2) text='Bấm vào phía cần lật';
  else if(drag?.vertexEdit) text=`Đỉnh ${drag.index+1} · ${fmt(pointer[0])}, ${fmt(pointer[1])} mm`;
  else if(isLineTool()&&draftPoints.length){text=segment(draftPoints.at(-1));locked=lock;}
  else if(isShapeTool()&&drag){
    const box=drag.handle?currentBox():shapeBox({a:drag.a,b:pointer});
    text=drag.handle==='rotate'?`${fmt(box.angle)}°`:`${fmt(box.w)} × ${fmt(box.h)} mm`;
  }
  else if(tool==='measure'&&drag) text=segment(drag.a);
  const snapLabel=lastSnap?SNAP_LABELS[lastSnap.kind]:'';
  if(!text&&!snapLabel){hud.hidden=true;return;}
  hud.innerHTML=text?text+(locked?'<b>15°</b>':snapLabel?`<b>${snapLabel}</b>`:''):`<span class="hud-kind">${snapLabel}</span>`;
  hud.classList.toggle('locked',locked);
  hud.hidden=false;
  const wrap=$('editor-wrap').getBoundingClientRect();
  const x=Math.min(e.clientX-wrap.left+16,wrap.width-hud.offsetWidth-8),y=Math.min(e.clientY-wrap.top+18,wrap.height-hud.offsetHeight-8);
  hud.style.transform=`translate(${Math.max(8,x)}px,${Math.max(8,y)}px)`;
}
function updateHint() {
  let text=learning?'Vùng đánh dấu hiển thị bước tiếp theo. Bấm → hoặc nút bước sau để thực hiện.':{
    fill:$('ink-fill-options').hidden?'Vẽ nét rồi chọn Làm đầy nét hoặc bấm Tô vùng để chọn từng vùng.':
      $('ink-kind').value==='stroke'?'Chỉnh độ dày và độ bo nét. Kéo để vẽ thêm, Enter để áp dụng.':'Kéo để vẽ thêm. Nét đứt màu cam là đoạn khép tạm. Enter để áp dụng.',
    fold:draftPoints.length===2?'Chọn phía giấy cần lật; Esc để hủy.':draftPoints.length===1?'Chọn điểm thứ hai cho nếp gấp.':'Chọn 2 điểm cho nếp gấp, sau đó chọn phía cần lật.',
    line:'Kéo hai đầu để chỉnh đoạn, sau đó xác nhận cắt.',
    freehand:hasPath()?'Chỉnh độ mượt rồi chọn Làm đầy nét, Khép vùng hoặc Cắt theo nét.':'Giữ và kéo để vẽ. Thả tay để xem trước.',
    bezier:'Kéo để vẽ. Dịch hai điểm điều khiển để uốn cong.',
    star:'Kéo để tạo sao. Điều chỉnh số đỉnh và độ lõm.',
    polygon:'Kéo để tạo đa giác. Đặt số đỉnh trong Tùy chỉnh.',
    arc:'Kéo để tạo hình quạt. Nhập góc bắt đầu và góc mở.',
    ring:'Kéo để tạo vành khăn. Điều chỉnh kích thước lỗ theo phần trăm.',
    polyline:'Chọn nút phía trên để cắt vùng. Enter cắt theo nét và chọn mảnh nếu giấy rời.',
    rect:'Kéo hoặc đặt tâm. Chỉnh bo góc và góc xoay ở thanh công cụ.',triangle:'Đỉnh 0% hoặc 100% tạo tam giác vuông, 50% tạo tam giác cân.',ellipse:'Đặt rộng bằng cao để cắt tròn. Tăng số cạnh để viền mịn hơn.',measure:'Kéo giữa hai điểm để đo chiều dài và góc.',pan:'Kéo để di chuyển bàn giấy. Lăn chuột để zoom.'
  }[tool];
  $('tool-hint').textContent=!learning&&isShapeTool()&&shapePreview
    ? 'Kéo tâm để di chuyển, kéo góc để đổi cỡ, kéo nút tròn để xoay.'
    : text;
  $('measure-options').hidden=learning||tool!=='measure';
  $('ruler-actions').hidden=$('measure-mode').value!=='patch';
  $('shape-settings').hidden=learning||!isShapeTool();
  $('shape-confirm').hidden=learning||!isShapeTool()||!shapePreview;
  if(isShapeTool()&&shapePreview) $('shape-summary').textContent=`${cuts.names[tool]} ${fmt($('cut-w').valueAsNumber)} × ${fmt($('cut-h').valueAsNumber)} mm`;
  for(const el of document.querySelectorAll('[data-shape]')) el.hidden=el.dataset.shape!==tool;
  cuts.sync(tool);
  space.buttons();
  if(space.network.active)$('tool-hint').textContent=space.network.hint;
  $('path-confirm').hidden=!hasPath();
  $('scene-confirm').hidden=tool==='fill'||!space.active||!hasPreview();
  $('scene-region').hidden=!isShapeTool()&&drawnPoints().length<3;
  $('scene-region').textContent=isShapeTool()?'Chọn phần':'Khép vùng';
  $('scene-apply').textContent=isShapeTool()?'Cắt ngay':'Cắt theo nét';
  $('line-size').hidden=tool!=='line';
  $('path-region').hidden=tool==='line'||drawnPoints().length<3;
  $('smooth-settings').hidden=learning||tool!=='freehand';
  $('precision').hidden=tool==='freehand';
  $('vertex-actions').hidden=tool!=='polyline';
  $('line-settings').hidden=learning||!isLineTool();
  if(tool==='line'&&draftPoints.length===2) {
    $('line-length').value=Number(distance(...draftPoints).toFixed(4));
    $('line-angle').value=Number(screenAngle(...draftPoints).toFixed(4));
  }
  $('region-tools').hidden=learning||tool!=='polyline';
  $('region-count').textContent=draftPoints.length<3
    ? `Chọn ít nhất 3 điểm (${draftPoints.length}/3)` : `Vùng kín · ${draftPoints.length} điểm`;
  for(const button of $('region-tools').querySelectorAll('button')) button.disabled=draftPoints.length<(button.hasAttribute('data-fill-drawing')?2:3);
  $('cut-region').disabled=draftPoints.length<3;
  $('path-actions').hidden=learning||tool!=='polyline';
  $('remove-point').disabled=!draftPoints.length;
  $('finish-path').disabled=draftPoints.length<2;
  if(isLineTool()&&tool!=='freehand'&&!learning) syncPointList();
}
for(const b of document.querySelectorAll('[data-fill-drawing]'))b.onclick=()=>selectTool('fill',true);
function selectTool(value,quickFill=false) {
  let transfer=[];
  const quick=quickFill?{width:isLineTool()?slitWidth():null,side:draftSide}:null;
  const fromPen=tool==='freehand';
  if(quick&&fromPen)quick.brush=freeBrush.value;
  if(value==='fill'&&tool!=='fill'&&!learning){
    if(isShapeTool()&&shapePreview){
      const op=shapeOp(null,quickFill);
      if(op)transfer=(op.regions?.flat()||[op.polygon]).map(r=>[...r,r[0]]);
    }else if(isLineTool()&&drawnPoints().length>1){
      try{transfer=cuts.centerlines(drawnPoints());}catch(e){return report(e);}
    }
    if(quickFill&&!transfer.length)return;
    if(transfer.length&&!ink.canLoad(transfer))return toast('Bản vẽ vượt 512 nét hoặc 12.000 điểm. Hãy giảm số bản sao.',true);
  }
  invalidateCut();if(learning) return;
  if(document.body.classList.contains('space-wide'))document.body.classList.remove('space-wide');
  setMobileResult(false);
  $('tool-settings').scrollTop=0;
  ruler.clear();freePoints=[];tool=value;shapePreview=false;draftPoints=[];draftSide=null;drag=null;measurement=null;
  document.querySelectorAll('[data-tool]').forEach(b=>{const on=b.dataset.tool===value;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  map.resetSpread();space.tool(value==='fill'||isShapeTool()||isLineTool());
  if(value==='fill'&&matchMedia('(max-width:900px)').matches&&!document.body.classList.contains('settings-open'))$('settings-btn').click();
  $('editor').style.cursor=value==='pan'?'grab':'crosshair';render(false);
  if(transfer.length)ink.load(transfer,fromPen?transfer.map(()=>({flow:freeFlow})):[],null,quick);
}
function pointerPosition(e,{snap=true,track=false}={}) {
  const matrix=e.paperPoint?{a:1/e.scale,inverse:()=>new DOMMatrix()}:$('editor').getScreenCTM();
  if(!matrix) return [0,0];
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  let p=e.paperPoint||[pt.x,pt.y],snapped=null,locked=false;
  if(snap&&!e.altKey&&$('snap-toggle').checked) {
    const step=Number($('grid-size').value),candidates=[];
    const snapRadius=Math.min(100,9/Math.max(Math.abs(matrix.a),.01));
    try {candidates.push(...ruler.targets(board(),p,snapRadius));}catch{}
    candidates.push(...snapTargets(board(),p,snapRadius));
    if(space.network.active&&state().net)for(const l of state().net.lines)candidates.push([l.a,'vertex'],[l.b,'vertex']);
    const {width:w,height:h}=lesson.paper;
    candidates.push([[w/2,h/2],'center'],[[w/2,0],'edge'],[[w/2,h],'edge'],[[0,h/2],'edge'],[[w,h/2],'edge']);
    candidates.push([[Math.round(p[0]/step)*step,Math.round(p[1]/step)*step],'grid']);
    const tolerance=9/Math.max(Math.abs(matrix.a),.01);
    // Vertices come first and win ties, so a paper corner reads as "Đỉnh", not "Lưới".
    let closest=tolerance;const unsnapped=[...p];
    for(const [q,kind] of candidates){const d=distance(unsnapped,q);if(d<closest-1e-9){p=q;closest=d;snapped={point:q,kind};if(kind==='intersection')break;}}
  }
  const constrain=tool==='fold'?draftPoints.length===1:isLineTool()&&draftPoints.length&&!hasPath();
  if(snap&&!drag?.vertexEdit&&constrain&&(e.shiftKey||$('angle-toggle').checked)) {
    const a=draftPoints.at(-1),d=distance(a,p),theta=Math.round(Math.atan2(p[1]-a[1],p[0]-a[0])/(Math.PI/12))*(Math.PI/12);
    p=[a[0]+d*Math.cos(theta),a[1]+d*Math.sin(theta)];snapped=null;locked=true;
  }
  if(track){lastSnap=snapped;angleLocked=locked;}
  return p.map(v=>Math.max(-LIMITS.coordinate,Math.min(LIMITS.coordinate,v)));
}
function isLineTool() {return ['line','polyline','freehand','bezier'].includes(tool);}
function syncPointList() {
  const list=$('vertex-list');
  const key=JSON.stringify([tool,draftPoints]);
  if(list.dataset.points===key) return;
  list.dataset.points=key;
  const options=draftPoints.map(([x,y],i)=>new Option(`${i+1} · ${fmt(x)}, ${fmt(y)}`,i));
  const limit=tool==='line'?2:tool==='bezier'?4:LIMITS.vertices;
  if(draftPoints.length<limit) options.unshift(new Option('Điểm mới','new'));
  list.replaceChildren(...options);
  editPoint();
}
function editPoint() {
  const index=$('vertex-list').value;
  const [x,y]=draftPoints[index]||['',''];
  $('vertex-x').value=x;
  $('vertex-y').value=y;
  $('set-point').textContent=index!=='new'?'Cập nhật điểm':
    tool==='line'&&draftPoints.length===1?'Đặt điểm cuối':'Thêm điểm';
}
$('vertex-list').addEventListener('change',editPoint);
$('set-point').addEventListener('click',()=>{
  const fields=[$('vertex-x'),$('vertex-y')];
  if(learning||!fields.every(input=>input.reportValidity())) return;
  const point=fields.map(input=>input.valueAsNumber);
  const index=$('vertex-list').value;
  if(draftPoints.some((p,i)=>String(i)!==index&&distance(p,point)<.1)) {
    toast('Hai điểm phải cách nhau ít nhất 0,1 mm.');
    return;
  }
  pointer=null;
  if(index!=='new') draftPoints[Number(index)]=point;
  else if(tool==='line'&&draftPoints.length) draftPoints=[draftPoints[0],point];
  else draftPoints.push(point);
  render(false);
  $('vertex-x').focus();
});
$('precision').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.tagName==='INPUT') {
    e.preventDefault();
    $('set-point').click();
  }
});
function removePoint() {
  draftPoints.pop();
  pointer=null;
  render(false);
}
function finishPath() {
  if(draftPoints.length>=2) cutLine(drawnPoints());
}
function slitWidth() {
  return $('slit-width').checkValidity()?$('slit-width').valueAsNumber:.6;
}
function cutLine(points) {
  try{if($('slit-width').reportValidity())offerCut(cuts.path(points));}catch(e){report(e);}
}
$('path-cancel').onclick=()=>{invalidateCut();draftPoints=[];freePoints=[];render(false);};
$('path-apply').onclick=finishPath;
$('path-region').onclick=()=>cutRegion();
$('resize-line').onclick=()=>{
  const a=draftPoints[0]||[+valueOfInput('vertex-x')||0,+valueOfInput('vertex-y')||0];
  const d=valueOfInput('line-length'),r=-valueOfInput('line-angle')*Math.PI/180;
  if(!Number.isFinite(d+r)||d<.1||d>5000)return toast('Kiểm tra chiều dài và góc.',true);
  draftPoints=[a,[a[0]+d*Math.cos(r),a[1]+d*Math.sin(r)]];render(false);
};
const valueOfInput=id=>$(id).valueAsNumber;
$('insert-point').onclick=()=>{
  const i=Number($('vertex-list').value);
  if(!Number.isInteger(i)||draftPoints.length<2||draftPoints.length>=64)return toast('Chọn đỉnh để chèn điểm vào cạnh.');
  const a=draftPoints[i],b=draftPoints[(i+1)%draftPoints.length];
  draftPoints.splice(i+1,0,a.map((v,k)=>(v+b[k])/2));render(false);
};
$('delete-point').onclick=()=>{
  const i=Number($('vertex-list').value);
  if(Number.isInteger(i)){draftPoints.splice(i,1);render(false);}
};
function smoothFreehand(){
  draftPoints=smoothStroke(freePoints,Number($('smooth').value),strokePixel);
  freeFlow=flowProfile(freePoints,freeSamples,strokePixel);
}
function pointerSamples(event,accept){
  if(event.paperPoint){
    for(const s of event.samples||[])accept(s.point,s.event);
    return;
  }
  const samples=event.getCoalescedEvents?.();
  if(!samples?.length)return;
  const inv=$('editor').getScreenCTM()?.inverse();
  if(!inv)return;
  for(const e of samples){
    const x=inv.a*e.clientX+inv.c*e.clientY+inv.e;
    const y=inv.b*e.clientX+inv.d*e.clientY+inv.f;
    accept([x,y].map(v=>Math.max(-LIMITS.coordinate,Math.min(LIMITS.coordinate,v))),e);
  }
}
function recordInk(event,finish=false) {
  const sample=(p,e)=>{
    const gap=distance(p,freePoints.at(-1));
    if(gap<1e-6||(!finish&&gap<drag.sampleStep))return;
    // Preserve the latest samples when an unusually long stroke fills the buffer.
    if(freePoints.length>=8192){
      freePoints=freePoints.filter((_,i)=>i%2===0);
      freeSamples=freeSamples.filter((_,i)=>i%2===0);
      drag.sampleStep*=1.5;
    }
    freePoints.push(p);freeSamples.push(sensor(e));pointer=p;drag.inkDirty=true;
  };
  pointerSamples(event,sample);
  sample(pointerPosition(event,{snap:false}),event);
}
$('smooth').oninput=()=>{
  $('smooth-value').textContent=$('smooth').value+'%';
  if(tool!=='freehand'||!freePoints.length||!draftPoints.length)return;
  smoothFreehand();updateHint();queueCanvasRender();
};
$('slit-width').required=true;
$('free-width').oninput=()=>{
  $('slit-width').value=$('free-width').value;
  $('slit-width').dispatchEvent(new Event('input',{bubbles:true}));
};
$('slit-width').addEventListener('input',()=>{
  $('free-width').value=slitWidth();
  $('free-width-value').textContent=$('free-width').value.replace('.',',')+' mm';
  queueCanvasRender();
});
$('cut-region').addEventListener('click',()=>cutRegion());
const regionDialog=$('region-dialog');
const sides=['outside','inside'];
let sideNames,choices,pendingCut,pendingPieces,cutRequest=0;
// A canceled or redrawn cut may still have a worker response in flight.
function invalidateCut(){cutRequest++;}
$('editor').addEventListener('pointerdown',invalidateCut);
$('tool-settings').addEventListener('input',invalidateCut);

async function offerCut(op) {
  const request=++cutRequest;
  try {
    const stamp=revision;
    const checked=validateLesson(appendOperation(lesson,op)).operations.at(-1);
    const {snapshot,parts}=await compute('apply',{state:state(),op:checked},documentToken);
    if(request!==cutRequest||stamp!==revision||learning||regionDialog.open)return;
    counts.set(snapshot,parts.length);
    if(parts.length<=1||parts.length<=pieceCount(state())) return commit(checked,snapshot);
    pause();
    pendingCut=checked;
    pendingPieces=parts;
    pointer=null;
    const picker=$('part-index');
    picker.replaceChildren(...parts.map((pieces,i)=>{
      const share=100*materialArea({pieces})/materialArea(state());
      return new Option(`Mảnh ${i+1} · ${share.toFixed(1)}%`,i);
    }));
    showParts();
    regionDialog.showModal();
    return true;
  } catch(error) {if(request===cutRequest)report(error);}
}
function showParts() {
  const index=Number($('part-index').value),count=$('part-index').length;
  showChoices({
    outside:{...pendingCut,part:{index,rest:false}},
    inside:{...pendingCut,part:{index,rest:true}}
  },{outside:`Mảnh ${index+1}`,inside:count===2?'Mảnh 2':'Các mảnh còn lại'},{
    outside:{paper:lesson.paper,pieces:pendingPieces[index]},
    inside:{paper:lesson.paper,pieces:pendingPieces.flatMap((parts,i)=>i===index?[]:parts)}
  });
}
$('part-index').addEventListener('change',showParts);
$('keep-all').addEventListener('click',()=>{
  regionDialog.close();
  commit(pendingCut);
});
const regionOperation=keep=>cuts.path(drawnPoints(),keep);
let products=null;
for(const [id,keep] of [['remove-inside','outside'],['remove-outside','inside']]){
  $(id).onclick=()=>{try{commit(regionOperation(keep));}catch(e){report(e);}};
}
$('split-direct').addEventListener('click',async()=>{
  if(await cutRegion()) $('split-products').click();
});
function chooseShapePart() {
  const inside=shapeOp(null,true,'inside'),outside=shapeOp(null,true,'outside');
  if(inside&&outside)cutRegion({inside,outside});
}
$('shape-parts').addEventListener('click',chooseShapePart);
$('shape-choose').addEventListener('click',chooseShapePart);
async function cutRegion(operations) {
  if(!operations&&drawnPoints().length<3) return;
  const request=++cutRequest;
  pause();
  pointer=null;
  renderCanvases();
  try {
    pendingCut=null;
    const pair=operations||{outside:regionOperation('outside'),inside:regionOperation('inside')};
    const stamp=revision;
    const [outside,inside]=await Promise.all(sides.map(side=>compute('apply',{state:state(),op:pair[side]},documentToken)));
    if(request!==cutRequest||stamp!==revision||learning||regionDialog.open)return;
    showChoices(pair,{outside:'Phần ngoài',inside:'Phần trong'},{outside:outside.snapshot,inside:inside.snapshot});
    regionDialog.showModal();
    return true;
  } catch(error) {if(request===cutRequest)report(error);}
}
function showChoices(operations,names,results) {
  products=null;
  choices=operations;
  sideNames=names;
  for(const side of sides) {
    const result=results[side];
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
  $('keep-'+side).addEventListener('click',async()=>{
    if(products) {
      const {lesson:product,id}=products[side];
      if(await openLesson(product,{id})) regionDialog.close();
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
  const buttons=regionDialog.querySelectorAll('button,select');
  buttons.forEach(b=>b.disabled=true);
  $('region-error').hidden=true;
  try {
    const pair={},updatedAt=new Date().toISOString();
    for(const side of sides) {
      const candidate=appendOperation(lesson,choices[side]);
      const suffix=' — '+sideNames[side];
      candidate.title=lesson.title.trim().slice(0,120-suffix.length)+suffix;
      const {validated}=await compute('compile',candidate,documentToken);
      pair[side]={id:newID(),lesson:validated,updatedAt};
    }
    await saveProducts([pair.inside,pair.outside]);
    products=pair;
    shapePreview=false;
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
function isShapeTool() {return shapes.includes(tool);}
function shapeBox({a,b}) {
  return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,w:Math.abs(a[0]-b[0]),h:Math.abs(a[1]-b[1])};
}
function currentBox() {
  return Object.fromEntries(['x','y','w','h','angle'].map(key=>[key,$('cut-'+key).valueAsNumber]));
}
function setBox(values) {
  for(const [key,value] of Object.entries(values)) {
    $('cut-'+key).value=Number(value.toFixed(4));
  }
}
function changeHandle(event) {
  pointer=pointerPosition(event,{snap:false});
  const updated=transformBox(drag.box,drag.handle,drag.a,pointer,event.shiftKey);
  setBox(updated);
  updateHint();
  queueOverlayRender();
  queueResult();
}
function shapeOp(selection,warn=false,keep) {
  const values=selection?shapeBox(selection):{};
  for(const input of $('shape-settings').querySelectorAll('input[id^=cut-]')) {
    const key=input.id.slice(4);
    if(input.parentElement.hidden||key in values) continue;
    if(!input.checkValidity()) {
      if(warn) input.reportValidity();
      return null;
    }
    values[key]=input.valueAsNumber;
  }
  const {x,y,w,h}=values;
  if(w<.1||h<.1) return null;
  try{return cuts.shape(tool,values,keep);}catch(error){if(warn)report(error);return null;}
}
function applyShape() {
  const op=shapeOp(null,true);
  if(op)offerCut(op);
}
function previewShape() {
  shapePreview=true;
  updateHint();
  queueOverlayRender();
  queueResult();
}
for(const input of $('shape-settings').querySelectorAll('input[id^=cut-]')) {
  input.required=true;
  input.addEventListener('input',previewShape);
}
$('preview-shape').addEventListener('click',previewShape);
$('apply-shape').addEventListener('click',applyShape);
$('shape-apply').addEventListener('click',applyShape);
$('shape-cancel').addEventListener('click',()=>{invalidateCut();shapePreview=false;render(false);});
$('scene-cancel').onclick=()=>{invalidateCut();draftPoints=[];freePoints=[];shapePreview=false;drag=null;render(false);};
$('scene-apply').onclick=()=>isShapeTool()?applyShape():finishPath();
$('scene-region').onclick=()=>isShapeTool()?chooseShapePart():cutRegion();
$('editor').addEventListener('pointerdown',beginDrawing);
function beginDrawing(e){
  if(!e.isPrimary)return;
  if(e.target.dataset.joint)return space.changeChoice(e.target.dataset.joint);
  if(e.target.dataset.layer){
    map.resetSpread();
    if(tool==='fold'||tool==='pan')return space.choose(e.target.dataset.layer);
    renderCanvases();
  }
  if(space.busy)return;
  if(map.spread||!$('stack-card').hidden){map.resetSpread();renderCanvases();}
  $('stack-info').hidden=true;
  if(e.button===1) {
    e.preventDefault();
    $('editor').setPointerCapture(e.pointerId);
    drag={pan:true,screen:[e.clientX,e.clientY],box:zoomBox,matrix:$('editor').getScreenCTM()};
    return;
  }
  if(learning||e.button!==0) return;
  pause();
  if(!e.paperPoint){
    $('editor').setPointerCapture(e.pointerId);
    $('editor').focus({preventScroll:true,focusVisible:false});
  }
  const raw=pointerPosition(e,{snap:false});
  if(!draftPoints.length||tool==='freehand')draftSide=e.paperSide;
  if(tool==='fill'){
    drag={sketch:true};ink.down(ink.snap?pointerPosition(e):raw,e,e.scale||editorScale());return;
  }
  const handle=e.target.dataset.handle;
  if(isShapeTool()&&shapePreview&&handle) {
    drag={a:raw,handle,box:currentBox()};
    lastSnap=null;
    return;
  }
  if(tool==='freehand'){
    ++resultSerial;clearTimeout(resultTimer);
    lastSnap=null;angleLocked=false;pointer=raw;
    strokePixel=e.scale||editorScale();
    drag={drawing:true,sampleStep:.35*strokePixel};
    freePoints=[raw];freeSamples=[sensor(e)];freeFlow=undefined;draftPoints=[raw];
    $('cursor-hud').hidden=true;
    updateHint();renderCanvases();return;
  }
  const p=pointerPosition(e);
  pointer=p;
  if(tool==='measure'&&ruler.mark(p))return;
  if(['polyline','line','bezier'].includes(tool)&&draftPoints.length) {
    const index=closestVertex(draftPoints,raw,(e.pointerType==='touch'?14:8)*editorScale());
    if(index>=0&&!e.altKey) {
      drag={vertexEdit:true,index,original:draftPoints[index],a:raw,moved:false};
      return;
    }
  }
  if(tool==='polyline'){
    if(draftPoints.length>=3&&distance(p,draftPoints[0])<.1) return cutRegion();
    if(draftPoints.length>=LIMITS.vertices) return toast('Tối đa 64 điểm. Chọn cách cắt để hoàn tất.');
    if(!draftPoints.length||distance(draftPoints.at(-1),p)>=.1) draftPoints.push(p);
    render(false);
  } else if(tool==='bezier') {
    drag={drawing:true,a:raw,b:raw};draftPoints=[raw];updateHint();
  } else if(tool==='line') {
    if(draftPoints.length>=2)draftPoints=[];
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
}
$('editor').addEventListener('pointermove',moveDrawing);
function moveDrawing(e){
  if(!e.paperPoint&&!drag&&!learning)map.inspect(pointerPosition(e,{snap:false}));
  if(!e.isPrimary) return;
  hovering=true;
  if(drag?.pan||tool==='pan'&&drag) {
    const dx=(e.clientX-drag.screen[0])/drag.matrix.a;
    const dy=(e.clientY-drag.screen[1])/drag.matrix.d;
    zoomBox={...drag.box,x:drag.box.x-dx,y:drag.box.y-dy};
    $('cursor-hud').hidden=true;
    queueCanvasRender();
    return;
  }
  if(tool==='fill'&&!learning){
    if(ink.sampling)pointerSamples(e,ink.move);
    const p=pointerPosition(e,{snap:ink.snap});ink.move(p,e);
    pointer=p;
    if(!drag&&!e.paperPoint)queueOverlayRender();
    $('pointer-label').textContent=p.map(v=>v.toFixed(1)).join(', ')+' mm';return;
  }
  if(tool==='freehand'&&!learning){
    if(drag?.drawing){recordInk(e);queueOverlayRender();}
    else {
      pointer=pointerPosition(e,{snap:false});
      if(!e.paperPoint)queueOverlayRender();
      $('pointer-label').textContent=`${pointer[0].toFixed(1)}, ${pointer[1].toFixed(1)} mm`;
    }
    return;
  }
  if(drag?.drawing) {
    pointer=pointerPosition(e,{snap:false});
    draftPoints=pointerPath(tool,drag.a,pointer);
    queueOverlayRender();return;
  }
  if(drag?.handle) {
    changeHandle(e);
    updateHud(e);
    return;
  }
  pointer=pointerPosition(e,{track:true});$('pointer-label').textContent=`${pointer[0].toFixed(1)}, ${pointer[1].toFixed(1)} mm`;
  if(drag) {
    if(drag.vertexEdit) {
      if(distance(drag.a,pointerPosition(e,{snap:false}))>3*editorScale()) drag.moved=true;
      if(drag.moved) draftPoints[drag.index]=pointer;
    } else drag.b=pointer;
  }
  queueOverlayRender();
  updateHud(e);
}
$('editor').addEventListener('pointerleave',()=>{
  $('stack-info').hidden=true;
  hovering=false;lastSnap=null;$('cursor-hud').hidden=true;$('pointer-label').textContent='— mm';queueOverlayRender();
});
$('editor').addEventListener('pointerup',endDrawing);
function endDrawing(e){
  if(!drag||!e.isPrimary) return;
  const d=drag;
  if(d.sketch){
    if(ink.sampling)pointerSamples(e,ink.move);
    pointer=pointerPosition(e,{snap:ink.snap});
    hovering=!e.paperPoint&&e.pointerType!=='touch';
    drag=null;ink.up(pointer,e);return;
  }
  if(d.pan) {
    drag=null;
    renderCanvases();
    return;
  }
  $('cursor-hud').hidden=true;
  if(d.handle) {
    changeHandle(e);
    drag=null;
    return;
  }
  if(d.drawing){
    if(tool==='bezier')draftPoints=pointerPath(tool,d.a,pointerPosition(e,{snap:false}));
    else {
      recordInk(e,true);
      smoothFreehand();
      if(draftPoints.length<2)draftPoints=[];
    }
    drag=null;pointer=null;render(false);return;
  }
  if(d.vertexEdit) {
    drag=null;
    if(tool==='polyline'&&!d.moved&&d.index===0&&draftPoints.length>=3) return cutRegion();
    if(d.moved) {
      const p=draftPoints[d.index];
      if(draftPoints.some((q,i)=>i!==d.index&&distance(p,q)<.1)) {
        draftPoints[d.index]=d.original;
        toast('Hai đỉnh quá gần nhau.');
      }
    }
    pointer=null;
    render(false);
    return;
  }
  if(tool!=='pan')d.b=pointerPosition(e);
  drag=null;
  if(tool==='line') {
    pointer=d.b;
    if(distance(d.a,d.b)>=.1)draftPoints=[d.a,d.b];
    render(false);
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
}
$('editor').addEventListener('pointercancel',cancelDrawing);
function cancelDrawing(){
  if(drag?.sketch)ink.cancel();
  if((tool==='line'||drag?.drawing)&&!drag?.pan){draftPoints=[];freePoints=[];}
  if(drag?.handle) setBox(drag.box);
  if(drag?.vertexEdit) draftPoints[drag.index]=drag.original;
  drag=null;
  render(false);
}
function zoom(factor,pivot) {
  const original=fitBox(board());
  if(zoomBox.width*factor<original.width/8||zoomBox.width*factor>original.width*4) return;
  const p=pivot||[zoomBox.x+zoomBox.width/2,zoomBox.y+zoomBox.height/2];
  zoomBox={x:p[0]-(p[0]-zoomBox.x)*factor,y:p[1]-(p[1]-zoomBox.y)*factor,width:zoomBox.width*factor,height:zoomBox.height*factor};renderCanvases();
}
$('editor').addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.12:1/1.12,pointerPosition(e,{snap:false}));},{passive:false});
document.querySelectorAll('[data-zoom]').forEach(button=>button.addEventListener('click',()=>{const value=button.dataset.zoom;if(value==='fit'){zoomBox=fitBox(board());renderCanvases();}else zoom(value==='in'?1/1.2:1.2);}));
$('tool-buttons').addEventListener('click',e=>{const button=e.target.closest('[data-tool]');if(button)selectTool(button.dataset.tool);});
$('fold-v').addEventListener('click',()=>{const b=worldBounds(board()),x=b.x+b.width/2;commit({type:'fold',a:[x,b.y],b:[x,b.y+b.height],side:-1,kind:$('fold-kind').value,note:'Gấp nửa phải sang trái theo đường giữa khung giấy hiện tại.'});});
$('fold-h').addEventListener('click',()=>{const b=worldBounds(board()),y=b.y+b.height/2;commit({type:'fold',a:[b.x,y],b:[b.x+b.width,y],side:1,kind:$('fold-kind').value,note:'Gấp nửa dưới lên trên theo đường giữa khung giấy hiện tại.'});});
$('numeric-fold').addEventListener('click',()=>{
  const values=['ax','ay','bx','by'].map(id=>Number($(id).value));
  if(values.some(v=>!Number.isFinite(v)||Math.abs(v)>LIMITS.coordinate)){toast('Tọa độ phải nằm trong -5000 đến 5000 mm.',true);return;}
  const a=values.slice(0,2),b=values.slice(2);
  if(distance(a,b)<.1){toast('Hai điểm phải khác nhau.',true);return;}
  const style=$('fold-construct').value,d=+$('fold-offset').value,len=distance(a,b);
  const u=[(b[0]-a[0])/len,(b[1]-a[1])/len],n=[-u[1],u[0]];
  const at=(p,v,k)=>p.map((x,i)=>x+k*v[i]);
  const q=at(a,u,style==='bisect'?len/2:d);
  selectTool('fold');
  draftPoints=style==='exact'?[a,b]:style==='parallel'?[at(a,n,d),at(b,n,d)]:[q,at(q,n,len)];
  render(false);
});
async function pleat(mirror){
  if(learning||space.busy||pending())return toast('Hoàn tất bản nháp trước khi gấp.',true);
  const vertical=$('pleat-direction').value==='x',b=worldBounds(board());
  const strips=mirror?4:+$('pleat-count').value,angle=+$('pleat-angle').value;
  if(!Number.isInteger(strips)||strips<2||strips>24||angle<1||angle>180)return toast('Chọn 2–24 dải, góc từ 1° đến 180°.',true);
  try{
    const steps=mirror?[3,1]:Array.from({length:strips-1},(_,i)=>strips-i-1);
    const stamp=revision;
    if(!await askConfirm({title:mirror?'Gấp hai mép vào giữa?':'Gấp thành '+strips+' dải?',message:'Thêm '+steps.length+' nếp '+angle+'°.'+(lesson.cursor<lesson.operations.length?' Các bước sau vị trí hiện tại sẽ được thay thế.':''),ok:'Áp dụng'})||stamp!==revision)return;
    let candidate=lesson;
    for(const [i,k] of steps.entries()){
      const x=b.x+b.width*k/strips,y=b.y+b.height*k/strips;
      const side=(vertical?-1:1)*(mirror&&i?-1:1),n=angle*(!mirror&&i%2?-1:1);
      candidate=appendOperation(candidate,{type:'fold',a:vertical?[x,b.y]:[b.x,y],b:vertical?[x,b.y+b.height]:[b.x+b.width,y],side,angle:n,kind:n<0?'mountain':'valley',note:mirror?'Gấp hai mép vào giữa.':'Gấp quạt · Nếp '+(i+1)});
    }
    if(await replaceProject(candidate)&&angle<180)await space.toggle(true);
  }catch(e){report(e);}
}
$('pleat').onclick=()=>pleat(false);
$('mirror-fold').onclick=()=>pleat(true);
$('screen-fold').onclick=async()=>{
  if(learning||space.busy||pending())return toast('Hoàn tất bản nháp trước khi gấp.',true);
  if(state().folds?.length)return toast('Chọn Mở hết giấy trước khi tạo bộ nếp bình phong mới.',true);
  const vertical=$('pleat-direction').value==='x',stamp=revision;
  const steps=screenFolds(worldBounds(state()),vertical);
  const ok=await askConfirm({title:'Gấp bình phong 8 dải '+(vertical?'dọc':'ngang')+'?',
    message:'Thêm 7 nếp như mẫu Hoàng hôn, bắt đầu với 26° rồi xen kẽ −52° và 52°.'+
      (lesson.cursor<lesson.operations.length?' Các bước sau vị trí hiện tại sẽ được thay thế.':''),ok:'Gấp trong 3D'});
  if(!ok||stamp!==revision)return;
  try{
    const candidate=steps.reduce(appendOperation,lesson);
    if(await replaceProject(candidate))await space.toggle(true);
  }catch(error){report(error);}
};
$('unfold-btn').addEventListener('click',()=>commit({type:'unfold',note:'Mở lần lượt các nếp gấp về mặt phẳng ban đầu.'}));
for(const id of ['grid-toggle','snap-toggle','angle-toggle','grid-size','margin','mesh-toggle','fold-kind']) $(id).addEventListener('change',renderCanvases);
function setPreview(folded) {
  previewFolded=folded;
  $('preview-flat').classList.toggle('selected',!folded);$('preview-folded').classList.toggle('selected',folded);
  $('preview-flat').setAttribute('aria-pressed',String(!folded));$('preview-folded').setAttribute('aria-pressed',String(folded));
  renderCanvases();
}
function toggleCreases() {
  showCreases=!showCreases;$('crease-toggle').setAttribute('aria-pressed',String(showCreases));
  if(showCreases&&previewFolded) setPreview(false); else renderCanvases();
}
$('preview-flat').addEventListener('click',()=>setPreview(false));
$('preview-folded').addEventListener('click',()=>setPreview(true));
$('crease-toggle').addEventListener('click',toggleCreases);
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
  shapePreview=false;
  draftPoints=[];
  drag=null;
  measurement=null;
  setMobileResult(false);
  learning=true;
  if(playFromStart||lesson.cursor===lesson.operations.length)goto(0);
  $('play-btn').innerHTML=icon('pause');$('play-btn').setAttribute('aria-label','Tạm dừng');render(false);
  playTimer=setTimeout(playbackTick,Number($('play-speed').value));
}
$('play-btn').addEventListener('click',play);
$('play-speed').addEventListener('change',()=>{if(playTimer){pause();play();}});
$('play-mode').addEventListener('click',()=>{
  pause();
  learning=!learning;
  shapePreview=false;
  draftPoints=[];
  drag=null;
  $('cursor-hud').hidden=true;
  if(learning) {
    setMobileResult(false);
    goto(0);
  } else render(false);
});
$('learning-exit').addEventListener('click',()=>{if(learning)$('play-mode').click();});
$('lesson-title').addEventListener('input',()=>{lesson.title=$('lesson-title').value.trim()||'Bài không tên';touch();});
$('new-btn').addEventListener('click',()=>openLesson(blank()));
$('resize-paper').addEventListener('click',async()=>{
  const w=Number($('paper-width').value),h=Number($('paper-height').value);
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<50||w>500||h<50||h>500){toast('Kích thước giấy từ 50 đến 500 mm.',true);return;}
  if(lesson.operations.length&&!await askConfirm({title:'Đổi kích thước giấy?',message:'Thao tác này tạo bài trống và thay bản nháp hiện tại. Hãy Lưu bài hoặc Xuất JSON trước nếu cần giữ lại.',ok:'Tạo bài trống',danger:true}))return;
  openLesson(blank({...lesson.paper,width:w,height:h}),{ask:false});
});
function changePaperColors(front,back) {
  if(learning) return;
  lesson.paper={...lesson.paper,front,back};
  // Snapshots share the same paper, but their geometry is independent.
  states.recolor(lesson.paper);
  space.refresh();
  $('front-color').value=front;
  $('back-color').value=back;
  touch();
  render(true);
}
for(const id of ['front-color','back-color']) {
  $(id).addEventListener('change',()=>changePaperColors($('front-color').value,$('back-color').value));
}
$('save-btn').addEventListener('click',async()=>{
  try {
    const payload=validateLesson(lesson),atRevision=revision,atDocument=documentToken,id=savedId||newID();
    $('save-btn').disabled=true;
    const updatedAt=new Date().toISOString();
    try{await saveLesson({id,lesson:payload,updatedAt},savedId?savedVersion:undefined);}
    catch(e){
      if(!e.message.includes('tab khác')||!await askConfirm({title:'Xung đột phiên bản',message:e.message,ok:'Lưu bản sao'}))throw e;
      const copy=newID();
      await saveLesson({id:copy,lesson:payload,updatedAt});
      if(atDocument===documentToken){savedId=copy;savedVersion=updatedAt;dirty=revision!==atRevision;scheduleDraft();}
      return toast('Đã lưu thành bản sao.');
    }
    if(documentToken===atDocument)savedVersion=updatedAt;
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
// Build the printable document only while printing. User notes are text nodes.
let trueScale=false;
$('print-template').onclick=()=>{
  $('output-dialog').close();
  trueScale=true;
  try{window.print();}finally{trueScale=false;}
};
window.addEventListener('beforeprint',()=>{
  if(!lesson) return;
  pause();
  const root=$('print-lesson');
  root.replaceChildren();root.classList.remove('full-scale');
  if(trueScale) {
    const lines=$('export-creases').checked?creaseSegments(lesson.operations,states,lesson.cursor):[];
    printSheets(root,state(),lines,lesson.title,$('paper-format').value);return;
  }
  const textBlock=(parent,tag,text)=>{
    const block=document.createElement(tag);
    block.textContent=text;
    parent.append(block);
  };
  const header=document.createElement('header');
  const title=document.createElement('div');
  textBlock(title,'h1',lesson.title);
  textBlock(title,'p',`ORI Studio · ${lesson.paper.width} × ${lesson.paper.height} mm · ${lesson.operations.length} bước`);
  header.append(title);
  header.insertAdjacentHTML('beforeend',thumbnail(states.at(-1),false));
  root.append(header);
  lesson.operations.forEach((op,index)=>{
    const row=document.createElement('article');
    const info=document.createElement('div');
    textBlock(info,'h2',`${index+1}. ${labelFor(op)}`);
    textBlock(info,'p',description(op));
    row.insertAdjacentHTML('afterbegin',stepDiagram(states[index],op));
    row.append(info);
    row.insertAdjacentHTML('beforeend',thumbnail(states[index+1]));
    root.append(row);
  });
});
window.addEventListener('afterprint',()=>$('print-lesson').replaceChildren());
$('print-btn').addEventListener('click',()=>window.print());
$('export-btn').addEventListener('click',()=>{try{download(new Blob([JSON.stringify(validateLesson(lesson),null,lesson.schemaVersion>=3?0:2)],{type:'application/json'}),filename('json'));}catch(error){report(error);}});
$('import-btn').addEventListener('click',()=>$('json-file').click());
$('json-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{if(file.size>32*1024*1024)throw new Error('File JSON tối đa 32 MB.');const value=JSON.parse(await file.text());if(value.schemaVersion<3&&file.size>2*1024*1024)throw new Error('File JSON cũ tối đa 2 MB.');if(await loadLesson(value,{isDirty:true}))toast('Đã kiểm tra và nhập bài học.');}catch(error){report(error);}
});
$('export-options').addEventListener('click',()=>{
  pause();
  $('output-dialog').showModal();
});
$('paper-format').onchange=()=>$('print-template').lastChild.textContent='In hoặc lưu PDF 1:1 trên '+$('paper-format').value;
for(const [id,ext,type,make] of [['dxf-export','dxf','application/dxf',dxf],['layers-svg','svg','image/svg+xml',layersSVG],['sequence-export','zip','application/zip',sequence]]){
  $(id).onclick=()=>{
    try{
      if(hasPreview())throw new Error('Áp dụng hoặc hủy bản xem trước rồi xuất.');
      const data=make===sequence?sequence(states):new Blob([make(state(),creaseSegments(lesson.operations,states,lesson.cursor))],{type});
      download(data,filename(ext));
    }catch(e){report(e);}
  };
}
function outputArt() {
  const lines=$('export-creases').checked&&!previewFolded
    ? creaseSegments(lesson.operations,states,lesson.cursor) : [];
  return ($('export-outline').checked?outlineArt:exportSVG)(resultView(state()),previewFolded,lines);
}
$('svg-export').addEventListener('click',()=>{try{download(new Blob([outputArt()],{type:'image/svg+xml'}),filename('svg'));}catch(e){report(e);}});
$('png-export').addEventListener('click',async()=>{
  const name=filename('png');
  const size=Number($('png-size').value);
  const white=$('png-white').checked;
  const button=$('png-export');button.disabled=true;
  try{
    if(size>4096)toast('Đang dựng PNG theo từng vùng…');
    download(await png(outputArt(),size,white),name);
  }catch(error){report(error);}finally{button.disabled=hasPreview();}
});
$('note-btn').addEventListener('click',()=>{if(!lesson.cursor)return;pause();$('note-input').value=lesson.operations[lesson.cursor-1].note||'';$('note-dialog').showModal();});
$('note-save').addEventListener('click',()=>{if(lesson.cursor){lesson.operations[lesson.cursor-1].note=$('note-input').value.slice(0,1200);touch();render(true);}$('note-dialog').close();});
$('help-btn').addEventListener('click',()=>{$('help-dialog').showModal();pause();});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
$('rename').addEventListener('click',()=>{
  $('lesson-title').focus();
  $('lesson-title').select();
});
$('lesson-title').addEventListener('change',()=>{$('lesson-title').value=lesson.title;});
$('lesson-title').addEventListener('keydown',e=>{if(e.key==='Enter') e.currentTarget.blur();});
for(const name of ['grid','snap']) {
  $(name+'-btn').addEventListener('click',()=>$(name+'-toggle').click());
}
function setMobileResult(enabled) {
  document.body.classList.toggle('show-result',enabled);
  $('mobile-preview').setAttribute('aria-pressed',String(enabled));
  $('mobile-preview').innerHTML=enabled?icon('workspace')+'Bàn gấp & cắt':icon('eye')+'Thành phẩm';
}
$('mobile-preview').addEventListener('click',()=>{
  setMobileResult(!document.body.classList.contains('show-result'));
  renderCanvases();
});
$('settings-btn').addEventListener('click',()=>{
  const opened=document.body.classList.toggle('settings-open');
  $('settings-btn').setAttribute('aria-expanded',String(opened));
});
function expandEditor(on) {
  document.body.classList.toggle('expanded',on);
  $('expand-editor').setAttribute('aria-pressed',String(on));
  $('expand-editor').title=on?'Thu gọn bàn giấy':'Mở rộng bàn giấy';
  $('expand-editor').setAttribute('aria-label',$('expand-editor').title);
  queueCanvasRender();
}
$('expand-editor').addEventListener('click',()=>expandEditor(!document.body.classList.contains('expanded')));
new ResizeObserver(queueCanvasRender).observe($('editor-wrap'));
window.matchMedia('(max-width:720px)').addEventListener('change',()=>{
  setMobileResult(false);
  expandEditor(false);
});
const paperColors=[
  ['Đỏ đất','#e66546','#fa9671'],['Vàng nghệ','#e4a435','#ffdc87'],
  ['Xanh ngọc','#378a79','#87c8ac'],['Xanh biển','#477cb1','#98c2e4'],
  ['Tím hoa cà','#9677b3','#c7b6e1'],['Hồng mẫu đơn','#cd517a','#f3a9be']
];
for(const [label,front,back] of [...paperColors,['Chọn màu mặt trước']]) {
  const swatch=document.createElement('button');
  swatch.title=label;
  swatch.setAttribute('aria-label',label);
  if(front) {
    swatch.style.setProperty('--front',front);
    swatch.dataset.color=front;
  }
  swatch.addEventListener('click',()=>{
    if(learning) return;
    if(!front) return $('front-color').click();
    changePaperColors(front,back);
  });
  $('palette').append(swatch);
}
// The viewer has its own camera. Export coordinates always remain in paper millimetres.
let viewerScale=1,viewerAngle=0,viewerOffset=[0,0],viewerDrag=null,viewerBounds;
const viewer=$('large-preview');
function updateViewer() {
  const base=viewerBounds;
  const size=Math.max(base.width,base.height)/viewerScale;
  const cx=base.x+base.width/2,cy=base.y+base.height/2;
  const box={x:cx-size/2-viewerOffset[0],y:cy-size/2-viewerOffset[1],width:size,height:size};
  viewer.setAttribute('viewBox',`${box.x} ${box.y} ${size} ${size}`);
  viewer.querySelector('[data-art]').setAttribute('transform',`rotate(${viewerAngle} ${cx} ${cy})`);
  $('viewer-reset').textContent=Math.round(viewerScale*100)+'%';
}
function resetViewer() {
  viewerScale=1;
  viewerAngle=0;
  viewerOffset=[0,0];
  viewerDrag=null;
  updateViewer();
}
$('expand-preview').addEventListener('click',()=>{
  viewer.classList.toggle('dark',$('mat-toggle').getAttribute('aria-pressed')==='true');
  pause();
  const {snapshot,invalid}=previewResult();
  if(invalid) return;
  const view=resultView(snapshot);
  viewerBounds=fitBox(view,previewFolded);
  $('viewer-title').textContent=shapePreview?'Xem trước · '+lesson.title:lesson.title;
  $('viewer').showModal();
  viewer.replaceChildren();
  const creases=showCreases&&!previewFolded?creaseSegments(lesson.operations,states,lesson.cursor):[];
  renderSVG(viewer,view,{folded:previewFolded,creases});
  const art=document.createElementNS(viewer.namespaceURI,'g');
  art.dataset.art='';
  art.append(...viewer.children);
  viewer.append(art);
  resetViewer();
});
function zoomViewer(factor) {
  viewerScale=Math.max(.5,Math.min(6,viewerScale*factor));
  updateViewer();
}
$('viewer-plus').onclick=()=>zoomViewer(1.25);
$('viewer-minus').onclick=()=>zoomViewer(.8);
$('viewer-reset').onclick=resetViewer;
$('viewer-bg').onclick=()=>viewer.classList.toggle('dark');
$('viewer-rotate').onclick=()=>{viewerAngle=(viewerAngle+90)%360;updateViewer();};
viewer.addEventListener('wheel',e=>{e.preventDefault();zoomViewer(e.deltaY>0?.9:1/.9);},{passive:false});
viewer.onpointerdown=e=>{
  viewer.setPointerCapture(e.pointerId);
  viewerDrag={x:e.clientX,y:e.clientY,offset:viewerOffset};
};
viewer.onpointermove=e=>{
  if(!viewerDrag)return;
  const {x,y,offset}=viewerDrag,scale=viewer.getScreenCTM().a;
  viewerOffset=[offset[0]+(e.clientX-x)/scale,offset[1]+(e.clientY-y)/scale];
  updateViewer();
};
viewer.onlostpointercapture=()=>{viewerDrag=null;};
$('studio-tab').addEventListener('click',()=>window.scrollTo({top:0,behavior:'smooth'}));
function filterLibrary() {
  const normalize=text=>text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d');
  const query=normalize($('library-search').value.trim()),folder=$('library-folder').value;
  let matches=0;
  for(const id of ['saved-list','template-list']) {
    const list=$(id);
    let count=0;
    for(const card of list.querySelectorAll('.lesson-card')) {
      const mode=$('library-filter').value;
      const keep=mode==='all'?!card.dataset.trash&&!card.dataset.draft:
        mode==='star'?card.dataset.star&&!card.dataset.trash:mode==='draft'?card.dataset.draft:card.dataset.trash;
      card.hidden=!keep||!!folder&&folder!==card.dataset.folder||!normalize(card.querySelector('h4').textContent+' '+(card.dataset.tags||'')).includes(query);
      if(!card.hidden) count++;
    }
    matches+=count;
    list.parentElement.hidden=count===0&&(id==='template-list'||!!query);
  }
  $('no-matches').hidden=matches>0;
}
$('library-search').addEventListener('input',filterLibrary);
$('library-filter').onchange=$('library-folder').onchange=filterLibrary;
function folders(){
  const input=$('library-folder'),value=input.value;
  const names=new Set([...$('saved-list').children].map(c=>c.dataset.folder).filter(Boolean));
  input.replaceChildren(new Option('Mọi thư mục',''),...[...names].sort().map(s=>new Option(s,s)));
  if(names.has(value))input.value=value;
}
$('backup').onclick=async()=>{
  try{
    await flushDraft();
    const records=await listLessons(true),drafts=await listDrafts();
    const data=JSON.stringify({format:'ori-library',version:1,records,drafts});
    download(new Blob([data],{type:'application/json'}),'ORI-'+new Date().toISOString().slice(0,10)+'.ori');
  }catch(e){$('library-status').textContent=e.message;}
};
$('restore').onclick=()=>$('ori-file').click();
$('ori-file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  const status=$('library-status');
  try{
    if(file.size>128*1024*1024)throw new Error('Gói sao lưu vượt 128 MB.');
    const data=JSON.parse(await file.text());
    if(data.format!=='ori-library'||data.version!==1||!Array.isArray(data.records)||!Array.isArray(data.drafts))throw new Error('Gói .ori không hợp lệ.');
    const records=[];
    for(const row of [...data.records,...data.drafts]){
      status.textContent='Đang kiểm tra dự án '+(records.length+1);
      const {validated}=await compute('compile',row.lesson);
      const draft=data.drafts.includes(row);
      const record={id:newID(),updatedAt:new Date().toISOString(),lesson:validated,trash:!!row.trash,
        star:!!row.star,folder:draft?'Bản nháp':String(row.folder||'').slice(0,96),tags:String(row.tags||'').slice(0,96)};
      if(draft&&row.sketch)record.sketch=ink.validate(row.sketch);
      records.push(record);
    }
    if(!records.length)throw new Error('Gói không chứa dự án.');
    if(!await askConfirm({title:'Nhập '+records.length+' bản sao?',message:'Giữ dự án hiện tại. Bản nháp được lưu vào thư mục Bản nháp.',ok:'Nhập'}))return;
    await importRecords(records);await openLibrary();
    status.textContent='Đã nhập '+records.length+' dự án.';
  }catch(err){status.textContent=err.message;}
};
let libraryRequest=0;
const cardObserver=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting) {
    cardObserver.unobserve(entry.target);entry.target.paint();
  }
},{root:$('library-dialog'),rootMargin:'120px'});
$('library-dialog').addEventListener('close',()=>{cardObserver.disconnect();libraryRequest++;});
async function openLibrary() {
  const request=++libraryRequest;
  $('library-search').value='';$('library-filter').value='all';$('library-folder').value='';$('library-status').textContent='';
  pause();$('template-list').replaceChildren();$('saved-list').replaceChildren();
  for(const item of templates) lessonCard(item,$('template-list'));
  filterLibrary();
  if(!$('library-dialog').open)$('library-dialog').showModal();
  try {
    const drafts=await listDrafts();
    const saved=(await listLessons(true)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    if(request!==libraryRequest)return;
    $('library-status').textContent=saved.filter(v=>!v.trash).length+' dự án · '+drafts.length+' bản nháp';
    for(const item of saved) {
      try {lessonCard(item.lesson,$('saved-list'),item.id,item);}catch(error){console.warn('Skipped invalid saved lesson',error);}
    }
    for(const item of drafts)lessonCard(item.lesson,$('saved-list'),null,{...item,draft:true});
    folders();
    filterLibrary();
  }catch(error){report(error);}
}
function lessonCard(item,parent,id=null,record={}) {
  const validated=validateLesson(item),card=document.createElement('article');
  card.className='lesson-card';
  if(record.trash)card.dataset.trash='1';
  if(record.draft)card.dataset.draft='1';
  if(record.star)card.dataset.star='1';
  card.dataset.folder=record.folder||'';card.dataset.tags=[record.folder,record.tags].join(' ');
  const spatial=validated.operations.some(op=>op.angle!==undefined||op.type==='crease');
  const preview=document.createElementNS('http://www.w3.org/2000/svg','svg');
  preview.setAttribute('aria-hidden','true');card.append(preview);
  const draw=async()=>{
    try {
      const {snapshots}=timeline(await compute('compile',validated,libraryRequest));
      if(card.isConnected)preview.outerHTML=thumbnail(snapshots.at(-1),spatial||validated.operations.every(op=>op.type==='fold'));
    }catch{card.title='Bài học có bước không hợp lệ.';}
  };
  card.paint=draw;cardObserver.observe(card);
  const h=document.createElement('h4');h.textContent=validated.title;card.append(h);
  const p=document.createElement('p');p.textContent=item.description||`${item.operations.length} bước · ${item.paper.width} × ${item.paper.height} mm`;card.append(p);
  const row=document.createElement('div');row.className='lesson-card-actions';
  const open=document.createElement('button');open.textContent=spatial?'Mở 3D ↗':'Mở bài ↗';
  if(record.trash)open.textContent='Khôi phục';
  if(record.draft)open.textContent='Mở nháp';
  open.addEventListener('click',async()=>{
    if(record.trash){await editRecord(id,{trash:false});open.textContent=spatial?'Mở 3D ↗':'Mở bài ↗';record.trash=false;delete card.dataset.trash;filterLibrary();$('library-status').textContent='Đã khôi phục dự án.';return;}
    if(await openLesson(validated,{id,version:record.updatedAt,isDirty:!!record.draft,draftKey:record.draft?record.id:undefined})) {
      if(record.sketch){selectTool('fill');if(record.sketch.plane)space.choose(record.sketch.plane);ink.restore(record.sketch);}
      $('library-dialog').close();
      if(spatial&&!space.active)await space.toggle(true);
    }
  });
  row.append(open);
  if(record.draft){
    const discard=document.createElement('button');discard.textContent='Xóa nháp';
    discard.onclick=async()=>{
      if(await askConfirm({title:'Xóa bản nháp?',message:'Bản đã lưu vẫn còn trong thư viện.',ok:'Xóa',danger:true})){
        await dropDraft(record.id);card.remove();filterLibrary();
      }
    };row.append(discard);
  }
  if(id) {
    const meta=document.createElement('div');meta.className='project-tags';
    const fav=document.createElement('button');
    fav.ariaLabel='Yêu thích';fav.textContent=record.star?'★':'☆';
    fav.onclick=async()=>{
      const star=!card.dataset.star;
      await editRecord(id,{star});
      if(star)card.dataset.star='1';else delete card.dataset.star;
      fav.textContent=star?'★':'☆';filterLibrary();
    };
    meta.append(fav);
    for(const [field,title] of [['folder','Thư mục'],['tags','Thẻ']]){
      const input=document.createElement('input');
      input.placeholder=input.ariaLabel=title;input.maxLength=96;input.value=record[field]||'';
      input.onchange=async()=>{
        const text=input.value.trim();await editRecord(id,{[field]:text});
        record[field]=text;card.dataset.folder=record.folder||'';folders();card.dataset.tags=[record.folder,record.tags].join(' ');filterLibrary();
      };
      meta.append(input);
    }
    card.append(meta);
    const copy=document.createElement('button');
    copy.textContent='Nhân bản';
    copy.addEventListener('click',async()=>{
      copy.disabled=true;
      const request=libraryRequest;
      try {
        const cloneId=newID();
        const duplicate={...validated,title:validated.title.slice(0,109)+' · Bản sao'};
        await saveLesson({id:cloneId,updatedAt:new Date().toISOString(),lesson:duplicate});
        if(request===libraryRequest) {
          lessonCard(duplicate,parent,cloneId);
          parent.prepend(parent.lastElementChild);
          filterLibrary();
        }
      } catch(error) {report(error);}
      finally {copy.disabled=false;}
    });
    row.append(copy);
    const remove=document.createElement('button');remove.className='delete';remove.textContent='Xóa';
    remove.addEventListener('click',async()=>{
      const permanently=!!record.trash;
      if(!await askConfirm({title:permanently?'Xóa vĩnh viễn?':'Chuyển vào thùng rác?',message:validated.title,ok:permanently?'Xóa vĩnh viễn':'Chuyển',danger:true}))return;
      try{
        if(permanently){await deleteLesson(id);card.remove();}
        else{await editRecord(id,{trash:true});record.trash=true;card.dataset.trash='1';open.textContent='Khôi phục';}
        if(savedId===id){savedId=null;dirty=true;scheduleDraft();}
        filterLibrary();$('library-status').textContent=permanently?'Đã xóa dự án.':'Đã chuyển vào thùng rác.';
      }catch(error){report(error);}
    });row.append(remove);
  }
  card.append(row);parent.append(card);
}
$('library-btn').addEventListener('click',openLibrary);
function stopCamera() {
  cameraToken++;if(stream)stream.getTracks().forEach(track=>track.stop());stream=null;
  $('camera-video').srcObject=null;$('camera-video').hidden=true;$('source-image').hidden=false;$('camera-capture').hidden=true;$('camera-start').disabled=false;
}
const photos=photoEditor();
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
  photos.capture();
}
$('image-example').addEventListener('click',()=>{
  stopCamera();const ctx=$('source-image').getContext('2d',{willReadFrequently:true});ctx.fillStyle='#ffffff';ctx.fillRect(0,0,320,320);ctx.fillStyle='#222222';ctx.beginPath();ctx.moveTo(160,272);ctx.bezierCurveTo(120,235,35,168,45,102);ctx.bezierCurveTo(55,35,125,32,160,91);ctx.bezierCurveTo(195,32,265,35,275,102);ctx.bezierCurveTo(285,168,200,235,160,272);ctx.fill();$('image-invert').checked=false;photos.capture();
});
$('generate-lesson').addEventListener('click',async()=>{
  try {
    const token=imageToken;
    const generated=await photos.build();
    if(!generated||token!==imageToken)return;
    if(await loadLesson(generated,{isDirty:true})) { $('image-dialog').close();toast(`Đã tạo ${generated.operations.length} bước. Mở chế độ học để xem từ đầu.`);}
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
  if(document.querySelector('dialog[open]')||fileMenu.matches(':popover-open'))return;
  if(e.key==='Escape'&&document.body.classList.contains('expanded')&&!shapePreview&&!draftPoints.length&&!drag) {
    expandEditor(false);
    return;
  }
  if(tool==='fill'&&!learning){
    if(e.key==='Escape'){ink.cancel();invalidateCut();drag=null;return;}
    if(!typing&&ink.key(e)){e.preventDefault();return;}
  }
  if(e.key==='Escape'){map.resetSpread();invalidateCut();ruler.clear();freePoints=[];shapePreview=false;draftPoints=[];drag=null;measurement=null;pause();render(false);return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('save-btn').click();return;}
  if(e.key==='Enter'&&drag?.drawing)return;
  if(e.key==='Enter'&&!learning&&isShapeTool()&&shapePreview&&
    (document.activeElement===$('editor')||document.activeElement===document.body||document.activeElement?.tagName==='INPUT'&&$('shape-settings').contains(document.activeElement))){e.preventDefault();applyShape();return;}
  if(typing)return;
  if(e.code==='Space'&&document.activeElement?.tagName==='BUTTON'&&document.activeElement.matches(':focus-visible'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();goto(lesson.cursor+(e.shiftKey?1:-1));return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();goto(lesson.cursor+1);return;}
  if(e.ctrlKey||e.metaKey||(e.altKey&&!(shapePreview&&e.key.startsWith('Arrow'))))return;
  if(!learning&&isLineTool()&&draftPoints.length) {
    if(e.key==='Backspace'&&tool==='polyline'){e.preventDefault();removePoint();return;}
    if(e.key==='Enter'){e.preventDefault();finishPath();return;}
  }
  if(e.code==='Space'){e.preventDefault();play();return;}
  if(isShapeTool()&&shapePreview&&!learning&&e.key.startsWith('Arrow')) {
    e.preventDefault();
    const delta=e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const {x,y}=currentBox();
    setBox({x:x+delta*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
            y:y+delta*((e.key==='ArrowDown')-(e.key==='ArrowUp'))});
    previewShape();
    return;
  }
  if(e.key==='ArrowLeft'){e.preventDefault();goto(lesson.cursor-1);return;}
  if(e.key==='ArrowRight'){e.preventDefault();goto(lesson.cursor+1);return;}
  if(e.key==='?'){$('help-btn').click();return;}
  const key=e.key.toLowerCase();
  if(key==='b'&&!learning&&!drag){
    if(space.network.active){document.querySelector('[data-net=paint]').click();return;}
    if(tool!=='fill')selectTool('fill',hasPath()||hasPolyline()||shapePreview);
    if(tool==='fill')ink.startBrush();
    return;
  }
  if(key==='g'&&e.shiftKey){$('grid-toggle').checked=!$('grid-toggle').checked;renderCanvases();toast($('grid-toggle').checked?'Đã bật lưới & thước.':'Đã tắt lưới & thước.');return;}
  if(key==='n'){toggleCreases();return;}
  const tools={g:'fill',l:'line',p:'polyline',f:'fold',r:'rect',t:'triangle',c:'ellipse',m:'measure',h:'pan'};
  if(tools[key])selectTool(tools[key]);
});
for(const b of document.querySelectorAll('#tool-buttons [data-tool]')){
  b.title=b.textContent.trim();b.setAttribute('aria-label',b.title);
}
function theme(){
  document.documentElement.dataset.theme=$('theme').value;
  try{localStorage.setItem('ori-theme',$('theme').value);}catch{}
}
$('theme').onchange=theme;
try{$('theme').value=localStorage.getItem('ori-theme')||'light';theme();}catch{}
async function init() {
  document.body.inert=true;photos.reset();
  try {
    const draft=await getDraft();
    if(draft?.lesson){await loadLesson(draft.lesson,{ask:false,id:typeof draft.savedId==='string'?draft.savedId:null,version:draft.savedVersion,draftKey:draft.draftId,isDirty:Boolean(draft.dirty)});
      if(draft.sketch){selectTool('fill');if(draft.sketch.plane)space.choose(draft.sketch.plane);ink.restore(draft.sketch);}
    }
    else await loadLesson({...flower,cursor:flower.operations.length-1},{ask:false});
  }catch(error){await loadLesson(blank(),{ask:false});toast('Không khôi phục được bản nháp. Bạn có thể nhập bản JSON đã xuất.',true);console.warn(error);}
  document.body.inert=false;
  if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Offline cache unavailable',error));
}
init();
