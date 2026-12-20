import * as T from './vendor-render.js';
import {pose,point3,normal,turn,signedAngle,hinge} from './space.js';
import {faceGroups,faceContours,triangles} from './profiles.js';
import {cloth} from './cloth.js';

const V=(x,y,z)=>new T.Vector3(x,-y,z);
const xyz=p=>V(...p);
const vectors={iso:[.68,.96,1.35],top:[0,0,1],bottom:[0,0,-1],front:[0,1,0],back:[0,-1,0],left:[-1,0,0],right:[1,0,0]};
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
function makeMesh(group,paper,settings,map) {
  const paths=faceContours(group.parts);
  const vertices=[],uv=[],walls=[],lines=[],half=settings.thickness/2;
  const put=(arr,p,h)=>arr.push(p[0],-p[1],h);
  for(const poly of paths) {
    for(const tri of triangles(poly))for(const p of tri.reverse()){
      put(vertices,p,0);uv.push(p[0]/48,p[1]/48);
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
  const surface=geometry(vertices);
  surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  for(const front of [true,false]) {
    const m=new T.MeshStandardMaterial({color:front?paper.front:paper.back,side:front?T.FrontSide:T.BackSide,
      roughness:settings.roughness,map,bumpMap:map,bumpScale:.025});
    const mesh=new T.Mesh(surface,m);
    mesh.castShadow=mesh.receiveShadow=true;mesh.position.z=front?half:-half;
    mesh.userData.face=group.id;body.add(mesh);
  }
  body.add(new T.Mesh(geometry(walls),new T.MeshStandardMaterial({color:paper.back,side:T.DoubleSide,roughness:.9})));
  body.add(new T.LineSegments(geometry(lines),new T.LineBasicMaterial({color:0x542f21,transparent:true,opacity:.25})));
  body.matrixAutoUpdate=false;
  return {body,piece:group.first,frame:pose(group.first),paths};
}
function softSurface(groups,settings,paper,table,detail) {
  const points=[],keys=new Map(),indices=[],coords=[];
  function vertex(p,xy) {
    const key=xy.map(n=>n.toFixed(5)).join('/');
    if(keys.has(key))return keys.get(key);
    const id=points.length;
    points.push(xyz(point3(p,xy)).toArray());coords.push(xy);keys.set(key,id);return id;
  }
  function split(p,[a,b,c],level) {
    if(!level){indices.push([vertex(p,a),vertex(p,c),vertex(p,b)]);return;}
    const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const d=mid(a,b),e=mid(b,c),f=mid(c,a);
    for(const t of [[a,d,f],[d,b,e],[f,e,c],[d,e,f]])split(p,t,level-1);
  }
  const count=groups.reduce((s,g)=>s+g.parts.reduce((n,p)=>n+p.polygon.length-2,0),0);
  const depth=Math.max(0,Math.min(5,Math.floor(Math.log(detail/count)/Math.log(4))));
  for(const g of groups)for(const p of g.parts)for(let i=2;i<p.polygon.length;i++)
    split(p,[p.polygon[0],p.polygon[i-1],p.polygon[i]],depth);
  const sim=cloth(points,indices,settings,table);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(sim.x,3));
  geometry.setIndex(indices.flat());geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:paper.front,roughness:settings.roughness,side:T.DoubleSide}));
  mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
  const corners=[0,0];
  for(let i=1;i<points.length;i++){
    if(coords[i][0]+coords[i][1]<coords[corners[0]][0]+coords[corners[0]][1])corners[0]=i;
    if(coords[i][1]-coords[i][0]<coords[corners[1]][1]-coords[corners[1]][0])corners[1]=i;
  }
  for(const i of corners)sim.pin(i,points[i]);
  return {sim,mesh,geometry};
}

export function createScene(host,events) {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','Mô hình giấy 3D');canvas.tabIndex=0;
  host.prepend(canvas);
  const scene=new T.Scene(),model=new T.Group(),marks=new T.Group(),clashes=new T.Group(),map=fibre();
  const key=new T.DirectionalLight(0xfff0d8,2.45),fill=new T.HemisphereLight(0xf4f9ff,0xb8c6dc,1.6);
  key.castShadow=true;key.shadow.mapSize.set(1536,1536);key.shadow.radius=4;key.shadow.bias=-.0002;key.shadow.normalBias=.22;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  const floor=new T.Mesh(new T.PlaneGeometry(10000,10000),new T.ShadowMaterial({opacity:.17}));
  floor.receiveShadow=true;
  const axes=new T.AxesHelper(24);
  scene.add(model,marks,clashes,key,key.target,fill,floor,axes);
  const perspective=new T.PerspectiveCamera(37,1,.1,50000);
  const ortho=new T.OrthographicCamera(-1,1,1,-1,.1,50000);
  let camera=perspective,controls,entries=[],state,settings,hidden=new Set(),selected='',warning=[],affected=[],gap=0,quality='auto';
  let fitAspect=1,size=200,center=new T.Vector3(),animation=0,active=false,soft=null,accum=0,raf=0,previous=0;
  let samples=[],idle,interacting=false,auto=1,displayed=0,selectedMode='face',drag=null,down,angleTool=false;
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
    controls.enableDamping=true;controls.dampingFactor=.14;controls.minDistance=2;controls.maxDistance=16000;
    controls.maxZoom=80;controls.minZoom=.12;controls.target.copy(center);
    controls.addEventListener('change',schedule);
    controls.addEventListener('start',interact);controls.addEventListener('end',interact);
  }
  bind();
  function view(name='iso') {
    camera.zoom=1;
    controls.target.copy(center);
    const direction=V(...vectors[name]).normalize();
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
    for(const entry of entries)for(const poly of entry.paths)for(const ring of poly)for(const p of ring){
      point.set(p[0],-p[1],0).applyMatrix4(entry.body.matrix).sub(center);
      const extent=Math.max(Math.abs(point.dot(horizontal))/aspect,Math.abs(point.dot(vertical)));
      halfHeight=Math.max(halfHeight,extent);
      reach=Math.max(reach,point.dot(direction)+extent*1.24/tan);
    }
    if(camera===ortho)camera.zoom=ortho.top/(halfHeight*1.24);
    camera.position.copy(center).addScaledVector(direction,camera===ortho?size*2:reach);
    camera.lookAt(center);camera.updateProjectionMatrix();controls.update();schedule();
  }
  function layout() {
    const dir=entries.length?xyz(normal(...entries[0].frame)):new T.Vector3(0,0,1);
    if(dir.z<0)dir.negate();
    for(const [i,entry] of entries.entries()) {
      const {body,frame}=entry;
      const offset=dir.clone().multiplyScalar((i-(entries.length-1)/2)*(settings.thickness+.04+gap));
      body.matrix.copy(matrix(frame,offset));body.matrixWorldNeedsUpdate=true;
      body.visible=!hidden.has(body.name);
      const tint=warning.includes(body.name)?0x851210:affected.includes(body.name)?0x663500:selected===body.name?0x12574e:0;
      for(const mesh of body.children.slice(0,2))mesh.material.emissive.setHex(tint);
    }
    schedule();
  }
  function frameModel(reset) {
    model.updateMatrixWorld(true);
    const b=new T.Box3().setFromObject(model,true);
    if(b.isEmpty())return;
    const next=b.getCenter(new T.Vector3()),span=b.getSize(new T.Vector3());
    size=Math.max(30,span.x,span.y,span.z);
    if(reset){center.copy(next);resize();view();}
    floor.position.z=b.min.z-.65;
    key.position.copy(next).add(V(-.57,-.55,1.8).multiplyScalar(size));
    key.target.position.copy(next);
    Object.assign(key.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:.1,far:size*5});
    key.shadow.camera.updateProjectionMatrix();
    axes.position.copy(b.min);axes.scale.setScalar(size/200);
    schedule();
  }
  function stopSoft() {
    if(soft){scene.remove(soft.mesh);soft.mesh.geometry.dispose();soft.mesh.material.dispose();soft=null;}
    model.visible=true;accum=0;
  }
  function set(snapshot,options,reset=true) {
    animation++;stopSoft();dispose(marks);dispose(clashes);dispose(model);
    state=snapshot;settings=options;warning=[];
    entries=faceGroups(snapshot.pieces).map(g=>makeMesh(g,state.paper,settings,map));
    for(const e of entries)model.add(e.body);
    layout();frameModel(reset);
  }
  function folding(before,op,reset=false) {
    const assembly=hinge(before,op);
    set({paper:before.paper,pieces:assembly.panels},settings,reset);
    return degrees=>{
      for(const e of entries)if(e.piece.moving)e.frame=turn(pose(e.piece),assembly.origin,assembly.axis,degrees*assembly.side*Math.PI/180);
      layout();interact('edit');
    };
  }
  function animate(before,op,after,reverse) {
    const update=folding(before,op,true),start=performance.now(),id=++animation;
    function tick(now) {
      if(!active||id!==animation)return;
      const t=Math.min(1,(now-start)/720),u=t*t*(3-2*t);
      update(signedAngle(op)*(reverse?1-u:u));
      if(t<1)requestAnimationFrame(tick);else set(after,settings,true);
    }
    requestAnimationFrame(tick);
  }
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
    renderer.render(scene,camera);
    if(dt>0&&dt<200)samples.push(dt);
    if(samples.length>100)samples.shift();
    if(samples.length&&now-displayed>350){
      const avg=samples.reduce((s,t)=>s+t,0)/samples.length;
      if(quality==='auto'&&interacting&&samples.length>15){
        const next=Math.max(.65,Math.min(1.4,auto+(avg>targetInterval*1.1?-.12:avg<targetInterval*.9?.1:0)));
        if(next!==auto){auto=next;resize();}
      }
      const mem=performance.memory?.usedJSHeapSize;
      events.stats({frames:renderer.info.render.frame,fps:Math.round(1000/avg)||0,p95:Math.round([...samples].sort((a,b)=>a-b)[Math.floor(samples.length*.95)]||0),
        triangles:renderer.info.render.triangles,faces:entries.length,mb:mem?Math.round(mem/1048576):0});
      displayed=now;
    }
  }
  function hit(event) {
    const b=canvas.getBoundingClientRect();
    target.set(2*(event.clientX-b.left)/b.width-1,1-2*(event.clientY-b.top)/b.height);
    ray.setFromCamera(target,camera);
    const meshes=soft?[soft.mesh]:entries.flatMap(e=>e.body.visible?e.body.children.slice(0,2):[]);
    return ray.intersectObjects(meshes,false)[0];
  }
  canvas.addEventListener('pointerdown',e=>{
    down=[e.clientX,e.clientY];interact();
    const h=hit(e);
    if(!h||e.button!==0)return;
    if(soft||angleTool) {
      controls.enabled=false;canvas.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
      if(soft) {
        const ids=[h.face.a,h.face.b,h.face.c];
        const vertex=i=>new T.Vector3().fromBufferAttribute(soft.geometry.attributes.position,i);
        const index=ids.sort((i,j)=>vertex(i).distanceTo(h.point)-vertex(j).distanceTo(h.point))[0];
        if(e.shiftKey&&soft.sim.pins.has(index)){soft.sim.pin(index,null);controls.enabled=true;return;}
        pickPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new T.Vector3()),h.point);
        drag={index,pin:e.shiftKey||soft.sim.pins.has(index)};
        soft.sim.pin(index,h.point.toArray());
      } else drag={angle:events.angle()};
    }
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(e.buttons)interact(drag?'edit':'rotate');
    if(!drag)return;
    if(soft) {
      hit(e);const point=ray.ray.intersectPlane(pickPlane,new T.Vector3());
      if(point)soft.sim.pin(drag.index,point.toArray());
    } else if(drag.angle!==undefined)events.angle(drag.angle+(down[1]-e.clientY)*.7);
  });
  function release() {
    if(soft&&drag&&!drag.pin)soft.sim.pin(drag.index,null);
    controls.enabled=true;drag=null;
  }
  canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('pointerup',e=>{
    if(drag||soft||!down||e.button!==0||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return release();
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
    events.pick(id,text);schedule();
  });
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();events.lost();});
  return {
    set,view,animate,folding,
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
      hidden=new Set(o.hidden);selected=o.selected;warning=o.warning;affected=o.affected;gap=o.gap;
      quality=o.quality;axes.visible=o.axes;selectedMode=o.pick;angleTool=o.angleTool;
      host.dataset.bg=o.bg;
      const next=o.ortho?ortho:perspective;
      if(camera!==next){next.position.copy(camera.position);next.up.copy(camera.up);camera=next;bind();view();}
      resize();layout();
    },
    soften(on,detail) {
      stopSoft();animation++;
      if(on) {
        soft=softSurface(faceGroups(state.pieces),settings,state.paper,floor.position.z-size*.26,detail);
        floor.position.z-=size*.26;
        model.visible=false;scene.add(soft.mesh);
      } else frameModel(false);
      schedule();
    },
    async glb() {
      const product=new T.Group();
      product.scale.setScalar(.001);
      for(const entry of entries) if(entry.body.visible) {
        const group=entry.body.clone();
        group.matrix.copy(matrix(entry.frame,new T.Vector3()));
        group.remove(group.children.at(-1));
        for(const mesh of group.children) {
          mesh.material=mesh.material.clone();mesh.material.map=null;mesh.material.bumpMap=null;mesh.material.emissive.set(0);
        }
        product.add(group);
      }
      product.updateMatrixWorld(true);
      return new Blob([await new T.GLTFExporter().parseAsync(product,{binary:true})],{type:'model/gltf-binary'});
    },
    capture() {renderer.render(scene,camera);return new Promise(resolve=>canvas.toBlob(resolve));},
    dispose(){active=false;stopSoft();observer.disconnect();clearTimeout(idle);controls.dispose();dispose(scene);map.dispose();renderer.dispose();canvas.remove();}
  };
}
