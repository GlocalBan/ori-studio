import {distance,rect} from './geometry.js';

function rotate([x,y],degrees) {
  const angle=degrees*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle);
  return [x*c-y*s,x*s+y*c];
}

function corner(box,i) {
  const [x,y]=rect(-box.w/2,-box.h/2,box.w/2,box.h/2)[i];
  const [dx,dy]=rotate([x,y],box.angle);
  return [box.x+dx,box.y+dy];
}

export function shapeHandles(box,pixel) {
  const {x,y,angle,w,h}=box;
  const left=x-w/2,top=y-h/2;
  const turnY=top-24*pixel;
  const dot=(cx,cy,action,cursor,r=5)=>`
    <circle cx="${cx}" cy="${cy}" r="${r*pixel}" fill="white" stroke="#084e56" stroke-width="${1.9*pixel}"/>
    <circle data-handle="${action}" cx="${cx}" cy="${cy}" r="${10*pixel}" fill="transparent" cursor="${cursor}"/>`;
  const handles=rect(left,top,left+w,top+h).map(([cx,cy],i)=>
    dot(cx,cy,i,i%2?'nesw-resize':'nwse-resize'));
  return `<g transform="rotate(${angle} ${x} ${y})">
    <rect x="${left}" y="${top}" width="${w}" height="${h}" fill="none" stroke="white" stroke-opacity=".85" stroke-width="${2.5*pixel}" pointer-events="none"/>
    <rect x="${left}" y="${top}" width="${w}" height="${h}" fill="transparent"
      data-handle="move" cursor="move" stroke="#084e56" stroke-width="${1.4*pixel}" stroke-dasharray="${4*pixel} ${3*pixel}"/>
    <path d="M${x} ${top}V${turnY}" stroke="#084e56" stroke-width="${1.4*pixel}"/>
    ${handles.join('')}
    ${dot(x,turnY,'rotate','grab',6)}
    <circle cx="${x}" cy="${turnY}" r="${2.5*pixel}" fill="#084e56" pointer-events="none"/>
    ${dot(x,y,'move','move',3)}
  </g>`;
}

// All transformations use the initial rectangle, so rounding and snapping
// never accumulate over the course of a drag.
export function transformBox(box,handle,start,point,shift) {
  if(handle==='move') return {...box,x:box.x+point[0]-start[0],y:box.y+point[1]-start[1]};
  if(handle==='rotate') {
    const direction=p=>Math.atan2(p[1]-box.y,p[0]-box.x)*180/Math.PI;
    const angle=box.angle+direction(point)-direction(start);
    const step=shift?15:.1;
    return {...box,angle:Math.round(((angle+900)%360-180)/step)*step};
  }
  const fixed=corner(box,(Number(handle)+2)%4);
  let [dx,dy]=rotate([point[0]-fixed[0],point[1]-fixed[1]],-box.angle);
  if(shift) {
    const factor=Math.max(Math.abs(dx)/box.w,Math.abs(dy)/box.h);
    dx=(Math.sign(dx)||1)*box.w*factor;
    dy=(Math.sign(dy)||1)*box.h*factor;
  }
  const [u,v]=rotate([dx/2,dy/2],box.angle);
  return {...box,x:fixed[0]+u,y:fixed[1]+v,w:Math.max(.1,Math.abs(dx)),h:Math.max(.1,Math.abs(dy))};
}

export function closestVertex(points,p,tolerance) {
  let selected=-1;
  points.forEach((v,i)=>{
    const d=distance(v,p);
    if(d<tolerance) {
      selected=i;
      tolerance=d;
    }
  });
  return selected;
}
