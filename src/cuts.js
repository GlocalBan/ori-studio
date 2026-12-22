import {outline,pattern,stroke,roundStroke,shapes} from './drawing.js';
import {area,cleanPolygon,regionCutters} from './geometry.js';
import {brushStrips} from './brush.js';
const $=id=>document.getElementById(id);
const num=id=>$(id).valueAsNumber;
const shapeNames={star:'Ngôi sao',polygon:'Đa giác',arc:'Cung tròn',ring:'Vành khăn',rect:'Chữ nhật',triangle:'Tam giác',ellipse:'Ellipse'};
function numeric(parent,id,text,value,min,max,step='any') {
  const label=document.createElement('label');label.className='field';label.textContent=text;
  const input=document.createElement('input');Object.assign(input,{id,type:'number',value,min,max,step,required:true});
  label.append(input);parent.append(label);
  return label;
}
export function cutControls(api) {
  const patternInputs=[];
  for(const [k,label,value,min,max,modes] of [
    ['cx','Tâm X',100,-5000,5000,'radial vertical horizontal diagonal'],
    ['cy','Tâm Y',100,-5000,5000,'radial vertical horizontal diagonal'],
    ['count','Số bản',6,2,64,'radial'],['angle','Góc trục (°)',45,-360,360,'diagonal'],
    ['rows','Hàng',2,1,16,'array'],['columns','Cột',2,1,16,'array'],
    ['dx','Bước X',25,-1000,1000,'array'],['dy','Bước Y',25,-1000,1000,'array']
  ]){
    const el=numeric($('pattern-values'),'pat-'+k,label,value,min,max,['count','rows','columns'].includes(k)?1:'any');
    patternInputs.push({k,el,modes:modes.split(' ')});
  }
  const special=$('shape-special');
  special.innerHTML=`<label class="switch-label" id="custom-tog"><input id="custom-shape" type="checkbox"><span></span></label><div class="dual-fields"></div>`;
  const grid=special.lastElementChild,items=[];
  function field(k,label,value,min,max,kinds,step='any'){
    const el=numeric(grid,'spec-'+k,label,value,min,max,step);
    items.push({el,k,kinds:kinds.split(' ')});
  }
  field('sides','Số đỉnh',6,3,32,'star polygon',1);
  field('ratio','Lõm (%)',45,2,98,'star');
  field('inner','Lỗ (%)',60,1,99,'ring');
  field('start','Bắt đầu (°)',0,-360,360,'arc');
  field('sweep','Góc mở (°)',110,1,359,'arc');
  ['Trên trái','Trên phải','Dưới phải','Dưới trái'].forEach((text,i)=>field('r'+i,text,3,0,2500,'rect'));
  [50,0,100,100,0,100].forEach((v,i)=>field('v'+i,'ABC'[i>>1]+' '+(i%2?'Y':'X')+' (%)',v,-500,500,'triangle'));
  let current;
  function sync(tool) {
    if(current!==tool) {
      $('custom-shape').checked=false;
      current=tool;
    }
    $('custom-tog').hidden=!['rect','triangle'].includes(tool);
    $('custom-tog').lastElementChild.textContent=tool==='rect'?'Bo từng góc':'Chỉnh ba đỉnh';
    const custom=$('custom-shape').checked;
    for(const {el,kinds} of items)el.hidden=!kinds.includes(tool)||(!custom&&['rect','triangle'].includes(tool));
    for(const {el,modes} of patternInputs)el.hidden=!modes.includes($('pattern').value);
    if(custom)for(const el of document.querySelectorAll('[data-shape]'))el.hidden=true;
    $('shape-special').hidden=tool==='ellipse';
    $('copy-settings').hidden=!shapes.includes(tool)&&!['bezier','freehand','line','polyline'].includes(tool);
    $('extra-grid').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(tool===b.dataset.tool)));
    $('more-tools').classList.toggle('active',!!$('extra-grid').querySelector('[aria-pressed=true]'));
  }
  function values(items,prefix) {
    const data={};
    for(const {el,k} of items)if(!el.hidden){
      if(!el.firstElementChild.checkValidity())throw new Error('Kiểm tra thông số '+el.textContent+'.');
      data[k]=num(prefix+k);
    }
    return data;
  }
  function layers(){
    const basis=api.layers(),mode=$('pattern').value;
    return {basis,config:{mode,...values(patternInputs,'pat-')},advanced:mode!=='none'||Object.keys(basis).length||api.spatial()};
  }
  function profile(regions,keep,{basis,config}) {
    return {type:'profile',regions:pattern(regions,config),keep,...basis,note:''};
  }
  function shape(tool,box,keep) {
    const extra=values(items,'spec-');
    if(extra.r0!==undefined)extra.corners=[extra.r0,extra.r1,extra.r2,extra.r3];
    if(extra.v0!==undefined)extra.triangle=[[extra.v0,extra.v1],[extra.v2,extra.v3],[extra.v4,extra.v5]];
    const rings=outline(tool,{...box,...extra}),info=layers();
    if(!info.advanced&&['rect','triangle','ellipse'].includes(tool))return keep?
      {type:'region',polygon:rings[0],keep,note:''}:{type:'cut',polygon:rings[0],note:''};
    return profile([rings],keep||'outside',info);
  }
  function path(points,keep) {
    const info=layers(),width=num('slit-width');
    const curved=current==='freehand'||current==='bezier';
    // Returning the pen exactly to the start closes the ring only once.
    if(keep&&curved)points=cleanPolygon(points);
    if(keep&&points.length<=64)regionCutters(points);
    if(!info.advanced&&width<=10&&points.length<=64&&['line','polyline'].includes(current))
      return keep?{type:'region',polygon:points,keep,note:''}:{type:'slit',points,width,note:''};
    if(keep&&area(points)<.00001)throw new Error('Vùng kín quá nhỏ.');
    const draw=current==='freehand'?freeOutline:curved?roundStroke:stroke;
    return profile(keep?[[points]]:draw(points,width),keep||'outside',info);
  }
  $('more-tools').onclick=()=>{
    const el=$('extra-grid');el.hidden=!el.hidden;
    $('more-tools').setAttribute('aria-expanded',String(!el.hidden));
  };
  $('extra-grid').onclick=e=>{
    const button=e.target.closest('button');
    if(button)api.select(button.dataset.tool);
  };
  $('custom-shape').onchange=()=>{sync(current);api.refresh();};
  special.addEventListener('input',api.refresh);
  $('copy-settings').oninput=()=>{sync(current);api.refresh();};
  // Reuse the cut transforms for the ink without building a polygon per segment.
  function centerlines(points) {
    const mode=$('pattern').value;
    if(mode==='none')return [points];
    return pattern([[points]],{mode,...values(patternInputs,'pat-')}).map(rings=>rings[0]);
  }
  function freeOutline(points,width){
    const {brush,flow}=api.pen();
    return brushStrips(points,width,brush,flow);
  }
  function freePreview(points,width){
    return pattern(freeOutline(points,width),{mode:$('pattern').value,...values(patternInputs,'pat-')});
  }
  return {sync,path,shape,centerlines,freePreview,names:shapeNames};
}
