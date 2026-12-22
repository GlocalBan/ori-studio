import {brushes,brushStrips} from './brush.js';
import {pathData} from './geometry.js';

const labels={round:'Tròn',ink:'Mực',soft:'Cọ',flat:'Dẹt'};
const fields={sensitivity:['Độ nhạy',100],start:['Thu đầu',50],end:['Thu đuôi',50],angle:['Góc ngòi',180]};
const sample=Array.from({length:35},(_,i)=>[5+i,10-5*Math.sin((i-8)*Math.PI/17)]);
function icon(b){
  const d=brushStrips(sample,6,b,[.5,1,.95,.5,.2]).flat().map(pathData).join('');
  return '<svg viewBox="0 0 44 20" aria-hidden="true"><path fill="currentColor" d="'+d+'"/></svg>';
}
export function brushControls(root,onChange){
  let current;
  const row=document.createElement('div');
  row.className='brush-row';row.role='group';row.ariaLabel='Đầu bút';
  const options=document.createElement('details');
  options.innerHTML='<summary>Chỉnh đầu bút</summary>';
  const inputs={};
  for(const [key,config] of Object.entries(brushes)){
    const button=document.createElement('button');
    button.type='button';button.dataset.brush=key;
    button.innerHTML=icon(config)+labels[key];
    button.onclick=()=>{set(config);onChange(true);};
    row.append(button);
  }
  for(const [k,[label,max]] of Object.entries(fields)){
    const wrap=document.createElement('label');
    wrap.innerHTML='<span>'+label+'</span><output></output><input type="range" min="0" max="'+max+'" data-setting="'+k+'">';
    const input=inputs[k]=wrap.lastElementChild;
    input.oninput=e=>{
      e.stopPropagation();
      current[k]=+input.value;update();onChange(false);
    };
    options.append(wrap);
  }
  options.insertAdjacentHTML('beforeend','<small>Nhấn mạnh để nét dày hơn. Với chuột hoặc ngón tay, kéo nhanh để nét mảnh hơn.</small>');
  root.append(row,options);
  function update(){
    for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.brush===current.tip));
    for(const [k,input] of Object.entries(inputs)){
      input.value=current[k];
      input.previousElementSibling.textContent=input.value+(k==='angle'?'°':'%');
    }
    inputs.angle.parentElement.hidden=current.tip!=='flat';
  }
  function set(config=brushes.round){current={...config};update();}
  set();
  return {set,get value(){return {...current};}};
}

export function nibCursor([x,y],width,brush,pixel){
  const flat=brush.tip==='flat',r=width/2;
  const shape=`cx="${x}" cy="${y}" rx="${r}" ry="${flat?r*.29:r}" transform="rotate(${flat?brush.angle:0} ${x} ${y})"`;
  return `<g data-nib fill="none" pointer-events="none"><ellipse ${shape} stroke="white" stroke-width="${2.6*pixel}"/><ellipse ${shape} stroke="#0c3347" stroke-width="${pixel}"/></g>`;
}
