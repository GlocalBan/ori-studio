// XPBD distance constraints on material vertices. The bending springs span
// neighboring triangles and remember the folded rest shape. All units are mm.
export const presets={
  art:[.23,140,.54,.09,9.81,.98],gloss:[.18,130,.72,.06,9.81,.21],vellum:[.08,65,.29,.04,9.81,.57],
  thin:[.05,45,.16,.025,9.81,.72],origami:[.12,80,.5,.05,9.81,.8],
  office:[.16,100,.62,.08,9.81,.87],card:[.45,260,.93,.12,9.81,.91]
};
export const params=['thickness','density','stiffness','damping','gravity','roughness'];
export const material=name=>({...Object.fromEntries(params.map((k,i)=>[k,presets[name][i]])),...(name==='vellum'?{opacity:.62}:{})});
export function cloth(points,triangles,settings,table) {
  const x=Float64Array.from(points.flat()),old=x.slice(),weights=new Float64Array(points.length);
  weights.fill(80/settings.density);
  const links=[],edges=new Map(),pins=new Map();
  const length=(i,j)=>{
    const a=x[i]-x[j],b=x[i+1]-x[j+1],c=x[i+2]-x[j+2];
    return Math.sqrt(a*a+b*b+c*c);
  };
  const span=(a,b,compliance)=>links.push({i:a*3,j:b*3,rest:length(a*3,b*3),alpha:compliance*120*120});
  for(const tri of triangles) for(let i=0;i<3;i++) {
    const a=tri[i],b=tri[(i+1)%3],c=tri[(i+2)%3],key=Math.min(a,b)*points.length+Math.max(a,b);
    if(!edges.has(key)){
      edges.set(key,c);
      span(a,b,1e-7+(1-settings.stiffness)*2e-6);
    } else {
      const v=edges.get(key);
      if(v!==c)span(v,c,.00018*(1.01-settings.stiffness)**2/(settings.thickness+.02)**2);
    }
  }
  function pin(i,xyz) {
    if(!xyz) {pins.delete(i);weights[i]=80/settings.density;return;}
    weights[i]=0;pins.set(i,xyz);
    x.set(xyz,i*3);old.set(xyz,i*3);
  }
  function step() {
    for(let i=0;i<x.length;i++)if(weights[(i/3)|0]) {
      const prev=x[i];
      x[i]+=(x[i]-old[i])*(1-settings.damping)-(i%3===2?settings.gravity*1000/14400:0);
      old[i]=prev;
    }
    for(const link of links) link.lambda=0;
    for(let iter=0;iter<7;iter++) {
      for(const link of links) {
        const {i,j,rest,alpha,lambda}=link,dist=length(i,j),a=weights[i/3],b=weights[j/3];
        if(dist<1e-9||a+b===0)continue;
        const delta=(rest-dist-alpha*lambda)/(a+b+alpha);
        link.lambda+=delta;
        for(let k=0;k<3;k++){
          const dx=delta*(x[i+k]-x[j+k])/dist;
          x[i+k]+=a*dx;x[j+k]-=b*dx;
        }
      }
      for(let i=2;i<x.length;i+=3)if(x[i]<table&&weights[(i/3)|0]) {
        x[i]=table;old[i]=table;
        // Limit sliding of the sheet on the work surface.
        for(const j of [i-1,i-2])old[j]+=(x[j]-old[j])*.12;
      }
    }
  }
  return {x,step,pin,pins};
}
