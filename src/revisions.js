import {compute} from './tasks.js';
import {timeline} from './cache.js';
import {thumbnail} from './view.js';
import {applyMatrix,bounds,pathData} from './geometry.js';
import {signedAngle} from './space.js';
import {listLessons,saveLesson} from './storage.js';
const $=id=>document.getElementById(id);
const kinds={paint:'Tô màu',repair:'Vá giấy',refold:'Chỉnh nếp',pleat:'Gấp đồng thời',fold:'Gấp nếp',unfold:'Mở giấy',region:'Vùng kín',slit:'Đường cắt',cut:'Khoét hình',profile:'Đường bao'};
Object.assign(kinds,{crease:'Mạng nếp',foldGroup:'Gấp nhóm',lockAngle:'Khóa góc',pin:'Ghim giấy',surfaceCut:'Cắt mặt cong'});
export function revisionEditor(api) {
  const dialog=$('history-dialog'),list=$('rev-list'),fields=$('rev-fields'),message=$('rev-message');
  let restored=false,draft,selected,baseline,version,drag,stamp,request=0,compared,localOps=[],latest;
  function issue(text,ok=false) {
    message.textContent=text;message.classList.toggle('bad',!ok);
  }
  function renderCompare() {
    const box=$('rev-preview');
    box.replaceChildren();
    if(!compared||!latest)return;
    const w=Math.max(compared.paper.width,latest.paper.width),h=Math.max(compared.paper.height,latest.paper.height);
    const art=(frame,color)=>`<path d="${frame.pieces.map(p=>pathData(p.polygon)).join('')}" fill="${color}" opacity=".63"/>`;
    box.innerHTML=`<svg viewBox="-4 -4 ${w+8} ${h+8}" aria-label="So sánh hai phiên bản">${art(compared,'#f2744c')}${art(latest,'#127c69')}</svg>`;
  }
  async function validate(){
    const id=++request;
    $('rev-accept').disabled=true;$('rev-fork').disabled=true;
    issue('Đang tính lại các bước…',true);
    try{
      const {snapshots}=timeline(await compute('compile',draft,id));
      if(id!==request)return;
      latest=snapshots.at(-1);renderCompare();
      issue('Đã kiểm tra '+draft.operations.length+' bước.',true);
      $('rev-accept').disabled=false;$('rev-fork').disabled=false;
    }catch(e) {if(id===request){latest=null;renderCompare();issue(e.message);}}
  }
  function reorder(from,to) {
    if(from===to||to<0||to>=draft.operations.length)return;
    draft.operations.splice(to,0,draft.operations.splice(from,1)[0]);
    selected=to;refresh();
  }
  function action(parent,label,fn) {
    const b=document.createElement('button');b.textContent=label;b.onclick=fn;b.type='button';parent.append(b);return b;
  }
  function drawList() {
    list.replaceChildren();
    draft.operations.forEach((op,i)=>{
      const button=action(list,(i+1)+'. '+kinds[op.type]+(op.disabled?' · Tắt':''),()=>{selected=i;drawList();edit();});
      button.draggable=true;
      button.setAttribute('aria-pressed',String(selected===i));
      button.ondragstart=()=>{drag=i;};
      button.ondragend=()=>{drag=undefined;};
      button.ondragover=e=>e.preventDefault();
      button.ondrop=e=>{e.preventDefault();if(drag!==undefined)reorder(drag,i);drag=undefined;};
    });
    if(!draft.operations.length)list.textContent='Bài chưa có thao tác.';
  }
  function edit(){
    fields.replaceChildren();
    const op=draft.operations[selected];
    if(!op)return;
    const bar=document.createElement('div');bar.className='rev-actions';fields.append(bar);
    action(bar,'↑',()=>reorder(selected,selected-1)).ariaLabel='Đưa lên';
    action(bar,'↓',()=>reorder(selected,selected+1)).ariaLabel='Đưa xuống';
    action(bar,op.disabled?'Bật lại':'Tạm tắt',()=>{op.disabled=!op.disabled;refresh();});
    action(bar,'Sao chép',()=>{draft.operations.splice(++selected,0,{...structuredClone(op),uid:api.id()});refresh();});
    action(bar,'Xóa',()=>{draft.operations.splice(selected,1);selected=Math.max(0,selected-1);refresh();});
    const grid=document.createElement('div');grid.className='dual-fields';fields.append(grid);
    function number(label,value,fn,min=-5000,max=5000) {
      const text=document.createElement('label');text.className='field';text.textContent=label;
      const input=document.createElement('input');Object.assign(input,{type:'number',required:true,step:'any',min,max,value});
      input.onchange=()=>{
        if(!input.reportValidity()){input.value=value;return;}
        value=input.valueAsNumber;fn(value);validate();
      };
      text.append(input);grid.append(text);
    }
    if(op.type==='fold') {
      number('Góc gấp (°)',signedAngle(op),v=>{op.angle=v;op.kind=v<0?'mountain':'valley';},-180,180);
      action(grid,'Đổi phía gấp',()=>{op.side*=-1;validate();});
      for(const k of ['a','b'])for(let i=0;i<2;i++)number(k.toUpperCase()+' · '+'XY'[i],op[k][i],v=>op[k][i]=v);
    } else if(op.type==='crease'||op.type==='foldGroup'){
      for(const [i,line] of (op.lines||op.changes).entries()){
        number('Nếp '+(i+1)+' (°)',line.angle,v=>line.angle=v,-180,180);
        if(op.lines)for(const k of ['a','b'])for(let j=0;j<2;j++)
          number(k.toUpperCase()+' · '+'XY'[j],line[k][j],v=>line[k][j]=v);
      }
    } else if(op.type==='pleat') {
      number('Mức gấp (%)',op.percent,v=>op.percent=v,0,100);
    } else if(op.type==='refold') {
      number('Góc đích (°)',op.angle,v=>op.angle=v,-180,180);
    } else if(!['unfold','lockAngle','pin'].includes(op.type)) {
      if(op.type==='paint'&&!op.erase){
        const color=document.createElement('input');color.type='color';color.value=op.color;color.ariaLabel='Đổi màu';
        color.onchange=()=>{op.color=color.value;validate();};grid.append(color);
        number('Độ đậm (%)',op.opacity*100,v=>op.opacity=v/100,1,100);
      }
      if(op.type==='slit')number('Khe (mm)',op.width,v=>op.width=v,.1,50);
      const pts=op.points||op.polygon||[...op.regions.flat(2),...(op.sketch?.flat()||[])];
      const initial=structuredClone(pts),b=bounds([pts]);
      const params={x:b.x+b.width/2,y:b.y+b.height/2,scale:100,angle:0};
      function shift(k,v) {
        params[k]=v;
        const t=params.angle*Math.PI/180,u=Math.cos(t)*params.scale/100,w=Math.sin(t)*params.scale/100;
        initial.forEach(([x,y],i)=>{
          const p=[x-b.x-b.width/2,y-b.y-b.height/2];
          const q=applyMatrix([u,w,-w,u,params.x,params.y],p);
          pts[i][0]=q[0];pts[i][1]=q[1];
        });
      }
      for(const [k,name] of Object.entries({x:'Tâm X',y:'Tâm Y',scale:'Tỉ lệ (%)',angle:'Xoay (°)'}))
        number(name,Number(params[k].toFixed(5)),v=>shift(k,v),k==='scale'?.1:-5000);
      if(op.keep)action(grid,op.keep==='outside'?'Đổi sang giữ trong':'Đổi sang giữ ngoài',()=>{op.keep=op.keep==='outside'?'inside':'outside';refresh();});
    }
    const note=document.createElement('textarea');
    note.maxLength=1200;note.placeholder='Ghi chú bước';note.ariaLabel='Ghi chú bước';note.value=op.note||'';
    note.oninput=()=>op.note=note.value;fields.append(note);
  }
  function refresh() {
    draft.cursor=draft.operations.length;
    drawList();edit();validate();
  }
  async function versions(){
    localOps=await listLessons();
    $('rev-compare').replaceChildren(new Option('Bài đang mở',''));
    for(const item of localOps)$('rev-compare').add(new Option(item.lesson.title,item.id));
  }
  $('history-btn').onclick=async()=>{
    api.pause();
    const {lesson,states,learning,revision}=api.read();
    if(learning)return api.error(new Error('Thoát chế độ học để sửa lịch sử.'));
    restored=false;stamp=revision;baseline=states.at(-1);compared=baseline;
    draft=structuredClone(lesson);draft.schemaVersion=Math.max(2,draft.schemaVersion);
    selected=Math.max(0,draft.cursor-1);
    $('rev-title').value=lesson.title.slice(0,100)+' · Phiên bản mới';
    $('rev-restore').disabled=true;
    dialog.showModal();refresh();
    try{await versions();}catch(e){issue(e.message);}
  };
  $('rev-compare').onchange=async()=>{
    const id=$('rev-compare').value;
    version=localOps.find(item=>item.id===id);
    $('rev-restore').disabled=!version;
    try{
      const frame=version?timeline(await compute('compile',version.lesson)).snapshots.at(-1):baseline;
      if(id===$('rev-compare').value){compared=frame;renderCompare();}
    }catch(e){issue(e.message);}
  };
  $('rev-restore').onclick=()=>{
    if(!version)return;
    restored=true;draft=structuredClone(version.lesson);draft.schemaVersion=Math.max(2,draft.schemaVersion);selected=Math.max(0,draft.cursor-1);
    compared=baseline;$('rev-compare').value='';$('rev-restore').disabled=true;refresh();
  };
  $('rev-fork').onclick=async()=>{
    const title=$('rev-title').value.trim();
    if(!title)return issue('Đặt tên cho phiên bản trước khi lưu.');
    try{
      const {validated}=await compute('compile',{...draft,title});
      await saveLesson({id:api.id(),updatedAt:new Date().toISOString(),lesson:validated});
      await versions();compared=baseline;renderCompare();issue('Đã lưu bản riêng vào thư viện.',true);
    }catch(e){issue(e.message);}
  };
  $('rev-accept').onclick=async()=>{
    if(stamp!==api.read().revision)return issue('Bài đã thay đổi. Mở lại lịch sử để cập nhật.');
    if(await api.replace(draft,restored))dialog.close();
  };
  $('rev-revert').onclick=()=>{
    const current=api.read().lesson;
    restored=false;draft=structuredClone(current);draft.schemaVersion=Math.max(2,draft.schemaVersion);selected=Math.max(0,current.cursor-1);refresh();
  };
  dialog.onclose=()=>{++request;draft=null;compared=baseline=latest=version=null;localOps=[];};
}
