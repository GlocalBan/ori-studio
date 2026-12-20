import {DEFAULT_PAPER} from './engine.js';
import {ellipse,rect} from './geometry.js';
const foldV={type:'fold',a:[100,0],b:[100,200],side:-1,kind:'valley',note:'Gấp cạnh phải trùng với cạnh trái. Miết nếp gấp dọc ở giữa.'};
const foldH={type:'fold',a:[0,100],b:[100,100],side:1,kind:'valley',note:'Gấp nửa dưới lên trên. Bây giờ giấy có 4 lớp.'};
const unfold={type:'unfold',note:'Mở lần lượt các nếp gấp. Quan sát những vết cắt đối xứng.'};
// Draw one quarter in local coordinates measured outwards from the two folds.
const quarter=points=>points.map(([x,y])=>[100-x,100-y]);
const petalEdge=[[99,0],[93,7],[84,13],[74,16],[62,16],[71,21],[75,31],[65,35],[56,33],[66,43],[70,54],[70,70]];
const contour=[...petalEdge,...petalEdge.slice(0,-1).reverse().map(([x,y])=>[y,x])];
const leaf=[[51,0],[63,5],[75,6],[84,3],[88,0],[84,-3],[75,-6],[63,-5]];
const detail=[[24,6],[55,10],[48,16],[38,16]];
const mirror=points=>points.map(([x,y])=>[y,x]);
const punch=(points,note)=>({type:'cut',polygon:quarter(points),note});
const flowerSteps=[
  foldV,foldH,
  {type:'region',polygon:quarter([[0,0],...contour]),keep:'inside',note:'Cắt theo mép cánh hoa. Giữ lại góc có hai nếp gấp.'},
  punch([[0,0],[19,0],[11,11],[0,19]],'Xén góc gấp để tạo ngôi sao ở tâm.'),
  punch(leaf,'Khoét nửa chiếc lá trên cạnh gấp ngang.'),
  punch(mirror(leaf),'Lặp lại đường cắt trên cạnh gấp dọc.'),
  punch([[31,31],[48,37],[58,46],[62,62],[46,58],[37,48]],'Khoét cánh lớn theo đường chéo, chừa viền giấy ở đỉnh.'),
  punch(detail,'Cắt một khe hình thoi cạnh nhụy hoa.'),
  punch(mirror(detail),'Tạo khe đối xứng bên kia nhụy hoa.'),
  punch([[51,24],[64,25],[68,29],[62,30]],'Khoét lỗ nhỏ bên cánh ngang.'),
  punch([[24,51],[25,64],[29,68],[30,62]],'Khoét lỗ cuối bên cánh dọc rồi mở giấy để thấy đủ tám cánh.'),
  unfold
];
export const flower={id:'lotus',title:'Hoa giấy tám cánh',description:'Gấp tư và tỉa từng lớp cánh đối xứng.',schemaVersion:1,
  paper:{...DEFAULT_PAPER,front:'#e66546',back:'#fa9671'},operations:flowerSteps,cursor:flowerSteps.length};
// Every successive crease lies on the last moving panel. The cut precedes
// the folds and therefore stays in the same material coordinates throughout.
const apertures=Array.from({length:6},(_,i)=>{
  const x=i*40+20;
  return [[[[x,16],[x+13,48],[x,73],[x-13,48]]],[[[x,81],[x+13,106],[x,138],[x-13,106]]]];
}).flat();
export const lantern={
  id:'lantern',title:'Nếp đèn lồng 3D',schemaVersion:2,
  description:'Sáu mặt giấy đục lỗ, năm nếp gấp đổi hướng.',
  paper:{width:240,height:154,front:'#248879',back:'#bce1be'},
  operations:[{type:'profile',regions:apertures,keep:'outside',note:'Khoét hai hình thoi trên mỗi mặt.'},
    ...[48,-96,96,-96,96].map((angle,i)=>({
      type:'fold',a:[40*(i+1),0],b:[40*(i+1),154],angle,side:-1,
      kind:angle<0?'mountain':'valley',plane:'p'+'1'.repeat(i),
      note:'Lật phần giấy bên phải theo nếp thứ '+(i+1)+'.'
    }))],cursor:6
};
// A continuous illustration crosses eight panels. All coordinates are in
// the original sheet frame, so every layer can be reopened and edited.
function landscape(){
  const paint=(color,contours,note)=>({type:'paint',color,side:'both',opacity:1,
    regions:contours.map(r=>[r]),sketch:contours.map(r=>[...r,r[0]]),note});
  const sun=ellipse(135,22,199,86,64);
  const hills=(y,wave,phase)=>[[0,160],...Array.from({length:57},(_,i)=>[i*5,y+wave*Math.sin(i*.18+phase)+3*Math.cos(i*.39+phase)]),[280,160]];
  const birds=[[45,41],[77,35],[63,57],[229,45]].map(([x,y])=>
    [[x-8,y-3],[x-2,y-2],[x,y],[x+4,y-3],[x+11,y-4],[x+4,y-1],[x,y+3],[x-3,y]]);
  const edges=Array.from({length:8},(_,i)=>35*i+17.5);
  const holes=edges.flatMap(x=>[12,148].map(y=>[[[x-8,y],[x,y-4],[x+8,y],[x,y+4]]]));
  const operations=[
    paint('#ffc661',[rect(0,55,280,160)],'Tô dải trời vàng trên cả hai mặt.'),
    paint('#ff6035',[sun],'Tô hình tròn làm mặt trời.'),
    paint('#dc6749',[hills(83,12,.4)],'Tạo lớp đồi xa.'),
    paint('#447985',[hills(96,9,-1.5)],'Tô phần đồi giữa màu lam.'),
    paint('#155765',[hills(113,10,1.9)],'Thêm lớp đồi gần.'),
    paint('#103046',[hills(130,8,-.8),...birds],'Tô những cánh chim và dải đất trước.'),
    {type:'profile',keep:'outside',regions:holes,note:'Cắt hai hàng lỗ hình thoi đối xứng.'},
    ...[26,-52,52,-52,52,-52,52].map((angle,i)=>({type:'fold',a:[35*(i+1),0],b:[35*(i+1),160],
      angle,kind:angle<0?'mountain':'valley',side:-1,plane:'p'+'1'.repeat(i),note:'Gấp zích zắc theo đường thứ '+(i+1)+'.'}))
  ];
  return {id:'sunset',title:'Bình phong hoàng hôn',description:'Tô hai mặt, khoét viền và gấp tám dải giấy.',schemaVersion:3,
    paper:{width:280,height:160,front:'#ffe1a2',back:'#ffefc3'},operations,cursor:operations.length};
}
export const templates=[
  flower,lantern,landscape(),
  {id:'snow',title:'Hoa giấy bốn cánh',description:'2 nếp gấp, 3 vết cắt, 1 lần mở giấy.',schemaVersion:1,paper:{...DEFAULT_PAPER},operations:[foldV,foldH,{type:'cut',polygon:[[0,0],[48,0],[0,48]],note:'Cắt bỏ tam giác ở góc ngoài, hai cạnh dài 48 mm.'},{type:'cut',polygon:[[100,63],[100,100],[63,100]],note:'Cắt góc gần tâm để tạo lỗ hình thoi khi mở.'},{type:'cut',polygon:[[0,64],[25,78],[0,92]],note:'Cắt một khía tam giác trên cạnh trái, xuyên cả 4 lớp.'},unfold],cursor:6},
  {id:'window',title:'Khung cửa đối xứng',description:'Làm quen với cắt xuyên nhiều lớp giấy.',schemaVersion:1,paper:{...DEFAULT_PAPER,front:'#8daf9b',back:'#dfede3'},operations:[foldV,foldH,{type:'cut',polygon:rect(25,25,75,75),note:'Cắt ô vuông 50 x 50 mm bên trong. Cần dao cắt và tấm lót; không thể chỉ bắt đầu bằng kéo từ cạnh ngoài.'},unfold],cursor:4},
  {id:'petal',title:'Họa tiết tròn',description:'Cắt ellipse đối xứng và mở giấy.',schemaVersion:1,paper:{...DEFAULT_PAPER,front:'#a9a0c0',back:'#e9e5f4'},operations:[foldV,foldH,{type:'cut',polygon:ellipse(50,-22,116,44),note:'Cắt vòng cung ellipse qua cạnh trên.'},{type:'cut',polygon:[[0,70],[28,100],[0,100]],note:'Cắt góc ngoài hình tam giác.'},unfold],cursor:5},
  {id:'diagonal',title:'Nếp gấp chéo đầu tiên',description:'Gấp phẳng 180°, chưa phải origami 3D.',schemaVersion:1,paper:{...DEFAULT_PAPER,front:'#8ca9bb',back:'#e0edf5'},operations:[{type:'fold',a:[0,0],b:[200,200],side:1,kind:'valley',note:'Đưa góc dưới trái lên góc trên phải theo đường chéo.'}],cursor:1}
];
