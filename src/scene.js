import {sceneOverlay} from './scene-overlay.js';
import {networkMesh} from './network-mesh.js';
import {verticesAt} from './network.js';
import {worldOnTriangle} from './surface-cut.js';
import {compute} from './tasks.js';
import {applyMatrix} from './geometry.js';
import {prepareTurn,joints,pleatMotion} from './joints.js';
import * as T from './vendor-render.js';
import {pose,point3,normal,turn,signedAngle,hinge} from './space.js';
import {faceGroups,faceContours,triangles} from './profiles.js';
import {cloth} from './cloth.js';

const V=(x,y,z)=>new T.Vector3(x,-y,z);
const xyz=p=>V(...p);
const vectors={iso:[.29,.98,1.55],top:[0,0,1],bottom:[0,0,-1],front:[0,1,0],back:[0,-1,0],left:[-1,0,0],right:[1,0,0]};
function fibre() {
  const pixels=new Uint8Array(256*256*4);
  let seed=413;
  for(let i=0;i<pixels.length;i+=4) {
    seed=(seed*16807)%2147483647;
    pixels.fill(224+Math.floor(seed/2147483647*31),i,i+3);pixels[i+3]=255;
  }
  const map=new T.DataTexture(pixels,256,256);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}
function dispose(root) {
  root.traverse(obj=>{
    obj.geometry?.dispose();
    for(const m of [obj.material].flat())m?.dispose();
  });
  root.clear();
}
function matrix(frame,offset) {
  const [u,v,o]=frame,a=xyz(u),b=xyz(v).negate(),n=a.clone().cross(b);
  return new T.Matrix4().makeBasis(a,b,n).setPosition(xyz(o).add(offset));
}
// Shade the fibre at the crease in paper space, independent of triangulation.
// Uniforms describe up to four supporting lines per panel.
function paperFinish(material,paper,lines) {
  material.onBeforeCompile=shader=>{
    shader.uniforms.oriEdges={value:lines};
    shader.uniforms.oriSheet={value:new T.Vector2(paper.width,paper.height)};
    shader.vertexShader='varying vec2 oriCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\noriCoord=vec2(position.x,-position.y);');
    shader.fragmentShader='varying vec2 oriCoord; uniform vec4 oriEdges[4]; uniform vec2 oriSheet;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec2 paperUV=oriCoord/oriSheet;
        float light=1.14-.22*paperUV.y-.11*paperUV.x;
        for(int i=0;i<4;i++){
          vec4 e=oriEdges[i];
          float dist=abs(dot(oriCoord,e.xy)+e.z);
          float line=exp(-dist*.20);
          light*=1.-.31*line*max(0.,e.w)+.16*line*max(0.,-e.w);
          light+=abs(e.w)*.16*exp(-dist*2.7);
        }
        diffuseColor.rgb*=light;
      `);
  };
}
function paintMaps(state){
  if(!state.paint?.length)return null;
  const {width,height}=state.paper,maps={};
  for(const side of ['front','back']){
    const canvas=document.createElement('canvas'),scale=2048/Math.max(width,height);
    canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    const ctx=canvas.getContext('2d');
    ctx.scale(canvas.width/width,canvas.height/height);
    ctx.fillStyle=state.paper[side];ctx.fillRect(0,0,width,height);
    for(const patch of state.paint){
      if(patch.side!==side)continue;
      ctx.fillStyle=patch.color;ctx.globalAlpha=patch.opacity;
      for(const rings of patch.regions){
        ctx.beginPath();
        for(const ring of rings){ctx.moveTo(...ring[0]);for(const v of ring.slice(1))ctx.lineTo(...v);ctx.closePath();}
        ctx.fill('evenodd');
      }
    }
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    maps[side]=texture;
  }
  return maps;
}
// A median-split tree in sheet space survives camera and hinge changes.
// Rigid panels only need a 2D point query after the ray hits their local plane.
export function paperIndex(geometry){
  const pos=geometry.attributes.position;
  if(pos.count<192)return;
  const faces=[];
  for(let i=0;i<pos.count;i+=3){
    const x=[pos.getX(i),pos.getX(i+1),pos.getX(i+2)],y=[pos.getY(i),pos.getY(i+1),pos.getY(i+2)];
    faces.push({i,x:Math.min(...x),y:Math.min(...y),u:Math.max(...x),v:Math.max(...y)});
  }
  function build(items){
    const box={x:Infinity,y:Infinity,u:-Infinity,v:-Infinity};
    for(const f of items){
      box.x=Math.min(box.x,f.x);box.y=Math.min(box.y,f.y);
      box.u=Math.max(box.u,f.u);box.v=Math.max(box.v,f.v);
    }
    if(items.length<=8)return {...box,items};
    const mid=items.length>>1;
    items.sort(box.u-box.x>box.v-box.y?(a,b)=>a.x+a.u-b.x-b.u:(a,b)=>a.y+a.v-b.y-b.v);
    return {...box,a:build(items.slice(0,mid)),b:build(items.slice(mid))};
  }
  const root=build(faces),local=new T.Ray(),inv=new T.Matrix4(),p=new T.Vector3();
  const plane=new T.Plane(new T.Vector3(0,0,1));
  return function(ray,hits){
    local.copy(ray.ray).applyMatrix4(inv.copy(this.matrixWorld).invert());
    if(!local.intersectPlane(plane,p))return;
    const visit=node=>{
      if(p.x<node.x-1e-6||p.x>node.u+1e-6||p.y<node.y-1e-6||p.y>node.v+1e-6)return;
      if(node.items){
        for(const {i} of node.items){
          geometry.setDrawRange(i,3);T.Mesh.prototype.raycast.call(this,ray,hits);
        }
      }else{visit(node.a);visit(node.b);}
    };
    try{visit(root);}finally{geometry.setDrawRange(0,Infinity);}
  };
}
function makeMesh(group,paper,settings,map,maps) {
  const paths=faceContours(group.parts);
  const vertices=[],uv=[],walls=[],lines=[],half=settings.thickness/2;
  const put=(arr,p,h)=>arr.push(p[0],-p[1],h);
  for(const poly of paths) {
    for(const tri of triangles(poly))for(const p of tri.reverse()){
      put(vertices,p,0);if(maps)uv.push(p[0]/paper.width,1-p[1]/paper.height);else uv.push(p[0]/48,p[1]/48);
    }
    for(const ring of poly)for(let i=0;i<ring.length;i++){
      const a=ring[(i+ring.length-1)%ring.length],b=ring[i];
      put(lines,a,half);put(lines,b,half);
      for(const [pt,h] of [[a,half],[b,half],[a,-half],[a,-half],[b,half],[b,-half]])put(walls,pt,h);
    }
  }
  const body=new T.Group();body.name=group.id;
  const geometry=values=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(values,3));g.computeVertexNormals();
    return g;
  };
  const surface=geometry(vertices),linesAtFold=Array.from({length:4},()=>new T.Vector4(0,0,0,0));
  surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const pick=paperIndex(surface);
  for(const front of [true,false]) {
    const m=new T.MeshStandardMaterial({color:maps?0xffffff:front?paper.front:paper.back,side:front?T.FrontSide:T.BackSide,
      roughness:settings.roughness,map:maps?.[front?'front':'back']||map,bumpMap:map,bumpScale:.025});
    paperFinish(m,paper,linesAtFold);
    const mesh=new T.Mesh(surface,m);
    mesh.castShadow=mesh.receiveShadow=true;mesh.position.z=front?half:-half;
    if(pick)mesh.raycast=pick;
    mesh.userData.face=group.id;body.add(mesh);
  }
  body.add(new T.Mesh(geometry(walls),new T.MeshStandardMaterial({color:paper.back,side:T.DoubleSide,roughness:.9})));
  body.add(new T.LineSegments(geometry(lines),new T.LineBasicMaterial({color:0x321f1a,transparent:true,opacity:.18})));
  body.matrixAutoUpdate=false;
  return {body,piece:group.first,frame:pose(group.first),paths,linesAtFold};
}
function softSurface(groups,settings,paper,table,detail,maps,net) {
  const points=[],keys=new Map(),indices=[],coords=[];
  function vertex(p,xy) {
    const key=xy.map(n=>n.toFixed(5)).join('/');
    if(keys.has(key))return keys.get(key);
    const id=points.length;
    points.push(xyz(net?worldOnTriangle(net,p,xy):point3(p,xy)).toArray());coords.push(xy);keys.set(key,id);return id;
  }
  function split(p,[a,b,c],level) {
    if(!level){indices.push([vertex(p,a),vertex(p,c),vertex(p,b)]);return;}
    const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const d=mid(a,b),e=mid(b,c),f=mid(c,a);
    for(const t of [[a,d,f],[d,b,e],[f,e,c],[d,e,f]])split(p,t,level-1);
  }
  const count=net?.tris.length??groups.reduce((s,g)=>s+g.parts.reduce((n,p)=>n+p.polygon.length-2,0),0);
  const depth=Math.max(0,Math.min(5,Math.floor(Math.log(detail/count)/Math.log(4))));
  if(net)net.tris.forEach((t,i)=>split(i,t.map(k=>net.uv[k]),depth));
  else for(const g of groups)for(const p of g.parts)for(let i=2;i<p.polygon.length;i++)
    split(p,[p.polygon[0],p.polygon[i-1],p.polygon[i]],depth);
  const sim=cloth(points,indices,settings,table);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(sim.x,3));
  geometry.setIndex(indices.flat());geometry.computeVertexNormals();
  if(maps)geometry.setAttribute('uv',new T.Float32BufferAttribute(coords.flatMap(([x,y])=>[x/paper.width,1-y/paper.height]),2));
  const clothMat=side=>new T.MeshStandardMaterial({color:maps?0xffffff:paper[side],map:maps?.[side]||null,
    roughness:settings.roughness,side:side==='front'?T.FrontSide:T.BackSide,opacity:settings.opacity??1,transparent:!!settings.opacity});
  geometry.addGroup(0,indices.length*3,0);geometry.addGroup(0,indices.length*3,1);
  const mesh=new T.Mesh(geometry,[clothMat('front'),clothMat('back')]);
  mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
  const corners=[0,0];
  for(let i=1;i<points.length;i++){
    if(coords[i][0]+coords[i][1]<coords[corners[0]][0]+coords[corners[0]][1])corners[0]=i;
    if(coords[i][1]-coords[i][0]<coords[corners[1]][1]-coords[corners[1]][0])corners[1]=i;
  }
  if(net?.pins.length){
    for(const pin of net.pins)for(const i of verticesAt(net,pin.at,pin.kind)){
      const j=keys.get(net.uv[i].map(n=>n.toFixed(5)).join('/'));
      if(j!==undefined)sim.pin(j,points[j]);
    }
  }else for(const i of corners)sim.pin(i,points[i]);
  return {sim,mesh,geometry};
}

export function createScene(host,events) {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','Mô hình giấy 3D');canvas.tabIndex=0;
  host.prepend(canvas);
  const overlay=sceneOverlay(host.querySelector('#scene-ink'),canvas);
  let maps,xray=false,surface=null;
  let mode='orbit',activeJoint='',hover='',panKey=false,inkPlane='',hitMeshes=[],ridges=[],creaseLights=[],showRims=false;
  const folds=new T.Group();
  const scene=new T.Scene(),model=new T.Group(),marks=new T.Group(),clashes=new T.Group(),map=fibre();
  const key=new T.DirectionalLight(0xfff1df,2.5),fill=new T.HemisphereLight(0xf6faff,0xd1ddeb,1.1);
  const rim=new T.DirectionalLight(0xd7eaff,.62);
  rim.position.set(4,2,-1);
  const bounce=new T.DirectionalLight(0xffefd7,.6);
  bounce.position.set(-3,4,2);
  key.castShadow=true;key.shadow.mapSize.set(1536,1536);key.shadow.radius=8;key.shadow.bias=-.0002;key.shadow.normalBias=.22;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  const floor=new T.Mesh(new T.PlaneGeometry(10000,10000),new T.ShadowMaterial({opacity:.22,color:0x152a46}));
  floor.receiveShadow=true;
  const shadow=document.createElement('canvas');
  shadow.width=shadow.height=512;
  const shadowMap=new T.CanvasTexture(shadow);
  const contact=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    color:0x182e4b,map:shadowMap,transparent:true,opacity:.38,depthWrite:false
  }));
  contact.visible=false;
  scene.add(contact);
  let staleShadow=true,autoFit=true;
  const axes=new T.AxesHelper(24);
  scene.add(model,folds,marks,clashes,key,key.target,fill,rim,bounce,floor,axes);
  const perspective=new T.PerspectiveCamera(37,1,.1,50000);
  const ortho=new T.OrthographicCamera(-1,1,1,-1,.1,50000);
  let camera=perspective,controls,entries=[],state,settings,hidden=new Set(),selected='',warning=[],affected=[],gap=0,quality='auto';
  let fitAspect=1,size=200,center=new T.Vector3(),animation=0,active=false,soft=null,accum=0,raf=0,previous=0;
  let samples=[],idle,interacting=false,auto=1,displayed=0,selectedMode='face',drag=null,down;
  const ray=new T.Raycaster(),target=new T.Vector2(),pickPlane=new T.Plane();
  function schedule() {if(active&&!raf)raf=requestAnimationFrame(draw);}
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const aspect=w/h;
    perspective.aspect=aspect;
    perspective.zoom=Math.min(1,aspect)/Math.min(1,fitAspect);
    perspective.updateProjectionMatrix();
    ortho.top=size*.75/Math.min(1,aspect);ortho.bottom=-ortho.top;
    ortho.right=ortho.top*aspect;ortho.left=-ortho.right;ortho.updateProjectionMatrix();
    const preset={eco:.8,balanced:1,high:1.45,ultra:2};
    const dpr=quality==='auto'?(interacting?auto:Math.min(2,Math.max(1.4,devicePixelRatio))):preset[quality];
    const shadows=quality!=='eco'&&!(quality==='auto'&&interacting);
    renderer.shadowMap.enabled=shadows;
    key.castShadow=shadows;floor.visible=shadows&&host.dataset.bg!=='clear';
    contact.visible=floor.visible&&!soft&&!gap;
    const ratio=Math.min(dpr,4096/Math.max(w,h));
    if(Math.abs(renderer.getPixelRatio()-ratio)>.01)renderer.setPixelRatio(ratio);
    if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))
      renderer.setSize(w,h,false);
    schedule();
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);
  let targetInterval=1000/120;
  function interact(action) {
    const budget=1000/(action==='edit'?60:120);
    if(!interacting||budget!==targetInterval){samples=[];previous=0;}
    targetInterval=budget;
    clearTimeout(idle);
    if(!interacting){interacting=true;resize();}
    idle=setTimeout(()=>{interacting=false;resize();},220);
    schedule();
  }
  function bind() {
    controls?.dispose();controls=new T.OrbitControls(camera,canvas);
    controls.zoomToCursor=true;controls.enableDamping=true;controls.dampingFactor=.14;controls.minDistance=2;controls.maxDistance=16000;
    controls.maxZoom=80;controls.minZoom=.12;controls.target.copy(center);
    controls.addEventListener('change',schedule);
    controls.addEventListener('start',()=>{autoFit=false;interact();});controls.addEventListener('end',interact);
  }
  bind();
  function view(name='iso') {
    autoFit=name==='iso';
    camera.zoom=1;
    controls.target.copy(center);
    const direction=typeof name==='string'?V(...vectors[name]).normalize():name.clone().normalize();
    camera.up.set(0,1,0);
    if(Math.abs(direction.y)>.999)camera.up.set(0,0,1);
    // Fit the actual silhouette to the usable viewport. The angle controls
    // and hints occupy their own rows below the drawing buffer.
    camera.position.copy(center).addScaledVector(direction,size);
    camera.lookAt(center);
    const horizontal=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion);
    const vertical=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion);
    const aspect=canvas.clientWidth/(canvas.clientHeight||1)||1;
    fitAspect=aspect;
    const tan=Math.tan(perspective.fov*Math.PI/360);
    let reach=size*.35,halfHeight=size*.05;
    const point=new T.Vector3();
    function include(point){
      point.sub(center);
      const extent=Math.max(Math.abs(point.dot(horizontal))/aspect,Math.abs(point.dot(vertical)));
      halfHeight=Math.max(halfHeight,extent);
      reach=Math.max(reach,point.dot(direction)+extent*1.24/tan);
    }
    if(surface)for(const p of surface.net.xyz)include(point.set(p[0],-p[1],p[2]));
    for(const entry of entries)for(const poly of entry.paths)for(const ring of poly)for(const p of ring)
      include(point.set(p[0],-p[1],0).applyMatrix4(entry.body.matrix));
    if(camera===ortho)camera.zoom=ortho.top/(halfHeight*1.24);
    camera.position.copy(center).addScaledVector(direction,camera===ortho?size*2:reach);
    camera.lookAt(center);camera.updateProjectionMatrix();controls.update();schedule();
  }
  function layout() {
    hitMeshes=[];
    if(surface){surface.xray(xray);schedule();return;}
    const dir=entries.length?xyz(normal(...entries[0].frame)):new T.Vector3(0,0,1);
    if(dir.z<0)dir.negate();
    for(const [i,entry] of entries.entries()) {
      const {body,frame}=entry;
      // Only separate flat stacked layers. Tilting a panel must keep its hinge fixed.
      const offset=dir.clone().multiplyScalar((i-(entries.length-1)/2)*gap);
      const n=xyz(normal(...frame));
      if(n.z<0)n.negate();
      const flat=Math.abs(n.z)>.999999&&Math.abs(frame[2][2])<.00001;
      if(flat)offset.addScaledVector(n,(i-(entries.length-1)/2)*(settings.thickness+.012));
      body.matrix.copy(matrix(frame,offset));body.matrixWorldNeedsUpdate=true;
      body.visible=!hidden.has(body.name);
      if(body.visible)hitMeshes.push(body.children[0],body.children[1]);
      const tint=warning.includes(body.name)?0x851210:affected.includes(body.name)?0x663500:selected===body.name?0x12453f:hover===body.name?0x232730:0;
      for(const mesh of body.children.slice(0,2)){
        const m=mesh.material;
        m.emissive.setHex(tint);
        m.opacity=xray?(body.name===selected ? .8 : .31):(settings.opacity??1);
        m.transparent=m.opacity<1;m.depthWrite=!m.transparent;
      }
    }
    for(const {ridge,entry,light} of ridges){
      ridge.visible=entry.body.visible&&!gap&&!!light.angle;
      ridge.matrix.copy(entry.body.matrix);ridge.matrixWorldNeedsUpdate=true;
    }
    schedule();
  }
  function roundedEdges(){
    dispose(folds);ridges=[];creaseLights=[];
    const index=new Map(entries.map(e=>[e.body.name,e]));
    const seen=new Map();
    for(const j of joints(state)){
      const light={uid:j.uid,angle:j.angle,lines:[]};
      creaseLights.push(light);
      for(const {p,q,a,b} of j.segments){
        for(const side of [p,q]){
          const e=index.get(side.face);
          if(!e)continue;
          if(!seen.has(e))seen.set(e,new Set());
          const used=seen.get(e);
          if(used.has(j.uid)||used.size>=4)continue;
          const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
          light.lines.push(e.linesAtFold[used.size].set(dy,-dx,b[1]*dx-b[0]*dy,Math.sin(j.angle*Math.PI/360)));
          used.add(j.uid);
        }
        const entry=index.get(p.face);
        if(!entry)continue;
        const u=V(...a,0),v=V(...b,0),delta=v.clone().sub(u);
        const radius=Math.min(.48,settings.thickness*.65+size*.00065);
        const edge=new T.Mesh(new T.CylinderGeometry(radius,radius,delta.length(),8),
          new T.MeshStandardMaterial({color:state.paper.front,roughness:.85}));
        edge.position.copy(u).lerp(v,.5);
        edge.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
        const ridge=new T.Group();ridge.matrixAutoUpdate=false;ridge.add(edge);
        folds.add(ridge);ridges.push({ridge,entry,light});
      }
    }
  }
  // Blur the projected paper silhouette with stronger contact at low edges.
  // Rebuild only when geometry changes, never on a camera orbit.
  function contactShadow(){
    const ctx=shadow.getContext('2d'),bounds=new T.Box3().setFromObject(model,true);
    if(bounds.isEmpty())return;
    const center=bounds.getCenter(new T.Vector3()),extent=bounds.getSize(new T.Vector3());
    const span=Math.max(12,extent.x,extent.y)*1.38,k=512/span;
    contact.scale.set(span,span,1);
    contact.position.set(center.x,center.y,bounds.min.z-.48);
    ctx.clearRect(0,0,512,512);
    const point=new T.Vector3();
    if(surface){
      const shape=new Path2D(),kScale=k;
      for(const tri of surface.net.tris){
        for(const [k,i] of tri.entries()){
          const [x,y]=surface.net.xyz[i];
          shape[k?'lineTo':'moveTo'](256+(x-center.x)*kScale,256+(-y-center.y)*kScale);
        }
        shape.closePath();
      }
      ctx.filter='blur(14px)';ctx.globalAlpha=.38;ctx.fill(shape);
    }
    for(const entry of entries){
      if(!entry.body.visible)continue;
      const silhouette=new Path2D(),base=new Path2D();
      for(const ring of entry.paths.flat()){
        let prev;
        for(let i=0;i<=ring.length;i++){
          const p=ring[i%ring.length];
          point.set(p[0],-p[1],0).applyMatrix4(entry.body.matrix);
          const x=256+(point.x-center.x)*k,y=256-(point.y-center.y)*k;
          if(i===0)silhouette.moveTo(x,y);else silhouette.lineTo(x,y);
          if(point.z-bounds.min.z<span*.022){
            if(prev)base.lineTo(x,y);else base.moveTo(x,y);
            prev=true;
          }else prev=false;
        }
      }
      ctx.filter='blur(15px)';ctx.globalAlpha=.42;ctx.fill(silhouette,'evenodd');
      ctx.filter='blur(5px)';ctx.lineWidth=7;ctx.globalAlpha=.8;ctx.stroke(base);
    }
    ctx.globalAlpha=1;ctx.filter='none';
    shadowMap.needsUpdate=true;staleShadow=false;
  }
  function frameModel(reset,preview=false) {
    // During a drag, bound the paper from its outlines. The surface, side
    // walls and line meshes repeat the same vertices many times.
    const b=new T.Box3();
    if(preview){
      const point=new T.Vector3();
      if(surface)for(const [x,y,z] of surface.net.xyz)b.expandByPoint(point.set(x,-y,z));
      for(const {body,paths} of entries)for(const poly of paths)for(const ring of poly)for(const p of ring)
        b.expandByPoint(point.set(p[0],-p[1],0).applyMatrix4(body.matrix));
      b.expandByScalar(settings.thickness/2);
    }else{
      model.updateMatrixWorld(true);
      b.setFromObject(model,true);
    }
    if(b.isEmpty())return;
    const next=b.getCenter(new T.Vector3()),span=b.getSize(new T.Vector3());
    size=Math.max(30,span.x,span.y,span.z);
    const recenter=reset||autoFit;
    center.copy(next);staleShadow=true;
    if(recenter){resize();view();}
    floor.position.z=b.min.z-.65;
    key.position.copy(next).add(V(-.85,-.69,1.95).multiplyScalar(size));
    key.target.position.copy(next);
    Object.assign(key.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:.1,far:size*5});
    key.shadow.camera.updateProjectionMatrix();
    axes.position.copy(b.min);axes.scale.setScalar(size/200);
    schedule();
  }
  function stopSoft() {
    if(soft){scene.remove(soft.mesh);soft.mesh.geometry.dispose();for(const material of soft.mesh.material)material.dispose();soft=null;}
    model.visible=folds.visible=true;accum=0;
  }
  function set(snapshot,options,reset=true) {
    animation++;stopSoft();dispose(marks);dispose(clashes);dispose(model);
    surface=null;
    state=snapshot;settings=options;warning=[];
    if(maps)for(const t of Object.values(maps))t.dispose();
    maps=paintMaps(state);
    entries=snapshot.net?[]:faceGroups(snapshot.pieces).map(g=>makeMesh(g,state.paper,settings,map,maps));
    if(snapshot.net){
      surface=networkMesh(state.paper,settings,maps,map);
      surface.update(snapshot.net);model.add(surface.body);
    }
    for(const e of entries)model.add(e.body);
    overlay.waste([]);hover='';roundedEdges();layout();frameModel(reset);
  }
  function previewNetwork(net,options){
    if(!surface){
      dispose(model);dispose(folds);dispose(clashes);dispose(marks);entries=[];ridges=[];creaseLights=[];
      surface=networkMesh(state.paper,settings,maps,map);model.add(surface.body);
    }
    animation++;
    surface.update(net,options);
    layout();interact('edit');frameModel(false,true);
  }
  function folding(before,op,reset=false) {
    const assembly=hinge(before,op);
    set({...before,pieces:assembly.panels},settings,reset);
    return degrees=>{
      for(const e of entries)if(e.piece.moving)e.frame=turn(pose(e.piece),assembly.origin,assembly.axis,degrees*assembly.side*Math.PI/180);
      layout();interact('edit');
    };
  }
  function rotateJoint(rotation,n){
    staleShadow=true;
    for(const light of creaseLights){
      const angle=rotation.angles?.get(light.uid)??(rotation.joint?.uid===light.uid?n:light.angle);
      if(light.angle===angle)continue;
      light.angle=angle;
      for(const line of light.lines)line.w=Math.sin(angle*Math.PI/360);
    }
    for(const e of entries)e.frame=rotation.frame(e.piece,n);
    layout();interact('edit');
  }
  function showPleat(sample){
    // Keep the paper meshes and painted textures resident while scrubbing.
    // The floor must follow folds that extend below the old silhouette.
    rotateJoint(sample);
    frameModel(false,true);
  }
  function restore(reframe=false){
    animation++;
    staleShadow=true;
    for(const [i,j] of joints(state).entries()){
      const light=creaseLights[i];
      light.angle=j.angle;
      for(const line of light.lines)line.w=Math.sin(j.angle*Math.PI/360);
    }
    for(const e of entries)e.frame=pose(e.piece);
    layout();
    if(reframe)frameModel(false);
  }
  function animate(before,op,after,reverse) {
    let update;
    if(op.type==='foldGroup'){
      const id=++animation,start=performance.now(),opts=surface.options;
      async function step(now){
        if(!active||id!==animation)return;
        const t=Math.max(0,Math.min(1,(now-start)/900)),u=t*t*(3-2*t);
        if(t===1){surface.update(after.net,opts);layout();frameModel(false);return;}
        const changes=op.changes.map(c=>{
          const a=before.net.lines.find(l=>l.id===c.id).angle;
          return {...c,angle:a+(c.angle-a)*(reverse?1-u:u)};
        });
        try{
          const net=await compute('network',{state:before,op:{...op,changes},fast:true},id);
          if(!active||id!==animation)return;
          surface.update(net,opts);layout();interact('edit');frameModel(false,true);
          requestAnimationFrame(step);
        }catch{if(id===animation)set(after,settings,false);}
      }
      requestAnimationFrame(step);return;
    }
    if(op.type==='pleat'){
      const motion=pleatMotion(before);
      update=t=>showPleat(motion.at(op.percent,t));
    }else if(op.type==='refold'){
      const rotation=prepareTurn(before,op.foldUid);
      set(before,settings,false);
      update=t=>rotateJoint(rotation,rotation.joint.angle+(op.angle-rotation.joint.angle)*t);
    }else{
      const rotate=folding(before,op,false);
      update=t=>rotate(signedAngle(op)*t);
    }
    const start=performance.now(),id=++animation;
    function tick(now) {
      if(!active||id!==animation)return;
      const t=Math.min(1,(now-start)/720),u=t*t*(3-2*t);
      update(reverse?1-u:u);
      if(t<1)requestAnimationFrame(tick);else set(after,settings,false);
    }
    requestAnimationFrame(tick);
  }
  const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let query=null,gpu=0,queryTime=0;
  function draw(now) {
    raf=0;if(!active)return;
    const dt=previous?now-previous:0;previous=now;
    if(soft) {
      accum+=Math.min(dt,40);
      while(accum>=1000/120){soft.sim.step();accum-=1000/120;}
      const g=soft.geometry;
      g.attributes.position.array.set(soft.sim.x);g.attributes.position.needsUpdate=true;
      g.computeVertexNormals();g.computeBoundingSphere();schedule();
    }
    if(controls.update())schedule();
    contact.visible=floor.visible&&!soft&&!gap&&!interacting;
    if(staleShadow&&contact.visible)contactShadow();
    if(query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
      if(!gl.getParameter(timer.GPU_DISJOINT_EXT))gpu=(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6).toFixed(2);
      gl.deleteQuery(query);query=null;
    }
    const measure=timer&&!query&&now-queryTime>250&&!document.getElementById('metrics').hidden;
    if(measure){query=gl.createQuery();queryTime=now;gl.beginQuery(timer.TIME_ELAPSED_EXT,query);}
    renderer.render(scene,camera);
    if(measure)gl.endQuery(timer.TIME_ELAPSED_EXT);
    overlay.paint(camera,entries,state,soft?'soft':mode,selected,hover,activeJoint,events.angle(),surface&&!soft?surface.handle(camera,canvas):'',showRims);
    if(dt>0&&dt<200)samples.push(dt);
    if(samples.length>100)samples.shift();
    if(samples.length&&now-displayed>350){
      const avg=samples.reduce((s,t)=>s+t,0)/samples.length;
      if(quality==='auto'&&interacting&&samples.length>15){
        const next=Math.max(.65,Math.min(1.4,auto+(avg>targetInterval*1.1?-.12:avg<targetInterval*.9?.1:0)));
        if(next!==auto){auto=next;resize();}
      }
      const mem=performance.memory?.usedJSHeapSize;
      events.stats({gpu,frames:renderer.info.render.frame,fps:Math.round(1000/avg)||0,p95:Math.round([...samples].sort((a,b)=>a-b)[Math.floor(samples.length*.95)]||0),
        triangles:renderer.info.render.triangles,faces:surface?.net.faces.length??entries.length,mb:mem?Math.round(mem/1048576):0});
      displayed=now;
    }
  }
  function aim(event) {
    const b=canvas.getBoundingClientRect();
    target.set(2*(event.clientX-b.left)/b.width-1,1-2*(event.clientY-b.top)/b.height);
    ray.setFromCamera(target,camera);
  }
  function hit(event) {
    aim(event);
    const meshes=soft?[soft.mesh]:hitMeshes;
    return ray.intersectObjects(meshes,false)[0];
  }
  // Lock a stroke to one physical plane until pointer release. Undo the
  // display offset before entering the same millimetre space as the SVG.
  function drawingPlane(entry,event){
    const inv=entry.body.matrix.clone().invert();
    const plane=new T.Plane(new T.Vector3(0,0,1),0).applyMatrix4(entry.body.matrix);
    function read(e){
      aim(e);
      if(Math.abs(ray.ray.direction.dot(plane.normal))<.035)return null;
      const point=ray.ray.intersectPlane(plane,new T.Vector3());
      if(!point)return null;
      point.applyMatrix4(inv);
      return applyMatrix(entry.piece.matrix,[point.x,-point.y]);
    }
    const p=read(event),q=read({clientX:event.clientX+1,clientY:event.clientY});
    if(!p||!q)return null;
    return {read,last:p,scale:Math.hypot(p[0]-q[0],p[1]-q[1])};
  }
  function drawInput(type,e){
    const {read,last,scale}=drag.pen,point=read(e)||last;
    if(drag.crease){
      const {start,id}=drag.crease;
      drag.pen.last=point;
      const done=type==='up'||type==='cancel';
      overlay.ink(done?[]:[[start,point]],id);schedule();
      if(type==='up'&&Math.hypot(start[0]-point[0],start[1]-point[1])>scale*6)events.crease(start,point);
      return;
    }
    const samples=(e.getCoalescedEvents?.()||[]).map(event=>({point:read(event),event})).filter(s=>s.point);
    drag.pen.last=point;
    events.draw(type,e,point,samples,scale,drag.side);
  }
  function capture(e){
    controls.enabled=false;
    if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
  }
  window.addEventListener('keydown',e=>{
    if(!active||e.target.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;
    if(e.code==='Space'&&(canvas.matches(':hover')||e.target===canvas)){
      e.preventDefault();e.stopImmediatePropagation();panKey=true;controls.mouseButtons.LEFT=T.MOUSE.PAN;
    }
    if(e.key==='Escape'&&drag){overlay.ink([],'');release();schedule();}
  },true);
  function endPan(){panKey=false;controls.mouseButtons.LEFT=T.MOUSE.ROTATE;}
  window.addEventListener('keyup',e=>{if(e.code==='Space')endPan();});
  window.addEventListener('blur',endPan);
  canvas.addEventListener('dblclick',e=>{
    if(surface||mode==='draw'||soft||events.pending())return;
    const hitInfo=hit(e);if(!hitInfo)return;
    const entry=entries.find(o=>o.body.name===hitInfo.object.userData.face);
    const n=xyz(normal(...entry.frame));
    if(n.dot(camera.position.clone().sub(hitInfo.point))<0)n.negate();
    view(n);
    const centerFace=new T.Box3().setFromObject(entry.body,true).getCenter(new T.Vector3());
    camera.position.add(centerFace.clone().sub(controls.target));controls.target.copy(centerFace);controls.update();schedule();
  });
  canvas.addEventListener('pointerleave',()=>{hover='';layout();});
  let pickLayer=0,priorPick;
  function networkPointer(type,e){
    aim(e);
    if(type==='down'){
      const repeat=priorPick&&Math.hypot(e.clientX-priorPick[0],e.clientY-priorPick[1])<7;
      pickLayer=e.altKey?(repeat?pickLayer+1:1):0;
      priorPick=[e.clientX,e.clientY];
    }
    const {origin,direction}=ray.ray;
    const point=v=>[v.x,-v.y,v.z];
    return events.network(type,e,surface.hit(ray,pickLayer),{origin:point(origin),direction:point(direction)});
  }
  canvas.addEventListener('pointerdown',e=>{
    down=[e.clientX,e.clientY];interact();
    if(e.button!==0||panKey||!e.isPrimary)return;
    if(surface&&!soft){
      if(networkPointer('down',e)){capture(e);drag={network:true};}
      down=null;return;
    }
    const h=hit(e);
    if(!soft&&mode==='joint'){
      const uid=overlay.pick(e);
      if(uid&&events.joint(uid)){
        capture(e);drag={angle:events.angle()};return;
      }
      if(!h||events.pending()){down=null;return;}
      const id=h.object.userData.face;
      const entry=entries.find(v=>v.body.name===id);
      const pen=drawingPlane(entry,e);
      if(!pen)return;
      capture(e);events.pick(id);
      drag={pen,crease:{start:pen.last,id}};return;
    }
    if(!soft&&mode==='draw'){
      const id=events.pending()?inkPlane:h?.object.userData.face;
      const entry=entries.find(v=>v.body.name===id);
      if(!entry){down=null;return;}
      const pen=drawingPlane(entry,e);
      if(!pen){events.error(new Error('Hãy xoay mặt giấy về phía bạn để vẽ.'));down=null;return;}
      capture(e);canvas.focus({preventScroll:true});
      if(!events.pending())events.pick(id);
      drag={pen,side:h?.object.material.side===T.BackSide?'back':'front'};drawInput('down',e);return;
    }
    if(!h)return;
    if(soft||mode==='select'){
      capture(e);
      if(soft) {
        const ids=[h.face.a,h.face.b,h.face.c];
        const vertex=i=>new T.Vector3().fromBufferAttribute(soft.geometry.attributes.position,i);
        const index=ids.sort((i,j)=>vertex(i).distanceTo(h.point)-vertex(j).distanceTo(h.point))[0];
        if(e.shiftKey&&soft.sim.pins.has(index)){soft.sim.pin(index,null);controls.enabled=true;return;}
        pickPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new T.Vector3()),h.point);
        drag={index,pin:e.shiftKey||soft.sim.pins.has(index)};
        soft.sim.pin(index,h.point.toArray());
      } else drag={select:true};
    }
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(e.buttons)interact(drag?'edit':'rotate');
    if(surface&&!soft){if(drag?.network)networkPointer('move',e);return;}
    if(!drag){
      if(!e.buttons&&!soft){
        const id=hit(e)?.object.userData.face||'';
        if(mode==='draw'&&events.pending()){
          const entry=entries.find(v=>v.body.name===inkPlane);
          const pen=entry&&drawingPlane(entry,e);
          if(pen)events.draw('hover',e,pen.last,[],pen.scale);
        }
        if(id!==hover){hover=id;layout();}
        if(mode==='joint')canvas.style.cursor=overlay.pick(e)?'ns-resize':'grab';
      }
      return;
    }
    if(drag.pen){drawInput('move',e);return;}
    if(soft) {
      hit(e);const point=ray.ray.intersectPlane(pickPlane,new T.Vector3());
      if(point)soft.sim.pin(drag.index,point.toArray());
    } else if(drag.angle!==undefined)events.angle(drag.angle+(down[1]-e.clientY)*.7);
  });
  function release() {
    if(soft&&drag&&!drag.pin)soft.sim.pin(drag.index,null);
    controls.enabled=true;drag=null;
  }
  canvas.addEventListener('pointercancel',e=>{
    if(drag?.network)networkPointer('cancel',e);
    if(drag?.pen)drawInput('cancel',e);
    if(drag?.angle!==undefined)events.cancel();
    release();
  });
  canvas.addEventListener('pointerup',e=>{
    if(drag?.network){networkPointer('up',e);return release();}
    if(drag?.pen){drawInput('up',e);return release();}
    if(drag?.select)release();
    if(drag||panKey||soft||!down||e.button!==0||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return release();
    const h=hit(e);dispose(marks);
    if(!h)return events.pick('');
    const id=h.object.userData.face,entry=entries.find(v=>v.body.name===id);
    let text='';
    if(selectedMode!=='face') {
      let best=Infinity,pts=[];
      const world=p=>new T.Vector3(p[0],-p[1],0).applyMatrix4(entry.body.matrix);
      for(const poly of entry.paths)for(const ring of poly)for(let i=0;i<ring.length;i++){
        const a=world(ring[(i+ring.length-1)%ring.length]),b=world(ring[i]),line=new T.Line3(a,b);
        const vertex=selectedMode==='vertex';
        const d=(vertex?a:line.closestPointToPoint(h.point,true,new T.Vector3())).distanceTo(h.point);
        if(d<best){best=d;pts=vertex?[a]:[a,b];}
      }
      if(pts.length===2){
        text=pts[0].distanceTo(pts[1]).toFixed(2)+' mm';
        marks.add(new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:0x00d7ff,depthTest:false,transparent:true})));
      } else if(pts.length)text=pts[0].toArray().map(v=>v.toFixed(1)).join(', ')+' mm';
      for(const pt of pts){
        const dot=new T.Mesh(new T.SphereGeometry(size*.012),new T.MeshBasicMaterial({color:0x009585,depthTest:false,transparent:true}));
        dot.position.copy(pt);marks.add(dot);
      }
    }
    events.pick(id,text,e.shiftKey);schedule();
  });
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();events.lost();});
  return {
    set,view,animate,folding,restore,rotateJoint,previewNetwork,
    pleat(sample){animation++;showPleat(sample);},
    ink(lines,id,mask,color){inkPlane=id;overlay.ink(lines,id,mask,color);schedule();},
    waste(rings,traces){
      if(surface)surface.options.traces=traces;
      overlay.waste(rings);schedule();
    },
    contacts(tris){
      dispose(clashes);
      if(tris.length) {
        const geometry=new T.BufferGeometry().setFromPoints(tris.flat().map(xyz));
        const material=new T.MeshBasicMaterial({color:0xff3117,transparent:true,opacity:.35,depthTest:false,side:T.DoubleSide});
        clashes.add(new T.Mesh(geometry,material));
      }
      schedule();
    },
    show(on){active=on;if(on){resize();schedule();}else{animation++;stopSoft();}},
    options(o) {
      showRims=o.rims;
      mode=o.mode;activeJoint=o.joint;xray=o.xray;
      canvas.style.cursor=mode==='draw'?'crosshair':mode==='select'?'pointer':'grab';
      if(hidden.size!==o.hidden.size||[...hidden].some(id=>!o.hidden.has(id))||gap!==o.gap)staleShadow=true;
      hidden=new Set(o.hidden);selected=o.selected;warning=o.warning;affected=o.affected;gap=o.gap;
      quality=o.quality;axes.visible=o.axes;selectedMode=o.pick;
      host.dataset.bg=o.bg;
      const next=o.ortho?ortho:perspective;
      if(camera!==next){next.position.copy(camera.position);next.up.copy(camera.up);camera=next;bind();view(next.position.clone().sub(center));}
      resize();layout();
    },
    soften(on,detail) {
      stopSoft();animation++;
      if(on) {
        soft=softSurface(faceGroups(state.pieces),settings,state.paper,floor.position.z-size*.26,detail,maps,state.net);
        floor.position.z-=size*.26;
        model.visible=folds.visible=false;scene.add(soft.mesh);
      } else frameModel(false);
      schedule();
    },
    async glb() {
      const product=new T.Group();
      if(surface)product.add(surface.export());
      product.scale.setScalar(.001);
      for(const entry of entries) if(entry.body.visible) {
        const group=entry.body.clone();
        group.matrix.copy(matrix(entry.frame,new T.Vector3()));
        group.remove(group.children.at(-1));
        for(const mesh of group.children) {
          mesh.material=mesh.material.clone();if(mesh.material.map===map)mesh.material.map=null;mesh.material.bumpMap=null;mesh.material.emissive.set(0);mesh.material.opacity=settings.opacity??1;mesh.material.transparent=mesh.material.opacity<1;
        }
        product.add(group);
      }
      product.updateMatrixWorld(true);
      return new Blob([await new T.GLTFExporter().parseAsync(product,{binary:true})],{type:'model/gltf-binary'});
    },
    capture() {
      const saved={selected,hover,warning,affected,gap,xray,axes:axes.visible};
      try {
        selected=hover='';warning=[];affected=[];gap=0;xray=false;
        surface?.clean(true);
        axes.visible=marks.visible=clashes.visible=false;
        layout();renderer.render(scene,camera);
        // toBlob snapshots the drawing buffer before returning to the editor.
        return new Promise(resolve=>canvas.toBlob(resolve));
      } finally {
        ({selected,hover,warning,affected,gap,xray}=saved);
        surface?.clean(false);
        axes.visible=saved.axes;marks.visible=clashes.visible=true;
        layout();
      }
    },
    dispose(){active=false;stopSoft();observer.disconnect();clearTimeout(idle);controls.dispose();dispose(scene);if(query)gl.deleteQuery(query);if(maps)for(const t of Object.values(maps))t.dispose();map.dispose();shadowMap.dispose();renderer.dispose();canvas.remove();}
  };
}
