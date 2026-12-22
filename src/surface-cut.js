import {applyMatrix,inverse,clipHalfPlane,bounds,area} from './geometry.js';
import {boolean as poly} from './vendor-kernel.js';
import {unionRegions,triangles} from './profiles.js';
import {boundaries} from './boundaries.js';
import {sub,dot,normal,unit} from './space.js';
import {ribbon,drawingFill} from './vector.js';

export function blade(net,index,origin,side=1){
  const [a,b,c]=net.tris[index].map(i=>net.xyz[i]),u=unit(sub(b,a));
  const n=unit(normal(u,sub(c,a))).map(x=>x*side);
  return {origin,u,v:normal(n,u),n,panel:net.panels[index]};
}
export function worldOnTriangle(net,k,uv){
  const [i,j,l]=net.tris[k],a=net.uv[i],b=net.uv[j],c=net.uv[l];
  const [s,t]=applyMatrix(inverse([...sub(b,a),...sub(c,a),...a]),uv);
  return net.xyz[i].map((x,r)=>x*(1-s-t)+s*net.xyz[j][r]+t*net.xyz[l][r]);
}
const overlap=(a,b)=>a.x<b.x+b.width&&a.y<b.y+b.height&&a.x+a.width>b.x&&a.y+a.height>b.y;
const snap=p=>p.map(x=>Math.round(x*1e7)/1e7);
// A straight edge on the pattern can turn at every triangle boundary in
// space. Keep those intermediate points, but remove interior mesh edges.
export function surfaceTraces(net,hits){
  const groups=new Map(),traces=[];
  for(const {index,regions} of hits){
    const id=net.panels[index];
    if(!groups.has(id))groups.set(id,{parts:[],indices:new Map(),pieces:[]});
    const g=groups.get(id);
    for(const rings of regions){
      g.pieces.push(rings);
      g.parts.push(...triangles(rings));
      for(const p of rings.flat())g.indices.set(String(p),index);
    }
  }
  for(const [id,g] of groups){
    let regions;
    try{regions=boundaries(g.parts,true);}
    catch{regions=g.pieces;}
    for(const rings of regions){
      const world=rings.map(r=>r.map(p=>worldOnTriangle(net,g.indices.get(String(p)),p)));
      traces.push({id,rings,world});
    }
  }
  return traces;
}
export function materialTraces(net,loss){
  const hits=[],mask=loss.map(l=>l.rings);
  if(!mask.length)return [];
  const box=bounds(mask.flat());
  for(const [index,t] of net.tris.entries()){
    const tri=t.map(i=>net.uv[i]);
    if(!overlap(bounds([tri]),box))continue;
    const regions=poly.intersection([tri],mask);
    if(regions.length)hits.push({index,regions});
  }
  return surfaceTraces(net,hits);
}
// Clip the blade footprint on each projected triangle. On overlapping facets,
// compare affine depth functions, including where they exchange order.
export function surfaceMask({net,plane,path,closed,width,mode,selected=[],removeOutside=false,fill,roundness,brush,flow}){
  if(path.length<(closed?3:2))throw new Error('Hãy vẽ nét dài hơn.');
  const shape=fill?drawingFill({lines:[path],kind:fill,settings:{width},roundness,brush,flows:[flow]}).regions:
    closed?[[path]]:ribbon(path,{width,cap:'round',style:'solid'});
  if(!shape.length)throw new Error('Nét vẽ chưa tạo thành vùng.');
  const box=bounds(shape.flat());
  const {origin,u,v,n}=plane;
  const facets=[];
  for(const [k,t] of net.tris.entries()){
    const panel=net.panels[k];
    if(mode==='checked'&&!selected.includes(panel))continue;
    // At 180° two faces can project to the same edge with a tiny rounding
    // difference. Snap before clipping so the sweep sees a shared edge.
    const xyz=t.map(i=>sub(net.xyz[i],origin)),tri=xyz.map(p=>snap([dot(p,u),dot(p,v)]));
    const bound=bounds([tri]);
    if(area(tri)<1e-7||!removeOutside&&!overlap(bound,box))continue;
    const [a,b,c]=tri,back=inverse([...sub(b,a),...sub(c,a),...a]);
    const interpolate=(p,values)=>{
      const [s,t]=applyMatrix(back,p);return values[0]*(1-s-t)+values[1]*s+values[2]*t;
    };
    const depth=xyz.map(p=>dot(n,p)),x=t.map(i=>net.uv[i][0]),y=t.map(i=>net.uv[i][1]);
    facets.push({k,panel,bound,tri,z:p=>interpolate(p,depth),uv:p=>snap([interpolate(p,x),interpolate(p,y)])});
  }
  const masks=[],hits=[],layers=new Set();
  let touched=false;
  for(const f of facets){
    let hit=removeOutside?[[f.tri]]:poly.intersection([f.tri],shape);
    if(mode==='first')for(const g of facets){
      if(!hit.length)break;
      if(g===f||!overlap(f.bound,g.bound))continue;
      const diff=p=>g.z(p)-f.z(p);
      const c=diff([0,0]),a=diff([1,0])-c,b=diff([0,1])-c;
      if(Math.hypot(a,b)<1e-7){
        const ahead=g.panel===f.panel?g.k>f.k:
          g.panel===plane.panel||f.panel!==plane.panel&&g.panel>f.panel;
        if(c>1e-6||Math.abs(c)<=1e-6&&ahead)hit=poly.difference(hit,[g.tri]);
      }else{
        const start=Math.abs(a)>Math.abs(b)?[-c/a,0]:[0,-c/b];
        const cover=clipHalfPlane(g.tri,start,[start[0]+b,start[1]-a],1);
        if(cover.length)hit=poly.difference(hit,[cover]);
      }
    }
    if(removeOutside&&hit.length){
      if(!touched&&poly.intersection(hit,shape).length)touched=true;
      hit=poly.difference(hit,shape);
    }
    if(!hit.length)continue;
    const regions=hit.map(r=>r.map(ring=>ring.map(f.uv))).filter(r=>area(r[0])>1e-7);
    if(!regions.length)continue;
    masks.push(regions);hits.push({index:f.k,regions});layers.add(f.panel);
  }
  if(!masks.length||removeOutside&&!touched)throw new Error(fill?'Nét vẽ chưa chạm lớp đã chọn.':'Dao chưa chạm lớp đã chọn.');
  return {regions:unionRegions(masks),hits,layers:[...layers]};
}
