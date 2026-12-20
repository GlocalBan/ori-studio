import {DEFAULT_PAPER} from './engine.js';
import {ellipse,rect} from './geometry.js';
const foldV={type:'fold',a:[100,0],b:[100,200],side:-1,kind:'valley',note:'Gấp cạnh phải trùng với cạnh trái. Miết nếp gấp dọc ở giữa.'};
const foldH={type:'fold',a:[0,100],b:[100,100],side:1,kind:'valley',note:'Gấp nửa dưới lên trên. Bây giờ giấy có 4 lớp.'};
const unfold={type:'unfold',note:'Mở lần lượt các nếp gấp. Quan sát những vết cắt đối xứng.'};
export const templates=[
  {id:'snow',title:'Hoa giấy bốn cánh',description:'2 nếp gấp, 3 vết cắt, 1 lần mở giấy.',schemaVersion:1,paper:{...DEFAULT_PAPER},operations:[foldV,foldH,{type:'cut',polygon:[[0,0],[48,0],[0,48]],note:'Cắt bỏ tam giác ở góc ngoài, hai cạnh dài 48 mm.'},{type:'cut',polygon:[[100,63],[100,100],[63,100]],note:'Cắt góc gần tâm để tạo lỗ hình thoi khi mở.'},{type:'cut',polygon:[[0,64],[25,78],[0,92]],note:'Cắt một khía tam giác trên cạnh trái, xuyên cả 4 lớp.'},unfold],cursor:6},
  {id:'window',title:'Khung cửa đối xứng',description:'Làm quen với cắt xuyên nhiều lớp giấy.',schemaVersion:1,paper:{...DEFAULT_PAPER,front:'#8daf9b',back:'#dfede3'},operations:[foldV,foldH,{type:'cut',polygon:rect(25,25,75,75),note:'Cắt ô vuông 50 x 50 mm bên trong. Cần dao cắt và tấm lót; không thể chỉ bắt đầu bằng kéo từ cạnh ngoài.'},unfold],cursor:4},
  {id:'petal',title:'Họa tiết tròn',description:'Cắt ellipse đối xứng và mở giấy.',schemaVersion:1,paper:{...DEFAULT_PAPER,front:'#a9a0c0',back:'#e9e5f4'},operations:[foldV,foldH,{type:'cut',polygon:ellipse(50,-22,116,44),note:'Cắt vòng cung ellipse qua cạnh trên.'},{type:'cut',polygon:[[0,70],[28,100],[0,100]],note:'Cắt góc ngoài hình tam giác.'},unfold],cursor:5},
  {id:'diagonal',title:'Nếp gấp chéo đầu tiên',description:'Gấp phẳng 180°, chưa phải origami 3D.',schemaVersion:1,paper:{...DEFAULT_PAPER,front:'#8ca9bb',back:'#e0edf5'},operations:[{type:'fold',a:[0,0],b:[200,200],side:1,kind:'valley',note:'Đưa góc dưới trái lên góc trên phải theo đường chéo.'}],cursor:1}
];
