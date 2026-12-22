import {paintPaper,restorePaper,clipPaint} from './paint.js';
import {strokeStyle} from './vector.js';
import {validFlow} from './brush.js';
import {netTypes,networkOp,buildNetwork} from './network.js';
import {faceGroups,faceContours} from './profiles.js';
import {rememberFold,refold,adjustPleat} from './joints.js';
import {hinge,bend,signedAngle,faceId} from './space.js';
import {cutProfile} from './profiles.js';
import {cross,regionCutters,IDENTITY,EPS,area,applyMatrix,multiply,inverse,reflection,clipHalfPlane,subtractConvex,rect,bounds,isConvex,distance} from './geometry.js';
export const LIMITS = Object.freeze({operations:200,pieces:3500,vertices:64,coordinate:5000,snapshotVertices:160000});
export const DEFAULT_PAPER = Object.freeze({width:200,height:200,front:'#e49371',back:'#f9dfcc'});
export function initialState(paper=DEFAULT_PAPER) {
  return {paper:{...paper}, pieces:[{polygon:rect(0,0,paper.width,paper.height),matrix:[...IDENTITY]}]};
}
export const worldPolygon = piece => piece.polygon.map(p=>applyMatrix(piece.matrix,p));
export const materialArea = state => state.pieces.reduce((a,p)=>a+area(p.polygon),0);
export const worldBounds = state => bounds(state.pieces.map(worldPolygon));
function originalPiece(poly,matrix,source) {
  const inv=inverse(matrix);
  return {...source,polygon:poly.map(p=>applyMatrix(inv,p)),matrix:[...matrix]};
}
export const SLIT_WIDTH = 0.6;
function validPath(points) {
  return Array.isArray(points) && points.length>=2 && points.length<=LIMITS.vertices &&
    points.every((p,i)=>point(p) && (!i || distance(points[i-1],p)>=0.1));
}
function slitStrips(points,width=SLIT_WIDTH) {
  if(!validPath(points)) throw new Error('Đường cắt cần từ 2 đến 64 điểm, mỗi đoạn dài ít nhất 0,1 mm.');
  return points.slice(1).map((b,i)=>{
    const a=points[i], scale=width/(2*distance(a,b));
    const dx=(b[0]-a[0])*scale, dy=(b[1]-a[1])*scale;
    // Square caps keep the kerf continuous at turns.
    return [[a[0]-dx+dy,a[1]-dy-dx],[b[0]+dx+dy,b[1]+dy-dx],
            [b[0]+dx-dy,b[1]+dy+dx],[a[0]-dx-dy,a[1]-dy+dx]];
  });
}
// regionCutters returns disjoint counterclockwise convex parts. Intersect
// each with the original layer, preserving layer order and its fold matrix.
function keepInterior(state,cutters) {
  const pieces=[];
  for(const piece of state.pieces) {
    const world=worldPolygon(piece);
    for(const cutter of cutters) {
      let poly=world;
      for(let i=0;i<cutter.length&&poly.length;i++) {
        poly=clipHalfPlane(poly,cutter[i],cutter[(i+1)%cutter.length]);
      }
      if(poly.length) pieces.push(originalPiece(poly,piece.matrix,piece));
      if(pieces.length>LIMITS.pieces) throw new Error('Quá nhiều mảnh giấy. Hãy giảm số đỉnh.');
    }
  }
  if(!pieces.length) throw new Error('Không có giấy bên trong vùng chọn.');
  const result={paper:state.paper,pieces};
  if(Math.abs(materialArea(state)-materialArea(result))<EPS) throw new Error('Không có giấy bên ngoài vùng chọn.');
  return result;
}
// In flat paper coordinates convex pieces only meet along their boundaries.
// A shared edge (including a partial edge) connects them; a single point does not.
function shareEdge(a,b) {
  for(let i=0;i<a.length;i++) {
    const p=a[i],q=a[(i+1)%a.length],len=distance(p,q);
    if(len<=EPS) continue;
    const k=Math.abs(p[0]-q[0])>Math.abs(p[1]-q[1])?0:1;
    for(let j=0;j<b.length;j++) {
      const r=b[j],s=b[(j+1)%b.length];
      if(Math.abs(cross(p,q,r))>EPS*len||Math.abs(cross(p,q,s))>EPS*len) continue;
      const lo=Math.max(Math.min(p[k],q[k]),Math.min(r[k],s[k]));
      const hi=Math.min(Math.max(p[k],q[k]),Math.max(r[k],s[k]));
      if(hi-lo>EPS) return true;
    }
  }
  return false;
}
export function connectedParts(pieces) {
  const parent=pieces.map((_,i)=>i);
  function root(i) {
    while(parent[i]!==i) {parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  const sorted=pieces.map(({polygon},i)=>({...bounds([polygon]),i,polygon})).sort((a,b)=>a.x-b.x);
  for(let i=0;i<sorted.length;i++) {
    const a=sorted[i];
    for(let j=i+1;j<sorted.length;j++) {
      const b=sorted[j];
      if(b.x>a.x+a.width+EPS) break;
      if(b.y>a.y+a.height+EPS||a.y>b.y+b.height+EPS) continue;
      const u=root(a.i),v=root(b.i);
      if(u!==v&&shareEdge(a.polygon,b.polygon)) parent[v]=u;
    }
  }
  const groups=new Map();
  pieces.forEach((piece,i)=>{
    const id=root(i);
    if(!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(piece);
  });
  return [...groups.values()];
}
/** Derive the next immutable material state and its optional 3D pose. */
export function applyOperation(state, op) {
  if(op.disabled)return state;
  const step=(state.step||0)+1;
  if(netTypes.includes(op.type))return {...state,step,net:buildNetwork(state,op)};
  if(state.net&&['fold','refold','pleat'].includes(op.type))fail('Dùng Mạng nếp để gấp tiếp hoặc Mở hết giấy để kết thúc mạng nếp.');
  if(op.type==='surfaceCut'){
    if(!state.net)fail('Không còn mặt cong để cắt.');
    op={...op,type:'profile'};
  }
  if(op.type==='paint')return {...state,step,paint:paintPaper(state,op)};
  if(op.type==='repair'){
    const pieces=restorePaper(state,op);
    if(pieces.length>LIMITS.pieces)fail('Quá nhiều chi tiết để vá.');
    const repaired={...state,step,pieces};
    if(state.net)repaired.net=buildNetwork(repaired,{type:'remesh'});
    return repaired;
  }
  const result=applyGeometry(state,op);
  const cutting=['cut','region','slit','profile'].includes(op.type);
  if(state.net&&cutting)result.net=buildNetwork({...result,net:state.net},{type:'remesh'});
  if(state.paint?.length)result.paint=cutting?clipPaint(state.paint,result.pieces):state.paint;
  if(result.folds?.length&&op.type!=='fold'){
    if(state.domains)result.domains=state.domains;
    else if(cutting)result.domains=Object.fromEntries(faceGroups(state.pieces).map(g=>[g.id,faceContours(g.parts)]));
  }
  return result;
}
function applyGeometry(state, op) {
  let pieces,moved;
  const step=(state.step||0)+1;
  let folds=state.folds||[];
  if(op.disabled)return state;
  if(op.type==='refold')return refold(state,op);
  if(op.type==='pleat')return adjustPleat(state,op);
  if(op.type==='fold'&&(op.angle!==undefined||op.targets||op.plane||state.pieces.some(p=>p.pose))) {
    const assembly=hinge(state,op);
    moved=new Set(assembly.panels.filter(p=>p.moving).map(faceId));
    pieces=bend(assembly,signedAngle(op));
  } else if (op.type==='fold') {
    const stationary=[], moving=[], r=reflection(op.a,op.b);
    for (const piece of state.pieces) {
      const world=worldPolygon(piece);
      const keep=clipHalfPlane(world,op.a,op.b,-op.side);
      const move=clipHalfPlane(world,op.a,op.b,op.side);
      if (keep.length) stationary.push(originalPiece(keep,piece.matrix,{face:faceId(piece)+'0'}));
      if (move.length) {
        const p=originalPiece(move,piece.matrix,{face:faceId(piece)+'1'});
        p.matrix=multiply(r,p.matrix); moving.push(p);
      }
    }
    if (!moving.length || !stationary.length) throw new Error('Đường gấp phải chia phần giấy còn lại thành hai phía.');
    moved=new Set(moving.map(faceId));
    pieces=op.kind==='mountain' ? [...moving.reverse(),...stationary] : [...stationary,...moving.reverse()];
  } else if (['cut','slit','region','profile'].includes(op.type)) {
    // Editing history can turn a flat fold into a tilted one. Older cuts
    // still act normal to the original work plane, even on replay.
    if(op.type==='profile'||state.pieces.some(p=>p.pose)) {
      const profile=op.type==='profile'?op:{
        keep:op.keep??'outside',
        regions:op.type==='slit'?slitStrips(op.points,op.width).map(r=>[r]):[[op.polygon]]
      };
      pieces=cutProfile(state,profile,LIMITS.pieces);
    } else {
      if (op.type==='cut'&&!isConvex(op.polygon)) throw new Error('Vùng cắt phải là đa giác lồi, không tự giao.');
      const cutters=op.type==='slit'?slitStrips(op.points,op.width):op.type==='region'?regionCutters(op.polygon):[op.polygon];
      if(op.type==='region'&&op.keep==='inside') return {...keepInterior(state,cutters),folds,step};
      pieces=state.pieces;
      for(const cutter of cutters) {
        const remaining=[],box=bounds([cutter]);
        for (const piece of pieces) {
          const polyWorld=worldPolygon(piece);
          if(polyWorld.every(p=>p[0]<=box.x)||polyWorld.every(p=>p[0]>=box.x+box.width)||
             polyWorld.every(p=>p[1]<=box.y)||polyWorld.every(p=>p[1]>=box.y+box.height)) {
            remaining.push(piece);continue;
          }
          for (const poly of subtractConvex(polyWorld,cutter)) {
            remaining.push(originalPiece(poly,piece.matrix,piece));
          }
          if (remaining.length>LIMITS.pieces) throw new Error('Quá nhiều mảnh giấy. Hãy giảm số vết cắt.');
        }
        pieces=remaining;
      }
    }
    if (Math.abs(materialArea(state)-pieces.reduce((s,p)=>s+area(p.polygon),0))<EPS) throw new Error('Vùng cắt không chạm vào giấy.');
    if (!pieces.length) throw new Error('Vết cắt này sẽ loại bỏ toàn bộ tờ giấy.');
    if(op.part) {
      const parts=connectedParts(pieces);
      const chosen=parts[op.part.index];
      if(!chosen||parts.length<2) throw new Error('Không tìm thấy mảnh giấy đã chọn.');
      const selected=new Set(chosen);
      pieces=op.part.rest?pieces.filter(piece=>!selected.has(piece)):chosen;
    }
  } else if (op.type==='unfold') {
    folds=[];
    pieces=state.pieces.map(p=>({polygon:p.polygon.map(v=>[...v]),matrix:[...IDENTITY]}));
  } else {
    throw new Error('Loại thao tác không được hỗ trợ.');
  }
  if (pieces.length>LIMITS.pieces) throw new Error('Vượt giới hạn độ phức tạp hình học.');
  if(moved)folds=[...folds,rememberFold(state,op,moved)];
  return {paper:state.paper,pieces,step,folds};
}
export function replay(paper, operations, cursor=operations.length) {
  if (!Number.isInteger(cursor)||cursor<0||cursor>operations.length) throw new Error('Vị trí bước không hợp lệ.');
  return operations.slice(0,cursor).reduce(applyOperation,initialState(paper));
}
export function appendOperation(history,op) {
  if (history.cursor>=LIMITS.operations) throw new Error('Mỗi bài hỗ trợ tối đa 200 bước.');
  const operations=[...history.operations.slice(0,history.cursor),structuredClone(op)];
  const v4=history.schemaVersion===4||netTypes.includes(op.type)||op.type==='surfaceCut';
  const v3=v4||history.schemaVersion===3||['paint','repair','pleat'].includes(op.type)||op.sketch;
  const modern=v3||history.schemaVersion===2||op.type==='refold'||op.type==='profile'||op.angle!==undefined||op.targets||op.plane;
  if(modern&&!op.uid) {
    const ids=new Set(history.operations.map((o,i)=>o.uid??'step-'+i));
    let i=history.cursor;
    while(ids.has('step-'+i))i++;
    operations.at(-1).uid='step-'+i;
  }
  return {...history,schemaVersion:v4?4:v3?3:modern?2:1,operations,cursor:operations.length};
}
function fail(message) { throw new Error(message); }
function finite(value,min,max) {return typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;}
function point(p) {return Array.isArray(p)&&p.length===2&&p.every(v=>finite(v,-LIMITS.coordinate,LIMITS.coordinate));}
/** Construct an allowlisted object. Do not trust JSON, stored state, or metadata. */
export function validateLesson(raw) {
  if (!raw||typeof raw!=='object'||![1,2,3,4].includes(raw.schemaVersion)) fail('Định dạng bài học không hợp lệ (schemaVersion 1–4).');
  if (typeof raw.title!=='string'||!raw.title.trim()||raw.title.length>120) fail('Tên bài học phải dài 1–120 ký tự.');
  const p=raw.paper;
  if (!p||!finite(p.width,50,500)||!finite(p.height,50,500)||![p.front,p.back].every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))) fail('Kích thước hoặc màu giấy không hợp lệ.');
  if (!Array.isArray(raw.operations)||raw.operations.length>LIMITS.operations) fail('Danh sách thao tác không hợp lệ hoặc quá 200 bước.');
  const v2=raw.schemaVersion>=2;
  const operations=raw.operations.map((op,index)=>{
    const base=validateOp(op);
    if(!v2)return base;
    if(op.disabled===true)base.disabled=true;
    if(op.uid!==undefined&&(typeof op.uid!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(op.uid))) fail('Mã bước không hợp lệ.');
    base.uid=op.uid??'step-'+index;
    const face=id=>typeof id==='string'&&/^p[01]{0,200}$/.test(id);
    if(['fold','profile','paint','repair'].includes(base.type)) {
      if(op.plane!==undefined){if(!face(op.plane))fail('Mặt cắt không hợp lệ.');base.plane=op.plane;}
      if(op.targets!==undefined) {
        if(!Array.isArray(op.targets)||!op.targets.length||op.targets.length>LIMITS.pieces||!op.targets.every(face))fail('Danh sách lớp không hợp lệ.');
        base.targets=[...new Set(op.targets)];
      }
    }
    if(base.type==='fold'&&op.angle!==undefined) {
      if(!finite(op.angle,-180,180))fail('Góc gấp từ −180 đến 180 độ.');
      base.angle=op.angle;
      base.kind=op.angle<0?'mountain':'valley';
    }
    return base;
  });
  if(v2&&new Set(operations.map(o=>o.uid)).size!==operations.length) fail('Trùng mã bước.');
  function validateOp(op) {
    if (!op||typeof op!=='object') fail('Bước không hợp lệ.');
    const note=typeof op.note==='string'?op.note.slice(0,1200):'';
    if(raw.schemaVersion===4&&netTypes.includes(op.type))return {type:op.type,note,...networkOp(op,point)};
    if (op.type==='fold'&&point(op.a)&&point(op.b)&&distance(op.a,op.b)>0.01&&[1,-1].includes(op.side)&&['valley','mountain'].includes(op.kind)) return {type:'fold',a:[...op.a],b:[...op.b],side:op.side,kind:op.kind,note};
    if (op.type==='region'&&Array.isArray(op.polygon)&&op.polygon.length>=3&&op.polygon.length<=LIMITS.vertices&&op.polygon.every(point)) {
      regionCutters(op.polygon);
      const keep=op.keep===undefined?'outside':op.keep;
      if(!['inside','outside'].includes(keep)) fail('Phần giấy cần giữ không hợp lệ.');
      return {type:'region',polygon:op.polygon.map(p=>[...p]),keep,note};
    }
    const selection={};
    if(op.part!==undefined) {
      const {index,rest}=op.part??{};
      if(!Number.isInteger(index)||index<0||index>=LIMITS.pieces||typeof rest!=='boolean'||!['slit','cut','profile','surfaceCut'].includes(op.type)) fail('Mảnh giấy không hợp lệ.');
      selection.part={index,rest};
    }
    if(v2&&op.type==='profile'||raw.schemaVersion>=3&&['paint','repair'].includes(op.type)||raw.schemaVersion===4&&op.type==='surfaceCut') {
      let budget=16000;
      if(!Array.isArray(op.regions)||!op.regions.length||op.regions.length>512||
        !op.regions.every(poly=>Array.isArray(poly)&&poly.length&&poly.every(r=>Array.isArray(r)&&r.length>=3&&
        (budget-=r.length)>=0&&r.every(point)&&area(r)>EPS))) fail('Đường bao không hợp lệ hoặc vượt 16.000 đỉnh.');
      let sketch;
      if(raw.schemaVersion>=3&&op.sketch){
        let left=12000;
        if(!Array.isArray(op.sketch)||op.sketch.length>512||!op.sketch.every(l=>Array.isArray(l)&&l.length>=2&&(left-=l.length)>=0&&l.every(point)))fail('Nét vẽ không hợp lệ.');
        sketch=structuredClone(op.sketch);
      }
      const data={type:op.type,regions:structuredClone(op.regions),note,...(sketch?{sketch}:{})};
      if(sketch&&op.layers!==undefined){
        if(!Array.isArray(op.layers)||op.layers.length!==sketch.length)fail('Lớp nét không khớp bản vẽ.');
        data.layers=op.layers.map(l=>({name:typeof l?.name==='string'?l.name.slice(0,40):'',hidden:l?.hidden===true,locked:l?.locked===true,
          ...(validFlow(l?.flow)?{flow:[...l.flow]}:{})}));
      }
      if(sketch&&op.style)data.style=strokeStyle(op.style,sketch.length);
      if(op.type==='repair')return {...data,front:op.front===true};
      if(op.type==='paint'){
        if(!['front','back','visible','both'].includes(op.side)||typeof op.color!=='string'||!/^#[0-9a-f]{6}$/i.test(op.color)||!finite(op.opacity,.01,1))fail('Thông số tô màu không hợp lệ.');
        return {...data,color:op.color,side:op.side,opacity:op.opacity,erase:op.erase===true};
      }
      if(!['inside','outside'].includes(op.keep))fail('Chọn vùng giữ lại.');
      return {...selection,...data,keep:op.keep,front:op.front===true,note};
    }
    if (op.type==='slit'&&validPath(op.points)&&finite(op.width??SLIT_WIDTH,.1,raw.schemaVersion>=3?50:10))
      return {...selection,type:'slit',points:op.points.map(p=>[...p]),width:op.width??SLIT_WIDTH,note};
    if (op.type==='cut'&&Array.isArray(op.polygon)&&op.polygon.length>=3&&op.polygon.length<=LIMITS.vertices&&op.polygon.every(point)&&isConvex(op.polygon)) return {...selection,type:'cut',polygon:op.polygon.map(p=>[...p]),note};
    if(raw.schemaVersion>=3&&op.type==='pleat'&&finite(op.percent,0,100)&&Array.isArray(op.foldUids)
      &&op.foldUids.length>=2&&op.foldUids.length<=23&&new Set(op.foldUids).size===op.foldUids.length
      &&op.foldUids.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(id)))
      return {type:'pleat',percent:op.percent,foldUids:[...op.foldUids],note};
    if(v2&&op.type==='refold'&&typeof op.foldUid==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(op.foldUid)&&finite(op.angle,-180,180))
      return {type:'refold',foldUid:op.foldUid,angle:op.angle,note};
    if (op.type==='unfold') return {type:'unfold',note};
    fail('Tọa độ, đường gấp hoặc vùng cắt không hợp lệ.');
  }
  const cursor=Number.isInteger(raw.cursor)?raw.cursor:operations.length;
  if (cursor<0||cursor>operations.length) fail('Vị trí đang xem nằm ngoài bài học.');
  const lesson={schemaVersion:raw.schemaVersion,title:raw.title.trim(),paper:{width:p.width,height:p.height,front:p.front,back:p.back},operations,cursor};
  if(v2&&raw.material) {
    lesson.material={};
    if(raw.material.opacity!==undefined){
      if(!finite(raw.material.opacity,.1,1))fail('Độ trong giấy không hợp lệ.');
      lesson.material.opacity=raw.material.opacity;
    }
    for(const [k,min,max] of [['thickness',.01,3],['density',10,500],['stiffness',0,1],['damping',0,1],['gravity',0,30],['roughness',0,1]]) {
      if(!finite(raw.material[k],min,max))fail('Thông số giấy không hợp lệ.');
      lesson.material[k]=raw.material[k];
    }
  }
  return lesson;
}
