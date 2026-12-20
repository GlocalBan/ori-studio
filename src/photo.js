import {compute} from './tasks.js';
import {vectorLesson} from './trace.js';
import {pathData} from './geometry.js';
const $=id=>document.getElementById(id);
const num=id=>$(id).valueAsNumber;
export function photoEditor(){
  const source=$('source-image'),preview=$('mask-preview'),button=$('generate-lesson');
  const ctx=source.getContext('2d',{willReadFrequently:true}),target=preview.getContext('2d');
  let rgba,request=0,processed,timer,painting=false,previous;
  const brush=new Uint8Array(320*320);
  function reset(){
    ++request;rgba=processed=null;button.disabled=true;
    for(const canvas of [ctx,target]){canvas.fillStyle='#fff';canvas.fillRect(0,0,320,320);}
  }
  function capture(){
    rgba=ctx.getImageData(0,0,320,320).data;
    for(const id of ['crop-zoom','crop-x','crop-y','image-angle','contrast'])$(id).value=$(id).defaultValue;
    $('image-flip').checked=false;brush.fill(0);update();
  }
  function update() {
    processed=null;button.disabled=true;
    const id=++request;
    clearTimeout(timer);
    const mode=$('image-resolution').value,vector=mode==='vector';
    $('trace-settings').hidden=!vector;
    if(!rgba)return;
    $('image-status').textContent='Đang xử lý ảnh trên thiết bị…';
    timer=setTimeout(async()=>{
      const size=num('trace-size');
      try {
        if(!Number.isFinite(size)||size<50||size>500)throw new Error('Cạnh giấy từ 50 đến 500 mm.');
        const data={rgba,threshold:num('threshold'),invert:$('image-invert').checked,symmetric:$('image-symmetry').checked,
          size,mode,smooth:num('trace-smooth'),minDetail:num('min-detail'),zoom:num('crop-zoom'),x:num('crop-x'),y:num('crop-y'),
          angle:num('image-angle')*Math.PI/180,flip:$('image-flip').checked,contrast:num('contrast'),brush};
        const result=await compute('image',data,id);
        if(id!==request)return;
        processed={...result,size,symmetric:data.symmetric};
        ctx.putImageData(new ImageData(result.out,320,320),0,0);
        for(let i=0;i<brush.length;i++)if(brush[i]){ctx.fillStyle=brush[i]===1?'#228474':'#ffb095';ctx.fillRect(i%320,Math.floor(i/320),1,1);}
        target.fillStyle='#f0f3ea';target.fillRect(0,0,320,320);target.fillStyle='#e66546';
        if(vector){
          target.save();target.scale(320/size,320/size);
          for(const rings of result.regions)target.fill(new Path2D(rings.map(pathData).join('')),'evenodd');
          target.restore();
        } else {
          const k=320/result.grid.length;
          result.grid.forEach((row,y)=>row.forEach((on,x)=>{if(on)target.fillRect(x*k,y*k,k+.05,k+.05);}));
        }
        $('image-status').textContent=(vector?'Đường bao vector':mode+' × '+mode)+' · '+result.count+' vùng · '+size+' mm.'+
          (result.count>1?' Có các phần rời.':'')+(result.narrow?' Có cầu nối hẹp. Kiểm tra trước khi cắt.':'')+
          (data.symmetric?' Đã ghép đối xứng hai nửa.':'');
        button.disabled=false;
      } catch(e) {
        if(id!==request)return;
        $('image-status').textContent=e.message;
        target.clearRect(0,0,320,320);
      }
    },25);
  }
  function paint(e) {
    if(!painting||!rgba)return;
    const box=source.getBoundingClientRect(),s=320/Math.min(box.width,box.height);
    const x=(e.clientX-box.x-box.width/2)*s+160,y=(e.clientY-box.y-box.height/2)*s+160;
    const r=num('brush-size'),v=+$('brush-mode').value;
    const [a,b]=previous||[x,y],steps=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)/Math.max(1,r/2)));
    for(let k=1;k<=steps;k++){
      const u=Math.round(a+(x-a)*k/steps),w=Math.round(b+(y-b)*k/steps);
      for(let j=Math.max(0,w-r);j<=Math.min(w+r,319);j++)for(let i=Math.max(0,u-r);i<=Math.min(u+r,319);i++)
        if((i-u)**2+(j-w)**2<=r*r)brush[j*320+i]=v;
      ctx.fillStyle=v===1?'#228474':'#ffb095';ctx.beginPath();ctx.arc(u,w,r,0,Math.PI*2);ctx.fill();
    }
    previous=[x,y];
  }
  source.onpointerdown=e=>{
    if(!rgba||!+$('brush-mode').value)return;
    source.setPointerCapture(e.pointerId);painting=true;previous=null;button.disabled=true;paint(e);
  };
  source.onpointermove=paint;
  source.onlostpointercapture=()=>{if(painting){painting=false;update();}};
  $('brush-clear').onclick=()=>{brush.fill(0);update();};
  $('brush-mode').onchange=()=>{source.style.cursor=+$('brush-mode').value?'crosshair':'default';};
  for(const id of ['threshold','image-resolution','image-invert','image-symmetry','trace-size','trace-smooth','min-detail','crop-zoom','crop-x','crop-y','image-angle','contrast','image-flip']) {
    $(id).oninput=()=>{if(['crop-zoom','crop-x','crop-y','image-angle','image-flip'].includes(id))brush.fill(0);update();};
  }
  async function build(){
    if(!processed)return;
    const {regions,grid,size,symmetric}=processed;
    if(regions)return vectorLesson(regions,size);
    return compute('plan',{mask:grid,options:{symmetric,size,title:'Silhouette từ ảnh'}},request);
  }
  return {reset,capture,build};
}
