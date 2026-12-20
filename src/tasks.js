import {regionsOf,ribbon,combine,narrowBridge} from './vector.js';
import {faceGroups,faceContours} from './profiles.js';
import {boolean as poly} from './vendor-kernel.js';
import {processImage} from './trace.js';
import {sweep,collisions} from './contact.js';
import {compileData} from './cache.js';
import {connectedParts,applyOperation} from './engine.js';
import {planSilhouette} from './planner.js';

export function runTask(type,data) {
  switch(type) {
    case 'cells':return regionsOf(data.lines,data.gap);
    case 'ribbon':return combine(data.lines.map((l,i)=>ribbon(l,{...data.settings,pressure:data.pressures[i]})));
    case 'contact':return data.op?sweep(data.state,data.op):collisions(data.state);
    case 'compile': return compileData(data);
    case 'image': return processImage(data);
    case 'plan': return planSilhouette(data.mask,data.options);
    case 'preview':
    case 'apply': {
      const snapshot=applyOperation(data.state,data.op);
      const parts=connectedParts(snapshot.pieces);
      if(type==='apply')return {snapshot,parts};
      const remaining=new Map(faceGroups(snapshot.pieces).map(g=>[g.id,g.parts]));
      const loss=[];
      for(const {id,parts:before} of faceGroups(data.state.pieces)){
        const after=remaining.get(id);
        const outline=faceContours(before);
        const removed=after?poly.difference(outline,faceContours(after)):outline;
        for(const rings of removed)loss.push({id,rings});
      }
      const bridge=loss.length?narrowBridge(faceContours(snapshot.pieces)):null;
      return {snapshot,parts,loss,bridge};
    }
    default: throw new Error('Tác vụ không hỗ trợ.');
  }
}

let worker,serial=0;
const pending=new Map();
function start() {
  try {
    const w=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    w.onmessage=({data:{id,value,error}})=>{
      const task=pending.get(id);
      pending.delete(id);
      if(task) error?task.reject(new Error(error)):task.resolve(value);
    };
    w.onerror=()=>{
      w.terminate();worker=null;
      for(const task of pending.values()) task.local();
      pending.clear();
    };
    return w;
  } catch {return null;}
}
export function compute(type,data,version=0) {
  if(worker===undefined) worker=start();
  return new Promise((resolve,reject)=>{
    const local=()=>{try{resolve(runTask(type,data));}catch(e){reject(e);}};
    if(!worker)return local();
    const id=version+':'+(++serial);
    pending.set(id,{resolve,reject,local});
    try{worker.postMessage({type,data,id});}catch{pending.delete(id);local();}
  });
}
