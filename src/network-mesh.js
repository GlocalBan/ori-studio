import * as T from './vendor-render.js';
import {verticesAt} from './network.js';
import {cutMarkup,paintMarkup,projectedTraces,isCutEdge,rimMarkup} from './cut-preview.js';
import {segmentDistance} from './drawing.js';

const vec=([x,y,z])=>new T.Vector3(x,-y,z);
// Partition in material space once. Refit world bounds lazily on the first
// pointer hit after a shape change. Orbiting needs no tree updates.
export function surfaceIndex(net){
  const mid=net.tris.map(t=>[0,1].map(k=>t.reduce((v,i)=>v+net.uv[i][k],0)/3));
  function build(ids){
    const box=new T.Box3();
    if(ids.length<=8)return {box,ids};
    const points=ids.map(i=>mid[i]);
    const ranges=[0,1].map(k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k])));
    const axis=ranges[0]>ranges[1]?0:1,n=ids.length>>1;
    ids.sort((a,b)=>mid[a][axis]-mid[b][axis]);
    return {box,left:build(ids.slice(0,n)),right:build(ids.slice(n))};
  }
  const root=build([...net.tris.keys()]),point=new T.Vector3();
  let dirty=true;
  function refit(node,position){
    node.box.makeEmpty();
    if(node.ids){
      for(const i of node.ids)for(let j=0;j<3;j++)node.box.expandByPoint(point.fromBufferAttribute(position,3*i+j));
      node.box.expandByScalar(1e-5);
    }else{
      refit(node.left,position);refit(node.right,position);
      node.box.union(node.left.box).union(node.right.box);
    }
  }
  return {invalidate(){dirty=true;},raycast(ray,hits){
    const g=this.geometry;
    if(dirty){refit(root,g.attributes.position);dirty=false;}
    const visit=node=>{
      if(!ray.ray.intersectsBox(node.box))return;
      if(!node.ids){visit(node.left);visit(node.right);return;}
      for(const id of node.ids){
        g.setDrawRange(3*id,3);T.Mesh.prototype.raycast.call(this,ray,hits);
      }
    };
    try{visit(root);}finally{g.setDrawRange(0,Infinity);}
  }};
}
export function networkMesh(paper,settings,maps,fibre){
  const body=new T.Group(),geometry=new T.BufferGeometry();
  const surfaces=['front','back'].map((side,i)=>{
    const m=new T.MeshStandardMaterial({color:maps?0xffffff:paper[side],map:maps?.[side]||fibre,
      bumpMap:fibre,bumpScale:.025,roughness:settings.roughness,vertexColors:true,
      side:i?T.BackSide:T.FrontSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
    // Display physical thickness without moving the mathematical picking surface.
    const offset=(i?-1:1)*settings.thickness/2;
    m.customProgramCacheKey=()=>String(offset);
    m.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normal * '+offset.toFixed(6)+';');
    };
    const mesh=new T.Mesh(geometry,m);
    mesh.castShadow=mesh.receiveShadow=true;body.add(mesh);return mesh;
  });
  const creases=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({vertexColors:true}));
  const rim=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial({color:paper.back,side:T.DoubleSide,roughness:.96}));
  rim.castShadow=true;
  const pins=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:0x223449,size:8,sizeAttenuation:false,depthTest:false}));
  pins.renderOrder=5;
  body.add(creases,pins,rim);
  let net,options={},index;
  function buffer(g,name,values,n=3){
    const old=g.getAttribute(name);
    if(old?.array.length===values.length){old.array.set(values);old.needsUpdate=true;}
    else{
      if(old&&name==='position'){
        g.dispose();
        g.deleteAttribute('normal');
      }
      g.setAttribute(name,new T.Float32BufferAttribute(values,n).setUsage(T.DynamicDrawUsage));
    }
    if(name==='position')g.boundingSphere=g.boundingBox=null;
  }
  function update(next,selection={}){
    const topology=net?.uv!==next.uv;
    if(!net||net.tris.length!==next.tris.length||topology&&net.tris.some((t,k)=>t.some((i,j)=>i!==next.tris[k][j]))){
      index=next.tris.length>=64?surfaceIndex(next):null;
      for(const mesh of surfaces)mesh.raycast=index?.raycast??T.Mesh.prototype.raycast;
    }
    index?.invalidate();
    net=next;options=selection;
    const {xyz,tris,lines,uv,links}=net;
    const coords=[],positions=[],colors=[],edges=[],edgeColors=[],walls=[],fixed=new Set(),active=new Set(),affected=new Set();
    const driver=lines[selection.line];
    let local=false;
    for(const p of net.pins)for(const i of verticesAt(net,p.at,p.kind))fixed.add(i);
    for(const e of links)if(driver&&e.line===selection.line&&e.right!==undefined){
      active.add(e.left);active.add(e.right);
      if(net.panels[e.left]!==net.panels[e.right]){
        affected.add(net.panels[e.left]);affected.add(net.panels[e.right]);
      }else local=true;
    }
    const hits=new Set(net.hits),tint=new T.Color();
    // Blend the influence across shared vertices at a free tip. Coloring
    // only adjacent triangles makes the same stroke appear serrated.
    const blend=local&&selection.heat?uv.map(p=>{
      const w=Math.max(0,1-segmentDistance(p,driver.a,driver.b)/driver.radius);
      return w*w*(3-2*w);
    }):null;
    const highlight=new T.Color(0x69f4d8),stress=new T.Color(0xff993f);
    const stretch=new Float32Array(uv.length);
    if(selection.heat)for(const [k,t] of tris.entries())for(const i of t)stretch[i]=Math.max(stretch[i],net.strain[k]);
    for(const [k,[i,j,l]] of tris.entries()){
      const panel=net.panels[k],held=fixed.has(i)&&fixed.has(j)&&fixed.has(l);
      const color=hits.has(k)?0xff4848:held?0x9da8b8:
        selection.panels?.includes(panel)||selection.heat&&!local&&active.has(k)?0x69f4d8:selection.heat&&affected.has(panel)?0xffdf85:0xffffff;
      for(const id of [i,l,j]){
        tint.setHex(color);
        if(!held&&!hits.has(k)){
          if(blend)tint.lerp(highlight,blend[id]);
          if(stretch[id]>.015)tint.lerp(stress,Math.min(1,(stretch[id]-.015)*30));
        }
        const [x,y,z]=xyz[id];positions.push(x,-y,z);colors.push(tint.r,tint.g,tint.b);
        if(topology)coords.push(uv[id][0]/paper.width,1-uv[id][1]/paper.height);
      }
    }
    buffer(geometry,'position',positions);buffer(geometry,'color',colors);
    if(topology)buffer(geometry,'uv',coords,2);
    geometry.computeVertexNormals();
    for(const e of links){
      const border=e.right===undefined,l=lines[e.line];
      if(border){
        const a=vec(xyz[e.i]),b=vec(xyz[e.j]);
        const n=new T.Vector3().fromBufferAttribute(geometry.attributes.normal,e.left*3).multiplyScalar(settings.thickness/2);
        for(const [p,t] of [[a,1],[a,-1],[b,1],[b,1],[a,-1],[b,-1]])walls.push(...p.clone().addScaledVector(n,t).toArray());
      }
      if(!border&&!selection.wire&&(!l||selection.guides===false))continue;
      tint.setHex(border?0x624737:!l?0x9099a1:e.line===selection.line?0x008673:l.locked?0x535d6f:l.angle<0?0x8929c9:l.angle?0x135eb4:0x536477);
      for(const i of [e.i,e.j]){edges.push(...vec(xyz[i]).toArray());edgeColors.push(tint.r,tint.g,tint.b);}
    }
    buffer(creases.geometry,'position',edges);buffer(creases.geometry,'color',edgeColors);
    buffer(rim.geometry,'position',walls);rim.geometry.computeVertexNormals();
    buffer(pins.geometry,'position',[...fixed].flatMap(i=>vec(xyz[i]).toArray()));
    pins.visible=fixed.size>0;
  }
  function hit(ray,layer=0){
    const intersections=ray.intersectObjects(surfaces,false);
    const h=intersections[layer%intersections.length];
    if(!h)return null;
    const p=h.point;
    return {index:h.faceIndex,uv:[h.uv.x*paper.width,(1-h.uv.y)*paper.height],point:[p.x,-p.y,p.z],side:h.object===surfaces[0]?1:-1};
  }
  function handle(camera,canvas){
    if(options.traces?.length){
      const w=canvas.clientWidth/2,h=canvas.clientHeight/2;
      const paths=projectedTraces(options.traces,v=>{
        const p=vec(v).project(camera);
        return [(p.x+1)*w,(1-p.y)*h];
      });
      return options.paint?paintMarkup(paths,options.paint):cutMarkup('surface',paths);
    }
    const project=i=>{
      const p=vec(net.xyz[i]).project(camera);
      return [(p.x+1)*canvas.clientWidth/2,(1-p.y)*canvas.clientHeight/2];
    };
    let rims='';
    if(options.rims){
      let d='';
      for(const e of net.links)if(e.right===undefined&&isCutEdge(net.uv[e.i],net.uv[e.j],paper))
        d+='M'+project(e.i)+'L'+project(e.j);
      rims=rimMarkup(d);
    }
    const guide=net.lines[options.line];
    if(!guide||options.guides===false)return rims;
    const mid=guide.a.map((v,k)=>(v+guide.b[k])/2);
    let best=Infinity,center=null,path='';
    for(const e of net.links)if(e.line===options.line&&e.right!==undefined){
      const a=project(e.i),b=project(e.j),d=segmentDistance(mid,net.uv[e.i],net.uv[e.j]);
      path+='M'+a+'L'+b;
      if(d<best){best=d;center=a.map((x,i)=>(x+b[i])/2);}
    }
    if(!center)return rims;
    const n=Math.round(net.actual[options.line]*10)/10,angle=n*Math.PI/180;
    return rims+'<path d="'+path+'" fill="none" stroke="#fff" stroke-width="5"/><path d="'+path+'" fill="none" stroke="#008477" stroke-width="2.5" stroke-dasharray="6 3"/>'+
      '<g transform="translate('+center+')"><circle r="10" fill="#006e64" stroke="white" stroke-width="2"/>'+
      '<path d="M0 -6V6M-3 -3L0 -6L3 -3M-3 3L0 6L3 3" fill="none" stroke="white" stroke-width="1.5"/>'+
      '<path d="M0 -19A19 19 0 0 '+(n>0?1:0)+' '+19*Math.sin(angle)+' '+(-19*Math.cos(angle))+'" fill="none" stroke="#ffb038" stroke-width="3"/>'+
      '<rect x="-27" y="-45" width="54" height="20" rx="6" fill="#18324d"/><text y="-31" font-size="12" text-anchor="middle" fill="white">'+n+'°</text></g>';
  }
  function xray(on){
    for(const s of surfaces){
      s.material.opacity=on ? .48 : settings.opacity??1;
      s.material.transparent=s.material.opacity<1;s.material.depthWrite=!s.material.transparent;
    }
    creases.material.depthTest=!on;
  }
  return {body,update,hit,handle,xray,get net(){return net;},get options(){return options;},
    clean(on){
      for(const s of surfaces){s.material.vertexColors=!on;s.material.needsUpdate=true;}
      creases.visible=!on;pins.visible=!on&&pins.geometry.attributes.position.count>0;
    },
    export(){
      const product=new T.Group();
      for(const surf of surfaces){
        const m=surf.material.clone();m.vertexColors=false;m.bumpMap=null;if(!maps)m.map=null;
        const g=geometry.clone();g.deleteAttribute('color');
        const sign=surf===surfaces[0]?1:-1;
        const {position,normal}=g.attributes;
        for(let i=0;i<position.array.length;i++)position.array[i]+=sign*normal.array[i]*settings.thickness/2;
        product.add(new T.Mesh(g,m));
      }
      product.add(rim.clone());
      return product;
    }};
}
