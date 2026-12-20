import {processImage} from './trace.js';
import {sweep,collisions} from './contact.js';
import {compileData} from './cache.js';
import {connectedParts,applyOperation} from './engine.js';
import {planSilhouette} from './planner.js';

export function runTask(type,data) {
  switch(type) {
    case 'contact':return data.op?sweep(data.state,data.op):collisions(data.state);
    case 'compile': return compileData(data);
    case 'image': return processImage(data);
    case 'plan': return planSilhouette(data.mask,data.options);
    case 'apply': {
      const snapshot=applyOperation(data.state,data.op);
      const parts=connectedParts(snapshot.pieces);
      return {snapshot,parts};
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
